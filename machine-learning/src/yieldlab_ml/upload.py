import csv
import io
import math
from datetime import date, datetime
from itertools import islice
from zipfile import ZipFile

from openpyxl import load_workbook

from yieldlab_ml.features import FEATURES


MAX_ROWS = 20_001  # Includes the header.
MAX_COLUMNS = 100


def read_rows(filename, data):
    if filename.lower().endswith(".csv"):
        rows = list(islice(csv.reader(io.StringIO(data.decode("utf-8-sig"), newline="")), MAX_ROWS + 1))
        if len(rows) > MAX_ROWS or any(len(row) > MAX_COLUMNS for row in rows):
            raise ValueError("Research matrix exceeds the row or column limit.")
        return rows
    if not filename.lower().endswith(".xlsx"):
        raise ValueError("Only CSV and XLSX files are supported.")
    with ZipFile(io.BytesIO(data)) as archive:
        if sum(entry.file_size for entry in archive.infolist()) > 100_000_000:
            raise ValueError("Workbook exceeds the expanded upload limit.")
    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
    try:
        sheet = workbook.active
        if (sheet.max_row or 0) > MAX_ROWS or (sheet.max_column or 0) > MAX_COLUMNS:
            raise ValueError("Research matrix exceeds the row or column limit.")
        rows = list(islice(sheet.iter_rows(max_col=MAX_COLUMNS, values_only=True), MAX_ROWS + 1))
        if len(rows) > MAX_ROWS:
            raise ValueError("Research matrix exceeds the row limit.")
        return rows
    finally:
        workbook.close()


def validate_matrix(rows, cutoff_dat):
    required = {"group", "record_key", "planted_on", "cutoff", "features_available_on",
                "target_value", "label_verified", "target_observed_on", "label_source"}
    if not rows:
        return [], ["File contains no records."]
    header = [str(cell).strip() if cell is not None else "" for cell in rows[0]]
    if missing := required - set(header):
        return [], ["Missing columns: " + ", ".join(sorted(missing))]
    if len(set(header) - {""}) != sum(bool(name) for name in header):
        return [], ["Duplicate column names."]
    records, errors, seen = [], [], set()
    for number, row in enumerate(rows[1:], 2):
        if not any(cell is not None and cell != "" for cell in row):
            continue
        source = dict(zip(header, row))
        try:
            def day(field):
                value = source[field]
                if isinstance(value, datetime):
                    return value.date()
                if isinstance(value, date):
                    return value
                return date.fromisoformat(str(value))

            identity = str(source["record_key"] or "").strip()
            group = str(source["group"] or "").strip()
            label_source = str(source["label_source"] or "").strip()
            cutoff = day("cutoff")
            target = float(source["target_value"])
            if not identity or identity in seen or not group or not label_source:
                raise ValueError("Missing source or duplicate record identity")
            if ((cutoff - day("planted_on")).days != cutoff_dat
                or not day("features_available_on") <= cutoff < day("target_observed_on")):
                raise ValueError("Feature, cutoff or target chronology is invalid")
            if str(source["label_verified"]).lower() not in {"true", "yes", "1"} or not math.isfinite(target) or target < 0:
                raise ValueError("Target must be nonnegative, finite and verified")
            features = {name: float(source[name]) for name in FEATURES if source.get(name) not in ("", None)}
            if not all(math.isfinite(value) for value in features.values()):
                raise ValueError("Feature must be finite")
            for fraction in ("survival_rate", "flowering_rate", "maturity_fraction"):
                if fraction in features and not 0 <= features[fraction] <= 1:
                    raise ValueError(f"{fraction} must be a fraction from 0 to 1")
            if "humidity_pct" in features and not 0 <= features["humidity_pct"] <= 100:
                raise ValueError("Relative humidity must be between 0 and 100 percent")
            records.append({"group": group, "record_key": identity, "cutoff": cutoff.isoformat(),
                            "target_value": target, "label_source": label_source, **features})
            seen.add(identity)
        except (KeyError, ValueError, TypeError) as error:
            errors.append(f"Row {number}: {str(error)[:200]}")
    if not records and not errors:
        errors.append("File contains no data rows.")
    return records, errors
