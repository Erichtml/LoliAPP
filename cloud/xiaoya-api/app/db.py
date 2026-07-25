from __future__ import annotations

import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


SCHEMA = """
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
 id INTEGER PRIMARY KEY, identity_hash TEXT NOT NULL UNIQUE, identity_source TEXT NOT NULL,
 identity_version INTEGER NOT NULL DEFAULT 2,
 identity_key_id TEXT NOT NULL DEFAULT 'v1', signal_key_id TEXT NOT NULL DEFAULT 'v1',
 app_id TEXT NOT NULL, app_version TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE, token_key_id TEXT NOT NULL DEFAULT 'v1', status TEXT NOT NULL DEFAULT 'active',
 created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, last_ip_hash TEXT NOT NULL, ip_key_id TEXT NOT NULL DEFAULT 'v1',
 ip_change_count INTEGER NOT NULL DEFAULT 0,
 hardware_hash TEXT, install_hash TEXT, source_hash TEXT,
 hardware_change_count INTEGER NOT NULL DEFAULT 0,
 install_change_count INTEGER NOT NULL DEFAULT 0,
 source_change_count INTEGER NOT NULL DEFAULT 0,
 minute_limit INTEGER, hour_limit INTEGER, day_limit INTEGER, token_day_limit INTEGER
);
CREATE TABLE IF NOT EXISTS registration_attempts (
 id INTEGER PRIMARY KEY, ip_hash TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS registration_ip_time ON registration_attempts(ip_hash, created_at);
CREATE TABLE IF NOT EXISTS quota_events (
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, token_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS quota_device_time ON quota_events(device_id, created_at);
CREATE TABLE IF NOT EXISTS conversations (
 id INTEGER PRIMARY KEY, request_id TEXT NOT NULL UNIQUE,
 device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
 request_blob BLOB NOT NULL, response_blob BLOB, key_id TEXT NOT NULL DEFAULT 'v1',
 status TEXT NOT NULL, error_text TEXT NOT NULL DEFAULT '', latency_ms INTEGER,
 created_at INTEGER NOT NULL, completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS conversation_created ON conversations(created_at);
CREATE TABLE IF NOT EXISTS device_recovery_grants (
 id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
 grant_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
);
CREATE INDEX IF NOT EXISTS recovery_grant_expiry ON device_recovery_grants(expires_at);
CREATE TABLE IF NOT EXISTS admin_sessions (
 token_hash TEXT PRIMARY KEY, csrf_token TEXT NOT NULL, created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY, action TEXT NOT NULL, actor TEXT NOT NULL,
 target TEXT NOT NULL, detail TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TABLE IF NOT EXISTS login_attempts (
 id INTEGER PRIMARY KEY, ip_hash TEXT NOT NULL, success INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_ip_time ON login_attempts(ip_hash, created_at);
CREATE INDEX IF NOT EXISTS login_time ON login_attempts(created_at);
"""


class Database:
    def __init__(self, path: str):
        self.path = path

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=10000")
        return connection

    def initialize(self) -> None:
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("PRAGMA synchronous=NORMAL")
            connection.executescript(SCHEMA)
            device_columns = {row[1] for row in connection.execute("PRAGMA table_info(devices)")}
            migrations = (
                ("identity_version", "INTEGER NOT NULL DEFAULT 1"),
                ("identity_key_id", "TEXT NOT NULL DEFAULT 'v1'"),
                ("signal_key_id", "TEXT NOT NULL DEFAULT 'v1'"),
                ("token_key_id", "TEXT NOT NULL DEFAULT 'v1'"),
                ("ip_key_id", "TEXT NOT NULL DEFAULT 'v1'"),
                ("ip_change_count", "INTEGER NOT NULL DEFAULT 0"),
                ("hardware_hash", "TEXT"),
                ("install_hash", "TEXT"),
                ("source_hash", "TEXT"),
                ("hardware_change_count", "INTEGER NOT NULL DEFAULT 0"),
                ("install_change_count", "INTEGER NOT NULL DEFAULT 0"),
                ("source_change_count", "INTEGER NOT NULL DEFAULT 0"),
            )
            for name, declaration in migrations:
                if name not in device_columns:
                    connection.execute(f"ALTER TABLE devices ADD COLUMN {name} {declaration}")
            connection.execute("UPDATE devices SET identity_source='legacy' WHERE identity_version=1")
            conversation_columns = {row[1] for row in connection.execute("PRAGMA table_info(conversations)")}
            if "key_id" not in conversation_columns:
                connection.execute("ALTER TABLE conversations ADD COLUMN key_id TEXT NOT NULL DEFAULT 'v1'")

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        connection = self.connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            yield connection
            connection.execute("COMMIT")
        except Exception:
            connection.execute("ROLLBACK")
            raise
        finally:
            connection.close()

    def cleanup(self, retention_days: int) -> dict[str, int]:
        cutoff = int(time.time()) - retention_days * 86400
        now = int(time.time())
        with self.transaction() as connection:
            conversations = connection.execute("DELETE FROM conversations WHERE created_at < ?", (cutoff,)).rowcount
            quotas = connection.execute("DELETE FROM quota_events WHERE created_at < ?", (cutoff,)).rowcount
            sessions = connection.execute("DELETE FROM admin_sessions WHERE expires_at < ?", (now,)).rowcount
            registrations = connection.execute("DELETE FROM registration_attempts WHERE created_at < ?", (cutoff,)).rowcount
            logins = connection.execute("DELETE FROM login_attempts WHERE created_at < ?", (cutoff,)).rowcount
            recovery_grants = connection.execute(
                "DELETE FROM device_recovery_grants WHERE expires_at < ? OR (used_at IS NOT NULL AND used_at < ?)",
                (now, cutoff),
            ).rowcount
        return {
            "conversations": conversations,
            "quota_events": quotas,
            "sessions": sessions,
            "registration_attempts": registrations,
            "login_attempts": logins,
            "recovery_grants": recovery_grants,
        }
