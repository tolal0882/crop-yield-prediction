"""Features based on observation time and availability time."""
import math
from datetime import timedelta

import pandas as pd

try:
    from yieldlab_rust import thermal_series as rust_thermal_series
except ImportError:
    rust_thermal_series = None


FEATURES = ("agdd", "mean_temperature_c", "rainfall_mm", "humidity_pct", "solar_wm2", "et_mm",
            "weather_days", "survival_rate", "height_cm", "canopy_cm", "branch_count",
            "flowering_rate", "flower_count", "fruit_count", "fruit_length_cm", "fruit_diameter_cm",
            "maturity_fraction", "plant_density", "history_yield_kg", "planned_plants",
            "estimated_fruit_mass_g", "soil_ph", "soil_moisture_pct", "forecast_rainfall_mm")
OBSERVED_FEATURES = (*FEATURES[7:16], "estimated_fruit_mass_g")
PLANNING_FEATURES = ("planned_plants", "plant_density", "history_yield_kg", "estimated_fruit_mass_g",
                     "forecast_rainfall_mm")
SOIL_FEATURES = ("soil_ph", "soil_moisture_pct")


def thermal_series(minimums, maximums, base, native=True):
    """Simple mean temperature minus base, floored at zero. Missing days are rejected."""
    if native and rust_thermal_series is not None:
        return rust_thermal_series(list(minimums), list(maximums), base)
    minimums, maximums = list(minimums), list(maximums)
    if len(minimums) != len(maximums) or not math.isfinite(base):
        raise ValueError("Temperature lengths and finite base required")
    daily, accumulated = [], []
    total = 0.0
    for low, high in zip(minimums, maximums, strict=True):
        if not (math.isfinite(low) and math.isfinite(high) and low <= high):
            raise ValueError("Invalid temperature range")
        value = max(0.0, low / 2 + high / 2 - base)
        total += value
        if not math.isfinite(total):
            raise ValueError("Thermal accumulation overflow")
        daily.append(value)
        accumulated.append(total)
    return daily, accumulated


def at_cutoff(rows, cutoff, start=None):
    return sorted(
        (row for row in rows if row["observed_on"] <= row["available_on"] <= cutoff
         and (start is None or start <= row["observed_on"])),
        key=lambda row: (row["observed_on"], row["available_on"], row.get("id", 0)),
    )


def record_measurements(rows, cutoff, keys, output, start=None):
    for row in at_cutoff(rows, cutoff, start):
        for key in keys:
            value = row["measurements"].get(key)
            if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
                output[key] = value


def aggregate(planted_on, cutoff_dat, weather, observations, base, soil=()):
    cutoff = planted_on + timedelta(days=cutoff_dat)
    planning_cutoff = min(cutoff, planted_on - timedelta(days=1))
    result = {}
    record_measurements(observations, planning_cutoff, PLANNING_FEATURES, result)
    record_measurements(soil, cutoff, SOIL_FEATURES, result)
    if cutoff_dat < 0:
        return result
    weather_by_date = {row["observed_on"]: row for row in at_cutoff(weather, cutoff, planted_on)}
    days = list(weather_by_date.values())
    result["weather_days"] = len(days)
    if days:
        lows, highs = [r["minimum_c"] for r in days], [r["maximum_c"] for r in days]
        if base is not None and len(days) == cutoff_dat + 1:
            _, accumulated = thermal_series(lows, highs, base)
            result["agdd"] = accumulated[-1]
        result["mean_temperature_c"] = sum(low / 2 + high / 2 for low, high in zip(lows, highs)) / len(days)
        for name in ("rainfall_mm", "humidity_pct", "solar_wm2", "et_mm"):
            values = [row.get(name) for row in days]
            if len(days) == cutoff_dat + 1 and all(value is not None for value in values):
                result[name] = sum(values) if name in {"rainfall_mm", "et_mm"} else sum(values) / len(values)
    record_measurements(observations, cutoff, OBSERVED_FEATURES, result, planted_on)
    return result


def matrix(records):
    return pd.DataFrame(records).reindex(columns=FEATURES).astype(float)
