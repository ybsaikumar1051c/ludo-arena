"""Saving, sharing and generating Snakes & Ladders boards."""
import pytest
from fastapi.testclient import TestClient

from app import db as db_module
from app.main import app as asgi_app
from app.snakes import CLASSIC
from tests.test_server import H, auth_ws, recv_until, register

SMALL = {"w": 6, "h": 6, "theme": "space", "snakes": [{"from": 30, "to": 5, "color": "#123456", "style": "dots"}],
         "ladders": [{"from": 3, "to": 20}]}


@pytest.fixture
def client():
    with TestClient(asgi_app) as c:
        yield c


def save(client, token, name="Mine", data=SMALL, visibility="private"):
    r = client.post("/api/boards", json={"name": name, "data": data, "visibility": visibility}, headers=H(token))
    assert r.status_code == 200, r.text
    return r.json()


def test_save_edit_and_delete(client):
    _, t = register(client)
    _, other = register(client)
    b = save(client, t, "  My   first board ")
    assert b["name"] == "My first board" and b["mine"] and len(b["code"]) == 8 and b["difficulty"]["label"]
    assert b["data"]["snakes"] == SMALL["snakes"] and b["data"]["ladders"][0]["style"] == "wood"
    url = f"/api/boards/{b['code']}"
    changed = {"name": "Two", "visibility": "unlisted", "data": {**SMALL, "ladders": []}}
    assert client.put(url, json=changed, headers=H(other)).status_code == 400
    r = client.put(url, json=changed, headers=H(t)).json()
    assert r["name"] == "Two" and r["id"] != b["id"] and r["code"] == b["code"]
    assert client.delete(url, headers=H(other)).status_code == 400
    assert client.delete(url, headers=H(t)).status_code == 200
    assert client.get(url, headers=H(t)).status_code == 404


def test_visibility(client):
    _, t = register(client)
    _, other = register(client)
    codes = {v: save(client, t, v, visibility=v)["code"] for v in ("private", "unlisted", "public")}
    get = lambda v: client.get(f"/api/boards/{codes[v]}", headers=H(other)).status_code
    assert (get("private"), get("unlisted"), get("public")) == (404, 200, 200)
    listed = {b["code"] for b in client.get("/api/boards?scope=public", headers=H(other)).json()}
    assert codes["public"] in listed and not {codes["private"], codes["unlisted"]} & listed
    assert len(client.get("/api/boards?scope=mine", headers=H(t)).json()) == 3
    assert client.get("/api/boards").status_code == 401
    assert client.post(f"/api/boards/{codes['private']}/favourite", json={"on": True}, headers=H(other)).status_code == 400


def test_search_rate_and_favourite(client):
    _, t = register(client)
    _, other = register(client)
    b = save(client, t, "Zebra_100% run", visibility="public")
    find = lambda **q: [x["code"] for x in client.get("/api/boards", params=q, headers=H(other)).json()]
    assert b["code"] in find(q="zebra_100%") and b["code"] not in find(q="zebraX100")
    assert b["code"] in find(q="zebra", theme="space", difficulty=b["difficulty"]["label"])
    assert find(q="zebra", theme="jungle") == []
    url = f"/api/boards/{b['code']}"
    assert client.post(url + "/rate", json={"stars": 5}, headers=H(t)).status_code == 400
    assert client.post(url + "/rate", json={"stars": 6}, headers=H(other)).status_code == 422
    client.post(url + "/rate", json={"stars": 2}, headers=H(other))
    r = client.post(url + "/rate", json={"stars": 4}, headers=H(other)).json()
    assert (r["rating"], r["ratings"], r["my_stars"]) == (4, 1, 4)
    assert client.post(url + "/favourite", json={"on": True}, headers=H(other)).json()["favourite"]
    assert find(scope="favourites") == [b["code"]]
    client.post(url + "/favourite", json={"on": False}, headers=H(other))
    assert find(scope="favourites") == []


def test_bad_boards_and_limit(client, monkeypatch):
    _, t = register(client)
    for data in ({}, {**SMALL, "w": 3}, {**SMALL, "snakes": [{"from": 5, "to": 30}]},
                 {**SMALL, "snakes": [{"from": 30, "to": 3}]}, {**SMALL, "snakes": [{"from": 36, "to": 3}]},
                 {**SMALL, "ladders": [], "snakes": [{"from": 20 + i, "to": 1 + i} for i in range(7)]}):
        r = client.post("/api/boards/check", json=data, headers=H(t))
        assert r.status_code == 400 and isinstance(r.json()["detail"], str), data
        assert client.post("/api/boards", json={"data": data}, headers=H(t)).status_code == 400
    assert client.post("/api/boards/check", json=CLASSIC, headers=H(t)).status_code == 200
    monkeypatch.setattr(db_module, "MAX_BOARDS", 1)
    save(client, t)
    assert "Delete one" in client.post("/api/boards", json={"data": SMALL}, headers=H(t)).json()["detail"]


def test_random_boards(client):
    _, t = register(client)
    ask = lambda **o: client.post("/api/boards/random", json=o, headers=H(t)).json()
    a, b = ask(w=8, h=8, snakes=5, ladders=4, seed="x"), ask(w=8, h=8, snakes=5, ladders=4, seed="x")
    assert a == b and len(a["board"]["snakes"]) == 5 and a["id"] and a["difficulty"]["label"]
    assert ask()["id"] != ask()["id"]
    lock = {"snakes": [a["board"]["snakes"][0]], "ladders": []}
    assert lock["snakes"][0] in ask(w=8, h=8, snakes=5, ladders=4, keep=lock)["board"]["snakes"]
    assert client.post("/api/boards/random", json={"snakes": "many"}, headers=H(t)).status_code == 400


def test_playing_a_saved_board_counts(client):
    _, t = register(client)
    b = save(client, t, visibility="public")
    ws = auth_ws(client, t)
    ws.send_json({"type": "create", "kind": "snakes", "mode": "bots", "players": 2,
                  "board": {"name": b["name"], "code": b["code"], "data": b["data"]}})
    st = recv_until(ws, "state")
    assert st["game"]["goal"] == 36 and st["game"]["board"]["theme"] == "space"
    for _ in range(50):
        if client.get(f"/api/boards/{b['code']}", headers=H(t)).json()["plays"]:
            break
    assert client.get(f"/api/boards/{b['code']}", headers=H(t)).json()["plays"] == 1
    ws.__exit__(None, None, None)
