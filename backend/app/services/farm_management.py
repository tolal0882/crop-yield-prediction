"""Dedicated Farm Management API: Locations, Farms, Zones, Blocks, Cycles, Batches & Cascading Filters."""
from datetime import date
import math
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, select
from sqlalchemy.exc import IntegrityError

from app.api.v1.records import Filters, filtered
from app.core.db import database
from app.data.cambodia_admin import query_cambodia
from app.models import schema as s
from app.security.access import audit, check_farm, now, principal, require, scope

router = APIRouter(tags=["farm management"])

OPERATIONAL_STATUSES = {"active", "inactive", "fallow", "maintenance", "archived"}
CYCLE_STATUSES = {"planned", "active", "completed", "archived"}
BATCH_STATUSES = {"planned", "planted", "growing", "harvesting", "completed", "cancelled"}
ACTIVE_BATCH_STATUSES = {"planned", "planted", "growing", "harvesting"}


def _clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _validate_ring(ring: Any) -> None:
    if not isinstance(ring, list) or len(ring) < 4:
        raise HTTPException(422, "GeoJSON polygon ring must contain at least 4 coordinates")
    for coord in ring:
        if not isinstance(coord, list) or len(coord) < 2:
            raise HTTPException(422, "GeoJSON coordinate must be [longitude, latitude]")
        lon, lat = coord[0], coord[1]
        if not (isinstance(lon, (int, float)) and isinstance(lat, (int, float))):
            raise HTTPException(422, "GeoJSON coordinates must be numeric")
        if not (math.isfinite(lon) and math.isfinite(lat)):
            raise HTTPException(422, "GeoJSON coordinates must be finite numbers")
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            raise HTTPException(422, "GeoJSON coordinates must be valid WGS84 (lon -180..180, lat -90..90)")
    if ring[0][:2] != ring[-1][:2]:
        raise HTTPException(422, "GeoJSON polygon ring must be closed (first and last point must match)")


def validate_geojson(value: dict[str, Any] | None) -> dict[str, Any] | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise HTTPException(422, "boundary_geojson must be a GeoJSON object")
    kind = value.get("type")
    if kind == "Feature":
        geom = value.get("geometry")
        if not isinstance(geom, dict):
            raise HTTPException(422, "GeoJSON Feature must contain a geometry object")
        validate_geojson(geom)
        return value
    if kind == "FeatureCollection":
        features = value.get("features")
        if not isinstance(features, list) or not features:
            raise HTTPException(422, "GeoJSON FeatureCollection must contain at least one feature")
        for feat in features:
            if not isinstance(feat, dict) or feat.get("type") != "Feature":
                raise HTTPException(422, "Invalid feature in GeoJSON FeatureCollection")
            validate_geojson(feat)
        return value
    if kind == "Polygon":
        rings = value.get("coordinates")
        if not isinstance(rings, list) or not rings:
            raise HTTPException(422, "GeoJSON Polygon must have coordinates")
        for ring in rings:
            _validate_ring(ring)
        return value
    if kind == "MultiPolygon":
        polygons = value.get("coordinates")
        if not isinstance(polygons, list) or not polygons:
            raise HTTPException(422, "GeoJSON MultiPolygon must have coordinates")
        for poly in polygons:
            if not isinstance(poly, list) or not poly:
                raise HTTPException(422, "Invalid polygon inside MultiPolygon")
            for ring in poly:
                _validate_ring(ring)
        return value
    raise HTTPException(422, "GeoJSON boundary must be Polygon, MultiPolygon, Feature, or FeatureCollection")


def _validate_coords(lat: float | None, lon: float | None, elev: float | None = None) -> None:
    if (lat is None) != (lon is None):
        raise HTTPException(422, "Provide both latitude and longitude, or leave both empty")
    if lat is not None and not (math.isfinite(lat) and -90 <= lat <= 90):
        raise HTTPException(422, "Latitude must be between -90 and 90")
    if lon is not None and not (math.isfinite(lon) and -180 <= lon <= 180):
        raise HTTPException(422, "Longitude must be between -180 and 180")
    if elev is not None and not (math.isfinite(elev) and -500 <= elev <= 9000):
        raise HTTPException(422, "Elevation must be between -500 and 9000 meters")


def _location_label(row: dict[str, Any]) -> str:
    parts = [row.get("village"), row.get("commune"), row.get("district"), row.get("province"), row.get("country")]
    return ", ".join(str(p) for p in parts if p)


def _compute_dap_dat(row: dict[str, Any]) -> tuple[int | None, int | None]:
    ref_day = row.get("completed_on") or now().date()
    dap = (ref_day - row["planted_on"]).days if row.get("planted_on") else None
    dat = (ref_day - row["transplanted_on"]).days if row.get("transplanted_on") else None
    return dap, dat


def _ranges_overlap(start_a: date, end_a: date | None, start_b: date, end_b: date | None) -> bool:
    if end_a is not None and end_a < start_b:
        return False
    if end_b is not None and end_b < start_a:
        return False
    return True


def _check_farm_edit_access(db, user, farm_id: int) -> None:
    if "admin" in user["permissions"]:
        check_farm(db, user, farm_id)
        return
    require(user, "farm")
    check_farm(db, user, farm_id)


def _check_batch_area_capacity(
    db,
    *,
    block_id: int,
    farm_id: int,
    start_date: date,
    end_date: date | None,
    area_ha: float | None,
    status: str,
    exclude_batch_id: int | None = None,
) -> None:
    if area_ha is None or status not in ACTIVE_BATCH_STATUSES:
        return
    block_area = db.scalar(
        select(s.blocks.c.area_ha).where(s.blocks.c.id == block_id, s.blocks.c.farm_id == farm_id)
    )
    if block_area is None:
        return
    stmt = select(s.batches).where(
        s.batches.c.block_id == block_id,
        s.batches.c.farm_id == farm_id,
        s.batches.c.archived_at.is_(None),
        s.batches.c.status.in_(ACTIVE_BATCH_STATUSES),
    )
    if exclude_batch_id is not None:
        stmt = stmt.where(s.batches.c.id != exclude_batch_id)
    overlapping_area = 0.0
    overlapping_codes: list[str] = []
    for other in db.execute(stmt).mappings():
        other_start = other["planted_on"] or other["planned_planting_date"]
        if other_start is None or other["planted_area_ha"] is None:
            continue
        other_end = other["completed_on"] or other["expected_harvest_date"]
        if _ranges_overlap(start_date, end_date, other_start, other_end):
            overlapping_area += float(other["planted_area_ha"])
            overlapping_codes.append(other["code"])
    total = overlapping_area + float(area_ha)
    if total > float(block_area) + 1e-6:
        codes = ", ".join(overlapping_codes) if overlapping_codes else "block capacity"
        raise HTTPException(
            422,
            f"Planted area ({total:.2f} ha across overlapping batches: {codes}) exceeds block area ({block_area:.2f} ha).",
        )


# ---------------------------------------------------------------------------
# Reference Data: Cambodia Administrative Gazetteer
# ---------------------------------------------------------------------------

@router.get("/geo/cambodia")
def cambodia_geo(province: str | None = None, district: str | None = None, user=Depends(principal)):
    require(user, "read")
    return query_cambodia(province=province, district=district)


# ---------------------------------------------------------------------------
# Global Cascading Filter Options
# ---------------------------------------------------------------------------

