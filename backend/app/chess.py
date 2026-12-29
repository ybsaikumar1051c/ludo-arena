"""Chess for two players: full rules, clocks, matches and a computer opponent.

The board is a 120-square mailbox (10 wide, 12 tall) so a step off the edge lands on a border square
instead of wrapping. a1 is square 21, h1 is 28, a8 is 91. Pieces are small ints, white positive and
black negative: pawn 1, knight 2, bishop 3, rook 4, queen 5, king 6. Moves are tuples
(from, to, promo, flag) where flag is 0 normal, 1 double pawn push, 2 en passant, 3 castling.
"""
from __future__ import annotations

import random
import time

from .game import GameError, Player, Rules
from .turngame import TurnGame

OFF = 7
P, N, B, R, Q, K = 1, 2, 3, 4, 5, 6
LETTER = {P: "P", N: "N", B: "B", R: "R", Q: "Q", K: "K"}
PROMO = {"q": Q, "r": R, "b": B, "n": N}
FILES = "abcdefgh"
SQUARES = [21 + f + 10 * r for r in range(8) for f in range(8)]
KNIGHT = (-21, -19, -12, -8, 8, 12, 19, 21)
KING = (-11, -10, -9, -1, 1, 9, 10, 11)
DIAG = (-11, -9, 9, 11)
ORTH = (-10, -1, 1, 10)
SLIDES = {B: DIAG, R: ORTH, Q: DIAG + ORTH}
WK, WQ, BK, BQ = 1, 2, 4, 8
CR = [15] * 120
CR[25] &= ~(WK | WQ); CR[28] &= ~WK; CR[21] &= ~WQ
CR[95] &= ~(BK | BQ); CR[98] &= ~BK; CR[91] &= ~BQ
START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


