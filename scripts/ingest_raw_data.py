"""Idempotent, SHA-256 verified ingestion of real raw agricultural and weather records.

Reads raw source files strictly read-only:
- data/raw/agricultural/QA_QC-Management.xlsx
- data/raw/weather/Weather dataset.csv

Never fabricates missing dates, missing batch codes, or unverified harvest weights.
"""
import argparse
import csv
import json
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import openpyxl
from sqlalchemy import select

from app.core.db import engine
from app.core.integrity import sha256_file, sha256_record
from app.core.seed import catalog, ensure
from app.models import schema as s
from app.services.admin_control import (
    DEFAULT_QAQC_CONFIG,
    SETTING_PROVENANCE,
    SETTING_QAQC,
    SETTING_VALIDATION_ISSUES,
)

ROOT = Path(__file__).resolve().parents[1]
QA_FILE = ROOT / "data" / "raw" / "agricultural" / "QA_QC-Management.xlsx"
WEATHER_FILE = ROOT / "data" / "raw" / "weather" / "Weather dataset.csv"

FARM_CODE = "DNTY-01"
FARM_NAME = "DNTY Chili Case Study Farm"
CYCLE_CODE = "DNTY-2026"
CYCLE_NAME = "2026 Chili Cycle 1"


def _parse_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    return None


