import itertools
import time

from fastapi.testclient import TestClient

from app import rooms, snakes
from app.style import DEFAULT_PREFS
from app.main import app as asgi_app

_n = itertools.count()


def recv_until(ws, kind, pred=lambda m: True, limit=300):
    for _ in range(limit):
        m = ws.receive_json()
        if m["type"] == kind and pred(m):
            return m
    raise AssertionError(f"no {kind}")


def register(client, name=None, password="secret1"):
    name = name or f"user{next(_n)}_{int(time.time() * 1000) % 100000}"
    r = client.post("/api/register", json={"username": name, "password": password})
    assert r.status_code == 200, r.text
    return name, r.json()["token"]


def auth_ws(client, token):
    ws = client.websocket_connect("/ws")
    ws.__enter__()
    ws.send_json({"type": "auth", "token": token})
    recv_until(ws, "authed")
    return ws


def H(token):
    return {"Authorization": f"Bearer {token}"}


def test_register_login_and_bad_password():
    with TestClient(asgi_app) as client:
        name, _ = register(client)
        assert client.post("/api/register", json={"username": name.upper(), "password": "x123456"}).status_code == 400
        assert client.post("/api/login", json={"username": name, "password": "wrong!!"}).status_code == 400
        r = client.post("/api/login", json={"username": name.upper(), "password": "secret1"})
        assert r.status_code == 200
        token = r.json()["token"]
        assert client.get("/api/me", headers=H(token)).json()["user"]["username"] == name
        client.post("/api/logout", headers=H(token))
        assert client.get("/api/me", headers=H(token)).status_code == 401


def test_ws_requires_login():
    with TestClient(asgi_app) as client:
        with client.websocket_connect("/ws") as ws:
            ws.send_json({"type": "create", "mode": "bots"})
            assert "log in" in recv_until(ws, "error")["message"]
            ws.send_json({"type": "auth", "token": "nope"})
            recv_until(ws, "auth_failed")


def test_friends_flow():
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        assert client.post("/api/friends/request", json={"username": a}, headers=H(ta)).status_code == 400
        r = client.post("/api/friends/request", json={"username": b}, headers=H(ta))
        assert r.json()["outcome"] == "sent"
        assert client.post("/api/friends/request", json={"username": b}, headers=H(ta)).status_code == 400
        assert [f["username"] for f in client.get("/api/friends", headers=H(tb)).json()["incoming"]] == [a]
        client.post("/api/friends/respond", json={"username": a, "accept": True}, headers=H(tb))
        fa = client.get("/api/friends", headers=H(ta)).json()
        assert fa["friends"][0]["username"] == b and fa["friends"][0]["status"] == "offline"
        assert client.get(f"/api/users/search?q={b[:5]}", headers=H(ta)).status_code == 200
        client.post("/api/friends/remove", json={"username": b}, headers=H(ta))
        assert client.get("/api/friends", headers=H(ta)).json()["friends"] == []


