"""HTTP + WebSocket entry point.

Run from the backend/ folder:
    uvicorn app.main:app --reload --port 8765
"""
from __future__ import annotations

import asyncio
import os
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import config  # noqa: F401  (loads backend/.env before anything reads settings)
from .api import router
from .db import Database
from .game import GameError
from .ice import IceService, provider
from .rooms import Connection, Manager

logging.basicConfig(level=logging.INFO)
# Built React app (`npm run build` in ../frontend). Override with FRONTEND_DIST.
FRONTEND = Path(os.environ.get("FRONTEND_DIST") or Path(__file__).resolve().parents[2] / "frontend" / "dist")


@asynccontextmanager
async def lifespan(app: FastAPI):
    db = Database()
    await db.connect()
    ice = IceService()
    manager = Manager(db, ice)
    logging.getLogger("ludo").info("voice relay (TURN) provider: %s", provider())
    app.state.db, app.state.manager = db, manager
    reaper = asyncio.create_task(manager.reaper())
    yield
    reaper.cancel()
    await ice.close()
    await db.close()


app = FastAPI(title="Ludo Arena", lifespan=lifespan)
app.include_router(router)

# When the frontend is hosted elsewhere (e.g. Vercel), list its address(es) here, comma-separated.
CORS_ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
if CORS_ORIGINS:
    app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=False,
                       allow_methods=["*"], allow_headers=["*"])


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    manager: Manager = ws.app.state.manager
    await ws.accept()
    conn = Connection(ws)
    try:
        while True:
            try:
                msg = await ws.receive_json()
            except (ValueError, KeyError):
                await conn.send({"type": "error", "message": "Bad message"})
                continue
            if not isinstance(msg, dict):
                continue
            try:
                await manager.handle(conn, msg)
            except GameError as exc:
                await conn.send({"type": "error", "message": str(exc)})
    except WebSocketDisconnect:
        pass
    except RuntimeError:          # socket closed mid-receive
        pass
    finally:
        await manager.disconnect(conn)


if FRONTEND.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
else:
    @app.get("/")
    async def no_build() -> dict:
        return {"service": "Ludo Arena API", "health": "/api/health",
                "note": "No frontend here: it is hosted separately, or run `npm run build` in frontend/."}
