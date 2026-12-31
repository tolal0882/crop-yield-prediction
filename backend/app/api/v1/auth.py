import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.config import settings
from app.core.db import database
from app.models import schema as s
from app.security.access import demo_workspace, digest, now, principal

router = APIRouter(prefix="/auth", tags=["authentication"])
hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_urlsafe(32))
DEMO_EMAIL = "demo@yieldlab.invalid"
DEMO_SESSION_HOURS = 1


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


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
    if not user or not user["active"]:
        raise HTTPException(401, "Invalid credentials")
    workspace = demo_workspace(db)
    if workspace is not None and user["id"] == workspace["user_id"]:
        raise HTTPException(401, "Invalid credentials")
    start_session(db, response, user["id"], settings.session_hours)
    return {"name": user["name"]}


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
