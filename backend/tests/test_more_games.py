"""Snakes & Ladders and Carrom: rules, settings, computer players, rooms, and the two copies of the physics.

Rule tests decide for themselves what a shot pockets (`shot`), so they test the rules and not the aim;
the physics has its own tests. "law n" is the number in the 1993 ICF Laws of Carrom.
"""
import contextlib
import copy
import json
import random
import shutil
import subprocess
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import carrom, rooms, snakes
from app.carrom import M_STRIKER, OFFICIAL, R_COIN, R_STRIKER, SIDE, CarromGame, choose_shot, simulate
from app.game import COLORS, SEATS_BY_COUNT, GameError, Player
from app.main import app as asgi_app
from app.snakes import CLASSIC, SnakesGame, cell, check_board, random_board
from tests.test_server import H, auth_ws, recv_until, register


def players(n):
    return [Player(c, c) for c in SEATS_BY_COUNT[n]]


def carrom_game(n=2, teams=False, seed=1, **config):
    return CarromGame(players(n), teams=teams, rng=random.Random(seed), config=config)


def shot(g, *ids, foul=False):
    """The current player's shot pockets exactly these coins (and the striker, on a foul)."""
    assert set(ids) <= {c["id"] for c in g.coins}, "those coins are not on the board"
    g.run = lambda *a: (100, list(ids), foul, [c for c in g.coins if c["id"] not in ids])
    g.is_clear = lambda *a: True
    try:
        return g.shoot(0.5, 0, -1, 0.5)
    finally:
        del g.run, g.is_clear


def ids(g, kind, n=None):
    found = [c["id"] for c in g.coins if c["kind"] == kind]
    return found[:n]


def total(g):
    """Every coin is in exactly one place."""
    if g.knockout:                               # coins are held as points between rounds
        worth = lambda kind: g.config[f"{kind}_points"]
        return sum(g.points) + g.pot + sum(worth(c["kind"]) for c in g.coins) + (worth("queen") if g.queen_by else 0)
    on_board = [c["id"] for c in g.coins]
    piled = [p["coin"]["id"] for p in g.pile]
    queen = [0] if g.queen_by or g.queen_owner else []
    everything = on_board + piled + queen
    assert len(everything) == len(set(everything)), everything
    return len(everything)


def official(n=2, teams=False, **more):
    """White (red) breaks."""
    return carrom_game(n, teams, **{**OFFICIAL, **more})


def clear(g, kind, leave=0):
    """White or black coins already pocketed by their owner."""
    owner = next(c for c in g.order if g.owns(g.side_of[c], kind))
    for c in [c for c in g.coins if c["kind"] == kind][leave:]:
        g.coins.remove(c)
        g._pocket(c, owner)


# =============================================================== carrom: ownership and turns
def test_opening_has_nine_of_each_and_no_overlap():
    coins = carrom.opening()
    kinds = [c["kind"] for c in coins]
    assert (kinds.count("white"), kinds.count("black"), kinds.count("queen")) == (9, 9, 1)
    for i, a in enumerate(coins):
        for b in coins[i + 1:]:
            assert (a["x"] - b["x"]) ** 2 + (a["y"] - b["y"]) ** 2 >= (2 * R_COIN) ** 2
    assert len(carrom.opening(queen=False)) == 18


@pytest.mark.parametrize("n", [2, 3, 4])
def test_free_for_all_any_player_scores_any_colour(n):
    g = carrom_game(n)
    order = list(SEATS_BY_COUNT[n])
    for i, c in enumerate(order):
        assert g.current == c
        last = shot(g, ids(g, "black")[0])
        assert last["again"] and g.current == c, "a coin earns another shot"
        shot(g, ids(g, "white")[0])
        shot(g)
        assert g.stats[c]["black"] == g.stats[c]["white"] == 1 and g.players[c].score == 2
        assert g.current == order[(i + 1) % n], "a miss passes the turn clockwise"
    assert g.points == [2] * n and total(g) == 19


def test_several_coins_in_one_shot_and_custom_points():
    g = carrom_game(3, white_points=20, black_points=10)
    last = shot(g, *ids(g, "white", 2), *ids(g, "black", 1))
    assert last["gained"] == 50 and g.players["red"].score == 50 and g.captures["red"] == 3


def test_traditional_singles_colours_turns_and_wrong_coin():
    g = official()
    assert g.owners == ["white", "black"] and g.current == "red"
    assert shot(g, ids(g, "white")[0])["again"]
    last = shot(g, ids(g, "black")[0])
    assert last["wrong"] == 1 and not last["again"] and g.current == "yellow"
    assert g.left(0) == 8 and g.left(1) == 8, "the wrong coin stays in and helps its owner"
    assert g.stats["yellow"]["black"] == 1 and g.stats["red"]["black"] == 0
    last = shot(g, ids(g, "black")[0], ids(g, "white")[0])
    assert last["again"] and g.current == "yellow", "own and wrong together: own coin keeps the turn"


def test_traditional_doubles_partners_share_coins_and_score():
    g = official(4, teams=True, scoring="coins")
    assert g.sides == [["red", "yellow"], ["green", "blue"]]
    turns = []
    for _ in range(4):
        turns.append(g.current)
        shot(g, ids(g, "white" if g.current in ("red", "yellow") else "black")[0])
        shot(g)
    assert turns == ["red", "green", "yellow", "blue"]
    assert g.points == [2, 2] and g.players["red"].score == g.players["yellow"].score == 2
    assert g.stats["red"]["white"] == 1, "own statistics are still kept"


def test_colour_assignment_is_a_setting():
    g = official(colours="first_black")
    assert g.owners == ["black", "white"] and g.current == "yellow", "white breaks (law 43)"
    seen = {tuple(carrom_game(seed=s, **{**OFFICIAL, "colours": "random"}).owners) for s in range(20)}
    assert seen == {("white", "black"), ("black", "white")}
    teams = {tuple(carrom_game(4, True, seed=s, **{**OFFICIAL, "colours": "random"}).owners) for s in range(20)}
    assert len(teams) == 2, "no team is always white"


def test_break_and_colours_alternate_every_board():
    g = official(target=0, boards=3)
    for n, (breaker, owners) in enumerate([("red", ["white", "black"]), ("yellow", ["black", "white"]),
                                          ("red", ["white", "black"])]):
        assert g.current == breaker and g.owners == owners and len(g.coins) == 19
        clear(g, "white", leave=1)
        g.coins = [c for c in g.coins if c["kind"] != "queen"]
        shot(g, ids(g, "white")[0])
        assert len(g.boards) == n + 1
    assert g.over


def test_custom_ownership():
    g = carrom_game(3, ownership="custom", owners=["white", "black", "both"])
    assert g.owners == ["white", "black", "both"]
    last = shot(g, ids(g, "black")[0])
    assert last["wrong"] == 1 and not last["again"] and g.points == [0, 0, 0], "two owners: nobody is credited"
    shot(g, ids(g, "black")[0])
    shot(g)
    shot(g, ids(g, "black")[0], ids(g, "white")[0])
    assert g.points == [0, 1, 2]


def test_a_colour_nobody_may_score_is_repaired():
    cfg = carrom.clean_config({"ownership": "custom", "owners": ["white", "white"]}, 2)
    assert cfg["owners"] == ["white", "both"]


# =============================================================== carrom: queen
def test_queen_covered_in_the_next_shot():
    g = carrom_game()
    assert shot(g, 0)["queen"] == "pocketed" and g.queen_by == "red" and g.points == [0, 0] and g.current == "red"
    last = shot(g, ids(g, "white")[0])
    assert last["queen"] == "covered" and g.points == [4, 0] and g.queen_by is None and g.stats["red"]["queen"] == 1


def test_queen_not_covered_returns_to_the_centre():
    g = carrom_game()
    g.coins = [c for c in g.coins if c["id"] in (0, 7, 8)]
    shot(g, 0)
    last = shot(g)
    assert last["queen"] == "returned" and last["returned"] == [0] and g.current == "yellow" and g.points == [0, 0]
    assert next(c for c in g.coins if c["id"] == 0) == {"id": 0, "kind": "queen", "x": 500.0, "y": 500.0}


def test_queen_covered_in_the_same_shot_and_as_the_very_last_coin():
    g = carrom_game()
    assert shot(g, 0, ids(g, "black")[0])["queen"] == "covered" and g.points == [4, 0]
    g = carrom_game()
    g.coins = [c for c in g.coins if c["id"] == 0]
    assert shot(g, 0)["queen"] == "covered" and g.over and g.ranks[0] == "red"


