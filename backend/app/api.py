"""REST endpoints: accounts, friends, stats/history, leaderboard, Snakes & Ladders boards."""
from __future__ import annotations

import asyncio
import os
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from . import snakes
from .db import Database, DBError
from .game import GameError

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
    # Render sets RENDER_GIT_COMMIT, so a deploy can be checked from outside
    version = os.environ.get("RENDER_GIT_COMMIT", "")[:7] or "local"
    return {"ok": True, "rooms": len(request.app.state.manager.rooms), "version": version}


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


# ------------------------------------------------------- snakes & ladders boards
class BoardBody(BaseModel):
    name: str = Field(default="", max_length=200)
    visibility: Literal["private", "unlisted", "public"] = "private"
    data: dict


class Stars(BaseModel):
    stars: int = Field(ge=1, le=5)


class Favourite(BaseModel):
    on: bool = True


async def _work(fn, *args):
    """Board building takes a moment of CPU: keep it off the event loop that runs the live games."""
    try:
        return await asyncio.to_thread(fn, *args)
    except GameError as e:
        raise HTTPException(400, str(e)) from None


def _examine(data: dict) -> dict:
    board = snakes.check_board(data)
    return {"board": board, "id": snakes.board_id(board), "difficulty": snakes.difficulty(board)}


def _random(options: dict) -> dict:
    board = snakes.random_board(options)
    return {"board": board, "id": snakes.board_id(board), "difficulty": snakes.difficulty(board)}


async def _save_args(body: BoardBody) -> tuple:
    done = await _work(_examine, body.data)
    name = " ".join(body.name.split())[:40] or "My board"
    return name, body.visibility, done["board"], done["id"], done["difficulty"]


@router.get("/boards")
async def boards(scope: Literal["mine", "public", "favourites"] = "public", q: str = "", theme: str = "",
                 difficulty: str = "", user: dict = Depends(current_user), db: Database = Depends(get_db)) -> list:
    return await db.boards(user["id"], scope, q, theme, difficulty)


@router.post("/boards/random")
async def board_random(options: dict, user: dict = Depends(current_user)) -> dict:
    return await _work(_random, options)


@router.post("/boards/check")
async def board_check(data: dict, user: dict = Depends(current_user)) -> dict:
    return await _work(_examine, data)


@router.post("/boards")
async def board_create(body: BoardBody, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    args = await _save_args(body)
    try:
        return await db.board_create(user["id"], *args)
    except DBError as e:
        fail(e)


@router.get("/boards/{code}")
async def board_get(code: str, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    try:
        return await db.board(user["id"], code)
    except DBError as e:
        raise HTTPException(404, str(e)) from None


@router.put("/boards/{code}")
async def board_update(code: str, body: BoardBody, user: dict = Depends(current_user),
                       db: Database = Depends(get_db)) -> dict:
    args = await _save_args(body)
    try:
        return await db.board_update(user["id"], code, *args)
    except DBError as e:
        fail(e)


@router.delete("/boards/{code}")
async def board_delete(code: str, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    try:
        await db.board_delete(user["id"], code)
    except DBError as e:
        fail(e)
    return {"ok": True}


@router.post("/boards/{code}/rate")
async def board_rate(code: str, body: Stars, user: dict = Depends(current_user), db: Database = Depends(get_db)) -> dict:
    try:
        return await db.board_rate(user["id"], code, body.stars)
    except DBError as e:
        fail(e)


@router.post("/boards/{code}/favourite")
async def board_favourite(code: str, body: Favourite, user: dict = Depends(current_user),
                          db: Database = Depends(get_db)) -> dict:
    try:
        return await db.board_favourite(user["id"], code, body.on)
    except DBError as e:
        fail(e)
