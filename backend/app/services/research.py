import hashlib
import json
import logging
import uuid
from datetime import date, timedelta
from pathlib import Path
from zipfile import BadZipFile

import joblib
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from yieldlab_ml.features import aggregate, matrix
from yieldlab_ml.targets import TARGET_UNITS
from yieldlab_ml.training import ALGORITHMS, predict_values
from yieldlab_ml.upload import read_rows, validate_matrix

from app.core.config import settings
from app.core.db import database
from app.models import schema as s
from app.security.access import audit, check_farm, now, principal, require, scope
from app.services.admin_control import DEFAULT_QAQC_CONFIG, SETTING_QAQC

router = APIRouter(tags=["datasets, training and inference"])
logger = logging.getLogger(__name__)
MAX_UPLOAD = 8 * 1024 * 1024


def get(db, user, table, record_id):
    record = db.execute(scope(select(table).where(table.c.id == record_id), table, user)).mappings().first()
    if record is None:
        raise HTTPException(404, "Record not found")
    return record


def write_dataset(records):
    path = settings.artifact_dir / f"{uuid.uuid4().hex}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as stream:
        json.dump(records, stream, allow_nan=False)
    return path.name


@router.post("/imports", status_code=201)
def upload(farm_id: int = Form(), crop_id: int = Form(), target: str = Form(),
           cutoff_dat: int = Form(), file: UploadFile = File(),
           db=Depends(database), user=Depends(principal)):
    import hashlib

    require(user, "analyze")
    check_farm(db, user, farm_id)
    if target not in TARGET_UNITS or not -365 <= cutoff_dat <= 365:
        raise HTTPException(422, "Unsupported target or forecast cutoff")
    get(db, user, s.crops, crop_id)
    name = Path(file.filename or "").name
    if not name.lower().endswith((".csv", ".xlsx")):
        raise HTTPException(415, "Upload a CSV or XLSX file")
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File exceeds 8 MiB")
    try:
        records, errors = validate_matrix(read_rows(name, data), cutoff_dat)
    except (ValueError, BadZipFile, InvalidFileException, OSError, SyntaxError):
        records, errors = [], ["Could not read uploaded file safely."]
    summary = {"rows_accepted": len(records), "issues": len(errors)}
    state = "invalid" if errors else "pending_review"
    imported = db.execute(s.dataset_imports.insert().values(farm_id=farm_id, filename=name[:160],
                         sha256=hashlib.sha256(data).hexdigest(), status=state, summary=summary)).inserted_primary_key[0]
    if errors:
        db.execute(s.data_quality_issues.insert(), [
            {"farm_id": farm_id, "import_id": imported, "severity": "error", "detail": detail}
            for detail in errors[:500]
        ])
    else:
        db.execute(s.datasets.insert().values(farm_id=farm_id, import_id=imported, crop_id=crop_id,
                   name=name[:160], target=target, cutoff_dat=cutoff_dat, status=state, artifact=write_dataset(records)))
    audit(db, user, "import", s.dataset_imports, imported, farm_id)
    return {"id": imported, "status": state, **summary}


@router.post("/datasets/{record_id}/approve")
def approve(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "review")
    record = get(db, user, s.datasets, record_id)
    if record["status"] != "pending_review":
        raise HTTPException(409, "Dataset is not awaiting review")
    db.execute(s.datasets.update().where(s.datasets.c.id == record_id).values(status="validated"))
    db.execute(s.dataset_imports.update().where(s.dataset_imports.c.id == record["import_id"]).values(status="validated"))
    audit(db, user, "approve", s.datasets, record_id, record["farm_id"])
    return {"status": "validated"}


@router.get("/datasets/{record_id}/export")
def export(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "analyze")
    record = get(db, user, s.datasets, record_id)
    with (settings.artifact_dir / record["artifact"]).open() as stream:
        return json.load(stream)


class Parameters(BaseModel):
    epochs: int = Field(50, ge=1, le=300)
    batch_size: int = Field(16, ge=2, le=256)
    learning_rate: float = Field(.001, gt=0, le=.1)
    patience: int = Field(8, ge=1, le=50)
    trees: int = Field(100, ge=10, le=500)
    alpha: float = Field(1., gt=0, le=100)
    mps: bool = False


class JobInput(BaseModel):
    dataset_id: int
    algorithm: str
    parameters: Parameters = Field(default_factory=Parameters)


