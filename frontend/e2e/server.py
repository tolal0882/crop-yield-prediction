"""Prepare an isolated application for Playwright."""
import os
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "backend"))
with tempfile.TemporaryDirectory(prefix="yieldlab-e2e-") as directory:
    os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(directory) / "tests.sqlite3")
    os.environ["DEMO_ENABLED"] = "true"
    from app.api.v1.auth import hasher
    from app.core.db import engine
    from app.core.demo import seed_demo
    from app.core.seed import catalog
    from app.models import schema as s
    from sqlalchemy import select
    import uvicorn

    s.metadata.create_all(engine)
    with engine.begin() as db:
        catalog(db)
        seed_demo(db)
        role = db.scalar(select(s.roles.c.id).where(s.roles.c.name == "administrator"))
        db.execute(s.users.insert().values(email="playwright@test.invalid", name="E2E Fixture",
            role_id=role, password_hash=hasher.hash("playwright-local-fixture")))
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, log_level="warning")
