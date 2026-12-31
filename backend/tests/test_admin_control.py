from sqlalchemy import create_engine, select
from sqlalchemy.pool import StaticPool
import pytest
from fastapi.testclient import TestClient

from app.api.v1.auth import hasher
from app.core.db import database
from app.core.seed import catalog
from app.main import app
from app.models import schema as s
from app.workers import training


@pytest.fixture
def admin_client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    s.metadata.create_all(engine)
    monkeypatch.setattr(training, "engine", engine)
    pw = "admin-test-passphrase-123"
    with engine.begin() as db:
        catalog(db)
        loc = db.execute(s.locations.insert().values(country="Cambodia", province="Kampong Cham")).inserted_primary_key[0]
        db.execute(s.farms.insert().values(name="Test Farm", code="TF-01", location_id=loc))
        admin_role = db.scalar(select(s.roles.c.id).where(s.roles.c.name == "administrator"))
        db.execute(s.users.insert().values(
            name="System Admin", email="admin@test.invalid", role_id=admin_role,
            password_hash=hasher.hash(pw), active=True,
        ))

    def test_db():
        with engine.begin() as db:
            yield db

    app.dependency_overrides[database] = test_db
    try:
        with TestClient(app) as client:
            res = client.post("/api/v1/auth/login", json={"email": "admin@test.invalid", "password": pw})
            assert res.status_code == 200
            yield client
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def test_admin_overview_and_new_roles(admin_client):
    overview = admin_client.get("/api/v1/admin/overview?days=7")
    assert overview.status_code == 200
    data = overview.json()
    assert data["counts"]["total_users"] == 1
    assert data["counts"]["total_farms"] == 1
    assert len(data["activity"]) == 7

    matrix = admin_client.get("/api/v1/admin/role-matrix")
    assert matrix.status_code == 200
    roles = {r["name"]: r for r in matrix.json()["roles"]}
    assert "field_worker" in roles
    assert "harvest_team" in roles
    assert set(roles["field_worker"]["permissions"]) == {"read", "observe"}
    assert set(roles["harvest_team"]["permissions"]) == {"read", "farm"}

    # Cannot remove admin permission from administrator
    admin_id = roles["administrator"]["id"]
    assert admin_client.put(f"/api/v1/admin/role-matrix/{admin_id}", json={"permissions": ["read"]}).status_code == 409

    # Can update field_worker permissions and restore
    fw_id = roles["field_worker"]["id"]
    upd = admin_client.put(f"/api/v1/admin/role-matrix/{fw_id}", json={"permissions": ["read", "observe", "predict"]})
    assert upd.status_code == 200
    assert "predict" in upd.json()["permissions"]


def test_admin_user_suspend_activate_delete_protections(admin_client):
    roles = {r["name"]: r["id"] for r in admin_client.get("/api/v1/roles").json()}
    me = admin_client.get("/api/v1/auth/me").json()
    # Cannot suspend or delete self
    assert admin_client.post(f"/api/v1/admin/users/{me['id']}/suspend").status_code == 409
    assert admin_client.delete(f"/api/v1/admin/users/{me['id']}").status_code == 409

    created = admin_client.post("/api/v1/users", json={
        "name": "Field Worker One",
        "email": "fw1@test.invalid",
        "password": "secure-passphrase-456",
        "role_id": roles["field_worker"],
    })
    assert created.status_code == 201
    uid = created.json()["id"]

    # Suspend and reactivate
    assert admin_client.post(f"/api/v1/admin/users/{uid}/suspend").json()["status"] == "Suspended"
    assert admin_client.post(f"/api/v1/admin/users/{uid}/activate").json()["status"] == "Active"

    # Assign farm access and confirm listed
    access = admin_client.post("/api/v1/farm-access", json={"farm_id": 1, "user_id": uid})
    assert access.status_code == 201
    listed = admin_client.get("/api/v1/admin/users").json()
    fw = next(u for u in listed if u["id"] == uid)
    assert len(fw["farms"]) == 1

    # Delete user with no audit/import history succeeds and clears access
    assert admin_client.delete(f"/api/v1/admin/users/{uid}").status_code == 204
    assert all(u["id"] != uid for u in admin_client.get("/api/v1/admin/users").json())


