"""Idempotent database bootstrap for cloud deployments."""
import os

from sqlalchemy import select

from app.api.v1.auth import hasher
from app.core.config import settings
from app.core.db import engine
from app.core.demo import seed_demo
from app.core.seed import catalog, ensure
from app.models import schema as s


def bootstrap() -> None:
    with engine.begin() as db:
        catalog(db)
        if settings.demo_enabled:
            seed_demo(db)
        admin_email = os.getenv("SEED_ADMIN_EMAIL", "").strip().lower()
        admin_password = os.getenv("SEED_ADMIN_PASSWORD", "")
        if admin_email and len(admin_password) >= 12:
            admin_name = os.getenv("SEED_ADMIN_NAME", "Administrator")
            role_id = db.execute(select(s.roles.c.id).where(s.roles.c.name == "administrator")).scalar_one()
            ensure(
                db,
                s.users,
                {"email": admin_email},
                name=admin_name,
                role_id=role_id,
                password_hash=hasher.hash(admin_password),
            )


if __name__ == "__main__":
    bootstrap()
