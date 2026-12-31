import platform
import time
from math import ceil

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from yieldlab_ml.features import FEATURES, matrix

SEED = 17
ALGORITHMS = ("average", "agricultural", "linear", "ridge", "random_forest", "gradient_boosting", "xgboost", "ann")


class TrainingBlocked(ValueError):
    pass


class AgriculturalBaseline(RegressorMixin, BaseEstimator):
    def fit(self, X, y):
        self.components(X)
        return self

    @staticmethod
    def components(X):
        data = X[["planned_plants", "survival_rate", "fruit_count", "estimated_fruit_mass_g"]]
        if data.isna().any().any() or (data < 0).any().any() or (data["survival_rate"] > 1).any():
            raise TrainingBlocked("The agricultural baseline requires verified plant, survival, fruit and mass inputs.")
        return data.prod(axis=1).to_numpy() / 1000

    def predict(self, X):
        return self.components(X)


def split(frame):
    """Reserve later groups and purge groups spanning chronological boundaries."""
    frame = frame.sort_values("cutoff")
    dates = sorted(frame["cutoff"].unique())
    if len(frame) < 30 or len(dates) < 5:
        raise TrainingBlocked("At least 30 verified labels across five cutoff dates are required.")
    first, second = dates[int(len(dates) * .6)], dates[int(len(dates) * .8)]
    ranges = frame.groupby("group")["cutoff"].agg(["min", "max"])
    train = frame[frame["group"].isin(ranges.index[ranges["max"] < first])]
    cal = frame[frame["group"].isin(ranges.index[(ranges["min"] >= first) & (ranges["max"] < second)])]
    test = frame[frame["group"].isin(ranges.index[ranges["min"] >= second])]
    if len(train) < 15 or len(test) < 5 or train["group"].nunique() < 2:
        raise TrainingBlocked("Chronological, group-separated training and testing lack enough records.")
    return train, cal, test


def train_model(frame, algorithm, parameters, progress=lambda **_: None):
    started = time.perf_counter()
    train, cal, test = split(frame)
    X, y = matrix(train), train["target_value"].to_numpy()
    if algorithm == "agricultural":
        estimator = AgriculturalBaseline().fit(X, y)
    elif algorithm == "ann":
        # Reserve a chronological subset of training for early stopping. External
        # calibration and test records are never used to select the best epoch.
        validation_start = sorted(train["cutoff"].unique())[-1]
        held_groups = set(train.loc[train["cutoff"] >= validation_start, "group"])
        fit_rows = train[~train["group"].isin(held_groups)]
        validation = train[train["cutoff"] >= validation_start]
        if len(fit_rows) < 10 or len(validation) < 3:
            raise TrainingBlocked("ANN early stopping requires a separate later validation cohort.")
        from yieldlab_ml.neural import fit_ann
        estimator = fit_ann(matrix(fit_rows), fit_rows["target_value"].to_numpy(),
                            matrix(validation), validation["target_value"].to_numpy(), parameters, progress)
    else:
        options = {
            "average": DummyRegressor(strategy="mean"), "linear": LinearRegression(),
            "ridge": Ridge(alpha=parameters.get("alpha", 1.0)),
            "random_forest": RandomForestRegressor(n_estimators=parameters.get("trees", 100), random_state=SEED, n_jobs=2),
            "gradient_boosting": GradientBoostingRegressor(random_state=SEED),
        }
        if algorithm == "xgboost":
            from xgboost import XGBRegressor
            options["xgboost"] = XGBRegressor(n_estimators=parameters.get("trees", 100), random_state=SEED, n_jobs=2)
        estimator = make_pipeline(SimpleImputer(add_indicator=True, keep_empty_features=True),
                                  StandardScaler(), options[algorithm]).fit(X, y)
    progress(stage="evaluation")
    actual = test["target_value"].to_numpy()
    predicted = predict_values(estimator, matrix(test))
    residuals = actual - predicted
    metrics = {"mae": float(mean_absolute_error(actual, predicted)),
               "rmse": float(np.sqrt(mean_squared_error(actual, predicted))),
               "r2": float(r2_score(actual, predicted)) if np.ptp(actual) else None,
               "mape_pct": float(np.mean(np.abs(residuals / actual)) * 100) if np.all(actual > 0) else None,
               "coverage": None, "interval_width": None}
    radius = None
    coverage = .9
    # Calibrate on group maxima to account for within-group dependence.
    if cal["group"].nunique() >= 10:
        errors = np.abs(cal["target_value"].to_numpy() - predict_values(estimator, matrix(cal)))
        maxima = pd.DataFrame({"group": cal["group"], "error": errors}).groupby("group")["error"].max()
        rank = ceil((len(maxima) + 1) * coverage)
        radius = float(sorted(maxima)[rank - 1])
        lower, upper = np.maximum(0, predicted - radius), predicted + radius
        metrics["coverage"] = float(np.mean((actual >= lower) & (actual <= upper)))
        metrics["interval_width"] = float(np.mean(upper - lower))
    group_metrics = pd.DataFrame({"group": test["group"], "error": np.abs(residuals)}).groupby("group")["error"].agg(["size", "mean"])
    importance = {}
    if hasattr(estimator, "named_steps"):
        model = estimator.steps[-1][1]
        values = getattr(model, "feature_importances_", None)
        if values is not None:
            names = estimator.steps[0][1].get_feature_names_out()
            importance = {str(name): float(value) for name, value in zip(names, values)}
    details = {
        "features": list(FEATURES), "seed": SEED, "algorithm": algorithm, "parameters": parameters,
        "train_rows": len(train), "calibration_rows": len(cal), "test_rows": len(test),
        "split_groups": {name: sorted(set(part["group"])) for name, part in (("train", train), ("calibration", cal), ("test", test))},
        "test_started": str(test["cutoff"].min()), "trained_seconds": time.perf_counter() - started,
        "hardware": platform.machine(), "history": getattr(estimator, "history", []),
        "best_epoch": getattr(estimator, "best_epoch", None), "importance": importance,
        "groups": group_metrics.rename(columns={"size": "rows", "mean": "mae"}).to_dict(orient="index"),
        "actual": actual.tolist(), "predicted": predicted.tolist(), "residuals": residuals.tolist(),
        "interval_radius": radius, "nominal_coverage": coverage if radius is not None else None,
    }
    return estimator, metrics, details


def predict_values(estimator, X):
    return np.maximum(0, np.asarray(estimator.predict(X), dtype=float))