def test_admin_qaqc_validation_settings_audit_and_backup(admin_client):
    # QA/QC config
    qaqc = admin_client.get("/api/v1/admin/qaqc-config").json()
    qaqc["sample_pct"] = 18
    qaqc["rejection_reasons"].append("Pest marks")
    qaqc["stage_guidelines"] = [{
        "stage": "Harvest",
        "parameter": "Fruit maturity",
        "green": "Full red color",
        "yellow": "Partial red",
        "red": "Immature green",
    }]
    saved_qaqc = admin_client.put("/api/v1/admin/qaqc-config", json=qaqc)
    assert saved_qaqc.status_code == 200
    assert admin_client.get("/api/v1/admin/qaqc-config").json()["sample_pct"] == 18

    # Validation issues workflow
    issue = admin_client.post("/api/v1/admin/validation-issues", json={
        "source": "Manual QA review",
        "rule": "Missing planting date on block B-04",
        "severity": "Warning",
        "owner": "Agronomist",
    })
    assert issue.status_code == 201
    iid = issue.json()["id"]
    rev = admin_client.patch(f"/api/v1/admin/validation-issues/{iid}", json={"status": "Review"})
    assert rev.status_code == 200 and rev.json()["status"] == "Review"
    res = admin_client.patch(f"/api/v1/admin/validation-issues/{iid}", json={"status": "Resolved"})
    assert res.status_code == 200 and res.json()["status"] == "Resolved"

    # Platform settings
    cfg = admin_client.get("/api/v1/admin/settings").json()
    cfg["general"]["platform_name"] = "YieldLab KH"
    assert admin_client.put("/api/v1/admin/settings", json=cfg).status_code == 200
    assert admin_client.get("/api/v1/admin/settings").json()["general"]["platform_name"] == "YieldLab KH"

    # Audit logs & CSV/JSON export
    assert len(admin_client.get("/api/v1/admin/audit-logs").json()) > 0
    csv_export = admin_client.get("/api/v1/admin/audit-logs/export?format=csv")
    assert csv_export.status_code == 200 and "actor_email" in csv_export.text
    json_export = admin_client.get("/api/v1/admin/audit-logs/export?format=json")
    assert json_export.status_code == 200 and isinstance(json_export.json(), list)

    # Backup snapshot excludes password hashes and sessions
    snap = admin_client.post("/api/v1/admin/backups/snapshot")
    assert snap.status_code == 201
    assert len(snap.json()["sha256"]) == 64
    exported = admin_client.get("/api/v1/admin/backups/export")
    assert exported.status_code == 200
    assert "password_hash" not in exported.json()["data"]["users"][0]
    assert "sessions" not in exported.json()["data"]

    # Entity export
    farm_csv = admin_client.get("/api/v1/admin/export/farms?format=csv")
    assert farm_csv.status_code == 200 and "Test Farm" in farm_csv.text

    # Provenance endpoint returns SHA-256 manifest shape
    prov = admin_client.get("/api/v1/admin/provenance")
    assert prov.status_code == 200 and prov.json()["algorithm"] == "SHA-256"


def test_sha256_integrity_helpers(tmp_path):
    from app.core.integrity import sha256_file, sha256_record, verify_record_hash

    sample = tmp_path / "sample.csv"
    sample.write_text("col1,col2\na,1\n", encoding="utf-8")
    file_hash = sha256_file(sample)
    assert len(file_hash) == 64

    row = {"zone": "Z01", "block": "A01", "planted_on": "2026-07-04"}
    digest = sha256_record(row)
    assert len(digest) == 64
    assert verify_record_hash({"planted_on": "2026-07-04", "block": "A01", "zone": "Z01"}, digest) is True
    assert verify_record_hash({**row, "block": "A02"}, digest) is False
    assert verify_record_hash(row, "") is False
