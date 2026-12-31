# REST API

See the running server at `/docs` or save the schema from `/openapi.json`. The base path is `/api/v1`.

| Workflow | Endpoints |
| --- | --- |
| Session | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Demo session | `GET /auth/demo` reports availability. `POST /auth/demo` starts a one-hour read-only demo session when enabled. |
| Farm structure | `/locations`, `/farms`, `/zones`, `/blocks`, `/cycles`, `/batches` |
| Crop catalogs | `/crops`, `/varieties`, `/stages` |
| Field and production | `/observations`, `/quality-records`, `/soil`, `/weather`, `/harvests` |
| Research data | `POST /imports`, `GET /imports`, `GET /quality-issues`, `GET /datasets`, `POST /datasets/{id}/approve`, `GET /datasets/{id}/export` |
| Experiments | `POST /jobs`, `GET /jobs`, `POST /jobs/{id}/cancel`, `POST /jobs/{id}/retry`, `GET /experiments` |
| Registry and inference | `GET /models`, `POST /models/{id}/register`, `POST /models/{id}/retire`, `/predictions` |
| Analytics | `GET /dashboard`, `GET /analytics/{date,zone,block,crop}`, `GET /weather-association` |
| Decision support | `/recommendations`, `/alerts`, `/reports`, `POST /reports/generate?kind=harvest&farm_id=123` |
| Administration | `/users`, `/roles`, `/permissions`, `/role-permissions`, `/farm-access`, `/audit`, `/settings`, `/health` |

Editable record endpoints have list, create and full replacement operations, using `GET`, `POST` and `PUT /{id}`. Read-only records expose lists. The application uses `GET /record-schema/{resource}` for editable record shapes. Lists support `limit` and `offset`. Applicable global filter fields include `farm_id`, `crop_id`, `batch_id`, `stage_id`, `target`, `date_start` and `date_end`. Dates use ISO 8601.

Login accepts a JSON email and password and sets an HTTP-only session cookie. Browser clients should use the same origin. Uploads are multipart form bodies with `farm_id`, `crop_id`, `target`, `cutoff_dat` and `file`. Endpoints return 401 for missing sessions, 403 for missing permissions, 404 when scoped entities cannot be found, 409 for unsupported or conflicting state changes and 422 for invalid inputs.
