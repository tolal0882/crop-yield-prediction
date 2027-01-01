"""Administrator control plane APIs backed by real database state."""
import csv
import hashlib
import io
import json
import time
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, text

from app.core.db import database, engine
from app.models import schema as s
from app.security.access import audit, now, principal, require

router = APIRouter(prefix="/admin", tags=["administration"])

ROLE_ORDER = [
    "administrator",
    "farm_manager",
    "agronomist",
    "field_worker",
    "harvest_team",
    "data_analyst",
    "viewer",
]
PERMISSION_ORDER = ["read", "farm", "observe", "review", "analyze", "predict", "admin"]

SETTING_QAQC = "admin:qaqc_config"
SETTING_PLATFORM = "admin:platform_settings"
SETTING_VALIDATION_ISSUES = "admin:validation_issues"
SETTING_VALIDATION_STATUS = "admin:validation_status"
SETTING_BACKUP_HISTORY = "admin:backup_history"
SETTING_BACKUP_SCHEDULE = "admin:backup_schedule"
SETTING_PROVENANCE = "admin:data_provenance"
SETTING_PENDING_REGISTRATIONS = "admin:pending_registrations"

DEFAULT_QAQC_CONFIG: dict[str, Any] = {
    "policies": [
        {
            "key": "pre_harvest_inspection",
            "name": "Pre-harvest inspection",
            "description": "Require QA/QC review before verifying harvest records.",
            "enabled": True,
        },
        {
            "key": "random_sample_grading",
            "name": "Random sample grading",
            "description": "Grade a minimum percentage of every harvested batch.",
            "enabled": True,
        },
        {
            "key": "automatic_escalation",
            "name": "Automatic escalation",
            "description": "Flag batches exceeding the rejection threshold for manager review.",
            "enabled": False,
        },
    ],
    "sample_pct": 12,
    "rejection_threshold_pct": 8,
    "rejection_reasons": [
        "Disease damage",
        "Undersized",
        "Overripe",
        "Physical damage",
        "Color defect",
    ],
    "stage_guidelines": [],
}

DEFAULT_PLATFORM_SETTINGS: dict[str, Any] = {
    "general": {
        "platform_name": "YieldLab Cambodia",
        "default_country": "Cambodia",
        "timezone": "Asia/Phnom_Penh",
        "default_area_unit": "ha",
        "default_weight_unit": "kg",
        "maintenance_mode": False,
    },
    "security": {
        "require_strong_passwords": True,
        "min_password_length": 12,
        "session_hours": 12,
        "require_mfa_note": False,
        "auto_revoke_on_suspend": True,
        "allow_demo_access": False,
    },
    "notifications": {
        "daily_digest": True,
        "validation_alerts": True,
        "import_failure_alerts": True,
        "audit_change_alerts": True,
    },
    "integrations": {
        "weather_feed_enabled": False,
        "gis_geojson_import": True,
        "bulk_excel_import": True,
    },
}

DEFAULT_BACKUP_SCHEDULE: dict[str, Any] = {
    "daily_snapshot": True,
    "weekly_archive": True,
    "retention_days": 90,
}

EXPORTABLE_TABLES: dict[str, Any] = {
    "locations": s.locations,
    "farms": s.farms,
    "zones": s.zones,
    "blocks": s.blocks,
    "cycles": s.cycles,
    "batches": s.batches,
    "crops": s.crops,
    "varieties": s.varieties,
    "stages": s.stages,
    "users": s.users,
}


def _get_setting(db, key: str, default: Any) -> Any:
    row = db.execute(
        select(s.system_settings.c.value).where(s.system_settings.c.name == key)
    ).scalar()
    if row is None:
        return json.loads(json.dumps(default))
    return row


def _put_setting(db, user, key: str, value: Any) -> int:
    payload = jsonable_encoder(value)
    existing_id = db.scalar(
        select(s.system_settings.c.id).where(s.system_settings.c.name == key)
    )
    if existing_id is None:
        record_id = db.execute(
            s.system_settings.insert().values(name=key, value=payload)
        ).inserted_primary_key[0]
        audit(db, user, "create", s.system_settings, record_id)
        return record_id
    db.execute(
        s.system_settings.update()
        .where(s.system_settings.c.id == existing_id)
        .values(value=payload)
    )
    audit(db, user, "update", s.system_settings, existing_id)
    return existing_id


def _demo_user_id(db) -> int | None:
    return db.scalar(
        select(s.demo_workspace.c.user_id).where(s.demo_workspace.c.id == 1)
    )


