"""Rooms, seats, sessions, presence, invites, voice signalling, turn timers and bots (in-memory)."""
from __future__ import annotations

import asyncio
import logging
import secrets
import string
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from . import bot
from . import battleship, carrom, chess, morris, pool, snakes
from .carrom import CarromGame, choose_shot
from .ice import IceService
from .style import REACT_COOLDOWN, REACTIONS, clean_prefs, visible_prefs
from .game import COLORS, HOME, SEATS_BY_COUNT, TEAM_OF, Game, GameError, Player, Rules
from .morris import MorrisGame
from .pool import PoolGame
from .battleship import BattleshipGame
from .chess import ChessGame
from .snakes import SnakesGame

log = logging.getLogger("ludo.rooms")

QUICK_FILL_SECONDS = 15          # quick match fills empty seats with bots after this
ROOM_IDLE_SECONDS = 600          # rooms with nobody connected are dropped after this
DISCONNECT_FORFEIT_SECONDS = 60  # a player gone this long during a game forfeits it
KINDS = {"ludo": Game, "carrom": CarromGame, "snakes": SnakesGame, "morris": MorrisGame, "pool": PoolGame,
         "battleship": BattleshipGame, "chess": ChessGame}
CONFIGS = {"morris": morris, "pool": pool, "battleship": battleship, "chess": chess}   # two-player games with their own rules
TWO_PLAYER_KINDS = ("morris", "pool", "battleship", "chess")
TEAM_KINDS = ("ludo", "carrom")
MODES = ("online", "quick", "bots", "local", "practice")
BOT_NAMES = ["Ava", "Kai", "Zoe", "Leo", "Mia", "Raj", "Ivy", "Max", "Noor", "Sam"]
PUBLIC_ACTIONS = {"ping", "auth"}
CHAT_MAX_LEN = 200           # characters per group-chat message
CHAT_HISTORY = 50            # messages a room remembers (shown again after a reload)
CHAT_BURST = 5               # at most this many messages...
CHAT_WINDOW = 10.0           # ...per this many seconds


class Connection:
    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.user: dict | None = None          # {"id", "username"} once authenticated
        self.session: str | None = None
        self.room: Room | None = None
        self.last_react = 0.0                  # anti-spam for reactions / quick chat
        self.msg_times: deque[float] = deque(maxlen=CHAT_BURST)   # recent typed chat messages
        self._lock = asyncio.Lock()

    async def send(self, data: dict) -> None:
        try:
            async with self._lock:
                await self.ws.send_json(data)
        except Exception:                      # socket already closed
            pass


def clean_name(name: Any, fallback: str = "Player") -> str:
    text = " ".join(str(name or "").split())[:16]
    return text or fallback


def _kind(msg: dict) -> str:
    """Which game; clients from before there was a choice mean Ludo."""
    return msg["kind"] if isinstance(msg.get("kind"), str) and msg["kind"] in KINDS else "ludo"


def chess_left(g) -> float | None:
    """Seconds the side to move has left on its chess clock, or None without clocks."""
    left = g.clock_deadline()
    return None if left is None else max(0.0, left)


def _board(data, config: dict) -> dict | None:
    """A custom Snakes & Ladders board sent with "create"; None is the classic board."""
    if not isinstance(data, dict):
        return None
    name = " ".join(str(data.get("name") or "").split())[:40] or "Custom board"
    code = data.get("code") if isinstance(data.get("code"), str) else None
    return {"name": name, "code": code, "data": snakes.check_board(data.get("data"), config)}