def name(sq: int) -> str:
    return FILES[sq % 10 - 1] + str(sq // 10 - 1)


def parse(s) -> int:
    if not isinstance(s, str) or len(s) != 2 or s[0] not in FILES or s[1] not in "12345678":
        raise GameError("Unknown square")
    return 21 + FILES.index(s[0]) + 10 * (int(s[1]) - 1)


# ------------------------------------------------------------------ evaluation tables (rank 8 first)
VALUE = {P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0}
TABLES = {
    P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
        0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
        -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
        -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
        0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
        20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
}
PSQ: list = [None] * 13          # PSQ[signed piece][square] = score from White's side; negative pieces wrap around
for _p in range(1, 7):
    PSQ[_p], PSQ[-_p] = [0] * 120, [0] * 120
    for _sq in SQUARES:
        _r, _f = _sq // 10 - 2, _sq % 10 - 1
        PSQ[_p][_sq] = VALUE[_p] + TABLES[_p][(7 - _r) * 8 + _f]
        PSQ[-_p][_sq] = -(VALUE[_p] + TABLES[_p][_r * 8 + _f])
PSQ[0] = [0] * 120
MATE = 100_000


class Position:
    def __init__(self, fen: str = START):
        self.b = [OFF] * 120
        rows, side, castle, ep, *rest = fen.split()
        for r, row in enumerate(rows.split("/")):
            f = 0
            for ch in row:
                if ch.isdigit():
                    f += int(ch)
                    continue
                p = "pnbrqk".index(ch.lower()) + 1
                self.b[21 + f + 10 * (7 - r)] = p if ch.isupper() else -p
                f += 1
        for sq in SQUARES:
            if self.b[sq] == OFF:
                self.b[sq] = 0
        self.side = 1 if side == "w" else -1
        self.castle = sum(bit for ch, bit in zip("KQkq", (WK, WQ, BK, BQ)) if ch in castle)
        self.ep = parse(ep) if ep != "-" else 0
        self.half = int(rest[0]) if rest else 0
        self.kings = {1: self.b.index(K), -1: self.b.index(-K)}
        self.score = sum(PSQ[self.b[sq]][sq] for sq in SQUARES)
        self.stack: list = []

    def copy(self) -> "Position":
        c = Position.__new__(Position)
        c.b, c.side, c.castle, c.ep, c.half = self.b[:], self.side, self.castle, self.ep, self.half
        c.kings, c.score, c.stack = dict(self.kings), self.score, []
        return c

    def attacked(self, sq: int, by: int) -> bool:
        b = self.b
        if by == 1:
            if b[sq - 9] == 1 or b[sq - 11] == 1:
                return True
        elif b[sq + 9] == -1 or b[sq + 11] == -1:
            return True
        kn, kg = N * by, K * by
        for d in KNIGHT:
            if b[sq + d] == kn:
                return True
        for d in KING:
            if b[sq + d] == kg:
                return True
        bq, rq, qq = B * by, R * by, Q * by
        for d in DIAG:
            t = sq + d
            while b[t] == 0:
                t += d
            if b[t] == bq or b[t] == qq:
                return True
        for d in ORTH:
            t = sq + d
            while b[t] == 0:
                t += d
            if b[t] == rq or b[t] == qq:
                return True
        return False

    def in_check(self, side: int | None = None) -> bool:
        s = side or self.side
        return self.attacked(self.kings[s], -s)

    def pseudo(self, captures: bool = False) -> list:
        b, s, out = self.b, self.side, []
        add = out.append
        for sq in SQUARES:
            p = b[sq] * s
            if p <= 0 or p == OFF:
                continue
            if p == P:
                fwd = 10 * s
                last = (sq + fwd) // 10 == (9 if s == 1 else 2)
                for t in (sq + fwd - 1, sq + fwd + 1):
                    x = b[t]
                    if x != OFF and x * s < 0:
                        if last:
                            for pr in (Q, N, R, B):
                                add((sq, t, pr, 0))
                        else:
                            add((sq, t, 0, 0))
                    elif t == self.ep and self.ep:
                        add((sq, t, 0, 2))
                t = sq + fwd
                if b[t] == 0:
                    if last:
                        for pr in (Q, N, R, B):
                            add((sq, t, pr, 0))
                    elif not captures:
                        add((sq, t, 0, 0))
                        if sq // 10 == (3 if s == 1 else 8) and b[t + fwd] == 0:
                            add((sq, t + fwd, 0, 1))
            elif p == N or p == K:
                for d in KNIGHT if p == N else KING:
                    t = sq + d
                    x = b[t]
                    if x == OFF:
                        continue
                    if x * s < 0 or (x == 0 and not captures):
                        add((sq, t, 0, 0))
            else:
                for d in SLIDES[p]:
                    t = sq + d
                    while True:
                        x = b[t]
                        if x == OFF:
                            break
                        if x == 0:
                            if not captures:
                                add((sq, t, 0, 0))
                        else:
                            if x * s < 0:
                                add((sq, t, 0, 0))
                            break
                        t += d
        if not captures:
            self._castles(add)
        return out

    def _castles(self, add) -> None:
        b, s, c = self.b, self.side, self.castle
        k = 25 if s == 1 else 95
        kbit, qbit = (WK, WQ) if s == 1 else (BK, BQ)
        if not c & (kbit | qbit) or b[k] != K * s or self.attacked(k, -s):
            return
        if c & kbit and b[k + 1] == 0 and b[k + 2] == 0 and b[k + 3] == R * s \
                and not self.attacked(k + 1, -s) and not self.attacked(k + 2, -s):
            add((k, k + 2, 0, 3))
        if c & qbit and b[k - 1] == 0 and b[k - 2] == 0 and b[k - 3] == 0 and b[k - 4] == R * s \
                and not self.attacked(k - 1, -s) and not self.attacked(k - 2, -s):
            add((k, k - 2, 0, 3))

    def make(self, m) -> None:
        frm, to, promo, flag = m
        b, s = self.b, self.side
        p, cap = b[frm], b[to]
        self.stack.append((m, cap, self.castle, self.ep, self.half, self.score))
        sc = self.score - PSQ[p][frm] - PSQ[cap][to]
        if flag == 2:
            cs = to - 10 * s
            sc -= PSQ[-s][cs]
            b[cs] = 0
        np = promo * s if promo else p
        b[to], b[frm] = np, 0
        sc += PSQ[np][to]
        if flag == 3:
            rf, rt = (to + 1, to - 1) if to > frm else (to - 2, to + 1)
            r = b[rf]
            b[rt], b[rf] = r, 0
            sc += PSQ[r][rt] - PSQ[r][rf]
        if p == K * s:
            self.kings[s] = to
        self.castle &= CR[frm] & CR[to]
        self.ep = frm + 10 * s if flag == 1 else 0
        self.half = 0 if (p == s or cap) else self.half + 1
        self.side, self.score = -s, sc

    def unmake(self) -> None:
        m, cap, self.castle, self.ep, self.half, self.score = self.stack.pop()
        frm, to, promo, flag = m
        b = self.b
        s = self.side = -self.side
        p = s if promo else b[to]
        b[frm], b[to] = p, cap
        if flag == 2:
            b[to - 10 * s] = -s
        elif flag == 3:
            rf, rt = (to + 1, to - 1) if to > frm else (to - 2, to + 1)
            b[rf], b[rt] = b[rt], 0
        if p == K * s:
            self.kings[s] = frm

    def legal(self) -> list:
        out = []
        for m in self.pseudo():
            self.make(m)
            if not self.attacked(self.kings[-self.side], self.side):
                out.append(m)
            self.unmake()
        return out

    def key(self) -> tuple:
        """What makes two positions the same for repetition: en passant only when it can really be taken."""
        ep = 0
        if self.ep and any(mv[3] == 2 for mv in self.legal()):
            ep = self.ep
        return (tuple(self.b), self.side, self.castle, ep)

    def insufficient(self) -> bool:
        minors = []
        for sq in SQUARES:
            p = abs(self.b[sq])
            if p in (P, R, Q):
                return False
            if p in (N, B):
                minors.append((p, (sq // 10 + sq % 10) % 2))
        if len(minors) <= 1:
            return True
        return all(p == B for p, _ in minors) and len({c for _, c in minors}) == 1

    def only_king(self, side: int) -> bool:
        """This side could never give mate (a lone king, or king and one minor piece)."""
        pieces = [abs(self.b[sq]) for sq in SQUARES if self.b[sq] * side > 0 and self.b[sq] != OFF]
        return all(p in (N, B, K) for p in pieces) and len(pieces) <= 2

    def perft(self, depth: int) -> int:
        if depth == 0:
            return 1
        n = 0
        for m in self.legal():
            self.make(m)
            n += self.perft(depth - 1) if depth > 1 else 1
            self.unmake()
        return n

    def san(self, m, legal: list) -> str:
        frm, to, promo, flag = m
        p = abs(self.b[frm])
        if flag == 3:
            s = "O-O" if to > frm else "O-O-O"
        elif p == P:
            s = (FILES[frm % 10 - 1] + "x" if frm % 10 != to % 10 else "") + name(to) + ("=" + LETTER[promo] if promo else "")
        else:
            others = [o[0] for o in legal if o[1] == to and o[0] != frm and abs(self.b[o[0]]) == p]
            dis = ""
            if others:
                if all(o % 10 != frm % 10 for o in others):
                    dis = FILES[frm % 10 - 1]
                elif all(o // 10 != frm // 10 for o in others):
                    dis = str(frm // 10 - 1)
                else:
                    dis = name(frm)
            s = LETTER[p] + dis + ("x" if self.b[to] else "") + name(to)
        self.make(m)
        if self.in_check():
            s += "#" if not self.legal() else "+"
        self.unmake()
        return s


# ------------------------------------------------------------------ the computer
class _Timeout(Exception):
    pass


def _victim(pos: Position, m) -> int:
    if m[3] == 2:
        return 100
    return VALUE.get(abs(pos.b[m[1]]), 0)


class Searcher:
    def __init__(self, pos: Position, limit: float, rng: random.Random):
        self.pos, self.deadline, self.rng = pos, time.monotonic() + limit, rng
        self.nodes = 0
        self.killers: dict = {}

    def tick(self) -> None:
        self.nodes += 1
        if self.nodes & 1023 == 0 and time.monotonic() > self.deadline:
            raise _Timeout

    def order(self, moves: list, ply: int, first=None) -> list:
        pos, kill = self.pos, self.killers.get(ply, ())

        def rank(m):
            if m == first:
                return 1_000_000
            v = _victim(pos, m)
            if v or m[2]:
                return 10_000 + v * 10 - VALUE[abs(pos.b[m[0]])] // 10 + (VALUE[m[2]] if m[2] else 0)
            return 5_000 if m in kill else 0
        return sorted(moves, key=rank, reverse=True)

    def qs(self, alpha: int, beta: int, depth: int = 0) -> int:
        self.tick()
        pos = self.pos
        stand = pos.score * pos.side
        if stand >= beta:
            return stand
        if stand > alpha:
            alpha = stand
        if depth > 6:
            return stand
        for m in self.order(pos.pseudo(True), 99):
            pos.make(m)
            if pos.attacked(pos.kings[-pos.side], pos.side):
                pos.unmake()
                continue
            v = -self.qs(-beta, -alpha, depth + 1)
            pos.unmake()
            if v >= beta:
                return v
            if v > alpha:
                alpha = v
        return alpha

    def search(self, depth: int, alpha: int, beta: int, ply: int) -> int:
        pos = self.pos
        check = pos.in_check()
        if check and ply < 8:
            depth += 1
        if depth <= 0:
            return self.qs(alpha, beta)
        self.tick()
        if pos.half >= 100:
            return 0
        best, legal = -MATE, 0
        for m in self.order(pos.pseudo(), ply):
            pos.make(m)
            if pos.attacked(pos.kings[-pos.side], pos.side):
                pos.unmake()
                continue
            legal += 1
            v = -self.search(depth - 1, -beta, -alpha, ply + 1)
            pos.unmake()
            if v > best:
                best = v
            if v > alpha:
                alpha = v
            if alpha >= beta:
                if not pos.b[m[1]] and not m[2]:
                    k = self.killers.setdefault(ply, [])
                    if m not in k:
                        k.insert(0, m)
                        del k[2:]
                break
        if not legal:
            return -MATE + ply if check else 0
        return best

    def root(self, moves: list, depth: int, seen: dict, noise: int) -> list:
        """Every root move with its score at this depth, best first."""
        pos, out = self.pos, []
        alpha = -MATE - 1
        for m in moves:
            pos.make(m)
            if seen.get(pos.key(), 0) >= 2:
                v = 0                                   # a third repetition: a draw
            elif noise:                                 # easy: no pruning, every move gets a true score
                v = -self.search(depth - 1, -MATE - 1, MATE + 1, 1)
            else:
                v = -self.search(depth - 1, -MATE - 1, -alpha, 1)
            pos.unmake()
            if v > alpha:
                alpha = v
            out.append((v + (self.rng.randint(-noise, noise) if noise else 0), m))
        out.sort(key=lambda x: x[0], reverse=True)
        return out


def choose(pos: Position, skill: str, rng: random.Random, seen: dict | None = None):
    pos = pos.copy()
    moves = pos.legal()
    if not moves:
        return None
    if len(moves) == 1:
        return moves[0]
    seen = seen or {}
    if skill == "easy":
        if rng.random() < 0.3:
            return rng.choice(moves)
        s = Searcher(pos, 0.6, rng)
        try:
            return s.root(s.order(moves, 0), 1, seen, 90)[0][1]
        except _Timeout:
            return rng.choice(moves)
    limit, top, noise = (0.9, 3, 15) if skill == "medium" else (1.2, 5, 0)
    s = Searcher(pos, limit, rng)
    best, ordered = None, s.order(moves, 0)
    for depth in range(1, top + 1):
        try:
            scored = s.root(ordered, depth, seen, 0)
        except _Timeout:
            pos.stack.clear()
            break
        if noise:
            scored = sorted(((v + rng.randint(-noise, noise), m) for v, m in scored), key=lambda x: x[0], reverse=True)
        best = scored[0][1]
        ordered = [m for _, m in scored]
        if scored[0][0] >= MATE - 50:
            break
    return best or ordered[0]


# ------------------------------------------------------------------ the game
CHOICES = {
    "bots": ("medium", "easy", "hard"),
    "color": ("white", "black", "random"),
}
NUMBERS = {"clock": (0, (0, 1, 3, 5, 10, 15, 30)), "increment": (0, (0, 2, 3, 5, 10)), "best_of": (1, (1, 3, 5))}


def clean_config(data: dict | None) -> dict:
    data = data if isinstance(data, dict) else {}
    cfg = {k: data[k] if data.get(k) in allowed else allowed[0] for k, allowed in CHOICES.items()}
    for k, (default, allowed) in NUMBERS.items():
        try:
            v = int(data.get(k, default))
        except (TypeError, ValueError, OverflowError):
            v = default
        cfg[k] = v if v in allowed else default
    if not cfg["clock"]:
        cfg["increment"] = 0
    return cfg


def now_ms() -> int:
    return int(time.time() * 1000)


class ChessGame(TurnGame):
    first_phase = "turn"

    def __init__(self, players: list[Player], rules: Rules | None = None, teams: bool = False,
                 rng: random.Random | None = None, config: dict | None = None, clock=None):
        if len(players) != 2:
            raise GameError("Chess is for two players")
        super().__init__(players, rules, False, rng)
        self.config = clean_config(config)
        self.now = clock or now_ms
        self.wins = {c: 0 for c in self.order}
        self.round = 1
        self.draw = False
        pick = self.config["color"]
        self.white_idx = 1 if pick == "black" or (pick == "random" and self.rng.random() < 0.5) else 0
        self._new_round()

    def _new_round(self) -> None:
        self.pos = Position()
        self.history: list[str] = []
        self.lost = {"w": [], "b": []}
        self.seen = {self.pos.key(): 1}
        self._legal = self.pos.legal()
        self.turn_idx = self.white_idx
        ms = self.config["clock"] * 60_000
        self.clock = {c: ms for c in self.order} if ms else None
        self.turn_started = self.now()

    @property
    def white(self) -> str:
        return self.order[self.white_idx]

    @property
    def black(self) -> str:
        return self.order[1 - self.white_idx]

    def _color_of(self, side: int) -> str:
        return self.white if side == 1 else self.black

    def legal_moves(self) -> list[dict]:
        return [{"from": name(m[0]), "to": name(m[1]), **({"promo": LETTER[m[2]].lower()} if m[2] else {})}
                for m in self._legal]

    def _moves_map(self) -> dict:
        out: dict = {}
        for m in self._legal:
            lst = out.setdefault(name(m[0]), [])
            if name(m[1]) not in lst:
                lst.append(name(m[1]))
        return out

    # ---------------------------------------------------------- clocks
    def time_left(self, color: str) -> int | None:
        if not self.clock:
            return None
        left = self.clock[color]
        if color == self.current and not self.over:
            left -= max(0, self.now() - self.turn_started)
        return left

    def clock_deadline(self) -> float | None:
        """Seconds until the side to move runs out of time (None without a clock)."""
        left = self.time_left(self.current) if not self.over else None
        return None if left is None else max(0.0, left / 1000)

    def timeout_check(self) -> bool:
        if self.over or not self.clock or self.time_left(self.current) > 0:
            return False
        self._flag()
        return True

    def _flag(self) -> dict:
        c = self.current
        self.clock[c] = 0
        other = self.order[1 - self.order.index(c)]
        side = 1 if c == self.white else -1
        self.version += 1
        last = self.last = {"type": "chess", "color": c, "from": None, "to": None, "flag": c,
                            "check": False, "mate": False, "san": None}
        if self.pos.only_king(-side):               # the opponent could never mate: a draw
            last["draw"] = "timeout"
            self._drawn_round()
        else:
            last["end"] = {"winner": other, "reason": "timeout"}
            self._won_round(other)
        return last

    # ---------------------------------------------------------- moving
    def move(self, frm=None, to=None, promo=None) -> dict:
        if self.over or self.phase != "turn":
            raise GameError("You can't move now")
        f, t = parse(frm), parse(to)
        pr = 0
        if promo not in (None, ""):
            if not isinstance(promo, str) or promo.lower() not in PROMO:
                raise GameError("Pick a queen, rook, bishop or knight")
            pr = PROMO[promo.lower()]
        options = [m for m in self._legal if m[0] == f and m[1] == t]
        if not options:
            p = self.pos.b[f]
            side = self.pos.side
            if p == 0 or p * side < 0:
                raise GameError("Move one of your own pieces")
            raise GameError("Your king would be in check" if self._exposes(f, t) else "That piece can't move there")
        if options[0][2]:
            options = [m for m in options if m[2] == (pr or Q)]
        if self.clock and self.time_left(self.current) <= 0:
            return self._flag()
        return self._apply(options[0])

    def _exposes(self, f: int, t: int) -> bool:
        return any(m[0] == f and m[1] == t for m in self.pos.pseudo())

    def _apply(self, m) -> dict:
        pos, c = self.pos, self.current
        frm, to, promo, flag = m
        side = pos.side
        san = pos.san(m, self._legal)
        piece = pos.b[frm]
        wb = "w" if side == 1 else "b"
        last: dict = {"type": "chess", "color": c, "from": name(frm), "to": name(to),
                      "piece": wb + LETTER[abs(piece)], "san": san}
        cap_sq = to - 10 * side if flag == 2 else to
        if pos.b[cap_sq] and flag != 3:
            ov = "b" if side == 1 else "w"
            last["captured"] = {"piece": ov + LETTER[abs(pos.b[cap_sq])], "square": name(cap_sq)}
            self.lost[ov].append(LETTER[abs(pos.b[cap_sq])])
        if flag == 3:
            rf, rt = (to + 1, to - 1) if to > frm else (to - 2, to + 1)
            last["castle"] = {"from": name(rf), "to": name(rt)}
        if promo:
            last["promo"] = LETTER[promo]
        if self.clock:
            used = max(0, self.now() - self.turn_started)
            self.clock[c] = max(0, self.clock[c] - used) + self.config["increment"] * 1000
        pos.make(m)
        self.history.append(san)
        self.version += 1
        self.last = last
        key = pos.key()
        self.seen[key] = self.seen.get(key, 0) + 1
        self._legal = pos.legal()
        check = pos.in_check()
        last["check"] = check
        last["mate"] = check and not self._legal
        if last["mate"]:
            last["end"] = {"winner": c, "reason": "checkmate"}
            self._won_round(c)
        else:
            reason = ("stalemate" if not self._legal else "material" if pos.insufficient()
                      else "repetition" if self.seen[key] >= 3 else "fifty" if pos.half >= 100 else None)
            if reason:
                last["draw"] = reason
                self._drawn_round()
            else:
                self._next_turn()
        self.turn_started = self.now() + int(self.anim_seconds() * 1000)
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
        self.white_idx = 1 - self.white_idx            # swap colours each round
        self._new_round()
        self.turn_started = self.now() + int(self.anim_seconds() * 1000)

    def _finish(self) -> None:
        live = [c for c in self.order if not self.players[c].left]
        live.sort(key=lambda c: -self.wins[c])
        for c in live + self.forfeited[::-1]:
            self._rank(c)
        self.phase = "done"

    def _next_turn(self) -> None:
        self.turn_idx = self.white_idx if self.pos.side == 1 else 1 - self.white_idx
        self.phase = self.first_phase

    # ---------------------------------------------------------- the computer
    def auto_move(self, skill: str | None = None) -> dict:
        if self.over:
            raise GameError("The game is already over")
        if self.clock and self.time_left(self.current) <= 0:
            return self._flag()
        m = choose(self.pos, skill or self.config["bots"], self.rng, self.seen)
        if m is None:
            raise GameError("No move")
        return self._apply(m)

    def timeout_move(self) -> dict:
        """The player's turn timer ran out: a quick, sensible move is made for them."""
        return self.auto_move("easy")

    def anim_seconds(self) -> float:
        last = self.last or {}
        if last.get("type") != "chess":
            return 0.5
        t = 0.45
        if last.get("castle") or last.get("captured"):
            t += 0.3
        if last.get("mate") or last.get("draw") or last.get("end") or last.get("round"):
            t += 1.5
        if last.get("round"):
            t += 1.5
        return t

    def to_dict(self) -> dict:
        board = {name(sq): ("w" if p > 0 else "b") + LETTER[abs(p)]
                 for sq in SQUARES if (p := self.pos.b[sq])}
        check = name(self.pos.kings[self.pos.side]) if not self.over and self.pos.in_check() else None
        return {**super().to_dict(), "board": board, "white": self.white, "black": self.black,
                "side": "w" if self.pos.side == 1 else "b",
                "moves": self._moves_map() if not self.over else {}, "check": check,
                "history": self.history[-200:], "captured": self.lost,
                "clock": dict(self.clock) if self.clock else None,   # ms left when turn_started began
                "turn_started": self.turn_started, "server_now": self.now(),
                "config": self.config, "wins": self.wins, "round": self.round, "draw": self.draw}
