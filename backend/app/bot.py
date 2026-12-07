"""Heuristic computer player. Also used to auto-play for timed-out or disconnected players."""
from __future__ import annotations

import random

from .game import BASE, HOME, LAST_TRACK, START, TRACK_LEN, Game


def threatened(game: Game, color: str, sq: int) -> bool:
    """Could an enemy token land on main-track square `sq` with its next roll?"""
    if game.is_safe(sq):
        return False
    for oc in game.order:
        if game.allies(oc, color):
            continue
        for t in game.players[oc].tokens:
            if t == BASE:
                if sq == START[oc]:
                    return True
                continue
            osq = game.square(oc, t)
            if osq is None:
                continue
            dist = (sq - osq) % TRACK_LEN
            if 1 <= dist <= 6 and t + dist <= LAST_TRACK:
                return True
    return False


def score_move(game: Game, color: str, idx: int, dice: int) -> float:
    old = game.players[color].tokens[idx]
    new = game.target(color, idx, dice)
    if new is None:
        return float("-inf")
    s = new * 0.4
    if new == HOME:
        s += 100
    if old == BASE:
        s += 55
    if old <= LAST_TRACK < new:
        s += 40                                  # into the private home column
    new_sq = game.square(color, new)
    old_sq = game.square(color, old)
    if new_sq is not None:
        victims = [c for c, _ in game.tokens_at(new_sq) if not game.allies(c, color)]
        if victims and not game.is_safe(new_sq):
            s += 80 + sum(max(game.players[c].tokens[j], 0)
                          for c, j in game.tokens_at(new_sq) if c in victims) * 0.5
        if game.is_safe(new_sq):
            s += 25
        elif threatened(game, color, new_sq):
            s -= 40 + new * 0.3
    if old_sq is not None and threatened(game, color, old_sq):
        s += 30 + old * 0.3                      # escape danger
    return s


def choose_move(game: Game, rng: random.Random | None = None) -> int:
    moves = game.legal_moves()
    if not moves:
        raise ValueError("no legal moves")
    rng = rng or random
    color = game.mover_color()
    return max(moves, key=lambda i: score_move(game, color, i, game.dice) + rng.random() * 2)
