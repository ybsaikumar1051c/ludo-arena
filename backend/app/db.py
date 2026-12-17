"""PostgreSQL storage: users, login tokens, friendships and finished-game results."""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
from datetime import datetime, timedelta, timezone

import asyncpg

from .config import db_settings
from .style import clean_prefs

TOKEN_DAYS = 30
MAX_BOARDS = 50                     # Snakes & Ladders boards one player can keep
BOARD_CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
BOARD_SELECT = """
    SELECT b.*, u.username AS owner,
           (SELECT round(avg(stars), 1)::float FROM board_ratings WHERE board_id = b.id) AS rating,
           (SELECT count(*) FROM board_ratings WHERE board_id = b.id) AS ratings,
           (SELECT stars FROM board_ratings WHERE board_id = b.id AND user_id = $1) AS my_stars,
           EXISTS (SELECT 1 FROM board_favourites WHERE board_id = b.id AND user_id = $1) AS favourite
    FROM custom_boards b JOIN users u ON u.id = b.owner_id"""
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,16}$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    username      TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen     TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username));

CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens (user_id);

CREATE TABLE IF NOT EXISTS friendships (
    requester_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    responded_at TIMESTAMPTZ,
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
);
CREATE INDEX IF NOT EXISTS friendships_addressee ON friendships (addressee_id);

