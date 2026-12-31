"""Build the teaching notebooks from common, executable lesson cells."""
from pathlib import Path

import nbformat as nb

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / "machine-learning/notebooks"

SETUP = """from pathlib import Path
import json
import sys
import pandas as pd
from IPython.display import display
from yieldlab_ml.ingestion import case_study, inventory, read_qaqc, reconcile
from yieldlab_ml.features import thermal_series, matrix
from yieldlab_ml.targets import TARGET_UNITS, target_value
from yieldlab_ml.training import TrainingBlocked, split, train_model, predict_values
from yieldlab_ml.weather import daily_temperatures

root = next(p for p in [Path.cwd(), *Path.cwd().parents] if (p / 'AGENTS.md').exists())
approved = root / 'data/processed/approved-matrix.json'
frame = pd.read_json(approved, convert_dates=False) if approved.is_file() else pd.DataFrame()
reviewed = not frame.empty
print('Reviewed research matrix available.' if reviewed else 'Training blocked: reviewed research matrix is absent.')
"""

LESSONS = [
    ("Data Collection", [
        ("Source inventory", "Raw workbooks are immutable. The friend’s notebook is a methodological reference for thermal time, eligibility tiers and harvest baselines. See the local data dictionary for fields, units and provenance.", """sources = pd.DataFrame(inventory(root))
display(sources[['path', 'bytes', 'sha256']] if not sources.empty else sources)
"""),
    ]),
    ("Data Validation", [
        ("QA/QC audit and harvest label reconciliation", "Only explicit or merged identity cells supply batch and zone. Asterisks, ambiguous dates and conflicting worksheet titles require review. Ripe and marketable are distinct. A dated positive weight does not define an entire harvest round.", """study = case_study(root)
display(pd.Series(study))
if not study['harvest_workbook_available']:
    print('Cannot verify positive-weight blocks, exact matches, or review Zone 3 and Zone 4 worksheet titles.')
"""),
    ]),
    ("Preprocessing", [
        ("Missing data and review rules", "Missing outcomes stay missing. Fit imputers on the training split and retain missing-feature indicators. The agricultural baseline is eligible only when all components and compatible units are present.", """if reviewed:
    display(frame.isna().sum().sort_values(ascending=False).head(15))
else:
    study = case_study(root)
    print('Missing planting dates:', study['qa_missing_planting_dates'])
    print('Missing batch assignments:', study['qa_missing_batch'])
"""),
    ]),
    ("EDA", [
        ("QA/QC coverage by zone", "Plot source block identities. The plot describes the QA/QC workbook and cannot establish harvest coverage.", """import matplotlib.pyplot as plt
from yieldlab_ml.ingestion import qaqc_source

workbook = qaqc_source(root)
if workbook:
    qa = pd.DataFrame(read_qaqc(workbook))
    coverage = qa.groupby('zone')['block'].nunique()
    ax = coverage.plot.bar(title='Observed QA/QC block identities by zone', color='#54865d')
    ax.set(xlabel='Zone', ylabel='Distinct block identifiers')
    plt.show()
else:
    print('QA/QC workbook unavailable.')
"""),
    ]),
    ("Feature Engineering", [
        ("Thermal time and forecast availability", "Compute daily GDD as max(0, (Tmin + Tmax)/2 − base) and sum it for AGDD. The 10°C base is a chili case-study assumption. This source analysis omits incomplete hourly days. Confirm location and date coverage before operational use. Pre-season forecasts use information available before planting. In-season cutoffs are 30, 45, 60 or 75 DAT.", """from yieldlab_ml.weather import weather_source

hourly = weather_source(root)
if hourly:
    daily = pd.DataFrame(daily_temperatures(hourly))
    if not daily.empty:
        gdd, agdd = thermal_series(daily.minimum_c, daily.maximum_c, 10)
        daily = daily.assign(gdd=gdd, agdd_on_complete_days=agdd)
        display(daily.head())
        print('Complete hourly days:', len(daily))
else:
    print('Hourly weather source unavailable.')
"""),
    ]),
    ("ML Training", [
        ("Research split and baselines", "Use chronological splits grouped by the related production unit. Groups spanning split boundaries are purged. Compare against a historical mean and, when verified input components exist, surviving plants × fruit per plant × mass per fruit. For the MacBook demonstration use 40 trees and at most two tree-training threads.", """results = {}
if reviewed:
    try:
        cohorts = split(frame)
        display(pd.DataFrame({'cohort': ['train', 'calibration', 'test'],
                              'rows': [len(part) for part in cohorts]}))
        for algorithm in ('average', 'agricultural', 'linear', 'ridge', 'random_forest', 'gradient_boosting', 'xgboost'):
            try:
                results[algorithm] = train_model(frame, algorithm, {'trees': 40})
            except (TrainingBlocked, ImportError) as error:
                print(algorithm, error)
    except TrainingBlocked as error:
        print(error)
else:
    print('No model fit without verified labels.')
"""),
    ]),
    ("DL Training", [
        ("Small ANN experiment", "The ANN uses early stopping, validation loss and restoration of the lowest-loss epoch. The early-stopping cohort comes from training data only. Request MPS explicitly when available. An LSTM needs verified longitudinal sequences and a larger sample.", """run_ann = False  # Turn on after confirming adequate reviewed cohorts.
if reviewed and run_ann:
    try:
        ann, ann_metrics, ann_details = train_model(frame, 'ann',
            {'epochs': 35, 'batch_size': 16, 'learning_rate': .001, 'patience': 6, 'mps': False})
        display(pd.DataFrame(ann_details['history']))
        print('Best epoch:', ann_details['best_epoch'])
        if 'results' in globals():
            results['ann'] = (ann, ann_metrics, ann_details)
    except (TrainingBlocked, ImportError) as error:
        print(error)
else:
    print('ANN experiment is optional and requires a reviewed matrix.')
"""),
    ]),
    ("Model Evaluation", [
        ("Error analysis and model comparison", "Review MAE, RMSE, R², MAPE where defined, residuals, group summaries and feature importance. Use the displayed held-out metrics for comparison only. Select a deployment candidate using a prespecified rule and evaluate it again on an independent future cohort.", """if 'results' in globals() and results:
    import matplotlib.pyplot as plt
    display(pd.DataFrame({key: result[1] for key, result in results.items()}).T)
    details = next(iter(results.values()))[2]
    fig, axes = plt.subplots(1, 3, figsize=(12, 3))
    axes[0].scatter(details['actual'], details['predicted']); axes[0].set(xlabel='Actual', ylabel='Predicted')
    axes[1].scatter(details['predicted'], details['residuals']); axes[1].set(xlabel='Predicted', ylabel='Residual')
    axes[2].hist(details['residuals']); axes[2].set(xlabel='Residual', ylabel='Count')
    plt.show()
    display(pd.DataFrame(details['groups']).T, pd.Series(details['importance'], dtype=float))
else:
    print('No verified model metrics to display.')
"""),
    ]),
    ("Uncertainty Analysis", [
        ("Interval calibration", "Use the latest independent calibration cohorts, with maximum absolute error per group. Coverage and width are measured on later test observations. Small calibration cohorts yield an unavailable interval.", """if 'results' in globals() and results:
    display(pd.DataFrame([{'model': name, 'test_coverage': metrics['coverage'],
                           'mean_width': metrics['interval_width'], 'nominal': detail['nominal_coverage']}
                          for name, (_, metrics, detail) in results.items()]))
else:
    print('Uncertainty unavailable without independent calibration and test labels.')
"""),
    ]),
    ("Performance Benchmark", [
        ("Rust and Python benchmark", "Measure equivalent thermal time over complete observed hourly days replicated across 113 blocks. Timing includes Python-to-Rust conversion. Peak RSS includes the interpreter and imported packages.", """report = root / 'data/interim/benchmark.json'
if report.is_file():
    display(pd.DataFrame(json.loads(report.read_text())['results']))
else:
    print('Run python scripts/benchmark.py > data/interim/benchmark.json after compiling the Rust extension.')
"""),
    ]),
    ("Model Export", [
        ("Model selection, export, and inference", "The worker writes candidate artifacts with dataset version, parameters, feature definitions, split, hardware, code revision and evaluation metadata. Register a candidate after review. The notebook export is an explicit local demonstration and cannot deploy a candidate.", """export_demo = False
if 'results' in globals() and results:
    import joblib
    # Prespecified baseline for demonstration. Compare alternatives on future data.
    estimator, metrics, details = results['average']
    _, _, test = split(frame)
    print('Sample inference:', predict_values(estimator, matrix(test.head(1)))[0])
    if export_demo:
        joblib.dump({'estimator': estimator, 'metadata': details},
                    root / 'data/processed/notebook-candidate.joblib')
else:
    print('No verified model to export or demonstrate.')
"""),
    ]),
]


