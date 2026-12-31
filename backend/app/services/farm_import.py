"""Bulk CSV and Excel import for Farm Management entities with preview, mapping, and atomic commit."""
import csv
import hashlib
import io
import json
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zipfile import BadZipFile

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from openpyxl import Workbook, load_workbook
from openpyxl.utils.exceptions import InvalidFileException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.db import database
from app.models import schema as s
from app.security.access import audit, check_farm, principal, require, scope
from app.services.farm_management import (
    BATCH_STATUSES,
    CYCLE_STATUSES,
    OPERATIONAL_STATUSES,
    _check_batch_area_capacity,
    _validate_coords,
)

router = APIRouter(prefix="/farm-imports", tags=["farm management bulk import"])
MAX_UPLOAD = 8 * 1024 * 1024

TEMPLATES: dict[str, dict[str, Any]] = {
    "locations": {
        "columns": ["country", "province", "district", "commune", "village", "latitude", "longitude", "elevation_m", "data_source", "status"],
        "required": ["country", "province"],
        "instructions": "Country and Province are required. Provide both latitude and longitude (WGS84) or leave both blank. Do not fabricate GPS coordinates.",
    },
    "farms": {
        "columns": ["code", "name", "farm_type", "total_area_ha", "province", "district", "description", "registered_on", "status"],
        "required": ["name", "province"],
        "instructions": "Name and Province (matching an existing location) are required. Code must be unique if provided. total_area_ha must be positive.",
    },
    "zones": {
        "columns": ["farm", "code", "name", "area_ha", "description", "status"],
        "required": ["name"],
        "instructions": "Name is required. Provide Farm name/code in the column or select a target Farm in the import dialog. Duplicate names or codes inside the same farm are rejected.",
    },
    "blocks": {
        "columns": ["farm", "zone", "code", "name", "area_ha", "soil_type", "irrigation_type", "status", "notes"],
        "required": ["zone", "name"],
        "instructions": "Zone and Name are required. Farm can come from the column or selected target Farm. Blocks are permanent physical cultivation units.",
    },
    "cycles": {
        "columns": ["farm", "code", "name", "season", "year", "planned_start_date", "planned_end_date", "status", "objectives", "notes"],
        "required": ["name", "season", "year"],
        "instructions": "Name, Season (dry/rainy/custom), and Year are required. Dates use ISO format YYYY-MM-DD.",
    },
    "batches": {
        "columns": ["farm", "zone", "block", "cycle", "crop", "variety", "code", "planned_planting_date", "planted_on", "transplanted_on", "planted_area_ha", "plant_count", "expected_harvest_date", "status", "notes"],
        "required": ["block", "cycle", "variety", "code"],
        "instructions": "Block, Cycle, Variety, Code, and at least one of planned_planting_date or planted_on are required. Dates use ISO YYYY-MM-DD.",
    },
}


def _norm(value: Any) -> str:
    return str(value).strip().lower().replace(" ", "_").replace("-", "_") if value is not None else ""


def _parse_date(value: Any) -> date | None:
    if value is None or str(value).strip() == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    try:
        return date.fromisoformat(text)
    except ValueError as err:
        raise ValueError(f"Invalid ISO date '{text}' (expected YYYY-MM-DD)") from err


def _parse_float(value: Any, field: str) -> float | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        num = float(str(value).strip())
    except ValueError as err:
        raise ValueError(f"Invalid number for {field}: '{value}'") from err
    return num


def _parse_int(value: Any, field: str) -> int | None:
    if value is None or str(value).strip() == "":
        return None
    try:
        num = float(str(value).strip())
        if not num.is_integer():
            raise ValueError
        return int(num)
    except ValueError as err:
        raise ValueError(f"Invalid integer for {field}: '{value}'") from err