class Room:
    BOT_ROLL_DELAY = 0.7         # seconds a bot / auto-player waits before rolling
    BOT_MOVE_DELAY = 0.6         # ...and before moving
    BOT_AIM_DELAY = 1.1          # ...and before a carrom shot

    def __init__(self, manager: "Manager", code: str, mode: str, capacity: int,
                 teams: bool, rules: Rules, public: bool = False, kind: str = "ludo",
                 config: dict | None = None, board: dict | None = None, boards: list | None = None):
        self.kind = kind
        self.config = config                   # the game's own rules (carrom, snakes)
        self.board = board                     # {"name", "code", "data"} of a custom snakes board
        self.boards: list[dict] = boards or []  # more custom boards a "board" change goes round
        self.ready: set[str] = set()           # sessions that pressed "ready" in the lobby
        self.again: set[str] = set()           # sessions that asked for a rematch
        self.manager = manager
        self.code = code
        self.mode = mode
        self.public = public
        self.capacity = capacity
        self.teams = teams and capacity == 4 and kind in TEAM_KINDS
        self.rules = rules
        self.colors = list(SEATS_BY_COUNT[capacity])
        self.seats: dict[str, Player | None] = {c: None for c in self.colors}
        self.host: str | None = None
        self.conns: dict[str, Connection] = {}          # session -> live connection
        self.peers: dict[str, str] = {}                 # session -> public voice peer id
        self.voice: dict[str, dict] = {}                # session -> {"muted": bool}
        self.skins: dict[str, dict] = {}                # session -> {"dice", "striker"} the others see
        self.chat_log: deque[dict] = deque(maxlen=CHAT_HISTORY)   # group chat, newest last
        self.chat_seq = 0
        self.game: Game | None = None
        self.started_at: datetime | None = None
        self.saved = False
        self.task: asyncio.Task | None = None
        self.fill_task: asyncio.Task | None = None
        self.forfeit_tasks: dict[str, asyncio.Task] = {}   # session -> pending disconnect forfeit
        self.deadline: float | None = None
        self.autostart_at: float | None = None
        self.anim_delay = 0.0
        self.hold_until = 0.0                  # snakes: the board is moving, rolls wait
        self.last_active = time.time()

    # ------------------------------------------------------------------ seats
    @property
    def status(self) -> str:
        if not self.game:
            return "lobby"
        return "finished" if self.game.over else "playing"

    def sessions(self) -> set[str]:
        return {p.session for p in self.seats.values() if p and p.session}

    def controls(self, session: str | None) -> list[str]:
        return [c for c, p in self.seats.items()
                if p and not p.is_bot and session and p.session == session]

    def session_of_user(self, user_id: int) -> str | None:
        return next((p.session for p in self.seats.values()
                     if p and not p.is_bot and p.user_id == user_id and p.session), None)

    def free_seats(self) -> list[str]:
        return [c for c, p in self.seats.items() if p is None]

    def seat_human(self, session: str, user: dict, color: str | None = None) -> str:
        free = self.free_seats()
        if not free:
            raise GameError("Room is full")
        color = color if color in free else free[0]
        self.seats[color] = Player(color, user["username"], session=session, user_id=user["id"])
        return color

    def add_bot(self, color: str | None = None) -> str:
        free = self.free_seats()
        if not free:
            raise GameError("No empty seat")
        color = color if color in free else free[0]
        used = {p.name for p in self.seats.values() if p}
        name = next((n for n in BOT_NAMES if n not in used), "Bot")
        self.seats[color] = Player(color, name, is_bot=True)
        return color

    # ---------------------------------------------------------------- lifecycle
    def start(self) -> None:
        players = [p for p in self.seats.values() if p]
        if len(players) < 2 and self.mode != "practice":
            raise GameError("Need at least 2 players")
        if self.teams and len(players) != 4:
            raise GameError("Teams need all 4 seats filled (add bots)")
        if len(players) < self.capacity:
            # shrink to the filled seats so empty corners don't take turns
            self.colors = [c for c in self.colors if self.seats[c]]
            self.seats = {c: self.seats[c] for c in self.colors}
        for p in players:
            p.reset()
        seated = [self.seats[c] for c in self.colors]
        if self.kind == "carrom":
            self.game = CarromGame(seated, self.rules, self.teams, config=self.config)
        elif self.kind == "snakes":
            self.game = SnakesGame(seated, self.rules, config=self.config, board=self.board and self.board["data"],
                                   boards=[b["data"] for b in self.boards])
            if self.board and self.board.get("code") and self.manager.db:
                asyncio.create_task(self.manager.count_play(self.board["code"]))
        elif self.kind in CONFIGS:
            self.game = KINDS[self.kind](seated, self.rules, config=self.config)
        else:
            self.game = Game(seated, self.rules, self.teams)
        self.started_at = datetime.now(timezone.utc)
        self.saved = False
        self.again.clear()
        self.autostart_at = None
        if self.fill_task:
            self.fill_task.cancel()
            self.fill_task = None
        self.anim_delay = 0.5

    def cancel_tasks(self) -> None:
        for t in (self.task, self.fill_task, *self.forfeit_tasks.values()):
            if t:
                t.cancel()
        self.task = self.fill_task = None
        self.forfeit_tasks.clear()

    def has_humans(self) -> bool:
        """Anyone real still taking part (seated, not forfeited)?"""
        return any(p and not p.is_bot and not p.left and p.session for p in self.seats.values())

    def forfeit_session(self, session: str) -> list[str]:
        """Every seat this session controls quits the running game. Returns the colours."""
        colors = self.controls(session)
        g = self.game
        for c in colors:
            p = self.seats[c]
            p.session, p.connected = None, False
            if g and not g.over:
                g.forfeit(c)
        return colors

    def result_rows(self) -> list[dict]:
        g = self.game
        rows = []
        for c in self.colors:
            p = self.seats[c]
            won = (TEAM_OF[c] == g.winner_team) if self.teams else p.rank == 1 and not getattr(g, "draw", False)
            rows.append({
                "color": c, "user_id": None if self.mode == "local" else p.user_id,
                "name": p.name, "is_bot": p.is_bot, "rank": p.rank,
                "team": TEAM_OF[c] if self.teams else None, "won": bool(won),
                "tokens_home": sum(t == HOME for t in p.tokens), "captures": g.captures.get(c, 0) if self.kind == "ludo" else 0,
                "left": p.left,
            })
        return rows

    # ------------------------------------------------------------- game turns
    def apply_roll(self) -> None:
        if time.time() < self.hold_until:
            raise GameError("Wait, the board is changing")
        self.game.roll()
        self.anim_delay = 0.75 if self.kind == "ludo" else self.game.anim_seconds()

    def apply_shot(self, *shot) -> None:
        self.game.shoot(*shot)
        self.anim_delay = self.game.anim_seconds()

    def apply_morris(self, msg: dict | None = None, skill: str | None = None) -> None:
        g = self.game
        if msg is None:
            g.auto_move(skill)
        else:
            g.play(msg.get("to"), msg.get("from"))
        self.anim_delay = g.anim_seconds()

    def apply_move(self, idx: int | None) -> None:
        if self.kind == "snakes":                # pick which pawn takes the roll; None = the computer picks
            g = self.game
            g.auto_move() if idx is None else g.move(idx)
            self.anim_delay = g.anim_seconds()
            return
        last = self.game.move(idx)
        steps = 1 if last["from"] < 0 else last["to"] - last["from"]
        self.anim_delay = 0.25 + steps * 0.14 + 0.5 * len(last["captured"])

    def schedule(self) -> None:
        """(Re)arm the single pending automatic action for the current turn."""
        if self.task:
            self.task.cancel()
            self.task = None
        g = self.game
        self.deadline = None
        if not g or g.over or self.mode == "practice":
            return
        player = g.players[g.current]
        auto = player.is_bot or player.away or player.left
        if self.kind == "battleship" and g.phase == "place":     # the computer hides its fleet straight away
            for c in g.order:
                if self.seats[c].is_bot and not g.placed(c):
                    g.auto_place(c)
            player = g.players[g.current]
            auto = player.is_bot or player.away or player.left
        anim, self.anim_delay = self.anim_delay, 0.0
        timeout = False
        if g.phase == "roll":
            delay = anim + (self.BOT_ROLL_DELAY if auto else self.rules.turn_seconds)
            timeout = not auto
        elif g.phase == "aim":
            delay = anim + (self.BOT_AIM_DELAY if auto else self.rules.turn_seconds)
            timeout = not auto
        elif g.phase == "place":                 # battleship: everyone hides their fleet at once
            delay = anim + max(60, self.rules.turn_seconds * 3)
            timeout = True
        elif g.phase == "turn":                  # chess
            left = chess_left(g)
            if auto:
                delay, timeout = anim + 0.15, False
            elif left is not None:               # on the clock: the flag falls when it runs out
                delay, timeout = anim + left + 0.05, True
            else:
                delay, timeout = anim + self.rules.turn_seconds, True
        elif self.kind == "battleship":         # fire
            delay = anim + (self.BOT_MOVE_DELAY + 0.4 if auto else self.rules.turn_seconds)
            timeout = not auto
        elif g.phase == "play":                  # morris: place or move a piece
            delay = anim + (self.BOT_MOVE_DELAY + 0.3 if auto else self.rules.turn_seconds)
            timeout = not auto
        elif self.kind == "snakes":              # which pawn takes the roll
            delay = anim + (self.BOT_MOVE_DELAY if auto else self.rules.turn_seconds)
            timeout = not auto
        else:
            moves = g.legal_moves()
            mover = g.mover_color()
            distinct = {g.players[mover].tokens[i] for i in moves}
            if auto:
                delay = anim + self.BOT_MOVE_DELAY
            elif len(distinct) == 1:
                delay = anim + 0.35               # only one real choice: play it
            else:
                delay = anim + self.rules.turn_seconds
                timeout = True
        shuffle_at = getattr(g, "shuffle_at", None)
        if shuffle_at and g.phase == "roll" and time.time() + delay >= shuffle_at:
            # the snakes and ladders move before this turn would be played; the turn starts again after
            wait = max(anim, shuffle_at - time.time())
            self.task = asyncio.create_task(self._shuffle(wait, g.version))
            return
        if timeout:
            self.deadline = time.time() + delay
        self.task = asyncio.create_task(self._auto(delay, g.version, timeout))

    async def _shuffle(self, delay: float, version: int) -> None:
        try:
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return
        self.task = None
        g = self.game
        if not g or g.over or g.version != version:
            return
        try:
            if g.shuffle():
                self.anim_delay = g.anim_seconds()
                self.hold_until = time.time() + self.anim_delay
        except Exception:                        # never let a timer kill the room
            log.exception("shuffle failed in room %s", self.code)
        await self.update()

    async def _auto(self, delay: float, version: int, timeout: bool) -> None:
        try:
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return
        self.task = None
        g = self.game
        if not g or g.over or g.version != version:
            return
        player = g.players[g.current]
        if timeout and g.phase != "place":
            player.timeouts += 1
            if player.timeouts >= 3:
                player.away = True
        try:
            if g.phase == "place":               # out of time: the computer hides what is left
                for c in g.order:
                    if not g.placed(c):
                        g.place_random(c)
            elif self.kind == "chess":
                if player.is_bot:
                    await asyncio.to_thread(g.auto_move, self.config.get("bots", "medium"))
                    if self.game is not g:
                        return                   # the room moved on while the computer was thinking
                elif chess_left(g) is not None:
                    if not g.timeout_check():
                        return self.schedule()
                else:
                    g.timeout_move()
                self.anim_delay = g.anim_seconds()
            elif self.kind == "battleship":
                if timeout:
                    g.pass_turn()
                else:
                    g.auto_fire(self.config.get("bots") if player.is_bot else "medium")
                self.anim_delay = g.anim_seconds()
            elif self.kind == "pool":
                if timeout:
                    g.pass_turn()
                else:
                    g.auto_shot(self.config.get("bots", "medium"))
                self.anim_delay = g.anim_seconds()
            elif g.phase == "roll":
                self.apply_roll()
            elif g.phase == "play":
                # the computer plays at its level; a player who ran out of time gets a fair move
                self.apply_morris(skill=None if player.is_bot else "medium")
            elif g.phase == "aim" and timeout:
                g.pass_turn()                    # too slow: the turn is lost
                self.anim_delay = g.anim_seconds()
            elif g.phase == "aim":
                shot = await asyncio.to_thread(choose_shot, g)
                if self.game is not g or g.over or g.version != version:
                    return                       # someone left while the computer was thinking
                self.apply_shot(*shot)
            elif self.kind == "snakes":
                self.apply_move(None)
            else:
                self.apply_move(bot.choose_move(g))
        except Exception:                        # never let a timer kill the room
            log.exception("auto action failed in room %s", self.code)
            return
        await self.update()

    async def update(self) -> None:
        self.last_active = time.time()
        self.schedule()
        if self.game and self.game.over and not self.saved:
            self.saved = True
            asyncio.create_task(self.manager.save_result(self))
        await self.broadcast()

    # ------------------------------------------------------------- messaging
    def peer_of(self, session: str) -> str:
        if session not in self.peers:
            self.peers[session] = secrets.token_hex(6)
        return self.peers[session]

    def voice_roster(self) -> list[dict]:
        roster = []
        for s, v in self.voice.items():
            if s not in self.conns:
                continue
            colors = self.controls(s)
            name = self.seats[colors[0]].name if colors else "?"
            roster.append({"peer": self.peer_of(s), "name": name, "colors": colors, "muted": v["muted"]})
        return roster

    def state_for(self, session: str | None) -> dict:
        g = self.game
        players = []
        for c in self.colors:
            p = self.seats[c]
            if p is None:
                players.append({"color": c, "empty": True})
                continue
            players.append({
                "color": c, "name": p.name, "bot": p.is_bot, "registered": p.user_id is not None,
                "left": p.left or bool(g and g.over and not p.is_bot and not p.session),
                "ready": p.is_bot or p.session in self.ready, "again": p.session in self.again,
                "connected": p.connected or p.is_bot, "away": p.away,
                "tokens": p.tokens, "rank": p.rank, "score": p.score,
                "team": TEAM_OF[c] if self.teams else None,
                "home": sum(t == HOME for t in p.tokens),
                **(visible_prefs(None) if p.is_bot else self.skins.get(p.session) or visible_prefs(None)),
            })
        return {
            "type": "state",
            "code": self.code,
            "kind": self.kind,
            "mode": self.mode,
            "status": self.status,
            "capacity": self.capacity,
            "teams": self.teams,
            "rules": self.rules.to_dict(),
            "config": self.config,
            "board": self.board and {**self.board, "data": self.board["data"] if not g else None},
            "host": session is not None and session == self.host,
            "you": self.controls(session),
            "players": players,
            "game": (g.to_dict_for(self.controls(session)) if hasattr(g, "to_dict_for") else g.to_dict()) if g else None,
            "deadline": int(self.deadline * 1000) if self.deadline else None,
            "autostart_at": int(self.autostart_at * 1000) if self.autostart_at else None,
            "server_time": int(time.time() * 1000),
            "me_peer": self.peer_of(session) if session else None,
            "voice": self.voice_roster(),
        }

    async def broadcast(self) -> None:
        await asyncio.gather(*(c.send(self.state_for(s)) for s, c in list(self.conns.items())))

    async def send_all(self, data: dict) -> None:
        await asyncio.gather(*(c.send(data) for c in list(self.conns.values())))


