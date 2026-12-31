import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT = Path(__file__).resolve().parents[3]


def default_database_url() -> str:
    return (
        os.getenv("DATABASE_URL")
        or os.getenv("POSTGRES_URL")
        or os.getenv("POSTGRES_PRISMA_URL")
        or os.getenv("POSTGRES_URL_NON_POOLING")
        or ("sqlite:///" + str(ROOT / "yieldlab.sqlite3"))
    )


def default_artifact_dir() -> Path:
    if os.getenv("VERCEL"):
        return Path("/tmp/yieldlab-artifacts")
    return ROOT / "data" / "processed"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    database_url: str = Field(default_factory=default_database_url)
    redis_url: str | None = None
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    session_secure: bool = False
    artifact_dir: Path = Field(default_factory=default_artifact_dir)
    session_hours: int = 12
    demo_enabled: bool = False

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if value.startswith("postgres://"):
            value = "postgresql+psycopg://" + value[len("postgres://"):]
        elif value.startswith("postgresql://"):
            value = "postgresql+psycopg://" + value[len("postgresql://"):]
        if value.startswith("postgresql+psycopg://"):
            parts = urlsplit(value)
            query = [
                (k, v)
                for k, v in parse_qsl(parts.query, keep_blank_values=True)
                if k.lower() not in {"supa", "pgbouncer"}
            ]
            value = urlunsplit(parts._replace(query=urlencode(query)))
        return value

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
