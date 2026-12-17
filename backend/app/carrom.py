"""Carrom: physics, rules and computer player.

`CarromGame` is one engine for every style of match: traditional black against white (singles and
doubles), free-for-all where anyone may pocket anything, knockout, custom ownership, and practice. A match is
described by the settings in `clean_config`. The official settings follow the 1993 ICF Laws of Carrom
(law numbers are given in comments); nothing about colours, teams or scores is fixed in the physics.

The board is 1000 x 1000. `simulate` must stay line-for-line equal to frontend/src/lib/carromPhysics.js:
it uses only + - * / and sqrt, which give identical results in Python and JavaScript, so every client
replays exactly the shot the server scored. tests/test_more_games.py checks this.
"""
from __future__ import annotations

import math
import random
import time

from .game import TEAM_OF, GameError
from .turngame import TurnGame

SIZE = 1000.0
R_COIN = 26.0
R_STRIKER = 34.0
M_STRIKER = 2.4
R_POCKET = 47.0
POCKETS = ((53.0, 53.0), (947.0, 53.0), (53.0, 947.0), (947.0, 947.0))
DT = 1 / 240
FRICTION = 4.2                 # speed lost per step
BOUNCE_WALL = 0.72
BOUNCE_COIN = 0.93
MAX_STEPS = 1800
V_MAX = 2900.0
BASE_Y = 850.0                 # the shooter's baseline, seen from their own side
BASE_MIN, BASE_MAX = 200.0, 800.0

DRY_SHOTS_LIMIT = 40           # nobody pockets anything for this long: highest score wins
SIDE = {"red": 0, "green": 1, "yellow": 2, "blue": 3}   # quarter turns from the bottom edge


def simulate(xs: list, ys: list, vx: list, vy: list, rs: list, ms: list) -> tuple[int, list[int]]:
    """Runs one shot in place. Returns (steps taken, indexes pocketed in order)."""
    n = len(xs)
    alive = [True] * n
    pocketed = []
    steps = 0
    while steps < MAX_STEPS:
        steps += 1
        moving = False
        for i in range(n):
            if not alive[i] or (vx[i] == 0 and vy[i] == 0):
                continue
            moving = True
            xs[i] += vx[i] * DT
            ys[i] += vy[i] * DT
            speed = math.sqrt(vx[i] * vx[i] + vy[i] * vy[i])
            if speed <= FRICTION:
                vx[i] = 0.0
                vy[i] = 0.0
            else:
                k = (speed - FRICTION) / speed
                vx[i] *= k
                vy[i] *= k
            for px, py in POCKETS:
                dx = xs[i] - px
                dy = ys[i] - py
                if dx * dx + dy * dy < R_POCKET * R_POCKET:
                    alive[i] = False
                    vx[i] = 0.0
                    vy[i] = 0.0
                    pocketed.append(i)
                    break
            if not alive[i]:
                continue
            r = rs[i]
            if xs[i] < r:
                xs[i] = r
                vx[i] = -vx[i] * BOUNCE_WALL
            elif xs[i] > SIZE - r:
                xs[i] = SIZE - r
                vx[i] = -vx[i] * BOUNCE_WALL
            if ys[i] < r:
                ys[i] = r
                vy[i] = -vy[i] * BOUNCE_WALL
            elif ys[i] > SIZE - r:
                ys[i] = SIZE - r
                vy[i] = -vy[i] * BOUNCE_WALL
        if not moving:
            break
        for i in range(n):
            if not alive[i]:
                continue
            for j in range(i + 1, n):
                if not alive[j] or (vx[i] == 0 and vy[i] == 0 and vx[j] == 0 and vy[j] == 0):
                    continue
                dx = xs[j] - xs[i]
                dy = ys[j] - ys[i]
                reach = rs[i] + rs[j]
                d2 = dx * dx + dy * dy
                if d2 >= reach * reach:
                    continue
                d = math.sqrt(d2)
                if d == 0:
                    d = 1.0
                    dx = 1.0
                nx = dx / d
                ny = dy / d
                total = ms[i] + ms[j]
                push = reach - d
                xs[i] = min(SIZE - rs[i], max(rs[i], xs[i] - nx * push * (ms[j] / total)))
                ys[i] = min(SIZE - rs[i], max(rs[i], ys[i] - ny * push * (ms[j] / total)))
                xs[j] = min(SIZE - rs[j], max(rs[j], xs[j] + nx * push * (ms[i] / total)))
                ys[j] = min(SIZE - rs[j], max(rs[j], ys[j] + ny * push * (ms[i] / total)))
                rel = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny
                if rel < 0:
                    imp = -(1 + BOUNCE_COIN) * rel / (1 / ms[i] + 1 / ms[j])
                    vx[i] -= imp / ms[i] * nx
                    vy[i] -= imp / ms[i] * ny
                    vx[j] += imp / ms[j] * nx
                    vy[j] += imp / ms[j] * ny
    return steps, pocketed


