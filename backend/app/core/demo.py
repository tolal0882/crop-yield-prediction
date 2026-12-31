"""Install the synthetic demo workspace when explicitly enabled."""
import secrets
from datetime import date, timedelta


from app.api.v1.auth import DEMO_EMAIL, hasher
from app.core.config import settings
from app.core.db import engine
from app.core.seed import ensure
from app.models import schema as s
from app.security.access import demo_workspace


def seed_demo(db):
    if demo_workspace(db) is not None:
        return

    def insert(table, **values):
        return db.execute(table.insert().values(**values)).inserted_primary_key[0]

    role_id = ensure(db, s.roles, {"name": "viewer"})
    user_id = insert(s.users, email=DEMO_EMAIL, name="Demo Viewer", role_id=role_id,
                     password_hash=hasher.hash(secrets.token_urlsafe(32)))
    location_id = insert(s.locations, country="Cambodia", province="Pursat (sample)")
    farm_id = insert(s.farms, name="YieldLab Sample Farm", location_id=location_id)
    crop_id = insert(s.crops, name="Chili (sample)", base_temperature_c=10)
    variety_id = insert(s.varieties, crop_id=crop_id, name="Chili demo variety")
    insert(s.stages, variety_id=variety_id, sequence=1, name="Harvest")
    zone_id = insert(s.zones, farm_id=farm_id, name="Sample Zone")
    block_id = insert(s.blocks, farm_id=farm_id, zone_id=zone_id, name="Sample Block", area_ha=0.4)
    planted = date(2026, 5, 4)
    cycle_id = insert(s.cycles, farm_id=farm_id, name="Sample Season", season="Demo", year=planted.year)
    batch_id = insert(s.batches, farm_id=farm_id, block_id=block_id, variety_id=variety_id, cycle_id=cycle_id,
                      code="DEMO-01", planted_on=planted, plant_count=800)
    for day, weight in ((90, 42), (97, 57), (104, 51)):
        harvested = planted + timedelta(days=day)
        insert(s.harvests, farm_id=farm_id, batch_id=batch_id, observed_on=harvested, available_on=harvested,
               source="Synthetic demo record", weight_kg=weight, ripeness="ripe", grade="marketable", verified=True)
    insert(s.demo_workspace, id=1, user_id=user_id, farm_id=farm_id, location_id=location_id,
           crop_id=crop_id, variety_id=variety_id)


if __name__ == "__main__" and settings.demo_enabled:
    with engine.begin() as db:
        seed_demo(db)