@router.get("/filters/options")
def filter_options(filters: Filters = Depends(), db=Depends(database), user=Depends(principal)):
    require(user, "read")

    active_only = not filters.include_archived and filters.status != "archived"

    def not_archived(table):
        clauses = []
        if active_only and "archived_at" in table.c:
            clauses.append(table.c.archived_at.is_(None))
        if active_only and "status" in table.c:
            clauses.append(table.c.status != "archived")
        return clauses

    # Base accessible farms
    farm_base = scope(select(s.farms), s.farms, user)
    if filters.location_id:
        farm_base = farm_base.where(s.farms.c.location_id == filters.location_id)
    if filters.country or filters.province or filters.district or filters.commune or filters.village:
        geo = {
            k: v for k, v in (
                ("country", filters.country), ("province", filters.province),
                ("district", filters.district), ("commune", filters.commune),
                ("village", filters.village),
            ) if v
        }
        farm_base = farm_base.where(s.farms.c.location_id.in_(select(s.locations.c.id).filter_by(**geo)))
    if not_archived(s.farms):
        farm_base = farm_base.where(*not_archived(s.farms))
    farms_rows = [dict(r) for r in db.execute(farm_base.order_by(s.farms.c.name)).mappings()]
    farm_ids = [r["id"] for r in farms_rows]

    # Locations scoped to user
    loc_stmt = scope(select(s.locations), s.locations, user)
    if "admin" not in user["permissions"]:
        loc_stmt = loc_stmt.where(s.locations.c.id.in_(scope(select(s.farms.c.location_id), s.farms, user)))
    if not_archived(s.locations):
        loc_stmt = loc_stmt.where(*not_archived(s.locations))
    loc_rows = [dict(r) for r in db.execute(loc_stmt.order_by(s.locations.c.province, s.locations.c.district)).mappings()]
    farm_count_by_loc = dict(
        db.execute(
            scope(select(s.farms.c.location_id, func.count()).group_by(s.farms.c.location_id), s.farms, user)
        ).all()
    )

    # Zones scoped by farm_id
    zone_stmt = scope(select(s.zones), s.zones, user)
    if filters.farm_id:
        zone_stmt = zone_stmt.where(s.zones.c.farm_id == filters.farm_id)
    elif farm_ids:
        zone_stmt = zone_stmt.where(s.zones.c.farm_id.in_(farm_ids))
    else:
        zone_stmt = zone_stmt.where(s.zones.c.id == -1)
    if not_archived(s.zones):
        zone_stmt = zone_stmt.where(*not_archived(s.zones))
    zone_rows = [dict(r) for r in db.execute(zone_stmt.order_by(s.zones.c.name)).mappings()]
    block_count_by_zone = dict(
        db.execute(
            scope(select(s.blocks.c.zone_id, func.count()).where(*not_archived(s.blocks)).group_by(s.blocks.c.zone_id), s.blocks, user)
        ).all()
    )

    # Blocks scoped by farm_id & zone_id
    block_stmt = scope(select(s.blocks), s.blocks, user)
    if filters.zone_id:
        block_stmt = block_stmt.where(s.blocks.c.zone_id == filters.zone_id)
    elif filters.farm_id:
        block_stmt = block_stmt.where(s.blocks.c.farm_id == filters.farm_id)
    elif farm_ids:
        block_stmt = block_stmt.where(s.blocks.c.farm_id.in_(farm_ids))
    else:
        block_stmt = block_stmt.where(s.blocks.c.id == -1)
    if not_archived(s.blocks):
        block_stmt = block_stmt.where(*not_archived(s.blocks))
    block_rows = [dict(r) for r in db.execute(block_stmt.order_by(s.blocks.c.name)).mappings()]

    # Cycles scoped by farm_id
    cycle_stmt = scope(select(s.cycles), s.cycles, user)
    if filters.farm_id:
        cycle_stmt = cycle_stmt.where(s.cycles.c.farm_id == filters.farm_id)
    elif farm_ids:
        cycle_stmt = cycle_stmt.where(s.cycles.c.farm_id.in_(farm_ids))
    else:
        cycle_stmt = cycle_stmt.where(s.cycles.c.id == -1)
    if not_archived(s.cycles):
        cycle_stmt = cycle_stmt.where(*not_archived(s.cycles))
    cycle_rows = [dict(r) for r in db.execute(cycle_stmt.order_by(s.cycles.c.year.desc(), s.cycles.c.name)).mappings()]

    # Batches scoped by block/zone/farm/cycle/crop/variety
    batch_stmt = scope(select(s.batches), s.batches, user)
    if filters.block_id:
        batch_stmt = batch_stmt.where(s.batches.c.block_id == filters.block_id)
    elif filters.zone_id:
        batch_stmt = batch_stmt.where(
            s.batches.c.block_id.in_(select(s.blocks.c.id).where(s.blocks.c.zone_id == filters.zone_id))
        )
    elif filters.farm_id:
        batch_stmt = batch_stmt.where(s.batches.c.farm_id == filters.farm_id)
    elif farm_ids:
        batch_stmt = batch_stmt.where(s.batches.c.farm_id.in_(farm_ids))
    else:
        batch_stmt = batch_stmt.where(s.batches.c.id == -1)
    if filters.cycle_id:
        batch_stmt = batch_stmt.where(s.batches.c.cycle_id == filters.cycle_id)
    if filters.variety_id:
        batch_stmt = batch_stmt.where(s.batches.c.variety_id == filters.variety_id)
    elif filters.crop_id:
        batch_stmt = batch_stmt.where(
            s.batches.c.variety_id.in_(select(s.varieties.c.id).where(s.varieties.c.crop_id == filters.crop_id))
        )
    if not_archived(s.batches):
        batch_stmt = batch_stmt.where(*not_archived(s.batches))
    batch_rows = [dict(r) for r in db.execute(batch_stmt.order_by(s.batches.c.id.desc())).mappings()]

    # Crops, varieties, stages
    crop_rows = [dict(r) for r in db.execute(scope(select(s.crops), s.crops, user).order_by(s.crops.c.name)).mappings()]
    var_stmt = scope(select(s.varieties), s.varieties, user)
    if filters.crop_id:
        var_stmt = var_stmt.where(s.varieties.c.crop_id == filters.crop_id)
    var_rows = [dict(r) for r in db.execute(var_stmt.order_by(s.varieties.c.name)).mappings()]
    stage_stmt = scope(select(s.stages), s.stages, user)
    if filters.variety_id:
        stage_stmt = stage_stmt.where(s.stages.c.variety_id == filters.variety_id)
    elif filters.crop_id:
        stage_stmt = stage_stmt.where(
            s.stages.c.variety_id.in_(select(s.varieties.c.id).where(s.varieties.c.crop_id == filters.crop_id))
        )
    stage_rows = [dict(r) for r in db.execute(stage_stmt.order_by(s.stages.c.sequence)).mappings()]

    batch_count_by_block = dict(
        db.execute(
            scope(select(s.batches.c.block_id, func.count()).where(*not_archived(s.batches)).group_by(s.batches.c.block_id), s.batches, user)
        ).all()
    )
    batch_count_by_cycle = dict(
        db.execute(
            scope(select(s.batches.c.cycle_id, func.count()).where(*not_archived(s.batches)).group_by(s.batches.c.cycle_id), s.batches, user)
        ).all()
    )
    zone_count_by_farm = dict(
        db.execute(
            scope(select(s.zones.c.farm_id, func.count()).where(*not_archived(s.zones)).group_by(s.zones.c.farm_id), s.zones, user)
        ).all()
    )
    var_count_by_crop = dict(
        db.execute(
            scope(select(s.varieties.c.crop_id, func.count()).group_by(s.varieties.c.crop_id), s.varieties, user)
        ).all()
    )

    seasons = sorted({str(r["season"]) for r in cycle_rows if r.get("season")})
    years = sorted({int(r["year"]) for r in cycle_rows if r.get("year") is not None}, reverse=True)
    countries = sorted({str(r["country"]) for r in loc_rows if r.get("country")})
    provinces = sorted({str(r["province"]) for r in loc_rows if r.get("province") and (not filters.country or r["country"] == filters.country)})
    districts = sorted({str(r["district"]) for r in loc_rows if r.get("district") and (not filters.province or r["province"] == filters.province)})

    return {
        "locations": [
            {"value": str(r["id"]), "label": _location_label(r), "province": r["province"], "count": farm_count_by_loc.get(r["id"], 0)}
            for r in loc_rows
        ],
        "farms": [
            {"value": str(r["id"]), "label": r["name"], "sublabel": r.get("code") or "", "count": zone_count_by_farm.get(r["id"], 0)}
            for r in farms_rows
        ],
        "zones": [
            {"value": str(r["id"]), "label": r["name"], "sublabel": r.get("code") or "", "count": block_count_by_zone.get(r["id"], 0)}
            for r in zone_rows
        ],
        "blocks": [
            {"value": str(r["id"]), "label": r["name"], "sublabel": r.get("code") or "", "count": batch_count_by_block.get(r["id"], 0)}
            for r in block_rows
        ],
        "cycles": [
            {"value": str(r["id"]), "label": r["name"], "sublabel": f"{r['season']} · {r['year']}", "count": batch_count_by_cycle.get(r["id"], 0)}
            for r in cycle_rows
        ],
        "batches": [
            {"value": str(r["id"]), "label": r["code"], "sublabel": str(r.get("planted_on") or r.get("planned_planting_date") or "")}
            for r in batch_rows
        ],
        "crops": [
            {"value": str(r["id"]), "label": r["name"], "count": var_count_by_crop.get(r["id"], 0)}
            for r in crop_rows
        ],
        "varieties": [
            {"value": str(r["id"]), "label": r["name"]}
            for r in var_rows
        ],
        "stages": [
            {"value": str(r["id"]), "label": f"{r['sequence']}. {r['name']}"}
            for r in stage_rows
        ],
        "countries": countries,
        "provinces": provinces,
        "districts": districts,
        "seasons": seasons,
        "years": [str(y) for y in years],
    }