def test_private_friends_game_with_invite_and_voice_signalling():
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        client.post("/api/friends/request", json={"username": b}, headers=H(ta))
        client.post("/api/friends/request", json={"username": a}, headers=H(tb))   # mutual -> accepted
        wa, wb = auth_ws(client, ta), auth_ws(client, tb)
        try:
            wa.send_json({"type": "create", "mode": "online", "players": 2})
            st = recv_until(wa, "state")
            assert st["players"][0]["name"] == a
            friends = client.get("/api/friends", headers=H(tb)).json()["friends"]
            assert friends[0]["status"] == "lobby" and friends[0]["room"] == st["code"]

            wa.send_json({"type": "invite", "username": b})
            inv = recv_until(wb, "invite")
            assert inv["from"] == a and inv["code"] == st["code"]
            wb.send_json({"type": "join", "code": inv["code"]})
            stb = recv_until(wb, "state")
            assert stb["you"] == ["yellow"]

            # voice: both join, then a's offer is relayed to b
            wa.send_json({"type": "voice", "on": True})
            wb.send_json({"type": "voice", "on": True, "muted": True})
            sa = recv_until(wa, "state", lambda m: len(m["voice"]) == 2)
            peer_b = next(v["peer"] for v in sa["voice"] if v["name"] == b)
            assert next(v for v in sa["voice"] if v["name"] == b)["muted"]
            wa.send_json({"type": "rtc", "to": peer_b, "data": {"sdp": "offer"}})
            relayed = recv_until(wb, "rtc")
            assert relayed["data"] == {"sdp": "offer"} and relayed["from"] == sa["me_peer"]

            wa.send_json({"type": "start"})
            recv_until(wb, "state", lambda m: m["status"] == "playing")
            wb.send_json({"type": "roll"})
            assert recv_until(wb, "error")["message"] == "Not your turn"
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_invite_requires_friendship():
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        wa, wb = auth_ws(client, ta), auth_ws(client, tb)
        try:
            wa.send_json({"type": "create", "mode": "online", "players": 2})
            recv_until(wa, "state")
            wa.send_json({"type": "invite", "username": b})
            assert "friends" in recv_until(wa, "error")["message"]
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_bots_game_finishes_and_result_is_stored(monkeypatch):
    orig_roll, orig_move = rooms.Room.apply_roll, rooms.Room.apply_move

    def fast_roll(self):
        orig_roll(self)
        self.anim_delay = 0

    def fast_move(self, idx):
        orig_move(self, idx)
        self.anim_delay = 0

    monkeypatch.setattr(rooms.Room, "apply_roll", fast_roll)
    monkeypatch.setattr(rooms.Room, "apply_move", fast_move)
    monkeypatch.setattr(rooms.Room, "BOT_ROLL_DELAY", 0.001)
    monkeypatch.setattr(rooms.Room, "BOT_MOVE_DELAY", 0.001)
    with TestClient(asgi_app) as client:
        name, token = register(client)
        ws = auth_ws(client, token)
        try:
            ws.send_json({"type": "create", "mode": "bots", "players": 2})
            st = recv_until(ws, "state")
            room = asgi_app.state.manager.rooms[st["code"]]
            room.seats["red"].away = True          # let the auto-player drive the human seat
            client.portal.call(room.schedule)
            recv_until(ws, "stats_changed", limit=100000)
        finally:
            ws.__exit__(None, None, None)
        hist = client.get("/api/history", headers=H(token)).json()
        assert hist["stats"]["played"] == 1
        game = hist["games"][0]
        assert game["mode"] == "bots" and len(game["players"]) == 2
        assert {p["name"] for p in game["players"]} >= {name}


def test_rejoin_keeps_seat_only_for_same_user():
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        wa = auth_ws(client, ta)
        wa.send_json({"type": "create", "mode": "online", "players": 2})
        joined = recv_until(wa, "joined")
        wa.__exit__(None, None, None)
        wb = auth_ws(client, tb)
        wb.send_json({"type": "rejoin", "code": joined["code"], "session": joined["session"]})
        recv_until(wb, "expired")
        wb.__exit__(None, None, None)
        wa2 = auth_ws(client, ta)
        wa2.send_json({"type": "rejoin", "code": joined["code"], "session": joined["session"]})
        st = recv_until(wa2, "state")
        assert st["you"] == ["red"] and st["host"]
        wa2.__exit__(None, None, None)


def _two_player_game(client):
    a, ta = register(client)
    b, tb = register(client)
    wa, wb = auth_ws(client, ta), auth_ws(client, tb)
    wa.send_json({"type": "create", "mode": "online", "players": 2})
    joined_a = recv_until(wa, "joined")
    st = recv_until(wa, "state")
    wb.send_json({"type": "join", "code": st["code"]})
    joined_b = recv_until(wb, "joined")
    recv_until(wb, "state")
    wa.send_json({"type": "start"})
    recv_until(wb, "state", lambda m: m["status"] == "playing")
    return (a, ta, wa, joined_a), (b, tb, wb, joined_b), st["code"]


def test_leaving_two_player_game_makes_other_player_win():
    with TestClient(asgi_app) as client:
        (a, ta, wa, _), (b, tb, wb, _), code = _two_player_game(client)
        try:
            wa.send_json({"type": "leave"})
            recv_until(wa, "left")
            st = recv_until(wb, "state", lambda m: m["status"] == "finished")
            assert st["game"]["ranks"] == ["yellow", "red"]
            assert st["game"]["last"] == {"type": "forfeit", "color": "red"}
            assert next(p for p in st["players"] if p["color"] == "red")["left"]
            recv_until(wb, "stats_changed")
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)
        hb = client.get("/api/history", headers=H(tb)).json()
        assert hb["stats"]["wins"] == 1 and hb["games"][0]["won"]
        ha = client.get("/api/history", headers=H(ta)).json()
        assert not ha["games"][0]["won"] and ha["games"][0]["left"]


