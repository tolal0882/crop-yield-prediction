# REST API

See the running server at `/docs` or save the schema from `/openapi.json`. The base path is `/api/v1`.

| Workflow | Endpoints |
| --- | --- |
| Session | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Demo session | `GET /auth/demo` reports availability. `POST /auth/demo` starts a one-hour read-only demo session when enabled. |
| Geography reference | `GET /geo/cambodia` (optional `province`, `district`) |
| Cascading filter options | `GET /filters/options` (strictly farm-scoped, returns options and matching counts) |
| Farm locations | `GET /locations`, `GET /locations/{id}`, `POST /locations`, `PUT/PATCH /locations/{id}`, `POST /locations/{id}/archive`, `POST /locations/{id}/restore` |
| Farms | `GET /farms`, `GET /farms/{id}`, `POST /farms`, `PUT/PATCH /farms/{id}`, `POST /farms/{id}/archive`, `POST /farms/{id}/restore`, `GET /farms/managers/candidates`, `POST /farms/{id}/managers`, `DELETE /farms/{id}/managers/{user_id}` |
| Zones | `GET /zones`, `GET /zones/{id}`, `POST /zones`, `PUT/PATCH /zones/{id}`, `POST /zones/{id}/archive`, `POST /zones/{id}/restore` |
| Blocks | `GET /blocks`, `GET /blocks/{id}`, `POST /blocks`, `PUT/PATCH /blocks/{id}`, `POST /blocks/{id}/archive`, `POST /blocks/{id}/restore` |
| Production cycles | `GET /cycles`, `GET /cycles/{id}`, `POST /cycles`, `PUT/PATCH /cycles/{id}`, `POST /cycles/{id}/activate`, `POST /cycles/{id}/complete`, `POST /cycles/{id}/archive`, `POST /cycles/{id}/restore` |
| Planting batches | `GET /batches`, `GET /batches/{id}`, `POST /batches`, `PUT/PATCH /batches/{id}`, `POST /batches/{id}/archive`, `POST /batches/{id}/restore` |
| Farm bulk import | `GET /farm-imports/templates/{entity}?format=csv\|xlsx`, `POST /farm-imports/preview`, `POST /farm-imports/commit`, `GET /farm-imports/history` |
| Crop catalogs | `/crops`, `/varieties`, `/stages` |
| Field and production | `/observations`, `/quality-records`, `/soil`, `/weather`, `/harvests` |
| Research data | `POST /imports`, `GET /imports`, `GET /quality-issues`, `GET /datasets`, `POST /datasets/{id}/approve`, `GET /datasets/{id}/export` |
| Experiments | `POST /jobs`, `GET /jobs`, `POST /jobs/{id}/cancel`, `POST /jobs/{id}/retry`, `GET /experiments` |
| Registry and inference | `GET /models`, `POST /models/{id}/register`, `POST /models/{id}/retire`, `/predictions` |
| Analytics | `GET /dashboard`, `GET /analytics/{date,zone,block,crop}`, `GET /weather-association` |
| Decision support | `/recommendations`, `/alerts`, `/reports`, `POST /reports/generate?kind=harvest&farm_id=123` |
| Administration | `/users`, `/roles`, `/permissions`, `/role-permissions`, `/farm-access`, `/audit`, `/settings`, `/health` |

## Filtering, Pagination, and Archiving

List endpoints support `limit`, `offset`, `q` (search), `status`, `include_archived` (default `false`), and relational cascading filters:

- `location_id`, `country`, `province`, `district`, `commune`, `village`
- `farm_id`, `zone_id`, `block_id`, `cycle_id`, `batch_id`
- `crop_id`, `variety_id`, `stage_id`
- `season`, `year`, `target`, `planted_on`, `date_start`, `date_end`

Dates use ISO 8601 (`YYYY-MM-DD`). GeoJSON boundaries must be valid WGS84 `Polygon`, `MultiPolygon`, `Feature`, or `FeatureCollection` objects with closed rings.

Records linked to historical observations, harvests, datasets, or predictions are archived non-destructively via `POST /{resource}/{id}/archive` (and reversible via `POST /{resource}/{id}/restore`). All mutations write to `audit_logs`.

## Error Codes

- `401` — missing or expired session
- `403` — missing role permission
- `404` — entity not found within the user's authorized farm scope
- `409` — duplicate code/name or conflicting state transition
- `422` — validation error (invalid coordinates/GeoJSON, cross-farm relationship, overlapping batch area exceeding block capacity, or missing planting dates)
