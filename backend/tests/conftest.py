import os

# Use a throwaway database for tests (created automatically on the same Postgres server).
os.environ["PGDATABASE"] = "ludo_test"

import asyncio  # noqa: E402

import asyncpg  # noqa: E402
import pytest  # noqa: E402

from app.config import db_settings  # noqa: E402
from app.db import Database  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def clean_test_db():
    async def reset():
        db = Database()
        await db.connect()                 # creates ludo_test + schema if needed
        await db.close()
        con = await asyncpg.connect(**db_settings())
        await con.execute("TRUNCATE users, auth_tokens, friendships, games, game_players RESTART IDENTITY CASCADE")
        await con.close()
    asyncio.run(reset())
    yield
