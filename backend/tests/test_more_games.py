"""Snakes & Ladders and Carrom: rules, computer players, rooms, and the two copies of the physics."""
import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import carrom, rooms
from app.carrom import R_COIN, R_STRIKER, M_STRIKER, CarromGame, choose_shot, simulate
from app.game import GameError, Player, Rules
from app.main import app as asgi_app
from app.snakes import GOAL, LADDERS, SNAKES, SnakesGame
from tests.test_server import H, auth_ws, recv_until, register

COLORS = ["red", "green", "yellow", "blue"]


def make(cls, n=2, seed=1, **kw):
    return cls([Player(c, c) for c in COLORS[:n]], rng=random.Random(seed), **kw)


# ------------------------------------------------------------------ snakes & ladders
def test_snakes_board_is_consistent():
    ends = [*LADDERS, *LADDERS.values(), *SNAKES, *SNAKES.values()]
    assert len(ends) == len(set(ends)), "no square starts or ends two things"
    assert all(a < b for a, b in LADDERS.items()) and all(a > b for a, b in SNAKES.items())
    assert GOAL not in ends


def test_snakes_ladder_snake_and_extra_turn():
    g = make(SnakesGame)
    g.roll(4)
    assert g.players["red"].score == 25 and g.last["via"] == "ladder" and g.current == "green"
    g.players["green"].score = 24
    g.roll(3)
    assert g.players["green"].score == 5 and g.last["via"] == "snake" and g.current == "red"
    g.roll(6)
    assert g.current == "red"


def test_snakes_three_sixes_and_exact_finish():
    g = make(SnakesGame, 3)
    for _ in range(3):
        g.roll(6)
    assert g.last["cancelled"] and g.players["red"].score == 12 and g.current == "green"
    g.players["green"].score = 97
    g.roll(5)
    assert g.last["stuck"] and g.players["green"].score == 97
    g.roll(1)
    g.roll(1)
    g.roll(3)
    assert g.last["finished"] == "green" and g.players["green"].rank == 1 and not g.over
    g.forfeit("red")
    assert g.over and g.ranks == ["green", "yellow", "red"]


# ------------------------------------------------------------------ carrom
def set_coins(g, *coins):
    g.coins = [{"id": i, "kind": k, "x": float(x), "y": float(y)} for i, k, x, y in coins]


# a coin right by the top-left pocket with the striker straight behind it, and one far away
HANGING = (1, "white", 70, 70)
FAR = (2, "black", 900, 500)


def pot(g):
    """The player in seat red (bottom) knocks HANGING in from the left end of the baseline."""
    dx, dy = 70 + 10 - 200, 70 + 46 - 850
    return g.shoot(0, dx, dy, 0.55)


def test_carrom_pocketing_scores_and_shoots_again():
    g = make(CarromGame)
    set_coins(g, HANGING, FAR)
    last = pot(g)
    assert last["pocketed"] == [1] and not last["foul"] and last["again"]
    assert g.players["red"].score == 20 and g.current == "red"
    g.shoot(0.5, 0, -1, 0.1)
    assert g.current == "green" and g.last["gained"] == 0


def test_carrom_queen_must_be_covered():
    g = make(CarromGame)
    set_coins(g, (0, "queen", 70, 70), FAR, (3, "white", 500, 200))
    pot(g)
    assert g.last["queen"] == "pocketed" and g.queen_by == "red" and g.players["red"].score == 0
    g.shoot(0.5, 0.3, -1, 0.06)
    assert g.last["queen"] == "returned" and g.queen_by is None and g.coins[0] == {
        "id": 0, "kind": "queen", "x": 500.0, "y": 500.0}

    g = make(CarromGame)
    set_coins(g, (0, "queen", 70, 70), FAR)
    pot(g)
    g.coins.append({"id": 1, "kind": "white", "x": 70.0, "y": 70.0})
    pot(g)
    assert g.last["queen"] == "covered" and g.players["red"].score == 70


def test_carrom_striker_in_pocket_is_a_foul():
    g = make(CarromGame)
    set_coins(g, FAR)
    g.players["red"].score = 30
    last = g.shoot(0, 32 - 200, 32 - 850, 0.6)                    # straight into the corner
    assert last["foul"] and g.players["red"].score == 20 and g.current == "green"


def test_carrom_rejects_bad_shots():
    g = make(CarromGame)
    for bad in [(None, 0, -1, 1), ("x", 0, -1, 1), (0.5, 0, 0, 1), (0.5, 0, 1, 1), (0.5, float("nan"), -1, 1),
                (0.5, 1, 0, 1), ([], {}, -1, 1), (0.5, 0, -1, float("inf")), (10 ** 400, 0, -1, 1)]:
        with pytest.raises(GameError):
            g.shoot(*bad)
    set_coins(g, (1, "white", 500, 850))
    with pytest.raises(GameError, match="in the way"):
        g.shoot(0.5, 0, -1, 0.5)
    with pytest.raises(GameError):
        g.roll()
    assert g.version == 0


def test_carrom_end_ranks_and_teams():
    g = make(CarromGame, 2)
    set_coins(g, HANGING)
    g.players["green"].score = 50
    pot(g)
    assert g.over and g.ranks == ["green", "red"]

    g = make(CarromGame, 4, teams=True)
    set_coins(g, HANGING)
    g.players["green"].score = 10
    pot(g)
    assert g.over and g.winner_team == 0
    g = make(CarromGame, 4, teams=True)
    g.forfeit("red")
    assert g.over and g.winner_team == 1


