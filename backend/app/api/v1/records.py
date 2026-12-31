from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, create_model
from sqlalchemy import JSON, String, or_, select
from sqlalchemy.exc import IntegrityError

from app.core.db import database
from app.models import schema as s
from app.security.access import audit, check_farm, principal, require, scope

router = APIRouter(tags=["farm and administration records"])
FARM_MANAGEMENT_RESOURCES = {"locations", "farms", "zones", "blocks", "cycles", "batches"}
resources = {
    "locations": (s.locations, "admin"), "farms": (s.farms, "admin"),
    "zones": (s.zones, "farm"), "blocks": (s.blocks, "farm"), "cycles": (s.cycles, "farm"),
    "batches": (s.batches, "farm"), "crops": (s.crops, "admin"),
    "varieties": (s.varieties, "admin"), "stages": (s.stages, "admin"),
    "observations": (s.observations, "observe"), "quality-records": (s.quality_records, "observe"),
    "weather": (s.weather, "observe"), "soil": (s.soil, "observe"), "harvests": (s.harvests, "farm"),
    "recommendations": (s.recommendations, "review"), "alerts": (s.alerts, "review"),
    "reports": (s.reports, "farm"), "audit": (s.audit_logs, None),
    "roles": (s.roles, None), "permissions": (s.permissions, None), "role-permissions": (s.role_permissions, "admin"),
    "farm-access": (s.farm_access, "admin"), "settings": (s.system_settings, "admin"),
    "users": (s.users, None), "imports": (s.dataset_imports, None), "datasets": (s.datasets, None),
    "quality-issues": (s.data_quality_issues, None), "jobs": (s.jobs, None),
    "experiments": (s.experiments, None), "models": (s.models, None), "predictions": (s.predictions, None),
}
admin_only = {s.audit_logs, s.roles, s.permissions, s.role_permissions, s.farm_access, s.users, s.system_settings}
private = {"password_hash", "artifact"}


class Filters(BaseModel):
    country: str | None = None
    province: str | None = None
    district: str | None = None
    commune: str | None = None
    village: str | None = None
    location_id: int | None = None
    farm_id: int | None = None
    crop_id: int | None = None
    variety_id: int | None = None
    zone_id: int | None = None
    block_id: int | None = None
    cycle_id: int | None = None
    batch_id: int | None = None
    planted_on: date | None = None
    year: int | None = None
    season: str | None = None
    stage_id: int | None = None
    target: str | None = None
    kind: str | None = None
    status: str | None = None
    include_archived: bool = False
    q: str | None = None
    date_start: date | None = None
    date_end: date | None = None