def _read_table(filename: str, data: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        text = data.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise ValueError("CSV file has no header row")
        headers = [h.strip() for h in reader.fieldnames if h is not None]
        rows = [
            {k.strip(): (v.strip() if isinstance(v, str) else v) for k, v in row.items() if k is not None}
            for row in reader
            if any(str(v or "").strip() for v in row.values())
        ]
        return headers, rows
    if lower.endswith(".xlsx"):
        wb = load_workbook(io.BytesIO(data), data_only=True, read_only=True)
        try:
            ws = wb.active
            values = list(ws.iter_rows(values_only=True))
            if not values:
                raise ValueError("Excel sheet is empty")
            headers = [str(h).strip() if h is not None else "" for h in values[0]]
            if not any(headers):
                raise ValueError("Excel header row is empty")
            rows = []
            for raw in values[1:]:
                if not any(cell is not None and str(cell).strip() != "" for cell in raw):
                    continue
                row = {}
                for idx, h in enumerate(headers):
                    if not h:
                        continue
                    cell = raw[idx] if idx < len(raw) else None
                    row[h] = cell.strip() if isinstance(cell, str) else cell
                rows.append(row)
            return [h for h in headers if h], rows
        finally:
            wb.close()
    raise ValueError("Only .csv and .xlsx files are supported")


def _suggest_mapping(entity: str, headers: list[str]) -> dict[str, str]:
    target_cols = TEMPLATES[entity]["columns"]
    norm_headers = {_norm(h): h for h in headers}
    mapping: dict[str, str] = {}
    aliases = {
        "farm": ["farm", "farm_name", "farm_code"],
        "zone": ["zone", "zone_name", "zone_code"],
        "block": ["block", "block_name", "block_code"],
        "cycle": ["cycle", "cycle_name", "production_cycle"],
        "crop": ["crop", "crop_name"],
        "variety": ["variety", "variety_name", "crop_variety"],
        "area_ha": ["area_ha", "area", "zone_area_ha", "block_area_ha"],
        "total_area_ha": ["total_area_ha", "area_ha", "total_area"],
        "planted_area_ha": ["planted_area_ha", "planted_area", "area_ha"],
        "plant_count": ["plant_count", "plant_population", "population"],
    }
    for col in target_cols:
        candidates = aliases.get(col, [col])
        for cand in candidates:
            if cand in norm_headers:
                mapping[col] = norm_headers[cand]
                break
    return mapping


def _apply_mapping(raw_row: dict[str, Any], mapping: dict[str, str]) -> dict[str, Any]:
    return {target: raw_row.get(source) for target, source in mapping.items() if source}


def _check_entity_permission(user: dict[str, Any], entity: str) -> None:
    if entity not in TEMPLATES:
        raise HTTPException(422, f"Unsupported import entity: {entity}")
    if entity == "farms":
        require(user, "admin")
    elif entity == "locations":
        if "admin" not in user["permissions"] and "farm" not in user["permissions"]:
            raise HTTPException(403, "Permission required")
    else:
        require(user, "farm")


def _validate_and_prepare(
    db,
    user: dict[str, Any],
    entity: str,
    raw_rows: list[dict[str, Any]],
    mapping: dict[str, str],
    default_farm_id: int | None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, int]]:
    if default_farm_id is not None:
        check_farm(db, user, default_farm_id)

    # Preload lookups scoped to user
    farms_by_key: dict[str, dict[str, Any]] = {}
    for f in db.execute(scope(select(s.farms), s.farms, user)).mappings():
        farms_by_key[f["name"].strip().lower()] = dict(f)
        if f["code"]:
            farms_by_key[f["code"].strip().lower()] = dict(f)

    def resolve_farm(val: Any) -> dict[str, Any]:
        text = str(val).strip().lower() if val is not None and str(val).strip() else ""
        if text:
            if text in farms_by_key:
                return farms_by_key[text]
            raise ValueError(f"Farm '{val}' not found in your authorized scope")
        if default_farm_id is not None:
            for f in farms_by_key.values():
                if f["id"] == default_farm_id:
                    return f
        raise ValueError("Farm is required (select a default Farm or map the farm column)")

    locations_list = [dict(l) for l in db.execute(select(s.locations)).mappings()]
    zones_list = [dict(z) for z in db.execute(scope(select(s.zones), s.zones, user)).mappings()]
    blocks_list = [dict(b) for b in db.execute(scope(select(s.blocks), s.blocks, user)).mappings()]
    cycles_list = [dict(c) for c in db.execute(scope(select(s.cycles), s.cycles, user)).mappings()]
    varieties_list = [dict(v) for v in db.execute(
        select(s.varieties.c.id, s.varieties.c.name, s.varieties.c.crop_id, s.crops.c.name.label("crop_name"))
        .select_from(s.varieties.join(s.crops, s.varieties.c.crop_id == s.crops.c.id))
    ).mappings()]

    seen_keys: set[tuple] = set()
    preview_rows: list[dict[str, Any]] = []
    row_errors: list[dict[str, Any]] = []
    valid_count = 0
    dup_count = 0
    err_count = 0

    for idx, raw in enumerate(raw_rows, start=2):
        mapped = _apply_mapping(raw, mapping)
        errors: list[str] = []
        status = "valid"
        prepared: dict[str, Any] = {}
        try:
            if entity == "locations":
                country = str(mapped.get("country") or "").strip()
                province = str(mapped.get("province") or "").strip()
                if not country or not province:
                    raise ValueError("Missing required country or province")
                district = str(mapped.get("district") or "").strip() or None
                commune = str(mapped.get("commune") or "").strip() or None
                village = str(mapped.get("village") or "").strip() or None
                lat = _parse_float(mapped.get("latitude"), "latitude")
                lon = _parse_float(mapped.get("longitude"), "longitude")
                elev = _parse_float(mapped.get("elevation_m"), "elevation_m")
                _validate_coords(lat, lon, elev)
                rec_status = str(mapped.get("status") or "active").strip().lower()
                if rec_status not in OPERATIONAL_STATUSES:
                    raise ValueError(f"Invalid status '{rec_status}'")
                key = (country.lower(), province.lower(), (district or "").lower(), (commune or "").lower(), (village or "").lower())
                db_dup = any(
                    (l["country"].lower(), l["province"].lower(), (l["district"] or "").lower(), (l["commune"] or "").lower(), (l["village"] or "").lower()) == key
                    for l in locations_list
                )
                if key in seen_keys or db_dup:
                    status = "duplicate"
                seen_keys.add(key)
                prepared = {
                    "country": country, "province": province, "district": district,
                    "commune": commune, "village": village, "latitude": lat, "longitude": lon,
                    "elevation_m": elev, "data_source": str(mapped.get("data_source") or "").strip() or None,
                    "status": rec_status,
                }

            elif entity == "farms":
                name = str(mapped.get("name") or "").strip()
                province = str(mapped.get("province") or "").strip()
                district = str(mapped.get("district") or "").strip() or None
                if not name or not province:
                    raise ValueError("Missing required name or province")
                loc = next(
                    (l for l in locations_list if l["province"].lower() == province.lower() and (not district or (l["district"] or "").lower() == district.lower())),
                    None,
                )
                if loc is None:
                    raise ValueError(f"Location '{province}{f' / {district}' if district else ''}' not found; import locations first")
                code = str(mapped.get("code") or "").strip() or None
                area = _parse_float(mapped.get("total_area_ha"), "total_area_ha")
                if area is not None and area <= 0:
                    raise ValueError("total_area_ha must be positive")
                rec_status = str(mapped.get("status") or "active").strip().lower()
                if rec_status not in OPERATIONAL_STATUSES:
                    raise ValueError(f"Invalid status '{rec_status}'")
                key = (code.lower() if code else "", name.lower())
                db_dup = (code and code.lower() in farms_by_key) or name.lower() in farms_by_key
                if key in seen_keys or db_dup:
                    status = "duplicate"
                seen_keys.add(key)
                prepared = {
                    "code": code, "name": name, "farm_type": str(mapped.get("farm_type") or "").strip() or None,
                    "total_area_ha": area, "location_id": loc["id"],
                    "description": str(mapped.get("description") or "").strip() or None,
                    "registered_on": _parse_date(mapped.get("registered_on")),
                    "status": rec_status,
                }

            elif entity == "zones":
                farm = resolve_farm(mapped.get("farm"))
                name = str(mapped.get("name") or "").strip()
                if not name:
                    raise ValueError("Missing required zone name")
                code = str(mapped.get("code") or "").strip() or None
                area = _parse_float(mapped.get("area_ha"), "area_ha")
                if area is not None and area <= 0:
                    raise ValueError("area_ha must be positive")
                rec_status = str(mapped.get("status") or "active").strip().lower()
                if rec_status not in OPERATIONAL_STATUSES:
                    raise ValueError(f"Invalid status '{rec_status}'")
                key_name = (farm["id"], "name", name.lower())
                key_code = (farm["id"], "code", code.lower()) if code else None
                db_dup = any(
                    z["farm_id"] == farm["id"] and (z["name"].lower() == name.lower() or (code and (z["code"] or "").lower() == code.lower()))
                    for z in zones_list
                )
                if key_name in seen_keys or (key_code and key_code in seen_keys) or db_dup:
                    status = "duplicate"
                seen_keys.add(key_name)
                if key_code:
                    seen_keys.add(key_code)
                prepared = {
                    "farm_id": farm["id"], "code": code, "name": name, "area_ha": area,
                    "description": str(mapped.get("description") or "").strip() or None,
                    "status": rec_status,
                }

            elif entity == "blocks":
                farm = resolve_farm(mapped.get("farm"))
                zone_val = str(mapped.get("zone") or "").strip()
                name = str(mapped.get("name") or "").strip()
                if not zone_val or not name:
                    raise ValueError("Missing required zone or block name")
                zone = next(
                    (z for z in zones_list if z["farm_id"] == farm["id"] and (z["name"].lower() == zone_val.lower() or (z["code"] or "").lower() == zone_val.lower())),
                    None,
                )
                if zone is None:
                    raise ValueError(f"Zone '{zone_val}' not found in farm '{farm['name']}'")
                code = str(mapped.get("code") or "").strip() or None
                area = _parse_float(mapped.get("area_ha"), "area_ha")
                if area is not None and area <= 0:
                    raise ValueError("area_ha must be positive")
                rec_status = str(mapped.get("status") or "active").strip().lower()
                if rec_status not in OPERATIONAL_STATUSES:
                    raise ValueError(f"Invalid status '{rec_status}'")
                key_name = (zone["id"], "name", name.lower())
                key_code = (farm["id"], "code", code.lower()) if code else None
                db_dup = any(
                    (b["zone_id"] == zone["id"] and b["name"].lower() == name.lower())
                    or (code and b["farm_id"] == farm["id"] and (b["code"] or "").lower() == code.lower())
                    for b in blocks_list
                )
                if key_name in seen_keys or (key_code and key_code in seen_keys) or db_dup:
                    status = "duplicate"
                seen_keys.add(key_name)
                if key_code:
                    seen_keys.add(key_code)
                prepared = {
                    "farm_id": farm["id"], "zone_id": zone["id"], "code": code, "name": name,
                    "area_ha": area,
                    "soil_type": str(mapped.get("soil_type") or "").strip() or None,
                    "irrigation_type": str(mapped.get("irrigation_type") or "").strip() or None,
                    "status": rec_status,
                    "notes": str(mapped.get("notes") or "").strip() or None,
                }

            elif entity == "cycles":
                farm = resolve_farm(mapped.get("farm"))
                name = str(mapped.get("name") or "").strip()
                season = str(mapped.get("season") or "").strip()
                year = _parse_int(mapped.get("year"), "year")
                if not name or not season or year is None:
                    raise ValueError("Missing required cycle name, season, or year")
                code = str(mapped.get("code") or "").strip() or None
                p_start = _parse_date(mapped.get("planned_start_date"))
                p_end = _parse_date(mapped.get("planned_end_date"))
                if p_start and p_end and p_end < p_start:
                    raise ValueError("planned_end_date must be on or after planned_start_date")
                rec_status = str(mapped.get("status") or "planned").strip().lower()
                if rec_status not in CYCLE_STATUSES:
                    raise ValueError(f"Invalid cycle status '{rec_status}'")
                key = (farm["id"], name.lower(), year, season.lower())
                key_code = (farm["id"], "code", code.lower()) if code else None
                db_dup = any(
                    c["farm_id"] == farm["id"] and ((c["name"].lower() == name.lower() and c["year"] == year) or (code and (c["code"] or "").lower() == code.lower()))
                    for c in cycles_list
                )
                if key in seen_keys or (key_code and key_code in seen_keys) or db_dup:
                    status = "duplicate"
                seen_keys.add(key)
                if key_code:
                    seen_keys.add(key_code)
                prepared = {
                    "farm_id": farm["id"], "code": code, "name": name, "season": season, "year": year,
                    "planned_start_date": p_start, "planned_end_date": p_end, "status": rec_status,
                    "objectives": str(mapped.get("objectives") or "").strip() or None,
                    "notes": str(mapped.get("notes") or "").strip() or None,
                }

            elif entity == "batches":
                farm = resolve_farm(mapped.get("farm"))
                block_val = str(mapped.get("block") or "").strip()
                cycle_val = str(mapped.get("cycle") or "").strip()
                var_val = str(mapped.get("variety") or "").strip()
                code = str(mapped.get("code") or "").strip()
                if not block_val or not cycle_val or not var_val or not code:
                    raise ValueError("Missing required block, cycle, variety, or batch code")
                zone_val = str(mapped.get("zone") or "").strip()
                block_candidates = [
                    b for b in blocks_list
                    if b["farm_id"] == farm["id"] and (b["name"].lower() == block_val.lower() or (b["code"] or "").lower() == block_val.lower())
                ]
                if zone_val:
                    zone = next(
                        (z for z in zones_list if z["farm_id"] == farm["id"] and (z["name"].lower() == zone_val.lower() or (z["code"] or "").lower() == zone_val.lower())),
                        None,
                    )
                    if zone is not None:
                        block_candidates = [b for b in block_candidates if b["zone_id"] == zone["id"]]
                if not block_candidates:
                    raise ValueError(f"Block '{block_val}' not found in farm '{farm['name']}'")
                block = block_candidates[0]
                cycle = next(
                    (c for c in cycles_list if c["farm_id"] == farm["id"] and (c["name"].lower() == cycle_val.lower() or (c["code"] or "").lower() == cycle_val.lower())),
                    None,
                )
                if cycle is None:
                    raise ValueError(f"Production cycle '{cycle_val}' not found in farm '{farm['name']}'")
                variety = next((v for v in varieties_list if v["name"].lower() == var_val.lower()), None)
                if variety is None:
                    raise ValueError(f"Crop variety '{var_val}' not found")
                planned_date = _parse_date(mapped.get("planned_planting_date"))
                planted_on = _parse_date(mapped.get("planted_on"))
                transplanted_on = _parse_date(mapped.get("transplanted_on"))
                expected_harvest = _parse_date(mapped.get("expected_harvest_date"))
                if planted_on is None and planned_date is None:
                    raise ValueError("Provide planned_planting_date or planted_on")
                area = _parse_float(mapped.get("planted_area_ha"), "planted_area_ha")
                if area is not None and area <= 0:
                    raise ValueError("planted_area_ha must be positive")
                pop = _parse_int(mapped.get("plant_count"), "plant_count")
                if pop is not None and pop <= 0:
                    raise ValueError("plant_count must be positive")
                rec_status = str(mapped.get("status") or ("planted" if planted_on else "planned")).strip().lower()
                if rec_status not in BATCH_STATUSES:
                    raise ValueError(f"Invalid batch status '{rec_status}'")
                key = (block["id"], code.lower(), str(planted_on or planned_date))
                if key in seen_keys:
                    status = "duplicate"
                seen_keys.add(key)
                prepared = {
                    "farm_id": farm["id"], "block_id": block["id"], "cycle_id": cycle["id"],
                    "variety_id": variety["id"], "code": code,
                    "planned_planting_date": planned_date, "planted_on": planted_on,
                    "transplanted_on": transplanted_on, "planted_area_ha": area,
                    "plant_count": pop, "expected_harvest_date": expected_harvest,
                    "status": rec_status, "notes": str(mapped.get("notes") or "").strip() or None,
                }
        except (ValueError, HTTPException) as exc:
            msg = exc.detail if isinstance(exc, HTTPException) else str(exc)
            errors.append(str(msg))
            status = "error"

        if status == "valid":
            valid_count += 1
        elif status == "duplicate":
            dup_count += 1
        else:
            err_count += 1
            row_errors.append({"row": idx, "errors": errors})

        preview_rows.append({
            "row": idx,
            "status": status,
            "errors": errors,
            "mapped": {k: (v.isoformat() if isinstance(v, date) else v) for k, v in mapped.items()},
            "prepared": prepared,
        })

    summary = {"total": len(raw_rows), "valid": valid_count, "duplicates": dup_count, "errors": err_count}
    return preview_rows, row_errors, summary