def test_reload_keeps_game_and_long_disconnect_forfeits(monkeypatch):
    monkeypatch.setattr(rooms, "DISCONNECT_FORFEIT_SECONDS", 0.6)
    with TestClient(asgi_app) as client:
        (a, ta, wa, ja), (b, tb, wb, _), code = _two_player_game(client)
        try:
            # "reload": drop the socket and come back quickly -> same seat, game goes on
            wa.__exit__(None, None, None)
            wa = auth_ws(client, ta)
            wa.send_json({"type": "rejoin", "code": ja["code"], "session": ja["session"]})
            st = recv_until(wa, "state")
            assert st["status"] == "playing" and st["you"] == ["red"]
            time.sleep(1.0)
            assert asgi_app.state.manager.rooms[code].status == "playing"
            # now disappear for longer than the grace period -> forfeit, b wins
            wa.__exit__(None, None, None)
            st = recv_until(wb, "state", lambda m: m["status"] == "finished", limit=1000)
            assert st["game"]["ranks"][0] == "yellow"
        finally:
            wb.__exit__(None, None, None)


def test_rematch_without_the_player_who_left_is_refused():
    with TestClient(asgi_app) as client:
        (a, ta, wa, _), (b, tb, wb, _), code = _two_player_game(client)
        try:
            wa.send_json({"type": "leave"})
            recv_until(wb, "state", lambda m: m["status"] == "finished")
            wb.send_json({"type": "rematch"})
            assert "Not enough players" in recv_until(wb, "error")["message"]
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_private_room_rematch_starts_when_everyone_wants_it():
    with TestClient(asgi_app) as client:
        (a, ta, wa, _), (b, tb, wb, _), code = _two_player_game(client)
        try:
            room = asgi_app.state.manager.rooms[code]
            for first, second, color in ((wb, wa, "yellow"), (wa, wb, "red")):      # the guest may ask first, too
                room.game.phase = "done"
                assert room.status == "finished"
                first.send_json({"type": "rematch"})
                st = recv_until(second, "state", lambda m: m["status"] == "finished")
                assert [p["color"] for p in st["players"] if p["again"]] == [color]
                second.send_json({"type": "rematch"})
                for ws in (first, second):
                    st = recv_until(ws, "state", lambda m: m["status"] == "playing")
                    assert not any(p["again"] for p in st["players"])
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_carrom_look_is_checked_and_friends_see_only_the_striker():
    with TestClient(asgi_app) as client:
        (a, ta, wa, _), (b, tb, wb, _), code = _two_player_game(client)
        try:
            wb.send_json({"type": "style", "cboard": "ocean", "coins": "gold", "striker": "bolt"})
            assert recv_until(wb, "prefs")["prefs"] == {**DEFAULT_PREFS, "cboard": "ocean", "coins": "gold", "striker": "bolt"}
            st = recv_until(wa, "state", lambda m: any(p["striker"] == "bolt" for p in m["players"]))
            assert all("cboard" not in p and "coins" not in p for p in st["players"])
            wb.send_json({"type": "style", "striker": "<b>", "coins": ["gold"], "cboard": None})
            assert recv_until(wb, "prefs")["prefs"]["striker"] == "bolt"
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_snakes_board_moves_on_time_and_rolls_wait(monkeypatch):
    monkeypatch.setattr(snakes, "SHUFFLE_MIN", 1)
    with TestClient(asgi_app) as client:
        _, ta = register(client)
        ws = auth_ws(client, ta)
        try:
            ws.send_json({"type": "create", "kind": "snakes", "mode": "bots", "players": 2, "config": {"shuffle": 1},
                          "rules": {"turn_seconds": 60}})
            recv_until(ws, "state", lambda m: m["status"] == "playing")
            # within a second the waiting turn gives way to the move
            st = recv_until(ws, "state", lambda m: (m["game"]["last"] or {}).get("type") == "shuffle", limit=400)
            assert st["game"]["board"] == st["game"]["last"]["board"] != st["game"]["last"]["old"]
            assert st["game"]["shuffle_at"] > time.time() * 1000
            ws.send_json({"type": "roll"})
            assert recv_until(ws, "error")["message"] in ("Wait, the board is changing", "Not your turn")
        finally:
            ws.__exit__(None, None, None)