def filtered(query, table, filters):
    direct = filters.model_dump(exclude_none=True)
    include_archived = direct.pop("include_archived", False)
    search_term = (direct.pop("q", None) or "").strip()

    if "status" in table.c and not include_archived and direct.get("status") != "archived":
        query = query.where(table.c.status != "archived")
    if "archived_at" in table.c and not include_archived and direct.get("status") != "archived":
        query = query.where(table.c.archived_at.is_(None))

    aliases = {
        s.locations: "location_id", s.farms: "farm_id", s.crops: "crop_id", s.varieties: "variety_id",
        s.zones: "zone_id", s.blocks: "block_id", s.cycles: "cycle_id", s.batches: "batch_id",
        s.stages: "stage_id",
    }
    if aliases.get(table) in direct:
        query = query.where(table.c.id == direct[aliases[table]])
    for key, value in direct.items():
        if key in table.c:
            query = query.where(table.c[key] == value)

    if search_term:
        pattern = f"%{search_term}%"
        searchable = [
            table.c[col]
            for col in ("name", "code", "description", "notes", "province", "district", "commune", "village", "season")
            if col in table.c
        ]
        if searchable:
            query = query.where(or_(*[col.ilike(pattern) for col in searchable]))

    if table is s.stages and filters.crop_id:
        query = query.where(
            table.c.variety_id.in_(select(s.varieties.c.id).where(s.varieties.c.crop_id == filters.crop_id))
        )
    if table is s.predictions and filters.target:
        query = query.where(table.c.model_id.in_(select(s.models.c.id).where(s.models.c.target == filters.target)))

    if table is s.locations:
        return query

    locations_filter = {
        key: direct[key] for key in ("country", "province", "district", "commune", "village") if key in direct
    }
    if "location_id" in direct and table is not s.farms and "farm_id" in table.c:
        query = query.where(
            table.c.farm_id.in_(select(s.farms.c.id).where(s.farms.c.location_id == direct["location_id"]))
        )
    if locations_filter and (table is s.farms or "farm_id" in table.c):
        geographic_farms = select(s.farms.c.id).join(s.locations).filter_by(**locations_filter)
        key = table.c.id if table is s.farms else table.c.farm_id
        query = query.where(key.in_(geographic_farms))

    criteria = {
        "crop_id": s.varieties.c.crop_id,
        "variety_id": s.batches.c.variety_id,
        "zone_id": s.blocks.c.zone_id,
        "block_id": s.batches.c.block_id,
        "cycle_id": s.batches.c.cycle_id,
        "batch_id": s.batches.c.id,
        "planted_on": s.batches.c.planted_on,
        "year": s.cycles.c.year,
        "season": s.cycles.c.season,
    }
    related = [column == direct[key] for key, column in criteria.items() if key in direct]
    if related:
        storage = (
            s.batches.join(s.blocks, s.batches.c.block_id == s.blocks.c.id)
            .join(s.varieties)
            .join(s.cycles, s.batches.c.cycle_id == s.cycles.c.id)
        )
        links = {
            s.farms: s.batches.c.farm_id,
            s.zones: s.blocks.c.zone_id,
            s.blocks: s.batches.c.block_id,
            s.cycles: s.batches.c.cycle_id,
            s.batches: s.batches.c.id,
        }
        production_filters = {"crop_id", "variety_id", "cycle_id", "batch_id", "planted_on", "year", "season"}
        if table in links and (table is s.batches or production_filters.intersection(direct)):
            query = query.where(table.c.id.in_(select(links[table]).select_from(storage).where(*related)))
        elif "batch_id" in table.c:
            query = query.where(table.c.batch_id.in_(select(s.batches.c.id).select_from(storage).where(*related)))

    day = next((table.c[key] for key in ("observed_on", "planted_on", "cutoff") if key in table.c), None)
    if day is not None:
        if filters.date_start:
            query = query.where(day >= filters.date_start)
        if filters.date_end:
            query = query.where(day <= filters.date_end)
    return query


def response_columns(table):
    return [column for column in table.c if column.name not in private]


def input_schema(table):
    fields = {}
    for column in table.c:
        if column.name in {"id", "created_at", "archived_at", *private}:
            continue
        if isinstance(column.type, JSON):
            kind = dict[str, Any]
        else:
            kind = column.type.python_type
        has_default = column.server_default is not None
        fields[column.name] = (kind, ...) if (not column.nullable and not has_default) else (kind | None, None)
    return create_model(table.name.title().replace("_", "") + "Input",
                        __config__=ConfigDict(extra="forbid", allow_inf_nan=False), **fields)


def output_schema(table):
    fields = {}
    for column in response_columns(table):
        kind = dict[str, Any] if isinstance(column.type, JSON) else column.type.python_type
        fields[column.name] = (kind | None, ...) if column.nullable else (kind, ...)
    if table is s.crops:
        fields["prediction_availability"] = (str | None, None)
    return create_model(table.name.title().replace("_", "") + "Response", **fields)


