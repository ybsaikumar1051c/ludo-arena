"""Pure Ludo rules engine (no networking).

Positions are stored *relative* to each colour's own start square:
    -1        token is in its base
    0 .. 50   on the shared 52-square main track (0 = own start square)
    51 .. 55  on the colour's private home column
    56        reached the centre (HOME)
"""
from __future__ import annotations

import random
from dataclasses import asdict, dataclass, field, fields

COLORS = ("red", "green", "yellow", "blue")          # clockwise turn order
START = {"red": 0, "green": 13, "yellow": 26, "blue": 39}
TRACK_LEN = 52
LAST_TRACK = 50
HOME = 56
BASE = -1
START_SQUARES = frozenset(START.values())
STAR_SQUARES = frozenset((s + 8) % TRACK_LEN for s in START.values())
TEAM_OF = {"red": 0, "yellow": 0, "green": 1, "blue": 1}   # opposite corners
SEATS_BY_COUNT = {1: ("red",), 2: ("red", "yellow"), 3: ("red", "green", "yellow"), 4: COLORS}


class GameError(Exception):
    """Raised for an illegal action; the message is shown to the player."""


@dataclass
class Rules:
    three_sixes_cancel: bool = True
    capture_bonus: bool = True     # extra roll after capturing
    home_bonus: bool = True        # extra roll after a token reaches HOME
    blocks: bool = False           # two same-colour tokens form an uncrossable block
    safe_squares: bool = True      # start squares and stars are safe
    turn_seconds: int = 30

    @classmethod
    def from_dict(cls, data: dict | None) -> "Rules":
        rules = cls()
        for f in fields(cls):
            if data and f.name in data:
                value = data[f.name]
                if f.type == "bool" or isinstance(getattr(rules, f.name), bool):
                    setattr(rules, f.name, bool(value))
                else:
                    try:
                        setattr(rules, f.name, max(10, min(120, int(value))))
                    except (TypeError, ValueError):
                        pass
        return rules

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Player:
    color: str
    name: str
    is_bot: bool = False
    session: str | None = None
    user_id: int | None = None     # registered account behind this seat (None for bots)
    connected: bool = True
    away: bool = False             # set after repeated turn timeouts
    timeouts: int = 0
    tokens: list[int] = field(default_factory=lambda: [BASE] * 4)
    rank: int | None = None
    left: bool = False             # quit / forfeited this game
    score: int = 0                 # carrom points, or the square in snakes & ladders

    @property
    def done(self) -> bool:
        return all(t == HOME for t in self.tokens)

    @property
    def out(self) -> bool:
        """No longer takes turns."""
        return self.done or self.left

    def reset(self) -> None:
        self.tokens = [BASE] * 4
        self.rank = None
        self.timeouts = 0
        self.away = False
        self.left = False
        self.score = 0


