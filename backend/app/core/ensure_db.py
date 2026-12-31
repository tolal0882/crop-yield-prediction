"""Create the target PostgreSQL database if it does not yet exist."""
import psycopg
from psycopg import sql
from sqlalchemy.engine import make_url

from app.core.config import settings


def ensure_database() -> None:
    url = make_url(settings.database_url)
    if not url.drivername.startswith("postgresql") or not url.database or url.database == "postgres":
        return
    with psycopg.connect(
        host=url.host,
        port=url.port or 5432,
        user=url.username,
        password=url.password,
        dbname="postgres",
        autocommit=True,
    ) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (url.database,))
            if cur.fetchone() is None:
                cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(url.database)))


if __name__ == "__main__":
    ensure_database()