def validate_relations(db, user, table, values):
    farm_id = values.get("farm_id")
    if farm_id is not None:
        check_farm(db, user, farm_id)
    for foreign in table.foreign_keys:
        value = values.get(foreign.parent.name)
        if value is None:
            continue
        target = foreign.column.table
        record = db.execute(scope(select(target).where(foreign.column == value), target, user)).mappings().first()
        if record is None or (farm_id is not None and "farm_id" in target.c and record["farm_id"] != farm_id):
            raise HTTPException(422, f"Invalid {foreign.parent.name} for this farm")
    if values.get("stage_id") and values.get("batch_id"):
        stage_variety = db.scalar(select(s.stages.c.variety_id).where(s.stages.c.id == values["stage_id"]))
        batch_variety = db.scalar(select(s.batches.c.variety_id).where(s.batches.c.id == values["batch_id"]))
        if stage_variety != batch_variety:
            raise HTTPException(422, "Stage does not belong to this batch's variety")
    for column in table.c:
        value = values.get(column.name)
        if isinstance(column.type, String) and value is not None:
            if not value.strip() or len(value) > column.type.length:
                raise HTTPException(422, f"Invalid length for {column.name}")
    if table is s.harvests:
        if values["ripeness"] not in {"ripe", "unripe", "mixed", "unknown"}:
            raise HTTPException(422, "Invalid ripeness classification")
        if values["grade"] not in {"marketable", "rejected", "unknown"}:
            raise HTTPException(422, "Invalid grade classification")
        if values["verified"] and "review" not in user["permissions"]:
            raise HTTPException(403, "Agronomic review is required to verify a harvest")


def register(resource, table, grant):
    schema = input_schema(table) if grant else None
    output = output_schema(table)

    def listing(filters: Filters = Depends(), limit: int = Query(100, ge=1, le=500),
                offset: int = Query(0, ge=0), db=Depends(database), user=Depends(principal)):
        require(user, "admin" if table in admin_only else "read")
        query = scope(select(*response_columns(table)), table, user)
        if table is s.locations and "admin" not in user["permissions"]:
            query = query.where(table.c.id.in_(scope(select(s.farms.c.location_id), s.farms, user)))
        query = filtered(query, table, filters).order_by(table.c.id.desc()).offset(offset).limit(limit)
        rows = [dict(row) for row in db.execute(query).mappings()]
        if table is s.crops:
            available = select(s.models.c.crop_id).where(s.models.c.state == "validated")
            trained = set(db.execute(scope(filtered(available, s.models, filters), s.models, user)).scalars())
            for row in rows:
                row["prediction_availability"] = "Validated model available" if row["id"] in trained else "Awaiting data or model development"
        return rows

    router.add_api_route(f"/{resource}", listing, methods=["GET"], name=f"list_{table.name}",
                         response_model=list[output], response_model_exclude_unset=True)
    if not grant:
        return

    def save(body, db, user, record_id=None):
        require(user, grant)
        values = body.model_dump()
        validate_relations(db, user, table, values)
        try:
            with db.begin_nested():
                if record_id is None:
                    statement = table.insert().values(**values)
                else:
                    if "farm_id" in table.c:
                        old = db.execute(scope(select(table.c.farm_id).where(table.c.id == record_id), table, user)).scalar()
                        if old is None:
                            raise HTTPException(404, "Record not found")
                        if old != values["farm_id"]:
                            raise HTTPException(422, "Farm cannot change after creation")
                    statement = scope(table.update().where(table.c.id == record_id), table, user).values(**values)
                row = db.execute(statement.returning(*response_columns(table))).mappings().first()
                if row is None:
                    raise HTTPException(404, "Record not found")
                audit(db, user, "create" if record_id is None else "update", table, row["id"], values.get("farm_id"))
        except IntegrityError:
            raise HTTPException(409, "Record conflicts with a database constraint") from None
        return dict(row)

    def create(body, db=Depends(database), user=Depends(principal)):
        return save(body, db, user)

    def update(record_id: int, body, db=Depends(database), user=Depends(principal)):
        return save(body, db, user, record_id)

    for endpoint in (create, update):
        endpoint.__annotations__["body"] = schema
    router.add_api_route(f"/{resource}", create, methods=["POST"], status_code=201, name=f"create_{table.name}",
                         response_model=output, response_model_exclude_unset=True)
    router.add_api_route(f"/{resource}/{{record_id}}", update, methods=["PUT"], name=f"update_{table.name}",
                         response_model=output, response_model_exclude_unset=True)


for _name, (_table, _grant) in resources.items():
    if _name not in FARM_MANAGEMENT_RESOURCES:
        register(_name, _table, _grant)


class UserInput(BaseModel):
    email: str
    name: str
    password: str
    role_id: int