def test_traditional_queen_needs_an_own_coin_first():
    g = official()                                                  # laws 92, 95(a)
    last = shot(g, 0)
    assert last["queen"] == "returned" and not last["again"] and g.current == "yellow" and g.queen_on_board()
    g = official()                                                  # law 97: queen + one at the break still needs cover
    assert shot(g, 0, ids(g, "white")[0])["queen"] == "pocketed"
    assert shot(g, ids(g, "white")[0])["queen"] == "covered"
    g = official()                                                  # law 97: queen + more than one is covered
    assert shot(g, 0, *ids(g, "white", 2))["queen"] == "covered"
    g = official()
    shot(g, ids(g, "white")[0])
    shot(g, 0)
    assert shot(g, ids(g, "black")[0])["queen"] == "returned", "the other colour doesn't cover"


def test_queen_free_and_off():
    g = carrom_game(queen="free", queen_points=5)
    last = shot(g, 0)
    assert last["queen"] == "covered" and last["again"] and g.points == [5, 0]
    g = carrom_game(queen="off")
    assert len(g.coins) == 18 and not g.queen_on_board()


# =============================================================== carrom: fouls
def test_official_striker_alone_costs_a_coin_and_the_turn():
    g = carrom_game(fouls="official")                               # law 72
    shot(g, ids(g, "white")[0])
    last = shot(g, foul=True)
    assert last["foul"] and last["due"] == 1 and len(last["returned"]) == 1
    assert g.points == [0, 0] and g.current == "yellow" and g.stats["red"]["fouls"] == 1 and total(g) == 19


def test_official_due_is_owed_and_paid_later():
    g = carrom_game(fouls="official")
    assert shot(g, foul=True)["returned"] == [] and g.debt == [1, 0]
    shot(g)
    last = shot(g, *ids(g, "white", 2))
    assert g.debt == [0, 0] and len(last["returned"]) == 1 and last["gained"] == 1 and total(g) == 19


def test_official_striker_with_own_or_wrong_coin():
    g = official()                                                  # law 73: own coin + one due back, turn kept
    shot(g, *ids(g, "white", 2))
    last = shot(g, ids(g, "white")[0], foul=True)
    assert last["again"] and g.current == "red" and len(last["returned"]) == 2 and g.left(0) == 8
    g = official()                                                  # law 74: their coin stays in, due, turn lost
    shot(g, *ids(g, "white", 2))
    last = shot(g, ids(g, "black")[0], foul=True)
    assert not last["again"] and g.left(1) == 8 and g.left(0) == 8
    g = official()                                                  # law 75: both
    shot(g, *ids(g, "white", 2))
    last = shot(g, ids(g, "white")[0], ids(g, "black")[0], foul=True)
    assert last["again"] and g.left(1) == 8 and g.left(0) == 8


def test_official_striker_with_queen():
    g = official()                                                  # law 99
    shot(g, *ids(g, "white", 2))
    last = shot(g, 0, foul=True)
    assert last["queen"] == "returned" and last["again"] and g.queen_on_board() and g.left(0) == 8
    g = official()                                                  # law 98
    shot(g, *ids(g, "white", 2))
    last = shot(g, 0, ids(g, "white")[0], foul=True)
    assert last["again"] and g.queen_on_board() and g.left(0) == 8 and g.queen_owner is None
    g = official()                                                  # law 95(d): not yours yet
    last = shot(g, 0, foul=True)
    assert not last["again"] and g.current == "yellow" and g.queen_on_board() and g.debt == [1, 0]


def test_foul_while_covering_returns_the_queen():
    g = carrom_game(fouls="friendly")
    shot(g, 0)
    last = shot(g, ids(g, "white")[0], foul=True)
    assert last["queen"] == "returned" and sorted(last["returned"])[0] == 0 and len(g.coins) == 19


def test_friendly_and_points_fouls():
    g = carrom_game(fouls="friendly")
    shot(g, ids(g, "white")[0])
    last = shot(g, ids(g, "white")[0], foul=True)
    assert not last["again"] and g.points == [1, 0] and len(g.coins) == 18 and g.debt == [0, 0]
    g = carrom_game(fouls="points", foul_points=2)
    shot(g, *ids(g, "white", 3))
    assert shot(g, foul=True)["gained"] == -2 and g.points == [1, 0]
    shot(g, foul=True)
    assert g.points == [1, 0], "never below zero"


# =============================================================== carrom: end of a board and of a match
def test_board_winner_takes_the_coins_left_and_the_covered_queen():
    g = official()
    shot(g, ids(g, "white")[0])
    shot(g, 0, ids(g, "white")[0])
    clear(g, "white", leave=1)
    clear(g, "black", leave=4)
    last = shot(g, ids(g, "white")[0])
    assert last["board"]["made"] == [4 + 3, 0] and last["board"]["winner"] == ["red"] and not g.over
    assert len(g.coins) == 19 and g.current == "yellow"
    # 53(b): the loser's queen counts for nothing
    g = official()
    g.coins = [c for c in g.coins if c["id"] != 0]
    g.queen_owner = "yellow"
    clear(g, "white", leave=1)
    clear(g, "black", leave=2)
    assert shot(g, ids(g, "white")[0])["board"]["made"] == [2, 0]


def test_finishing_with_the_queen_still_on_the_board_loses():
    def ready(points=0):
        g = official(boards=8, target=25)
        g.points[1] = points
        g._new_board(g.coins)
        return g
    g = ready()                                                     # law 107: own last coin
    clear(g, "white", leave=1)
    assert shot(g, ids(g, "white")[0])["board"]["made"] == [0, 3]
    assert g.boards[0]["reason"] == "queen_left"
    g = ready(22)
    clear(g, "white", leave=1)
    assert shot(g, ids(g, "white")[0])["board"]["made"] == [0, 1]
    g = ready()                                                     # law 106: the opponent's last coin
    clear(g, "black", leave=1)
    clear(g, "white", leave=5)
    assert shot(g, ids(g, "black")[0])["board"]["made"] == [0, 5 + 3]
    g = ready()                                                     # law 105: both at once
    clear(g, "black", leave=1)
    clear(g, "white", leave=1)
    assert shot(g, ids(g, "white")[0], ids(g, "black")[0])["board"]["made"] == [0, 3]
    g = ready()                                                     # law 104: both and the queen
    clear(g, "black", leave=1)
    clear(g, "white", leave=1)
    assert shot(g, 0, ids(g, "white")[0], ids(g, "black")[0])["board"]["made"] == [3, 0]


def test_queen_stops_counting_at_22_and_a_board_is_worth_at_most_12():
    g = official()                                                  # law 54
    g.points[0] = 22
    g._new_board([c for c in g.coins if c["id"] != 0])
    g.queen_owner = "red"
    clear(g, "white", leave=1)
    clear(g, "black", leave=1)
    assert shot(g, ids(g, "white")[0])["board"]["made"] == [1, 0]
    g = official(queen_points=50)                                   # law 55
    g.coins = [c for c in g.coins if c["id"] != 0]
    g.queen_owner = "red"
    clear(g, "white", leave=1)
    assert shot(g, ids(g, "white")[0])["board"]["made"] == [12, 0]


def finish_board(g, scorer_coins=18):
    """The player to shoot takes everything that is left."""
    return shot(g, *[c["id"] for c in g.coins])


def test_match_ends_by_boards_target_or_time():
    g = carrom_game(boards=2)
    finish_board(g)
    assert not g.over and len(g.boards) == 1 and g.current == "yellow"
    finish_board(g)
    assert g.over and g.points == [21, 21] and len(g.boards) == 2

    g = carrom_game(boards=15, target=20)
    finish_board(g)
    assert g.over and g.ranks == ["red", "yellow"]

    g = carrom_game(boards=15, minutes=5)
    assert g.to_dict()["ends_at"] > time.time() * 1000
    shot(g, ids(g, "white")[0])
    g.ends_at = time.time() - 1
    last = shot(g)
    assert g.over and last["board"]["reason"] == "time" and g.ranks[0] == "red"


