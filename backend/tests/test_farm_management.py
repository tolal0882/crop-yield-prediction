"""Phase 1 Farm Management API, cascading filter, permission, archive, and bulk import tests."""
from datetime import date, timedelta
import io

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook
from sqlalchemy import create_engine, select
from sqlalchemy.pool import StaticPool

from app.api.v1.auth import hasher
from app.core.db import database
from app.core.seed import catalog
from app.main import app
from app.models import schema as s


@pytest.fixture
def fm_client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    s.metadata.create_all(engine)
    pw = "fixture-passphrase-123"
    with engine.begin() as db:
        catalog(db)
        roles = {r["name"]: r["id"] for r in db.execute(select(s.roles)).mappings()}
        for name, role in (
            ("admin", "administrator"),
            ("manager_a", "farm_manager"),
            ("manager_b", "farm_manager"),
            ("viewer", "viewer"),
        ):
            db.execute(
                s.users.insert().values(
                    name=name,
                    email=f"{name}@test.invalid",
                    role_id=roles[role],
                    password_hash=hasher.hash(pw),
                )
            )
        # Add extra crop varieties for multi-crop testing (Rice, Maize)
        rice_id = db.scalar(select(s.crops.c.id).where(s.crops.c.name == "Rice"))
        maize_id = db.scalar(select(s.crops.c.id).where(s.crops.c.name == "Maize"))
        db.execute(s.varieties.insert().values(crop_id=rice_id, name="Phka Rumduol"))
        db.execute(s.varieties.insert().values(crop_id=maize_id, name="Hybrid Maize 01"))

    def override_db():
        with engine.begin() as db:
            yield db

    app.dependency_overrides[database] = override_db
    try:
        with TestClient(app) as client:
            yield client, pw, engine
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def login(client: TestClient, name: str, pw: str):
    res = client.post("/api/v1/auth/login", json={"email": f"{name}@test.invalid", "password": pw})
    assert res.status_code == 200, res.text