class Manager:
    def __init__(self, db=None, ice: IceService | None = None):
        self.db = db
        self.ice = ice or IceService()
        self.rooms: dict[str, Room] = {}
        self.online: dict[int, set[Connection]] = {}    # user id -> live sockets

    # --------------------------------------------------------------- presence
    def user_status(self, user_id: int) -> dict:
        if user_id not in self.online:
            return {"status": "offline"}
        for room in self.rooms.values():
            session = room.session_of_user(user_id)
            if session and session in room.conns and room.mode != "local":
                if room.status == "lobby":
                    joinable = room.mode == "online" and bool(room.free_seats())
                    return {"status": "lobby", "room": room.code if joinable else None}
                if room.status == "playing":
                    return {"status": "playing"}
        return {"status": "online"}

    async def notify_user(self, user_id: int, data: dict) -> None:
        await asyncio.gather(*(c.send(data) for c in list(self.online.get(user_id, ()))))

    async def notify_friends(self, user_id: int) -> None:
        if not self.db:
            return
        try:
            for fid in await self.db.friend_ids(user_id):
                await self.notify_user(fid, {"type": "friends_changed"})
        except Exception:
            log.exception("presence notify failed")

    async def save_result(self, room: Room) -> None:
        if not self.db or room.mode in ("local", "practice"):
            return
        g = room.game
        try:
            await self.db.save_game(room.code, room.mode, room.teams, g.winner_team,
                                    room.rules.to_dict(), room.started_at, room.result_rows(), room.kind)
            for row in room.result_rows():
                if row["user_id"]:
                    await self.notify_user(row["user_id"], {"type": "stats_changed"})
        except Exception:
            log.exception("could not save result for room %s", room.code)

    async def count_play(self, code: str) -> None:
        try:
            await self.db.board_played(code)
        except Exception:
            log.exception("could not count a play of board %s", code)

    # ------------------------------------------------------------------ rooms
    def new_code(self) -> str:
        alphabet = string.ascii_uppercase.replace("O", "").replace("I", "") + "23456789"
        while True:
            code = "".join(secrets.choice(alphabet) for _ in range(6))
            if code not in self.rooms:
                return code

    def create_room(self, mode: str, capacity: int, teams: bool, rules: Rules,
                    public: bool = False, kind: str = "ludo",
                    config: dict | None = None, board: dict | None = None, boards: list | None = None) -> Room:
        room = Room(self, self.new_code(), mode, capacity, teams, rules, public, kind, config, board, boards)
        self.rooms[room.code] = room
        return room

    def drop_room(self, room: Room) -> None:
        room.cancel_tasks()
        self.rooms.pop(room.code, None)

    async def reaper(self) -> None:
        while True:
            await asyncio.sleep(60)
            now = time.time()
            for room in list(self.rooms.values()):
                if not room.conns and now - room.last_active > ROOM_IDLE_SECONDS:
                    log.info("dropping idle room %s", room.code)
                    self.drop_room(room)

    async def attach(self, conn: Connection, room: Room, session: str) -> None:
        if conn.room and conn.room is not room:
            await self.leave(conn)
        old = room.conns.get(session)
        if old and old is not conn:
            await old.send({"type": "error", "message": "Opened in another tab", "fatal": True})
            old.room = None
            room.voice.pop(session, None)
        conn.session, conn.room = session, room
        room.conns[session] = conn
        if conn.user:
            room.skins[session] = visible_prefs(conn.user.get("prefs"))
        pending = room.forfeit_tasks.pop(session, None)
        if pending:
            pending.cancel()
        for c in room.controls(session):
            room.seats[c].connected = True
        await conn.send({"type": "joined", "code": room.code, "session": session})
        await conn.send({"type": "chat_history", "messages": list(room.chat_log)})
        if conn.user:
            asyncio.create_task(self.notify_friends(conn.user["id"]))

    # ---------------------------------------------------------------- dispatch
    async def handle(self, conn: Connection, msg: dict) -> None:
        kind = msg.get("type")
        handler = getattr(self, f"on_{kind}", None) if isinstance(kind, str) else None
        if handler is None:
            raise GameError("Unknown action")
        if kind not in PUBLIC_ACTIONS and not conn.user:
            raise GameError("Please log in first")
        await handler(conn, msg)

    def require_room(self, conn: Connection) -> Room:
        if not conn.room or conn.room.code not in self.rooms:
            raise GameError("You are not in a room")
        return conn.room

    async def on_ping(self, conn: Connection, msg: dict) -> None:
        await conn.send({"type": "pong"})

    async def on_auth(self, conn: Connection, msg: dict) -> None:
        user = await self.db.user_for_token(msg.get("token")) if self.db else None
        if not user:
            await conn.send({"type": "auth_failed"})
            return
        if conn.user and conn.user["id"] != user["id"]:
            await self._forget(conn)
        conn.user = user
        first = user["id"] not in self.online
        self.online.setdefault(user["id"], set()).add(conn)
        await conn.send({"type": "authed", "user": user, "ice_servers": await self.ice.servers(user["id"])})
        if first:
            asyncio.create_task(self.db.touch(user["id"]))
            asyncio.create_task(self.notify_friends(user["id"]))

    async def on_create(self, conn: Connection, msg: dict) -> None:
        mode = msg.get("mode") if msg.get("mode") in MODES else "online"
        try:
            capacity = int(msg.get("players", 4))
        except (TypeError, ValueError):
            capacity = 4
        capacity = capacity if capacity in (2, 3, 4) else 4
        teams = bool(msg.get("teams")) and capacity == 4
        rules = Rules.from_dict(msg.get("rules"))
        kind = _kind(msg)
        if mode == "practice":
            if kind != "carrom":
                raise GameError("Practice is for carrom")
            capacity, teams = 1, False
        config, board, boards = msg.get("config"), None, []
        if kind == "carrom":
            config = carrom.clean_config(config, capacity, teams)
        elif kind == "snakes":
            config = snakes.clean_config(config)
            board = _board(msg.get("board"), config)
            extra = msg.get("boards") if isinstance(msg.get("boards"), list) else []
            boards = [_board(b, config) for b in extra[:8] if isinstance(b, dict)]
        elif kind in CONFIGS:
            config = CONFIGS[kind].clean_config(config)
        if kind in TWO_PLAYER_KINDS:
            capacity, teams = 2, False
        room = self.create_room(mode, capacity, teams, rules, kind=kind, config=config if kind != "ludo" else None, board=board, boards=boards)
        session = secrets.token_urlsafe(16)
        room.host = session
        if mode == "local":
            names = msg.get("names") or []
            for i, c in enumerate(room.colors):
                given = names[i] if i < len(names) else None
                fallback = conn.user["username"] if i == 0 else c.capitalize()
                room.seats[c] = Player(c, clean_name(given, fallback), session=session,
                                       user_id=conn.user["id"] if i == 0 else None)
        else:
            room.seat_human(session, conn.user, "red")
            if mode == "bots":
                while room.free_seats():
                    room.add_bot()
        await self.attach(conn, room, session)
        if mode in ("bots", "local", "practice"):
            room.start()
            await room.update()
        else:
            await room.broadcast()

    async def on_join(self, conn: Connection, msg: dict) -> None:
        code = str(msg.get("code", "")).strip().upper()
        room = self.rooms.get(code)
        if not room or room.mode not in ("online", "quick"):
            raise GameError("Room not found")
        existing = room.session_of_user(conn.user["id"])
        if existing:                                   # already seated here: just reconnect
            await self.attach(conn, room, existing)
            await room.broadcast()
            return
        if room.status != "lobby":
            raise GameError("That game has already started")
        session = secrets.token_urlsafe(16)
        room.seat_human(session, conn.user)
        await self.attach(conn, room, session)
        await self._after_join(room)

    async def on_quick(self, conn: Connection, msg: dict) -> None:
        kind = _kind(msg)
        room = next((r for r in self.rooms.values()
                     if r.mode == "quick" and r.kind == kind and r.status == "lobby" and r.free_seats()
                     and not r.session_of_user(conn.user["id"])), None)
        if room is None:
            room = self.create_room("quick", 2 if kind in TWO_PLAYER_KINDS else 4, False, Rules(), public=True, kind=kind,
                                    config=CONFIGS[kind].clean_config(None) if kind in CONFIGS else None)
            room.autostart_at = time.time() + QUICK_FILL_SECONDS
            room.fill_task = asyncio.create_task(self._quick_fill(room))
        session = secrets.token_urlsafe(16)
        room.seat_human(session, conn.user)
        if room.host is None:
            room.host = session
        await self.attach(conn, room, session)
        await self._after_join(room)

    async def _after_join(self, room: Room) -> None:
        if room.mode == "quick" and not room.free_seats():
            room.start()
            await room.update()
        else:
            await room.broadcast()

    async def _quick_fill(self, room: Room) -> None:
        try:
            await asyncio.sleep(QUICK_FILL_SECONDS)
        except asyncio.CancelledError:
            return
        room.fill_task = None
        if room.status != "lobby" or room.code not in self.rooms:
            return
        if not any(p.connected for p in room.seats.values() if p and not p.is_bot):
            self.drop_room(room)
            return
        while room.free_seats():
            room.add_bot()
        room.start()
        await room.update()

    async def on_rejoin(self, conn: Connection, msg: dict) -> None:
        room = self.rooms.get(str(msg.get("code", "")).upper())
        session = msg.get("session")
        if (not room or session not in room.sessions()
                or not any(room.seats[c].user_id == conn.user["id"] for c in room.controls(session))):
            await conn.send({"type": "expired"})
            return
        await self.attach(conn, room, session)
        for c in room.controls(session):
            room.seats[c].away = False
            room.seats[c].timeouts = 0
        if room.game:
            room.schedule()                    # a returning player gets the normal timer again
        await room.broadcast()

    async def on_add_bot(self, conn: Connection, msg: dict) -> None:
        room = self._host_lobby(conn)
        room.add_bot(msg.get("color"))
        await room.broadcast()

    async def on_remove_seat(self, conn: Connection, msg: dict) -> None:
        room = self._host_lobby(conn)
        p = room.seats.get(msg.get("color"))
        if p is None or (p.session == conn.session):
            raise GameError("Can't remove that seat")
        room.seats[p.color] = None
        if p.session and p.session in room.conns:
            kicked = room.conns.pop(p.session)
            room.voice.pop(p.session, None)
            kicked.room = None
            await kicked.send({"type": "kicked"})
        await room.broadcast()

    def _host_lobby(self, conn: Connection) -> Room:
        room = self.require_room(conn)
        if conn.session != room.host:
            raise GameError("Only the host can do that")
        if room.status != "lobby":
            raise GameError("The game has started")
        return room

    async def on_start(self, conn: Connection, msg: dict) -> None:
        room = self._host_lobby(conn)
        room.start()
        await room.update()

    async def on_rematch(self, conn: Connection, msg: dict) -> None:
        room = self.require_room(conn)
        private = room.mode == "online"
        if conn.session != room.host and not private:
            raise GameError("Only the host can start a rematch")
        if room.status != "finished":
            raise GameError("The game is not over yet")
        present = self._present(room)
        if not room.controls(conn.session) or len(present) < 2 or (room.teams and len(present) < 4):
            raise GameError("Not enough players left for a rematch")
        if private:                             # friends: everyone who is still here has to want it
            room.again.add(conn.session)
            if not self._all_want_rematch(room):
                await room.broadcast()
                return
        await self._restart(room)

    @staticmethod
    def _present(room: Room) -> dict[str, Player]:
        """Players who left don't come back for the rematch."""
        return {c: p for c, p in room.seats.items() if p and (p.is_bot or (p.session and not p.left))}

    def _all_want_rematch(self, room: Room) -> bool:
        present = self._present(room)
        people = [p for p in present.values() if not p.is_bot and p.connected]
        return (room.status == "finished" and len(present) >= (4 if room.teams else 2)
                and bool(people) and all(p.session in room.again for p in people))

    async def _restart(self, room: Room) -> None:
        present = self._present(room)
        room.colors = [c for c in room.colors if c in present]
        room.seats = {c: present[c] for c in room.colors}
        room.game = None
        room.start()
        await room.update()

    def _my_turn(self, conn: Connection) -> tuple[Room, Game, Player]:
        room = self.require_room(conn)
        g = room.game
        if not g or g.over:
            raise GameError("No game in progress")
        if g.current not in room.controls(conn.session):
            raise GameError("Not your turn")
        player = g.players[g.current]
        player.timeouts = 0
        player.away = False
        return room, g, player

    async def on_roll(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        room.apply_roll()
        await room.update()

    async def on_move(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        try:
            idx = int(msg.get("token"))
        except (TypeError, ValueError):
            raise GameError("Unknown token")
        room.apply_move(idx)
        await room.update()

    async def on_chess(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        if room.kind != "chess":
            raise GameError("This game has no chess pieces")
        g.move(msg.get("from"), msg.get("to"), msg.get("promo"))
        room.anim_delay = g.anim_seconds()
        await room.update()

    async def on_pool(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        if room.kind != "pool":
            raise GameError("This game has no cue")
        g.shoot(msg.get("angle"), msg.get("power"), msg.get("spin_x", 0), msg.get("spin_y", 0), msg.get("place"))
        room.anim_delay = g.anim_seconds()
        await room.update()

    async def on_place(self, conn: Connection, msg: dict) -> None:
        """Battleship: hide a fleet. Both players do it at the same time, so it isn't a turn."""
        room = self.require_room(conn)
        g = room.game
        if room.kind != "battleship" or not g or g.over:
            raise GameError("No ships to place")
        mine = room.controls(conn.session)
        color = msg.get("color") if msg.get("color") in mine else next((c for c in mine if not g.placed(c)), None)
        if color is None:
            raise GameError("Your fleet is already in place")
        g.place_fleet(color, msg.get("ships"))
        await room.update()

    async def on_fire(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        if room.kind != "battleship":
            raise GameError("Nothing to fire at")
        g.fire(msg.get("x"), msg.get("y"), msg.get("weapon") or "shot", msg.get("dir"))
        room.anim_delay = g.anim_seconds()
        await room.update()

    async def on_morris(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        if room.kind != "morris":
            raise GameError("This game has no pieces to place")
        room.apply_morris(msg)
        await room.update()

    async def on_shoot(self, conn: Connection, msg: dict) -> None:
        room, g, _ = self._my_turn(conn)
        if room.kind != "carrom":
            raise GameError("This game has no striker")
        room.apply_shot(msg.get("pos"), msg.get("dx"), msg.get("dy"), msg.get("power"))
        await room.update()

    async def on_arrange(self, conn: Connection, msg: dict) -> None:
        """Practice: pick a layout, or send your own coin positions."""
        room, g, _ = self._my_turn(conn)
        if room.mode != "practice":
            raise GameError("You can only move coins in practice")
        g.arrange(msg.get("layout") if isinstance(msg.get("layout"), str) else None, msg.get("coins"))
        await room.update()

    async def on_seat(self, conn: Connection, msg: dict) -> None:
        """Move to a free seat in the lobby: that is how teams and playing order are picked."""
        room = self.require_room(conn)
        color, mine = msg.get("color"), room.controls(conn.session)
        if room.status != "lobby" or not mine or not isinstance(color, str) or color not in room.seats or room.seats[color]:
            raise GameError("That seat is taken")
        player, room.seats[mine[0]] = room.seats[mine[0]], None
        player.color = color
        room.seats[color] = player
        await room.broadcast()

    async def on_ready(self, conn: Connection, msg: dict) -> None:
        room = self.require_room(conn)
        (room.ready.add if msg.get("on", True) else room.ready.discard)(conn.session)
        await room.broadcast()

    def _speaker(self, conn: Connection) -> tuple[Room, str] | None:
        """Room + seat colour a reaction/chat line comes from, or None if muted by the cooldown."""
        room = self.require_room(conn)
        mine = room.controls(conn.session)
        now = time.monotonic()
        if not mine or now - conn.last_react < REACT_COOLDOWN:
            return None
        conn.last_react = now
        color = room.game.current if room.game and room.game.current in mine else mine[0]
        return room, color

    async def on_chat(self, conn: Connection, msg: dict) -> None:
        text = " ".join(str(msg.get("text", "")).split())[:60]
        who = text and self._speaker(conn)
        if who:
            room, color = who
            await room.send_all({"type": "chat", "color": color, "name": room.seats[color].name, "text": text})

    async def on_message(self, conn: Connection, msg: dict) -> None:
        """Typed group-chat message to everyone in the room."""
        room = self.require_room(conn)
        mine = room.controls(conn.session)
        text = " ".join(str(msg.get("text", "")).split())[:CHAT_MAX_LEN]
        if not mine or not text:
            return
        now = time.monotonic()
        if len(conn.msg_times) == CHAT_BURST and now - conn.msg_times[0] < CHAT_WINDOW:
            raise GameError("Slow down — too many messages")
        conn.msg_times.append(now)
        room.chat_seq += 1
        seat = room.seats[mine[0]]
        entry = {"id": room.chat_seq, "color": mine[0], "name": seat.name, "text": text,
                 "ts": int(time.time() * 1000)}
        room.chat_log.append(entry)
        await room.send_all({"type": "message", **entry})

    async def on_react(self, conn: Connection, msg: dict) -> None:
        rid = msg.get("id")
        who = rid in REACTIONS and self._speaker(conn)
        if who:
            room, color = who
            await room.send_all({"type": "react", "color": color, "name": room.seats[color].name, "id": rid})

    async def on_style(self, conn: Connection, msg: dict) -> None:
        """Save the look to the account and show the new dice or striker to everyone in the room."""
        prefs = clean_prefs(msg, conn.user.get("prefs"))
        if self.db:
            await self.db.set_prefs(conn.user["id"], prefs)
        for c in self.online.get(conn.user["id"], {conn}):
            c.user["prefs"] = prefs
            await c.send({"type": "prefs", "prefs": prefs})
            room = c.room
            if room and c.session and room.code in self.rooms and room.skins.get(c.session) != visible_prefs(prefs):
                room.skins[c.session] = visible_prefs(prefs)
                await room.broadcast()

    # ----------------------------------------------------------------- invites
    async def on_invite(self, conn: Connection, msg: dict) -> None:
        room = self.require_room(conn)
        if room.mode != "online" or room.status != "lobby":
            raise GameError("You can only invite from a private room lobby")
        if not room.free_seats():
            raise GameError("The room is full")
        friend = await self.db.user_by_name(str(msg.get("username", "")))
        if not friend or not await self.db.are_friends(conn.user["id"], friend["id"]):
            raise GameError("You can only invite friends")
        if friend["id"] not in self.online:
            raise GameError(f"{friend['username']} is offline")
        await self.notify_user(friend["id"], {
            "type": "invite", "from": conn.user["username"], "code": room.code,
            "players": room.capacity, "teams": room.teams, "kind": room.kind,
        })
        await conn.send({"type": "info", "message": f"Invite sent to {friend['username']}"})

    async def on_decline_invite(self, conn: Connection, msg: dict) -> None:
        inviter = await self.db.user_by_name(str(msg.get("from", "")))
        if inviter:
            await self.notify_user(inviter["id"], {
                "type": "info", "message": f"{conn.user['username']} declined your invite"})

    # ------------------------------------------------------------------- voice
    async def on_voice(self, conn: Connection, msg: dict) -> None:
        """Join/leave the room's voice channel or change mute state."""
        room = self.require_room(conn)
        if room.mode == "local":
            raise GameError("Voice is for online rooms")
        if msg.get("on"):
            room.voice[conn.session] = {"muted": bool(msg.get("muted"))}
        else:
            room.voice.pop(conn.session, None)
        await room.broadcast()

    async def on_rtc(self, conn: Connection, msg: dict) -> None:
        """Relay a WebRTC offer/answer/ICE candidate to one peer in the same room."""
        room = self.require_room(conn)
        if conn.session not in room.voice:
            return
        target = next((s for s, p in room.peers.items() if p == msg.get("to")), None)
        if target is None or target not in room.voice or target not in room.conns:
            return
        await room.conns[target].send({"type": "rtc", "from": room.peer_of(conn.session),
                                       "data": msg.get("data")})

    async def on_leave(self, conn: Connection, msg: dict) -> None:
        await self.leave(conn)
        await conn.send({"type": "left"})

    # ------------------------------------------------------------ disconnects
    async def leave(self, conn: Connection) -> None:
        """Deliberate exit: a lobby seat is freed; in a running game the player forfeits."""
        room, session = conn.room, conn.session
        conn.room = None
        if not room or room.conns.get(session) is not conn:
            return
        room.conns.pop(session, None)
        room.voice.pop(session, None)
        if conn.user:
            asyncio.create_task(self.notify_friends(conn.user["id"]))
        await self._remove_player(room, session)

    async def _remove_player(self, room: Room, session: str) -> None:
        if room.status == "lobby":
            for c in room.controls(session):
                room.seats[c] = None
        elif room.status == "playing":
            room.forfeit_session(session)
        else:                                   # finished: just stop holding the seat
            for c in room.controls(session):
                room.seats[c].session = None
        if not room.has_humans():
            self.drop_room(room)
            return
        if room.host == session or room.host not in room.sessions():
            room.host = next(iter(room.sessions()), None)
        if room.again and self._all_want_rematch(room):
            await self._restart(room)           # the only one who hadn't agreed is gone
        elif room.game:
            await room.update()                 # saves the result if the forfeit ended it
        else:
            await room.broadcast()

    async def _forfeit_later(self, room: Room, session: str) -> None:
        try:
            await asyncio.sleep(DISCONNECT_FORFEIT_SECONDS)
        except asyncio.CancelledError:
            return
        room.forfeit_tasks.pop(session, None)
        if session in room.conns or room.code not in self.rooms or room.status != "playing":
            return
        log.info("room %s: player gone %ss, forfeiting", room.code, DISCONNECT_FORFEIT_SECONDS)
        await self._remove_player(room, session)

    async def _forget(self, conn: Connection) -> None:
        if conn.user:
            conns = self.online.get(conn.user["id"])
            if conns:
                conns.discard(conn)
                if not conns:
                    del self.online[conn.user["id"]]
                    asyncio.create_task(self.notify_friends(conn.user["id"]))

    async def disconnect(self, conn: Connection) -> None:
        """Socket dropped: keep the seat so the player can rejoin; bots cover the turn."""
        await self._forget(conn)
        room, session = conn.room, conn.session
        if not room or room.conns.get(session) is not conn:
            return
        if room.status == "lobby" and room.mode == "quick":
            await self.leave(conn)                 # don't hold quick-match seats
            return
        room.conns.pop(session, None)
        room.voice.pop(session, None)
        for c in room.controls(session):
            room.seats[c].connected = False
        room.last_active = time.time()
        if room.status == "playing" and room.mode != "local":
            old = room.forfeit_tasks.pop(session, None)
            if old:
                old.cancel()
            room.forfeit_tasks[session] = asyncio.create_task(self._forfeit_later(room, session))
        if room.again and self._all_want_rematch(room):
            await self._restart(room)
            return
        await room.broadcast()


__all__ = ["Connection", "Manager", "Room", "COLORS"]
