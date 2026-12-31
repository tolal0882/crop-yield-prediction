import hashlib
from datetime import UTC, datetime

from fastapi import Cookie, Depends, HTTPException
from sqlalchemy import select

from app.core.config import settings
from app.core.db import database
from app.models import schema as s


ROLE_PERMISSIONS = {
    "administrator": {"admin", "read", "farm", "observe", "analyze", "predict", "review"},
    "farm_manager": {"read", "farm", "observe", "predict"},
    "agronomist": {"read", "observe", "review"},
    "field_worker": {"read", "observe"},
    "harvest_team": {"read", "farm"},
    "data_analyst": {"read", "analyze"},
    "viewer": {"read"},
}


def now():
    return datetime.now(UTC).replace(tzinfo=None)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def demo_workspace(db):
    return db.execute(select(s.demo_workspace).where(s.demo_workspace.c.id == 1)).mappings().first()


def principal(db=Depends(database), yieldlab_session: str | None = Cookie(default=None)):
    if not yieldlab_session:
        raise HTTPException(401, "Sign in to continue")
    query = (
        select(s.users.c.id, s.users.c.name, s.users.c.email, s.roles.c.name.label("role"))
        .select_from(s.sessions.join(s.users).join(s.roles))
        .where(s.sessions.c.token_hash == digest(yieldlab_session),
               s.sessions.c.expires_at > now(), s.users.c.active.is_(True))
    )
    user = db.execute(query).mappings().first()
    if user is None:
        raise HTTPException(401, "Session expired")
    workspace = demo_workspace(db)
    is_demo = workspace is not None and user["id"] == workspace["user_id"]
    if is_demo:
        if not settings.demo_enabled:
            raise HTTPException(401, "Demo access is disabled")
        return {**user, "role": "viewer", "permissions": ["read"], "demo": True, "workspace": workspace}
    permissions = db.execute(
        select(s.permissions.c.name).select_from(s.role_permissions.join(s.permissions).join(s.roles))
        .where(s.roles.c.name == user["role"])
    ).scalars()
    return {**user, "permissions": sorted(permissions), "demo": False, "workspace": workspace}


def require(user, permission):
    if permission not in user["permissions"]:
        raise HTTPException(403, "Permission required")


def allowed_farms(user):
    return select(s.farm_access.c.farm_id).where(s.farm_access.c.user_id == user["id"])


def scope(query, table, user):
    workspace = user["workspace"]
    if workspace is not None:
        if table is s.farms or "farm_id" in table.c:
            field, key = table.c.id if table is s.farms else table.c.farm_id, "farm_id"
        else:
            fields = {
                s.locations: (s.locations.c.id, "location_id"),
                s.crops: (s.crops.c.id, "crop_id"),
                s.varieties: (s.varieties.c.id, "variety_id"),
                s.stages: (s.stages.c.variety_id, "variety_id"),
                s.users: (s.users.c.id, "user_id"),
            }
            field, key = fields.get(table, (None, None))
        if field is not None:
            if user["demo"]:
                return query.where(field == workspace[key])
            query = query.where(field.is_distinct_from(workspace[key]))
    if "admin" in user["permissions"]:
        return query
    if table is s.farms or "farm_id" in table.c:
        key = table.c.id if table is s.farms else table.c.farm_id
        return query.where(key.in_(allowed_farms(user)))
    return query


def check_farm(db, user, farm_id):
    farm = db.execute(scope(select(s.farms.c.id).where(s.farms.c.id == farm_id), s.farms, user)).scalar()
    if farm is None:
        raise HTTPException(404, "Farm not found")


def audit(db, user, action, table, record_id, farm_id=None):
    db.execute(s.audit_logs.insert().values(user_id=user["id"], farm_id=farm_id,
                                            action=action, entity=table.name, record_id=record_id))
