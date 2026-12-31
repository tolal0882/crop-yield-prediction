"""Audit an analyst's canonical harvest extract against the original QA/QC workbook."""
import argparse
import csv
import json
import math
from collections import Counter
from pathlib import Path

from yieldlab_ml.ingestion import block_key, parse_date, read_qaqc, reconcile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("qaqc", type=Path)
parser.add_argument("harvest_extract", type=Path,
                    help="CSV with batch, zone, block, date, weight, unit, ripeness, grade, round, zone_conflict and source")
parser.add_argument("output", type=Path, help="A new private JSON file in data/interim")
args = parser.parse_args()
with args.harvest_extract.open(newline="", encoding="utf-8-sig") as stream:
    raw_rows = list(csv.DictReader(stream))
qaqc = read_qaqc(args.qaqc)
source_keys = Counter(row.get("source") for row in raw_rows)
rows = []
for number, raw in enumerate(raw_rows, 2):
    issues = []
    row = {**raw, "zone_conflict": str(raw.get("zone_conflict")).strip().lower() in {"1", "true", "yes"}}
    day = parse_date(row.get("date"))
    if day is None:
        issues.append("Missing, ambiguous or invalid harvest date")
    if not block_key(row.get("batch"), row.get("zone"), row.get("block")):
        issues.append("Incomplete harvest identity")
    if not row.get("source") or source_keys[row["source"]] > 1:
        issues.append("Missing or duplicated worksheet/row provenance")
    if row.get("ripeness") not in {"ripe", "unripe", "mixed", "unknown"}:
        issues.append("Unknown ripeness classification")
    if row.get("grade") not in {"marketable", "rejected", "unknown"}:
        issues.append("Unknown marketability classification")
    if not str(row.get("round") or "").isdigit() or int(row["round"]) < 1:
        issues.append("Harvest round not established")
    unit = str(row.get("unit", "")).strip().lower()
    try:
        weight = float(row.get("weight", ""))
    except (ValueError, TypeError):
        weight = float("nan")
    if not math.isfinite(weight) or weight < 0 or unit not in {"kg", "g", "t"}:
        weight_kg = None
        issues.append("Weight or unit requires verification")
    else:
        weight_kg = weight * {"kg": 1, "g": .001, "t": 1000}[unit]
    rows.append({**row, "extract_row": number, "date_iso": day.isoformat() if day else None,
                 "weight_kg": weight_kg, "issues": issues})
matches = reconcile(qaqc, rows)
summary = Counter(row["match_status"] for row in matches)
args.output.parent.mkdir(parents=True, exist_ok=True)
with args.output.open("x", encoding="utf-8") as stream:
    json.dump({"match_counts_by_event": summary, "records": matches}, stream, indent=2, allow_nan=False)
print(dict(summary))
