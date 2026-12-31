# Data dictionary

| Entity or field | Meaning | Quality rule |
| --- | --- | --- |
| Zone and block | Recorded farm subunit and identifier | Preserve raw identifiers, including suffixes requiring review |
| Planting batch and cycle | Crop variety, block, transplant date and seasonal cohort | Establish batch from source evidence |
| `observed_on`, `available_on` | Observation date and first documented availability | Exclude features available after cutoff |
| `area_ha`, `plant_count` | Verified harvested area in hectares and verified count | Preserve null if absent |
| `weight_kg` | Harvest weight in kilograms | Resolve source units before conversion |
| `ripeness`, `grade` | Biological maturity and assessed quality | Separate ripe/unripe from marketable/rejected |
| `round` | Verified collection round | Aggregate defined rounds over all documented dates |
| `minimum_c`, `maximum_c` | Daily air temperature extremes in °C | Check coverage and station/cell location |
| `rainfall_mm`, `humidity_pct`, `solar_wm2`, `et_mm` | Rainfall, humidity, solar radiation and evapotranspiration | Track source and nulls |
| `measurements` | Observation JSON with named properties | Use standardized feature keys below |
| `source` | Workbook, worksheet and row or data collection reference | Keep traceable provenance |

## Reviewed matrix import

Upload a UTF-8 CSV or an XLSX sheet with a single header row. These audit fields are required.

| Field | Description |
| --- | --- |
| `record_key` | Unique forecast/label record identity within the file |
| `group` | Stable related cohort such as a planting batch or zone |
| `planted_on` | ISO planting date |
| `cutoff` | ISO forecast date, matching the selected cutoff DAT |
| `features_available_on` | Latest actual availability date across populated features |
| `target_observed_on` | ISO date on which the verified target was observed, after the forecast cutoff |
| `target_value` | Finite verified outcome in the selected target’s unit |
| `label_verified` | Explicit true, yes or 1 |
| `label_source` | Record identifier or harvest workbook evidence |

Optional numeric feature columns are `agdd`, `mean_temperature_c`, `rainfall_mm`, `humidity_pct`, `solar_wm2`, `et_mm`, `weather_days`, `survival_rate`, `height_cm`, `canopy_cm`, `branch_count`, `flowering_rate`, `flower_count`, `fruit_count`, `fruit_length_cm`, `fruit_diameter_cm`, `maturity_fraction`, `plant_density`, `history_yield_kg`, `planned_plants` and `estimated_fruit_mass_g`. Use proportions for survival, flowering and maturity. Use per-plant fruit count for the agricultural baseline. Blank feature cells are accepted and remain missing. The import does structural validation. Human review confirms source evidence, feature units and group definition.

Targets are first, second or cumulative harvest weight in kg, verified harvest start in DAT, yield per plant in kg, yield per hectare in tonnes, or separately verified marketable weight in kg. A round or seasonal yield target requires complete collection records and a verified denominator when applicable.

For a raw harvest worksheet with an unverified layout, prepare an auditable canonical extract after confirming column meanings. Run `python scripts/reconcile_harvest.py data/raw/agricultural/QA_QC-Management.xlsx data/interim/harvest-extract.csv data/interim/harvest-reconciliation.json`. The script flags ambiguous dates, missing rounds, unknown classes, unit issues, source duplicates and zone conflicts while preserving exact batch/zone/block matching. The output is an event-level audit for human review.

Additional registered feature names are `soil_ph`, `soil_moisture_pct` and `forecast_rainfall_mm`. Store soil features in dated soil records. Preplant plans and rainfall forecast aggregates can be entered as dated observation measurements with their source plan or forecast issue reference. Enter the date the information was actually issued or available. Use consistently defined forecast periods and historical yield aggregates within a dataset version.