def test_stalemate_ends_the_board(monkeypatch):
    monkeypatch.setattr(carrom, "DRY_SHOTS_LIMIT", 3)
    g = carrom_game()
    shot(g, ids(g, "white")[0])
    for _ in range(3):
        shot(g)
    assert g.over and g.boards[0]["reason"] == "stalemate" and g.ranks[0] == "red"
    g = official(boards=1)
    clear(g, "black", leave=2)
    for _ in range(3):
        shot(g)
    assert g.over and g.boards[0]["made"] == [0, 7]


def test_standard_mode_resets_the_board():
    g = carrom_game(boards=3)
    finish_board(g)
    assert len(g.coins) == 19 and g.pile == [] and g.queen_owner is None and g.points == [21, 0]


@pytest.mark.parametrize("layout", ["keep", "centre"])
def test_continuous_mode_carries_the_remaining_coins(layout):
    g = carrom_game(2, next_board="carry", carry_layout=layout, rounds=1, boards=4)
    g.coins[5].update(x=100.0, y=700.0)
    shot(g, *ids(g, "white", 7))
    shot(g)
    shot(g, *ids(g, "black", 5))
    last = shot(g)
    assert last["board"]["left"] == {"white": 2, "black": 4, "queen": 1} and last["board"]["made"] == [7, 5]
    assert len(g.coins) == 7 and g.points == [7, 5] and g.stats["red"]["white"] == 7 and total(g) == 19
    moved = next(c for c in g.coins if c["id"] == 5) if any(c["id"] == 5 for c in g.coins) else None
    if moved:
        assert ((moved["x"], moved["y"]) == (100.0, 700.0)) == (layout == "keep")
    g.boards.clear()
    finish_board(g)
    assert g.over and total(g) == 19, "nothing is recreated; with no coins left the match is over"


def test_continuous_traditional_keeps_colours():
    g = carrom_game(2, ownership="traditional", scoring="board", next_board="carry", rounds=1, boards=3)
    assert g.config["scoring"] == "coins"
    shot(g)
    shot(g)
    assert g.owners == ["white", "black"] and g.current == "yellow" and len(g.boards) == 1


def test_ties_use_the_configured_tiebreak():
    def tied(tiebreak):
        g = carrom_game(2, tiebreak=tiebreak, fouls="points", foul_points=0, queen_points=3, boards=1)
        shot(g, 0, ids(g, "white")[0])                              # red: 4 points with the queen, and a foul
        shot(g, foul=True)
        shot(g, *ids(g, "white", 4))                                # yellow: 4 points
        g.coins = []
        shot(g)
        return g.ranks[0]
    assert tied("queen") == "red" and tied("fouls") == "yellow"


def test_teams_result():
    g = carrom_game(4, teams=True)
    shot(g)
    finish_board(g)
    assert g.over and g.winner_team == 1 and g.ranks == []


def test_timeout_loses_the_turn_and_the_uncovered_queen():
    g = carrom_game()
    shot(g, 0)
    g.pass_turn()
    assert g.last == {"type": "timeout", "color": "red"} and g.current == "yellow" and g.queen_on_board()
    assert g.queen_by is None and g.players["red"].score == 0 and total(g) == 19


def test_forfeits():
    g = carrom_game(3)
    shot(g, 0)
    g.forfeit("red")
    assert not g.over and g.current == "green" and g.queen_on_board()
    g.forfeit("yellow")
    assert g.over and g.ranks == ["green", "yellow", "red"]
    g = carrom_game(4, teams=True)
    g.forfeit("green")
    assert g.over and g.winner_team == 0
    with pytest.raises(GameError):
        g.shoot(0.5, 0, -1, 1)


def test_a_new_board_skips_a_player_who_left():
    g = carrom_game(3, boards=3)
    g.forfeit("green")
    finish_board(g)
    assert g.current == "yellow"


# =============================================================== carrom: practice, settings, bad input
def test_practice_has_no_turns_scores_or_end():
    g = carrom_game(1, layout="aim")
    assert g.practice and len(g.coins) == 5
    for _ in range(60):
        shot(g)
    assert g.current == "red" and not g.over
    finish_board(g)
    assert len(g.coins) == 5 and g.points == [0] and not g.over
    for layout in carrom.LAYOUTS:
        g.arrange(layout)
        assert g.coins and g.last == {"type": "layout"}
        assert len(carrom.clean_coins(g.coins)) == len(g.coins), f"{layout} is a legal arrangement"
    g.arrange(coins=[{"kind": "queen", "x": 300, "y": 300}, {"kind": "white", "x": 400, "y": 300}])
    assert [c["kind"] for c in g.coins] == ["queen", "white"]
    g.forfeit("red")
    assert g.over


