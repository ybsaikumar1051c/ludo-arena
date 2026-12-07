"""Start the Ludo Arena server:  python run.py

Env: PORT / HOST (default 0.0.0.0:8765), RELOAD=1, and SSL_CERTFILE + SSL_KEYFILE for HTTPS
(browsers only allow the microphone on https:// pages or on localhost).
"""
import os

import uvicorn

from app import config  # noqa: F401  (loads .env)

if __name__ == "__main__":
    uvicorn.run("app.main:app", host=os.environ.get("HOST", "0.0.0.0"),
                port=int(os.environ.get("PORT", 8765)),
                reload=os.environ.get("RELOAD") == "1",
                ssl_certfile=os.environ.get("SSL_CERTFILE") or None,
                ssl_keyfile=os.environ.get("SSL_KEYFILE") or None)