@router.get("/templates/{entity}")
def download_template(entity: str, format: str = "csv", user=Depends(principal)):
    require(user, "read")
    if entity not in TEMPLATES:
        raise HTTPException(404, "Template not found")
    tpl = TEMPLATES[entity]
    cols = tpl["columns"]
    if format == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = entity.title()
        ws.append(cols)
        info = wb.create_sheet("Instructions")
        info.append(["Field", "Required"])
        for c in cols:
            info.append([c, "Yes" if c in tpl["required"] else "Optional"])
        info.append([])
        info.append(["Notes", tpl["instructions"]])
        stream = io.BytesIO()
        wb.save(stream)
        return Response(
            content=stream.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="yieldlab-{entity}-template.xlsx"'},
        )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(cols)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="yieldlab-{entity}-template.csv"'},
    )


@router.post("/preview")
def preview_import(
    entity: str = Form(),
    file: UploadFile = File(),
    farm_id: int | None = Form(default=None),
    mapping: str | None = Form(default=None),
    db=Depends(database),
    user=Depends(principal),
):
    _check_entity_permission(user, entity)
    name = Path(file.filename or "").name
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File exceeds 8 MiB limit")
    try:
        headers, raw_rows = _read_table(name, data)
    except (ValueError, BadZipFile, InvalidFileException, OSError, UnicodeDecodeError) as exc:
        raise HTTPException(422, f"Could not parse file: {exc}") from None

    suggested = _suggest_mapping(entity, headers)
    active_mapping = suggested
    if mapping:
        try:
            custom = json.loads(mapping)
            if isinstance(custom, dict):
                active_mapping = {k: str(v) for k, v in custom.items() if v}
        except json.JSONDecodeError:
            raise HTTPException(422, "Invalid mapping JSON") from None

    preview_rows, row_errors, summary = _validate_and_prepare(db, user, entity, raw_rows, active_mapping, farm_id)
    return {
        "entity": entity,
        "filename": name,
        "headers": headers,
        "target_columns": TEMPLATES[entity]["columns"],
        "required_columns": TEMPLATES[entity]["required"],
        "suggested_mapping": active_mapping,
        "summary": summary,
        "row_errors": row_errors[:100],
        "preview_rows": [{k: v for k, v in r.items() if k != "prepared"} for r in preview_rows[:100]],
    }


