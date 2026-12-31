from alembic import context

from app.core.config import settings
from app.core.db import engine
from app.models.schema import metadata

def include_object(obj, name, kind, reflected, compare_to):
    # PostGIS and generated geometry are managed by explicit migration SQL.
    return not (reflected and name in {"spatial_ref_sys", "geom", "ix_locations_geom"})


if context.is_offline_mode():
    context.configure(url=settings.database_url, target_metadata=metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=metadata,
                          include_object=include_object, render_as_batch=engine.dialect.name == "sqlite")
        with context.begin_transaction():
            context.run_migrations()
