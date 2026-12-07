"""Check the voice relay (TURN) setup in backend/.env.

    cd backend
    python check_turn.py

Step 1 asks your provider for credentials. Step 2 (optional, needs `pip install aioice`)
opens a real relay allocation on each TURN server, which proves the login actually works.
"""
import asyncio
import re
import sys

from app import config  # noqa: F401  (loads .env)
from app.ice import IceService, provider


def parse(url: str):
    m = re.match(r"^(turns?):([^:?]+)(?::(\d+))?(?:\?transport=(\w+))?", url)
    if not m:
        return None
    scheme, host, port, transport = m.groups()
    return host, int(port or (5349 if scheme == "turns" else 3478)), scheme == "turns", transport or "udp"


async def main() -> int:
    kind = provider()
    print(f"Provider: {kind}")
    if kind == "none":
        print("No TURN relay configured. Voice will work on the same network but may fail across the internet.")
        print("See the 'Voice relay (TURN)' section in README.md.")
        return 1
    svc = IceService()
    servers = await svc.servers("check")
    await svc.close()
    turn = [s for s in servers if s.get("username")]
    if not turn:
        print("FAILED: the provider returned no TURN servers (check the key / domain in .env).")
        return 1
    print("Step 1 OK: got TURN credentials for:")
    for s in turn:
        for u in (s["urls"] if isinstance(s["urls"], list) else [s["urls"]]):
            print("   ", u)

    try:
        import aioice
    except ImportError:
        print("Step 2 skipped (optional): `pip install aioice` to test a real relay connection.")
        return 0
    ok = False
    for s in turn:
        for u in (s["urls"] if isinstance(s["urls"], list) else [s["urls"]]):
            target = parse(u)
            if not target or target[2]:          # aioice can't do TURN over TLS; the plain ones are enough
                continue
            host, port, _, transport = target
            conn = aioice.Connection(ice_controlling=True, components=1, turn_server=(host, port),
                                     turn_username=s["username"], turn_password=s["credential"],
                                     turn_transport=transport)
            try:
                await asyncio.wait_for(conn.gather_candidates(), 15)
                relay = [c for c in conn.local_candidates if c.type == "relay"]
                print(f"   {u}: {'relay OK ' + relay[0].host if relay else 'NO relay candidate'}")
                ok = ok or bool(relay)
            except Exception as exc:
                print(f"   {u}: failed ({exc})")
            finally:
                await conn.close()
    print("Step 2 OK: the relay works." if ok else "Step 2 FAILED: no relay could be opened.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