@pytest.mark.parametrize("coins", [
    [], "x", [{"kind": "white"}], [{"kind": "gold", "x": 500, "y": 500}], [{"kind": "white", "x": 5, "y": 500}],
    [{"kind": "white", "x": "nan", "y": 500}], [{"kind": "white", "x": 40, "y": 40}], [None], [{"kind": [], "x": 1, "y": 1}],
    [{"kind": "white", "x": 500, "y": 500}, {"kind": "black", "x": 510, "y": 500}],
    [{"kind": "queen", "x": 500, "y": 500}, {"kind": "queen", "x": 700, "y": 500}],
    [{"kind": "white", "x": 100 + 45 * (i % 10), "y": 300 + 50 * (i // 10)} for i in range(20)],
])
def test_bad_arrangements(coins):
    with pytest.raises(GameError):
        carrom_game(1).arrange(coins=coins)


def test_only_practice_can_rearrange():
    with pytest.raises(GameError):
        carrom_game(2).arrange("aim")


def test_bad_settings_fall_back_to_good_ones():
    want = carrom.clean_config(None, 4)
    for bad in ("x", [], 5, {"ownership": [], "queen": {}, "boards": "many", "target": None, "owners": "white",
                             "white_points": float("nan"), "minutes": float("inf")}, {"boards": {}}):
        assert carrom.clean_config(bad, 4) == want
    cfg = carrom.clean_config({"boards": 999, "target": -4, "ownership": "traditional", "scoring": "board"}, 3)
    assert cfg["boards"] == 15 and cfg["target"] == 0 and cfg["ownership"] == "any" and cfg["scoring"] == "coins"
    assert snakes.clean_config("x") == snakes.clean_config(None)
    assert snakes.clean_config({"best_of": 2, "sides": 5, "dice": 9, "finish": 3}) == {
        **snakes.clean_config(None), "best_of": 3, "sides": 4, "dice": 2}


@pytest.mark.parametrize("bad", [
    (None, 0, -1, 1), ("x", 0, -1, 1), (0.5, 0, 0, 1), (0.5, 0, 1, 1), (0.5, float("nan"), -1, 1), (0.5, 1, 0, 1),
    ([], {}, -1, 1), (0.5, 0, -1, float("inf")), (10 ** 400, 0, -1, 1)])
def test_bad_shots(bad):
    g = carrom_game()
    with pytest.raises(GameError):
        g.shoot(*bad)
    assert g.version == 0 and len(g.coins) == 19


def test_striker_on_a_coin_and_wrong_actions():
    g = carrom_game()
    g.coins[3].update(x=500.0, y=850.0)
    with pytest.raises(GameError, match="in the way"):
        g.shoot(0.5, 0, -1, 0.5)
    with pytest.raises(GameError):
        g.roll()
    with pytest.raises(GameError):
        g.move(0)


# =============================================================== carrom: physics
@pytest.mark.parametrize("color", COLORS)
def test_real_shots_pocket_from_every_side(color):
    """A coin hanging over the far left pocket, and then the striker itself."""
    g = carrom_game(4)
    g.turn_idx = g.order.index(color)
    x, y = carrom.to_board(110, 110, SIDE[color])
    g.coins = [{"id": 1, "kind": "white", "x": x, "y": y}, {"id": 2, "kind": "black", "x": 500.0, "y": 500.0}]
    last = g.shoot(0, 152 - 200, 152 - 850, 0.55)
    assert last["pocketed"] == [1] and not last["foul"] and g.current == color
    last = g.shoot(0, 53 - 200, 53 - 850, 0.6)
    assert last["foul"] and g.current != color


def test_coins_never_overlap_or_leave_the_board():
    rng = random.Random(3)
    g = carrom_game(4, boards=15, seed=3)
    for _ in range(40):
        g.shoot(*choose_shot(g, rng))
        for i, a in enumerate(g.coins):
            assert R_COIN <= a["x"] <= 1000 - R_COIN and R_COIN <= a["y"] <= 1000 - R_COIN
            for b in g.coins[i + 1:]:
                assert (a["x"] - b["x"]) ** 2 + (a["y"] - b["y"]) ** 2 > (2 * R_COIN - 1.5) ** 2


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")
def test_browser_physics_is_identical():
    """Not close: equal. Players must see exactly what the server scored."""
    rng = random.Random(5)
    shots, want = [], []
    for _ in range(25):
        x, power, angle = rng.uniform(200, 800), rng.uniform(300, 2900), rng.uniform(-1, 1)
        coins = carrom.opening()
        rng.shuffle(coins)
        coins = coins[:rng.randint(1, 19)]
        one = {"coins": coins, "x": x, "y": 850.0, "vx": round(power * angle, 3), "vy": round(-power, 3)}
        n = len(coins)
        xs, ys = [c["x"] for c in coins] + [x], [c["y"] for c in coins] + [850.0]
        steps, gone = simulate(xs, ys, [0.0] * n + [one["vx"]], [0.0] * n + [one["vy"]],
                               [R_COIN] * n + [R_STRIKER], [1.0] * n + [M_STRIKER])
        names = [c["id"] for c in coins] + ["striker"]
        shots.append(one)
        want.append({"steps": steps, "pocketed": [names[i] for i in gone], "at": [list(p) for p in zip(xs, ys)]})
    run = subprocess.run(["node", "--no-warnings", str(Path(__file__).with_name("physics_runner.mjs"))],
                         input=json.dumps(shots), capture_output=True, text=True, timeout=60)
    assert run.returncode == 0, run.stderr
    assert json.loads(run.stdout) == want


@pytest.mark.parametrize("n,teams,config", [
    (2, False, OFFICIAL), (4, True, OFFICIAL), (2, False, {}), (3, False, {}), (4, False, {"bots": "hard"})])
def test_computer_players_finish(n, teams, config):
    g = carrom_game(n, teams, **{**config, "boards": 2})
    rng = random.Random(n)
    for _ in range(1500):
        if g.over:
            break
        g.shoot(*choose_shot(g, rng))
    assert g.over


def test_fuzz_no_coin_is_lost_and_every_match_ends(monkeypatch):
    """300 random rule sets; each shot pockets a random handful, sometimes with the striker."""
    monkeypatch.setattr(carrom, "DRY_SHOTS_LIMIT", 12)
    rng = random.Random(11)
    for case in range(300):
        n = rng.choice((2, 3, 4))
        teams = n == 4 and rng.random() < 0.5
        config = {k: rng.choice(v) for k, v in carrom.CHOICES.items()}
        config.update(boards=rng.randint(1, 4), target=rng.choice((0, 0, 10, 25)), rounds=rng.randint(1, 4),
                      owners=[rng.choice(("white", "black", "both")) for _ in range(n)],
                      **{k: rng.choice((0, 1, 1, 2, 3, 5, 7, 10, 25, 50)) for k in ("white_points", "black_points", "queen_points")})
        g = carrom_game(n, teams, seed=case, **config)
        size = 18 if g.config["queen"] == "off" else 19
        if g.knockout:
            size = total(g)
        for step in range(4000):
            if g.over:
                break
            assert total(g) == size, (case, config, g.last)
            assert g.players[g.current].left is False
            roll = rng.random()
            if roll < 0.03:
                g.pass_turn()
            elif roll < 0.033:
                g.forfeit(rng.choice(g.order))
            else:
                many = rng.choices((0, 1, 2, 3), (55, 30, 10, 5))[0]
                shot(g, *rng.sample([c["id"] for c in g.coins], min(many, len(g.coins))), foul=rng.random() < 0.12)
            assert all(p >= 0 for p in g.points) and all(v >= 0 for s in g.stats.values() for v in s.values())
            json.dumps(g.to_dict())
        assert g.over, (case, config)
        assert (g.winner_team in (0, 1)) if teams else sorted(g.ranks) == sorted(g.order), (case, config)


# --------------------------------------------------------------- knockout
def knockout(n=2, teams=False, **config):
    return carrom_game(n, teams, match="knockout", queen="off", **config)


def play_round(g, want):
    """Pocket the whole board so that each side takes want[side] coins."""
    want, n = list(want), len(g.boards)
    assert sum(want) == len(g.coins)
    for _ in range(200):
        if g.over or len(g.boards) > n:
            return
        side = g.side_of[g.current]
        take = min(want[side], 2 if sum(want) > 2 else 1)
        want[side] -= take
        shot(g, *[c["id"] for c in g.coins][:take])
    raise AssertionError("the round never ended")


def test_knockout_everyone_stakes_what_the_lowest_has():
    g = knockout(3)
    play_round(g, (9, 6, 3))
    assert g.stake == 3 and g.points == [6, 3, 0] and len(g.coins) == 9 and not g.over
    assert g.boards[0]["points"] == [9, 6, 3] and g.boards[0]["out"] == []


def test_knockout_player_without_coins_is_out_and_watches():
    g = knockout(3)
    play_round(g, (9, 6, 3))
    play_round(g, (5, 4, 0))                     # third player wins nothing back
    third = g.order[2]
    assert g.knocked == [third] and g.boards[1]["out"] == [third] and not g.over
    assert g.stake == 7 and g.points == [4, 0, 0] and len(g.coins) == 14
    for _ in range(6):
        assert g.current != third
        shot(g)
    play_round(g, (14, 0, 0))
    assert g.over and g.ranks == g.order and g.points == [18, 0, 0]


@pytest.mark.parametrize("n,teams", [(2, False), (4, True)])
def test_knockout_two_sides(n, teams):
    g = knockout(n, teams)
    play_round(g, (11, 7))
    assert g.stake == 7 and g.points == [4, 0] and len(g.coins) == 14
    play_round(g, (0, 14))
    assert not g.over and g.stake == 4 and g.points == [0, 10]
    play_round(g, (0, 8))
    assert g.over and g.points == [0, 18]
    if teams:
        assert g.winner_team == 1
    else:
        assert g.ranks[0] == g.order[1]


def test_knockout_round_limit_most_coins_wins():
    g = knockout(3, max_rounds=2)
    play_round(g, (9, 6, 3))
    play_round(g, (0, 0, 9))
    assert g.over and len(g.boards) == 2 and g.ranks == [g.order[2], g.order[0], g.order[1]]


def test_knockout_coins_of_a_player_who_leaves_stay_in_play():
    g = knockout(3)
    play_round(g, (9, 6, 3))
    g.forfeit(g.order[0])
    assert not g.over and total(g) == 18 and g.current != g.order[0]
    play_round(g, (0, 5, 4))
    assert total(g) == 18 and g.stake == 4 and len(g.coins) == 4 * 2 + 6


def test_knockout_coins_can_have_different_points():
    g = carrom_game(2, match="knockout", queen="free", white_points=2, black_points=1, queen_points=5)
    assert total(g) == 9 * 2 + 9 + 5
    ids = {k: [c["id"] for c in g.coins if c["kind"] == k] for k in ("white", "black", "queen")}
    shot(g, *ids["white"], *ids["queen"])        # 18 + 5
    shot(g)
    shot(g, *ids["black"])                       # 9
    assert g.boards[0]["points"] == [23, 9] and g.stake == 9 and g.points == [14, 0]
    kinds = [c["kind"] for c in g.coins]
    assert kinds.count("white") * 2 + kinds.count("black") + kinds.count("queen") * 5 == 18 and total(g) == 32
    assert len({(c["x"], c["y"]) for c in g.coins}) == len({c["id"] for c in g.coins}) == len(g.coins)


def test_knockout_stakes_always_buy_a_coin():
    g = carrom_game(2, match="knockout", queen="off", white_points=5, black_points=7)
    g.coins, g.points, g.pot, g.boards = [], [2, 106], 0, [{}]
    assert g._next_round() and g.coins and total(g) == 108 and g.points[0] == 0


# =============================================================== snakes & ladders: boards
def board(snakes_=(), ladders=(), w=10, h=10, **more):
    return {"w": w, "h": h, "snakes": [{"from": a, "to": b} for a, b in snakes_],
            "ladders": [{"from": a, "to": b} for a, b in ladders], **more}


def snakes_game(n=2, b=None, seed=1, **config):
    return SnakesGame(players(n), rng=random.Random(seed), config=config, board=b or CLASSIC)


def test_classic_board_is_valid():
    assert check_board(CLASSIC) == CLASSIC and len(CLASSIC["snakes"]) == 8 and len(CLASSIC["ladders"]) == 7


@pytest.mark.parametrize("w,h", [(5, 5), (6, 6), (8, 8), (10, 10), (12, 12), (15, 15), (5, 15), (9, 7)])
def test_every_board_size(w, h):
    b = random_board({"w": w, "h": h, "snakes": w * h // 12, "ladders": w * h // 12, "seed": 1})
    again = check_board(b)
    assert len(again["snakes"]) == len(again["ladders"]) == w * h // 12
    for numbering in snakes.NUMBERINGS:
        for corner in snakes.CORNERS:
            at = [cell({**b, "numbering": numbering, "corner": corner}, n) for n in range(1, w * h + 1)]
            assert sorted(at) == sorted((x, y) for x in range(w) for y in range(h)), "each number has its own square"
    g = snakes_game(3, b)
    for _ in range(20000):
        if g.over:
            break
        g.roll()
    assert g.over and g.goal == w * h


def test_numbering():
    b = board()
    assert [cell(check_board(b), n) for n in (1, 10, 11, 20, 100)] == [(0, 9), (9, 9), (9, 8), (0, 8), (0, 0)]
    b = check_board(board(numbering="straight", corner="tr"))
    assert [cell(b, n) for n in (1, 10, 11, 100)] == [(9, 0), (0, 0), (9, 1), (0, 9)]


@pytest.mark.parametrize("bad,why", [
    (board([(98, 12), (98, 5)]), "start on square 98"),
    (board([(50, 12)], [(50, 70)]), "start on square 50"),
    (board([(50, 12)], [(12, 40)]), "ends one"),
    (board([(12, 50)]), "head must be above"), (board([(30, 30)]), "head must be above"),
    (board([], [(50, 12)]), "top must be above"), (board([(100, 4)]), "finish square"),
    (board([(101, 4)]), "must be a number"), (board([(40, 0)]), "must be a number"),
    (board([(97 - i, 3 + i) for i in range(6)]), "stuck"),
    (board([(60 + i, 2) for i in range(21)]), "Too many"), (board(w=4), "Width"), (board(h=16), "Height"),
    (board(w="10"), "Width"), (board(w=float("inf")), "Width"), (board(w=float("nan")), "Width"), (board(w=True), "Width"),
    (board(w=9.5), "Width"), (None, "Bad board"), ([], "Bad board"), ({**board(), "snakes": "x"}, "Too many"),
    ({**board(), "snakes": [5]}, "Bad board"), ({**board(), "ladders": [{"from": [], "to": {}}]}, "must be a number"),
])
def test_invalid_boards(bad, why):
    with pytest.raises(GameError, match=why):
        check_board(bad)


def test_board_looks_are_cleaned():
    b = check_board({**board([(50, 4)]), "theme": "<script>", "evil": 1})
    assert b["theme"] == "classic" and "evil" not in b
    raw = board([(50, 4)])
    raw["snakes"][0].update(color="red; }", style=[])
    assert check_board(raw)["snakes"][0]["color"].startswith("#")


def test_a_board_must_be_winnable_with_the_chosen_dice():
    wall = board([(60 + i, 10 + i) for i in range(4)])
    check_board(wall)
    with pytest.raises(GameError, match="stuck"):
        check_board(wall, {"sides": 4})


@pytest.mark.parametrize("level", snakes.LEVELS)
def test_random_boards(level):
    seen = set()
    for seed in range(5):
        options = {"level": level, "snakes": 10, "ladders": 8, "seed": seed, "no_cross": seed % 2 == 0}
        b = random_board(options)
        check_board(b)
        assert (len(b["snakes"]), len(b["ladders"])) == (10, 8) and b["missed"] == 0
        assert random_board(options) == b, "same seed, same board"
        seen.add(snakes.board_id(b))
    assert len(seen) == 5


def test_random_board_lengths_locks_and_limits():
    short = random_board({"snake_len": "short", "ladder_len": "long", "level": "random", "seed": 2})
    assert all(s["from"] - s["to"] <= 28 for s in short["snakes"]) and all(x["to"] - x["from"] >= 45 for x in short["ladders"])
    keep = {"snakes": [{"from": 98, "to": 12, "color": "#123456", "style": "dots"}], "ladders": [{"from": 4, "to": 38}]}
    for seed in range(5):
        b = random_board({"keep": keep, "seed": seed, "snakes": 5, "ladders": 5})
        assert b["snakes"][0] == keep["snakes"][0] and b["ladders"][0]["to"] == 38 and len(b["snakes"]) == 5
    assert random_board()["seed"] != random_board()["seed"]
    for bad in ({"snakes": 99}, {"w": 3}, {"snakes": "x"}, {"keep": {"snakes": [{"from": 1, "to": 9}]}}):
        with pytest.raises(GameError):
            random_board(bad)


def test_board_id_ignores_looks_and_order():
    b = copy.deepcopy(CLASSIC)
    b["snakes"].reverse()
    b["theme"] = "space"
    assert snakes.board_id(b) == snakes.board_id(CLASSIC)
    b["snakes"][0]["to"] += 1
    assert snakes.board_id(b) != snakes.board_id(CLASSIC)


# =============================================================== snakes & ladders: rules
def at(g, **squares):
    for c, n in squares.items():
        g.players[c].score = n


def test_ladder_snake_and_extra_turn():
    g = snakes_game()
    g.roll(4)
    assert g.players["red"].score == 25 and g.last["via"] == "ladder" and g.current == "yellow"
    at(g, yellow=24)
    g.roll(3)
    assert g.players["yellow"].score == 5 and g.last["via"] == "snake" and g.current == "red"
    g.roll(6)
    assert g.current == "red"
    g = snakes_game(extra="none")
    g.roll(6)
    assert g.current == "yellow"


def test_three_sixes_cancel_only_when_chosen():
    g = snakes_game()
    for _ in range(3):
        g.roll(6)
    assert g.last["cancelled"] and g.players["red"].score == 12 and g.current == "yellow"
    g = snakes_game(three_cancel=False)
    for _ in range(3):
        g.roll(6)
    assert g.players["red"].score == 18 and g.current == "red"


@pytest.mark.parametrize("finish,square,over", [("exact", 97, False), ("pass", 100, True), ("bounce", 98, False)])
def test_finish_rules(finish, square, over):
    g = snakes_game(finish=finish)
    at(g, red=97)
    g.roll(5)
    assert g.players["red"].score == square and g.over is over
    assert bool(g.last.get("stuck")) == (finish == "exact") and bool(g.last.get("bounce")) == (finish == "bounce")


def test_exact_finish_and_places():
    g = snakes_game(3)
    at(g, red=97)
    g.roll(3)
    assert g.last["finished"] == "red" and not g.over and g.to_dict()["finished"] == ["red"] and g.current == "green"
    at(g, yellow=95)
    g.roll(1)
    g.roll(5)
    assert g.over and g.ranks == ["red", "yellow", "green"]
    g = snakes_game(3, win="first")
    at(g, red=97, yellow=50)
    g.roll(3)
    assert g.over and g.ranks == ["red", "yellow", "green"]


def test_two_dice_use_one_near_an_exact_finish():
    g = snakes_game(dice=2)
    g.roll()
    assert len(g.last["faces"]) == 2 and g.last["dice"] == sum(g.last["faces"])
    g = snakes_game(dice=2)
    at(g, red=99)
    for _ in range(200):
        if g.over:
            break
        at(g, yellow=0)
        g.roll()
    assert g.over, "99 can still finish"
    g = snakes_game(dice=2)
    g.roll(8)                                                       # a double rolls again
    assert g.current == "red"


def test_other_dice_sizes():
    g = snakes_game(sides=12)
    g.roll(12)
    assert g.players["red"].score == 12 and g.current == "red"
    g = snakes_game(sides=4)
    assert all(1 <= g.roll() <= 4 for _ in range(50) if not g.over)


def test_snake_skip_and_ladder_extra():
    g = snakes_game(3, snake="skip")
    at(g, red=24)
    g.roll(3)
    assert g.last["skip"] and g.to_dict()["skip"] == ["red"]
    g.roll(1)
    g.roll(1)
    assert g.current == "green", "red misses one turn"
    g.roll(1)
    g.roll(1)
    assert g.current == "red"
    g = snakes_game(ladder="extra")
    g.roll(4)
    assert g.current == "red"


def test_best_of_three():
    g = snakes_game(best_of=3)
    at(g, red=97)
    g.roll(3)
    assert g.last["round"] == {"n": 1, "winner": "red", "wins": {"red": 1, "yellow": 0}}
    assert not g.over and g.players["red"].score == g.players["yellow"].score == 0 and g.round == 2
    at(g, yellow=97)
    g.roll(3)
    at(g, red=97)
    g.roll(3)
    assert g.over and g.ranks == ["red", "yellow"]


def test_minutes_and_forfeit():
    g = snakes_game(3, minutes=5)
    at(g, red=10, green=60, yellow=30)
    g.ends_at = time.time() - 1
    g.roll(1)
    assert g.over and g.ranks == ["green", "yellow", "red"]
    g = snakes_game(3)
    g.forfeit("red")
    assert g.current == "green"
    g.forfeit("yellow")
    assert g.over and g.ranks == ["green", "yellow", "red"]


def test_snakes_fuzz():
    rng = random.Random(8)
    for case in range(150):
        n, w, h = rng.choice((2, 3, 4)), rng.randint(5, 12), rng.randint(5, 12)
        config = {k: rng.choice(v) for k, v in snakes.CHOICES.items()}
        config.update(dice=rng.randint(1, 2), sides=rng.choice((4, 6, 8, 12)), best_of=rng.choice((1, 3)))
        b = random_board({"w": w, "h": h, "snakes": w * h // 14, "ladders": w * h // 14, "seed": case, "level": "random"})
        try:
            g = snakes_game(n, b, seed=case, **config)
        except GameError:
            continue                                                # can't be won with those dice: refused up front
        for _ in range(60000):
            if g.over:
                break
            g.roll()
            assert 0 <= g.players[g.last["color"]].score <= g.goal
            if rng.random() < 0.002:
                g.over or g.forfeit(rng.choice(g.order))
        assert g.over and sorted(g.ranks) == sorted(g.order), (case, config)


# =============================================================== rooms
@pytest.fixture
def client(monkeypatch):
    """Animations and thinking take no time here."""
    for name in ("BOT_ROLL_DELAY", "BOT_AIM_DELAY"):
        monkeypatch.setattr(rooms.Room, name, 0)
    for cls in (SnakesGame, CarromGame):
        monkeypatch.setattr(cls, "anim_seconds", lambda self: 0)
    with TestClient(asgi_app) as c:
        yield c


@contextlib.contextmanager
def sockets(client, n=1):
    """Logged-in players. Always closed: an open socket makes TestClient wait forever when a test fails."""
    tokens = [register(client)[1] for _ in range(n)]
    socks = []
    try:
        for t in tokens:
            socks.append(auth_ws(client, t))
        yield list(zip(socks, tokens)) if n > 1 else (socks[0], tokens[0])
    finally:
        for ws in socks:
            with contextlib.suppress(Exception):
                ws.__exit__(None, None, None)


def playing(m):
    return m["status"] == "playing"


def private_room(socks, kind, **more):
    """First socket hosts; everyone joins; started."""
    (a, _), *others = socks
    a.send_json({"type": "create", "kind": kind, "mode": "online", "players": len(socks), **more})
    code = recv_until(a, "joined")["code"]
    for ws, _ in others:
        ws.send_json({"type": "join", "code": code})
        recv_until(ws, "joined")
    a.send_json({"type": "start"})
    states = [recv_until(ws, "state", playing) for ws, _ in socks]
    return code, states


@pytest.mark.parametrize("kind", ["snakes", "carrom"])
def test_game_with_computers_is_saved_under_its_kind(client, monkeypatch, kind):
    monkeypatch.setattr(carrom, "DRY_SHOTS_LIMIT", 5)
    with sockets(client) as (ws, token):
        ws.send_json({"type": "create", "kind": kind, "mode": "bots", "players": 3, "config": {"win": "first"}})
        st = recv_until(ws, "state", playing)
        assert st["kind"] == kind and len(st["players"]) == 3
        rng = random.Random(2)
        for _ in range(3000):
            if st["game"]["over"]:
                break
            if st["game"]["turn"] in st["you"]:
                ws.send_json({"type": "roll"} if kind == "snakes" else
                             {"type": "shoot", "pos": rng.random(), "dx": rng.uniform(-1, 1), "dy": -1, "power": 0.9})
                m = ws.receive_json()
                while m["type"] not in ("state", "error"):
                    m = ws.receive_json()
                if m["type"] == "state":
                    st = m
            else:
                st = recv_until(ws, "state")
        assert st["game"]["over"] and len(st["game"]["ranks"]) == 3
        recv_until(ws, "stats_changed")
        data = client.get(f"/api/history?kind={kind}", headers=H(token)).json()
        assert data["games"][0]["kind"] == kind and data["stats"]["played"] == 1
        assert client.get("/api/history?kind=ludo", headers=H(token)).json()["games"] == []
        assert len(client.get("/api/history", headers=H(token)).json()["games"]) == 1
        assert client.get(f"/api/leaderboard?kind={kind}", headers=H(token)).status_code == 200


@pytest.mark.parametrize("n", [2, 3, 4])
def test_private_carrom_room_stays_in_sync(client, n):
    with sockets(client, n) as socks:
        _, states = private_room(socks, "carrom", config={"white_points": 20, "boards": 2})
        assert all(s["game"]["config"]["white_points"] == 20 and len(s["game"]["coins"]) == 19 for s in states)
        assert [s["you"] for s in states] == [[c] for c in SEATS_BY_COUNT[n]]
        socks[-1][0].send_json({"type": "shoot", "pos": 0.5, "dx": 0, "dy": -1, "power": 1})
        assert recv_until(socks[-1][0], "error")["message"] == "Not your turn"
        a = socks[0][0]
        a.send_json({"type": "roll"})
        assert "dice" in recv_until(a, "error")["message"]
        a.send_json({"type": "shoot", "pos": 0.5, "dx": 0.05, "dy": -1, "power": 1})
        seen = [recv_until(ws, "state", lambda m: m["game"]["last"])["game"] for ws, _ in socks]
        assert seen[0]["last"]["type"] == "shot" and all(s == seen[0] for s in seen)
        a.send_json({"type": "message", "text": "good luck"})
        assert all(recv_until(ws, "message")["text"] == "good luck" for ws, _ in socks)
        a.send_json({"type": "voice", "on": True})
        assert recv_until(socks[1][0], "state", lambda m: m["voice"])["voice"][0]["colors"] == ["red"]


def test_official_doubles_room(client):
    with sockets(client) as (ws, _):
        ws.send_json({"type": "create", "kind": "carrom", "mode": "bots", "players": 4, "teams": True, "config": OFFICIAL})
        game = recv_until(ws, "state", playing)["game"]
        assert game["config"]["target"] == 25 and game["owners"] == ["white", "black"]
        assert game["sides"] == [["red", "yellow"], ["green", "blue"]]


def test_custom_board_room(client):
    b = board([(20, 3)], [(2, 22)], w=5, h=5, theme="space")
    with sockets(client, 2) as socks:
        _, states = private_room(socks, "snakes", board={"name": "  My   board ", "data": b}, config={"finish": "pass"})
        st = states[1]
        assert st["board"]["name"] == "My board" and st["game"]["goal"] == 25 and st["game"]["board"]["theme"] == "space"
        socks[0][0].send_json({"type": "roll"})
        last = recv_until(socks[1][0], "state", lambda m: m["game"]["last"])["game"]["last"]
        assert last["type"] == "step" and 1 <= last["dice"] <= 6, "the server rolls"


def test_bad_boards_and_modes_are_refused_without_leaving_a_room(client):
    with sockets(client) as (ws, _):
        before = len(asgi_app.state.manager.rooms)
        wall = board([(60 + i, 10 + i) for i in range(4)])
        for msg in ({"kind": "snakes", "board": {"data": board([(5, 50)])}}, {"kind": "snakes", "board": {"data": None}},
                    {"kind": "snakes", "board": {"data": wall}, "config": {"sides": 4}},
                    {"kind": "snakes", "mode": "practice"}):
            ws.send_json({"type": "create", "mode": "bots", "players": 2, **msg})
            recv_until(ws, "error")
        assert len(asgi_app.state.manager.rooms) == before
        ws.send_json({"type": "create", "mode": "bots", "kind": ["x"], "players": 2, "config": "junk"})
        assert recv_until(ws, "state")["kind"] == "ludo"


def test_quick_match_only_joins_the_same_game(client):
    with sockets(client, 2) as [(a, _), (b, _)]:
        a.send_json({"type": "quick", "kind": "snakes"})
        one = recv_until(a, "joined")["code"]
        b.send_json({"type": "quick", "kind": "carrom"})
        assert recv_until(b, "joined")["code"] != one
        b.send_json({"type": "leave"})
        b.send_json({"type": "quick", "kind": "snakes"})
        assert recv_until(b, "joined")["code"] == one


def test_lobby_seats_and_ready(client):
    with sockets(client, 2) as [(a, _), (b, _)]:
        a.send_json({"type": "create", "kind": "carrom", "mode": "online", "players": 4, "teams": True, "config": OFFICIAL})
        code = recv_until(a, "joined")["code"]
        b.send_json({"type": "join", "code": code})
        assert recv_until(b, "state")["you"] == ["green"]
        b.send_json({"type": "seat", "color": "yellow"})
        st = recv_until(b, "state", lambda m: m["you"] == ["yellow"])
        assert [p.get("empty", False) for p in st["players"]] == [False, True, False, True]
        for bad in ("red", "pink", None, [], {}):
            b.send_json({"type": "seat", "color": bad})
            assert recv_until(b, "error")["message"] == "That seat is taken"
        b.send_json({"type": "ready"})
        st = recv_until(a, "state", lambda m: not m["players"][2].get("empty") and m["players"][2]["ready"])
        assert not st["players"][0]["ready"]
        b.send_json({"type": "ready", "on": False})
        recv_until(a, "state", lambda m: not m["players"][2].get("empty") and not m["players"][2]["ready"])
        for color in ("green", "blue"):
            a.send_json({"type": "add_bot", "color": color})
        a.send_json({"type": "start"})
        st = recv_until(b, "state", playing)
        assert st["game"]["sides"][0] == ["red", "yellow"] and st["you"] == ["yellow"]
        b.send_json({"type": "seat", "color": "green"})
        recv_until(b, "error")


def test_reconnecting_brings_the_same_board_back(client):
    with sockets(client, 2) as socks:
        (a, ta), (b, _) = socks
        a.send_json({"type": "create", "kind": "carrom", "mode": "online", "players": 2})
        joined = recv_until(a, "joined")
        b.send_json({"type": "join", "code": joined["code"]})
        recv_until(b, "joined")
        a.send_json({"type": "start"})
        recv_until(a, "state", playing)
        a.send_json({"type": "shoot", "pos": 0.4, "dx": 0.1, "dy": -1, "power": 1})
        before = recv_until(b, "state", lambda m: m["game"] and m["game"]["last"])["game"]
        a.__exit__(None, None, None)
        back = auth_ws(client, ta)
        try:
            back.send_json({"type": "rejoin", "code": joined["code"], "session": joined["session"]})
            st = recv_until(back, "state")
            assert st["game"]["coins"] == before["coins"] and st["game"]["stats"] == before["stats"] and st["you"] == ["red"]
        finally:
            back.__exit__(None, None, None)


def test_human_timeout_passes_the_turn(client):
    with sockets(client, 2) as socks:
        code, _ = private_room(socks, "carrom")
        room = asgi_app.state.manager.rooms[code]
        room.rules.turn_seconds = 0
        client.portal.call(room.schedule)
        st = recv_until(socks[1][0], "state", lambda m: m["game"]["last"])
        assert st["game"]["last"] == {"type": "timeout", "color": "red"} and st["game"]["version"] == 1
        assert len(st["game"]["coins"]) == 19
        room.rules.turn_seconds = 30


def test_practice_room(client):
    with sockets(client) as (ws, token):
        ws.send_json({"type": "create", "kind": "carrom", "mode": "practice", "config": {"layout": "queen"}})
        st = recv_until(ws, "state")
        assert st["status"] == "playing" and st["deadline"] is None and len(st["game"]["coins"]) == 4 and st["game"]["practice"]
        ws.send_json({"type": "arrange", "layout": "full"})
        assert len(recv_until(ws, "state")["game"]["coins"]) == 19
        ws.send_json({"type": "arrange", "coins": [{"kind": "white", "x": 500, "y": 400}]})
        assert recv_until(ws, "state")["game"]["coins"] == [{"id": 1, "kind": "white", "x": 500, "y": 400}]
        ws.send_json({"type": "arrange", "coins": [{"kind": "white", "x": 1, "y": 1}]})
        recv_until(ws, "error")
        ws.send_json({"type": "shoot", "pos": 0.5, "dx": 0.5, "dy": -1, "power": 0.5})
        assert recv_until(ws, "state")["game"]["turn"] == "red"
        ws.send_json({"type": "leave"})
        ws.send_json({"type": "ping"})
        recv_until(ws, "pong")
        assert client.get("/api/history", headers=H(token)).json()["games"] == []


# --------------------------------------------------------------- moving snakes and ladders
def test_shuffle_moves_every_piece_and_keeps_its_look():
    g = snakes_game(3, shuffle=30)
    assert g.config["shuffle"] == 30 and g.shuffle_at and not g.shuffle_due()
    assert snakes.clean_config({"shuffle": 3})["shuffle"] == snakes.SHUFFLE_MIN
    for c, at in zip(g.order, (27, 4, 0)):
        g.players[c].score = at
    old, version = g.board, g.version
    assert g.shuffle()
    assert g.version == version + 1 and g.last["type"] == "shuffle" and g.last["old"] is old
    new = g.board
    assert check_board(new) and len(new["snakes"]) == 8 and len(new["ladders"]) == 7
    assert [(s["color"], s["style"]) for s in new["snakes"]] == [(s["color"], s["style"]) for s in old["snakes"]]
    assert {s["from"] for s in new["snakes"]} != {s["from"] for s in old["snakes"]}
    assert not {27, 4} & {i["from"] for i in new["snakes"] + new["ladders"]}
    assert g.snakes == {s["from"]: s["to"] for s in new["snakes"]} and g.anim_seconds() == snakes.SHUFFLE_SECONDS
    json.dumps(g.to_dict())


def test_shuffle_is_off_unless_chosen():
    g = snakes_game(2)
    assert g.shuffle_at is None and not g.shuffle_due() and g.to_dict()["shuffle_at"] is None


# =============================================================== three men's morris
from app.morris import MorrisGame, best_move, clean_config as morris_config  # noqa: E402


def morris_game(**config):
    return MorrisGame(players(2), rng=random.Random(1), config=config)


def test_morris_place_then_move_and_win_with_a_line():
    g = morris_game()
    a, b = g.order
    for to in (0, 3, 1, 5):                     # a: 0 1, b: 3 5
        g.play(to)
    assert g.current == a
    g.play(8)                                   # a has placed all three
    g.play(7)
    with pytest.raises(GameError):
        g.play(2)                               # everything is placed: placing again is wrong
    with pytest.raises(GameError):
        g.play(6, 8)                            # 8 and 6 are not joined by a line
    g.play(4, 8)                                # along the diagonal to the middle
    assert g.last["type"] == "slide" and g.current == b
    g.play(8, 7)
    g.play(2, 4)                                # 0 1 2: a line
    assert g.over and g.ranks == [a, b] and g.last["line"] == [0, 1, 2] and not g.draw


def test_morris_rules_options():
    g = morris_game(centre="closed")
    with pytest.raises(GameError):
        g.play(4)
    g = morris_game(lines="straight")
    for to in (0, 1, 4, 2, 8):
        g.play(to)
    assert not g.over                           # a diagonal does not count
    g = morris_game(moves="anywhere")
    for to in (0, 3, 1, 5, 6, 7):
        g.play(to)
    g.play(2, 6)                                # a jump across the board
    assert g.over
    assert morris_config({"best_of": 2, "limit": 3, "moves": "fly"}) == {**morris_config(None), "best_of": 3, "limit": 10}


def test_morris_best_of_three_and_draws():
    g = morris_game(best_of=3, limit=10)
    a, b = g.order
    for to in (0, 3, 1, 5, 2):
        g.play(to)
    assert not g.over and g.wins[a] == 1 and g.round == 2 and g.current == b and not any(g.board)
    g = morris_game(limit=10)
    rng = random.Random(3)
    while not g.over:
        g.auto_move("easy" if rng.random() < 0.5 else "medium")
    assert g.over and (g.draw or g.ranks)


def test_morris_computer_takes_a_win_and_blocks_one():
    view = (0, 0, None, 1, 1, None, None, None, None)
    assert best_move(view, 0, (2, 2), morris_config(None), False, "hard", random.Random(1)) == (None, 2)
    assert best_move(view, 1, (2, 2), morris_config(None), False, "hard", random.Random(1)) == (None, 5)
    view = (0, 0, None, 1, None, None, None, 1, None)   # the second player has no win: block at 2
    assert best_move(view, 1, (2, 2), morris_config(None), False, "hard", random.Random(1)) == (None, 2)


def test_morris_in_a_room_with_the_computer():
    with TestClient(asgi_app) as client:
        _, token = register(client)
        ws = auth_ws(client, token)
        try:
            ws.send_json({"type": "create", "kind": "morris", "mode": "bots", "players": 4, "config": {"bots": "easy"}})
            st = recv_until(ws, "state", lambda m: m["status"] == "playing")
            assert len(st["players"]) == 2 and st["game"]["board"] == [None] * 9
            ws.send_json({"type": "morris", "to": 4})
            st = recv_until(ws, "state", lambda m: m["game"]["board"].count(None) == 7, limit=200)
            assert st["game"]["board"][4] == "red"
        finally:
            ws.__exit__(None, None, None)


# =============================================================== fight
from app import fight as fightmod  # noqa: E402
from app.fight import FightGame  # noqa: E402


def fight_game(**config):
    a, b = Player("red", "A"), Player("yellow", "B")
    g = FightGame([a, b], rng=random.Random(2), config=config)
    g.phase = "fight"
    g.f["red"].x, g.f["yellow"].x = -0.45, 0.45
    return g


def press(g, c, a=None, **inp):
    g.set_input(c, {"f": 0, "s": 0, "run": False, "cr": False, "bl": False, **inp, **({"a": a} if a else {})})


def run_ticks(g, n):
    ev = []
    for _ in range(n):
        ev += g.step()
    return ev


def test_fight_jab_hits_the_head_and_costs_stamina():
    g = fight_game()
    press(g, "red", "punch")
    ev = run_ticks(g, 8)
    hit = next(e for e in ev if e["k"] == "hit")
    assert hit["mv"] == "jab" and hit["c"] == "yellow" and hit["part"] in ("head", "chest")
    y = g.f["yellow"]
    assert y.hp < 100 and y.parts[hit["part"]] < fightmod.PART_HP[hit["part"]]
    assert g.f["red"].stats["hits"] == 1 and g.f["red"].stamina < 100


def test_fight_guard_duck_jump_and_parry():
    g = fight_game()
    g.f["yellow"].guard_age = 50
    press(g, "yellow", bl=True)
    g.f["yellow"].guard_age = 50                 # an old guard: blocks, no parry
    press(g, "red", "kick")
    ev = run_ticks(g, 14)
    assert any(e["k"] == "block" for e in ev) and g.f["yellow"].hp > 99
    g = fight_game()
    press(g, "yellow", cr=True)
    press(g, "red", "kick", f=1)                  # roundhouse is high: ducking makes it miss
    ev = run_ticks(g, 16)
    assert any(e["k"] == "miss" and e["why"] == "duck" for e in ev)
    g = fight_game()
    press(g, "red", "kick", cr=True)              # low kick
    press(g, "yellow", "jump")
    ev = run_ticks(g, 12)
    assert any(e["k"] == "miss" and e["why"] == "jump" for e in ev)
    g = fight_game()
    press(g, "red", "punch")
    run_ticks(g, 2)
    press(g, "yellow", bl=True)                   # a guard raised just in time parries
    ev = run_ticks(g, 6)
    assert any(e["k"] == "parry" for e in ev) and g.f["red"].state == "stun"


def test_fight_hurt_legs_slow_you_and_a_knockout_wins_the_round():
    g = fight_game(rounds=1)
    y = g.f["yellow"]
    fast = y.foot_speed()
    y.parts["lleg"] = y.parts["rleg"] = 0
    assert y.foot_speed() < fast * 0.7
    y.hp = 3
    press(g, "red", "heavy")
    run_ticks(g, 20)
    assert g.over and g.ranks[0] == "red" and not g.draw


def test_fight_round_on_time_and_clean_config():
    g = fight_game(rounds=3, seconds=30)
    g.f["yellow"].hp = 80
    g.clock = 1
    ev = run_ticks(g, 1)
    assert any(e["k"] == "round" and e["winner"] == "red" for e in ev) and g.phase == "roundend" and g.wins["red"] == 1
    run_ticks(g, int(3.3 * fightmod.TICK))
    assert g.round == 2 and g.f["yellow"].hp == 100
    cfg = fightmod.clean_config({"rounds": 4, "seconds": 5, "arena": "moon", "weapons": "off",
                                 "picks": {"red": {"fighter": "brock", "weapon": "sword", "look": {"top": "#ff0000", "shoes": "red"}}}})
    assert cfg["rounds"] == 5 and cfg["seconds"] == 30 and cfg["arena"] == "ring"
    assert cfg["picks"]["red"] == {"fighter": "brock", "weapon": "none", "look": {"top": "#ff0000"}}


def test_fight_bots_finish_a_match():
    a, b = Player("red", "A", is_bot=True), Player("yellow", "B", is_bot=True)
    g = FightGame([a, b], rng=random.Random(5), config={"level": "hard", "seconds": 30})
    for _ in range(40 * 60 * fightmod.TICK):
        g.step()
        if g.over:
            break
    assert g.over and (g.draw or g.ranks)


def test_fight_rooms_bots_and_training():
    with TestClient(asgi_app) as client:
        _, token = register(client)
        ws = auth_ws(client, token)
        try:
            ws.send_json({"type": "create", "kind": "fight", "mode": "bots",
                          "config": {"level": "easy", "picks": {"red": {"fighter": "mira", "weapon": "staff"}}}})
            st = recv_until(ws, "state", lambda m: m["status"] == "playing")
            assert st["game"]["config"]["picks"]["red"]["weapon"] == "staff" and len(st["players"]) == 2
            snap = recv_until(ws, "fs", lambda m: m["ph"] == "fight", limit=400)
            assert set(snap["f"]) == {"red", "yellow"}
            ws.send_json({"type": "fin", "f": 1, "s": 0, "run": True})
            x0 = snap["f"]["red"][0]
            snap = recv_until(ws, "fs", lambda m: m["f"]["red"][0] > x0 + 0.2, limit=200)
            ws.send_json({"type": "leave"})
            recv_until(ws, "left", lambda m: True, limit=400)
            ws.send_json({"type": "create", "kind": "fight", "mode": "practice", "config": {"dummy": "guard"}})
            st = recv_until(ws, "state", lambda m: m["status"] == "playing", limit=400)
            assert st["game"]["training"] and len(st["players"]) == 1
        finally:
            ws.__exit__(None, None, None)


def test_fight_private_room_picks_ready_and_back_to_lobby():
    with TestClient(asgi_app) as client:
        _, t1 = register(client)
        _, t2 = register(client)
        a, b = auth_ws(client, t1), auth_ws(client, t2)
        try:
            a.send_json({"type": "create", "kind": "fight", "mode": "online", "config": {"arena": "dojo"}})
            st = recv_until(a, "state", lambda m: m["status"] == "lobby")
            code = st["code"]
            b.send_json({"type": "join", "code": code})
            recv_until(b, "state", lambda m: len([p for p in m["players"] if not p.get("empty")]) == 2)
            b.send_json({"type": "fpick", "pick": {"fighter": "diego", "weapon": "shield"}})
            recv_until(b, "state", lambda m: m["config"]["picks"]["yellow"]["fighter"] == "diego")
            a.send_json({"type": "fconfig", "config": {"rounds": 1, "seconds": 30}})
            recv_until(a, "state", lambda m: m["config"]["rounds"] == 1 and m["config"]["arena"] == "dojo")
            a.send_json({"type": "ready"})
            recv_until(a, "state", lambda m: any(p.get("ready") for p in m["players"]))
            b.send_json({"type": "ready"})
            st = recv_until(a, "state", lambda m: m["status"] == "playing", limit=400)
            assert st["game"]["config"]["picks"]["yellow"]["weapon"] == "shield"
            b.send_json({"type": "fin", "f": 1})
            b.send_json({"type": "leave"})
            st = recv_until(a, "state", lambda m: m["status"] == "finished", limit=2000)
            assert st["game"]["ranks"][0] == "red"
        finally:
            a.__exit__(None, None, None)
            b.__exit__(None, None, None)