# ---------------------------------------------------------------------------
# 1. Farm Locations (/locations)
# ---------------------------------------------------------------------------

class LocationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    country: str = Field(min_length=1, max_length=160)
    province: str = Field(min_length=1, max_length=160)
    district: str | None = Field(default=None, max_length=160)
    commune: str | None = Field(default=None, max_length=160)
    village: str | None = Field(default=None, max_length=160)
    latitude: float | None = None
    longitude: float | None = None
    elevation_m: float | None = None
    boundary_geojson: dict[str, Any] | None = None
    data_source: str | None = Field(default=None, max_length=160)
    status: str = "active"


def _location_values(body: LocationPayload) -> dict[str, Any]:
    if body.status not in OPERATIONAL_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(OPERATIONAL_STATUSES))}")
    _validate_coords(body.latitude, body.longitude, body.elevation_m)
    validate_geojson(body.boundary_geojson)
    return {
        "country": body.country.strip(),
        "province": body.province.strip(),
        "district": _clean_text(body.district),
        "commune": _clean_text(body.commune),
        "village": _clean_text(body.village),
        "latitude": body.latitude,
        "longitude": body.longitude,
        "elevation_m": body.elevation_m,
        "boundary_geojson": body.boundary_geojson,
        "data_source": _clean_text(body.data_source),
        "status": body.status,
    }