def cells(items):
    return [cell for title, text, code in items
            for cell in (nb.v4.new_markdown_cell(f"## {title}\n\n{text}"), nb.v4.new_code_cell(code))]


def write(filename, notebook_cells):
    metadata = {"kernelspec": {"display_name": "Python 3 (YieldLab)", "language": "python", "name": "python3"}}
    nb.write(nb.v4.new_notebook(cells=notebook_cells, metadata=metadata), DIRECTORY / filename)


HEAD = """# Cambodia Crop Yield Prediction Using AI

Multi-crop framework with a Red Sky 86 F1 Hot Chilli case study. Long Tola, Royal University of Phnom Penh.

## Research questions

1. What verified label coverage supports harvest quantity or harvest timing models?
2. Does adding cutoff-safe QA/QC or thermal features improve performance over a historical mean?
3. How stable are errors and interval coverage across later, independent groups?

## Environment

Create the local Python 3.12 environment from the root README and select it as the kernel. Running all cells without the original harvest workbook displays an explicit data limitation. To run model experiments, place the agronomist-approved JSON export at `data/processed/approved-matrix.json`. See the model import schema and private data handling instructions.
"""
TAIL = """## System integration, conclusions and limitations

The application and notebook import the same `yieldlab_ml` functions. The FastAPI worker persists metrics and candidates while the React interface polls training jobs. Chili is the initial research case. Other crops require dated observations, verified targets and independent model evaluation. Missing harvest records prevent claimed case-study accuracy, validated forecasts and zone discrepancy resolution. Cross-farm generalization is a future test.
"""
write("00_End_to_End_Crop_Yield_Prediction.ipynb", [nb.v4.new_markdown_cell(HEAD), nb.v4.new_code_cell(SETUP),
      *[cell for _, items in LESSONS for cell in cells(items)], nb.v4.new_markdown_cell(TAIL)])

DEPENDENCIES = {8: [5], 9: [5], 11: [5]}
for index, (name, items) in enumerate(LESSONS, 1):
    dependencies = [cell for position in DEPENDENCIES.get(index, []) for cell in cells(LESSONS[position][1])]
    write(f"{index:02d}_{name.replace(' ', '_')}.ipynb", [nb.v4.new_markdown_cell(f"# {name}\n\nYieldLab Cambodia research workflow."),
          nb.v4.new_code_cell(SETUP), *dependencies, *cells(items)])
