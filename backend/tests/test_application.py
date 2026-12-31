from datetime import date, timedelta
from os import getenv
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlalchemy.pool import StaticPool

from app.api.v1.auth import hasher
from app.core.config import Settings, settings
from app.core.db import database
from app.core.demo import seed_demo
from app.core.seed import catalog
from app.main import app
from app.models import schema as s
from app.security.access import demo_workspace
from app.workers import training


@pytest.fixture
def application(monkeypatch, tmp_path):
    postgres_url = getenv("YIELDLAB_TEST_POSTGRES_URL")
    if postgres_url:
        database_engine = create_engine(postgres_url)
        schema_name = "yieldlab_test_" + uuid4().hex
        with database_engine.begin() as db:
            db.execute(CreateSchema(schema_name))
        engine = database_engine.execution_options(schema_translate_map={None: schema_name})
    else:
        database_engine = engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    s.metadata.create_all(engine)
    monkeypatch.setattr(training, "engine", engine)
    monkeypatch.setattr(settings, "artifact_dir", tmp_path)
    user_password = "fixture-passphrase-only"
    with engine.begin() as db:
        catalog(db)
        location = db.execute(s.locations.insert().values(country="Cambodia", province="Pursat")).inserted_primary_key[0]
        for name in ("Farm A", "Farm B"):
            db.execute(s.farms.insert().values(name=name, location_id=location))
        for name, role in (("admin", "administrator"), ("viewer", "viewer")):
            role_id = db.scalar(select(s.roles.c.id).where(s.roles.c.name == role))
            user_id = db.execute(s.users.insert().values(name=name, email=f"{name}@test.invalid",
                role_id=role_id, password_hash=hasher.hash(user_password))).inserted_primary_key[0]
            if name == "viewer":
                db.execute(s.farm_access.insert().values(farm_id=1, user_id=user_id))

    def test_database():
        with engine.begin() as db:
            yield db

    app.dependency_overrides[database] = test_database
    try:
        with TestClient(app) as client:
            yield client, user_password
    finally:
        app.dependency_overrides.clear()
        if postgres_url:
            with database_engine.begin() as db:
                db.execute(DropSchema(schema_name, cascade=True))
        database_engine.dispose()


def login(client, username, password):
    return client.post("/api/v1/auth/login", json={"email": username + "@test.invalid", "password": password})


def test_auth_and_record_access(application):
    client, password = application
    assert client.get("/api/v1/farms").status_code == 401
    assert login(client, "viewer", "wrong").status_code == 401
    assert login(client, "viewer", password).status_code == 200
    identity = client.get("/api/v1/auth/me")
    assert identity.status_code == 200, identity.text
    assert identity.json()["role"] == "viewer"
    assert [row["name"] for row in client.get("/api/v1/farms").json()] == ["Farm A"]
    assert client.get("/api/v1/dashboard?province=Pursat").json()["farms"] == 1
    assert client.get("/api/v1/dashboard?province=Kampot").json()["farms"] == 0
    assert client.get("/api/v1/dashboard").json()["study"] is None
    assert client.get("/api/v1/locations").status_code == 200
    assert client.post("/api/v1/zones", json={"farm_id": 1, "name": "Restricted"}).status_code == 403
    assert client.get("/api/v1/audit").status_code == 403
    assert client.post("/api/v1/auth/logout", headers={"Origin": "https://untrusted.invalid"}).status_code == 403
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get("/api/v1/farms").status_code == 401


