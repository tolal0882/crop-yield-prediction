import argparse
import getpass

from sqlalchemy import select

from app.api.v1.auth import hasher
from app.core.db import engine
from app.models import schema as s
from app.security.access import ROLE_PERMISSIONS


STAGES = ["Transplanting", "Establishment", "Vegetative growth", "Flowering", "Fruit set",
          "First-harvest preparation", "Fruit maturity", "Harvest", "Post-harvest plant health",
          "End of production cycle"]


def ensure(db, table, identity, **values):
    query = select(table.c.id).filter_by(**identity)
    existing = db.execute(query).scalar()
    return existing if existing is not None else db.execute(table.insert().values(**identity, **values)).inserted_primary_key[0]


def catalog(db):
    for role, grants in ROLE_PERMISSIONS.items():
        role_id = ensure(db, s.roles, {"name": role})
        for grant in sorted(grants):
            permission_id = ensure(db, s.permissions, {"name": grant})
            ensure(db, s.role_permissions, {"role_id": role_id, "permission_id": permission_id})
    chili = ensure(db, s.crops, {"name": "Chili"}, base_temperature_c=10)
    variety = ensure(db, s.varieties, {"crop_id": chili, "name": "Red Sky 86 F1 Hot Chilli"})
    for sequence, name in enumerate(STAGES, 1):
        ensure(db, s.stages, {"variety_id": variety, "sequence": sequence}, name=name)
    for name in ("Rice", "Cassava", "Maize", "Soybeans", "Cashew", "Mango", "Banana"):
        ensure(db, s.crops, {"name": name})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", default="Administrator")
    args = parser.parse_args()
    password = getpass.getpass("Administrator password: ")
    if len(password) < 12:
        parser.error("Use a password with at least 12 characters.")
    with engine.begin() as db:
        catalog(db)
        role = db.execute(select(s.roles.c.id).where(s.roles.c.name == "administrator")).scalar_one()
        ensure(db, s.users, {"email": args.email.lower()}, name=args.name,
               role_id=role, password_hash=hasher.hash(password))


if __name__ == "__main__":
    main()