def add_job(db, user, dataset, algorithm, parameters):
    if dataset["status"] != "validated":
        raise HTTPException(409, "Agronomic approval of dataset is required")
    if algorithm not in ALGORITHMS or (algorithm == "agricultural" and dataset["target"] not in {"first_harvest_kg", "cumulative_kg"}):
        raise HTTPException(422, "Algorithm is unavailable for this target")
    record_id = db.execute(s.jobs.insert().values(farm_id=dataset["farm_id"], dataset_id=dataset["id"],
             requested_by=user["id"], algorithm=algorithm, status="queued", parameters=parameters,
             progress={})).inserted_primary_key[0]
    audit(db, user, "queue", s.jobs, record_id, dataset["farm_id"])
    if settings.redis_url:
        from redis import Redis
        from redis.exceptions import RedisError
        try:
            Redis.from_url(settings.redis_url, socket_connect_timeout=.3, socket_timeout=.3).lpush("yieldlab:jobs", "wake")
        except RedisError:
            logger.warning("Redis wake-up unavailable, worker will poll PostgreSQL")
    return {"id": record_id, "status": "queued"}


@router.post("/jobs", status_code=202)
def queue(body: JobInput, db=Depends(database), user=Depends(principal)):
    require(user, "analyze")
    dataset = get(db, user, s.datasets, body.dataset_id)
    return add_job(db, user, dataset, body.algorithm, body.parameters.model_dump())


@router.post("/jobs/{record_id}/cancel")
def cancel(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "analyze")
    job = get(db, user, s.jobs, record_id)
    updated = db.execute(s.jobs.update().where(s.jobs.c.id == record_id,
              s.jobs.c.status.in_(["queued", "running"])).values(status="cancelled", finished_at=now())).rowcount
    if not updated:
        raise HTTPException(409, "Job is no longer running")
    audit(db, user, "cancel", s.jobs, record_id, job["farm_id"])
    return {"status": "cancelled"}


@router.post("/jobs/{record_id}/retry", status_code=202)
def retry(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "analyze")
    job = get(db, user, s.jobs, record_id)
    if job["status"] not in {"failed", "blocked", "cancelled"}:
        raise HTTPException(409, "Job is not eligible for retry")
    return add_job(db, user, get(db, user, s.datasets, job["dataset_id"]), job["algorithm"], job["parameters"])


@router.post("/models/{record_id}/{action}")
def manage_model(record_id: int, action: str, db=Depends(database), user=Depends(principal)):
    require(user, "analyze")
    if action not in {"register", "retire"}:
        raise HTTPException(404, "Unknown action")
    record = get(db, user, s.models, record_id)
    if action == "register":
        experiment = get(db, user, s.experiments, record["experiment_id"])
        if experiment["metrics"]["mae"] is None or not experiment["metadata"].get("test_rows"):
            raise HTTPException(409, "Model requires out-of-sample evaluation")
    state = {"register": "validated", "retire": "retired"}[action]
    db.execute(s.models.update().where(s.models.c.id == record_id).values(state=state))
    audit(db, user, action, s.models, record_id, record["farm_id"])
    return {"state": state}


class PredictionInput(BaseModel):
    batch_id: int
    target: str
    cutoff_dat: int = Field(ge=-365, le=365)


@router.post("/predictions", status_code=201)
def predict(body: PredictionInput, db=Depends(database), user=Depends(principal)):
    require(user, "predict")
    batch = get(db, user, s.batches, body.batch_id)
    variety = get(db, user, s.varieties, batch["variety_id"])
    crop = get(db, user, s.crops, variety["crop_id"])
    if body.cutoff_dat >= 0:
        reference_date = batch["transplanted_on"] or batch["planted_on"]
        if reference_date is None:
            raise HTTPException(422, "In-season prediction requires an actual planting or transplanting date")
    else:
        reference_date = batch["planned_planting_date"] or batch["planted_on"] or batch["transplanted_on"]
        if reference_date is None:
            raise HTTPException(422, "Pre-season prediction requires a planned planting date")
    cutoff = reference_date + timedelta(days=body.cutoff_dat)
    if cutoff > now().date():
        raise HTTPException(422, "Forecast cutoff is in the future")
    model = db.execute(select(s.models).where(s.models.c.farm_id == batch["farm_id"],
        s.models.c.crop_id == crop["id"], s.models.c.cutoff_dat == body.cutoff_dat,
        s.models.c.target == body.target, s.models.c.state == "validated")
        .order_by(s.models.c.id.desc()).limit(1)).mappings().first()
    if model is None:
        raise HTTPException(409, "Awaiting data or validated model for this crop, target and cutoff")
    events = []
    for table in (s.weather, s.observations, s.soil):
        matching = db.execute(select(table).where(table.c.batch_id == batch["id"],
            table.c.farm_id == batch["farm_id"], table.c.available_on <= cutoff)).mappings().all()
        events.append(matching)
    features = aggregate(reference_date, body.cutoff_dat, events[0], events[1], crop["base_temperature_c"], events[2])
    artifact = joblib.load(settings.artifact_dir / model["artifact"])
    try:
        value = float(predict_values(artifact["estimator"], matrix([features]))[0])
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    unit = TARGET_UNITS[body.target]
    prediction_id = db.execute(s.predictions.insert().values(farm_id=batch["farm_id"],
        model_id=model["id"], batch_id=batch["id"], cutoff=cutoff, value=value, unit=unit)).inserted_primary_key[0]
    radius = artifact["metadata"]["interval_radius"]
    interval = None
    if radius is not None:
        interval = {"lower": max(0, value - radius), "upper": value + radius,
                    "coverage": artifact["metadata"]["nominal_coverage"]}
        db.execute(s.intervals.insert().values(prediction_id=prediction_id, **interval))
    audit(db, user, "predict", s.predictions, prediction_id, batch["farm_id"])
    return {"id": prediction_id, "value": value, "unit": unit, "cutoff": cutoff, "interval": interval}