def to_board(x: float, y: float, side: int) -> tuple[float, float]:
    """Point as the player on `side` sees it (their edge at the bottom) -> board coordinates."""
    for _ in range(side):
        x, y = SIZE - y, x
    return x, y


def from_board(x: float, y: float, side: int) -> tuple[float, float]:
    for _ in range(side):
        x, y = y, SIZE - x
    return x, y


def turn_vector(x: float, y: float, side: int) -> tuple[float, float]:
    for _ in range(side):
        x, y = -y, x
    return x, y


def opening(queen: bool = True) -> list[dict]:
    """Queen in the middle, six coins around her, twelve around those."""
    gap = 2 * R_COIN + 0.8
    coins = [{"id": 0, "kind": "queen", "x": 500.0, "y": 500.0}]

    def add(kind: str, dist: float, degrees: float) -> None:
        a = math.radians(degrees)
        coins.append({"id": len(coins), "kind": kind,
                      "x": round(500 + dist * math.cos(a), 2), "y": round(500 + dist * math.sin(a), 2)})

    for i in range(6):
        add("white" if i % 2 else "black", gap, i * 60 + 30)
    for i in range(6):
        # nine of each colour: the corners of the outer ring are white, its sides three and three
        add("white" if i % 2 == 0 else "black", gap * 2, i * 60 + 30)
        add("black" if i % 2 == 0 else "white", gap * math.sqrt(3), i * 60)
    return coins if queen else coins[1:]


# practice boards: (kind, x, y)
LAYOUTS = {
    "full": None,
    "aim": [("white", 200, 260), ("black", 500, 200), ("white", 800, 260), ("black", 320, 480), ("white", 680, 480)],
    "queen": [("queen", 500, 320), ("white", 250, 250), ("black", 750, 250), ("white", 400, 500)],
    "rebound": [("white", 200, 900), ("black", 800, 900), ("white", 80, 620), ("black", 920, 620)],
    "power": [("black", 500, 60), ("white", 440, 60), ("black", 560, 60), ("white", 60, 500), ("black", 940, 500)],
}


def lay_out(name: str) -> list[dict]:
    spots = LAYOUTS.get(name)
    return opening() if not spots else [
        {"id": 0 if k == "queen" else i + 1, "kind": k, "x": float(x), "y": float(y)} for i, (k, x, y) in enumerate(spots)]


def clean_coins(data) -> list[dict]:
    """A coin arrangement drawn by the player in practice mode."""
    if not isinstance(data, list) or not 1 <= len(data) <= 19:
        raise GameError("Place between 1 and 19 coins")
    coins: list[dict] = []
    for i, c in enumerate(data):
        try:
            kind, x, y = c["kind"], float(c["x"]), float(c["y"])
        except (TypeError, KeyError, ValueError, OverflowError):
            raise GameError("Bad coin arrangement") from None
        if kind not in VALUE_KINDS or not (R_COIN <= x <= SIZE - R_COIN and R_COIN <= y <= SIZE - R_COIN):
            raise GameError("A coin is outside the board")
        if any((x - px) ** 2 + (y - py) ** 2 < (R_POCKET + 4) ** 2 for px, py in POCKETS):
            raise GameError("A coin is in a pocket")
        if any((x - o["x"]) ** 2 + (y - o["y"]) ** 2 < (2 * R_COIN) ** 2 for o in coins):
            raise GameError("Two coins overlap")
        if kind == "queen" and any(o["kind"] == "queen" for o in coins):
            raise GameError("There is only one queen")
        coins.append({"id": 0 if kind == "queen" else i + 1, "kind": kind, "x": round(x, 2), "y": round(y, 2)})
    return sorted(coins, key=lambda k: k["id"])


