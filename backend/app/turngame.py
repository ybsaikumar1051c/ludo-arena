"""What Snakes & Ladders and Carrom share: turn order, ranking, quitting, and the state header."""
from __future__ import annotations

import random

from .game import TEAM_OF, GameError, Player, Rules


class TurnGame:
    first_phase = "roll"
    min_players = 2

    def __init__(self, players: list[Player], rules: Rules | None = None,
                 teams: bool = False, rng: random.Random | None = None):
        if not self.min_players <= len(players) <= 4:
            raise GameError("This game needs 2 to 4 players")
        if teams and len(players) != 4:
            raise GameError("Team mode needs 4 players")
        self.rules = rules or Rules()
        self.teams = teams
        self.order = [p.color for p in players]
        self.players = {p.color: p for p in players}
        self.rng = rng or random.Random()
        self.turn_idx = 0
        self.phase = self.first_phase
        self.ranks: list[str] = []
        self.winner_team: int | None = None
        self.last: dict | None = None
        self.version = 0
        self.captures = {c: 0 for c in self.order}
        self.forfeited: list[str] = []

    @property
    def current(self) -> str:
        return self.order[self.turn_idx]

    @property
    def over(self) -> bool:
        return self.phase == "done"

    def out(self, color: str) -> bool:
        return self.players[color].left or self.players[color].rank is not None

    def anim_seconds(self) -> float:
        """How long clients need to show the last action."""
        return 0.5

    # actions a game doesn't have are refused politely
    def roll(self, value: int | None = None):
        raise GameError("This game has no dice")

    def move(self, idx: int):
        raise GameError("This game has no tokens to pick")

    def forfeit(self, color: str) -> dict | None:
        if self.over:
            raise GameError("The game is already over")
        if self.out(color):
            return self.last
        was_turn = self.current == color
        self.players[color].left = True
        self.forfeited.append(color)
        self.version += 1
        self.last = {"type": "forfeit", "color": color}
        if self.teams:
            self.winner_team = 1 - TEAM_OF[color]
            self.phase = "done"
        elif not self._check_over() and was_turn:
            self._next_turn()
        return self.last

    def _rank(self, color: str) -> None:
        self.ranks.append(color)
        self.players[color].rank = len(self.ranks)

    def _check_over(self) -> bool:
        remaining = [c for c in self.order if not self.out(c)]
        if len(remaining) > 1:
            return False
        for c in remaining + self.forfeited[::-1]:
            self._rank(c)
        self.phase = "done"
        return True

    def _next_turn(self) -> None:
        self.phase = self.first_phase
        for _ in self.order:
            self.turn_idx = (self.turn_idx + 1) % len(self.order)
            if not self.out(self.current):
                return

    def to_dict(self) -> dict:
        return {"turn": self.current, "phase": self.phase, "last": self.last, "version": self.version,
                "ranks": self.ranks, "winner_team": self.winner_team, "over": self.over}