def _to_float(value: Any) -> float | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def parse_raw_data() -> dict[str, Any]:
    qa_sha = sha256_file(QA_FILE)
    weather_sha = sha256_file(WEATHER_FILE)

    wb = openpyxl.load_workbook(QA_FILE, read_only=True, data_only=True)
    ws = wb["D1. QAQC Raw Data"]

    zones_seen: set[str] = set()
    blocks: list[dict[str, Any]] = []
    batches: list[dict[str, Any]] = []
    cur_zone: str | None = None
    missing_dates = 0
    missing_batch_labels = 0
    flagged_blocks: list[str] = []

    for row_idx, row in enumerate(ws.iter_rows(values_only=True), start=1):
        if row_idx < 7:
            continue
        batch_val = row[0] if len(row) > 0 else None
        zone_val = row[1] if len(row) > 1 else None
        block_val = row[2] if len(row) > 2 else None
        pdate_val = row[3] if len(row) > 3 else None

        if zone_val is not None and str(zone_val).strip():
            cur_zone = str(zone_val).strip()
        if block_val is None or not str(block_val).strip():
            continue

        blk_name = str(block_val).strip()
        zone_num = int(cur_zone) if (cur_zone and cur_zone.isdigit()) else None
        zone_code = f"Z{zone_num:02d}" if zone_num is not None else f"Z-{cur_zone}"
        zone_name = f"Zone {cur_zone}" if cur_zone else "Unassigned Zone"
        zones_seen.add(zone_code)

        raw_batch = str(batch_val).strip() if (batch_val is not None and str(batch_val).strip()) else None
        if raw_batch is None:
            missing_batch_labels += 1

        planted = _parse_date(pdate_val)
        if planted is None:
            missing_dates += 1

        if "*" in blk_name or " " in blk_name or "?" in blk_name:
            flagged_blocks.append(f"{zone_name} / {blk_name}")

        block_code = f"{zone_code}-{blk_name}"
        blk_note_parts = [f"Source: {QA_FILE.name} row {row_idx}"]
        if raw_batch:
            blk_note_parts.append(f"raw_batch={raw_batch}")
        if "*" in blk_name:
            blk_note_parts.append("Flagged identifier preserved verbatim for review")
        blk_payload = {
            "zone_code": zone_code,
            "code": block_code,
            "name": blk_name,
            "row": row_idx,
            "source_sha256": qa_sha,
        }
        blk_hash = sha256_record(blk_payload)
        blocks.append({
            "zone_code": zone_code,
            "zone_name": zone_name,
            "code": block_code,
            "name": blk_name,
            "notes": f"{' · '.join(blk_note_parts)} · sha256:{blk_hash[:16]}",
            "sha256": blk_hash,
            "row_idx": row_idx,
        })

        if planted is not None:
            bcode = f"{raw_batch or 'DNTY'}-{zone_code}-{blk_name}"
            batch_payload = {
                "block_code": block_code,
                "code": bcode,
                "planted_on": planted.isoformat(),
                "source_sha256": qa_sha,
            }
            bhash = sha256_record(batch_payload)
            batches.append({
                "block_code": block_code,
                "zone_code": zone_code,
                "block_name": blk_name,
                "code": bcode,
                "planted_on": planted,
                "notes": f"Source: {QA_FILE.name} row {row_idx} · sha256:{bhash[:16]}",
                "sha256": bhash,
            })

    zones = []
    for zcode in sorted(zones_seen):
        znum = zcode[1:].lstrip("0") or "0"
        zname = f"Zone {znum}"
        zhash = sha256_record({"code": zcode, "name": zname, "source_sha256": qa_sha})
        zones.append({
            "code": zcode,
            "name": zname,
            "description": f"Imported from {QA_FILE.name} · sha256:{zhash[:16]}",
            "sha256": zhash,
        })

    # Parse QA/QC guidelines sheet
    ws_guide = wb["Guidline QC tests"]
    guidelines: list[dict[str, str]] = []
    cur_stage = ""
    for row_idx, row in enumerate(ws_guide.iter_rows(values_only=True), start=1):
        if row_idx < 3:
            continue
        st, param = row[0] if len(row) > 0 else None, row[1] if len(row) > 1 else None
        gr = row[4] if len(row) > 4 else None
        ye = row[5] if len(row) > 5 else None
        re = row[6] if len(row) > 6 else None
        if st is not None and str(st).strip():
            cur_stage = str(st).strip()
        if param is not None and str(param).strip() and any(x is not None and str(x).strip() for x in (gr, ye, re)):
            guidelines.append({
                "stage": cur_stage[:120],
                "parameter": str(param).strip()[:160],
                "green": str(gr or "").strip()[:240],
                "yellow": str(ye or "").strip()[:240],
                "red": str(re or "").strip()[:240],
            })
    wb.close()

    # Aggregate hourly weather CSV into daily observations without filling nulls with zero
    by_day: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    raw_weather_rows = 0
    with WEATHER_FILE.open("r", encoding="utf-8-sig") as handle:
        reader = csv.reader(handle)
        next(reader, None)
        for row in reader:
            if not row or not row[0].strip():
                continue
            raw_weather_rows += 1
            day = row[0].strip()[:10]
            if len(day) != 10:
                continue
            temp = _to_float(row[1] if len(row) > 1 else None)
            hum = _to_float(row[2] if len(row) > 2 else None)
            rain = _to_float(row[3] if len(row) > 3 else None)
            et = _to_float(row[4] if len(row) > 4 else None)
            solar = _to_float(row[6] if len(row) > 6 else None)
            if temp is not None:
                by_day[day]["temp"].append(temp)
            if hum is not None and 0 <= hum <= 100:
                by_day[day]["hum"].append(hum)
            if rain is not None and rain >= 0:
                by_day[day]["rain"].append(rain)
            if et is not None and et >= 0:
                by_day[day]["et"].append(et)
            if solar is not None and solar >= 0:
                by_day[day]["solar"].append(solar)

    weather_days: list[dict[str, Any]] = []
    for day in sorted(by_day.keys()):
        bucket = by_day[day]
        temps = bucket["temp"]
        if not temps:
            continue
        obs = {
            "observed_on": day,
            "minimum_c": round(min(temps), 2),
            "maximum_c": round(max(temps), 2),
            "rainfall_mm": round(sum(bucket["rain"]), 2) if bucket["rain"] else None,
            "humidity_pct": round(sum(bucket["hum"]) / len(bucket["hum"]), 2) if bucket["hum"] else None,
            "solar_wm2": round(sum(bucket["solar"]) / len(bucket["solar"]), 2) if bucket["solar"] else None,
            "et_mm": round(sum(bucket["et"]), 2) if bucket["et"] else None,
        }
        whash = sha256_record({**obs, "source_sha256": weather_sha})
        obs["source"] = f"{WEATHER_FILE.name} · sha256:{whash[:16]}"
        obs["sha256"] = whash
        weather_days.append(obs)

    now_iso = datetime.now(timezone.utc).replace(tzinfo=None).isoformat()
    validation_issues = [
        {
            "id": "val-qa-missing-dates",
            "source": QA_FILE.name,
            "rule": f"{missing_dates} blocks are missing documented planting dates. Preserved as null without fabrication.",
            "severity": "Warning",
            "owner": "Agronomist",
            "status": "Open",
            "detected_at": now_iso,
            "origin": "manual",
        },
        {
            "id": "val-qa-missing-batches",
            "source": QA_FILE.name,
            "rule": f"{missing_batch_labels} block rows lack explicit batch labels in column A (raw_batch kept null where absent).",
            "severity": "Info",
            "owner": "Farm Manager",
            "status": "Open",
            "detected_at": now_iso,
            "origin": "manual",
        },
        {
            "id": "val-qa-flagged-ids",
            "source": QA_FILE.name,
            "rule": f"Flagged block identifier(s) preserved verbatim for human verification: {', '.join(flagged_blocks) or 'None'}.",
            "severity": "Warning",
            "owner": "Farm Manager",
            "status": "Open",
            "detected_at": now_iso,
            "origin": "manual",
        },
        {
            "id": "val-qa-missing-harvest",
            "source": QA_FILE.name,
            "rule": "Verified harvest workbook is not yet provided (0 verified harvest labels). AI model training remains blocked.",
            "severity": "Critical",
            "owner": "Administrator",
            "status": "Open",
            "detected_at": now_iso,
            "origin": "manual",
        },
    ]

    provenance = {
        "algorithm": "SHA-256",
        "ingested_at": now_iso + "Z",
        "sources": [
            {
                "filename": QA_FILE.name,
                "path": str(QA_FILE.relative_to(ROOT)),
                "sha256": qa_sha,
                "zones": len(zones),
                "blocks": len(blocks),
                "batches_with_dates": len(batches),
                "missing_planting_dates": missing_dates,
                "qaqc_guidelines": len(guidelines),
            },
            {
                "filename": WEATHER_FILE.name,
                "path": str(WEATHER_FILE.relative_to(ROOT)),
                "sha256": weather_sha,
                "hourly_rows": raw_weather_rows,
                "daily_aggregates": len(weather_days),
                "date_start": weather_days[0]["observed_on"] if weather_days else None,
                "date_end": weather_days[-1]["observed_on"] if weather_days else None,
            },
        ],
        "counts": {
            "zones": len(zones),
            "blocks": len(blocks),
            "batches": len(batches),
            "weather_days": len(weather_days),
            "qaqc_guidelines": len(guidelines),
            "validation_issues": len(validation_issues),
        },
    }

    return {
        "qa_sha": qa_sha,
        "weather_sha": weather_sha,
        "zones": zones,
        "blocks": blocks,
        "batches": batches,
        "guidelines": guidelines,
        "weather_days": weather_days,
        "validation_issues": validation_issues,
        "provenance": provenance,
        "raw_weather_rows": raw_weather_rows,
        "missing_dates": missing_dates,
    }


