import os

from sqlalchemy import create_engine, event
from sqlalchemy.pool import NullPool

from app.core.config import settings


engine_kwargs: dict = {"pool_pre_ping": True}
if settings.database_url.startswith("postgresql+psycopg://"):
    engine_kwargs["connect_args"] = {"prepare_threshold": None}
    if os.getenv("VERCEL"):
        engine_kwargs["poolclass"] = NullPool

engine = create_engine(settings.database_url, **engine_kwargs)
if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")


def database():
    with engine.begin() as connection:
        yield connection
