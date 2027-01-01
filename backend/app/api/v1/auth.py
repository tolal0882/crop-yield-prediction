import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.db import database
from app.models import schema as s
from app.security.access import demo_workspace, digest, now, principal

router = APIRouter(prefix="/auth", tags=["authentication"])
hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_urlsafe(32))
DEMO_EMAIL = "demo@yieldlab.invalid"
DEMO_SESSION_HOURS = 1
SETTING_PENDING_REGISTRATIONS = "admin:pending_registrations"
SELF_REGISTER_ROLES = {
    "farm_manager",
    "agronomist",
    "field_worker",
    "harvest_team",
    "data_analyst",
    "viewer",
}


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=256)
    requested_role: str = Field(default="field_worker", min_length=2, max_length=40)
    note: str | None = Field(default=None, max_length=500)


def _get_pending_map(db) -> dict:
    value = db.scalar(
        select(s.system_settings.c.value).where(
            s.system_settings.c.name == SETTING_PENDING_REGISTRATIONS
        )
    )
    return dict(value) if isinstance(value, dict) else {}


def _save_pending_map(db, pending: dict) -> None:
    existing_id = db.scalar(
        select(s.system_settings.c.id).where(
            s.system_settings.c.name == SETTING_PENDING_REGISTRATIONS
        )
    )
    if existing_id is None:
        db.execute(
            s.system_settings.insert().values(
                name=SETTING_PENDING_REGISTRATIONS, value=pending
            )
        )
    else:
        db.execute(
            s.system_settings.update()
            .where(s.system_settings.c.id == existing_id)
            .values(value=pending)
        )


def start_session(db, response, user_id, hours):
    token = secrets.token_urlsafe(32)
    expires = now() + timedelta(hours=hours)
    db.execute(s.sessions.insert().values(user_id=user_id, token_hash=digest(token), expires_at=expires))
    response.set_cookie("yieldlab_session", token, httponly=True, secure=settings.session_secure,
                        samesite="strict", max_age=hours * 3600)


@router.post("/login")
def login(body: Credentials, response: Response, db=Depends(database)):
    user = db.execute(select(s.users).where(s.users.c.email == body.email.strip().lower())).mappings().first()
    try:
        hasher.verify(user["password_hash"] if user else dummy, body.password)
    except VerificationError:
        raise HTTPException(401, "Invalid credentials") from None
    if not user:
        raise HTTPException(401, "Invalid credentials")
    if not user["active"]:
        pending = _get_pending_map(db)
        if str(user["id"]) in pending:
            raise HTTPException(403, "Your account is pending administrator approval.")
        raise HTTPException(401, "Invalid credentials")
    workspace = demo_workspace(db)
    if workspace is not None and user["id"] == workspace["user_id"]:
        raise HTTPException(401, "Invalid credentials")
    start_session(db, response, user["id"], settings.session_hours)
    return {"name": user["name"]}


@router.post("/register", status_code=201)
def register(body: RegisterRequest, db=Depends(database)):
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(422, "Enter a valid email address.")
    role_name = body.requested_role.strip().lower()
    if role_name == "administrator":
        raise HTTPException(403, "Administrator accounts cannot be self-registered.")
    if role_name not in SELF_REGISTER_ROLES:
        raise HTTPException(422, "Select a valid operational position.")
    role_id = db.scalar(select(s.roles.c.id).where(s.roles.c.name == role_name))
    if role_id is None:
        raise HTTPException(422, "Requested position is not configured.")
    existing = db.scalar(select(s.users.c.id).where(s.users.c.email == email))
    if existing is not None:
        raise HTTPException(409, "An account with this email already exists.")
    try:
        with db.begin_nested():
            user_id = db.execute(
                s.users.insert().values(
                    email=email,
                    name=body.name.strip(),
                    password_hash=hasher.hash(body.password),
                    role_id=role_id,
                    active=False,
                )
            ).inserted_primary_key[0]
            pending = _get_pending_map(db)
            pending[str(user_id)] = {
                "requested_role": role_name,
                "note": (body.note or "").strip() or None,
                "requested_at": now().isoformat(),
            }
            _save_pending_map(db, pending)
    except IntegrityError:
        raise HTTPException(409, "An account with this email already exists.") from None
    return {
        "id": user_id,
        "status": "pending_approval",
        "message": "Account request submitted. An administrator must approve your account before you can sign in.",
    }


@router.get("/demo")
def demo_status() -> dict[str, bool]:
    return {"enabled": settings.demo_enabled}


@router.post("/demo", status_code=204)
def demo_login(response: Response, db=Depends(database)):
    if not settings.demo_enabled:
        raise HTTPException(404, "Demo access is disabled")
    workspace = demo_workspace(db)
    if workspace is None:
        raise HTTPException(503, "The demo workspace has not been set up yet")
    user_id = workspace["user_id"]
    if not db.scalar(select(s.users.c.active).where(s.users.c.id == user_id)):
        raise HTTPException(503, "The demo account is unavailable")
    db.execute(s.sessions.delete().where(s.sessions.c.user_id == user_id, s.sessions.c.expires_at <= now()))
    start_session(db, response, user_id, DEMO_SESSION_HOURS)


@router.get("/me")
def me(user=Depends(principal)):
    return {key: value for key, value in user.items() if key != "workspace"}


@router.post("/logout", status_code=204)
def logout(response: Response, db=Depends(database), yieldlab_session: str | None = Cookie(default=None)):
    if yieldlab_session:
        db.execute(s.sessions.delete().where(s.sessions.c.token_hash == digest(yieldlab_session)))
    response.delete_cookie("yieldlab_session", secure=settings.session_secure, httponly=True, samesite="strict")