def test_full_farm_hierarchy_validation_and_multi_crop(fm_client):
    client, pw, engine = fm_client
    login(client, "admin", pw)

    # Cambodia gazetteer
    geo = client.get("/api/v1/geo/cambodia?province=Pursat").json()
    assert geo["provenance"].startswith("National Institute of Statistics")
    assert any(d["name"] == "Krakor" for d in geo["provinces"][0]["districts"])

    # Invalid coordinates / GeoJSON rejected
    assert client.post("/api/v1/locations", json={"country": "Cambodia", "province": "Pursat", "latitude": 12.5}).status_code == 422
    assert client.post("/api/v1/locations", json={
        "country": "Cambodia", "province": "Pursat",
        "boundary_geojson": {"type": "Polygon", "coordinates": [[[103.9, 12.5], [103.91, 12.5], [103.91, 12.51]]]},
    }).status_code == 422

    # Valid location with closed WGS84 GeoJSON polygon
    loc = client.post("/api/v1/locations", json={
        "country": "Cambodia", "province": "Pursat", "district": "Krakor",
        "commune": "Anlong Tnaot", "latitude": 12.5388, "longitude": 103.9192,
        "elevation_m": 18, "data_source": "Field GPS fixture",
        "boundary_geojson": {"type": "Polygon", "coordinates": [[[103.9, 12.5], [103.91, 12.5], [103.91, 12.51], [103.9, 12.51], [103.9, 12.5]]]},
    })
    assert loc.status_code == 201, loc.text
    loc_id = loc.json()["id"]

    # Register two farms
    farm_a = client.post("/api/v1/farms", json={
        "code": "FM-A", "name": "Farm Alpha", "farm_type": "Research / trial station",
        "total_area_ha": 10.0, "location_id": loc_id, "registered_on": "2026-01-10",
    }).json()
    farm_b = client.post("/api/v1/farms", json={
        "code": "FM-B", "name": "Farm Beta", "location_id": loc_id,
    }).json()

    # Assign manager_a only to Farm Alpha
    with engine.connect() as db:
        mgr_a_id = db.scalar(select(s.users.c.id).where(s.users.c.name == "manager_a"))
    assert client.post(f"/api/v1/farms/{farm_a['id']}/managers", json={"user_id": mgr_a_id, "set_primary": True}).status_code == 201

    # Add multiple zones & reject duplicates within the same farm
    z1 = client.post("/api/v1/zones", json={"farm_id": farm_a["id"], "code": "Z1", "name": "Zone 1", "area_ha": 4.0}).json()
    z2 = client.post("/api/v1/zones", json={"farm_id": farm_a["id"], "code": "Z2", "name": "Zone 2", "area_ha": 3.0}).json()
    assert client.post("/api/v1/zones", json={"farm_id": farm_a["id"], "code": "Z1", "name": "Zone Dup"}).status_code == 409
    assert client.post("/api/v1/zones", json={"farm_id": farm_a["id"], "code": "Z9", "name": "Zone 1"}).status_code == 409
    # Same code allowed on a different farm
    zb = client.post("/api/v1/zones", json={"farm_id": farm_b["id"], "code": "Z1", "name": "Zone 1"}).json()
    assert zb["id"] != z1["id"]

    # Add blocks & reject cross-farm zone
    b1 = client.post("/api/v1/blocks", json={"farm_id": farm_a["id"], "zone_id": z1["id"], "code": "B1", "name": "Block 1", "area_ha": 1.0, "soil_type": "Sandy loam"}).json()
    client.post("/api/v1/blocks", json={"farm_id": farm_a["id"], "zone_id": z1["id"], "code": "B2", "name": "Block 2", "area_ha": 0.8})
    assert client.post("/api/v1/blocks", json={"farm_id": farm_b["id"], "zone_id": z1["id"], "name": "Cross-farm Block"}).status_code == 422

    # Multi-year production cycle + lifecycle transitions
    cycle = client.post("/api/v1/cycles", json={
        "farm_id": farm_a["id"], "code": "CY-26-27", "name": "2026-2027 Dry Season",
        "season": "Dry season", "year": 2026,
        "planned_start_date": "2026-11-01", "planned_end_date": "2027-03-31",
    }).json()
    assert cycle["status"] == "planned"
    assert client.post(f"/api/v1/cycles/{cycle['id']}/activate").json()["status"] == "active"
    assert client.post("/api/v1/cycles", json={
        "farm_id": farm_a["id"], "name": "Bad Dates", "season": "Dry season", "year": 2026,
        "planned_start_date": "2026-05-01", "planned_end_date": "2026-04-01",
    }).status_code == 422

    # Fetch varieties (Chili + Rice)
    chili_var = next(v for v in client.get("/api/v1/varieties").json() if "Red Sky" in v["name"])
    rice_var = next(v for v in client.get("/api/v1/varieties").json() if v["name"] == "Phka Rumduol")

    # Pre-season planned batch (no actual planted_on needed!)
    planned_batch = client.post("/api/v1/batches", json={
        "farm_id": farm_a["id"], "block_id": b1["id"], "cycle_id": cycle["id"],
        "variety_id": chili_var["id"], "code": "B1-PRE", "planned_planting_date": "2026-11-10",
        "planted_area_ha": 0.6, "expected_harvest_date": "2027-02-20", "status": "planned",
    })
    assert planned_batch.status_code == 201, planned_batch.text
    assert planned_batch.json()["pre_season_ready"] is True
    assert planned_batch.json()["in_season_ready"] is False

    # Overlapping batch exceeding block area (0.6 + 0.6 > 1.0 ha) MUST be rejected
    assert client.post("/api/v1/batches", json={
        "farm_id": farm_a["id"], "block_id": b1["id"], "cycle_id": cycle["id"],
        "variety_id": rice_var["id"], "code": "B1-OVER", "planned_planting_date": "2026-12-01",
        "planted_area_ha": 0.6, "expected_harvest_date": "2027-03-01", "status": "planned",
    }).status_code == 422

    # Overlapping batch fitting within block area (0.6 + 0.4 == 1.0 ha) IS allowed (multi-crop!)
    start_day = date.today() - timedelta(days=35)
    rice_batch = client.post("/api/v1/batches", json={
        "farm_id": farm_a["id"], "block_id": b1["id"], "cycle_id": cycle["id"],
        "variety_id": rice_var["id"], "code": "B1-RICE",
        "planted_on": start_day.isoformat(),
        "transplanted_on": (start_day + timedelta(days=10)).isoformat(),
        "planted_area_ha": 0.4, "expected_harvest_date": "2027-03-01", "status": "growing",
    })
    assert rice_batch.status_code == 201, rice_batch.text
    assert rice_batch.json()["dap"] == 35
    assert rice_batch.json()["dat"] == 25

    # Cross-farm batch rejection
    assert client.post("/api/v1/batches", json={
        "farm_id": farm_b["id"], "block_id": b1["id"], "cycle_id": cycle["id"],
        "variety_id": chili_var["id"], "code": "BAD-CF", "planned_planting_date": "2026-11-01",
    }).status_code == 422

    # Record verified harvest and verify dynamic farm stats + preservation after archive
    assert client.post("/api/v1/harvests", json={
        "farm_id": farm_a["id"], "batch_id": rice_batch.json()["id"],
        "observed_on": date.today().isoformat(), "available_on": date.today().isoformat(),
        "source": "Fixture scale", "weight_kg": 125.5, "ripeness": "ripe", "grade": "marketable", "verified": True,
    }).status_code == 201

    farm_stats = client.get(f"/api/v1/farms/{farm_a['id']}").json()["stats"]
    assert farm_stats["total_zones"] == 2
    assert farm_stats["total_blocks"] == 2
    assert farm_stats["active_batches"] == 2
    assert farm_stats["verified_production_kg"] == 125.5
    assert set(farm_stats["cultivated_crops"]) == {"Chili", "Rice"}

    # Cascading filter options
    opts = client.get(f"/api/v1/filters/options?farm_id={farm_a['id']}&zone_id={z1['id']}").json()
    assert len(opts["zones"]) == 2
    assert len(opts["blocks"]) == 2
    assert all(b["label"] != "NonExistent" for b in opts["blocks"])
    opts_z2 = client.get(f"/api/v1/filters/options?farm_id={farm_a['id']}&zone_id={z2['id']}").json()
    assert len(opts_z2["blocks"]) == 0

    # Archive & restore preserves historical harvest
    assert client.post(f"/api/v1/batches/{rice_batch.json()['id']}/archive").status_code == 200
    assert len(client.get(f"/api/v1/batches?farm_id={farm_a['id']}").json()) == 1
    assert len(client.get(f"/api/v1/batches?farm_id={farm_a['id']}&include_archived=true").json()) == 2
    assert client.get(f"/api/v1/harvests?batch_id={rice_batch.json()['id']}&include_archived=true").json()[0]["weight_kg"] == 125.5
    assert client.post(f"/api/v1/batches/{rice_batch.json()['id']}/restore").status_code == 200

    # Edit persistence
    updated_zone = client.patch(f"/api/v1/zones/{z1['id']}", json={
        "farm_id": farm_a["id"], "code": "Z1", "name": "Zone 1 Updated", "area_ha": 4.5, "status": "active",
    })
    assert updated_zone.status_code == 200
    assert client.get(f"/api/v1/zones/{z1['id']}").json()["name"] == "Zone 1 Updated"

    # RBAC: manager_a sees ONLY Farm Alpha, cannot edit Farm Beta
    client.post("/api/v1/auth/logout")
    login(client, "manager_a", pw)
    mgr_farms = client.get("/api/v1/farms").json()
    assert [f["name"] for f in mgr_farms] == ["Farm Alpha"]
    assert client.post("/api/v1/zones", json={"farm_id": farm_b["id"], "name": "Unauthorized"}).status_code == 404
    # manager_a CAN edit assigned Farm Alpha
    assert client.put(f"/api/v1/farms/{farm_a['id']}", json={
        "code": "FM-A", "name": "Farm Alpha", "total_area_ha": 11.0, "location_id": loc_id, "status": "active",
    }).status_code == 200

    # RBAC: viewer is read-only
    client.post("/api/v1/auth/logout")
    login(client, "viewer", pw)
    assert client.post("/api/v1/zones", json={"farm_id": farm_a["id"], "name": "Nope"}).status_code == 403
    assert client.get("/api/v1/audit").status_code == 403