def _sort_names(items: list[dict[str, Any]], order: list[str]) -> list[dict[str, Any]]:
    def key(item: dict[str, Any]) -> tuple[int, str]:
        name = str(item.get("name", ""))
        return (order.index(name) if name in order else len(order), name)

    return sorted(items, key=key)


def _iso(val: Any) -> str | None:
    if val is None:
        return None
    if isinstance(val, (datetime, date)):
        return val.isoformat()
    return str(val)


def _active_admin_count(db, exclude_user_id: int | None = None) -> int:
    admin_role_id = db.scalar(
        select(s.roles.c.id).where(s.roles.c.name == "administrator")
    )
    if admin_role_id is None:
        return 0
    query = select(func.count()).select_from(s.users).where(
        s.users.c.role_id == admin_role_id,
        s.users.c.active.is_(True),
    )
    if exclude_user_id is not None:
        query = query.where(s.users.c.id != exclude_user_id)
    return int(db.scalar(query) or 0)


def _list_validation_issues(db) -> list[dict[str, Any]]:
    status_overrides: dict[str, str] = _get_setting(db, SETTING_VALIDATION_STATUS, {})
    custom_issues: list[dict[str, Any]] = _get_setting(db, SETTING_VALIDATION_ISSUES, [])

    db_issues_rows = db.execute(
        select(
            s.data_quality_issues.c.id,
            s.data_quality_issues.c.severity,
            s.data_quality_issues.c.detail,
            s.data_quality_issues.c.created_at,
            s.dataset_imports.c.filename,
        )
        .select_from(
            s.data_quality_issues.join(
                s.dataset_imports,
                s.data_quality_issues.c.import_id == s.dataset_imports.c.id,
            )
        )
        .order_by(s.data_quality_issues.c.id.desc())
        .limit(200)
    ).mappings().all()

    items: list[dict[str, Any]] = []
    for row in db_issues_rows:
        issue_id = f"dq-{row['id']}"
        items.append({
            "id": issue_id,
            "source": row["filename"],
            "rule": row["detail"],
            "severity": (row["severity"] or "warning").capitalize(),
            "owner": "System Import",
            "status": status_overrides.get(issue_id, "Open"),
            "detected_at": _iso(row["created_at"]),
            "origin": "dataset_import",
        })

    for issue in custom_issues:
        issue_id = str(issue.get("id"))
        items.append({
            "id": issue_id,
            "source": issue.get("source", "Manual review"),
            "rule": issue.get("rule", ""),
            "severity": issue.get("severity", "Warning"),
            "owner": issue.get("owner", "Administrator"),
            "status": status_overrides.get(issue_id, issue.get("status", "Open")),
            "detected_at": issue.get("detected_at"),
            "origin": "manual",
        })

    items.sort(key=lambda x: str(x.get("detected_at") or ""), reverse=True)
    return items


# ---------------------------------------------------------------------------
# 1. Admin Dashboard Overview
# ---------------------------------------------------------------------------