class Game:
    def __init__(self, players: list[Player], rules: Rules | None = None,
                 teams: bool = False, rng: random.Random | None = None):
        if not 2 <= len(players) <= 4:
            raise GameError("Ludo needs 2 to 4 players")
        if teams and len(players) != 4:
            raise GameError("Team mode needs 4 players")
        self.rules = rules or Rules()
        self.teams = teams
        self.order = [p.color for p in players]
        self.players = {p.color: p for p in players}
        self.rng = rng or random.Random()
        self.turn_idx = 0
        self.phase = "roll"            # roll | move | done
        self.dice: int | None = None
        self.six_count = 0
        self.ranks: list[str] = []
        self.winner_team: int | None = None
        self.last: dict | None = None
        self.version = 0
        self.captures = {c: 0 for c in self.order}
        self.forfeited: list[str] = []         # in the order they left

    # ---------------------------------------------------------------- helpers
    @property
    def current(self) -> str:
        return self.order[self.turn_idx]

    @property
    def over(self) -> bool:
        return self.phase == "done"

    def allies(self, a: str, b: str) -> bool:
        return a == b or (self.teams and TEAM_OF[a] == TEAM_OF[b])

    def teammate(self, color: str) -> str | None:
        if not self.teams:
            return None
        return next(c for c in self.order if c != color and TEAM_OF[c] == TEAM_OF[color])

    def mover_color(self, color: str | None = None) -> str:
        """Whose tokens `color` moves: in team mode a finished player moves the teammate's."""
        color = color or self.current
        if self.teams and self.players[color].done:
            return self.teammate(color)
        return color

    @staticmethod
    def square(color: str, pos: int) -> int | None:
        """Absolute main-track square of a relative position, or None if off the track."""
        if pos < 0 or pos > LAST_TRACK:
            return None
        return (START[color] + pos) % TRACK_LEN

    def is_safe(self, sq: int) -> bool:
        return self.rules.safe_squares and (sq in START_SQUARES or sq in STAR_SQUARES)

    def tokens_at(self, sq: int) -> list[tuple[str, int]]:
        return [(c, i) for c in self.order for i, t in enumerate(self.players[c].tokens)
                if self.square(c, t) == sq]

    def blocked(self, sq: int, mover: str) -> bool:
        if not self.rules.blocks:
            return False
        counts: dict[str, int] = {}
        for c, _ in self.tokens_at(sq):
            if not self.allies(c, mover):
                counts[c] = counts.get(c, 0) + 1
        return any(n >= 2 for n in counts.values())

    def target(self, color: str, idx: int, dice: int) -> int | None:
        """Where token `idx` of `color` would land with `dice`, or None if it cannot move."""
        pos = self.players[color].tokens[idx]
        if pos == HOME:
            return None
        if pos == BASE:
            if dice != 6:
                return None
            new, path = 0, [0]
        else:
            new = pos + dice
            if new > HOME:                 # exact roll needed to finish
                return None
            path = range(pos + 1, min(new, LAST_TRACK) + 1)
        for rel in path:
            sq = self.square(color, rel)
            if sq is not None and self.blocked(sq, color):
                return None
        return new

    def legal_moves(self) -> list[int]:
        if self.phase != "move" or self.dice is None:
            return []
        c = self.mover_color()
        return [i for i in range(4) if self.target(c, i, self.dice) is not None]

    # ---------------------------------------------------------------- actions
    def roll(self, value: int | None = None) -> int:
        if self.phase != "roll":
            raise GameError("You can't roll now")
        d = value if value in range(1, 7) else self.rng.randint(1, 6)
        self.dice = d
        self.version += 1
        self.last = {"type": "roll", "color": self.current, "dice": d}
        self.six_count = self.six_count + 1 if d == 6 else 0
        if d == 6 and self.rules.three_sixes_cancel and self.six_count >= 3:
            self.last["cancelled"] = True
            self._next_turn()
            return d
        self.phase = "move"
        if not self.legal_moves():
            self.last["no_move"] = True
            if d == 6:
                self.phase = "roll"        # a 6 still earns another roll
            else:
                self._next_turn()
        return d

    def move(self, idx: int) -> dict:
        if self.phase != "move":
            raise GameError("Roll the dice first")
        if idx not in range(4):
            raise GameError("Unknown token")
        c = self.mover_color()
        new = self.target(c, idx, self.dice)
        if new is None:
            raise GameError("That token can't move")
        player = self.players[c]
        old = player.tokens[idx]
        player.tokens[idx] = new

        captured = []
        sq = self.square(c, new)
        if sq is not None and not self.is_safe(sq):
            for oc in self.order:
                if self.allies(oc, c):
                    continue
                for j, t in enumerate(self.players[oc].tokens):
                    if self.square(oc, t) == sq:
                        captured.append({"color": oc, "token": j, "from": t})
                        self.players[oc].tokens[j] = BASE

        reached = new == HOME
        self.captures[self.current] += len(captured)
        self.version += 1
        self.last = {"type": "move", "color": self.current, "owner": c, "token": idx,
                     "from": old, "to": new, "dice": self.dice,
                     "captured": captured, "home": reached}

        if player.done and player.rank is None:
            self.ranks.append(c)
            player.rank = len(self.ranks)
            self.last["finished"] = c
        if self._check_over():
            return self.last

        extra = (self.dice == 6
                 or (captured and self.rules.capture_bonus)
                 or (reached and self.rules.home_bonus))
        current_out = not self.teams and self.players[self.current].out
        if extra and not current_out:
            self.phase = "roll"
        else:
            self._next_turn()
        return self.last

    def forfeit(self, color: str) -> dict | None:
        """`color` quits. Solo: they drop out (ranked last) and, if one player is left,
        that player wins. Teams: the quitter's team loses at once."""
        if self.over:
            raise GameError("The game is already over")
        player = self.players[color]
        if player.left or (not self.teams and player.done):
            return self.last
        player.left = True
        player.tokens = [HOME if t == HOME else BASE for t in player.tokens]   # off the board
        self.forfeited.append(color)
        self.version += 1
        self.last = {"type": "forfeit", "color": color}
        if self.teams:
            self.winner_team = 1 - TEAM_OF[color]
            self.phase = "done"
            return self.last
        if self._check_over():
            return self.last
        if self.current == color:
            self._next_turn()
        return self.last

    # --------------------------------------------------------------- internal
    def _check_over(self) -> bool:
        if self.teams:
            for team in (0, 1):
                if all(self.players[c].done for c in self.order if TEAM_OF[c] == team):
                    self.winner_team = team
                    self.phase = "done"
                    return True
            return False
        remaining = [c for c in self.order if not self.players[c].out]
        if len(remaining) <= 1:
            # finishers first, then whoever is still playing, then quitters (latest quitter ranks higher)
            for c in remaining + self.forfeited[::-1]:
                self.ranks.append(c)
                self.players[c].rank = len(self.ranks)
            self.phase = "done"
            return True
        return False

    def _next_turn(self) -> None:
        self.six_count = 0
        self.phase = "roll"
        for _ in range(len(self.order)):
            self.turn_idx = (self.turn_idx + 1) % len(self.order)
            if self.teams or not self.players[self.current].out:
                return

    def to_dict(self) -> dict:
        return {
            "turn": self.current,
            "phase": self.phase,
            "dice": self.dice,
            "mover": self.mover_color() if not self.over else None,
            "movable": self.legal_moves(),
            "six_count": self.six_count,
            "last": self.last,
            "version": self.version,
            "ranks": self.ranks,
            "winner_team": self.winner_team,
            "over": self.over,
        }
