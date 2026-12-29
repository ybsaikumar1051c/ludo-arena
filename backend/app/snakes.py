"""Snakes & Ladders: boards (checked, random, scored for difficulty) and the rules.

A board is plain data, so the classic board and anything a player draws run on the same engine:
{w, h, numbering, corner, theme, snakes: [{from, to, color, style}], ladders: [...]}.
A player's `score` is their square: 0 = not on the board yet, w*h = finished.
"""
from __future__ import annotations

import hashlib
import json
import random
import time

from .game import GameError
from .turngame import TurnGame

MIN_SIDE, MAX_SIDE = 5, 15
THEMES = ("classic", "cartoon", "jungle", "fantasy", "space", "underwater", "kids", "modern", "festival", "candy")
NUMBERINGS = ("zigzag", "straight")
CORNERS = ("bl", "br", "tl", "tr")                  # where square 1 is
SNAKE_STYLES = ("stripes", "dots", "diamonds", "plain")
LADDER_STYLES = ("wood", "metal", "rope", "neon")
COLOURS = ("#16a34a", "#dc2626", "#2563eb", "#9333ea", "#ea580c", "#0d9488", "#db2777", "#ca8a04")


def _links(pairs: dict[int, int], styles: tuple) -> list[dict]:
    return [{"from": a, "to": b, "color": COLOURS[i % len(COLOURS)], "style": styles[i % len(styles)]}
            for i, (a, b) in enumerate(pairs.items())]


CLASSIC = {
    "w": 10, "h": 10, "numbering": "zigzag", "corner": "bl", "theme": "classic",
    "snakes": _links({27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41}, SNAKE_STYLES),
    "ladders": _links({4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92}, LADDER_STYLES[:1]),
}


