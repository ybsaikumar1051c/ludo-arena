"""Three Men's Morris (also called Nine Holes or Three Stones) for two players.

Nine points on a 3x3 board, numbered 0..8 left to right, top to bottom. Each player has three pieces.
They take turns placing them; once all six are down, a turn moves one of your pieces along a line to an
empty point next to it ("anywhere" lets it jump to any empty point). Three of yours in a line wins.
"""
from __future__ import annotations

import functools
import random

from .game import GameError, Player, Rules
from .turngame import TurnGame

POINTS = 9
PIECES = 3
# the drawn lines: the edges of the square, the two middle lines and the two diagonals
NEIGHBOURS = {
    0: (1, 3, 4), 1: (0, 2, 4), 2: (1, 5, 4),
    3: (0, 6, 4), 4: (0, 1, 2, 3, 5, 6, 7, 8), 5: (2, 8, 4),
    6: (3, 7, 4), 7: (6, 8, 4), 8: (7, 5, 4),
}
STRAIGHT = ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8))
DIAGONAL = ((0, 4, 8), (2, 4, 6))

CHOICES = {
    "moves": ("adjacent", "anywhere"),          # along a line to the next point, or to any empty point
    "lines": ("all", "straight"),               # do the diagonals count as a line of three?
    "centre": ("open", "closed"),               # closed: the very first piece may not go in the middle
    "bots": ("medium", "easy", "hard"),
}
NUMBERS = {"best_of": (1, 1, 5), "limit": (40, 10, 200)}   # moves without a winner before it's a draw


def clean_config(data: dict | None) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if data.get(k) in allowed else allowed[0] for k, allowed in CHOICES.items()}
    for k, (default, low, high) in NUMBERS.items():
        try:
            cfg[k] = max(low, min(high, int(data.get(k, default))))
        except (TypeError, ValueError, OverflowError):
            cfg[k] = default
    cfg["best_of"] |= 1                         # odd, so someone wins the match
    return cfg


def lines(cfg: dict) -> tuple:
    return STRAIGHT + DIAGONAL if cfg["lines"] == "all" else STRAIGHT


def line_of(board: tuple, who: int, cfg: dict) -> tuple | None:
    return next((l for l in lines(cfg) if all(board[i] == who for i in l)), None)


def legal(board: tuple, who: int, placed: int, cfg: dict, first: bool) -> list[tuple[int | None, int]]:
    """Every (from, to) for player `who` (0 or 1); from is None while placing."""
    empty = [i for i in range(POINTS) if board[i] is None]
    if placed < PIECES:
        return [(None, i) for i in empty if not (first and i == 4 and cfg["centre"] == "closed")]
    mine = [i for i in range(POINTS) if board[i] == who]
    if cfg["moves"] == "anywhere":
        return [(a, b) for a in mine for b in empty]
    return [(a, b) for a in mine for b in NEIGHBOURS[a] if board[b] is None]


@functools.lru_cache(maxsize=8)
def _scorer(moves: str, kind: str):
    """How good a position is for the player to move, looking `d` moves ahead. Kept between turns: positions repeat."""
    cfg = {"moves": moves, "lines": kind, "centre": "open"}

    @functools.lru_cache(maxsize=400_000)
    def score(b: tuple, me: int, pl: tuple, d: int) -> int:
        if line_of(b, 1 - me, cfg):
            return -100 - d                         # the one who just moved has won: sooner is worse for me
        options = legal(b, me, pl[me], cfg, False)
        if d == 0 or not options:
            return 0
        best = -1000
        for a, t in options:
            nb = list(b)
            if a is not None:
                nb[a] = None
            nb[t] = me
            npl = (pl[0] + (me == 0 and a is None), pl[1] + (me == 1 and a is None))
            best = max(best, -score(tuple(nb), 1 - me, npl, d - 1))
        return best
    return score


def best_move(board: tuple, who: int, placed: tuple, cfg: dict, first: bool, skill: str, rng: random.Random):
    """The computer's choice. Hard looks far ahead and never misses a win; easy mostly plays at random."""
    moves = legal(board, who, placed[who], cfg, first)
    if not moves:
        return None
    if skill == "easy" and rng.random() < 0.65 or skill == "medium" and rng.random() < 0.2:
        return rng.choice(moves)
    depth = {"easy": 1, "medium": 3, "hard": 8}[skill]
    score = _scorer(cfg["moves"], cfg["lines"])
    rated = []
    for a, t in moves:
        nb = list(board)
        if a is not None:
            nb[a] = None
        nb[t] = who
        npl = (placed[0] + (who == 0 and a is None), placed[1] + (who == 1 and a is None))
        rated.append((-score(tuple(nb), 1 - who, npl, depth), rng.random(), (a, t)))
    return max(rated)[2]


