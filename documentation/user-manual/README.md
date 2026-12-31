# Agricultural operations manual

1. Create a geographic location, farm, zones, and blocks. Enter coordinates and area from reviewed farm records.
2. Add a crop variety and configured growth stages. Create a production cycle and link each planting batch to its block, cycle and variety.
3. Record growth stage, field observations, soil and weather. Preserve collection date, availability date, measurements and source in every record.
4. Record each harvest event separately. Enter ripeness and grade independently. Retain unassigned rounds until documentation supports assignment. Authorized reviewers mark records verified.
5. An analyst uploads a cutoff-specific dataset. Check import errors, validate source identities and labels, then have an agronomist or administrator approve the dataset version.
6. Submit a baseline job. Review job status, training history, holdout performance and uncertainty. Register a candidate only after reviewing suitability for the target and cutoff. Retire an unsuitable candidate to restore a previous eligible version for the same farm, crop, target and cutoff.
7. For a forecast, select a planting batch and horizon. Forecast output includes a unit and cutoff and displays an interval when calibration was possible. Base harvest decisions on current observations and agronomist review.
8. Select a farm and date scope before generating a report. Review alerts and record the source and review state for any recommendation.

## Roles

Administrators manage identities, grants, catalogs, datasets, registry and audit. Farm managers manage operational records, reports and inference. Agronomists manage field and QA/QC observations and validate research data and recommendations. Analysts manage imports, experiments and candidate registration. Viewers can access authorized farm records and dashboards. A farm-access grant is required outside the administrator role.

## Common states

- **Pending review** means structural validation passed and evidence still needs agronomic review.
- **Blocked** means the worker could not establish adequate cohorts or load an optional model dependency.
- **Awaiting validated model** means no eligible model matches the farm, crop, target and horizon.
- **No verified harvests** may indicate no reviewed records in the selected filter scope.

For weak connectivity, collect dated notes in an approved local worksheet and enter or reconcile them when connected. The application currently needs a live connection for authenticated writes.

## Configurable recommendation rules

An administrator can add a System settings record named `observation-rule:<name>` with a JSON value containing `crop_id`, `measurement`, `below`, `threshold`, `title` and `detail`. Set `below` to true for a lower threshold or false for an upper threshold. Use farm-approved measurement units and thresholds. On the Recommendations page select a planting batch in Global filters, then run rule evaluation. Findings record the source observation and threshold and start in pending review.