def test_bulk_import_csv_xlsx_duplicate_and_rollback(fm_client):
    client, pw, _ = fm_client
    login(client, "admin", pw)

    loc = client.post("/api/v1/locations", json={"country": "Cambodia", "province": "Pursat"}).json()
    farm = client.post("/api/v1/farms", json={"code": "FM-IMP", "name": "Import Farm", "location_id": loc["id"]}).json()
    client.post("/api/v1/zones", json={"farm_id": farm["id"], "code": "Z1", "name": "Zone 1"})

    # Download CSV & XLSX templates
    assert client.get("/api/v1/farm-imports/templates/blocks?format=csv").status_code == 200
    assert client.get("/api/v1/farm-imports/templates/blocks?format=xlsx").status_code == 200

    # Valid CSV import of 3 blocks
    csv_bytes = (
        "farm,zone,code,name,area_ha,soil_type,irrigation_type\n"
        "Import Farm,Zone 1,B-01,Block 01,0.3,Sandy loam,Drip\n"
        "Import Farm,Zone 1,B-02,Block 02,0.4,Clay loam,Drip\n"
        "Import Farm,Zone 1,B-03,Block 03,0.35,Loam,Furrow\n"
    ).encode()
    prev = client.post("/api/v1/farm-imports/preview", data={"entity": "blocks"}, files={"file": ("blocks.csv", csv_bytes)})
    assert prev.status_code == 200, prev.text
    assert prev.json()["summary"] == {"total": 3, "valid": 3, "duplicates": 0, "errors": 0}

    committed = client.post("/api/v1/farm-imports/commit", data={"entity": "blocks"}, files={"file": ("blocks.csv", csv_bytes)})
    assert committed.status_code == 201, committed.text
    assert committed.json()["inserted"] == 3
    assert len(client.get(f"/api/v1/blocks?farm_id={farm['id']}").json()) == 3

    # Re-upload detects duplicates cleanly & skips them
    dup_commit = client.post("/api/v1/farm-imports/commit", data={"entity": "blocks", "skip_duplicates": "true"}, files={"file": ("blocks.csv", csv_bytes)})
    assert dup_commit.status_code == 201
    assert dup_commit.json()["inserted"] == 0
    assert dup_commit.json()["skipped"] == 3

    # Invalid XLSX row aborts entire commit atomically
    wb = Workbook()
    ws = wb.active
    ws.append(["farm", "zone", "code", "name", "area_ha"])
    ws.append(["Import Farm", "Zone 1", "B-04", "Block 04", 0.5])
    ws.append(["Import Farm", "Missing Zone", "B-05", "Block 05", 0.5])
    buf = io.BytesIO()
    wb.save(buf)
    bad = client.post(
        "/api/v1/farm-imports/commit",
        data={"entity": "blocks"},
        files={"file": ("bad.xlsx", buf.getvalue())},
    )
    assert bad.status_code == 422
    assert len(client.get(f"/api/v1/blocks?farm_id={farm['id']}").json()) == 3

    # Import history logged
    hist = client.get("/api/v1/farm-imports/history").json()
    assert len(hist) == 2