def test_carrom_forfeit_returns_uncovered_queen():
    g = make(CarromGame, 3)
    set_coins(g, (0, "queen", 70, 70), FAR)
    pot(g)
    g.forfeit("red")
    assert not g.over and g.current == "green" and any(c["kind"] == "queen" for c in g.coins)


@pytest.mark.parametrize("n", [2, 3, 4])
def test_carrom_computer_finishes_games(n):
    rng = random.Random(n)
    g = make(CarromGame, n, seed=n)
    for _ in range(800):
        if g.over:
            break
        g.shoot(*choose_shot(g, rng))
        assert all(R_COIN <= c["x"] <= 1000 - R_COIN and R_COIN <= c["y"] <= 1000 - R_COIN for c in g.coins)
        assert g.queen_by is None or not any(c["kind"] == "queen" for c in g.coins)
    assert g.over and sorted(g.ranks) == sorted(COLORS[:n])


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
        shot = {"coins": coins, "x": x, "y": 850.0, "vx": round(power * angle, 3), "vy": round(-power, 3)}
        n = len(coins)
        xs, ys = [c["x"] for c in coins] + [x], [c["y"] for c in coins] + [850.0]
        steps, gone = simulate(xs, ys, [0.0] * n + [shot["vx"]], [0.0] * n + [shot["vy"]],
                               [R_COIN] * n + [R_STRIKER], [1.0] * n + [M_STRIKER])
        ids = [c["id"] for c in coins] + ["striker"]
        shots.append(shot)
        want.append({"steps": steps, "pocketed": [ids[i] for i in gone], "at": [list(p) for p in zip(xs, ys)]})
    run = subprocess.run(["node", "--no-warnings", str(Path(__file__).with_name("physics_runner.mjs"))],
                         input=json.dumps(shots), capture_output=True, text=True, timeout=60)
    assert run.returncode == 0, run.stderr
    assert json.loads(run.stdout) == want


# ------------------------------------------------------------------ rooms
@pytest.mark.parametrize("kind", ["snakes", "carrom"])
def test_bot_game_is_played_and_saved_by_kind(monkeypatch, kind):
    for name in ("BOT_ROLL_DELAY", "BOT_AIM_DELAY"):
        monkeypatch.setattr(rooms.Room, name, 0)
    monkeypatch.setattr(SnakesGame, "anim_seconds", lambda self: 0)
    monkeypatch.setattr(CarromGame, "anim_seconds", lambda self: 0)
    monkeypatch.setattr(carrom, "DRY_SHOTS_LIMIT", 6)
    with TestClient(asgi_app) as client:
        _, token = register(client)
        ws = auth_ws(client, token)
        ws.send_json({"type": "create", "kind": kind, "mode": "bots", "players": 3})
        me = recv_until(ws, "joined")["you"]
        for _ in range(3000):
            st = recv_until(ws, "state")
            assert st["kind"] == kind
            if st["status"] == "finished" or st["game"]["over"]:
                break
            if st["game"]["turn"] != me:
                continue
            if st["game"]["phase"] == "roll":
                ws.send_json({"type": "roll"})
            else:
                assert len(st["game"]["coins"]) + (st["game"]["queen_by"] is not None) >= 1
                ws.send_json({"type": "shoot", "pos": 0.5, "dx": random.uniform(-1, 1), "dy": -1, "power": 0.9})
        assert st["game"]["over"] and len(st["game"]["ranks"]) == 3
        for _ in range(50):
            data = client.get(f"/api/history?kind={kind}", headers=H(token)).json()
            if data["games"]:
                break
        assert data["games"][0]["kind"] == kind and data["stats"]["played"] == 1
        assert client.get("/api/history?kind=ludo", headers=H(token)).json()["games"] == []
        assert len(client.get("/api/history", headers=H(token)).json()["games"]) == 1
        assert client.get(f"/api/leaderboard?kind={kind}", headers=H(token)).status_code == 200


def test_private_room_and_quick_match_keep_the_game_kind():
    with TestClient(asgi_app) as client:
        _, ta = register(client)
        _, tb = register(client)
        a, b = auth_ws(client, ta), auth_ws(client, tb)
        a.send_json({"type": "create", "kind": "carrom", "mode": "private", "players": 2})
        code = recv_until(a, "joined")["code"]
        b.send_json({"type": "join", "code": code})
        assert recv_until(b, "state")["kind"] == "carrom"
        a.send_json({"type": "start"})
        st = recv_until(a, "state", lambda m: m["status"] == "playing")
        assert st["game"]["phase"] == "aim" and len(st["game"]["coins"]) == 19
        shooter = a if st["game"]["turn"] == "red" else b
        shooter.send_json({"type": "chat", "text": "good luck"})
        assert recv_until(b, "chat")["text"] == "good luck"
        shooter.send_json({"type": "roll"})
        assert "dice" in recv_until(shooter, "error")["message"]
        shooter.send_json({"type": "shoot", "pos": 0.5, "dx": 0, "dy": -1, "power": 1})
        assert recv_until(b, "state", lambda m: m["game"]["last"])["game"]["last"]["type"] == "shot"
        a.send_json({"type": "leave"})
        b.send_json({"type": "leave"})

        a.send_json({"type": "quick", "kind": "snakes"})
        one = recv_until(a, "joined")["code"]
        b.send_json({"type": "quick", "kind": "carrom"})
        assert recv_until(b, "joined")["code"] != one
        b.send_json({"type": "leave"})
        b.send_json({"type": "quick", "kind": "snakes"})
        assert recv_until(b, "joined")["code"] == one
