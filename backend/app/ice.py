"""ICE servers for live voice (WebRTC): STUN plus a TURN relay.

Direct peer-to-peer audio fails on many mobile, office and school networks; a TURN server relays
the audio when that happens. Configure ONE provider in backend/.env:

  Metered (metered.ca)       METERED_DOMAIN=yourapp.metered.live   METERED_API_KEY=...
  Cloudflare Realtime TURN   CF_TURN_KEY_ID=...                    CF_TURN_API_TOKEN=...
  Your own coturn server     TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
                             TURN_SECRET=<same as static-auth-secret in turnserver.conf>
  Any TURN with fixed login  TURN_URL=turn:a:80,turns:a:443  TURN_USER=...  TURN_PASS=...  (comma-separated URLs)

Credentials are fetched/minted on the server and handed to logged-in players only, short-lived
where the provider supports it, so no TURN secret ever ships inside the frontend.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import time

import httpx

log = logging.getLogger("ludo.ice")

DEFAULT_TTL = 24 * 3600


def _env(name: str) -> str:
    return os.environ.get(name, "").strip()


def _list(name: str) -> list[str]:
    return [u.strip() for u in _env(name).split(",") if u.strip()]


def provider() -> str:
    if _env("METERED_API_KEY") and _env("METERED_DOMAIN"):
        return "metered"
    if _env("CF_TURN_KEY_ID") and _env("CF_TURN_API_TOKEN"):
        return "cloudflare"
    if _env("TURN_SECRET") and _list("TURN_URLS"):
        return "coturn"
    if _env("TURN_URL"):
        return "static"
    return "none"


def coturn_credentials(secret: str, user: str | int, ttl: int = DEFAULT_TTL,
                       now: float | None = None) -> tuple[str, str]:
    """coturn "TURN REST API" (use-auth-secret): username = expiry:user,
    password = base64(HMAC-SHA1(secret, username))."""
    expiry = int((now if now is not None else time.time()) + ttl)
    username = f"{expiry}:{user}"
    digest = hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()
    return username, base64.b64encode(digest).decode()


class IceService:
    def __init__(self, client: httpx.AsyncClient | None = None):
        self._client = client
        self._cache: tuple[float, list[dict]] | None = None     # (expires_at, servers)

    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=6.0)
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()

    def stun(self) -> list[dict]:
        urls = _list("STUN_URLS")
        return [{"urls": urls}] if urls else []

    async def servers(self, user_id: int | str = "player") -> list[dict]:
        """STUN + TURN for one player. Never raises: on provider trouble it falls back to STUN only."""
        kind = provider()
        try:
            if kind == "coturn":
                ttl = int(_env("TURN_TTL") or DEFAULT_TTL)
                username, credential = coturn_credentials(_env("TURN_SECRET"), user_id, ttl)
                return self.stun() + [{"urls": _list("TURN_URLS"), "username": username, "credential": credential}]
            if kind == "static":
                return self.stun() + [{"urls": _list("TURN_URL"), "username": _env("TURN_USER"),
                                       "credential": _env("TURN_PASS")}]
            if kind in ("metered", "cloudflare"):
                if self._cache and self._cache[0] > time.time():
                    return self._cache[1]
                fetched = await (self._metered() if kind == "metered" else self._cloudflare())
                servers = self.stun() + fetched
                self._cache = (time.time() + 3600, servers)          # refresh hourly
                return servers
        except Exception as exc:                                  # network/provider error
            log.warning("TURN provider %s failed (%s); voice falls back to direct connections", kind, exc)
            if self._cache:
                return self._cache[1]
        return self.stun()

    async def _metered(self) -> list[dict]:
        domain = _env("METERED_DOMAIN").removeprefix("https://").rstrip("/")
        r = await self.client.get(f"https://{domain}/api/v1/turn/credentials",
                                  params={"apiKey": _env("METERED_API_KEY")})
        r.raise_for_status()
        data = r.json()
        if not isinstance(data, list):
            raise ValueError("unexpected Metered response")
        # Metered includes its own STUN entry; keep only the relay (turn:/turns:) entries
        return [s for s in data if str(s.get("urls", "")).startswith("turn")]

    async def _cloudflare(self) -> list[dict]:
        ttl = int(_env("TURN_TTL") or DEFAULT_TTL)
        r = await self.client.post(
            f"https://rtc.live.cloudflare.com/v1/turn/keys/{_env('CF_TURN_KEY_ID')}/credentials/generate",
            headers={"Authorization": f"Bearer {_env('CF_TURN_API_TOKEN')}"},
            json={"ttl": ttl})
        r.raise_for_status()
        ice = r.json().get("iceServers")
        if not ice:
            raise ValueError("unexpected Cloudflare response")
        entries = ice if isinstance(ice, list) else [ice]
        out = []
        for e in entries:
            urls = e["urls"] if isinstance(e["urls"], list) else [e["urls"]]
            relay = [u for u in urls if u.startswith("turn")]
            if relay:
                out.append({"urls": relay, "username": e.get("username", ""), "credential": e.get("credential", "")})
        return out
