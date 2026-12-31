# Agricultural operations manual

## Phase 1: Farm Management Hierarchy

YieldLab models farms as a permanent physical hierarchy separated from seasonal plantings:

`Location (Country → Province → District → Commune → Village) → Farm → Zone → Block → Planting Batch ← Production Cycle ← Crop Variety → Growth Stages`

1. **Farm Locations:** Register Cambodian administrative divisions using the built-in NIS / MoI Gazetteer dropdowns. Enter verified GPS coordinates manually, click the MapLibre map to pick coordinates, draw a GeoJSON boundary polygon, or upload a `.geojson` file. Leave GPS blank if unverified — never fabricate coordinates.
2. **Farms:** Administrators register farms with unique codes, area (ha), type, location, and optional primary farm manager. Open **View** on any farm to inspect dynamically calculated stats (zones, blocks, active batches, planted area, cultivated crops, active cycles, verified production) and assign or remove authorized managers.
3. **Zones:** Group blocks inside a farm. Duplicate zone names or codes within the same farm are blocked.
4. **Blocks:** Register permanent physical cultivation areas with soil type, irrigation type, area (ha), and optional boundary. **Do not create a new block when replanting** — create a new **Planting Batch** instead.
5. **Production Cycles:** Plan dry season, rainy season, or multi-year custom cycles supporting multiple crops. Use **Activate**, **Complete**, and **Archive** to manage lifecycle and compare historical verified production across cycles.
6. **Planting Batches:** Link a permanent block, production cycle, and crop variety.
   - Enter a **Planned planting date** for pre-season forecasting without post-planting observations.
   - Enter an **Actual planting date** (and **Transplanting date**, where applicable) for live **DAP/DAT** tracking and in-season forecasting.
   - Overlapping active batches on the same block are permitted when combined `planted_area_ha` stays within the block's recorded `area_ha`.

## Global Cascading Filters

Open **Filters** in the top bar to narrow tables, statistics, maps, and charts across modules:
- `Location → Farm → Zone → Block → Planting batch`
- `Farm → Production cycle`
- `Crop → Variety → Growth stage`
- Dependent selectors automatically disable until a parent is chosen and reset cleanly when a parent changes.

## Archiving & Bulk Import (CSV / Excel)

- Use **Archive** (never destructive delete) to retire old farms, zones, blocks, cycles, locations, or batches while preserving linked observations, harvests, predictions, and audit logs. Switch the status pill to **All** or **Archived** to inspect or **Restore**.
- Use **Bulk import CSV / Excel** on the Farm Management page to import large inventories (such as the 10-zone / 113-block chili inventory) in dependency order: `Locations → Farms → Zones → Blocks → Cycles → Batches`. Download blank templates from the modal or `documentation/templates/`. Commits run atomically inside a database transaction so any error rolls back all rows cleanly.

## Roles & Other Modules

- **Administrators:** Manage identities, farm manager assignments, farms, locations, catalogs, datasets, registry, and audit logs.
- **Farm managers:** Manage assigned farms and operational records (locations, zones, blocks, cycles, batches, harvests, reports, inference).
- **Agronomists:** View assigned farms and manage field observations, QA/QC records, dataset reviews, and recommendations.
- **Data analysts:** Access authorized agricultural and research datasets, imports, training jobs, and model registration.
- **Viewers / Demo users:** Read-only access to authorized (or isolated synthetic demo) workspaces.

For field monitoring, dataset matrix imports, model training, inference, and configurable recommendation rules, see the respective workspace modules and [data dictionary](../../data/data-dictionary/README.md).