VALUE_KINDS = ("white", "black", "queen")
CHOICES = {
    # knockout: what you pocket is kept from round to round. Everyone puts in as many points as the poorest player
    # has and plays for coins worth that much; a player with nothing is out, until one player (or team) has it all.
    "match": ("standard", "knockout"),
    "ownership": ("any", "traditional", "custom"),   # who may score which colour
    "colours": ("first_white", "first_black", "random"),
    "queen": ("cover", "free", "off"),
    "fouls": ("official", "friendly", "points"),
    "scoring": ("coins", "board"),                   # board = winner takes the coins the loser has left
    "next_board": ("reset", "carry"),
    "carry_layout": ("keep", "centre"),
    "tiebreak": ("queen", "fouls"),
    "bots": ("medium", "easy", "hard"),
    "layout": tuple(LAYOUTS),
}
NUMBERS = {   # default, lowest, highest
    "white_points": (1, 0, 50), "black_points": (1, 0, 50), "queen_points": (3, 0, 50), "foul_points": (1, 0, 50),
    "boards": (1, 1, 15), "target": (0, 0, 500), "minutes": (0, 0, 60), "rounds": (5, 1, 20),
    "max_rounds": (0, 0, 30),                        # knockout: 0 = until one is left
}
OFFICIAL = {"ownership": "traditional", "scoring": "board", "queen": "cover", "fouls": "official",
            "boards": 8, "target": 25, "next_board": "reset"}
WOBBLE = {"easy": 0.06, "medium": 0.03, "hard": 0.012}    # how far off the computer aims, in radians


def clean_config(data: dict | None, players: int, teams: bool = False) -> dict:
    """Every rule of a match, always complete and consistent, whatever the client sent."""
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if isinstance(data.get(k), str) and data[k] in allowed else allowed[0]
           for k, allowed in CHOICES.items()}
    for k, (default, low, high) in NUMBERS.items():
        try:
            cfg[k] = max(low, min(high, int(data.get(k, default))))
        except (TypeError, ValueError, OverflowError):
            cfg[k] = default
    two_sides = players == 2 or teams
    if cfg["match"] == "knockout":
        cfg.update(ownership="any", next_board="reset", boards=1, target=0)
        for k in ("white_points", "black_points", "queen_points"):
            cfg[k] = max(1, cfg[k])                  # a worthless coin would knock out whoever pocketed it
        if cfg["fouls"] == "points":
            cfg["fouls"] = "friendly"
    if cfg["ownership"] == "traditional" and not two_sides:
        cfg["ownership"] = "any"                     # black against white needs exactly two sides
    if cfg["ownership"] != "traditional" or cfg["next_board"] == "carry":
        cfg["scoring"] = "coins"                     # with coins carried over, nobody "wins" the others' leftovers
    owners = data.get("owners") if isinstance(data.get("owners"), list) else []
    sides = 2 if two_sides else players
    cfg["owners"] = [owners[i] if i < len(owners) and owners[i] in ("white", "black", "both") else "both"
                     for i in range(sides)]
    if cfg["ownership"] == "custom":
        for kind in ("white", "black"):              # a colour nobody may score could never leave the board
            if all(o not in (kind, "both") for o in cfg["owners"]):
                cfg["owners"][-1] = "both"
    return cfg


