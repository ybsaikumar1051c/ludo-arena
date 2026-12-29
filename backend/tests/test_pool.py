"""8-Ball Pool: physics, rules, computer player."""
import math
import random

import pytest

from app import pool
from app.game import SEATS_BY_COUNT, GameError, Player
from app.pool import R, PoolGame, simulate


def players(n=2):
    return [Player(c, c) for c in SEATS_BY_COUNT[n]]


def game(seed=1, **config):
    return PoolGame(players(), rng=random.Random(seed), config=config)


def setup(g, balls, group=None, breaking=False):
    """Lay the table out by hand; `group` is the shooter's group."""
    g.balls = {k: (float(x), float(y)) for k, (x, y) in balls.items()}
    g.breaking = breaking
    g.in_hand = False
    if group:
        g.groups = {g.current: group, g.other(g.current): "stripes" if group == "solids" else "solids"}
    return g


def aim(a, b):
    return math.atan2(b[1] - a[1], b[0] - a[0])


def no_overlap(balls):
    items = list(balls.items())
    return all((ax - bx) ** 2 + (ay - by) ** 2 >= (2 * R - 0.6) ** 2
               for i, (_, (ax, ay)) in enumerate(items) for _, (bx, by) in items[i + 1:])


def test_needs_two_players():
    with pytest.raises(GameError):
        PoolGame(players(3))
    g = game()
    assert g.phase == "aim" and g.in_hand and g.breaking and len(g.balls) == 16
    assert no_overlap(g.balls)


def test_config_is_cleaned():
    assert pool.clean_config({"best_of": 4, "rules": "x"}) == {"rules": "casual", "bots": "medium", "best_of": 5}
    assert pool.clean_config(None)["best_of"] == 1


def test_physics_sanity():
    balls = pool.rack(random.Random(3))
    res = simulate(balls, pool.V_MAX, 3.0, 0, 0)
    assert res["steps"] < pool.MAX_STEPS               # everything came to rest
    assert res["first"] is not None
    end = res["balls"]
    assert no_overlap(end)
    assert all(-1 <= x <= pool.W + 1 and -1 <= y <= pool.H + 1 for x, y in end.values())
    assert len(end) + len(res["potted"]) == 16
    # frames: the first has every ball, each later one only what moved
    assert len(res["frames"][0]) == 48 and all(len(f) % 3 == 0 for f in res["frames"])


def test_slow_ball_stops_and_loses_energy():
    res = simulate({0: (200.0, 250.0)}, 500, 0, 0, 0)
    x, y = res["balls"][0]
    assert 200 < x < 200 + 500 * 500 / (2 * pool.ROLL) and y == 250
    res = simulate({0: (500.0, 250.0)}, 2000, 0, 0, 0)  # bounces off the end cushion and comes back slower
    assert any(e[1] == "rail" for e in res["events"])


def test_straight_pot_and_turn_continues():
    g = setup(game(), {0: (650.0, 150.0), 3: (850.0, 350.0), 9: (300, 100), 8: (300, 400)}, "solids")
    c = g.current
    last = g.shoot(aim((650, 150), (850, 350)), 0.5)
    assert last["potted"] == [3] and last["foul"] is None and last["again"] and g.current == c


def test_draw_and_follow():
    def cue_after(spin_y):
        res = simulate({0: (300.0, 250.0), 1: (500.0, 250.0)}, 700, 0, 0, spin_y)
        return res["balls"][0][0]
    assert cue_after(-1) < 300 < 500 < cue_after(1)
    assert cue_after(-1) < cue_after(0) < cue_after(1)


def test_scratch_is_a_foul():
    g = setup(game(), {0: (850.0, 350.0), 1: (500, 100), 9: (500, 400), 8: (300, 250)}, "solids")
    c = g.current
    last = g.shoot(aim((850, 350), (1012, 512)), 0.4)
    assert 0 in last["potted"] and last["foul"].startswith("Scratch")
    assert g.current != c and g.in_hand and 0 in g.balls


