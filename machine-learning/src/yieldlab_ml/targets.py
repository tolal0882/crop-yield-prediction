"""Derive labels from complete, reviewed harvest records."""
TARGET_UNITS = {
    "first_harvest_kg": "kg", "second_harvest_kg": "kg", "cumulative_kg": "kg",
    "harvest_start_dat": "days", "yield_per_plant": "kg/plant", "yield_per_hectare": "t/ha",
    "marketable_kg": "kg",
}


def target_value(target, harvests, planted_on, *, complete=False, area_ha=None, plant_count=None):
    if not complete or not harvests or not all(row.get("verified") is True for row in harvests):
        return None
    if any(row["observed_on"] < planted_on for row in harvests):
        return None
    if target == "harvest_start_dat":
        positive = [row["observed_on"] for row in harvests if row["weight_kg"] > 0]
        return (min(positive) - planted_on).days if positive else None
    if target in {"first_harvest_kg", "second_harvest_kg"}:
        round_no = 1 if target == "first_harvest_kg" else 2
        if any(row.get("round") is None for row in harvests):
            return None
        matching = [row["weight_kg"] for row in harvests if row["round"] == round_no]
        return sum(matching) if matching else None
    if target == "marketable_kg":
        if any(row.get("grade") not in {"marketable", "rejected"} for row in harvests):
            return None
        return sum(row["weight_kg"] for row in harvests if row["grade"] == "marketable")
    total = sum(row["weight_kg"] for row in harvests)
    if target == "yield_per_plant" and plant_count and plant_count > 0:
        return total / plant_count
    if target == "yield_per_hectare" and area_ha and area_ha > 0:
        return total / 1000 / area_ha
    return total if target == "cumulative_kg" else None
