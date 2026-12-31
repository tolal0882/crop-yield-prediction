import json
import logging
import uuid
from datetime import timedelta
from pathlib import Path
from zipfile import BadZipFile

import joblib
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from openpyxl.utils.exceptions import InvalidFileException
from pydantic import BaseModel, Field
from sqlalchemy import select
from yieldlab_ml.features import aggregate, matrix
from yieldlab_ml.targets import TARGET_UNITS
from yieldlab_ml.training import ALGORITHMS, predict_values
from yieldlab_ml.upload import read_rows, validate_matrix

from app.core.config import settings
from app.core.db import database
from app.models import schema as s
from app.security.access import audit, check_farm, now, principal, require, scope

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