def test_ice_endpoint_requires_login():
    with TestClient(asgi_app) as client:
        assert client.get("/api/ice").status_code == 401
        _, token = register(client)
        servers = client.get("/api/ice", headers=H(token)).json()["ice_servers"]
        assert isinstance(servers, list)


def test_reactions_style_and_cooldown(monkeypatch):
    monkeypatch.setattr(rooms, "REACT_COOLDOWN", 0.3)
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        wa, wb = auth_ws(client, ta), auth_ws(client, tb)
        try:
            wa.send_json({"type": "create", "mode": "online", "players": 2})
            code = recv_until(wa, "state")["code"]
            wb.send_json({"type": "join", "code": code})
            recv_until(wb, "state")

            # a known reaction reaches everyone, an unknown one is dropped
            wa.send_json({"type": "react", "id": "fire"})
            r = recv_until(wb, "react")
            assert r == {"type": "react", "color": "red", "name": a, "id": "fire"}
            time.sleep(0.35)
            wa.send_json({"type": "react", "id": "<script>"})
            wa.send_json({"type": "chat", "text": "Gotcha!"})        # accepted: the bad one didn't count
            assert recv_until(wb, "chat")["text"] == "Gotcha!"
            wa.send_json({"type": "react", "id": "lol"})             # within the cooldown: ignored
            time.sleep(0.35)
            wa.send_json({"type": "react", "id": "clap"})
            assert recv_until(wb, "react")["id"] == "clap"          # 'lol' never arrived

            # dice skin: saved to the account, shown to the other player, bad values ignored
            wb.send_json({"type": "style", "dice": "galaxy", "theme": "ocean"})
            assert recv_until(wb, "prefs")["prefs"] == {**DEFAULT_PREFS, "dice": "galaxy", "theme": "ocean"}
            st = recv_until(wa, "state", lambda m: m["players"][1].get("dice") == "galaxy")
            assert st["players"][0]["dice"] == "classic"
            wb.send_json({"type": "style", "dice": "hacked", "theme": "nope"})
            assert recv_until(wb, "prefs")["prefs"] == {**DEFAULT_PREFS, "dice": "galaxy", "theme": "ocean"}
            me = client.get("/api/me", headers=H(tb)).json()["user"]
            assert me["prefs"] == {**DEFAULT_PREFS, "dice": "galaxy", "theme": "ocean"}
            login = client.post("/api/login", json={"username": b, "password": "secret1"}).json()
            assert login["user"]["prefs"]["dice"] == "galaxy"
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)


def test_group_chat_history_and_rate_limit():
    with TestClient(asgi_app) as client:
        a, ta = register(client)
        b, tb = register(client)
        wa, wb = auth_ws(client, ta), auth_ws(client, tb)
        try:
            wa.send_json({"type": "create", "mode": "online", "players": 2})
            code = recv_until(wa, "state")["code"]
            wa.send_json({"type": "message", "text": "  hello   there  "})
            assert recv_until(wa, "message")["text"] == "hello there"

            # b joins later and still sees the earlier message
            wb.send_json({"type": "join", "code": code})
            hist = recv_until(wb, "chat_history")["messages"]
            assert [(m["name"], m["text"]) for m in hist] == [(a, "hello there")]

            wb.send_json({"type": "message", "text": "x" * 500})
            m = recv_until(wa, "message")
            assert m["name"] == b and m["color"] == "yellow" and len(m["text"]) == 200

            for i in range(4):                       # a already sent 1: 5 in the window is fine...
                wa.send_json({"type": "message", "text": f"m{i}"})
                recv_until(wa, "message")
            wa.send_json({"type": "message", "text": "spam"})   # ...the 6th is refused
            assert "Slow down" in recv_until(wa, "error")["message"]
            wa.send_json({"type": "message", "text": "   "})     # blank: ignored silently
        finally:
            wa.__exit__(None, None, None)
            wb.__exit__(None, None, None)