@router.get("/operations/qaqc-guidelines")
def operations_qaqc_guidelines(db=Depends(database), user=Depends(principal)):
    require(user, "read")
    stored = db.scalar(
        select(s.system_settings.c.value).where(s.system_settings.c.name == SETTING_QAQC)
    )
    return stored if isinstance(stored, dict) else DEFAULT_QAQC_CONFIG


@router.post("/harvests/{record_id}/verify")
def verify_harvest(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "review")
    record = get(db, user, s.harvests, record_id)
    if record["verified"]:
        return {"id": record_id, "verified": True}
    db.execute(s.harvests.update().where(s.harvests.c.id == record_id).values(verified=True))
    audit(db, user, "verify", s.harvests, record_id, record["farm_id"])
    return {"id": record_id, "verified": True}


@router.get("/ml/readiness")
def ml_readiness(db=Depends(database), user=Depends(principal)):
    require(user, "read")

    def count_scoped(table, *extra):
        q = scope(select(func.count()).select_from(table), table, user)
        for cond in extra:
            q = q.where(cond)
        return int(db.scalar(q) or 0)

    total_batches = count_scoped(s.batches, s.batches.c.archived_at.is_(None))
    batches_with_dates = count_scoped(
        s.batches,
        s.batches.c.archived_at.is_(None),
        (s.batches.c.planted_on.is_not(None) | s.batches.c.transplanted_on.is_not(None)),
    )
    weather_days = count_scoped(s.weather)
    observations_count = count_scoped(s.observations)
    quality_records_count = count_scoped(s.quality_records)
    verified_harvests_count = count_scoped(s.harvests, s.harvests.c.verified.is_(True))
    unverified_harvests_count = count_scoped(s.harvests, s.harvests.c.verified.is_(False))
    validated_datasets_count = count_scoped(s.datasets, s.datasets.c.status == "validated")
    validated_models_count = count_scoped(s.models, s.models.c.state == "validated")
    predictions_count = count_scoped(s.predictions)

    return {
        "total_batches": total_batches,
        "batches_with_dates": batches_with_dates,
        "weather_days": weather_days,
        "observations_count": observations_count,
        "quality_records_count": quality_records_count,
        "verified_harvests_count": verified_harvests_count,
        "unverified_harvests_count": unverified_harvests_count,
        "validated_datasets_count": validated_datasets_count,
        "validated_models_count": validated_models_count,
        "predictions_count": predictions_count,
        "seed": 17,
        "training_ready": verified_harvests_count > 0 or validated_datasets_count > 0,
    }