# ------------------------------------------------------------------ boards
def _int(value, low: int, high: int, what: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high \
            or int(value) != value:
        raise GameError(f"{what} must be a number from {low} to {high}")
    return int(value)


def _pick(value, allowed: tuple):
    return value if isinstance(value, str) and value in allowed else allowed[0]


def _colour(value, i: int) -> str:
    ok = isinstance(value, str) and len(value) == 7 and value[0] == "#" and all(c in "0123456789abcdefABCDEF" for c in value[1:])
    return value.lower() if ok else COLOURS[i % len(COLOURS)]


def check_board(data, config: dict | None = None) -> dict:
    """A clean copy of the board, or a GameError that says what to fix. `config` = the dice rules it is for."""
    if not isinstance(data, dict):
        raise GameError("Bad board")
    w, h = _int(data.get("w"), MIN_SIDE, MAX_SIDE, "Width"), _int(data.get("h"), MIN_SIDE, MAX_SIDE, "Height")
    goal = w * h
    out = {"w": w, "h": h, "numbering": _pick(data.get("numbering"), NUMBERINGS),
           "corner": _pick(data.get("corner"), CORNERS), "theme": _pick(data.get("theme"), THEMES)}
    starts: set[int] = set()
    for key, styles, what in (("snakes", SNAKE_STYLES, "Snake"), ("ladders", LADDER_STYLES, "Ladder")):
        items = data.get(key) or []
        if not isinstance(items, list) or len(items) > goal // 5:
            raise GameError(f"Too many {key}: this board fits {goal // 5}")
        out[key] = []
        for i, it in enumerate(items):
            if not isinstance(it, dict):
                raise GameError("Bad board")
            a = _int(it.get("from"), 1, goal, f"{what} {i + 1} start")
            b = _int(it.get("to"), 1, goal, f"{what} {i + 1} end")
            if key == "snakes" and a <= b:
                raise GameError(f"Snake {i + 1}: the head must be above the tail")
            if key == "ladders" and a >= b:
                raise GameError(f"Ladder {i + 1}: the top must be above the bottom")
            if a == goal:
                raise GameError("The finish square can't have a snake on it")
            if a in starts:
                raise GameError(f"Two snakes or ladders start on square {a}")
            starts.add(a)
            out[key].append({"from": a, "to": b, "color": _colour(it.get("color"), i), "style": _pick(it.get("style"), styles)})
    for it in out["snakes"] + out["ladders"]:
        if it["to"] in starts:
            raise GameError(f"Square {it['to']} ends one snake or ladder and starts another")
    if not _winnable(out, config):
        raise GameError("Players could get stuck on this board. Remove some snakes near each other.")
    return out


def _winnable(board: dict, config: dict | None = None) -> bool:
    """From every square a player can get to, the finish is still reachable with the match's dice."""
    cfg = clean_config(config)
    goal, sides = board["w"] * board["h"], cfg["sides"]
    jump = {it["from"]: it["to"] for it in board["snakes"] + board["ladders"]}

    def moves(at: int) -> set[int]:
        n = dice_count(cfg, goal, at)
        lands = {min(at + d, goal) if cfg["finish"] == "pass" else goal - abs(goal - at - d)
                 for d in range(n, n * sides + 1) if cfg["finish"] != "exact" or at + d <= goal}
        return {jump.get(to, to) for to in lands}

    nexts, seen, todo = {}, {0}, [0]
    while todo:
        at = todo.pop()
        nexts[at] = moves(at) if at != goal else set()
        for n in nexts[at] - seen:
            seen.add(n)
            todo.append(n)
    ok, grew = {goal}, True
    while grew:
        more = {a for a, ns in nexts.items() if a not in ok and ns & ok}
        ok |= more
        grew = bool(more)
    return seen <= ok


def board_id(board: dict) -> str:
    """The same arrangement always has the same id."""
    core = [board["w"], board["h"], board["numbering"], board["corner"],
            sorted((i["from"], i["to"]) for i in board["snakes"] + board["ladders"])]
    return hashlib.sha256(json.dumps(core).encode()).hexdigest()[:10].upper()


def difficulty(board: dict) -> dict:
    """How many rolls one player needs on average, compared with the same board without snakes or ladders."""
    goal = board["w"] * board["h"]
    jump = {it["from"]: it["to"] for it in board["snakes"] + board["ladders"]}
    rng = random.Random(7)
    total = 0
    for _ in range(150):
        at = rolls = 0
        while at != goal and rolls < 600:
            d = rng.randint(1, 6)
            rolls += 1
            if at + d <= goal:
                at = jump.get(at + d, at + d)
        total += rolls
    rolls = total / 150
    ratio = rolls / (goal / 3.5 + 5)
    label = "easy" if ratio < 0.85 else "medium" if ratio < 1.35 else "hard" if ratio < 2.2 else "very hard"
    return {"rolls": round(rolls), "label": label}


def cell(board: dict, n: int) -> tuple[int, int]:
    """Square number -> (column, row), row 0 at the top."""
    w, h = board["w"], board["h"]
    up, along = divmod(n - 1, w)
    if board["numbering"] == "zigzag" and up % 2:
        along = w - 1 - along
    return (along if board["corner"][1] == "l" else w - 1 - along), (h - 1 - up if board["corner"][0] == "b" else up)


def _cross(p, q, r, s) -> bool:
    def turn(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    return turn(p, q, r) * turn(p, q, s) < 0 and turn(r, s, p) * turn(r, s, q) < 0


def _crowded(one, two, gap: float = 0.6) -> bool:
    """Do two pieces run so close together that they are hard to tell apart?"""
    def points(line):
        (ax, ay), (bx, by) = line
        return [(ax + (bx - ax) * t / 8, ay + (by - ay) * t / 8) for t in range(9)]
    near = sum(any((x - u) ** 2 + (y - v) ** 2 < gap * gap for u, v in points(two)) for x, y in points(one))
    return near >= 3


LENGTHS = {"short": (0.08, 0.28), "medium": (0.25, 0.5), "long": (0.45, 0.85), "mixed": None, "random": (0.02, 0.95)}
LEVELS = ("balanced", "easy", "hard", "very hard", "random")
GRADES = ("easy", "medium", "hard", "very hard")
LEVEL_GRADE = {"balanced": "medium", "easy": "easy", "hard": "hard", "very hard": "very hard"}


def random_board(options: dict | None = None) -> dict:
    """A new valid board. The same options and seed always give the same one; `keep` holds locked pieces."""
    o = options if isinstance(options, dict) else {}
    w = _int(o.get("w", 10), MIN_SIDE, MAX_SIDE, "Width")
    h = _int(o.get("h", 10), MIN_SIDE, MAX_SIDE, "Height")
    goal = w * h
    most = goal // 5
    want = {k: _int(o.get(k, 8), 0, most, k.capitalize()) for k in ("snakes", "ladders")}
    level = _pick(o.get("level"), LEVELS)
    no_cross = bool(o.get("no_cross", False))
    seed = o.get("seed")
    if isinstance(seed, bool) or not isinstance(seed, (int, str)) or str(seed).strip() == "":
        seed = random.SystemRandom().randrange(10 ** 9)
    seed = str(seed).strip()[:40]
    look = {k: o.get(k) for k in ("numbering", "corner", "theme")}
    keep = o.get("keep") if isinstance(o.get("keep"), dict) else {}
    base = check_board({"w": w, "h": h, **look, "snakes": keep.get("snakes"), "ladders": keep.get("ladders")})
    rng = random.Random(f"{seed}|{w}x{h}|{want}|{level}|{o.get('snake_len')}|{o.get('ladder_len')}|{no_cross}")

    def span(kind: str) -> tuple[float, float]:
        name = _pick(o.get(f"{kind}_len"), ("mixed", *LENGTHS))
        if name == "mixed":
            name = rng.choice(("short", "medium", "long"))
            if level in ("easy", "hard", "very hard"):     # helpful pieces get long, the others short
                good = (kind == "ladder") == (level == "easy")
                name = rng.choice(("medium", "long") if good else ("short", "short", "medium"))
        return LENGTHS[name]

    best = None
    for attempt in range(20 if no_cross else 60):     # spacing pieces out is slow: settle for the best of a few
        board = json.loads(json.dumps(base))
        starts = {i["from"] for i in board["snakes"] + board["ladders"]}
        ends = {i["to"] for i in board["snakes"] + board["ladders"]}
        lines = [(cell(board, i["from"]), cell(board, i["to"])) for i in board["snakes"] + board["ladders"]]
        order = ["snakes"] * max(0, want["snakes"] - len(board["snakes"])) \
            + ["ladders"] * max(0, want["ladders"] - len(board["ladders"]))
        rng.shuffle(order)
        missed = 0
        for key in order:
            snake = key == "snakes"
            for tries in range(120 if no_cross else 80):
                low, high = span("snake" if snake else "ladder")
                size = max(1, round(goal * rng.uniform(low, high)))
                if snake and level in ("hard", "very hard"):
                    top = round(goal - 1 - (goal * 0.75) * rng.random() ** 1.6)      # more of them near the finish
                else:
                    top = rng.randint(3, goal - 1)
                bottom = top - size
                a, b = (top, bottom) if snake else (bottom, top)
                if bottom < (1 if snake else 2) or (top - 1) // w == (bottom - 1) // w:
                    continue
                if {a, b} & starts or a in ends or b in ends:
                    continue
                line = (cell(board, a), cell(board, b))
                if no_cross and any(_cross(*line, *other) or tries < 30 and _crowded(line, other) for other in lines):
                    continue
                starts.add(a)
                ends.add(b)
                lines.append(line)
                i = len(board[key])
                styles = SNAKE_STYLES if snake else LADDER_STYLES
                board[key].append({"from": a, "to": b, "color": COLOURS[(i + attempt) % len(COLOURS)],
                                   "style": styles[i % len(styles)] if snake else styles[0]})
                break
            else:
                missed += 1
        if not _winnable(board):
            continue
        off = missed * 10 + (0 if level == "random" or attempt > (8 if no_cross else 24) else
                             abs(GRADES.index(difficulty(board)["label"]) - GRADES.index(LEVEL_GRADE[level])))
        if best is None or off < best[0]:
            best = (off, board, missed)
        if not off or attempt > (8 if no_cross else 24) and not missed:
            break
    if best is None:
        raise GameError("Couldn't build a board like that. Try fewer snakes.")
    return {**best[1], "seed": seed, "missed": best[2]}


def _nearest(board: dict, old: list[dict], new: list[dict]) -> list[dict]:
    """`new` reordered so that each old piece is followed by the new one closest to it."""
    def far(a, b):
        (ax, ay), (bx, by) = cell(board, a["from"]), cell(board, b["from"])
        (cx, cy), (dx, dy) = cell(board, a["to"]), cell(board, b["to"])
        return (ax - bx) ** 2 + (ay - by) ** 2 + (cx - dx) ** 2 + (cy - dy) ** 2
    pairs = sorted((far(a, b), i, j) for i, a in enumerate(old) for j, b in enumerate(new))
    got, used, out = set(), set(), [None] * len(old)
    for _, i, j in pairs:
        if i not in got and j not in used:
            got.add(i)
            used.add(j)
            out[i] = new[j]
    return [x for x in out if x is not None] + [b for j, b in enumerate(new) if j not in used]


# ------------------------------------------------------------------ rules
CHOICES = {
    "finish": ("exact", "pass", "bounce"),
    "extra": ("max", "none"),                       # another roll after the dice's highest number (or a double)
    "snake": ("normal", "skip"),                    # skip = also miss the next turn
    "ladder": ("normal", "extra"),
    "win": ("places", "first"),                     # play on for every place, or stop at the first finisher
    "change": ("move", "board"),
    "pawns": ("one", "any"),                        # one pawn at a time (the next starts when one is home), or any                    # on the timer: the pieces move, or a whole new board comes
}
NUMBERS = {"dice": (1, 1, 2), "sides": (6, 4, 12), "minutes": (0, 0, 60), "best_of": (1, 1, 5),
           "shuffle": (0, 0, 600),               # seconds between moves of the snakes and ladders, 0 = never
           "pieces": (1, 1, 4)}                  # pawns each player brings home
SHUFFLE_MIN = 15
SHUFFLE_SECONDS = 2.9                               # how long the move is shown; nobody rolls meanwhile


def clean_config(data: dict | None) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: _pick(data.get(k), allowed) for k, allowed in CHOICES.items()}
    for k, (default, low, high) in NUMBERS.items():
        try:
            cfg[k] = max(low, min(high, int(data.get(k, default))))
        except (TypeError, ValueError, OverflowError):
            cfg[k] = default
    if cfg["sides"] != 6 and cfg["sides"] < 6:
        cfg["sides"] = 4
    cfg["best_of"] |= 1                             # odd, so someone always wins
    if cfg["shuffle"]:
        cfg["shuffle"] = max(SHUFFLE_MIN, cfg["shuffle"])
    cfg["three_cancel"] = bool(data.get("three_cancel", True))
    themes = data.get("themes")
    themes = [t for t in THEMES if isinstance(themes, list) and t in themes]
    cfg["themes"] = themes if len(themes) >= 2 else list(THEMES)     # the boards a "board" change goes through
    return cfg


def dice_count(cfg: dict, goal: int, at: int) -> int:
    """Two dice can't make 1, so close to an exact finish you roll only one."""
    return 1 if cfg["finish"] == "exact" and goal - at <= cfg["sides"] else cfg["dice"]


class SnakesGame(TurnGame):
    def __init__(self, players, rules=None, teams=False, rng=None, config: dict | None = None, board: dict | None = None,
                 boards: list | None = None):
        super().__init__(players, rules, False, rng)
        self.config = clean_config(config)
        self.board = check_board(board or CLASSIC, self.config)
        # boards a "board" change goes round, starting board first; only one means random new boards
        same = [check_board(b, self.config) for b in (boards or [])[:8]]
        self.rotation = [self.board] + [b for b in same if (b["w"], b["h"]) == (self.board["w"], self.board["h"])]
        self.rot_index = 0
        self.goal = self.board["w"] * self.board["h"]
        self.snakes = {i["from"]: i["to"] for i in self.board["snakes"]}
        self.ladders = {i["from"]: i["to"] for i in self.board["ladders"]}
        self.pieces = {c: [0] * self.config["pieces"] for c in self.order}     # each pawn's square
        for c in self.order:
            self.players[c].score = 0
        self.dice: int | None = None
        self.faces: list[int] = []
        self.again = False                          # the roll waiting for a pawn to be picked gives another roll
        self.run_of_sixes = 0
        self.skip: set[str] = set()
        self.wins = {c: 0 for c in self.order}
        self.round = 1
        self.finished: list[str] = []               # this round's finishers
        self.ends_at = time.time() + self.config["minutes"] * 60 if self.config["minutes"] else None
        every = self.config["shuffle"]
        self.shuffle_at = time.time() + every if every else None

    # ------------------------------------------------------------ the board changes
    def shuffle_due(self, now: float | None = None) -> bool:
        return bool(self.shuffle_at) and not self.over and (now or time.time()) >= self.shuffle_at

    def shuffle(self) -> bool:
        """Moves every snake and ladder somewhere new, or brings a whole new board ("change": "board").
        Each piece keeps its colour and look and goes to the new place nearest its old one, so it glides
        a short way; pieces never cross and nobody is left standing on a snake or ladder."""
        old = self.board
        self.shuffle_at = time.time() + SHUFFLE_SECONDS + self.config["shuffle"]
        whole = self.config["change"] == "board"
        theme = old.get("theme")
        if whole:
            themes = self.config["themes"]
            theme = themes[(themes.index(theme) + 1) % len(themes)] if theme in themes else themes[0]
        standing = {n for squares in self.pieces.values() for n in squares}
        board = None
        if whole and len(self.rotation) > 1:       # the players' own boards, in turn
            self.rot_index = (self.rot_index + 1) % len(self.rotation)
            board = json.loads(json.dumps(self.rotation[self.rot_index]))
            for key in ("snakes", "ladders"):
                board[key] = _nearest(old, old[key], board[key])
            self._set_board(board, old)
            return True
        for _ in range(8):
            try:
                new = random_board({"w": old["w"], "h": old["h"], "snakes": len(old["snakes"]), "ladders": len(old["ladders"]),
                                    "numbering": old.get("numbering"), "corner": old.get("corner"), "theme": theme,
                                    "no_cross": True, "level": "random" if whole else "balanced",
                                    "seed": self.rng.randrange(10 ** 9)})
            except GameError:
                continue
            if len(new["snakes"]) != len(old["snakes"]) or len(new["ladders"]) != len(old["ladders"]):
                continue
            board = new
            if not standing & {i["from"] for i in new["snakes"] + new["ladders"]}:
                break
        if board is None:
            return False                            # try again next time
        for key in ("snakes", "ladders"):
            board[key] = _nearest(old, old[key], board[key])
            for mine, was in zip(board[key], old[key]):
                if whole:
                    mine.update(style=was["style"] if key == "ladders" and theme == old.get("theme") else mine["style"])
                else:
                    mine.update(color=was["color"], style=was["style"])
        self._set_board({k: v for k, v in {**old, **board}.items() if k not in ("seed", "missed")}, old)
        return True

    def _set_board(self, board: dict, old: dict) -> None:
        self.board = board
        self.snakes = {i["from"]: i["to"] for i in board["snakes"]}
        self.ladders = {i["from"]: i["to"] for i in board["ladders"]}
        self.version += 1
        self.last = {"type": "shuffle", "old": old, "board": board, "change": self.config["change"]}

    # ------------------------------------------------------------ pawns
    def out(self, color: str) -> bool:
        return super().out(color) or color in self.finished

    def _sync(self, c: str) -> None:
        """A player's score: their square, or with several pawns all their squares added up."""
        self.players[c].score = sum(self.pieces[c])

    def _outcome(self, start: int, d: int) -> dict | None:
        """Where a pawn on `start` ends up after `d`; None when it can't move (needs an exact roll)."""
        if start >= self.goal:
            return None
        land, bounce = start + d, False
        if land > self.goal:
            if self.config["finish"] == "pass":
                land = self.goal
            elif self.config["finish"] == "bounce":
                land, bounce = self.goal - (land - self.goal), True
            else:
                return None
        to, via = land, None
        if land in self.ladders:
            to, via = self.ladders[land], "ladder"
        elif land in self.snakes:
            to, via = self.snakes[land], "snake"
        return {"land": land, "to": to, "via": via, "bounce": bounce}

    def move_options(self) -> list[int]:
        """The pawns the player may move with the waiting roll."""
        if self.phase != "move" or self.dice is None:
            return []
        return self._movable(self.current, self.dice)

    def _movable(self, c: str, d: int) -> list[int]:
        mine = self.pieces[c]
        if self.config["pawns"] == "one":         # the next pawn starts only when the one before is home
            mine = mine[:next((i + 1 for i, n in enumerate(mine) if n < self.goal), len(mine))]
        return [i for i, n in enumerate(mine) if self._outcome(n, d)]

    def roll(self, value: int | None = None) -> int:
        """Rolls. With one pawn, or when every pawn would do the same, it moves at once; otherwise the player picks."""
        if self.phase != "roll":
            raise GameError("You can't roll now")
        cfg, c = self.config, self.current
        mine = self.pieces[c]
        out = [i for i, n in enumerate(mine) if n < self.goal]
        lead = min((mine[i] for i in out), default=self.goal) if cfg["pawns"] == "any" else (mine[out[0]] if out else self.goal)
        sides = cfg["sides"]
        faces = [self.rng.randint(1, sides) for _ in range(dice_count(cfg, self.goal, lead))]
        if value and 1 <= value <= sides * len(faces):
            faces = [value] if len(faces) == 1 else [value // 2, value - value // 2]
        d = sum(faces)
        self.dice, self.faces = d, faces
        self.version += 1
        special = faces == [sides] if len(faces) == 1 else faces[0] == faces[1]
        self.run_of_sixes = self.run_of_sixes + 1 if special else 0
        idx = out[0] if cfg["pawns"] == "one" and out else mine.index(lead) if lead in mine else 0
        self.last = {"type": "step", "color": c, "dice": d, "faces": faces, "piece": idx, "from": lead, "land": lead,
                     "to": lead, "via": None}
        again = special and cfg["extra"] == "max"
        if again and cfg["three_cancel"] and self.run_of_sixes >= 3:
            self.last["cancelled"] = True
            self._end_turn(False)
            return d
        movable = self._movable(c, d)
        if len({mine[i] for i in movable}) > 1:
            self.phase, self.again = "move", again
            self.last = {"type": "pick", "color": c, "dice": d, "faces": faces, "options": movable}
            return d
        self._play(movable[0] if movable else idx, d, again)
        return d

    def move(self, idx) -> dict:
        """Moves the picked pawn with the waiting roll."""
        if self.phase != "move":
            raise GameError("Roll first")
        if isinstance(idx, bool) or not isinstance(idx, int) or idx not in self.move_options():
            raise GameError("That pawn can't move")
        self.version += 1
        self.last = {"type": "step", "color": self.current, "dice": self.dice, "faces": self.faces, "picked": True}
        self.phase = "roll"
        self._play(idx, self.dice, self.again)
        return self.last

    def auto_move(self) -> dict:
        """For the computer and for a player out of time: finish, climb, or take the biggest step; never a snake if avoidable."""
        mine, d = self.pieces[self.current], self.dice

        def value(i):
            o = self._outcome(mine[i], d)
            return o["to"] == self.goal, o["via"] != "snake", o["to"] - mine[i], -mine[i]
        return self.move(max(self.move_options(), key=value))

    def _play(self, idx: int, d: int, again: bool) -> None:
        cfg, c = self.config, self.current
        start = self.pieces[c][idx]
        last = self.last
        last.update({"piece": idx, "from": start, "land": start, "to": start, "via": None})
        o = self._outcome(start, d)
        if o is None:
            last["stuck"] = True
        else:
            if o["bounce"]:
                last["bounce"] = True
            if o["via"] == "ladder":
                again = again or cfg["ladder"] == "extra"
            elif o["via"] == "snake" and cfg["snake"] == "skip":
                self.skip.add(c)
                last["skip"], again = True, False
            self.pieces[c][idx] = o["to"]
            self._sync(c)
            last.update(land=o["land"], to=o["to"], via=o["via"])
            if o["to"] == self.goal:
                last["home"] = True
                if all(n == self.goal for n in self.pieces[c]):
                    last["finished"] = c
                    self._home(c)
                    return
        self._end_turn(again)

    def _end_turn(self, again: bool) -> None:
        self.phase = "roll"
        if self.ends_at and time.time() >= self.ends_at:
            self._finish_by_position()
        elif not again:
            self._next_turn()

    def _home(self, c: str) -> None:
        self.finished.append(c)
        playing = [p for p in self.order if not self.out(p)]
        if self.config["best_of"] > 1:              # a round ends with its first finisher
            self.wins[c] += 1
            if self.wins[c] > self.config["best_of"] // 2 or not playing:
                self._finish_by_position()
                return
            self.last["round"] = {"n": self.round, "winner": c, "wins": dict(self.wins)}
            self.round += 1
            self.finished = []
            self.skip.clear()
            for p in self.order:
                self.pieces[p] = [0] * self.config["pieces"]
                self._sync(p)
            self._next_turn()
        elif self.config["win"] == "first" or len(playing) <= 1:
            self._finish_by_position()
        else:
            self._next_turn()

    def _finish_by_position(self) -> None:
        """Everybody's place: round wins, then who finished first, then who is furthest."""
        def key(c: str):
            at = self.finished.index(c) if c in self.finished else 99
            return -self.wins[c], at, -self.players[c].score
        for c in sorted((c for c in self.order if not self.players[c].left), key=key) + self.forfeited[::-1]:
            self._rank(c)
        self.phase = "done"

    def _check_over(self) -> bool:
        if len([c for c in self.order if not self.out(c)]) > 1:
            return False
        self._finish_by_position()
        return True

    def _next_turn(self) -> None:
        self.run_of_sixes = 0
        for _ in range(len(self.order) * 2):
            super()._next_turn()
            if self.current not in self.skip:
                return
            self.skip.discard(self.current)         # sits this one out

    def anim_seconds(self) -> float:
        last = self.last or {}
        if last.get("type") == "shuffle":
            return SHUFFLE_SECONDS
        if last.get("type") == "pick":
            return 0.9
        if last.get("type") != "step":
            return 0.5
        steps = last["dice"] if last["land"] != last["from"] or last.get("bounce") else 0
        return (0.35 if last.get("picked") else 0.95) + steps * 0.19 + (1.15 if last["via"] else 0) + (3 if last.get("round") else 0)

    def to_dict(self) -> dict:
        return {**super().to_dict(), "dice": self.dice, "faces": self.faces, "board": self.board, "config": self.config,
                "goal": self.goal, "wins": self.wins, "finished": self.finished, "round": self.round, "skip": sorted(self.skip),
                "pieces": self.pieces, "options": self.move_options(),
                "ends_at": int(self.ends_at * 1000) if self.ends_at else None,
                "shuffle_at": int(self.shuffle_at * 1000) if self.shuffle_at else None}
