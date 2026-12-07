from app.config import clean_dsn, db_settings


def test_neon_url_is_cleaned(monkeypatch):
    url = ("postgresql://u:p@ep-cool-1234.us-east-2.aws.neon.tech/ludo"
           "?sslmode=require&channel_binding=require")
    assert clean_dsn(url) == "postgresql://u:p@ep-cool-1234.us-east-2.aws.neon.tech/ludo?sslmode=require"
    assert clean_dsn("postgres://u:p@h/db").startswith("postgresql://")

    monkeypatch.setenv("DATABASE_URL", url)
    assert db_settings() == {"dsn": clean_dsn(url)}


def test_pooled_url_disables_statement_cache(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ep-cool-1234-pooler.neon.tech/ludo?sslmode=require")
    assert db_settings()["statement_cache_size"] == 0


def test_pg_variables_without_url(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert "dsn" not in db_settings()