@router.post("/harvests/import", status_code=201)
def import_harvests(
    farm_id: int = Form(),
    file: UploadFile = File(),
    db=Depends(database),
    user=Depends(principal),
):
    if "farm" not in user["permissions"] and "analyze" not in user["permissions"] and "admin" not in user["permissions"]:
        raise HTTPException(403, "Permission required")
    check_farm(db, user, farm_id)
    filename = Path(file.filename or "").name
    if not filename.lower().endswith((".csv", ".xlsx")):
        raise HTTPException(415, "Upload a CSV or XLSX file")
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File exceeds 8 MiB")
    digest_hex = hashlib.sha256(data).hexdigest()

    try:
        table_rows = read_rows(filename, data)
    except (ValueError, BadZipFile, InvalidFileException, OSError, SyntaxError):
        raise HTTPException(422, "Could not parse uploaded harvest file safely.") from None

    if len(table_rows) < 2:
        raise HTTPException(422, "Harvest file must include a header row and at least one data row.")
    headers = [str(col or "").strip().lower() for col in table_rows[0]]
    raw_rows = [
        {headers[i]: (row[i] if i < len(row) else None) for i in range(len(headers)) if headers[i]}
        for row in table_rows[1:]
        if any(cell is not None and str(cell).strip() != "" for cell in row)
    ]

    batch_rows = db.execute(
        select(s.batches.c.id, s.batches.c.code).where(
            s.batches.c.farm_id == farm_id,
            s.batches.c.archived_at.is_(None),
        )
    ).mappings().all()
    batch_by_code = {str(r["code"]).strip().lower(): int(r["id"]) for r in batch_rows}

    can_verify = "review" in user["permissions"] or "admin" in user["permissions"]
    to_insert: list[dict] = []
    errors: list[str] = []

    for idx, norm in enumerate(raw_rows, start=2):
        batch_code = str(norm.get("batch_code") or "").strip()
        observed_raw = str(norm.get("observed_on") or "").strip()
        weight_raw = norm.get("weight_kg")

        if not batch_code:
            errors.append(f"Row {idx}: missing batch_code.")
            continue
        batch_id = batch_by_code.get(batch_code.lower())
        if batch_id is None:
            errors.append(f"Row {idx}: batch_code '{batch_code}' not found in selected farm.")
            continue
        try:
            obs_date = date.fromisoformat(observed_raw[:10])
        except ValueError:
            errors.append(f"Row {idx}: invalid observed_on date '{observed_raw}' (expected YYYY-MM-DD).")
            continue
        if weight_raw is None or str(weight_raw).strip() == "":
            errors.append(f"Row {idx}: missing weight_kg (never substituted with zero).")
            continue
        try:
            weight_kg = float(weight_raw)
        except (TypeError, ValueError):
            errors.append(f"Row {idx}: non-numeric weight_kg '{weight_raw}'.")
            continue
        if weight_kg < 0:
            errors.append(f"Row {idx}: negative weight_kg ({weight_kg}) rejected.")
            continue

        avail_raw = str(norm.get("available_on") or "").strip()
        try:
            avail_date = date.fromisoformat(avail_raw[:10]) if avail_raw else obs_date
        except ValueError:
            avail_date = obs_date
        if avail_date < obs_date:
            avail_date = obs_date

        round_raw = norm.get("round")
        round_num = None
        if round_raw is not None and str(round_raw).strip() != "":
            try:
                parsed_round = int(float(round_raw))
                if parsed_round > 0:
                    round_num = parsed_round
            except (TypeError, ValueError):
                pass

        verified_raw = str(norm.get("verified") or "").strip().lower()
        requested_verified = verified_raw in {"true", "1", "yes", "verified"}
        verified_flag = bool(requested_verified and can_verify)

        to_insert.append({
            "farm_id": farm_id,
            "batch_id": batch_id,
            "observed_on": obs_date,
            "available_on": avail_date,
            "source": (str(norm.get("source") or "").strip() or f"{filename} · sha256:{digest_hex[:16]}")[:160],
            "weight_kg": weight_kg,
            "ripeness": (str(norm.get("ripeness") or "").strip() or "Red ripe")[:160],
            "grade": (str(norm.get("grade") or "").strip() or "Grade A")[:160],
            "round": round_num,
            "verified": verified_flag,
        })

    inserted = 0
    if to_insert:
        db.execute(s.harvests.insert(), to_insert)
        inserted = len(to_insert)

    run_id = db.execute(
        s.farm_import_runs.insert().values(
            farm_id=farm_id,
            user_id=user["id"],
            entity_type="harvests",
            filename=filename[:160],
            sha256=digest_hex,
            status="completed" if inserted and not errors else ("partial" if inserted else "failed"),
            total_rows=len(raw_rows),
            inserted_rows=inserted,
            skipped_rows=len(errors),
            error_count=len(errors),
            summary={"algorithm": "SHA-256", "errors": errors[:25]},
        )
    ).inserted_primary_key[0]
    audit(db, user, "import", s.harvests, run_id, farm_id)

    return {
        "id": run_id,
        "sha256": digest_hex,
        "total_rows": len(raw_rows),
        "inserted": inserted,
        "skipped": len(errors),
        "errors": errors[:25],
    }