def _enrich_locations(db, user, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    loc_ids = [r["id"] for r in rows]
    farms_q = scope(
        select(s.farms.c.id, s.farms.c.location_id, s.farms.c.name, s.farms.c.code)
        .where(s.farms.c.location_id.in_(loc_ids), s.farms.c.archived_at.is_(None)),
        s.farms,
        user,
    )
    by_loc: dict[int, list[dict[str, Any]]] = {}
    for f in db.execute(farms_q).mappings():
        by_loc.setdefault(f["location_id"], []).append(dict(f))
    enriched = []
    for r in rows:
        linked = by_loc.get(r["id"], [])
        enriched.append({
            **r,
            "display_name": _location_label(r),
            "farm_count": len(linked),
            "farm_names": [f["name"] for f in linked],
        })
    return enriched


@router.get("/locations")
def list_locations(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
                   offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = scope(select(s.locations), s.locations, user)
    if "admin" not in user["permissions"]:
        query = query.where(s.locations.c.id.in_(scope(select(s.farms.c.location_id), s.farms, user)))
    query = filtered(query, s.locations, filters).order_by(s.locations.c.id.desc()).offset(offset).limit(limit)
    return _enrich_locations(db, user, [dict(r) for r in db.execute(query).mappings()])


@router.get("/locations/{record_id}")
def get_location(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = scope(select(s.locations).where(s.locations.c.id == record_id), s.locations, user)
    if "admin" not in user["permissions"]:
        query = query.where(s.locations.c.id.in_(scope(select(s.farms.c.location_id), s.farms, user)))
    row = db.execute(query).mappings().first()
    if row is None:
        raise HTTPException(404, "Location not found")
    item = _enrich_locations(db, user, [dict(row)])[0]
    farms = db.execute(
        scope(select(s.farms.c.id, s.farms.c.code, s.farms.c.name, s.farms.c.status)
              .where(s.farms.c.location_id == record_id), s.farms, user)
    ).mappings().all()
    item["farms"] = [dict(f) for f in farms]
    return item


@router.post("/locations", status_code=201)
def create_location(body: LocationPayload, db=Depends(database), user=Depends(principal)):
    if "admin" not in user["permissions"] and "farm" not in user["permissions"]:
        raise HTTPException(403, "Permission required")
    values = _location_values(body)
    try:
        with db.begin_nested():
            row = db.execute(s.locations.insert().values(**values).returning(*s.locations.c)).mappings().one()
            audit(db, user, "create", s.locations, row["id"])
    except IntegrityError:
        raise HTTPException(409, "Location conflicts with an existing constraint") from None
    return _enrich_locations(db, user, [dict(row)])[0]


@router.put("/locations/{record_id}")
@router.patch("/locations/{record_id}")
def update_location(record_id: int, body: LocationPayload, db=Depends(database), user=Depends(principal)):
    if "admin" not in user["permissions"] and "farm" not in user["permissions"]:
        raise HTTPException(403, "Permission required")
    query = scope(select(s.locations.c.id).where(s.locations.c.id == record_id), s.locations, user)
    if "admin" not in user["permissions"]:
        query = query.where(s.locations.c.id.in_(scope(select(s.farms.c.location_id), s.farms, user)))
    if db.scalar(query) is None:
        raise HTTPException(404, "Location not found")
    values = _location_values(body)
    try:
        with db.begin_nested():
            row = db.execute(
                s.locations.update().where(s.locations.c.id == record_id).values(**values).returning(*s.locations.c)
            ).mappings().one()
            audit(db, user, "update", s.locations, record_id)
    except IntegrityError:
        raise HTTPException(409, "Location conflicts with an existing constraint") from None
    return _enrich_locations(db, user, [dict(row)])[0]


@router.post("/locations/{record_id}/archive")
def archive_location(record_id: int, db=Depends(database), user=Depends(principal)):
    if "admin" not in user["permissions"] and "farm" not in user["permissions"]:
        raise HTTPException(403, "Permission required")
    row = db.execute(
        s.locations.update().where(s.locations.c.id == record_id)
        .values(status="archived", archived_at=now()).returning(*s.locations.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Location not found")
    audit(db, user, "archive", s.locations, record_id)
    return dict(row)


@router.post("/locations/{record_id}/restore")
def restore_location(record_id: int, db=Depends(database), user=Depends(principal)):
    if "admin" not in user["permissions"] and "farm" not in user["permissions"]:
        raise HTTPException(403, "Permission required")
    row = db.execute(
        s.locations.update().where(s.locations.c.id == record_id)
        .values(status="active", archived_at=None).returning(*s.locations.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Location not found")
    audit(db, user, "restore", s.locations, record_id)
    return dict(row)


# ---------------------------------------------------------------------------
# 2. Farms (/farms)
# ---------------------------------------------------------------------------

class FarmPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    farm_type: str | None = Field(default=None, max_length=80)
    total_area_ha: float | None = Field(default=None, gt=0)
    manager_user_id: int | None = None
    location_id: int
    description: str | None = Field(default=None, max_length=2000)
    status: str = "active"
    registered_on: date | None = None
    boundary_geojson: dict[str, Any] | None = None


class ManagerAssignPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: int
    set_primary: bool = False


def _farm_values(db, body: FarmPayload) -> dict[str, Any]:
    if body.status not in OPERATIONAL_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(OPERATIONAL_STATUSES))}")
    validate_geojson(body.boundary_geojson)
    if db.scalar(select(s.locations.c.id).where(s.locations.c.id == body.location_id)) is None:
        raise HTTPException(422, "Selected location does not exist")
    if body.manager_user_id is not None:
        if db.scalar(select(s.users.c.id).where(s.users.c.id == body.manager_user_id, s.users.c.active.is_(True))) is None:
            raise HTTPException(422, "Selected farm manager does not exist or is inactive")
    return {
        "code": _clean_text(body.code),
        "name": body.name.strip(),
        "farm_type": _clean_text(body.farm_type),
        "total_area_ha": body.total_area_ha,
        "manager_user_id": body.manager_user_id,
        "location_id": body.location_id,
        "description": _clean_text(body.description),
        "status": body.status,
        "registered_on": body.registered_on,
        "boundary_geojson": body.boundary_geojson,
    }


def _farm_stats(db, farm_id: int) -> dict[str, Any]:
    total_zones = db.scalar(
        select(func.count()).select_from(s.zones).where(s.zones.c.farm_id == farm_id, s.zones.c.archived_at.is_(None))
    ) or 0
    total_blocks = db.scalar(
        select(func.count()).select_from(s.blocks).where(s.blocks.c.farm_id == farm_id, s.blocks.c.archived_at.is_(None))
    ) or 0
    active_batches = db.scalar(
        select(func.count()).select_from(s.batches).where(
            s.batches.c.farm_id == farm_id,
            s.batches.c.archived_at.is_(None),
            s.batches.c.status.in_(ACTIVE_BATCH_STATUSES),
        )
    ) or 0
    planted_area = db.scalar(
        select(func.coalesce(func.sum(s.batches.c.planted_area_ha), 0.0)).where(
            s.batches.c.farm_id == farm_id,
            s.batches.c.archived_at.is_(None),
            s.batches.c.status.in_(ACTIVE_BATCH_STATUSES),
        )
    ) or 0.0
    crop_rows = db.execute(
        select(s.crops.c.name).distinct()
        .select_from(s.batches.join(s.varieties, s.batches.c.variety_id == s.varieties.c.id).join(s.crops, s.varieties.c.crop_id == s.crops.c.id))
        .where(s.batches.c.farm_id == farm_id, s.batches.c.archived_at.is_(None))
        .order_by(s.crops.c.name)
    ).scalars().all()
    active_cycles = db.scalar(
        select(func.count()).select_from(s.cycles).where(
            s.cycles.c.farm_id == farm_id,
            s.cycles.c.archived_at.is_(None),
            s.cycles.c.status == "active",
        )
    ) or 0
    verified_kg = db.scalar(
        select(func.sum(s.harvests.c.weight_kg)).where(
            s.harvests.c.farm_id == farm_id,
            s.harvests.c.verified.is_(True),
        )
    )
    return {
        "total_zones": int(total_zones),
        "total_blocks": int(total_blocks),
        "active_batches": int(active_batches),
        "planted_area_ha": round(float(planted_area), 4),
        "cultivated_crops": list(crop_rows),
        "active_cycles": int(active_cycles),
        "verified_production_kg": round(float(verified_kg), 2) if verified_kg is not None else None,
    }


def _enrich_farms(db, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    loc_ids = {r["location_id"] for r in rows}
    locs = {
        r["id"]: dict(r)
        for r in db.execute(select(s.locations).where(s.locations.c.id.in_(loc_ids))).mappings()
    }
    mgr_ids = {r["manager_user_id"] for r in rows if r.get("manager_user_id")}
    mgrs = {}
    if mgr_ids:
        mgrs = {
            r["id"]: r["name"]
            for r in db.execute(select(s.users.c.id, s.users.c.name).where(s.users.c.id.in_(mgr_ids))).mappings()
        }
    enriched = []
    for r in rows:
        loc = locs.get(r["location_id"], {})
        enriched.append({
            **r,
            "location_label": _location_label(loc) if loc else "",
            "province": loc.get("province"),
            "district": loc.get("district"),
            "latitude": loc.get("latitude"),
            "longitude": loc.get("longitude"),
            "manager_name": mgrs.get(r.get("manager_user_id")),
            "stats": _farm_stats(db, r["id"]),
        })
    return enriched


@router.get("/farms/managers/candidates")
def manager_candidates(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    rows = db.execute(
        select(s.users.c.id, s.users.c.name, s.users.c.email, s.roles.c.name.label("role"))
        .select_from(s.users.join(s.roles, s.users.c.role_id == s.roles.c.id))
        .where(s.users.c.active.is_(True))
        .order_by(s.users.c.name)
    ).mappings()
    return [dict(r) for r in rows]


@router.get("/farms")
def list_farms(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
               offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = filtered(scope(select(s.farms), s.farms, user), s.farms, filters)
    rows = [dict(r) for r in db.execute(query.order_by(s.farms.c.id.desc()).offset(offset).limit(limit)).mappings()]
    return _enrich_farms(db, rows)


@router.get("/farms/{record_id}")
def get_farm(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    row = db.execute(scope(select(s.farms).where(s.farms.c.id == record_id), s.farms, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Farm not found")
    item = _enrich_farms(db, [dict(row)])[0]
    loc = db.execute(select(s.locations).where(s.locations.c.id == row["location_id"])).mappings().first()
    item["location"] = dict(loc) if loc else None
    item["zones"] = [dict(z) for z in db.execute(
        select(s.zones).where(s.zones.c.farm_id == record_id, s.zones.c.archived_at.is_(None)).order_by(s.zones.c.name)
    ).mappings()]
    item["blocks"] = [dict(b) for b in db.execute(
        select(s.blocks).where(s.blocks.c.farm_id == record_id, s.blocks.c.archived_at.is_(None)).order_by(s.blocks.c.name)
    ).mappings()]
    item["cycles"] = [dict(c) for c in db.execute(
        select(s.cycles).where(s.cycles.c.farm_id == record_id, s.cycles.c.archived_at.is_(None)).order_by(s.cycles.c.year.desc())
    ).mappings()]
    item["active_batches"] = _enrich_batches(db, [dict(b) for b in db.execute(
        select(s.batches).where(
            s.batches.c.farm_id == record_id,
            s.batches.c.archived_at.is_(None),
            s.batches.c.status.in_(ACTIVE_BATCH_STATUSES),
        ).order_by(s.batches.c.id.desc())
    ).mappings()])
    managers = db.execute(
        select(s.users.c.id, s.users.c.name, s.users.c.email, s.roles.c.name.label("role"))
        .select_from(s.farm_access.join(s.users, s.farm_access.c.user_id == s.users.c.id).join(s.roles, s.users.c.role_id == s.roles.c.id))
        .where(s.farm_access.c.farm_id == record_id)
        .order_by(s.users.c.name)
    ).mappings()
    item["assigned_managers"] = [dict(m) for m in managers]
    return item


@router.post("/farms", status_code=201)
def create_farm(body: FarmPayload, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    values = _farm_values(db, body)
    try:
        with db.begin_nested():
            row = db.execute(s.farms.insert().values(**values).returning(*s.farms.c)).mappings().one()
            if values["manager_user_id"] is not None:
                exists = db.scalar(select(s.farm_access.c.id).where(
                    s.farm_access.c.farm_id == row["id"],
                    s.farm_access.c.user_id == values["manager_user_id"],
                ))
                if exists is None:
                    db.execute(s.farm_access.insert().values(farm_id=row["id"], user_id=values["manager_user_id"]))
            audit(db, user, "create", s.farms, row["id"], row["id"])
    except IntegrityError:
        raise HTTPException(409, "Farm code conflicts with an existing farm") from None
    return _enrich_farms(db, [dict(row)])[0]


@router.put("/farms/{record_id}")
@router.patch("/farms/{record_id}")
def update_farm(record_id: int, body: FarmPayload, db=Depends(database), user=Depends(principal)):
    _check_farm_edit_access(db, user, record_id)
    values = _farm_values(db, body)
    try:
        with db.begin_nested():
            row = db.execute(
                s.farms.update().where(s.farms.c.id == record_id).values(**values).returning(*s.farms.c)
            ).mappings().first()
            if row is None:
                raise HTTPException(404, "Farm not found")
            if values["manager_user_id"] is not None:
                exists = db.scalar(select(s.farm_access.c.id).where(
                    s.farm_access.c.farm_id == record_id,
                    s.farm_access.c.user_id == values["manager_user_id"],
                ))
                if exists is None:
                    db.execute(s.farm_access.insert().values(farm_id=record_id, user_id=values["manager_user_id"]))
            audit(db, user, "update", s.farms, record_id, record_id)
    except IntegrityError:
        raise HTTPException(409, "Farm code conflicts with an existing farm") from None
    return _enrich_farms(db, [dict(row)])[0]


@router.post("/farms/{record_id}/archive")
def archive_farm(record_id: int, db=Depends(database), user=Depends(principal)):
    _check_farm_edit_access(db, user, record_id)
    row = db.execute(
        s.farms.update().where(s.farms.c.id == record_id)
        .values(status="archived", archived_at=now()).returning(*s.farms.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Farm not found")
    audit(db, user, "archive", s.farms, record_id, record_id)
    return _enrich_farms(db, [dict(row)])[0]


@router.post("/farms/{record_id}/restore")
def restore_farm(record_id: int, db=Depends(database), user=Depends(principal)):
    _check_farm_edit_access(db, user, record_id)
    row = db.execute(
        s.farms.update().where(s.farms.c.id == record_id)
        .values(status="active", archived_at=None).returning(*s.farms.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Farm not found")
    audit(db, user, "restore", s.farms, record_id, record_id)
    return _enrich_farms(db, [dict(row)])[0]


@router.post("/farms/{record_id}/managers", status_code=201)
def assign_farm_manager(record_id: int, body: ManagerAssignPayload, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    check_farm(db, user, record_id)
    if db.scalar(select(s.users.c.id).where(s.users.c.id == body.user_id, s.users.c.active.is_(True))) is None:
        raise HTTPException(422, "User does not exist or is inactive")
    exists = db.scalar(select(s.farm_access.c.id).where(
        s.farm_access.c.farm_id == record_id, s.farm_access.c.user_id == body.user_id
    ))
    if exists is None:
        db.execute(s.farm_access.insert().values(farm_id=record_id, user_id=body.user_id))
    if body.set_primary:
        db.execute(s.farms.update().where(s.farms.c.id == record_id).values(manager_user_id=body.user_id))
    audit(db, user, "assign_manager", s.farms, record_id, record_id)
    return {"farm_id": record_id, "user_id": body.user_id, "assigned": True}


@router.delete("/farms/{record_id}/managers/{manager_id}")
def remove_farm_manager(record_id: int, manager_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    check_farm(db, user, record_id)
    db.execute(s.farm_access.delete().where(
        s.farm_access.c.farm_id == record_id, s.farm_access.c.user_id == manager_id
    ))
    db.execute(s.farms.update().where(
        s.farms.c.id == record_id, s.farms.c.manager_user_id == manager_id
    ).values(manager_user_id=None))
    audit(db, user, "remove_manager", s.farms, record_id, record_id)
    return {"farm_id": record_id, "user_id": manager_id, "assigned": False}


# ---------------------------------------------------------------------------
# 3. Zones (/zones)
# ---------------------------------------------------------------------------

class ZonePayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    farm_id: int
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    area_ha: float | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=2000)
    boundary_geojson: dict[str, Any] | None = None
    status: str = "active"


def _zone_values(db, user, body: ZonePayload) -> dict[str, Any]:
    check_farm(db, user, body.farm_id)
    if body.status not in OPERATIONAL_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(OPERATIONAL_STATUSES))}")
    validate_geojson(body.boundary_geojson)
    return {
        "farm_id": body.farm_id,
        "code": _clean_text(body.code),
        "name": body.name.strip(),
        "area_ha": body.area_ha,
        "description": _clean_text(body.description),
        "boundary_geojson": body.boundary_geojson,
        "status": body.status,
    }


def _enrich_zones(db, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    farm_ids = {r["farm_id"] for r in rows}
    farm_names = dict(db.execute(select(s.farms.c.id, s.farms.c.name).where(s.farms.c.id.in_(farm_ids))).all())
    enriched = []
    for r in rows:
        zid = r["id"]
        b_stats = db.execute(
            select(func.count(), func.coalesce(func.sum(s.blocks.c.area_ha), 0.0))
            .where(s.blocks.c.zone_id == zid, s.blocks.c.archived_at.is_(None))
        ).one()
        active_batches = db.scalar(
            select(func.count()).select_from(s.batches.join(s.blocks, s.batches.c.block_id == s.blocks.c.id))
            .where(s.blocks.c.zone_id == zid, s.batches.c.archived_at.is_(None), s.batches.c.status.in_(ACTIVE_BATCH_STATUSES))
        ) or 0
        verified_kg = db.scalar(
            select(func.sum(s.harvests.c.weight_kg))
            .select_from(s.harvests.join(s.batches, s.harvests.c.batch_id == s.batches.c.id).join(s.blocks, s.batches.c.block_id == s.blocks.c.id))
            .where(s.blocks.c.zone_id == zid, s.harvests.c.verified.is_(True))
        )
        enriched.append({
            **r,
            "farm_name": farm_names.get(r["farm_id"], ""),
            "block_count": int(b_stats[0]),
            "total_block_area_ha": round(float(b_stats[1]), 4),
            "active_batch_count": int(active_batches),
            "verified_production_kg": round(float(verified_kg), 2) if verified_kg is not None else None,
        })
    return enriched


@router.get("/zones")
def list_zones(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
               offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = filtered(scope(select(s.zones), s.zones, user), s.zones, filters)
    rows = [dict(r) for r in db.execute(query.order_by(s.zones.c.id.desc()).offset(offset).limit(limit)).mappings()]
    return _enrich_zones(db, rows)


@router.get("/zones/{record_id}")
def get_zone(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    row = db.execute(scope(select(s.zones).where(s.zones.c.id == record_id), s.zones, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Zone not found")
    item = _enrich_zones(db, [dict(row)])[0]
    blocks = [dict(b) for b in db.execute(
        select(s.blocks).where(s.blocks.c.zone_id == record_id, s.blocks.c.archived_at.is_(None)).order_by(s.blocks.c.name)
    ).mappings()]
    item["blocks"] = _enrich_blocks(db, blocks)
    return item


@router.post("/zones", status_code=201)
def create_zone(body: ZonePayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    values = _zone_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(s.zones.insert().values(**values).returning(*s.zones.c)).mappings().one()
            audit(db, user, "create", s.zones, row["id"], values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A zone with this name or code already exists in this farm") from None
    return _enrich_zones(db, [dict(row)])[0]


@router.put("/zones/{record_id}")
@router.patch("/zones/{record_id}")
def update_zone(record_id: int, body: ZonePayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    old_farm = db.execute(scope(select(s.zones.c.farm_id).where(s.zones.c.id == record_id), s.zones, user)).scalar()
    if old_farm is None:
        raise HTTPException(404, "Zone not found")
    if old_farm != body.farm_id:
        raise HTTPException(422, "Farm cannot change after creation")
    values = _zone_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(
                scope(s.zones.update().where(s.zones.c.id == record_id), s.zones, user)
                .values(**values).returning(*s.zones.c)
            ).mappings().one()
            audit(db, user, "update", s.zones, record_id, values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A zone with this name or code already exists in this farm") from None
    return _enrich_zones(db, [dict(row)])[0]


@router.post("/zones/{record_id}/archive")
def archive_zone(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.zones.update().where(s.zones.c.id == record_id), s.zones, user)
        .values(status="archived", archived_at=now()).returning(*s.zones.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Zone not found")
    audit(db, user, "archive", s.zones, record_id, row["farm_id"])
    return _enrich_zones(db, [dict(row)])[0]


@router.post("/zones/{record_id}/restore")
def restore_zone(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.zones.update().where(s.zones.c.id == record_id), s.zones, user)
        .values(status="active", archived_at=None).returning(*s.zones.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Zone not found")
    audit(db, user, "restore", s.zones, record_id, row["farm_id"])
    return _enrich_zones(db, [dict(row)])[0]


# ---------------------------------------------------------------------------
# 4. Blocks (/blocks)
# ---------------------------------------------------------------------------

class BlockPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    farm_id: int
    zone_id: int
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    area_ha: float | None = Field(default=None, gt=0)
    soil_type: str | None = Field(default=None, max_length=120)
    irrigation_type: str | None = Field(default=None, max_length=120)
    boundary_geojson: dict[str, Any] | None = None
    status: str = "active"
    notes: str | None = Field(default=None, max_length=2000)


def _block_values(db, user, body: BlockPayload) -> dict[str, Any]:
    check_farm(db, user, body.farm_id)
    zone_farm = db.scalar(select(s.zones.c.farm_id).where(s.zones.c.id == body.zone_id))
    if zone_farm is None or zone_farm != body.farm_id:
        raise HTTPException(422, "Invalid zone_id for this farm")
    if body.status not in OPERATIONAL_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(OPERATIONAL_STATUSES))}")
    validate_geojson(body.boundary_geojson)
    return {
        "farm_id": body.farm_id,
        "zone_id": body.zone_id,
        "code": _clean_text(body.code),
        "name": body.name.strip(),
        "area_ha": body.area_ha,
        "soil_type": _clean_text(body.soil_type),
        "irrigation_type": _clean_text(body.irrigation_type),
        "boundary_geojson": body.boundary_geojson,
        "status": body.status,
        "notes": _clean_text(body.notes),
    }


def _enrich_blocks(db, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    farm_ids = {r["farm_id"] for r in rows}
    zone_ids = {r["zone_id"] for r in rows}
    farm_names = dict(db.execute(select(s.farms.c.id, s.farms.c.name).where(s.farms.c.id.in_(farm_ids))).all())
    zone_names = dict(db.execute(select(s.zones.c.id, s.zones.c.name).where(s.zones.c.id.in_(zone_ids))).all())
    enriched = []
    for r in rows:
        bid = r["id"]
        active = db.execute(
            select(s.batches.c.id, s.batches.c.code, s.crops.c.name.label("crop"), s.varieties.c.name.label("variety"))
            .select_from(
                s.batches.join(s.varieties, s.batches.c.variety_id == s.varieties.c.id)
                .join(s.crops, s.varieties.c.crop_id == s.crops.c.id)
            )
            .where(s.batches.c.block_id == bid, s.batches.c.archived_at.is_(None), s.batches.c.status.in_(ACTIVE_BATCH_STATUSES))
            .order_by(s.batches.c.id.desc())
        ).mappings().all()
        enriched.append({
            **r,
            "farm_name": farm_names.get(r["farm_id"], ""),
            "zone_name": zone_names.get(r["zone_id"], ""),
            "active_batch_count": len(active),
            "current_crop": active[0]["crop"] if active else None,
            "current_variety": active[0]["variety"] if active else None,
            "current_batch_code": active[0]["code"] if active else None,
        })
    return enriched


@router.get("/blocks")
def list_blocks(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
                offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = filtered(scope(select(s.blocks), s.blocks, user), s.blocks, filters)
    rows = [dict(r) for r in db.execute(query.order_by(s.blocks.c.id.desc()).offset(offset).limit(limit)).mappings()]
    return _enrich_blocks(db, rows)


@router.get("/blocks/{record_id}")
def get_block(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    row = db.execute(scope(select(s.blocks).where(s.blocks.c.id == record_id), s.blocks, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Block not found")
    item = _enrich_blocks(db, [dict(row)])[0]
    batch_rows = [dict(b) for b in db.execute(
        select(s.batches).where(s.batches.c.block_id == record_id).order_by(s.batches.c.id.desc())
    ).mappings()]
    item["batches"] = _enrich_batches(db, batch_rows)
    batch_ids = [b["id"] for b in batch_rows]
    if batch_ids:
        item["observations"] = [dict(o) for o in db.execute(
            select(s.observations).where(s.observations.c.batch_id.in_(batch_ids)).order_by(s.observations.c.observed_on.desc()).limit(25)
        ).mappings()]
        item["quality_records"] = [dict(q) for q in db.execute(
            select(s.quality_records).where(s.quality_records.c.batch_id.in_(batch_ids)).order_by(s.quality_records.c.observed_on.desc()).limit(25)
        ).mappings()]
        item["harvests"] = [dict(h) for h in db.execute(
            select(s.harvests).where(s.harvests.c.batch_id.in_(batch_ids)).order_by(s.harvests.c.observed_on.desc()).limit(50)
        ).mappings()]
        item["predictions"] = [dict(p) for p in db.execute(
            select(s.predictions).where(s.predictions.c.batch_id.in_(batch_ids)).order_by(s.predictions.c.id.desc()).limit(25)
        ).mappings()]
    else:
        item["observations"] = []
        item["quality_records"] = []
        item["harvests"] = []
        item["predictions"] = []
    return item


@router.post("/blocks", status_code=201)
def create_block(body: BlockPayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    values = _block_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(s.blocks.insert().values(**values).returning(*s.blocks.c)).mappings().one()
            audit(db, user, "create", s.blocks, row["id"], values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A block with this name already exists in this zone, or code already exists in this farm") from None
    return _enrich_blocks(db, [dict(row)])[0]


@router.put("/blocks/{record_id}")
@router.patch("/blocks/{record_id}")
def update_block(record_id: int, body: BlockPayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    old_farm = db.execute(scope(select(s.blocks.c.farm_id).where(s.blocks.c.id == record_id), s.blocks, user)).scalar()
    if old_farm is None:
        raise HTTPException(404, "Block not found")
    if old_farm != body.farm_id:
        raise HTTPException(422, "Farm cannot change after creation")
    values = _block_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(
                scope(s.blocks.update().where(s.blocks.c.id == record_id), s.blocks, user)
                .values(**values).returning(*s.blocks.c)
            ).mappings().one()
            audit(db, user, "update", s.blocks, record_id, values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A block with this name already exists in this zone, or code already exists in this farm") from None
    return _enrich_blocks(db, [dict(row)])[0]


@router.post("/blocks/{record_id}/archive")
def archive_block(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.blocks.update().where(s.blocks.c.id == record_id), s.blocks, user)
        .values(status="archived", archived_at=now()).returning(*s.blocks.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Block not found")
    audit(db, user, "archive", s.blocks, record_id, row["farm_id"])
    return _enrich_blocks(db, [dict(row)])[0]


@router.post("/blocks/{record_id}/restore")
def restore_block(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.blocks.update().where(s.blocks.c.id == record_id), s.blocks, user)
        .values(status="active", archived_at=None).returning(*s.blocks.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Block not found")
    audit(db, user, "restore", s.blocks, record_id, row["farm_id"])
    return _enrich_blocks(db, [dict(row)])[0]


# ---------------------------------------------------------------------------
# 5. Production Cycles (/cycles)
# ---------------------------------------------------------------------------

class CyclePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    farm_id: int
    code: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    season: str = Field(min_length=1, max_length=160)
    year: int = Field(ge=1990, le=2100)
    planned_start_date: date | None = None
    planned_end_date: date | None = None
    actual_start_date: date | None = None
    actual_end_date: date | None = None
    status: str = "planned"
    objectives: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=2000)


def _cycle_values(db, user, body: CyclePayload) -> dict[str, Any]:
    check_farm(db, user, body.farm_id)
    if body.status not in CYCLE_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(CYCLE_STATUSES))}")
    if body.planned_start_date and body.planned_end_date and body.planned_end_date < body.planned_start_date:
        raise HTTPException(422, "Planned end date must be on or after planned start date")
    if body.actual_start_date and body.actual_end_date and body.actual_end_date < body.actual_start_date:
        raise HTTPException(422, "Actual end date must be on or after actual start date")
    return {
        "farm_id": body.farm_id,
        "code": _clean_text(body.code),
        "name": body.name.strip(),
        "season": body.season.strip(),
        "year": body.year,
        "planned_start_date": body.planned_start_date,
        "planned_end_date": body.planned_end_date,
        "actual_start_date": body.actual_start_date,
        "actual_end_date": body.actual_end_date,
        "status": body.status,
        "objectives": _clean_text(body.objectives),
        "notes": _clean_text(body.notes),
    }


def _enrich_cycles(db, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    farm_ids = {r["farm_id"] for r in rows}
    farm_names = dict(db.execute(select(s.farms.c.id, s.farms.c.name).where(s.farms.c.id.in_(farm_ids))).all())
    enriched = []
    for r in rows:
        cid = r["id"]
        b_stats = db.execute(
            select(func.count(), func.coalesce(func.sum(s.batches.c.planted_area_ha), 0.0))
            .where(s.batches.c.cycle_id == cid, s.batches.c.archived_at.is_(None))
        ).one()
        crops = db.execute(
            select(s.crops.c.name).distinct()
            .select_from(s.batches.join(s.varieties, s.batches.c.variety_id == s.varieties.c.id).join(s.crops, s.varieties.c.crop_id == s.crops.c.id))
            .where(s.batches.c.cycle_id == cid, s.batches.c.archived_at.is_(None))
            .order_by(s.crops.c.name)
        ).scalars().all()
        verified_kg = db.scalar(
            select(func.sum(s.harvests.c.weight_kg))
            .select_from(s.harvests.join(s.batches, s.harvests.c.batch_id == s.batches.c.id))
            .where(s.batches.c.cycle_id == cid, s.harvests.c.verified.is_(True))
        )
        forecast_count = db.scalar(
            select(func.count()).select_from(s.predictions.join(s.batches, s.predictions.c.batch_id == s.batches.c.id))
            .where(s.batches.c.cycle_id == cid)
        ) or 0
        enriched.append({
            **r,
            "farm_name": farm_names.get(r["farm_id"], ""),
            "batch_count": int(b_stats[0]),
            "cultivated_area_ha": round(float(b_stats[1]), 4),
            "crops": list(crops),
            "verified_production_kg": round(float(verified_kg), 2) if verified_kg is not None else None,
            "forecast_count": int(forecast_count),
        })
    return enriched


@router.get("/cycles")
def list_cycles(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
                offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = filtered(scope(select(s.cycles), s.cycles, user), s.cycles, filters)
    rows = [dict(r) for r in db.execute(query.order_by(s.cycles.c.year.desc(), s.cycles.c.id.desc()).offset(offset).limit(limit)).mappings()]
    return _enrich_cycles(db, rows)


@router.get("/cycles/{record_id}")
def get_cycle(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    row = db.execute(scope(select(s.cycles).where(s.cycles.c.id == record_id), s.cycles, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Production cycle not found")
    item = _enrich_cycles(db, [dict(row)])[0]
    batch_rows = [dict(b) for b in db.execute(
        select(s.batches).where(s.batches.c.cycle_id == record_id).order_by(s.batches.c.id.desc())
    ).mappings()]
    item["batches"] = _enrich_batches(db, batch_rows)
    batch_ids = [b["id"] for b in batch_rows]
    item["forecasts"] = [dict(p) for p in db.execute(
        select(s.predictions).where(s.predictions.c.batch_id.in_(batch_ids)).order_by(s.predictions.c.id.desc()).limit(50)
    ).mappings()] if batch_ids else []
    siblings = [dict(c) for c in db.execute(
        select(s.cycles).where(s.cycles.c.farm_id == row["farm_id"], s.cycles.c.archived_at.is_(None))
        .order_by(s.cycles.c.year.asc(), s.cycles.c.id.asc())
    ).mappings()]
    item["comparison"] = [
        {
            "id": s_item["id"],
            "name": s_item["name"],
            "year": s_item["year"],
            "season": s_item["season"],
            "cultivated_area_ha": s_item["cultivated_area_ha"],
            "verified_production_kg": s_item["verified_production_kg"] or 0.0,
        }
        for s_item in _enrich_cycles(db, siblings)
    ]
    return item


@router.post("/cycles", status_code=201)
def create_cycle(body: CyclePayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    values = _cycle_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(s.cycles.insert().values(**values).returning(*s.cycles.c)).mappings().one()
            audit(db, user, "create", s.cycles, row["id"], values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "Cycle code conflicts with an existing cycle in this farm") from None
    return _enrich_cycles(db, [dict(row)])[0]


@router.put("/cycles/{record_id}")
@router.patch("/cycles/{record_id}")
def update_cycle(record_id: int, body: CyclePayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    old_farm = db.execute(scope(select(s.cycles.c.farm_id).where(s.cycles.c.id == record_id), s.cycles, user)).scalar()
    if old_farm is None:
        raise HTTPException(404, "Production cycle not found")
    if old_farm != body.farm_id:
        raise HTTPException(422, "Farm cannot change after creation")
    values = _cycle_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(
                scope(s.cycles.update().where(s.cycles.c.id == record_id), s.cycles, user)
                .values(**values).returning(*s.cycles.c)
            ).mappings().one()
            audit(db, user, "update", s.cycles, record_id, values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "Cycle code conflicts with an existing cycle in this farm") from None
    return _enrich_cycles(db, [dict(row)])[0]


@router.post("/cycles/{record_id}/activate")
def activate_cycle(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(scope(select(s.cycles).where(s.cycles.c.id == record_id), s.cycles, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Production cycle not found")
    updates: dict[str, Any] = {"status": "active", "archived_at": None}
    if row["actual_start_date"] is None:
        updates["actual_start_date"] = now().date()
    updated = db.execute(
        s.cycles.update().where(s.cycles.c.id == record_id).values(**updates).returning(*s.cycles.c)
    ).mappings().one()
    audit(db, user, "activate", s.cycles, record_id, updated["farm_id"])
    return _enrich_cycles(db, [dict(updated)])[0]


@router.post("/cycles/{record_id}/complete")
def complete_cycle(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(scope(select(s.cycles).where(s.cycles.c.id == record_id), s.cycles, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Production cycle not found")
    updates: dict[str, Any] = {"status": "completed"}
    if row["actual_end_date"] is None:
        today = now().date()
        start = row["actual_start_date"]
        updates["actual_end_date"] = today if (start is None or today >= start) else start
    updated = db.execute(
        s.cycles.update().where(s.cycles.c.id == record_id).values(**updates).returning(*s.cycles.c)
    ).mappings().one()
    audit(db, user, "complete", s.cycles, record_id, updated["farm_id"])
    return _enrich_cycles(db, [dict(updated)])[0]


@router.post("/cycles/{record_id}/archive")
def archive_cycle(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.cycles.update().where(s.cycles.c.id == record_id), s.cycles, user)
        .values(status="archived", archived_at=now()).returning(*s.cycles.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Production cycle not found")
    audit(db, user, "archive", s.cycles, record_id, row["farm_id"])
    return _enrich_cycles(db, [dict(row)])[0]


@router.post("/cycles/{record_id}/restore")
def restore_cycle(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.cycles.update().where(s.cycles.c.id == record_id), s.cycles, user)
        .values(status="planned", archived_at=None).returning(*s.cycles.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Production cycle not found")
    audit(db, user, "restore", s.cycles, record_id, row["farm_id"])
    return _enrich_cycles(db, [dict(row)])[0]


# ---------------------------------------------------------------------------
# 6. Planting Batches (/batches)
# ---------------------------------------------------------------------------

class BatchPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    farm_id: int
    block_id: int
    variety_id: int
    cycle_id: int
    code: str = Field(min_length=1, max_length=64)
    planned_planting_date: date | None = None
    planted_on: date | None = None
    transplanted_on: date | None = None
    planted_area_ha: float | None = Field(default=None, gt=0)
    plant_count: int | None = Field(default=None, gt=0)
    expected_harvest_date: date | None = None
    completed_on: date | None = None
    status: str | None = None
    notes: str | None = Field(default=None, max_length=2000)


def _batch_values(db, user, body: BatchPayload, *, exclude_batch_id: int | None = None) -> dict[str, Any]:
    check_farm(db, user, body.farm_id)
    block_farm = db.scalar(select(s.blocks.c.farm_id).where(s.blocks.c.id == body.block_id))
    if block_farm is None or block_farm != body.farm_id:
        raise HTTPException(422, "Invalid block_id for this farm")
    cycle_farm = db.scalar(select(s.cycles.c.farm_id).where(s.cycles.c.id == body.cycle_id))
    if cycle_farm is None or cycle_farm != body.farm_id:
        raise HTTPException(422, "Invalid cycle_id for this farm")
    if db.scalar(select(s.varieties.c.id).where(s.varieties.c.id == body.variety_id)) is None:
        raise HTTPException(422, "Selected crop variety does not exist")

    if body.planted_on is None and body.planned_planting_date is None:
        raise HTTPException(422, "Provide either a planned planting date or an actual planting date")

    status = body.status or ("planted" if body.planted_on is not None else "planned")
    if status not in BATCH_STATUSES:
        raise HTTPException(422, f"Invalid status. Must be one of: {', '.join(sorted(BATCH_STATUSES))}")

    effective_start = body.planted_on or body.planned_planting_date
    if body.transplanted_on and body.planted_on and body.transplanted_on < body.planted_on:
        raise HTTPException(422, "Transplanting date cannot precede actual planting date")
    if body.expected_harvest_date and effective_start and body.expected_harvest_date < effective_start:
        raise HTTPException(422, "Expected harvest date cannot precede planting date")
    if body.completed_on and effective_start and body.completed_on < effective_start:
        raise HTTPException(422, "Completion date cannot precede planting date")

    effective_end = body.completed_on or body.expected_harvest_date
    if effective_start is not None:
        _check_batch_area_capacity(
            db,
            block_id=body.block_id,
            farm_id=body.farm_id,
            start_date=effective_start,
            end_date=effective_end,
            area_ha=body.planted_area_ha,
            status=status,
            exclude_batch_id=exclude_batch_id,
        )

    return {
        "farm_id": body.farm_id,
        "block_id": body.block_id,
        "variety_id": body.variety_id,
        "cycle_id": body.cycle_id,
        "code": body.code.strip(),
        "planned_planting_date": body.planned_planting_date,
        "planted_on": body.planted_on,
        "transplanted_on": body.transplanted_on,
        "planted_area_ha": body.planted_area_ha,
        "plant_count": body.plant_count,
        "expected_harvest_date": body.expected_harvest_date,
        "completed_on": body.completed_on,
        "status": status,
        "notes": _clean_text(body.notes),
    }


def _enrich_batches(db, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not rows:
        return []
    farm_ids = {r["farm_id"] for r in rows}
    block_ids = {r["block_id"] for r in rows}
    cycle_ids = {r["cycle_id"] for r in rows}
    var_ids = {r["variety_id"] for r in rows}

    farms_map = dict(db.execute(select(s.farms.c.id, s.farms.c.name).where(s.farms.c.id.in_(farm_ids))).all())
    blocks_map = {
        r["id"]: dict(r)
        for r in db.execute(
            select(s.blocks.c.id, s.blocks.c.name, s.blocks.c.area_ha, s.blocks.c.zone_id, s.zones.c.name.label("zone_name"))
            .select_from(s.blocks.join(s.zones, s.blocks.c.zone_id == s.zones.c.id))
            .where(s.blocks.c.id.in_(block_ids))
        ).mappings()
    }
    cycles_map = dict(db.execute(select(s.cycles.c.id, s.cycles.c.name).where(s.cycles.c.id.in_(cycle_ids))).all())
    vars_map = {
        r["id"]: dict(r)
        for r in db.execute(
            select(s.varieties.c.id, s.varieties.c.name, s.varieties.c.crop_id, s.crops.c.name.label("crop_name"))
            .select_from(s.varieties.join(s.crops, s.varieties.c.crop_id == s.crops.c.id))
            .where(s.varieties.c.id.in_(var_ids))
        ).mappings()
    }
    enriched = []
    for r in rows:
        blk = blocks_map.get(r["block_id"], {})
        var = vars_map.get(r["variety_id"], {})
        dap, dat = _compute_dap_dat(r)
        enriched.append({
            **r,
            "farm_name": farms_map.get(r["farm_id"], ""),
            "zone_id": blk.get("zone_id"),
            "zone_name": blk.get("zone_name", ""),
            "block_name": blk.get("name", ""),
            "block_area_ha": blk.get("area_ha"),
            "cycle_name": cycles_map.get(r["cycle_id"], ""),
            "crop_id": var.get("crop_id"),
            "crop_name": var.get("crop_name", ""),
            "variety_name": var.get("name", ""),
            "dap": dap,
            "dat": dat,
            "effective_planting_date": r.get("planted_on") or r.get("planned_planting_date"),
            "pre_season_ready": bool(r.get("planned_planting_date") or r.get("planted_on")),
            "in_season_ready": bool(r.get("planted_on") or r.get("transplanted_on")),
        })
    return enriched


@router.get("/batches")
def list_batches(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
                 offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = filtered(scope(select(s.batches), s.batches, user), s.batches, filters)
    rows = [dict(r) for r in db.execute(query.order_by(s.batches.c.id.desc()).offset(offset).limit(limit)).mappings()]
    return _enrich_batches(db, rows)


@router.get("/batches/{record_id}")
def get_batch(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    row = db.execute(scope(select(s.batches).where(s.batches.c.id == record_id), s.batches, user)).mappings().first()
    if row is None:
        raise HTTPException(404, "Planting batch not found")
    item = _enrich_batches(db, [dict(row)])[0]
    item["stages"] = [dict(st) for st in db.execute(
        select(s.stages).where(s.stages.c.variety_id == row["variety_id"]).order_by(s.stages.c.sequence)
    ).mappings()]
    for key, tbl in (
        ("observations", s.observations),
        ("quality_records", s.quality_records),
        ("weather", s.weather),
        ("soil", s.soil),
        ("harvests", s.harvests),
    ):
        item[key] = [dict(x) for x in db.execute(
            select(tbl).where(tbl.c.batch_id == record_id).order_by(tbl.c.observed_on.desc()).limit(50)
        ).mappings()]
    item["predictions"] = [dict(p) for p in db.execute(
        select(s.predictions).where(s.predictions.c.batch_id == record_id).order_by(s.predictions.c.id.desc()).limit(25)
    ).mappings()]
    return item


@router.post("/batches", status_code=201)
def create_batch(body: BatchPayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    values = _batch_values(db, user, body)
    try:
        with db.begin_nested():
            row = db.execute(s.batches.insert().values(**values).returning(*s.batches.c)).mappings().one()
            audit(db, user, "create", s.batches, row["id"], values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A planting batch with this code and planting date already exists in this block") from None
    return _enrich_batches(db, [dict(row)])[0]


@router.put("/batches/{record_id}")
@router.patch("/batches/{record_id}")
def update_batch(record_id: int, body: BatchPayload, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    old_farm = db.execute(scope(select(s.batches.c.farm_id).where(s.batches.c.id == record_id), s.batches, user)).scalar()
    if old_farm is None:
        raise HTTPException(404, "Planting batch not found")
    if old_farm != body.farm_id:
        raise HTTPException(422, "Farm cannot change after creation")
    values = _batch_values(db, user, body, exclude_batch_id=record_id)
    try:
        with db.begin_nested():
            row = db.execute(
                scope(s.batches.update().where(s.batches.c.id == record_id), s.batches, user)
                .values(**values).returning(*s.batches.c)
            ).mappings().one()
            audit(db, user, "update", s.batches, record_id, values["farm_id"])
    except IntegrityError:
        raise HTTPException(409, "A planting batch with this code and planting date already exists in this block") from None
    return _enrich_batches(db, [dict(row)])[0]


@router.post("/batches/{record_id}/archive")
def archive_batch(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.batches.update().where(s.batches.c.id == record_id), s.batches, user)
        .values(archived_at=now()).returning(*s.batches.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Planting batch not found")
    audit(db, user, "archive", s.batches, record_id, row["farm_id"])
    return _enrich_batches(db, [dict(row)])[0]


@router.post("/batches/{record_id}/restore")
def restore_batch(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "farm")
    row = db.execute(
        scope(s.batches.update().where(s.batches.c.id == record_id), s.batches, user)
        .values(archived_at=None).returning(*s.batches.c)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Planting batch not found")
    audit(db, user, "restore", s.batches, record_id, row["farm_id"])
    return _enrich_batches(db, [dict(row)])[0]