class CarromGame(TurnGame):
    """One engine for every style of match; `config` decides who owns what, how it scores and when it ends."""
    first_phase = "aim"
    min_players = 1

    def __init__(self, players, rules=None, teams=False, rng=None, config: dict | None = None):
        super().__init__(players, rules, teams, rng)
        self.practice = len(players) == 1
        self.config = clean_config(config, len(players), teams)
        self.sides = [[c for c in self.order if TEAM_OF[c] == t] for t in (0, 1)] if teams else [[c] for c in self.order]
        self.side_of = {c: i for i, s in enumerate(self.sides) for c in s}
        self.points = [0] * len(self.sides)
        self.stats = {c: {"white": 0, "black": 0, "queen": 0, "fouls": 0} for c in self.order}
        self.boards: list[dict] = []                # finished boards
        self.knockout = self.config["match"] == "knockout" and not self.practice
        self.knocked: list[str] = []                # knockout: out of coins, only watching
        self.stake = 0                              # knockout: points everyone put in for this round
        self.pot = 0                                # knockout: points of players who left, or too few to make a coin
        self.ends_at = time.time() + self.config["minutes"] * 60 if self.config["minutes"] else None
        first = self.config["colours"]
        self.breaker = {"first_white": 0, "first_black": 1}.get(first, self.rng.randrange(2)) \
            if self.config["ownership"] == "traditional" else 0
        self.owners: list[str] = []
        self._new_board(lay_out(self.config["layout"]) if self.practice else opening(self.config["queen"] != "off"))
        self.turn_idx = self.breaker

    def _new_board(self, coins: list[dict], keep_owners: bool = False) -> None:
        self.coins = coins
        self.pile: list[dict] = []                  # pocketed on this board: {coin, by, side}
        self.debt = [0] * len(self.sides)           # coins still owed for fouls
        self.queen_by: str | None = None            # pocketed the queen, still has to cover her
        self.queen_owner: str | None = None
        self.dry = self.turns = 0
        self.board_start = list(self.points)
        if keep_owners:
            return
        own = self.config["ownership"]
        if own == "traditional":                    # whoever breaks plays white (ICF law 43)
            white = self.side_of[self.order[self.breaker]]
            self.owners = ["white" if i == white else "black" for i in range(2)]
        else:
            self.owners = self.config["owners"] if own == "custom" else ["both"] * len(self.sides)

    def out(self, color: str) -> bool:
        return super().out(color) or color in self.knocked

    # -------------------------------------------------------------- who owns what
    def owns(self, side: int, kind: str) -> bool:
        return kind != "queen" and self.owners[side] in (kind, "both")

    def left(self, side: int) -> int:
        return sum(self.owns(side, c["kind"]) for c in self.coins)

    def queen_on_board(self) -> bool:
        return any(c["kind"] == "queen" for c in self.coins)

    def _may_take_queen(self, side: int) -> bool:
        """Traditional: only after one of your own coins is in, and with nothing owed (ICF laws 92, 95)."""
        return self.config["ownership"] != "traditional" or self.config["queen"] != "cover" or (
            not self.debt[side] and any(p["side"] == side and p["coin"]["kind"] != "queen" for p in self.pile))

    def wanted(self) -> list[int]:
        """Coins the player to shoot would like to pocket (for the computer player)."""
        side = self.side_of[self.current]
        own = [c["id"] for c in self.coins if self.owns(side, c["kind"])]
        queen = [c["id"] for c in self.coins if c["kind"] == "queen"]
        if not queen:
            return own
        if self.config["scoring"] == "board" and len(own) == 1 and self._may_take_queen(side):
            return queen                            # the last coin would lose the board
        return own + queen if self._may_take_queen(side) else own or queen

    # ------------------------------------------------------------------ shooting
    def place(self, pos: float, color: str | None = None) -> tuple[float, float]:
        return to_board(BASE_MIN + pos * (BASE_MAX - BASE_MIN), BASE_Y, SIDE[color or self.current])

    def is_clear(self, x: float, y: float) -> bool:
        reach = R_STRIKER + R_COIN
        return all((c["x"] - x) ** 2 + (c["y"] - y) ** 2 >= reach * reach for c in self.coins)

    def run(self, x: float, y: float, vx: float, vy: float):
        """Simulate without touching the game: (steps, pocketed coin ids, striker fell in, coins left)."""
        n = len(self.coins)
        xs = [c["x"] for c in self.coins] + [x]
        ys = [c["y"] for c in self.coins] + [y]
        steps, gone = simulate(xs, ys, [0.0] * n + [vx], [0.0] * n + [vy],
                               [R_COIN] * n + [R_STRIKER], [1.0] * n + [M_STRIKER])
        left = [{**c, "x": round(xs[i], 2), "y": round(ys[i], 2)} for i, c in enumerate(self.coins) if i not in gone]
        return steps, [self.coins[i]["id"] for i in gone if i < n], n in gone, left

    def shoot(self, pos, dx, dy, power) -> dict:
        """`pos` 0..1 along the baseline; `dx, dy` the direction as the shooter sees it (up is negative)."""
        if self.phase != "aim":
            raise GameError("You can't shoot now")
        try:
            pos, dx, dy, power = (float(v) for v in (pos, dx, dy, power))
        except (TypeError, ValueError, OverflowError):
            raise GameError("Bad shot") from None
        length = math.hypot(dx, dy) if all(map(math.isfinite, (pos, dx, dy, power))) else 0
        if not 0 < length < 1e6:
            raise GameError("Bad shot")
        dx, dy = dx / length, dy / length
        if dy > -0.08:
            raise GameError("Aim forward, away from your side")
        pos, power = min(1.0, max(0.0, pos)), min(1.0, max(0.06, power))
        c = self.current
        x, y = self.place(pos)
        if not self.is_clear(x, y):
            raise GameError("A coin is in the way. Move the striker.")
        speed = power * V_MAX
        vx, vy = (round(v, 3) for v in turn_vector(dx * speed, dy * speed, SIDE[c]))
        coins = {k["id"]: k for k in self.coins}
        steps, got, foul, self.coins = self.run(x, y, vx, vy)
        self.version += 1
        self.last = {"type": "shot", "color": c, "x": x, "y": y, "vx": vx, "vy": vy, "steps": steps,
                     "pocketed": got, "foul": foul, "queen": None, "gained": 0, "returned": [], "wrong": 0,
                     "again": True}
        if self.practice:
            if not self.coins:
                self.coins = lay_out(self.config["layout"])
            return self.last
        self._judge(c, [coins[i] for i in got], foul)
        return self.last

    def _judge(self, c: str, got: list[dict], foul: bool) -> None:
        cfg, last, side = self.config, self.last, self.side_of[c]
        before = self.points[side]
        own = [k for k in got if self.owns(side, k["kind"])]
        wrong = [k for k in got if k["kind"] != "queen" and not self.owns(side, k["kind"])]
        queen = next((k for k in got if k["kind"] == "queen"), None)
        ready = self._may_take_queen(side)
        had_queen = self.queen_by == c
        returned: list[dict] = []
        due = 0
        last["wrong"] = len(wrong)

        for k in wrong:                             # counts for whoever owns that colour, even on a foul
            owners = [i for i in range(len(self.sides)) if self.owns(i, k["kind"])]
            self._pocket(k, self.sides[owners[0]][0] if len(owners) == 1 else None)
        if foul:
            self.stats[c]["fouls"] += 1
            returned += own                         # this shot's own coins come back (laws 72-75)
            if cfg["fouls"] == "official":
                due = 1
            elif cfg["fouls"] == "points":
                self.points[side] = max(0, self.points[side] - cfg["foul_points"])
        else:
            for k in own:
                self._pocket(k, c)

        # official: pocketing your own coin (or the queen) together with the striker keeps the turn
        again = bool(own or queen) if foul and cfg["fouls"] == "official" else bool(own or queen) and not foul

        if foul and queen and not own and not ready:
            again = False                           # law 95(d): she was not yours to take

        if queen:
            if cfg["queen"] == "free" and not foul:
                self._win_queen(c)
            elif foul:
                returned.append(queen)
                last["queen"] = "returned"
            elif ready and own or len(own) >= 2 or not self.coins:
                self._win_queen(c)
            elif ready or own:
                self.queen_by, last["queen"] = c, "pocketed"
            else:                                   # too early to take her
                returned.append(queen)
                last["queen"], again = "returned", False
        elif had_queen:
            if own and not foul:
                self._win_queen(c)
            else:
                returned.append({"id": 0, "kind": "queen"})
                self.queen_by, last["queen"] = None, "returned"

        for k in returned:
            self._respot(k)
        self.debt[side] += due
        paid = []
        while self.debt[side]:                      # pay what is owed from coins already pocketed
            mine = next((p for p in reversed(self.pile) if p["side"] == side and p["coin"]["kind"] != "queen"), None)
            if not mine:
                break
            self.pile.remove(mine)
            self._credit(mine, -1)
            self.debt[side] -= 1
            self._respot(mine["coin"])
            paid.append(mine["coin"])
        last["due"] = due
        last["returned"] = [k["id"] for k in returned + paid]
        last["gained"] = self.points[side] - before
        last["again"] = again
        self.dry = 0 if again and not foul else self.dry + 1
        self._sync()
        if not again:
            self.turns += 1
        if not self._board_over(side) and not again:
            self._next_turn()

    def _pocket(self, coin: dict, by: str | None) -> None:
        entry = {"coin": coin, "by": by, "side": self.side_of[by] if by else None}
        self.pile.append(entry)
        self._credit(entry, 1)

    def _credit(self, entry: dict, sign: int) -> None:
        if entry["by"]:
            kind = entry["coin"]["kind"]
            self.stats[entry["by"]][kind] += sign
            self.captures[entry["by"]] += sign
            if self.config["scoring"] == "coins":
                self.points[entry["side"]] = max(0, self.points[entry["side"]] + sign * self.config[f"{kind}_points"])

    def _win_queen(self, c: str) -> None:
        self.queen_by, self.queen_owner, self.last["queen"] = None, c, "covered"
        self.stats[c]["queen"] += 1
        if self.config["scoring"] == "coins":
            self.points[self.side_of[c]] += self.config["queen_points"]

    def _sync(self) -> None:
        for c in self.order:
            self.players[c].score = self.points[self.side_of[c]]

    def _respot(self, coin: dict) -> None:
        """Back to the middle, or the nearest free place around it."""
        reach = 2 * R_COIN + 0.5
        spots = [(500.0, 500.0)] + [(500 + d * math.cos(a * math.pi / 8), 500 + d * math.sin(a * math.pi / 8))
                                    for d in range(22, 460, 22) for a in range(16)]
        x, y = next((s for s in spots if all((k["x"] - s[0]) ** 2 + (k["y"] - s[1]) ** 2 >= reach * reach
                                             for k in self.coins)), spots[0])
        self.coins.append({"id": coin["id"], "kind": coin["kind"], "x": round(x, 2), "y": round(y, 2)})
        self.coins.sort(key=lambda k: k["id"])

    # ------------------------------------------------------------ boards and match
    def _queen_worth(self, side: int) -> int:
        """Near the target the queen stops counting (ICF law 54: at 22 of 25)."""
        target = self.config["target"]
        return 0 if target and self.points[side] >= target - 3 else self.config["queen_points"]

    def _board_over(self, shooter: int) -> bool:
        cfg = self.config
        left = [self.left(i) for i in range(len(self.sides))]
        done = [i for i, n in enumerate(left) if n == 0]
        winner, gain, reason = None, 0, "cleared"
        if cfg["ownership"] == "any":
            if self.coins:
                done = []
        if done and self.queen_by:                  # the board can't end with the queen uncovered
            self.queen_by, self.last["queen"] = None, "returned"
            self._respot({"id": 0, "kind": "queen"})
            self.last["returned"].append(0)
            if cfg["ownership"] == "any":
                done = []
        if done:
            if cfg["scoring"] == "board":
                other = 1 - shooter
                if cfg["queen"] == "cover" and self.queen_on_board():
                    winner, reason = other, "queen_left"       # laws 105-107
                    gain = left[shooter] + self._queen_worth(other) if shooter not in done \
                        else self._queen_worth(other) or 1
                else:
                    winner = shooter if shooter in done else other
                    mine = self.queen_owner and self.side_of[self.queen_owner] == winner
                    gain = left[1 - winner] + (self._queen_worth(winner) if mine else 0) or 1
        elif self.ends_at and time.time() >= self.ends_at:
            reason = "time"
        elif self.dry >= DRY_SHOTS_LIMIT:
            reason = "stalemate"
            if cfg["scoring"] == "board" and left[0] != left[1]:
                winner = left.index(min(left))
                gain = abs(left[0] - left[1])
        elif cfg["next_board"] == "carry" and self.turns >= cfg["rounds"] * len([c for c in self.order if not self.out(c)]):
            reason = "rounds"
        else:
            return False

        if winner is not None:
            self.points[winner] += min(gain, 12) if cfg["fouls"] == "official" else gain      # law 55
            self._sync()
        made = [p - b for p, b in zip(self.points, self.board_start)]
        if winner is None and made.count(max(made)) == 1:
            winner = made.index(max(made))
        self.boards.append({"n": len(self.boards) + 1, "reason": reason, "made": made, "points": list(self.points),
                            "winner": self.sides[winner] if winner is not None else [],
                            "left": {k: sum(c["kind"] == k for c in self.coins) for k in VALUE_KINDS}})
        self.last["board"] = self.boards[-1]
        if self.knockout:
            if reason == "time" or not self._next_round():
                self._finish()
            return True
        target = cfg["target"]
        carry_done = cfg["next_board"] == "carry" and (done or reason == "stalemate")
        if (reason == "time" or carry_done or len(self.boards) >= cfg["boards"] and not (
                cfg["next_board"] == "carry" and cfg["boards"] == 1)
                or target and max(self.points) >= target):
            self._finish()
            return True
        self.breaker = (self.breaker + 1) % len(self.order)
        if cfg["next_board"] == "carry":
            coins = self.coins
            owner, debt = self.queen_owner, self.debt
            pile = self.pile
            self._new_board(coins, keep_owners=True)
            self.queen_owner, self.debt, self.pile = owner, debt, pile
            if cfg["carry_layout"] == "centre":
                self.coins = []
                for k in coins:
                    self._respot(k)
        else:
            self._new_board(opening(cfg["queen"] != "off"))
        self.turn_idx = self.breaker - 1
        self._next_turn()
        return True

    def _next_round(self) -> bool:
        """Knockout: collect the stakes and set up the next round. False when the match is decided."""
        # coins nobody managed to pocket stay in play
        spare = sum(self.config[f"{k['kind']}_points"] for k in self.coins) + self.pot
        board = self.boards[-1]
        board["out"] = []
        if not self.coins:
            for side, mine in enumerate(self.sides):
                new = [c for c in mine if not self.out(c)]
                if new and self.points[side] == 0:
                    self.knocked += new
                    self.forfeited += new           # ranked in the order they went out
                    board["out"] += new
        alive = [i for i, mine in enumerate(self.sides) if any(not self.out(c) for c in mine)]
        if len(alive) < 2 or 0 < self.config["max_rounds"] <= len(self.boards):
            return False
        self.stake = min(self.points[i] for i in alive)
        # with coins of different worth the stakes may not add up to a single coin: the others put in a bit more
        while not (coins := self._coins_worth(sum(min(self.points[i], self.stake) for i in alive) + spare)):
            self.stake += 1
        self.pot = spare - sum(self.config[f"{k['kind']}_points"] for k in coins)
        for i in alive:
            paid = min(self.points[i], self.stake)
            self.points[i] -= paid
            self.pot += paid
        board["stake"] = self.stake
        board["held"] = list(self.points)
        self._sync()
        self.breaker = (self.breaker + 1) % len(self.order)
        self._new_board(coins)
        self.turn_idx = self.breaker - 1
        self._next_turn()
        return True

    def _coins_worth(self, points: int) -> list[dict]:
        """Coins from one set worth as close to `points` as possible, never more, laid out from the middle."""
        worth = [self.config[f"{k}_points"] for k in VALUE_KINDS]
        best = max(((w, b, q) for w in range(10) for b in range(10) for q in range(1 + (self.config["queen"] != "off"))
                    if w * worth[0] + b * worth[1] + q * worth[2] <= points),
                   key=lambda n: (n[0] * worth[0] + n[1] * worth[1] + n[2] * worth[2], n[2], sum(n), -abs(n[0] - n[1])))
        need = dict(zip(VALUE_KINDS, best))
        picked = []
        for coin in opening(self.config["queen"] != "off"):
            if need[coin["kind"]]:
                need[coin["kind"]] -= 1
                picked.append(coin)
        spots = opening(bool(best[2]))
        return [{**coin, "x": at["x"], "y": at["y"]} for coin, at in zip(picked, spots)]

    def _finish(self) -> None:
        """Best score wins; ties go to the queen (or to fewer fouls), then to more coins."""
        def key(side: int):
            mine = self.sides[side]
            queen, fouls = -sum(self.stats[c]["queen"] for c in mine), sum(self.stats[c]["fouls"] for c in mine)
            first = (queen, fouls) if self.config["tiebreak"] == "queen" else (fouls, queen)
            return -self.points[side], *first, -sum(self.captures[c] for c in mine)
        live = [i for i, s in enumerate(self.sides) if any(not self.players[c].left and c not in self.knocked for c in s)]
        live.sort(key=key)
        if self.teams:
            self.winner_team = live[0]
        else:
            for c in [self.sides[i][0] for i in live] + self.forfeited[::-1]:
                self._rank(c)
        self.phase = "done"

    def pass_turn(self) -> None:
        """Out of time: the turn is lost, and so is an uncovered queen."""
        c = self.current
        self.version += 1
        self.last = {"type": "timeout", "color": c}
        self._drop_queen(c)
        self.turns += 1
        self.dry += 1
        self._sync()
        if not self._board_over(self.side_of[c]):
            self._next_turn()

    def _drop_queen(self, c: str) -> None:
        if self.queen_by == c:
            self.queen_by = None
            self._respot({"id": 0, "kind": "queen"})

    def arrange(self, layout=None, coins=None) -> None:
        if not self.practice:
            raise GameError("You can only move coins in practice")
        self.coins = clean_coins(coins) if coins is not None else lay_out(layout)
        if coins is None and layout in LAYOUTS:
            self.config["layout"] = layout
        self.version += 1
        self.last = {"type": "layout"}

    def forfeit(self, color: str) -> dict | None:
        if not self.over:
            self._drop_queen(color)
        if self.knockout and not self.teams and not self.out(color):      # their coins go into the next round
            self.pot += self.points[self.side_of[color]]
            self.points[self.side_of[color]] = 0
            self._sync()
        if self.practice:
            self.phase = "done"
            return self.last
        return super().forfeit(color)

    def anim_seconds(self) -> float:
        last = self.last or {}
        wait = last["steps"] * DT + 1.6 if last.get("type") == "shot" else 0.5
        return wait + (4.0 if last.get("board") and not self.over else 0)

    def to_dict(self) -> dict:
        return {**super().to_dict(), "coins": self.coins, "queen_by": self.queen_by, "config": self.config,
                "sides": self.sides, "owners": self.owners, "points": self.points, "stats": self.stats,
                "debt": self.debt, "boards": self.boards, "practice": self.practice, "knocked": self.knocked, "stake": self.stake, "turns": self.turns,
                "ends_at": int(self.ends_at * 1000) if self.ends_at else None}