@router.post("/users", status_code=201)
def create_user(body: UserInput, db=Depends(database), user=Depends(principal)):
    from app.api.v1.auth import hasher

    require(user, "admin")
    email = body.email.strip().lower()
    if not (3 <= len(email) <= 254 and "@" in email and 12 <= len(body.password) <= 256
            and 1 <= len(body.name.strip()) <= 160):
        raise HTTPException(422, "Enter an email, a name and a password of at least 12 characters")
    role = db.scalar(select(s.roles.c.name).where(s.roles.c.id == body.role_id))
    if not role:
        raise HTTPException(422, "Role does not exist")
    try:
        with db.begin_nested():
            record = db.execute(s.users.insert().values(email=email, name=body.name.strip(),
                role_id=body.role_id, password_hash=hasher.hash(body.password))
                .returning(s.users.c.id, s.users.c.email, s.users.c.name)).mappings().one()
            audit(db, user, "create", s.users, record["id"])
    except IntegrityError:
        raise HTTPException(409, "Email or role conflicts with an existing record") from None
    return dict(record)


@router.get("/record-schema/{resource}")
def record_schema(resource: str, editing: bool = False, user=Depends(principal)):
    if resource == "users":
        require(user, "admin")
        return (UserUpdate if editing else UserInput).model_json_schema()
    if resource not in resources or not resources[resource][1]:
        raise HTTPException(404, "Record is read-only")
    table, permission = resources[resource]
    require(user, permission)
    return input_schema(table).model_json_schema()


class UserUpdate(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    name: str = Field(min_length=1, max_length=160)
    role_id: int
    active: bool
    password: str | None = Field(default=None, min_length=12, max_length=256)


@router.put("/users/{record_id}")
def update_user(record_id: int, body: UserUpdate, db=Depends(database), user=Depends(principal)):
    from app.api.v1.auth import hasher

    require(user, "admin")
    email = body.email.strip().lower()
    if "@" not in email or not body.name.strip():
        raise HTTPException(422, "Enter an email and name")
    role = db.scalar(select(s.roles.c.name).where(s.roles.c.id == body.role_id))
    if not role:
        raise HTTPException(422, "Role does not exist")
    if record_id == user["id"] and (not body.active or role != "administrator"):
        raise HTTPException(409, "Your current administrator role must remain active")
    updates = {"email": email, "name": body.name.strip(), "role_id": body.role_id, "active": body.active}
    if body.password is not None:
        updates["password_hash"] = hasher.hash(body.password)
    try:
        with db.begin_nested():
            row = db.execute(scope(s.users.update().where(s.users.c.id == record_id), s.users, user).values(**updates)
                             .returning(*response_columns(s.users))).mappings().first()
            if row is None:
                raise HTTPException(404, "User not found")
            if body.password is not None or not body.active:
                db.execute(s.sessions.delete().where(s.sessions.c.user_id == record_id))
            audit(db, user, "update", s.users, record_id)
    except IntegrityError:
        raise HTTPException(409, "Email conflicts with an existing record") from None
    return dict(row)


@router.delete("/role-permissions/{record_id}", status_code=204)
def delete_role_permission(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    row = db.execute(
        select(
            s.role_permissions.c.id,
            s.roles.c.name.label("role"),
            s.permissions.c.name.label("permission"),
        )
        .select_from(
            s.role_permissions
            .join(s.roles, s.role_permissions.c.role_id == s.roles.c.id)
            .join(s.permissions, s.role_permissions.c.permission_id == s.permissions.c.id)
        )
        .where(s.role_permissions.c.id == record_id)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Role permission not found")
    if row["role"] == "administrator" and row["permission"] == "admin":
        raise HTTPException(409, "Administrator role must retain admin permission")
    with db.begin_nested():
        db.execute(s.role_permissions.delete().where(s.role_permissions.c.id == record_id))
        audit(db, user, "delete", s.role_permissions, record_id)


@router.delete("/farm-access/{record_id}", status_code=204)
def delete_farm_access(record_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    row = db.execute(
        select(s.farm_access.c.id, s.farm_access.c.farm_id).where(s.farm_access.c.id == record_id)
    ).mappings().first()
    if row is None:
        raise HTTPException(404, "Farm access record not found")
    with db.begin_nested():
        db.execute(s.farm_access.delete().where(s.farm_access.c.id == record_id))
        audit(db, user, "delete", s.farm_access, record_id, row["farm_id"])