CREATE TABLE IF NOT EXISTS games (
    id           SERIAL PRIMARY KEY,
    room_code    TEXT NOT NULL,
    mode         TEXT NOT NULL,
    teams        BOOLEAN NOT NULL DEFAULT FALSE,
    player_count INT NOT NULL,
    winner_team  INT,
    rules        JSONB,
    started_at   TIMESTAMPTZ NOT NULL,
    finished_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS game_players (
    game_id     INT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    color       TEXT NOT NULL,
    user_id     INT REFERENCES users(id) ON DELETE SET NULL,
    name        TEXT NOT NULL,
    is_bot      BOOLEAN NOT NULL,
    rank        INT,
    team        INT,
    won         BOOLEAN NOT NULL,
    tokens_home INT NOT NULL DEFAULT 0,
    captures    INT NOT NULL DEFAULT 0,
    PRIMARY KEY (game_id, color)
);
CREATE INDEX IF NOT EXISTS game_players_user ON game_players (user_id);
ALTER TABLE game_players ADD COLUMN IF NOT EXISTS left_game BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE games ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'ludo';
ALTER TABLE users ADD COLUMN IF NOT EXISTS prefs TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS custom_boards (
    id          SERIAL PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,
    owner_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    visibility  TEXT NOT NULL CHECK (visibility IN ('private', 'unlisted', 'public')),
    data        JSONB NOT NULL,
    fingerprint TEXT NOT NULL,
    difficulty  TEXT NOT NULL,
    rolls       INT NOT NULL,
    plays       INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS custom_boards_owner ON custom_boards (owner_id);

CREATE TABLE IF NOT EXISTS board_ratings (
    board_id INT NOT NULL REFERENCES custom_boards(id) ON DELETE CASCADE,
    user_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stars    INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
    PRIMARY KEY (board_id, user_id)
);

CREATE TABLE IF NOT EXISTS board_favourites (
    board_id INT NOT NULL REFERENCES custom_boards(id) ON DELETE CASCADE,
    user_id  INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
);
"""


class DBError(Exception):
    """A user-facing problem (bad username, wrong password, ...)."""


def _prefs(raw: str | None) -> dict:
    try:
        return clean_prefs(json.loads(raw or "{}"))
    except ValueError:
        return clean_prefs(None)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt_hex, digest_hex = stored.split("$")
    except ValueError:
        return False
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt_hex), n=2 ** 14, r=8, p=1, dklen=32)
    return hmac.compare_digest(digest.hex(), digest_hex)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Database:
    def __init__(self, settings: dict | None = None):
        self.settings = settings or db_settings()
        self.pool: asyncpg.Pool | None = None

    # ------------------------------------------------------------ lifecycle
    async def connect(self) -> None:
        if "dsn" not in self.settings:          # local Postgres: create the database if it's missing
            await self._ensure_database()
        # Close idle connections after a minute, so a hosted DB (Neon) can pause when nobody plays
        self.pool = await asyncpg.create_pool(**self.settings, min_size=1, max_size=10,
                                              max_inactive_connection_lifetime=60)
        async with self.pool.acquire() as con:
            await con.execute(SCHEMA)

    async def _ensure_database(self) -> None:
        name = self.settings["database"]
        admin = {**self.settings, "database": "postgres"}
        con = await asyncpg.connect(**admin)
        try:
            exists = await con.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", name)
            if not exists:
                if not re.fullmatch(r"[A-Za-z0-9_]+", name):
                    raise RuntimeError(f"Refusing to create database with odd name {name!r}")
                await con.execute(f'CREATE DATABASE "{name}"')
        finally:
            await con.close()

    async def close(self) -> None:
        if self.pool:
            await self.pool.close()

    # ---------------------------------------------------------------- users
    async def register(self, username: str, password: str) -> tuple[dict, str]:
        username = (username or "").strip()
        if not USERNAME_RE.fullmatch(username):
            raise DBError("Username must be 3-16 letters, numbers or _")
        if len(password or "") < 6:
            raise DBError("Password must be at least 6 characters")
        try:
            row = await self.pool.fetchrow(
                "INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username",
                username, hash_password(password))
        except asyncpg.UniqueViolationError:
            raise DBError("That username is taken")
        return {**dict(row), "prefs": clean_prefs(None)}, await self.new_token(row["id"])

    async def login(self, username: str, password: str) -> tuple[dict, str]:
        row = await self.pool.fetchrow(
            "SELECT id, username, password_hash, prefs FROM users WHERE lower(username) = lower($1)",
            (username or "").strip())
        if not row or not verify_password(password or "", row["password_hash"]):
            raise DBError("Wrong username or password")
        user = {"id": row["id"], "username": row["username"], "prefs": _prefs(row["prefs"])}
        return user, await self.new_token(row["id"])

    async def new_token(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(days=TOKEN_DAYS)
        await self.pool.execute(
            "INSERT INTO auth_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
            _token_hash(token), user_id, expires)
        return token

    async def user_for_token(self, token: str | None) -> dict | None:
        if not token:
            return None
        row = await self.pool.fetchrow(
            """SELECT u.id, u.username, u.prefs FROM auth_tokens t JOIN users u ON u.id = t.user_id
               WHERE t.token_hash = $1 AND t.expires_at > now()""", _token_hash(token))
        if not row:
            return None
        return {"id": row["id"], "username": row["username"], "prefs": _prefs(row["prefs"])}

    async def set_prefs(self, user_id: int, prefs: dict) -> None:
        await self.pool.execute("UPDATE users SET prefs = $2 WHERE id = $1", user_id, json.dumps(prefs))

    async def logout(self, token: str) -> None:
        await self.pool.execute("DELETE FROM auth_tokens WHERE token_hash = $1", _token_hash(token))

    async def touch(self, user_id: int) -> None:
        await self.pool.execute("UPDATE users SET last_seen = now() WHERE id = $1", user_id)

    async def user_by_name(self, username: str) -> dict | None:
        row = await self.pool.fetchrow(
            "SELECT id, username FROM users WHERE lower(username) = lower($1)", (username or "").strip())
        return dict(row) if row else None

    async def search_users(self, me: int, query: str, limit: int = 10) -> list[dict]:
        q = (query or "").strip()
        if not q:
            return []
        rows = await self.pool.fetch(
            """SELECT id, username FROM users WHERE id <> $1 AND lower(username) LIKE lower($2) || '%'
               ORDER BY username LIMIT $3""", me, q.replace("%", "").replace("_", r"\_"), limit)
        return [dict(r) for r in rows]

    # -------------------------------------------------------------- friends
    async def friend_request(self, me: int, username: str) -> tuple[str, dict]:
        """Returns (outcome, other_user). A request to someone who already asked you accepts it."""
        other = await self.user_by_name(username)
        if not other:
            raise DBError("No player with that username")
        if other["id"] == me:
            raise DBError("You can't add yourself")
        async with self.pool.acquire() as con, con.transaction():
            rows = await con.fetch(
                """SELECT requester_id, status FROM friendships
                   WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)
                   FOR UPDATE""", me, other["id"])
            if rows:
                r = rows[0]
                if r["status"] == "accepted":
                    raise DBError(f"You and {other['username']} are already friends")
                if r["requester_id"] == me:
                    raise DBError("Request already sent")
                await con.execute(
                    """UPDATE friendships SET status = 'accepted', responded_at = now()
                       WHERE requester_id = $1 AND addressee_id = $2""", other["id"], me)
                return "accepted", other
            await con.execute(
                "INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'pending')",
                me, other["id"])
        return "sent", other

    async def friend_respond(self, me: int, username: str, accept: bool) -> dict:
        other = await self.user_by_name(username)
        if not other:
            raise DBError("No player with that username")
        if accept:
            done = await self.pool.execute(
                """UPDATE friendships SET status = 'accepted', responded_at = now()
                   WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending'""", other["id"], me)
        else:
            done = await self.pool.execute(
                """DELETE FROM friendships
                   WHERE requester_id = $1 AND addressee_id = $2 AND status = 'pending'""", other["id"], me)
        if done.endswith(" 0"):
            raise DBError("No pending request from that player")
        return other

    async def friend_remove(self, me: int, username: str) -> dict:
        other = await self.user_by_name(username)
        if not other:
            raise DBError("No player with that username")
        await self.pool.execute(
            """DELETE FROM friendships
               WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)""",
            me, other["id"])
        return other

    async def friend_ids(self, me: int) -> list[int]:
        rows = await self.pool.fetch(
            """SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS id
               FROM friendships WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)""", me)
        return [r["id"] for r in rows]

    async def friends_overview(self, me: int) -> dict:
        rows = await self.pool.fetch(
            """SELECT f.requester_id, f.addressee_id, f.status, u.id, u.username, u.last_seen
               FROM friendships f
               JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
               WHERE f.requester_id = $1 OR f.addressee_id = $1
               ORDER BY lower(u.username)""", me)
        out = {"friends": [], "incoming": [], "outgoing": []}
        for r in rows:
            entry = {"id": r["id"], "username": r["username"],
                     "last_seen": r["last_seen"].isoformat() if r["last_seen"] else None}
            if r["status"] == "accepted":
                out["friends"].append(entry)
            elif r["addressee_id"] == me:
                out["incoming"].append(entry)
            else:
                out["outgoing"].append(entry)
        return out

    async def are_friends(self, a: int, b: int) -> bool:
        return bool(await self.pool.fetchval(
            """SELECT 1 FROM friendships WHERE status = 'accepted' AND
               ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))""", a, b))

    # -------------------------------------------------------------- results
    async def save_game(self, room_code: str, mode: str, teams: bool, winner_team: int | None,
                        rules: dict, started_at: datetime, players: list[dict], kind: str = "ludo") -> int:
        async with self.pool.acquire() as con, con.transaction():
            game_id = await con.fetchval(
                """INSERT INTO games (room_code, mode, teams, player_count, winner_team, rules, started_at, kind)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id""",
                room_code, mode, teams, len(players), winner_team, json.dumps(rules), started_at, kind)
            await con.executemany(
                """INSERT INTO game_players (game_id, color, user_id, name, is_bot, rank, team, won,
                                             tokens_home, captures, left_game)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)""",
                [(game_id, p["color"], p["user_id"], p["name"], p["is_bot"], p["rank"], p["team"],
                  p["won"], p["tokens_home"], p["captures"], p.get("left", False)) for p in players])
        return game_id

    async def stats(self, user_id: int, kind: str | None = None) -> dict:
        row = await self.pool.fetchrow(
            """SELECT count(*) AS played, count(*) FILTER (WHERE won) AS wins,
                      coalesce(sum(captures), 0) AS captures,
                      count(*) FILTER (WHERE g.mode IN ('online', 'quick')) AS online_played,
                      count(*) FILTER (WHERE won AND g.mode IN ('online', 'quick')) AS online_wins
               FROM game_players gp JOIN games g ON g.id = gp.game_id WHERE gp.user_id = $1 AND ($2::text IS NULL OR g.kind = $2)""", user_id, kind)
        return {k: int(v) for k, v in dict(row).items()}

    async def history(self, user_id: int, limit: int = 20, kind: str | None = None) -> list[dict]:
        games = await self.pool.fetch(
            """SELECT g.id, g.kind, g.mode, g.teams, g.winner_team, g.finished_at, gp.won, gp.rank, gp.color, gp.left_game
               FROM game_players gp JOIN games g ON g.id = gp.game_id
               WHERE gp.user_id = $1 AND ($3::text IS NULL OR g.kind = $3)
               ORDER BY g.finished_at DESC LIMIT $2""", user_id, limit, kind)
        if not games:
            return []
        players = await self.pool.fetch(
            """SELECT game_id, color, name, is_bot, rank, team, won, captures, left_game FROM game_players
               WHERE game_id = ANY($1::int[]) ORDER BY game_id, coalesce(rank, 9)""", [g["id"] for g in games])
        by_game: dict[int, list] = {}
        for p in players:
            by_game.setdefault(p["game_id"], []).append({k: p[k] for k in p.keys() if k != "game_id"})
        return [{"id": g["id"], "kind": g["kind"], "mode": g["mode"], "teams": g["teams"], "winner_team": g["winner_team"],
                 "finished_at": g["finished_at"].isoformat(), "won": g["won"], "rank": g["rank"],
                 "color": g["color"], "left": g["left_game"], "players": by_game.get(g["id"], [])} for g in games]

    async def leaderboard(self, limit: int = 10, kind: str | None = None) -> list[dict]:
        rows = await self.pool.fetch(
            """SELECT u.username, count(*) FILTER (WHERE gp.won) AS wins, count(*) AS played
               FROM game_players gp JOIN users u ON u.id = gp.user_id JOIN games g ON g.id = gp.game_id
               WHERE $2::text IS NULL OR g.kind = $2
               GROUP BY u.username HAVING count(*) > 0
               ORDER BY wins DESC, played ASC LIMIT $1""", limit, kind)
        return [{"username": r["username"], "wins": r["wins"], "played": r["played"]} for r in rows]

    # --------------------------------------------------- snakes & ladders boards
    @staticmethod
    def _board(row, me: int) -> dict:
        data = json.loads(row["data"])
        return {"code": row["code"], "name": row["name"], "visibility": row["visibility"], "data": data,
                "id": row["fingerprint"], "difficulty": {"label": row["difficulty"], "rolls": row["rolls"]},
                "plays": row["plays"], "owner": row["owner"], "mine": row["owner_id"] == me,
                "rating": row["rating"], "ratings": row["ratings"], "my_stars": row["my_stars"],
                "favourite": row["favourite"], "created_at": row["created_at"].isoformat(),
                "updated_at": row["updated_at"].isoformat()}

    async def boards(self, me: int, scope: str = "public", q: str = "", theme: str = "",
                     difficulty: str = "", limit: int = 60) -> list[dict]:
        where = {"mine": "b.owner_id = $1",
                 "favourites": "EXISTS (SELECT 1 FROM board_favourites f WHERE f.board_id = b.id AND f.user_id = $1)"
                               " AND (b.owner_id = $1 OR b.visibility <> 'private')"}.get(scope, "b.visibility = 'public'")
        order = "b.updated_at DESC" if scope == "mine" else "rating DESC NULLS LAST, b.plays DESC, b.updated_at DESC"
        rows = await self.pool.fetch(
            f"""{BOARD_SELECT}
                WHERE {where}
                  AND ($2 = '' OR strpos(lower(b.name), lower($2)) > 0 OR strpos(lower(u.username), lower($2)) > 0)
                  AND ($3 = '' OR b.data->>'theme' = $3) AND ($4 = '' OR b.difficulty = $4)
                ORDER BY {order} LIMIT $5""", me, q.strip()[:40], theme, difficulty, limit)
        return [self._board(r, me) for r in rows]

    async def board(self, me: int, code: str) -> dict:
        row = await self._board_row(me, code)
        return self._board(row, me)

    async def _board_row(self, me: int, code: str):
        row = await self.pool.fetchrow(
            f"{BOARD_SELECT} WHERE b.code = $2 AND (b.owner_id = $1 OR b.visibility <> 'private')", me, code.upper())
        if not row:
            raise DBError("Board not found")
        return row

    async def board_create(self, me: int, name: str, visibility: str, data: dict, fingerprint: str, hard: dict) -> dict:
        code = "".join(secrets.choice(BOARD_CODE) for _ in range(8))       # 32^8: a clash is not a practical worry
        async with self.pool.acquire() as con, con.transaction():
            await con.execute("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", me)     # two saves at once can't pass the limit
            if await con.fetchval("SELECT count(*) FROM custom_boards WHERE owner_id = $1", me) >= MAX_BOARDS:
                raise DBError(f"You can keep {MAX_BOARDS} boards. Delete one first.")
            await con.execute(
                """INSERT INTO custom_boards (code, owner_id, name, visibility, data, fingerprint, difficulty, rolls)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8)""",
                code, me, name, visibility, json.dumps(data), fingerprint, hard["label"], hard["rolls"])
        return await self.board(me, code)

    async def board_update(self, me: int, code: str, name: str, visibility: str, data: dict,
                           fingerprint: str, hard: dict) -> dict:
        done = await self.pool.fetchval(
            """UPDATE custom_boards SET name = $3, visibility = $4, data = $5, fingerprint = $6, difficulty = $7,
                      rolls = $8, updated_at = now() WHERE code = $2 AND owner_id = $1 RETURNING id""",
            me, code.upper(), name, visibility, json.dumps(data), fingerprint, hard["label"], hard["rolls"])
        if not done:
            raise DBError("Board not found")
        return await self.board(me, code)

    async def board_delete(self, me: int, code: str) -> None:
        if not await self.pool.fetchval(
                "DELETE FROM custom_boards WHERE code = $2 AND owner_id = $1 RETURNING id", me, code.upper()):
            raise DBError("Board not found")

    async def board_rate(self, me: int, code: str, stars: int) -> dict:
        row = await self._board_row(me, code)
        if row["owner_id"] == me:
            raise DBError("You can't rate your own board")
        await self.pool.execute(
            """INSERT INTO board_ratings (board_id, user_id, stars) VALUES ($1, $2, $3)
               ON CONFLICT (board_id, user_id) DO UPDATE SET stars = excluded.stars""", row["id"], me, stars)
        return await self.board(me, code)

    async def board_favourite(self, me: int, code: str, on: bool) -> dict:
        row = await self._board_row(me, code)
        await self.pool.execute(
            "INSERT INTO board_favourites (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING" if on
            else "DELETE FROM board_favourites WHERE board_id = $1 AND user_id = $2", row["id"], me)
        return await self.board(me, code)

    async def board_played(self, code: str) -> None:
        await self.pool.execute("UPDATE custom_boards SET plays = plays + 1 WHERE code = $1", code.upper())