class MorrisGame(TurnGame):
    first_phase = "play"

    def __init__(self, players: list[Player], rules: Rules | None = None, teams: bool = False,
                 rng: random.Random | None = None, config: dict | None = None):
        if len(players) != 2:
            raise GameError("Three Men's Morris is for two players")
        super().__init__(players, rules, False, rng)
        self.config = clean_config(config)
        self.wins = {c: 0 for c in self.order}
        self.round = 1
        self.starter = 0
        self.draw = False
        self._new_round()

    def _new_round(self) -> None:
        self.board: list[str | None] = [None] * POINTS
        self.placed = {c: 0 for c in self.order}
        self.moves = 0                              # moves since everything was placed
        self.line: tuple | None = None
        self.turn_idx = self.starter

    def _side(self, color: str) -> int:
        return self.order.index(color)

    def _view(self) -> tuple:
        return tuple(None if v is None else self._side(v) for v in self.board)

    def legal(self) -> list[tuple[int | None, int]]:
        c = self.current
        return legal(self._view(), self._side(c), self.placed[c], self.config, not any(self.board))

    def play(self, to, frm=None) -> dict:
        """Place a piece on `to`, or move the piece on `frm` there."""
        if self.over or self.phase != "play":
            raise GameError("You can't move now")
        try:
            to = int(to)
            frm = None if frm is None else int(frm)
        except (TypeError, ValueError):
            raise GameError("Unknown point") from None
        if (frm, to) not in self.legal():
            if self.placed[self.current] < PIECES:
                raise GameError("Place your piece on an empty point")
            raise GameError("Move one of your pieces along a line to an empty point next to it"
                            if self.config["moves"] == "adjacent" else "Move one of your pieces to an empty point")
        c = self.current
        if frm is None:
            self.placed[c] += 1
        else:
            self.board[frm] = None
            self.moves += 1
        self.board[to] = c
        self.version += 1
        last = self.last = {"type": "place" if frm is None else "slide", "color": c, "from": frm, "to": to}
        line = line_of(self._view(), self._side(c), self.config)
        if line:
            self.line = line
            last["line"] = list(line)
            self._won_round(c)
        elif self.moves >= self.config["limit"]:
            last["draw"] = True
            self._drawn_round()
        else:
            self._next_turn()
            if not self.legal():                    # boxed in: the turn passes
                self.last["blocked"] = self.current
                self._next_turn()
                if not self.legal():
                    last["draw"] = True
                    self._drawn_round()
        return last

    def _won_round(self, c: str) -> None:
        self.wins[c] += 1
        if self.wins[c] > self.config["best_of"] // 2:
            self._finish()
            return
        self.last["round"] = {"n": self.round, "winner": c, "wins": dict(self.wins)}
        self._next_round()

    def _drawn_round(self) -> None:
        if self.config["best_of"] == 1:
            self.draw = True
            self._finish()
            return
        self.last["round"] = {"n": self.round, "winner": None, "wins": dict(self.wins)}
        self._next_round()

    def _next_round(self) -> None:
        self.round += 1
        self.starter = 1 - self.starter             # the other player starts the next round
        self._new_round()

    def _finish(self) -> None:
        live = [c for c in self.order if not self.players[c].left]
        live.sort(key=lambda c: -self.wins[c])
        for c in live + self.forfeited[::-1]:
            self._rank(c)
        self.phase = "done"

    def auto_move(self, skill: str | None = None) -> dict:
        """Played by the computer, or for a player whose time ran out."""
        c = self.current
        view = self._view()
        pick = best_move(view, self._side(c), (self.placed[self.order[0]], self.placed[self.order[1]]),
                         self.config, not any(self.board), skill or self.config["bots"], self.rng)
        if pick is None:
            raise GameError("No move")
        return self.play(pick[1], pick[0])

    def anim_seconds(self) -> float:
        last = self.last or {}
        extra = 1.6 if last.get("line") or last.get("draw") else 0
        return 0.55 + extra + (2.2 if last.get("round") else 0)

    def to_dict(self) -> dict:
        return {**super().to_dict(), "board": self.board, "placed": self.placed, "config": self.config, "moves": self.moves,
                "line": list(self.line) if self.line else None, "wins": self.wins, "round": self.round, "draw": self.draw}
