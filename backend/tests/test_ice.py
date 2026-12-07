import asyncio
import base64
import hashlib
import hmac

import httpx
import pytest

from app import ice

ALL = ["METERED_API_KEY", "METERED_DOMAIN", "CF_TURN_KEY_ID", "CF_TURN_API_TOKEN",
       "TURN_SECRET", "TURN_URLS", "TURN_URL", "TURN_USER", "TURN_PASS", "TURN_TTL"]


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for k in ALL:
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("STUN_URLS", "stun:stun.example.org:3478")


def run(coro):
    return asyncio.run(coro)


def test_no_turn_configured_gives_stun_only():
    assert ice.provider() == "none"
    assert run(ice.IceService().servers(1)) == [{"urls": ["stun:stun.example.org:3478"]}]


def test_coturn_shared_secret_credentials(monkeypatch):
    user, cred = ice.coturn_credentials("s3cret", 42, ttl=100, now=1000)
    assert user == "1100:42"
    assert cred == base64.b64encode(hmac.new(b"s3cret", b"1100:42", hashlib.sha1).digest()).decode()
    monkeypatch.setenv("TURN_SECRET", "s3cret")
    monkeypatch.setenv("TURN_URLS", "turn:t.example.org:3478,turns:t.example.org:5349")
    servers = run(ice.IceService().servers(7))
    turn = servers[-1]
    assert turn["urls"] == ["turn:t.example.org:3478", "turns:t.example.org:5349"]
    assert turn["username"].endswith(":7") and turn["credential"]


def test_metered_fetch_and_cache(monkeypatch):
    monkeypatch.setenv("METERED_DOMAIN", "demo.metered.live")
    monkeypatch.setenv("METERED_API_KEY", "k")
    calls = []

    def handler(req: httpx.Request):
        calls.append(str(req.url))
        return httpx.Response(200, json=[
            {"urls": "stun:stun.relay.metered.ca:80"},
            {"urls": "turn:global.relay.metered.ca:80", "username": "u", "credential": "c"},
            {"urls": "turns:global.relay.metered.ca:443?transport=tcp", "username": "u", "credential": "c"},
        ])

    svc = ice.IceService(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    servers = run(svc.servers(1))
    assert [s["urls"] for s in servers[1:]] == ["turn:global.relay.metered.ca:80",
                                               "turns:global.relay.metered.ca:443?transport=tcp"]
    run(svc.servers(2))
    assert len(calls) == 1 and "apiKey=k" in calls[0]


def test_cloudflare_generate(monkeypatch):
    monkeypatch.setenv("CF_TURN_KEY_ID", "kid")
    monkeypatch.setenv("CF_TURN_API_TOKEN", "tok")

    def handler(req: httpx.Request):
        assert req.url.path == "/v1/turn/keys/kid/credentials/generate"
        assert req.headers["authorization"] == "Bearer tok"
        return httpx.Response(201, json={"iceServers": {
            "urls": ["stun:stun.cloudflare.com:3478", "turn:turn.cloudflare.com:3478?transport=udp",
                     "turns:turn.cloudflare.com:443?transport=tcp"],
            "username": "cu", "credential": "cc"}})

    svc = ice.IceService(httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    turn = run(svc.servers(1))[-1]
    assert turn == {"urls": ["turn:turn.cloudflare.com:3478?transport=udp",
                             "turns:turn.cloudflare.com:443?transport=tcp"],
                    "username": "cu", "credential": "cc"}


def test_provider_outage_falls_back_to_stun(monkeypatch):
    monkeypatch.setenv("METERED_DOMAIN", "demo.metered.live")
    monkeypatch.setenv("METERED_API_KEY", "k")
    svc = ice.IceService(httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(500))))
    assert run(svc.servers(1)) == [{"urls": ["stun:stun.example.org:3478"]}]


def test_static_login_with_several_urls(monkeypatch):
    monkeypatch.setenv("TURN_URL", "turn:relay.example:80, turns:relay.example:443?transport=tcp")
    monkeypatch.setenv("TURN_USER", "u")
    monkeypatch.setenv("TURN_PASS", "p")
    servers = asyncio.run(ice.IceService().servers(1))
    assert servers[-1] == {"urls": ["turn:relay.example:80", "turns:relay.example:443?transport=tcp"],
                           "username": "u", "credential": "p"}
