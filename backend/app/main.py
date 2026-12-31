import logging
import time
from functools import lru_cache

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from yieldlab_ml.ingestion import case_study

from app.api.v1 import auth, records
from app.core.config import ROOT, settings
from app.core.db import database, engine
from app.models import schema as s
from app.security.access import principal, require, scope
from app.services import admin_control, farm_import, farm_management, recommendation_rules, research

app = FastAPI(title="YieldLab Cambodia", version="0.1.0")
logger = logging.getLogger("uvicorn.error")
app.add_middleware(CORSMiddleware, allow_origins=settings.allowed_origins,
                   allow_credentials=True, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"])
for router in (auth.router, admin_control.router, farm_management.router, farm_import.router, records.router, research.router, recommendation_rules.router):
    app.include_router(router, prefix="/api/v1")


@app.middleware("http")
async def request_controls(request: Request, call_next):
    started = time.perf_counter()
    origin = request.headers.get("origin")
    if (request.method not in {"GET", "HEAD", "OPTIONS"} and origin
        and origin not in settings.allowed_origins and origin != str(request.base_url).rstrip("/")):
        return JSONResponse({"detail": "Origin is not allowed"}, 403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    logger.info("request method=%s path=%s status=%s duration_ms=%.1f", request.method, request.url.path,
                response.status_code, 1000 * (time.perf_counter() - started))
    return response


@app.get("/api/v1/health")
def health():
    try:
        with engine.connect() as db:
            db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse({"status": "database unavailable"}, 503)
    return {"status": "ok"}


@lru_cache(maxsize=1)
def study_manifest():
    return case_study(ROOT)


@app.get("/api/v1/dashboard")
def dashboard(filters: records.Filters = Depends(), db=Depends(database), user=Depends(principal)):
    require(user, "read")

    def query(table, *expressions):
        return records.filtered(scope(select(*expressions).select_from(table), table, user), table, filters)

    daily = query(s.harvests, s.harvests.c.observed_on.label("date"), func.sum(s.harvests.c.weight_kg).label("kg"))
    daily = daily.where(s.harvests.c.verified.is_(True)).group_by(s.harvests.c.observed_on).order_by(s.harvests.c.observed_on)
    return {
        "farms": db.scalar(query(s.farms, func.count())),
        "blocks": db.scalar(query(s.blocks, func.count())),
        "batches": db.scalar(query(s.batches, func.count())),
        "verified_harvests": db.scalar(query(s.harvests, func.count()).where(s.harvests.c.verified.is_(True))),
        "daily": [dict(row) for row in db.execute(daily).mappings()],
        "study": study_manifest() if "analyze" in user["permissions"] else None,
    }


@app.get("/api/v1/analytics/{group}")
def analytics(group: str, filters: records.Filters = Depends(), db=Depends(database), user=Depends(principal)):
    from fastapi import HTTPException

    require(user, "read")
    labels = {"date": s.harvests.c.observed_on, "zone": s.zones.c.name,
              "block": s.blocks.c.name, "crop": s.crops.c.name}
    if group not in labels:
        raise HTTPException(404, "Unsupported grouping")
    label = labels[group]
    source = s.harvests
    groups = [label]
    display_keys = []
    if group in {"zone", "block", "crop"}:
        source = source.join(s.batches, s.harvests.c.batch_id == s.batches.c.id)
    if group in {"zone", "block"}:
        source = source.join(s.blocks, s.batches.c.block_id == s.blocks.c.id).join(
            s.zones, s.blocks.c.zone_id == s.zones.c.id).join(s.farms, s.harvests.c.farm_id == s.farms.c.id)
        display_keys = [s.farms.c.name.label("farm"), s.zones.c.name.label("zone"), s.zones.c.id.label("zone_id")]
        groups += [s.farms.c.name, s.zones.c.name, s.zones.c.id]
        if group == "block":
            display_keys.append(s.blocks.c.id.label("block_id"))
            groups.append(s.blocks.c.id)
    if group == "crop":
        source = source.join(s.varieties).join(s.crops)
    query = select(label.label("label"), func.sum(s.harvests.c.weight_kg).label("kg"),
                   func.count().label("records"), *display_keys).select_from(source)
    query = records.filtered(scope(query, s.harvests, user), s.harvests, filters)
    result = []
    for row in db.execute(query.where(s.harvests.c.verified.is_(True)).group_by(*groups).order_by(label)).mappings():
        name = str(row["label"])
        if group == "zone":
            name = f"{row['farm']} · {name} (#{row['zone_id']})"
        if group == "block":
            name = f"{row['farm']} · {row['zone']} · {name} (#{row['block_id']})"
        result.append({"label": name, "kg": row["kg"], "records": row["records"]})
    return result


@app.get("/api/v1/weather-association")
def weather_association(filters: records.Filters = Depends(), db=Depends(database), user=Depends(principal)):
    """Compare same-date observed rainfall and harvest weight where both exist."""
    require(user, "read")
    harvest_query = records.filtered(scope(select(s.harvests), s.harvests, user), s.harvests, filters)
    harvested = harvest_query.where(s.harvests.c.verified.is_(True)).subquery()
    weather = (select(s.weather.c.batch_id, s.weather.c.observed_on,
                      func.max(s.weather.c.id).label("record_id"))
               .where(s.weather.c.rainfall_mm.is_not(None))
               .group_by(s.weather.c.batch_id, s.weather.c.observed_on).subquery())
    statement = (select(harvested.c.batch_id, harvested.c.observed_on.label("day"),
                        func.sum(harvested.c.weight_kg).label("kg"), s.weather.c.rainfall_mm)
                 .select_from(harvested.join(weather, (harvested.c.batch_id == weather.c.batch_id) &
                                             (harvested.c.observed_on == weather.c.observed_on))
                              .join(s.weather, (s.weather.c.id == weather.c.record_id) &
                                    (s.weather.c.farm_id == harvested.c.farm_id)))
                 .group_by(harvested.c.batch_id, harvested.c.observed_on, s.weather.c.rainfall_mm)
                 .order_by(harvested.c.observed_on).limit(500))
    return [dict(row) for row in db.execute(statement).mappings()]


@app.post("/api/v1/reports/generate", status_code=201)
def generate_report(filters: records.Filters = Depends(), db=Depends(database), user=Depends(principal)):
    from fastapi import HTTPException
    from fastapi.encoders import jsonable_encoder
    from app.security.access import audit, check_farm

    require(user, "farm")
    if filters.farm_id is None:
        raise HTTPException(422, "Select a farm before generating a report")
    check_farm(db, user, filters.farm_id)
    kind = filters.kind
    if kind in {"production", "harvest"}:
        snapshot = analytics("date" if kind == "harvest" else "crop", filters, db, user)
    elif kind in {"prediction", "model"}:
        table = s.predictions if kind == "prediction" else s.experiments
        columns = (table.c.id, table.c.value, table.c.unit, table.c.cutoff) if kind == "prediction" else (
            table.c.id, table.c.metrics)
        query = records.filtered(scope(select(*columns), table, user), table, filters)
        snapshot = [dict(row) for row in db.execute(query.order_by(table.c.id.desc()).limit(500)).mappings()]
    else:
        raise HTTPException(422, "Unsupported report type")
    record_id = db.execute(s.reports.insert().values(farm_id=filters.farm_id, title=f"{kind.title()} report",
        kind=kind, content=jsonable_encoder({"filters": filters.model_dump(exclude_none=True), "rows": snapshot,
                                           "source": "YieldLab operational database"}))).inserted_primary_key[0]
    audit(db, user, "generate", s.reports, record_id, filters.farm_id)
    return {"id": record_id}