# ------------------------------------------------------------------ computer player
def _clear_path(coins, ax, ay, bx, by, reach, skip) -> bool:
    """No coin within `reach` of the segment a-b."""
    dx, dy = bx - ax, by - ay
    len2 = dx * dx + dy * dy or 1.0
    for c in coins:
        if c["id"] == skip:
            continue
        t = min(1.0, max(0.0, ((c["x"] - ax) * dx + (c["y"] - ay) * dy) / len2))
        ex, ey = c["x"] - ax - dx * t, c["y"] - ay - dy * t
        if ex * ex + ey * ey < reach * reach:
            return False
    return True


def choose_shot(game: CarromGame, rng: random.Random | None = None) -> tuple[float, float, float, float]:
    """Aim coins at pockets by geometry, try the best few in the simulator, then add human-like error."""
    rng = rng or random
    side = SIDE[game.current]
    coins = [{**c, **dict(zip("xy", from_board(c["x"], c["y"], side)))} for c in game.coins]
    wanted = set(game.wanted())
    reach = R_STRIKER + R_COIN
    # 13 places to shoot from; only if coins sit on all of them, look more closely
    places = [p / 12 for p in range(13) if game.is_clear(*game.place(p / 12))] \
        or [p / 200 for p in range(201) if game.is_clear(*game.place(p / 200))] or [0.5]

    def works(p: float, dx: float, dy: float, power: float) -> bool | None:
        x, y = game.place(p)
        _, got, foul, _ = game.run(x, y, *turn_vector(dx * power * V_MAX, dy * power * V_MAX, side))
        return None if foul else bool(got) and wanted.issuperset(got)

    options = []
    for c in coins:
        if c["id"] not in wanted:
            continue
        for px, py in POCKETS:
            gx, gy = px - c["x"], py - c["y"]
            far = math.hypot(gx, gy) or 1.0
            gx, gy = gx / far, gy / far
            hx, hy = c["x"] - gx * reach, c["y"] - gy * reach        # where the striker must touch it
            for p in places:
                sx = BASE_MIN + p * (BASE_MAX - BASE_MIN)
                dx, dy = hx - sx, hy - BASE_Y
                run = math.hypot(dx, dy) or 1.0
                cut = (dx * gx + dy * gy) / run                      # 1 = straight shot
                if cut < 0.3 or dy / run > -0.1:
                    continue
                options.append((cut * 60 + (8 if c["kind"] == "queen" else 0) - far * 0.03 - run * 0.02,
                                p, dx / run, dy / run, far, run, cut, c, sx, hx, hy, px, py))
    options.sort(key=lambda o: -o[0])
    best, tried = None, 0
    for _, p, dx, dy, far, run, cut, c, sx, hx, hy, px, py in options:
        if tried >= 5:
            break
        if not (_clear_path(coins, sx, BASE_Y, hx, hy, reach - 2, c["id"])
                and _clear_path(coins, c["x"], c["y"], px, py, 2 * R_COIN - 2, c["id"])):
            continue
        tried += 1
        power = min(1.0, max(0.3, math.sqrt(2 * 1010 * (far / (cut * cut) + run)) * 1.25 / V_MAX))
        result = works(p, dx, dy, power)
        if result:
            best = (p, dx, dy, power)
            break
        best = best or (None if result is None else (p, dx, dy, power))
    if best is None and len(coins) <= 12:         # no straight shot: look for one off the cushions
        for _ in range(16):
            p, angle, power = rng.choice(places), rng.uniform(0.15, math.pi - 0.15), rng.uniform(0.5, 1.0)
            if works(p, math.cos(angle), -math.sin(angle), power):
                best = (p, math.cos(angle), -math.sin(angle), power)
                break
    if best is None:                              # nothing on: break up the biggest crowd
        target = min(coins, key=lambda c: math.hypot(c["x"] - 500, c["y"] - 480) + rng.random() * 60)
        p = rng.choice(places)
        dx, dy = target["x"] - (BASE_MIN + p * (BASE_MAX - BASE_MIN)), min(-60.0, target["y"] - BASE_Y)
        size = math.hypot(dx, dy)
        best = (p, dx / size, dy / size, 0.75 + rng.random() * 0.2)
    p, dx, dy, power = best
    off = rng.gauss(0, WOBBLE[game.config["bots"]])
    return p, dx - dy * off, min(-0.1, dy + dx * off), power * rng.uniform(0.96, 1.04)
