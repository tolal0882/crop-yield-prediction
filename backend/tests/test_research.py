from datetime import date, timedelta

import pytest

from yieldlab_ml.features import aggregate, thermal_series
from yieldlab_ml.ingestion import parse_date, reconcile
from yieldlab_ml.targets import target_value
from yieldlab_ml.upload import validate_matrix


def test_temporal_availability():
    planted = date(2026, 7, 4)
    cutoff = planted + timedelta(days=30)
    observations = [
        {"observed_on": planted, "available_on": planted, "measurements": {"height_cm": 5}},
        {"observed_on": cutoff, "available_on": cutoff, "measurements": {"height_cm": 14}},
        {"observed_on": cutoff, "available_on": cutoff + timedelta(days=1), "measurements": {"height_cm": 90}},
    ]
    assert aggregate(planted, 30, [], observations, 10)["height_cm"] == 14
    assert aggregate(planted, -1, [], observations, 10) == {}


def test_reconcile_and_define_rounds():
    qaqc = [{"key": ("#B1", "3", "B11*")}]
    assert reconcile(qaqc, [{"batch": "#B1", "zone": "3", "block": "B11"}])[0]["match_status"] == "unmatched"
    conflict = {"batch": "#B1", "zone": "3", "block": "B11*", "zone_conflict": True}
    assert reconcile(qaqc, [conflict])[0]["match_status"] == "zone_conflict"
    assert parse_date("04/07/2026") is None
    assert parse_date("04/07/2026", day_first=True) == date(2026, 7, 4)
    planted = date(2026, 7, 4)
    day = planted + timedelta(days=80)
    events = [
        {"observed_on": day, "weight_kg": 2, "verified": True, "grade": "unknown", "round": 1},
        {"observed_on": day + timedelta(days=2), "weight_kg": 3, "verified": True, "grade": "marketable", "round": 1},
    ]
    assert target_value("first_harvest_kg", events, planted, complete=True) == 5
    assert target_value("second_harvest_kg", events, planted, complete=True) is None
    assert target_value("marketable_kg", events, planted, complete=True) is None
    assert target_value("first_harvest_kg", events, planted) is None
    assert target_value("yield_per_hectare", events, planted, complete=True) is None


def test_matrix_rejects_post_cutoff_features():
    rows = [
        ["group", "record_key", "planted_on", "cutoff", "features_available_on", "target_value",
         "label_verified", "target_observed_on", "label_source"],
        ["a", "b", "2026-01-01", "2026-01-31", "2026-02-01", 12, "true", "2026-02-02", "fixture"],
    ]
    records, errors = validate_matrix(rows, 30)
    assert not records
    assert "chronology" in errors[0]


def test_native_consistency():
    native = pytest.importorskip("yieldlab_rust")
    low, high = [4.0, 13.0, 22.0], [12.0, 25.0, 32.0]
    expected = thermal_series(low, high, 10.0, native=False)
    assert native.thermal_series(low, high, 10.0) == expected
    assert native.thermal_batch([(low, high), (low, high)], 10.0) == [expected, expected]
    with pytest.raises(ValueError):
        native.thermal_series([float("nan")], [20.0], 10)


@pytest.mark.parametrize("algorithm", ["average", "agricultural", "linear", "ridge",
                                     "random_forest", "gradient_boosting", "xgboost", "ann"])
def test_estimators_report_out_of_sample_errors(algorithm):
    import pandas as pd
    from yieldlab_ml.training import train_model

    if algorithm == "xgboost":
        pytest.importorskip("xgboost")
    if algorithm == "ann":
        pytest.importorskip("torch")
    groups = []
    for cohort in range(15):
        cutoff = date(2025, 1, 1) + timedelta(days=7 * cohort)
        for block in range(6):
            groups.append({"group": f"fixture-{cohort}", "cutoff": cutoff.isoformat(),
                "target_value": 10 + block + cohort / 5, "planned_plants": 50 + block,
                "survival_rate": .86, "fruit_count": 14 + block, "estimated_fruit_mass_g": 18,
                "agdd": 500 + cohort * 10})
    _, metrics, details = train_model(pd.DataFrame(groups), algorithm, {"trees": 12, "epochs": 3})
    split = details["split_groups"]
    assert not set(split["train"]).intersection(split["test"])
    assert len(details["predicted"]) == details["test_rows"]
    assert metrics["mae"] >= 0
    if algorithm == "ann":
        assert len(details["history"]) == 3
        assert 1 <= details["best_epoch"] <= 3
