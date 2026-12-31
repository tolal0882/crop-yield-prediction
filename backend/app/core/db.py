from sqlalchemy import create_engine, event

from app.core.config import settings


engine = create_engine(settings.database_url, pool_pre_ping=True)
if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")


def database():
    with engine.begin() as connection:
        yield connection