def test_record_integrity_and_training_lifecycle(application):
    client, password = application
    assert login(client, "admin", password).status_code == 200
    zone = client.post("/api/v1/zones", json={"farm_id": 1, "name": "QA test zone"}).json()
    assert client.post("/api/v1/blocks", json={"farm_id": 2, "zone_id": zone["id"], "name": "Block A"}).status_code == 422
    block = client.post("/api/v1/blocks", json={"farm_id": 1, "zone_id": zone["id"], "name": "Block A"})
    assert block.status_code == 201
    cycle = client.post("/api/v1/cycles", json={"farm_id": 1, "name": "Fixture cycle", "season": "fixture", "year": 2025})
    batch = client.post("/api/v1/batches", json={"farm_id": 1, "block_id": block.json()["id"], "variety_id": 1,
        "cycle_id": cycle.json()["id"], "code": "fixture", "planted_on": "2025-01-01"})
    assert batch.status_code == 201
    harvest = client.post("/api/v1/harvests", json={"farm_id": 1, "batch_id": batch.json()["id"],
        "observed_on": "2025-05-01", "available_on": "2025-05-02", "source": "Test fixture",
        "weight_kg": 3, "ripeness": "ripe", "grade": "unknown", "verified": True})
    assert harvest.status_code == 201
    assert client.get("/api/v1/analytics/zone?crop_id=1").json()[0]["kg"] == 3
    report = client.post("/api/v1/reports/generate?farm_id=1&kind=harvest")
    assert report.status_code == 201
    assert client.get("/api/v1/reports?kind=harvest").json()[0]["content"]["rows"][0]["kg"] == 3
    setting = client.post("/api/v1/settings", json={"name": "observation-rule:fixture",
        "value": {"crop_id": 1, "measurement": "height_cm", "below": True, "threshold": 15,
                  "title": "Fixture rule", "detail": "Review the observed measurement."}})
    assert setting.status_code == 201
    observation = client.post("/api/v1/observations", json={"farm_id": 1, "batch_id": batch.json()["id"],
        "observed_on": "2025-02-01", "available_on": "2025-02-02", "source": "Test fixture",
        "measurements": {"height_cm": 12}})
    assert observation.status_code == 201
    generated = client.post("/api/v1/recommendations/evaluate", json={"batch_id": batch.json()["id"]})
    assert generated.status_code == 200 and len(generated.json()["created"]) == 1
    assert client.post("/api/v1/recommendations/evaluate", json={"batch_id": batch.json()["id"]}).json()["created"] == []
    prediction_request = {"batch_id": batch.json()["id"], "target": "cumulative_kg", "cutoff_dat": 60}
    assert client.post("/api/v1/predictions", json=prediction_request).status_code == 409

    header = "group,record_key,planted_on,cutoff,features_available_on,target_value,label_verified,target_observed_on,label_source"
    rows = [header]
    for group in range(12):
        day = date(2025, 1, 1) + timedelta(days=group * 10)
        cutoff = day + timedelta(days=60)
        for i in range(6):
            rows.append(f"fixture{group},{group}-{i},{day},{cutoff},{cutoff},{i + 1},true,{cutoff + timedelta(days=1)},test fixture")
    payload = {"farm_id": 1, "crop_id": 1, "target": "cumulative_kg", "cutoff_dat": 60}
    invalid = client.post("/api/v1/imports", data=payload, files={"file": ("invalid.csv", b"unused\n1")})
    assert invalid.json()["status"] == "invalid"
    assert client.get("/api/v1/quality-issues").json()
    imported = client.post("/api/v1/imports", data=payload, files={"file": ("test.csv", "\n".join(rows))})
    assert imported.json()["rows_accepted"] == 72
    dataset = client.get("/api/v1/datasets").json()[0]
    body = {"dataset_id": dataset["id"], "algorithm": "average"}
    assert client.post("/api/v1/jobs", json=body).status_code == 409
    assert client.post(f"/api/v1/datasets/{dataset['id']}/approve").status_code == 200
    job = client.post("/api/v1/jobs", json=body).json()
    assert client.post(f"/api/v1/jobs/{job['id']}/cancel").status_code == 200
    assert client.post(f"/api/v1/jobs/{job['id']}/retry").status_code == 202
    training.run(training.claim())
    assert client.get("/api/v1/jobs").json()[0]["status"] == "completed"
    model = client.get("/api/v1/models").json()[0]
    assert client.post(f"/api/v1/models/{model['id']}/register").status_code == 200
    prediction = client.post("/api/v1/predictions", json=prediction_request)
    assert prediction.status_code == 201
    assert prediction.json()["interval"] is None
    assert client.post(f"/api/v1/models/{model['id']}/retire").status_code == 200
    assert client.post("/api/v1/predictions", json=prediction_request).status_code == 409
    assert client.get("/api/v1/audit").json()