@router.post("/commit", status_code=201)
def commit_import(
    entity: str = Form(),
    file: UploadFile = File(),
    farm_id: int | None = Form(default=None),
    mapping: str | None = Form(default=None),
    skip_duplicates: bool = Form(default=True),
    db=Depends(database),
    user=Depends(principal),
):
    _check_entity_permission(user, entity)
    name = Path(file.filename or "").name
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File exceeds 8 MiB limit")
    digest = hashlib.sha256(data).hexdigest()
    try:
        headers, raw_rows = _read_table(name, data)
    except (ValueError, BadZipFile, InvalidFileException, OSError, UnicodeDecodeError) as exc:
        raise HTTPException(422, f"Could not parse file: {exc}") from None

    active_mapping = _suggest_mapping(entity, headers)
    if mapping:
        try:
            custom = json.loads(mapping)
            if isinstance(custom, dict):
                active_mapping = {k: str(v) for k, v in custom.items() if v}
        except json.JSONDecodeError:
            raise HTTPException(422, "Invalid mapping JSON") from None

    preview_rows, row_errors, summary = _validate_and_prepare(db, user, entity, raw_rows, active_mapping, farm_id)
    if summary["errors"] > 0:
        raise HTTPException(
            422,
            {"message": f"Import aborted: {summary['errors']} row(s) contain validation errors. No records were saved.", "row_errors": row_errors[:50]},
        )
    if not skip_duplicates and summary["duplicates"] > 0:
        raise HTTPException(409, f"Import aborted: {summary['duplicates']} duplicate row(s) detected.")

    table_map = {
        "locations": s.locations, "farms": s.farms, "zones": s.zones,
        "blocks": s.blocks, "cycles": s.cycles, "batches": s.batches,
    }
    target_table = table_map[entity]
    inserted = 0
    skipped = 0
    try:
        with db.begin_nested():
            for row in preview_rows:
                if row["status"] == "duplicate":
                    skipped += 1
                    continue
                prepared = row["prepared"]
                if entity == "batches":
                    start = prepared.get("planted_on") or prepared.get("planned_planting_date")
                    end = prepared.get("completed_on") or prepared.get("expected_harvest_date")
                    if start is not None:
                        _check_batch_area_capacity(
                            db,
                            block_id=prepared["block_id"],
                            farm_id=prepared["farm_id"],
                            start_date=start,
                            end_date=end,
                            area_ha=prepared.get("planted_area_ha"),
                            status=prepared["status"],
                        )
                db.execute(target_table.insert().values(**prepared))
                inserted += 1
            run = db.execute(
                s.farm_import_runs.insert().values(
                    farm_id=farm_id,
                    user_id=user["id"],
                    entity_type=entity,
                    filename=name[:160],
                    sha256=digest,
                    status="completed",
                    total_rows=summary["total"],
                    inserted_rows=inserted,
                    skipped_rows=skipped,
                    error_count=0,
                    summary={"mapping": active_mapping, "skip_duplicates": skip_duplicates},
                ).returning(*s.farm_import_runs.c)
            ).mappings().one()
            audit(db, user, "bulk_import", target_table, run["id"], farm_id)
    except (IntegrityError, HTTPException) as exc:
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(409, "Import rolled back due to a database constraint conflict. No records were saved.") from None

    return {"run_id": run["id"], "inserted": inserted, "skipped": skipped, "errors": 0, "status": "completed"}


@router.get("/history")
def import_history(farm_id: int | None = None, db=Depends(database), user=Depends(principal)):
    require(user, "read")
    query = scope(select(s.farm_import_runs), s.farm_import_runs, user)
    if farm_id is not None:
        query = query.where(s.farm_import_runs.c.farm_id == farm_id)
    rows = db.execute(query.order_by(s.farm_import_runs.c.id.desc()).limit(50)).mappings()
    return [dict(r) for r in rows]
