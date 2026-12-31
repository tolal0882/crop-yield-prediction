# Deployment and maintenance

## PostgreSQL and Redis on Apple Silicon

For native web and worker processes with Docker data services, copy `.env.example` to `.env`, start `docker compose up -d db redis`, and run the commands in the root README. The bundled PostGIS 17 image uses amd64 emulation on Apple Silicon. Regular application services use the machine’s native architecture. Change the host ports and matching URLs if 5432 or 6379 are occupied.

For the full container stack, run the following.

```sh
docker compose up --build -d
docker compose exec backend python -m app.core.seed --email you@example.com
docker compose ps
```

Open `http://localhost:8080`. Migrations run before the API and worker. The base container contains scikit-learn models. Set `RESEARCH_EXTRAS=[research]` to add the optional model packages. Keep raw files mounted read-only and the model-artifact volume private.

## Production security

- Use a dedicated TLS reverse proxy and set `SESSION_SECURE=true`, with the exact HTTPS origin in `CORS_ORIGINS`. Bind PostgreSQL and Redis only to private interfaces. Apply request and login rate limits at the edge.
- Set a generated database password and manage it with the deployment secret store. Percent-encode credentials when embedding them in a PostgreSQL URL. Use a least-privilege runtime role distinct from the migration role.
- Keep artifact and data volumes writable only by the application service identity. Only load server-created model artifacts from the private volume.
- Verify role and farm access for each user, set retention periods for expired sessions and audit data, and supply deploy-specific alerting.
- Production readiness requires deployment-specific security, recovery and load verification.

## Operations and backups

Monitor `/api/v1/health`, API status and worker logs, pending job age, schema version and database storage. Use a staging environment to validate migrations and rollback procedures. Keep the database and artifact snapshots in the same backup set so model and dataset records still resolve.

For a local Compose database, take a logical backup with `docker compose exec -T db pg_dump -U yieldlab -Fc yieldlab > yieldlab.dump`. Store the dump and artifact copy encrypted with controlled access. Restore with `pg_restore` into an isolated staging database and verify roles, row counts, report generation and model artifact resolution before switching traffic. Model rollback is done by retiring the current model or registering the selected earlier reviewed version.

Review errors against newly verified cohorts as data arrives. Retrain only after a new version has passed review and cutoff validation. Track cohort drift and metric changes before deploying a successor. Schedule private artifact housekeeping with a database reference check.