def test_demo_sign_in_and_isolation(application, monkeypatch):
    client, password = application
    assert client.get("/api/v1/auth/demo").json() == {"enabled": False}
    assert client.post("/api/v1/auth/demo").status_code == 404
    monkeypatch.setattr(settings, "demo_enabled", True)
    assert client.post("/api/v1/auth/demo").status_code == 503

    with training.engine.begin() as db:
        seed_demo(db)
        seed_demo(db)
        workspace = demo_workspace(db)
        db.execute(s.farm_access.insert().values(user_id=workspace["user_id"], farm_id=1))

    assert client.get("/api/v1/auth/demo").json() == {"enabled": True}
    signed_in = client.post("/api/v1/auth/demo")
    assert signed_in.status_code == 204
    assert "Max-Age=3600" in signed_in.headers["set-cookie"]
    identity = client.get("/api/v1/auth/me").json()
    assert identity["demo"] and identity["permissions"] == ["read"]
    assert "workspace" not in identity
    assert [row["name"] for row in client.get("/api/v1/farms").json()] == ["YieldLab Sample Farm"]
    assert [row["name"] for row in client.get("/api/v1/crops").json()] == ["Chili (sample)"]
    assert [row["province"] for row in client.get("/api/v1/locations").json()] == ["Pursat (sample)"]
    assert client.get("/api/v1/dashboard").json()["verified_harvests"] == 3
    assert client.get("/api/v1/dashboard?farm_id=1").json()["farms"] == 0
    assert client.post("/api/v1/zones", json={"farm_id": workspace["farm_id"], "name": "No write"}).status_code == 403
    assert client.post("/api/v1/jobs", json={"dataset_id": 1, "algorithm": "average"}).status_code == 403
    assert client.post("/api/v1/predictions", json={"batch_id": 1, "target": "cumulative_kg", "cutoff_dat": 60}).status_code == 403

    monkeypatch.setattr(settings, "demo_enabled", False)
    assert client.get("/api/v1/auth/me").status_code == 401
    monkeypatch.setattr(settings, "demo_enabled", True)
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get("/api/v1/farms").status_code == 401
    assert login(client, "admin", password).status_code == 200
    assert {row["name"] for row in client.get("/api/v1/farms").json()} == {"Farm A", "Farm B"}
    assert {row["name"] for row in client.get("/api/v1/crops").json()}.isdisjoint({"Chili (sample)"})
    assert client.get("/api/v1/dashboard").json()["verified_harvests"] == 0


def test_database_url_normalization():
    assert Settings(database_url="postgres://u:p@h:5432/db").database_url == "postgresql+psycopg://u:p@h:5432/db"
    assert Settings(database_url="postgresql://u:p@h:5432/db").database_url == "postgresql+psycopg://u:p@h:5432/db"
    assert Settings(database_url="postgresql+psycopg://u:p@h:5432/db").database_url == "postgresql+psycopg://u:p@h:5432/db"
    assert (
        Settings(database_url="postgres://u:p@h:6543/db?sslmode=require&supa=base-pooler.x&pgbouncer=true").database_url
        == "postgresql+psycopg://u:p@h:6543/db?sslmode=require"
    )
    assert Settings(database_url="sqlite:///tmp.db").database_url == "sqlite:///tmp.db"


def test_admin_user_roles_and_farm_access(application):
    client, password = application
    assert login(client, "admin", password).status_code == 200
    roles = {row["name"]: row["id"] for row in client.get("/api/v1/roles").json()}
    permissions = {row["name"]: row["id"] for row in client.get("/api/v1/permissions").json()}

    assert client.post("/api/v1/users", json={
        "email": "badrole@test.invalid",
        "name": "Invalid Role",
        "password": "secure-passphrase-123",
        "role_id": 99999,
    }).status_code == 422

    created = client.post("/api/v1/users", json={
        "email": "manager@test.invalid",
        "name": "Field Manager",
        "password": "secure-passphrase-123",
        "role_id": roles["farm_manager"],
    })
    assert created.status_code == 201
    user_id = created.json()["id"]

    updated = client.put(f"/api/v1/users/{user_id}", json={
        "email": "manager@test.invalid",
        "name": "Senior Agronomist",
        "role_id": roles["agronomist"],
        "active": False,
    })
    assert updated.status_code == 200
    assert updated.json()["name"] == "Senior Agronomist"
    assert updated.json()["role_id"] == roles["agronomist"]
    assert updated.json()["active"] is False

    mappings = client.get("/api/v1/role-permissions").json()
    admin_grant = next(
        m for m in mappings
        if m["role_id"] == roles["administrator"] and m["permission_id"] == permissions["admin"]
    )
    assert client.delete(f"/api/v1/role-permissions/{admin_grant['id']}").status_code == 409

    added_rp = client.post("/api/v1/role-permissions", json={
        "role_id": roles["viewer"],
        "permission_id": permissions["observe"],
    })
    assert added_rp.status_code == 201
    assert client.delete(f"/api/v1/role-permissions/{added_rp.json()['id']}").status_code == 204

    granted = client.post("/api/v1/farm-access", json={"farm_id": 2, "user_id": user_id})
    assert granted.status_code == 201
    assert client.delete(f"/api/v1/farm-access/{granted.json()['id']}").status_code == 204