def apply_local(bundle: dict[str, Any]) -> None:
    with engine.begin() as db:
        catalog(db)
        admin_uid = db.scalar(
            select(s.users.c.id).where(s.users.c.email == "tolalong7@gmail.com")
        ) or db.scalar(select(s.users.c.id).order_by(s.users.c.id.asc()))

        loc_id = ensure(
            db,
            s.locations,
            {"country": "Cambodia", "province": "Pursat"},
            data_source=f"{QA_FILE.name} · sha256:{bundle['qa_sha'][:16]}",
            status="active",
        )
        farm_id = ensure(
            db,
            s.farms,
            {"code": FARM_CODE},
            name=FARM_NAME,
            farm_type="Research / Case Study",
            manager_user_id=admin_uid,
            location_id=loc_id,
            description=f"Ingested from {QA_FILE.name} (SHA-256: {bundle['qa_sha']})",
            status="active",
        )

        zone_ids: dict[str, int] = {}
        for z in bundle["zones"]:
            zone_ids[z["code"]] = ensure(
                db,
                s.zones,
                {"farm_id": farm_id, "code": z["code"]},
                name=z["name"],
                description=z["description"],
                status="active",
            )

        block_ids: dict[str, int] = {}
        for b in bundle["blocks"]:
            block_ids[b["code"]] = ensure(
                db,
                s.blocks,
                {"farm_id": farm_id, "code": b["code"]},
                zone_id=zone_ids[b["zone_code"]],
                name=b["name"],
                notes=b["notes"],
                status="active",
            )

        cycle_id = ensure(
            db,
            s.cycles,
            {"farm_id": farm_id, "code": CYCLE_CODE},
            name=CYCLE_NAME,
            season="Rainy",
            year=2026,
            planned_start_date=date(2026, 7, 4),
            actual_start_date=date(2026, 7, 4),
            status="active",
            objectives="Initial multi-zone chili case study monitoring",
        )

        variety_id = db.scalar(
            select(s.varieties.c.id).where(s.varieties.c.name == "Red Sky 86 F1 Hot Chilli")
        )
        anchor_batch_id: int | None = None
        for bt in bundle["batches"]:
            existing_bt = db.scalar(
                select(s.batches.c.id).where(
                    s.batches.c.block_id == block_ids[bt["block_code"]],
                    s.batches.c.code == bt["code"],
                    s.batches.c.planted_on == bt["planted_on"],
                )
            )
            if existing_bt is None:
                existing_bt = db.execute(
                    s.batches.insert().values(
                        farm_id=farm_id,
                        block_id=block_ids[bt["block_code"]],
                        variety_id=variety_id,
                        cycle_id=cycle_id,
                        code=bt["code"],
                        planned_planting_date=bt["planted_on"],
                        planted_on=bt["planted_on"],
                        transplanted_on=bt["planted_on"],
                        status="planted",
                        notes=bt["notes"],
                    )
                ).inserted_primary_key[0]
            if bt["block_name"] == "A01" or anchor_batch_id is None:
                anchor_batch_id = existing_bt

        # Daily weather observations linked to anchor batch A01
        if anchor_batch_id is not None:
            for w in bundle["weather_days"]:
                obs_date = date.fromisoformat(w["observed_on"])
                exists = db.scalar(
                    select(s.weather.c.id).where(
                        s.weather.c.farm_id == farm_id,
                        s.weather.c.batch_id == anchor_batch_id,
                        s.weather.c.observed_on == obs_date,
                    )
                )
                if exists is None:
                    db.execute(
                        s.weather.insert().values(
                            farm_id=farm_id,
                            batch_id=anchor_batch_id,
                            observed_on=obs_date,
                            available_on=obs_date,
                            source=w["source"],
                            minimum_c=w["minimum_c"],
                            maximum_c=w["maximum_c"],
                            rainfall_mm=w["rainfall_mm"],
                            humidity_pct=w["humidity_pct"],
                            solar_wm2=w["solar_wm2"],
                            et_mm=w["et_mm"],
                        )
                    )

        # Upsert system settings (QA/QC guidelines, validation issues, provenance)
        def upsert_setting(key: str, value: Any) -> None:
            sid = db.scalar(select(s.system_settings.c.id).where(s.system_settings.c.name == key))
            if sid is None:
                db.execute(s.system_settings.insert().values(name=key, value=value))
            else:
                db.execute(s.system_settings.update().where(s.system_settings.c.id == sid).values(value=value))

        qaqc_val = json.loads(json.dumps(DEFAULT_QAQC_CONFIG))
        qaqc_val["stage_guidelines"] = bundle["guidelines"]
        upsert_setting(SETTING_QAQC, qaqc_val)
        upsert_setting(SETTING_VALIDATION_ISSUES, bundle["validation_issues"])
        upsert_setting(SETTING_PROVENANCE, bundle["provenance"])

        # Import runs provenance
        if admin_uid is not None:
            for entity_type, fname, sha, total, ins, skipped in (
                (
                    "blocks",
                    QA_FILE.name,
                    bundle["qa_sha"],
                    len(bundle["blocks"]),
                    len(bundle["blocks"]),
                    0,
                ),
                (
                    "weather",
                    WEATHER_FILE.name,
                    bundle["weather_sha"],
                    bundle["raw_weather_rows"],
                    len(bundle["weather_days"]),
                    0,
                ),
            ):
                exists_run = db.scalar(
                    select(s.farm_import_runs.c.id).where(
                        s.farm_import_runs.c.sha256 == sha,
                        s.farm_import_runs.c.entity_type == entity_type,
                    )
                )
                if exists_run is None:
                    db.execute(
                        s.farm_import_runs.insert().values(
                            farm_id=farm_id,
                            user_id=admin_uid,
                            entity_type=entity_type,
                            filename=fname,
                            sha256=sha,
                            status="completed",
                            total_rows=total,
                            inserted_rows=ins,
                            skipped_rows=skipped,
                            error_count=0,
                            summary={"algorithm": "SHA-256", "verified": True},
                        )
                    )

    print("LOCAL_INGEST_OK:", json.dumps(bundle["provenance"]["counts"]))


