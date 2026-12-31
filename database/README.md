# Database sources

The authoritative operational table mappings are in `backend/app/models/schema.py`. Apply immutable migrations from `backend/alembic/versions/` through `./scripts/dev.sh migrate`. The first PostgreSQL migration installs PostGIS and generates a spatially indexed farm location point from validated longitude and latitude.

The [ER diagram](../documentation/architecture/README.md) describes normalized relationships. The [deployment guide](../infrastructure/README.md) documents PostgreSQL setup, backups and restore testing.
