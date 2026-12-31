"""Read immutable sources and reconcile only literal, verified identities."""
import csv
import hashlib
import re
from collections import Counter
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook


HARVEST_WORKBOOK = "DNTY_1st_Cult_Overall_Harvesting Data in 2026.xlsx"
LEGACY_RESULTS = Path("data/processed/legacy")


def inventory(root: Path):
    directories = (root / "data/raw", root / LEGACY_RESULTS, root / "references")
    for path in sorted(path for directory in directories for path in directory.rglob("*")):
        if path.is_file() and path.suffix.lower() in {".csv", ".xlsx", ".pdf", ".ipynb"}:
            with path.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            yield {"path": str(path.relative_to(root)), "bytes": path.stat().st_size, "sha256": digest}


def qaqc_source(root: Path):
    candidates = sorted((root / "data/raw").rglob("QA_QC*.xlsx"),
                        key=lambda path: (path.name != "QA_QC-Management.xlsx", path))
    return next(iter(candidates), None)


def parse_date(value, day_first=None):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or not value.strip():
        return None
    value = value.strip()
    try:
        return date.fromisoformat(value)
    except ValueError:
        pass
    a = re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", value)
    if a:
        left, right, year = map(int, a.groups())
        if day_first is None and left <= 12 and right <= 12 and left != right:
            return None
        month, day = (right, left) if day_first or (day_first is None and left > 12) else (left, right)
        try:
            return date(year, month, day)
        except ValueError:
            return None
    return None


def block_key(batch, zone, block):
    values = [str(value).strip().upper() if value is not None else "" for value in (batch, zone, block)]
    return tuple(values) if all(values) else None


def read_qaqc(path):
    workbook = load_workbook(path, data_only=True, keep_links=False)
    try:
        sheet = workbook["D1. QAQC Raw Data"]
        # Expand only explicitly merged identity cells. A blank outside a merged
        # range cannot establish planting-batch membership.
        merged = {}
        for region in sheet.merged_cells:
            if region.min_col == region.max_col and region.min_col in (1, 2):
                value = sheet.cell(region.min_row, region.min_col).value
                for number in range(region.min_row, region.max_row + 1):
                    merged[number, region.min_col] = value
        records = []
        for number, (batch, zone, block, planting) in enumerate(
            sheet.iter_rows(min_row=7, max_col=4, values_only=True), 7
        ):
            if not isinstance(block, str) or not re.fullmatch(r"[A-Z]+\d+\*?", block.strip(), re.I):
                continue
            batch = batch or merged.get((number, 1))
            zone = zone or merged.get((number, 2))
            records.append({"row": number, "key": block_key(batch, zone, block),
                            "zone": zone, "block": block.strip(), "batch": batch,
                            "planting_date": parse_date(planting)})
        return records
    finally:
        workbook.close()


def inspect_harvest_workbook(path):
    workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    try:
        results = []
        for sheet in workbook:
            worksheet_zone = re.search(r"\bzone\s*0*(\d+)\b", sheet.title, re.I)
            title_zones = set()
            for row in sheet.iter_rows(max_row=min(sheet.max_row or 10, 10), max_col=24, values_only=True):
                for value in row:
                    if isinstance(value, str):
                        title_zones.update(int(zone) for zone in re.findall(r"\bzone\s*0*(\d+)\b", value, re.I))
            named = int(worksheet_zone.group(1)) if worksheet_zone else None
            results.append({"sheet": sheet.title, "worksheet_zone": named, "internal_zones": sorted(title_zones),
                            "zone_conflict": named is not None and bool(title_zones - {named})})
        return results
    finally:
        workbook.close()


def reconcile(qaqc, harvest_rows):
    """Match batch + zone + block exactly. Preserve unmatched and ambiguous rows for review."""
    keys = Counter(row["key"] for row in qaqc if row["key"])
    results = []
    for row in harvest_rows:
        key = block_key(row.get("batch"), row.get("zone"), row.get("block"))
        matches = keys.get(key, 0)
        status = "exact" if matches == 1 else "duplicate_qaqc" if matches > 1 else "unmatched"
        if row.get("zone_conflict"):
            status = "zone_conflict"
        results.append({**row, "match_status": status})
    return results


def case_study(root):
    original = sorted(root.joinpath("data/raw").rglob(HARVEST_WORKBOOK))
    qa_file = qaqc_source(root)
    qa = read_qaqc(qa_file) if qa_file else []
    sources = {
        "eligibility": "block_eligibility_113_blocks.csv",
        "stage_7": "stage7_maturity_color_by_block.csv",
    }
    derived = {}
    for name, filename in sources.items():
        path = root / LEGACY_RESULTS / filename
        if not path.is_file():
            path = root / "data/raw" / filename
        if path.is_file():
            with path.open(encoding="utf-8-sig", newline="") as stream:
                derived[name] = list(csv.DictReader(stream))
        else:
            derived[name] = []
    count = Counter((row["zone"], row["block"]) for row in qa if row["zone"] is not None)
    return {
        "qa_workbook": qa_file.name if qa_file else None,
        "qa_block_identities": len(count),
        "qa_zones": len({key[0] for key in count}),
        "qa_duplicate_identities": sum(number > 1 for number in count.values()),
        "qa_missing_batch": sum(row["batch"] is None for row in qa),
        "qa_flagged_identifiers": sum(row["block"].endswith("*") for row in qa),
        "qa_missing_planting_dates": sum(row["planting_date"] is None for row in qa),
        "tier_1_derived": sum(row["eligibility_tier"].startswith("Tier 1") for row in derived["eligibility"]),
        "stage_7_derived": len({block_key(row["plant_batch"], row["zone"], row["block"]) for row in derived["stage_7"]}),
        "harvest_workbook_available": bool(original),
        "harvest_sheet_review": inspect_harvest_workbook(original[0]) if original else [],
        "verified_labels": 0,
        "training_status": "blocked_pending_verified_harvest_labels",
    }
