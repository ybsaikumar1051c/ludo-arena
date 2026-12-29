"""Battleship: placing, every weapon, extra shots, rounds, hidden information and the computer."""
import json
import random

import pytest

from app.battleship import BattleshipGame, clean_config, fleet_of, ship_cells
from app.game import SEATS_BY_COUNT, GameError, Player


def players(n=2):
    return [Player(c, c) for c in SEATS_BY_COUNT[n]]


# a known 10x10 classic fleet: each ship on its own row, starting at x=0
FLEET = [{"x": 0, "y": 0, "len": 5, "dir": "h"}, {"x": 0, "y": 2, "len": 4, "dir": "h"},
         {"x": 0, "y": 4, "len": 3, "dir": "h"}, {"x": 0, "y": 6, "len": 3, "dir": "h"},
         {"x": 0, "y": 8, "len": 2, "dir": "h"}]


def game(seed=1, placed=True, **config):
    g = BattleshipGame(players(), rng=random.Random(seed), config=config)
    if placed:
        a, b = g.order
        g.place_fleet(a, FLEET)
        g.place_fleet(b, FLEET)
    return g


def ship_cells_of(ships):
    return {c for s in ships for c in ship_cells(s["x"], s["y"], s["len"], s["dir"])}


def test_config_cleaning():
    c = clean_config({"size": 99, "fleet": "nope", "weapons": "x", "best_of": 4, "extra_on_hit": "off"})
    assert c["size"] == 10 and c["fleet"] == "classic" and c["weapons"] == "on" and c["best_of"] == 1
    assert c["extra_on_hit"] is False
    assert clean_config(None)["extra_on_hit"] is True
    assert fleet_of(clean_config({"size": 8})) == [4, 3, 3, 2]
    assert len(fleet_of(clean_config({"size": 12}))) > 5


def test_needs_two_players():
    with pytest.raises(GameError):
        BattleshipGame(players(3))


def test_placement_validation():
    g = game(placed=False)
    a, b = g.order
    assert g.phase == "place"
    bad = [
        FLEET[:-1],                                                    # a ship missing
        FLEET[:-1] + [{"x": 0, "y": 8, "len": 3, "dir": "h"}],          # wrong length
        FLEET[:-1] + [{"x": 9, "y": 8, "len": 2, "dir": "h"}],          # off the grid
        FLEET[:-1] + [{"x": 0, "y": 0, "len": 2, "dir": "v"}],          # overlaps
        FLEET[:-1] + [{"x": 0, "y": 8, "len": 2, "dir": "d"}],          # bad direction
        "nope", [1, 2], FLEET[:-1] + [{"x": "a", "y": 8, "len": 2}],
    ]
    for ships in bad:
        with pytest.raises(GameError):
            g.place_fleet(a, ships)
    with pytest.raises(GameError):
        g.place_fleet("purple", FLEET)
    with pytest.raises(GameError):
        g.fire(0, 0)                                                   # not firing yet
    g.place_fleet(a, FLEET)
    assert g.last == {"type": "placed", "color": a} and g.placed(a) and not g.placed(b)
    with pytest.raises(GameError):
        g.place_fleet(a, FLEET)
    v = g.version
    g.place_random(b)
    assert g.version == v + 1 and g.phase == "fire" and g.current == a


def test_random_fleet_is_valid():
    for size in (8, 10, 12):
        for fleet in ("classic", "small", "big"):
            g = game(placed=False, size=size, fleet=fleet, seed=size)
            for c in g.order:
                g.place_random(c)
            assert g.phase == "fire"


def test_hit_miss_sunk_and_extra_shot():
    g = game()
    a, b = g.order
    last = g.fire(9, 9)                                                # water
    assert last["cells"] == [{"x": 9, "y": 9, "hit": False}] and not last["again"] and g.current == b
    g.fire(9, 9)                                                       # b misses too
    with pytest.raises(GameError):
        g.fire(9, 9)                                                   # a already fired there
    last = g.fire(0, 8)
    assert last["cells"][0]["hit"] and last["again"] and g.current == a and not last["sunk"]
    last = g.fire(1, 8)
    assert last["cells"][0]["sunk"] and last["sunk"] == [{"x": 0, "y": 8, "len": 2, "dir": "h", "cells": [[0, 8], [1, 8]]}]


def test_no_extra_shot_when_off():
    g = game(extra_on_hit=False)
    g.fire(0, 0)
    assert g.current == g.order[1]


def test_bomb():
    g = game()
    a, b = g.order
    last = g.fire(1, 1, "bomb")
    hits = {(c["x"], c["y"]) for c in last["cells"] if c["hit"]}
    assert len(last["cells"]) == 9 and hits == {(0, 0), (1, 0), (2, 0), (0, 2), (1, 2), (2, 2)}
    assert g.uses[a]["bomb"] == 0
    with pytest.raises(GameError):
        g.fire(5, 5, "bomb")
    corner = game().fire(0, 9, "bomb")
    assert len(corner["cells"]) == 4                                    # clipped by the edge


def test_torpedo_stops_at_first_ship():
    g = game()
    last = g.fire(5, 8, "torpedo", "left")                              # row 8 from the right edge
    cells = [(c["x"], c["y"]) for c in last["cells"]]
    assert cells == [(9, 8), (8, 8), (7, 8), (6, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8)]
    assert last["cells"][-1]["hit"] and not any(c["hit"] for c in last["cells"][:-1])
    assert last["from"] == [10, 8] and last["to"] == [1, 8]
    g2 = game()
    miss = g2.fire(9, 3, "torpedo", "h")                                # an empty row: runs right across
    assert len(miss["cells"]) == 10 and not any(c["hit"] for c in miss["cells"])
    with pytest.raises(GameError):
        game().fire(0, 0, "torpedo", "sideways")


