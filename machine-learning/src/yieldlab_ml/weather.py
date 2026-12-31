"""Stage daily summaries from an hourly weather file without inventing coverage."""
import csv
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path


def weather_source(root: Path):
    raw = root / "data/raw"
    candidates = (raw / "weather/Weather dataset.csv", raw / "Weather dataset.csv")
    return next((path for path in candidates if path.is_file()), None)


def daily_temperatures(path):
    observations = defaultdict(dict)
    conflicts = set()
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream)
        headers = [name.strip().lower() for name in next(reader)]
        stamp, temperature = headers.index("date"), headers.index("temperature")
        for row in reader:
            if len(row) <= max(stamp, temperature):
                continue
            try:
                moment, value = datetime.fromisoformat(row[stamp]), float(row[temperature])
            except ValueError:
                continue
            if not math.isfinite(value) or moment.minute or moment.second or moment.microsecond:
                continue
            readings = observations[moment.date()]
            if moment.hour in readings and readings[moment.hour] != value:
                conflicts.add(moment.date())
            readings[moment.hour] = value
    return [
        {"date": day, "minimum_c": min(readings.values()), "maximum_c": max(readings.values())}
        for day, readings in sorted(observations.items()) if len(readings) == 24 and day not in conflicts
    ]
