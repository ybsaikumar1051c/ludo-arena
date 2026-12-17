"""REST endpoints: accounts, friends, stats/history, leaderboard."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from .db import Database, DBError

router = APIRouter(prefix="/api")


class Credentials(BaseModel):
    username: str
    password: str


class FriendName(BaseModel):
    username: str


class FriendAnswer(BaseModel):
    username: str
    accept: bool


def get_db(request: Request) -> Database:
    return request.app.state.db


def get_manager(request: Request):
    return request.app.state.manager


def bearer(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Not logged in")
    return authorization[7:].strip()


async def current_user(token: str = Depends(bearer), db: Database = Depends(get_db)) -> dict:
    user = await db.user_for_token(token)
    if not user:
        raise HTTPException(401, "Session expired, please log in again")
    return user


def fail(exc: DBError):
    raise HTTPException(400, str(exc))


@router.get("/health")
async def health(request: Request) -> dict:
    return {"ok": True, "rooms": len(request.app.state.manager.rooms)}


@router.post("/register")
async def register(body: Credentials, db: Database = Depends(get_db)) -> dict:
    try:
        user, token = await db.register(body.username, body.password)
    except DBError as e:
        fail(e)
    return {"user": user, "token": token}


@router.post("/login")
async def login(body: Credentials, db: Database = Depends(get_db)) -> dict:
    try:
        user, token = await db.login(body.username, body.password)
    except DBError as e:
        fail(e)
    return {"user": user, "token": token}


@router.post("/logout")
async def logout(token: str = Depends(bearer), db: Database = Depends(get_db)) -> dict:
    await db.logout(token)
    return {"ok": True}


@router.get("/me")
async def me(user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    return {"user": user, "stats": await db.stats(user["id"])}


@router.get("/friends")
async def friends(user: dict = Depends(current_user), db: Database = Depends(get_db),
                  manager=Depends(get_manager)) -> dict:
    data = await db.friends_overview(user["id"])
    for f in data["friends"]:
        f.update(manager.user_status(f["id"]))
    order = {"lobby": 0, "online": 1, "playing": 2, "offline": 3}
    data["friends"].sort(key=lambda f: (order[f["status"]], f["username"].lower()))
    for group in data.values():
        for f in group:
            f.pop("id", None)
    return data


@router.get("/users/search")
async def search(q: str = "", user: dict = Depends(current_user), db: Database = Depends(get_db)) -> list:
    return [{"username": u["username"]} for u in await db.search_users(user["id"], q)]


@router.post("/friends/request")
async def friend_request(body: FriendName, user: dict = Depends(current_user),
                         db: Database = Depends(get_db), manager=Depends(get_manager)) -> dict:
    try:
        outcome, other = await db.friend_request(user["id"], body.username)
    except DBError as e:
        fail(e)
    note = (f"{user['username']} accepted your friend request" if outcome == "accepted"
            else f"{user['username']} sent you a friend request")
    await manager.notify_user(other["id"], {"type": "friends_changed", "message": note})
    return {"outcome": outcome, "username": other["username"]}


@router.post("/friends/respond")
async def friend_respond(body: FriendAnswer, user: dict = Depends(current_user),
                         db: Database = Depends(get_db), manager=Depends(get_manager)) -> dict:
    try:
        other = await db.friend_respond(user["id"], body.username, body.accept)
    except DBError as e:
        fail(e)
    note = f"{user['username']} accepted your friend request" if body.accept else None
    await manager.notify_user(other["id"], {"type": "friends_changed", "message": note})
    return {"ok": True}


@router.post("/friends/remove")
async def friend_remove(body: FriendName, user: dict = Depends(current_user),
                        db: Database = Depends(get_db), manager=Depends(get_manager)) -> dict:
    try:
        other = await db.friend_remove(user["id"], body.username)
    except DBError as e:
        fail(e)
    await manager.notify_user(other["id"], {"type": "friends_changed"})
    return {"ok": True}


@router.get("/ice")
async def ice(user: dict = Depends(current_user), manager=Depends(get_manager)) -> dict:
    """Fresh STUN/TURN servers for live voice (short-lived TURN credentials)."""
    return {"ice_servers": await manager.ice.servers(user["id"])}


@router.get("/history")
async def history(kind: str | None = None, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    return {"stats": await db.stats(user["id"], kind), "games": await db.history(user["id"], kind=kind)}


@router.get("/leaderboard")
async def leaderboard(kind: str | None = None, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> list:
    return await db.leaderboard(kind=kind)