def test_radar_counts_without_damage():
    g = game()
    a, b = g.order
    last = g.fire(1, 1, "radar")
    assert last["radar"] == 6 and last["cells"] == [] and g.shots[b] == {} and g.current == b
    assert g.to_dict()["boards"][b]["radars"] == [{"x": 1, "y": 1, "count": 6}]
    assert "x" not in json.dumps(last.get("sunk"))


def test_weapons_off():
    g = game(weapons="off")
    for w in ("bomb", "torpedo", "radar"):
        with pytest.raises(GameError):
            g.fire(3, 3, w, "right")
    with pytest.raises(GameError):
        g.fire(3, 3, "laser")
    with pytest.raises(GameError):
        g.fire(30, 3)
    with pytest.raises(GameError):
        g.fire("x", 3)


def sink_all(g):
    """The current player sinks every enemy ship with single shots."""
    me = g.current
    foe = g.enemy(me)
    for s in g.fleets[foe]:
        for c in s.cells:
            if c not in g.shots[foe]:
                last = g.fire(*c)
    return last


def test_win_single_game():
    g = game()
    a, b = g.order
    last = sink_all(g)
    assert last["win"] == a and g.over and g.ranks == [a, b]
    assert g.to_dict()["boards"][a]["ships"]                            # everything is shown at the end


def test_best_of_three():
    g = game(best_of=3)
    a, b = g.order
    last = sink_all(g)
    assert last["round"]["winner"] == a and g.phase == "place" and g.round == 2 and not g.over
    assert not g.placed(a) and not g.placed(b) and g.shots[b] == {}
    g.place_random(a)
    g.place_random(b)
    assert g.current == b                                               # the other player starts round 2
    sink_all(g)
    assert g.wins == {a: 1, b: 1} and not g.over
    g.place_random(a)
    g.place_random(b)
    sink_all(g)
    assert g.over and g.ranks[0] == a


def test_pass_turn_and_forfeit():
    g = game()
    a, b = g.order
    g.pass_turn()
    assert g.current == b and g.last == {"type": "pass", "color": a}
    g.forfeit(b)
    assert g.over and g.ranks == [a, b]


def test_hidden_information():
    g = game(placed=False)
    a, b = g.order
    g.place_random(a)
    g.place_random(b)
    hidden_b = {tuple(c) for s in g.fleets[b] for c in s.cells}
    g.fire(1, 1, "radar")
    g.pass_turn()
    for _ in range(6):
        if g.current == a:
            g.auto_fire("hard")
        else:
            g.pass_turn()
    view = g.to_dict_for([a])
    assert view["boards"][a]["ships"] and len(view["boards"][a]["ships"]) == len(g.fleets[a])
    shown = ship_cells_of([s for s in view["boards"][b]["ships"]])
    assert all(s["sunk"] for s in view["boards"][b]["ships"])
    hit = {c for c, h in g.shots[b].items() if h}
    assert shown <= hit
    spectator = g.to_dict()
    for c in (a, b):
        assert all(s["sunk"] for s in spectator["boards"][c]["ships"])
    # nothing anywhere names an unhit cell of b's fleet, apart from sunk ships
    unhit = hidden_b - set(g.shots[b])
    text = json.dumps(g.to_dict_for([a]))
    for x, y in unhit:
        assert f"[{x}, {y}]" not in text or any((x, y) in s.cells and s.sunk for s in g.fleets[b])


def test_last_never_leaks():
    for seed in range(5):
        g = game(placed=False, seed=seed)
        for c in g.order:
            g.place_random(c)
        while not g.over:
            last = g.auto_fire("hard")
            foe = last.get("target")
            if foe and not last.get("win"):
                fired = {(c["x"], c["y"]) for c in last["cells"]}
                sunk = {tuple(p) for s in last["sunk"] for p in s["cells"]}
                pos = {(x, y) for x, y in [last.get("from") or [-9, -9], last.get("to") or [-9, -9]]}
                for s in g.fleets[foe]:
                    for cell in s.cells:
                        if cell not in g.shots[foe]:
                            assert cell not in fired | sunk | pos


@pytest.mark.parametrize("size", [8, 10, 12])
@pytest.mark.parametrize("skill", ["easy", "medium", "hard"])
def test_bots_finish(size, skill):
    for seed in range(4):
        g = BattleshipGame(players(), rng=random.Random(seed), config={"size": size, "best_of": 3, "fleet": "big"})
        turns = 0
        while not g.over:
            if g.phase == "place":
                for c in g.order:
                    if not g.placed(c):
                        g.auto_place(c)
                continue
            g.auto_fire(skill)
            turns += 1
            assert turns < 3 * size * size * 3
        assert len(g.ranks) == 2


def test_hard_beats_easy():
    wins = 0
    for seed in range(20):
        g = BattleshipGame(players(), rng=random.Random(seed))
        a, b = g.order
        g.auto_place(a)
        g.auto_place(b)
        while not g.over:
            g.auto_fire("hard" if g.current == a else "easy")
        wins += g.ranks[0] == a
    assert wins >= 15
