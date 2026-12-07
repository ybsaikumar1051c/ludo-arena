"""Settings from environment variables, with a .env file in the project root as a fallback."""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(ROOT / ".env")


def clean_dsn(url: str) -> str:
    """Make a hosted-Postgres URL (Neon, Render, Supabase...) acceptable to asyncpg."""
    parts = urlsplit(url.strip())
    query = [(k, v) for k, v in parse_qsl(parts.query) if k != "channel_binding"]   # asyncpg rejects it
    scheme = "postgresql" if parts.scheme in ("postgres", "postgresql+asyncpg") else parts.scheme
    return urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def db_settings() -> dict:
    """DATABASE_URL (one connection string, used when hosting) wins over the PG* variables."""
    url = os.environ.get("DATABASE_URL", "").strip()
    if url:
        dsn = clean_dsn(url)
        settings: dict = {"dsn": dsn}
        if "-pooler" in (urlsplit(dsn).hostname or ""):
            settings["statement_cache_size"] = 0     # PgBouncer (Neon pooled URL) can't keep prepared statements
        return settings
    return {
        "host": os.environ.get("PGHOST", "localhost"),
        "port": int(os.environ.get("PGPORT", 5432)),
        "user": os.environ.get("PGUSER", "postgres"),
        "password": os.environ.get("PGPASSWORD", ""),
        "database": os.environ.get("PGDATABASE", "ludo"),
    }

