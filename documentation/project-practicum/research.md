# Research protocol and model evaluation

## Research questions

1. Which chili harvest targets can be constructed from auditable weights, dates, rounds, areas and planting identities?
2. Do thermal-time and QA/QC features improve cutoff-specific accuracy over a historical mean?
3. How stable are out-of-sample errors and interval coverage across future production cohorts?

## Source audit

The original QA/QC workbook confirms 113 distinct zone/block identities and 10 zones. There are 15 planting dates missing or unparseable, 83 rows without literal or merged batch assignments, and one starred block identifier. Distinct literal zone/block identities had zero exact duplicates. Removing a suffix without evidence could create a duplicate. The legacy eligibility and maturity tables independently contain 45 Tier 1 rows and 10 Stage 7 identities. These table classifications retain derived provenance.

The original harvesting workbook is absent. The previously reported 96 positive-weight blocks, 79 provisional matches and 17 unmatched positive blocks are unverified. Zone 3 and Zone 4 worksheet-title investigation is pending. When the workbook arrives, inspect titles and merged cells, resolve sheet-versus-internal zone discrepancies with the farm, and retain unresolved records for review. Then standardize kilogram weights and independently audit positive dated events against QA/QC using batch, zone and block. Confirm first- and second-round membership with dated collection records and distinguish marketability from maturity. Recalculate denominators only from verified area or plant counts.

The earlier `references/Chilli_Yield_and_Harvest_Prediction.ipynb` informed the study design, especially eligibility, daily thermal time and round-specific readiness. The notebook computes daily min/max from hourly observations and clips mean temperature minus 10°C at zero. YieldLab uses the same mathematical convention, independently implemented, with explicit rejection of incomplete or conflicting weather days. The benchmark source contains 172 complete days. Farm coordinates and station or grid provenance are necessary before claiming representative coverage for an operational batch.

## Feature and validation methodology

Compute thermal time from weather observed and available by the selected cutoff. A 60 DAT forecast may use records through day 60, inclusive. Pre-season forecasts can use planned inputs and historical data dated before the cutoff. The current field feature builder uses dated observations and weather. The field feature builder accepts documented preplant measurements and dated soil records. Automated ingestion of forecast archives and historical climate feeds is future integration work. Every non-null imported matrix feature should have a source timestamp at or before the row’s consolidated availability date. Exclude labels and harvest-derived features from the feature columns.

Retain missing feature values and fit imputation, missing indicators and scaling on the training split. Use groups that represent the dependency structure. Chronological test and calibration partitions exclude groups that overlap boundaries. At least 30 reviewed rows across five cutoff dates are required by the initial gate. Research adequacy depends on effective group size and the intended decision. Compare historical mean, compatible agricultural baseline, linear, ridge, random forest, gradient boosting, XGBoost and small ANN. Use seed 17. Evaluate feature changes on matched cohorts and cutoffs.

The first study should prespecify MAE as the principal error metric, with RMSE, R² and MAPE where all test outcomes are positive. Inspect plots and group errors. Compare candidates without using the final independent season to tune hyperparameters. Review whether candidate errors support the operational decision before registering a model. Prediction intervals use held-out group maxima with a finite-sample quantile, where enough calibration groups exist. Coverage assumes groups sufficiently representative of future groups and can degrade with drift.

## Evaluation report

| Target or experiment | Available evidence | Result |
| --- | --- | --- |
| First and second harvest weight | Missing original workbook and round reconciliation | Blocked |
| Harvest start and cumulative weight | Missing verified dated outcomes | Blocked |
| Marketable or area-normalized yield | Missing reviewed grades or denominators | Blocked |
| Geographic transfer and new crops | No verified independent cohorts | Awaiting data |
| Interval coverage, MAE and model rankings | No approved case-study test labels | Unavailable |
| Thermal-time parity and timing | 172 complete hourly weather days replicated across 113 blocks | [Measured benchmark](benchmark.md) |

Software workflow tests use isolated test fixtures. Their model outputs carry no agronomic interpretation.

## Expansion

Prioritize harvest reconciliation and repeated independent growing cycles. Add dated soil observations, forecast issue timestamps, weather coordinate provenance, measured harvested area and grade-specific weights. After chili evaluation, assess one new crop and region at a time. Add longitudinal models only after enough timed observations and groups exist. Future operational work includes monitored drift, richer comparisons, tile integration, and offline observation capture with reconciliation.