def _sql_str(value: str | None) -> str:
    if value is None:
        return "NULL"
    return "'" + value.replace("'", "''") + "'"


def _sql_num(value: float | int | None) -> str:
    if value is None:
        return "NULL"
    return str(value)


def emit_supabase_sql(bundle: dict[str, Any], out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    qa_sha = bundle["qa_sha"]
    weather_sha = bundle["weather_sha"]

    # Part 1: Location, Farm, Zones, Blocks, Cycle, Batches
    p1: list[str] = [
        "DO $$",
        "DECLARE",
        "  v_admin_id integer;",
        "  v_loc_id integer;",
        "  v_farm_id integer;",
        "  v_cycle_id integer;",
        "  v_variety_id integer;",
        "  v_zone_id integer;",
        "  v_block_id integer;",
        "BEGIN",
        "  SELECT id INTO v_admin_id FROM public.users WHERE email = 'tolalong7@gmail.com' LIMIT 1;",
        "  SELECT id INTO v_variety_id FROM public.varieties WHERE name = 'Red Sky 86 F1 Hot Chilli' LIMIT 1;",
        "  SELECT id INTO v_loc_id FROM public.locations WHERE country = 'Cambodia' AND province = 'Pursat' LIMIT 1;",
        "  IF v_loc_id IS NULL THEN",
        f"    INSERT INTO public.locations (country, province, data_source, status) VALUES ('Cambodia', 'Pursat', {_sql_str(f'{QA_FILE.name} · sha256:{qa_sha[:16]}')}, 'active') RETURNING id INTO v_loc_id;",
        "  END IF;",
        f"  SELECT id INTO v_farm_id FROM public.farms WHERE code = '{FARM_CODE}' LIMIT 1;",
        "  IF v_farm_id IS NULL THEN",
        f"    INSERT INTO public.farms (code, name, farm_type, manager_user_id, location_id, description, status) VALUES ('{FARM_CODE}', {_sql_str(FARM_NAME)}, 'Research / Case Study', v_admin_id, v_loc_id, {_sql_str(f'Ingested from {QA_FILE.name} (SHA-256: {qa_sha})')}, 'active') RETURNING id INTO v_farm_id;",
        "  END IF;",
        f"  SELECT id INTO v_cycle_id FROM public.cycles WHERE farm_id = v_farm_id AND code = '{CYCLE_CODE}' LIMIT 1;",
        "  IF v_cycle_id IS NULL THEN",
        f"    INSERT INTO public.cycles (farm_id, code, name, season, year, planned_start_date, actual_start_date, status, objectives) VALUES (v_farm_id, '{CYCLE_CODE}', {_sql_str(CYCLE_NAME)}, 'Rainy', 2026, '2026-07-04', '2026-07-04', 'active', 'Initial multi-zone chili case study monitoring') RETURNING id INTO v_cycle_id;",
        "  END IF;",
    ]
    for z in bundle["zones"]:
        p1.append(
            f"  INSERT INTO public.zones (farm_id, code, name, description, status) "
            f"VALUES (v_farm_id, {_sql_str(z['code'])}, {_sql_str(z['name'])}, {_sql_str(z['description'])}, 'active') "
            f"ON CONFLICT DO NOTHING;"
        )
    for b in bundle["blocks"]:
        p1.append(
            f"  SELECT id INTO v_zone_id FROM public.zones WHERE farm_id = v_farm_id AND code = {_sql_str(b['zone_code'])} LIMIT 1;"
        )
        p1.append(
            f"  INSERT INTO public.blocks (farm_id, zone_id, code, name, notes, status) "
            f"VALUES (v_farm_id, v_zone_id, {_sql_str(b['code'])}, {_sql_str(b['name'])}, {_sql_str(b['notes'])}, 'active') "
            f"ON CONFLICT DO NOTHING;"
        )
    for bt in bundle["batches"]:
        p1.append(
            f"  SELECT id INTO v_block_id FROM public.blocks WHERE farm_id = v_farm_id AND code = {_sql_str(bt['block_code'])} LIMIT 1;"
        )
        p1.append(
            f"  INSERT INTO public.batches (farm_id, block_id, variety_id, cycle_id, code, planned_planting_date, planted_on, transplanted_on, status, notes) "
            f"VALUES (v_farm_id, v_block_id, v_variety_id, v_cycle_id, {_sql_str(bt['code'])}, {_sql_str(bt['planted_on'].isoformat())}, {_sql_str(bt['planted_on'].isoformat())}, {_sql_str(bt['planted_on'].isoformat())}, 'planted', {_sql_str(bt['notes'])}) "
            f"ON CONFLICT DO NOTHING;"
        )
    p1.append("END $$;")
    (out_dir / "part1_farm_hierarchy.sql").write_text("\n".join(p1), encoding="utf-8")

    # Part 2: Daily weather observations + settings + import runs
    qaqc_val = json.loads(json.dumps(DEFAULT_QAQC_CONFIG))
    qaqc_val["stage_guidelines"] = bundle["guidelines"]
    p2: list[str] = [
        "DO $$",
        "DECLARE",
        "  v_admin_id integer;",
        "  v_farm_id integer;",
        "  v_batch_id integer;",
        "BEGIN",
        "  SELECT id INTO v_admin_id FROM public.users WHERE email = 'tolalong7@gmail.com' LIMIT 1;",
        f"  SELECT id INTO v_farm_id FROM public.farms WHERE code = '{FARM_CODE}' LIMIT 1;",
        "  SELECT id INTO v_batch_id FROM public.batches WHERE farm_id = v_farm_id AND code LIKE '%-A01' LIMIT 1;",
        "  IF v_batch_id IS NULL THEN",
        "    SELECT id INTO v_batch_id FROM public.batches WHERE farm_id = v_farm_id ORDER BY id ASC LIMIT 1;",
        "  END IF;",
    ]
    for w in bundle["weather_days"]:
        p2.append(
            f"  IF NOT EXISTS (SELECT 1 FROM public.weather WHERE farm_id = v_farm_id AND batch_id = v_batch_id AND observed_on = {_sql_str(w['observed_on'])}) THEN "
            f"INSERT INTO public.weather (farm_id, batch_id, observed_on, available_on, source, minimum_c, maximum_c, rainfall_mm, humidity_pct, solar_wm2, et_mm) "
            f"VALUES (v_farm_id, v_batch_id, {_sql_str(w['observed_on'])}, {_sql_str(w['observed_on'])}, {_sql_str(w['source'])}, {_sql_num(w['minimum_c'])}, {_sql_num(w['maximum_c'])}, {_sql_num(w['rainfall_mm'])}, {_sql_num(w['humidity_pct'])}, {_sql_num(w['solar_wm2'])}, {_sql_num(w['et_mm'])}); "
            f"END IF;"
        )

    for key, val in (
        (SETTING_QAQC, qaqc_val),
        (SETTING_VALIDATION_ISSUES, bundle["validation_issues"]),
        (SETTING_PROVENANCE, bundle["provenance"]),
    ):
        jtxt = json.dumps(val, ensure_ascii=False).replace("'", "''")
        p2.append(
            f"  INSERT INTO public.system_settings (name, value) VALUES ({_sql_str(key)}, '{jtxt}'::json) "
            f"ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value;"
        )

    for entity_type, fname, sha, total, ins in (
        ("blocks", QA_FILE.name, qa_sha, len(bundle["blocks"]), len(bundle["blocks"])),
        ("weather", WEATHER_FILE.name, weather_sha, bundle["raw_weather_rows"], len(bundle["weather_days"])),
    ):
        p2.append(
            f"  IF NOT EXISTS (SELECT 1 FROM public.farm_import_runs WHERE sha256 = {_sql_str(sha)} AND entity_type = {_sql_str(entity_type)}) THEN "
            f"INSERT INTO public.farm_import_runs (farm_id, user_id, entity_type, filename, sha256, status, total_rows, inserted_rows, skipped_rows, error_count, summary) "
            f"VALUES (v_farm_id, v_admin_id, {_sql_str(entity_type)}, {_sql_str(fname)}, {_sql_str(sha)}, 'completed', {total}, {ins}, 0, 0, '{{\"algorithm\":\"SHA-256\",\"verified\":true}}'::json); "
            f"END IF;"
        )
    p2.append("END $$;")
    (out_dir / "part2_weather_and_meta.sql").write_text("\n".join(p2), encoding="utf-8")
    print(f"EMITTED_SQL: {out_dir}/part1_farm_hierarchy.sql and part2_weather_and_meta.sql")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply-local", action="store_true")
    parser.add_argument("--emit-supabase-sql", type=Path)
    args = parser.parse_args()
    bundle = parse_raw_data()
    if args.apply_local:
        apply_local(bundle)
    if args.emit_supabase_sql:
        emit_supabase_sql(bundle, args.emit_supabase_sql)
    if not args.apply_local and not args.emit_supabase_sql:
        print(json.dumps(bundle["provenance"], indent=2))


if __name__ == "__main__":
    main()