def test_wrong_ball_first_and_no_contact():
    g = setup(game(), {0: (300.0, 250.0), 9: (500.0, 250.0), 1: (500, 60), 8: (800, 400)}, "solids")
    last = g.shoot(0.0, 0.3)
    assert last["foul"] == "Hit the wrong ball first" and g.in_hand
    g = setup(game(), {0: (300.0, 250.0), 1: (500, 60), 8: (800, 440)}, "solids")
    assert g.shoot(math.pi / 2, 0.1)["foul"] == "The cue ball hit nothing"


def test_pro_needs_a_cushion():
    g = setup(game(rules="pro"), {0: (300.0, 250.0), 1: (500.0, 250.0), 8: (800, 60)}, "solids")
    assert g.shoot(0.0, 0.12)["foul"] == "No ball hit a cushion"
    g = setup(game(), {0: (300.0, 250.0), 1: (500.0, 250.0), 8: (800, 60)}, "solids")
    assert g.shoot(0.0, 0.12)["foul"] is None


def test_groups_assigned_on_first_pot_after_break():
    g = setup(game(), {0: (650.0, 150.0), 11: (850.0, 350.0), 2: (300, 100), 8: (300, 400)})
    c = g.current
    g.shoot(aim((650, 150), (850, 350)), 0.5)
    assert g.groups == {c: "stripes", g.other(c): "solids"} and g.current == c


def test_eight_wins_when_cleared_and_loses_early():
    g = setup(game(), {0: (650.0, 150.0), 8: (850.0, 350.0), 9: (300, 100)}, "solids")
    c = g.current
    last = g.shoot(aim((650, 150), (850, 350)), 0.5)
    assert last["won"] == c and g.over and g.players[c].rank == 1
    g = setup(game(), {0: (650.0, 150.0), 8: (850.0, 350.0), 1: (300, 100)}, "solids")
    c = g.current
    last = g.shoot(aim((650, 150), (850, 350)), 0.5)
    assert last["foul"] == "Hit the 8 first" and last["won"] == g.other(c) and g.over


def test_best_of_three():
    g = game(best_of=3)
    c = g.current
    setup(g, {0: (650.0, 150.0), 8: (850.0, 350.0), 9: (300, 100)}, "solids")
    last = g.shoot(aim((650, 150), (850, 350)), 0.5)
    assert last["round"]["winner"] == c and not g.over and g.round == 2 and g.breaking and len(g.balls) == 16
    assert g.current != c                               # breaks alternate


def test_bad_inputs():
    g = game()
    for args in [("x", 0.5), (0, float("nan")), (0, 2), (None, 0.5)]:
        with pytest.raises(GameError):
            g.shoot(*args)
    with pytest.raises(GameError):
        g.shoot(0, 0.5, place=[600, 250])               # break from behind the head string
    with pytest.raises(GameError):
        g.shoot(0, 0.5, place=[-5, 250])
    with pytest.raises(GameError):
        g.shoot(0, 0.5, place="ab")
    setup(g, {0: (300.0, 250.0), 1: (500.0, 250.0), 8: (800, 60)}, "solids")
    with pytest.raises(GameError):
        g.shoot(0, 0.5, place=[100, 100])               # no ball in hand


def test_timeout_gives_ball_in_hand():
    g = game()
    c = g.current
    g.pass_turn()
    assert g.current != c and g.in_hand and not g.breaking
    g.forfeit(g.current)
    assert g.over and g.players[c].rank == 1


@pytest.mark.parametrize("seed", range(6))
def test_bots_finish_a_match(seed):
    g = game(seed, best_of=3)
    for _ in range(400):
        if g.over:
            break
        last = g.auto_shot(["easy", "medium", "hard"][seed % 3])
        assert last["type"] == "pool" and no_overlap(g.balls)
        assert g.to_dict()["balls"]
    assert g.over and sorted(p.rank for p in g.players.values()) == [1, 2]