@router.get("/overview")
def admin_overview(
    days: int = Query(7, ge=1, le=90),
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    demo_uid = _demo_user_id(db)

    users_q = select(s.users.c.active)
    if demo_uid is not None:
        users_q = users_q.where(s.users.c.id != demo_uid)
    user_flags = list(db.execute(users_q).scalars())
    total_users = len(user_flags)
    active_users = sum(1 for a in user_flags if a)
    suspended_users = total_users - active_users

    total_farms = int(db.scalar(select(func.count()).select_from(s.farms)) or 0)
    active_farms = int(
        db.scalar(
            select(func.count())
            .select_from(s.farms)
            .where(s.farms.c.archived_at.is_(None), s.farms.c.status != "archived")
        )
        or 0
    )
    total_zones = int(
        db.scalar(
            select(func.count()).select_from(s.zones).where(s.zones.c.archived_at.is_(None))
        )
        or 0
    )
    total_blocks = int(
        db.scalar(
            select(func.count()).select_from(s.blocks).where(s.blocks.c.archived_at.is_(None))
        )
        or 0
    )
    active_batches = int(
        db.scalar(
            select(func.count())
            .select_from(s.batches)
            .where(
                s.batches.c.archived_at.is_(None),
                s.batches.c.status.in_(("planned", "planted", "growing", "harvesting")),
            )
        )
        or 0
    )
    farm_imports = int(db.scalar(select(func.count()).select_from(s.farm_import_runs)) or 0)
    dataset_imports = int(select(func.count()).select_from(s.dataset_imports).scalar() if False else (db.scalar(select(func.count()).select_from(s.dataset_imports)) or 0))
    total_audit = int(db.scalar(select(func.count()).select_from(s.audit_logs)) or 0)
    active_sessions = int(
        db.scalar(
            select(func.count())
            .select_from(s.sessions)
            .where(s.sessions.c.expires_at > now())
        )
        or 0
    )

    issues = _list_validation_issues(db)
    open_issues = sum(1 for item in issues if item["status"] in {"Open", "Review"})

    # Real daily activity counts over the requested window
    cutoff = now() - timedelta(days=days - 1)
    cutoff_day = cutoff.date()
    audit_dates = list(
        db.execute(
            select(s.audit_logs.c.created_at).where(s.audit_logs.c.created_at >= cutoff.replace(hour=0, minute=0, second=0, microsecond=0))
        ).scalars()
    )
    counts_by_day: dict[str, int] = {}
    for dt in audit_dates:
        day_key = dt.date().isoformat() if isinstance(dt, datetime) else str(dt)[:10]
        counts_by_day[day_key] = counts_by_day.get(day_key, 0) + 1

    activity_series = []
    for offset in range(days):
        d = (cutoff_day + timedelta(days=offset)).isoformat()
        activity_series.append({"date": d, "events": counts_by_day.get(d, 0)})

    # Live DB ping latency
    ping_start = time.perf_counter()
    db.execute(text("SELECT 1"))
    db_latency_ms = round((time.perf_counter() - ping_start) * 1000, 1)

    recent_rows = db.execute(
        select(
            s.audit_logs.c.id,
            s.audit_logs.c.action,
            s.audit_logs.c.entity,
            s.audit_logs.c.record_id,
            s.audit_logs.c.created_at,
            s.users.c.name.label("actor_name"),
            s.users.c.email.label("actor_email"),
            s.roles.c.name.label("actor_role"),
        )
        .select_from(
            s.audit_logs
            .join(s.users, s.audit_logs.c.user_id == s.users.c.id)
            .join(s.roles, s.users.c.role_id == s.roles.c.id)
        )
        .order_by(s.audit_logs.c.id.desc())
        .limit(12)
    ).mappings().all()

    pending_map = _get_setting(db, SETTING_PENDING_REGISTRATIONS, {})
    pending_ids = {int(k) for k in pending_map.keys() if str(k).isdigit()} if isinstance(pending_map, dict) else set()
    pending_users = 0
    if pending_ids:
        pending_users = int(
            db.scalar(
                select(func.count())
                .select_from(s.users)
                .where(s.users.c.id.in_(pending_ids), s.users.c.active.is_(False))
            )
            or 0
        )

    return {
        "counts": {
            "total_users": total_users,
            "active_users": active_users,
            "suspended_users": max(0, suspended_users - pending_users),
            "pending_users": pending_users,
            "total_farms": total_farms,
            "active_farms": active_farms,
            "total_zones": total_zones,
            "total_blocks": total_blocks,
            "active_batches": active_batches,
            "open_issues": open_issues,
            "total_imports": farm_imports + dataset_imports,
            "total_audit_events": total_audit,
            "active_sessions": active_sessions,
        },
        "activity": activity_series,
        "health": [
            {
                "service": "Primary database",
                "status": "Healthy",
                "detail": f"{engine.dialect.name} · {db_latency_ms} ms ping",
            },
            {
                "service": "Authentication sessions",
                "status": "Healthy",
                "detail": f"{active_sessions} active session(s)",
            },
            {
                "service": "Bulk import pipeline",
                "status": "Healthy",
                "detail": f"{farm_imports + dataset_imports} recorded import run(s)",
            },
            {
                "service": "Data quality queue",
                "status": "Review" if open_issues > 0 else "Healthy",
                "detail": f"{open_issues} open issue(s)",
            },
        ],
        "recent_events": [
            {
                "id": r["id"],
                "action": r["action"],
                "entity": r["entity"],
                "record_id": r["record_id"],
                "actor_name": r["actor_name"],
                "actor_email": r["actor_email"],
                "actor_role": r["actor_role"],
                "created_at": _iso(r["created_at"]),
            }
            for r in recent_rows
        ],
    }


# ---------------------------------------------------------------------------
# 2. User Management (enriched + suspend/activate/delete)
# ---------------------------------------------------------------------------

@router.get("/users")
def admin_list_users(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    demo_uid = _demo_user_id(db)
    query = (
        select(
            s.users.c.id,
            s.users.c.name,
            s.users.c.email,
            s.users.c.role_id,
            s.users.c.active,
            s.users.c.created_at,
            s.roles.c.name.label("role"),
        )
        .select_from(s.users.join(s.roles, s.users.c.role_id == s.roles.c.id))
        .order_by(s.users.c.id.asc())
    )
    if demo_uid is not None:
        query = query.where(s.users.c.id != demo_uid)
    rows = [dict(r) for r in db.execute(query).mappings()]

    access_rows = db.execute(
        select(
            s.farm_access.c.id.label("access_id"),
            s.farm_access.c.user_id,
            s.farms.c.id,
            s.farms.c.name,
            s.farms.c.code,
        ).select_from(s.farm_access.join(s.farms, s.farm_access.c.farm_id == s.farms.c.id))
    ).mappings().all()
    farms_by_user: dict[int, list[dict[str, Any]]] = {}
    for row in access_rows:
        farms_by_user.setdefault(row["user_id"], []).append({
            "access_id": row["access_id"],
            "id": row["id"],
            "name": row["name"],
            "code": row["code"],
        })

    audit_last = dict(
        db.execute(
            select(s.audit_logs.c.user_id, func.max(s.audit_logs.c.created_at)).group_by(
                s.audit_logs.c.user_id
            )
        ).all()
    )

    pending_map = _get_setting(db, SETTING_PENDING_REGISTRATIONS, {})
    if not isinstance(pending_map, dict):
        pending_map = {}

    result = []
    for row in rows:
        meta = pending_map.get(str(row["id"])) if not row["active"] else None
        is_pending = bool(meta) and not row["active"]
        result.append({
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role_id": row["role_id"],
            "role": row["role"],
            "active": bool(row["active"]),
            "pending_approval": is_pending,
            "registration_note": meta.get("note") if isinstance(meta, dict) else None,
            "requested_at": meta.get("requested_at") if isinstance(meta, dict) else None,
            "status": "Pending" if is_pending else ("Active" if row["active"] else "Suspended"),
            "created_at": _iso(row["created_at"]),
            "last_active_at": _iso(audit_last.get(row["id"])),
            "farms": farms_by_user.get(row["id"], []),
        })
    return result


class ApproveUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role_id: int | None = None
    farm_ids: list[int] = Field(default_factory=list)


@router.post("/users/{user_id}/approve")
def admin_approve_user(
    user_id: int,
    body: ApproveUserRequest | None = None,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    target = db.execute(select(s.users).where(s.users.c.id == user_id)).mappings().first()
    if target is None:
        raise HTTPException(404, "User not found")
    payload = body or ApproveUserRequest()
    updates: dict[str, Any] = {"active": True}
    if payload.role_id is not None:
        role_exists = db.scalar(select(s.roles.c.id).where(s.roles.c.id == payload.role_id))
        if role_exists is None:
            raise HTTPException(422, "Selected position does not exist")
        updates["role_id"] = payload.role_id
    pending_map = _get_setting(db, SETTING_PENDING_REGISTRATIONS, {})
    if not isinstance(pending_map, dict):
        pending_map = {}
    with db.begin_nested():
        db.execute(s.users.update().where(s.users.c.id == user_id).values(**updates))
        for farm_id in payload.farm_ids:
            farm_exists = db.scalar(select(s.farms.c.id).where(s.farms.c.id == farm_id))
            if farm_exists is None:
                continue
            already = db.scalar(
                select(s.farm_access.c.id).where(
                    s.farm_access.c.user_id == user_id,
                    s.farm_access.c.farm_id == farm_id,
                )
            )
            if already is None:
                db.execute(s.farm_access.insert().values(user_id=user_id, farm_id=farm_id))
        if str(user_id) in pending_map:
            pending_map.pop(str(user_id), None)
            _put_setting(db, user, SETTING_PENDING_REGISTRATIONS, pending_map)
        audit(db, user, "approve", s.users, user_id)
    return {"id": user_id, "active": True, "status": "Active"}


@router.post("/users/{user_id}/reject", status_code=204)
def admin_reject_user(user_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    target = db.execute(select(s.users).where(s.users.c.id == user_id)).mappings().first()
    if target is None:
        raise HTTPException(404, "User not found")
    pending_map = _get_setting(db, SETTING_PENDING_REGISTRATIONS, {})
    if not isinstance(pending_map, dict) or str(user_id) not in pending_map or target["active"]:
        raise HTTPException(409, "Only pending inactive registration requests can be rejected")
    with db.begin_nested():
        db.execute(s.sessions.delete().where(s.sessions.c.user_id == user_id))
        db.execute(s.farm_access.delete().where(s.farm_access.c.user_id == user_id))
        db.execute(s.users.delete().where(s.users.c.id == user_id))
        pending_map.pop(str(user_id), None)
        _put_setting(db, user, SETTING_PENDING_REGISTRATIONS, pending_map)
        audit(db, user, "reject", s.users, user_id)


@router.post("/users/{user_id}/suspend")
def admin_suspend_user(user_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    if user_id == user["id"]:
        raise HTTPException(409, "You cannot suspend your own administrator account")
    target = db.execute(
        select(s.users.c.id, s.users.c.active, s.roles.c.name.label("role"))
        .select_from(s.users.join(s.roles, s.users.c.role_id == s.roles.c.id))
        .where(s.users.c.id == user_id)
    ).mappings().first()
    if target is None:
        raise HTTPException(404, "User not found")
    if target["role"] == "administrator" and target["active"] and _active_admin_count(db, user_id) == 0:
        raise HTTPException(409, "At least one active administrator account is required")
    with db.begin_nested():
        db.execute(s.users.update().where(s.users.c.id == user_id).values(active=False))
        db.execute(s.sessions.delete().where(s.sessions.c.user_id == user_id))
        audit(db, user, "suspend", s.users, user_id)
    return {"id": user_id, "active": False, "status": "Suspended"}


@router.post("/users/{user_id}/activate")
def admin_activate_user(user_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    exists = db.scalar(select(s.users.c.id).where(s.users.c.id == user_id))
    if exists is None:
        raise HTTPException(404, "User not found")
    with db.begin_nested():
        db.execute(s.users.update().where(s.users.c.id == user_id).values(active=True))
        audit(db, user, "activate", s.users, user_id)
    return {"id": user_id, "active": True, "status": "Active"}


@router.delete("/users/{user_id}", status_code=204)
def admin_delete_user(user_id: int, db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    if user_id == user["id"]:
        raise HTTPException(409, "You cannot delete your own administrator account")
    target = db.execute(
        select(s.users.c.id, s.users.c.active, s.roles.c.name.label("role"))
        .select_from(s.users.join(s.roles, s.users.c.role_id == s.roles.c.id))
        .where(s.users.c.id == user_id)
    ).mappings().first()
    if target is None:
        raise HTTPException(404, "User not found")
    if target["role"] == "administrator" and target["active"] and _active_admin_count(db, user_id) == 0:
        raise HTTPException(409, "At least one active administrator account is required")

    has_history = (
        db.scalar(select(func.count()).select_from(s.audit_logs).where(s.audit_logs.c.user_id == user_id))
        or db.scalar(select(func.count()).select_from(s.jobs).where(s.jobs.c.requested_by == user_id))
        or db.scalar(
            select(func.count()).select_from(s.farm_import_runs).where(s.farm_import_runs.c.user_id == user_id)
        )
    )
    if has_history:
        raise HTTPException(
            409,
            "User has historical audit, job, or import activity; suspend the account instead to preserve traceability.",
        )

    with db.begin_nested():
        db.execute(s.sessions.delete().where(s.sessions.c.user_id == user_id))
        db.execute(s.farm_access.delete().where(s.farm_access.c.user_id == user_id))
        db.execute(
            s.farms.update()
            .where(s.farms.c.manager_user_id == user_id)
            .values(manager_user_id=None)
        )
        db.execute(s.users.delete().where(s.users.c.id == user_id))
        audit(db, user, "delete", s.users, user_id)


# ---------------------------------------------------------------------------
# 3. Role & Permission Matrix
# ---------------------------------------------------------------------------

class RoleMatrixUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    permissions: list[str]


@router.get("/role-matrix")
def admin_role_matrix(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    roles = _sort_names(
        [dict(r) for r in db.execute(select(s.roles.c.id, s.roles.c.name)).mappings()],
        ROLE_ORDER,
    )
    permissions = _sort_names(
        [dict(p) for p in db.execute(select(s.permissions.c.id, s.permissions.c.name)).mappings()],
        PERMISSION_ORDER,
    )
    perm_name_by_id = {p["id"]: p["name"] for p in permissions}
    grants_by_role: dict[int, list[str]] = {r["id"]: [] for r in roles}
    for rp in db.execute(select(s.role_permissions.c.role_id, s.role_permissions.c.permission_id)).mappings():
        name = perm_name_by_id.get(rp["permission_id"])
        if name and rp["role_id"] in grants_by_role:
            grants_by_role[rp["role_id"]].append(name)

    return {
        "roles": [
            {
                "id": r["id"],
                "name": r["name"],
                "permissions": sorted(set(grants_by_role.get(r["id"], []))),
            }
            for r in roles
        ],
        "permissions": permissions,
    }


@router.put("/role-matrix/{role_id}")
def admin_update_role_matrix(
    role_id: int,
    body: RoleMatrixUpdate,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    role_name = db.scalar(select(s.roles.c.name).where(s.roles.c.id == role_id))
    if not role_name:
        raise HTTPException(404, "Role not found")
    requested = set(body.permissions)
    if role_name == "administrator" and "admin" not in requested:
        raise HTTPException(409, "Administrator role must retain admin permission")
    perm_rows = db.execute(select(s.permissions.c.id, s.permissions.c.name)).mappings().all()
    perm_id_by_name = {p["name"]: p["id"] for p in perm_rows}
    unknown = requested - set(perm_id_by_name.keys())
    if unknown:
        raise HTTPException(422, f"Unknown permission(s): {', '.join(sorted(unknown))}")

    with db.begin_nested():
        db.execute(s.role_permissions.delete().where(s.role_permissions.c.role_id == role_id))
        for perm_name in sorted(requested):
            db.execute(
                s.role_permissions.insert().values(
                    role_id=role_id,
                    permission_id=perm_id_by_name[perm_name],
                )
            )
        audit(db, user, "update", s.role_permissions, role_id)

    return {"id": role_id, "name": role_name, "permissions": sorted(requested)}


# ---------------------------------------------------------------------------
# 4. Data Validation Control Center
# ---------------------------------------------------------------------------

class ValidationIssueCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: str = Field(min_length=1, max_length=160)
    rule: str = Field(min_length=1, max_length=500)
    severity: str = Field(pattern="^(Critical|Warning|Info)$")
    owner: str = Field(default="Administrator", min_length=1, max_length=120)


class ValidationIssuePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str = Field(pattern="^(Open|Review|Resolved|Dismissed)$")


@router.get("/validation-issues")
def admin_get_validation_issues(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    return _list_validation_issues(db)


@router.post("/validation-issues", status_code=201)
def admin_create_validation_issue(
    body: ValidationIssueCreate,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    existing: list[dict[str, Any]] = _get_setting(db, SETTING_VALIDATION_ISSUES, [])
    issue_id = f"val-{int(time.time() * 1000)}"
    record = {
        "id": issue_id,
        "source": body.source.strip(),
        "rule": body.rule.strip(),
        "severity": body.severity,
        "owner": body.owner.strip(),
        "status": "Open",
        "detected_at": now().isoformat(),
        "origin": "manual",
    }
    existing.insert(0, record)
    with db.begin_nested():
        _put_setting(db, user, SETTING_VALIDATION_ISSUES, existing)
    return record


@router.patch("/validation-issues/{issue_id}")
def admin_update_validation_issue(
    issue_id: str,
    body: ValidationIssuePatch,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    all_issues = _list_validation_issues(db)
    target = next((item for item in all_issues if item["id"] == issue_id), None)
    if target is None:
        raise HTTPException(404, "Validation issue not found")
    overrides: dict[str, str] = _get_setting(db, SETTING_VALIDATION_STATUS, {})
    overrides[issue_id] = body.status
    with db.begin_nested():
        _put_setting(db, user, SETTING_VALIDATION_STATUS, overrides)
    return {**target, "status": body.status}


# ---------------------------------------------------------------------------
# 5. QA/QC Configuration
# ---------------------------------------------------------------------------

class QaqcPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(max_length=300)
    enabled: bool


class QaqcGuideline(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stage: str = Field(min_length=1, max_length=120)
    parameter: str = Field(min_length=1, max_length=160)
    green: str = Field(max_length=240)
    yellow: str = Field(max_length=240)
    red: str = Field(max_length=240)


class QaqcConfigPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    policies: list[QaqcPolicy]
    sample_pct: float = Field(ge=0, le=100)
    rejection_threshold_pct: float = Field(ge=0, le=100)
    rejection_reasons: list[str]
    stage_guidelines: list[QaqcGuideline] = Field(default_factory=list)


@router.get("/qaqc-config")
def admin_get_qaqc_config(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    return _get_setting(db, SETTING_QAQC, DEFAULT_QAQC_CONFIG)


@router.put("/qaqc-config")
def admin_save_qaqc_config(
    body: QaqcConfigPayload,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    cleaned = body.model_dump()
    cleaned["rejection_reasons"] = [r.strip() for r in cleaned["rejection_reasons"] if r.strip()]
    with db.begin_nested():
        _put_setting(db, user, SETTING_QAQC, cleaned)
    return cleaned


# ---------------------------------------------------------------------------
# 6. Audit Logs & Export
# ---------------------------------------------------------------------------

def _query_audit_logs(db, q: str, action: str, entity: str, limit: int, offset: int) -> list[dict[str, Any]]:
    query = (
        select(
            s.audit_logs.c.id,
            s.audit_logs.c.action,
            s.audit_logs.c.entity,
            s.audit_logs.c.record_id,
            s.audit_logs.c.farm_id,
            s.audit_logs.c.created_at,
            s.users.c.name.label("actor_name"),
            s.users.c.email.label("actor_email"),
            s.roles.c.name.label("actor_role"),
            s.farms.c.name.label("farm_name"),
        )
        .select_from(
            s.audit_logs
            .join(s.users, s.audit_logs.c.user_id == s.users.c.id)
            .join(s.roles, s.users.c.role_id == s.roles.c.id)
            .outerjoin(s.farms, s.audit_logs.c.farm_id == s.farms.c.id)
        )
        .order_by(s.audit_logs.c.id.desc())
    )
    if action:
        query = query.where(s.audit_logs.c.action == action)
    if entity:
        query = query.where(s.audit_logs.c.entity == entity)
    rows = [dict(r) for r in db.execute(query.offset(offset).limit(limit)).mappings()]
    if q.strip():
        needle = q.strip().lower()
        rows = [
            r for r in rows
            if needle in f"{r['actor_name']} {r['actor_email']} {r['action']} {r['entity']} {r['farm_name'] or ''}".lower()
        ]
    return [
        {
            "id": r["id"],
            "action": r["action"],
            "entity": r["entity"],
            "record_id": r["record_id"],
            "farm_id": r["farm_id"],
            "farm_name": r["farm_name"],
            "actor_name": r["actor_name"],
            "actor_email": r["actor_email"],
            "actor_role": r["actor_role"],
            "created_at": _iso(r["created_at"]),
        }
        for r in rows
    ]


@router.get("/audit-logs")
def admin_audit_logs(
    q: str = "",
    action: str = "",
    entity: str = "",
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    return _query_audit_logs(db, q, action, entity, limit, offset)


@router.get("/audit-logs/export")
def admin_export_audit_logs(
    format: str = Query("csv", pattern="^(csv|json)$"),
    q: str = "",
    action: str = "",
    entity: str = "",
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    rows = _query_audit_logs(db, q, action, entity, 2000, 0)
    if format == "json":
        payload = json.dumps(rows, indent=2, default=str).encode("utf-8")
        return Response(
            content=payload,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="yieldlab-audit-logs.json"'},
        )
    buf = io.StringIO()
    cols = ["id", "created_at", "actor_name", "actor_email", "actor_role", "action", "entity", "record_id", "farm_name"]
    writer = csv.DictWriter(buf, fieldnames=cols)
    writer.writeheader()
    for row in rows:
        writer.writerow({k: row.get(k, "") for k in cols})
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="yieldlab-audit-logs.csv"'},
    )


# ---------------------------------------------------------------------------
# 7. Platform System Settings
# ---------------------------------------------------------------------------

class PlatformSettingsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    general: dict[str, Any]
    security: dict[str, Any]
    notifications: dict[str, Any]
    integrations: dict[str, Any]


@router.get("/settings")
def admin_get_settings(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    return _get_setting(db, SETTING_PLATFORM, DEFAULT_PLATFORM_SETTINGS)


@router.put("/settings")
def admin_save_settings(
    body: PlatformSettingsPayload,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    payload = body.model_dump()
    with db.begin_nested():
        _put_setting(db, user, SETTING_PLATFORM, payload)
    return payload


# ---------------------------------------------------------------------------
# 8. Backup & Recovery (verified logical snapshot — NO credentials exported)
# ---------------------------------------------------------------------------

def _build_snapshot(db) -> tuple[bytes, str, dict[str, int]]:
    tables_payload: dict[str, list[dict[str, Any]]] = {}
    row_counts: dict[str, int] = {}
    for name, tbl in EXPORTABLE_TABLES.items():
        cols = [c for c in tbl.c if c.name not in {"password_hash", "token_hash", "artifact"}]
        rows = [dict(r) for r in db.execute(select(*cols)).mappings()]
        tables_payload[name] = jsonable_encoder(rows)
        row_counts[name] = len(rows)

    snapshot = {
        "schema_version": "0003",
        "generated_at": now().isoformat() + "Z",
        "generator": "YieldLab Cambodia Administrator Snapshot",
        "excludes": ["users.password_hash", "sessions", "dataset/model binary artifacts"],
        "row_counts": row_counts,
        "data": tables_payload,
    }
    raw = json.dumps(snapshot, indent=2, sort_keys=True, default=str).encode("utf-8")
    digest = hashlib.sha256(raw).hexdigest()
    return raw, digest, row_counts


@router.get("/backups")
def admin_list_backups(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    return {
        "schedule": _get_setting(db, SETTING_BACKUP_SCHEDULE, DEFAULT_BACKUP_SCHEDULE),
        "history": _get_setting(db, SETTING_BACKUP_HISTORY, []),
    }


class BackupSchedulePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    daily_snapshot: bool
    weekly_archive: bool
    retention_days: int = Field(ge=7, le=3650)


@router.put("/backups/schedule")
def admin_save_backup_schedule(
    body: BackupSchedulePayload,
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    payload = body.model_dump()
    with db.begin_nested():
        _put_setting(db, user, SETTING_BACKUP_SCHEDULE, payload)
    return payload


@router.post("/backups/snapshot", status_code=201)
def admin_create_snapshot(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    raw, digest, row_counts = _build_snapshot(db)
    history: list[dict[str, Any]] = _get_setting(db, SETTING_BACKUP_HISTORY, [])
    entry = {
        "id": f"SNP-{now().strftime('%Y%m%d-%H%M%S')}",
        "type": "Logical JSON",
        "size_bytes": len(raw),
        "sha256": digest,
        "total_rows": sum(row_counts.values()),
        "row_counts": row_counts,
        "created_at": now().isoformat() + "Z",
        "created_by": user["name"],
        "status": "Completed",
    }
    history.insert(0, entry)
    with db.begin_nested():
        _put_setting(db, user, SETTING_BACKUP_HISTORY, history[:50])
    return entry


@router.get("/backups/export")
def admin_export_snapshot(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    raw, digest, _ = _build_snapshot(db)
    filename = f"yieldlab-snapshot-{now().strftime('%Y%m%d-%H%M%S')}.json"
    return Response(
        content=raw,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Snapshot-SHA256": digest,
        },
    )


# ---------------------------------------------------------------------------
# 9. Operational Data Export (CSV / JSON)
# ---------------------------------------------------------------------------

@router.get("/export/{entity}")
def admin_export_entity(
    entity: str,
    format: str = Query("csv", pattern="^(csv|json)$"),
    db=Depends(database),
    user=Depends(principal),
):
    require(user, "admin")
    table = EXPORTABLE_TABLES.get(entity)
    if table is None:
        raise HTTPException(404, "Unknown export entity")
    cols = [c for c in table.c if c.name not in {"password_hash", "token_hash", "artifact"}]
    rows = [dict(r) for r in db.execute(select(*cols).order_by(table.c.id.asc())).mappings()]
    if format == "json":
        payload = json.dumps(jsonable_encoder(rows), indent=2, default=str).encode("utf-8")
        return Response(
            content=payload,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="yieldlab-{entity}.json"'},
        )
    col_names = [c.name for c in cols]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=col_names)
    writer.writeheader()
    for row in rows:
        encoded = jsonable_encoder(row)
        writer.writerow({k: json.dumps(v) if isinstance(v, (dict, list)) else ("" if v is None else v) for k, v in encoded.items()})
    return Response(
        content=buf.getvalue().encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="yieldlab-{entity}.csv"'},
    )


# ---------------------------------------------------------------------------
# 10. SHA-256 Data Provenance Manifest
# ---------------------------------------------------------------------------

@router.get("/provenance")
def admin_get_provenance(db=Depends(database), user=Depends(principal)):
    require(user, "admin")
    return _get_setting(
        db,
        SETTING_PROVENANCE,
        {"algorithm": "SHA-256", "sources": [], "records": {}},
    )
