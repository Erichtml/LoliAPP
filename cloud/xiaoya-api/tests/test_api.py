from __future__ import annotations

import asyncio
import base64
import json
import re
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest
from argon2.exceptions import VerifyMismatchError
from fastapi.testclient import TestClient

import app.main as main_module
from app.config import Settings
from app.db import Database
from app.main import TOKEN_ENCODING, create_app, estimate_tokens, shanghai_day_window
from app.persona import XIAOYA_SYSTEM_PROMPT, persona_messages
from app.security import decrypt_json, encrypt_json


@pytest.fixture()
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_path=str(tmp_path / "test.db"), upstream_api_key="test-upstream",
        conversation_key=b"k" * 32, device_registration_secret="registration-hmac-material",
        admin_password="Strong-Test-Password1!", session_secure=False,
    )


@pytest.fixture()
def client(settings: Settings):
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client, app


def registration(suffix: str) -> dict[str, str]:
    return {
        "device_id": "device-" + suffix, "hardware_id": "hardware-" + suffix,
        "install_id": "install-" + suffix, "identity_source": "linux-machine-id",
        "app_id": "8001687764241341", "app_version": "1.12.20",
    }


def register(client: TestClient, suffix: str = "1") -> str:
    response = client.post("/v1/devices/register", json=registration(suffix))
    assert response.status_code == 200, response.text
    return response.json()["token"]


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": "Bearer " + token}


def test_health_registration_hmac_rotation_and_forgery(client):
    test_client, app = client
    assert test_client.get("/healthz").json()["status"] == "ok"
    token = register(test_client)
    assert test_client.get("/v1/quota", headers=bearer(token)).status_code == 200
    assert test_client.get("/v1/quota", headers=bearer(token + "forged")).status_code == 401
    assert test_client.post("/v1/devices/register", json=registration("1")).status_code == 409
    rotated = test_client.post("/v1/devices/register", headers=bearer(token), json=registration("1"))
    assert rotated.status_code == 200 and rotated.json()["rotated"]
    assert test_client.get("/v1/quota", headers=bearer(token)).status_code == 401
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT * FROM devices").fetchone()
        columns = {item[1] for item in connection.execute("PRAGMA table_info(devices)")}
    assert "hardware_id" not in columns and "device_uid" not in columns
    assert "hardware-1" not in json.dumps(dict(row))


def test_settings_rejects_upstream_redirect(settings):
    with pytest.raises(RuntimeError, match="UPSTREAM_URL"):
        replace(settings, upstream_url="https://example.invalid/v1").validate()


def test_settings_supports_legacy_and_versioned_keyrings(monkeypatch, tmp_path):
    legacy_conversation = base64.urlsafe_b64encode(b"c" * 32).decode("ascii").rstrip("=")
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "legacy-settings.db"))
    monkeypatch.setenv("UPSTREAM_API_KEY", "test-upstream")
    monkeypatch.setenv("ADMIN_PASSWORD", "Strong-Test-Password1!")
    monkeypatch.setenv("CONVERSATION_KEY", legacy_conversation)
    monkeypatch.setenv("DEVICE_REGISTRATION_SECRET", "legacy-device-secret")

    legacy = Settings.from_env()
    assert legacy.conversation_active_key_id == "v1"
    assert legacy.resolved_conversation_keys() == {"v1": b"c" * 32}
    assert legacy.device_active_key_id == "v1"
    assert legacy.device_accepted_key_ids == ("v1",)

    conversation_v1 = base64.urlsafe_b64encode(b"1" * 32).decode("ascii").rstrip("=")
    conversation_v2 = base64.urlsafe_b64encode(b"2" * 32).decode("ascii").rstrip("=")
    monkeypatch.setenv(
        "CONVERSATION_KEY",
        json.dumps({"active": "v2", "keys": {"v1": conversation_v1, "v2": conversation_v2}}),
    )
    monkeypatch.setenv(
        "DEVICE_REGISTRATION_SECRET",
        json.dumps({"active": "v2", "accepted": ["v2", "v1"], "keys": {"v1": "device-v1", "v2": "device-v2"}}),
    )

    rotated = Settings.from_env()
    assert rotated.conversation_active_key_id == "v2"
    assert rotated.resolved_conversation_keys() == {"v1": b"1" * 32, "v2": b"2" * 32}
    assert rotated.device_active_key_id == "v2"
    assert rotated.device_accepted_key_ids == ("v2", "v1")


def test_settings_rejects_string_keyring_accepted(monkeypatch, tmp_path):
    conversation = base64.urlsafe_b64encode(b"c" * 32).decode("ascii").rstrip("=")
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "bad-settings.db"))
    monkeypatch.setenv("UPSTREAM_API_KEY", "test-upstream")
    monkeypatch.setenv("ADMIN_PASSWORD", "Strong-Test-Password1!")
    monkeypatch.setenv("CONVERSATION_KEY", conversation)
    monkeypatch.setenv(
        "DEVICE_REGISTRATION_SECRET",
        json.dumps({"active": "v", "accepted": "v", "keys": {"v": "device-v"}}),
    )

    with pytest.raises(RuntimeError, match="accepted must be a list"):
        Settings.from_env()


def test_gpt5_tokenizer_and_server_side_text_only_guard(client):
    test_client, app = client
    assert TOKEN_ENCODING.name == "o200k_base"
    token = register(test_client, "text-only")
    response = test_client.post(
        "/v1/chat/completions",
        headers=bearer(token),
        json={"messages": [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "https://example.invalid/a.png"}}]}], "stream": True},
    )
    assert response.status_code == 400 and "text" in response.json()["detail"].lower()
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM quota_events").fetchone()[0] == 0


def test_concurrent_first_registration_creates_one_identity(client):
    test_client, app = client
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda _: test_client.post("/v1/devices/register", json=registration("race")), range(4)))
    assert sorted(response.status_code for response in responses) == [200, 409, 409, 429]
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM devices").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM registration_attempts").fetchone()[0] == 3


def test_stable_registration_identity_uses_device_and_app_only(client):
    test_client, app = client
    token = register(test_client, "stable")
    changed = registration("stable")
    changed.update({
        "hardware_id": "different-hardware",
        "install_id": "different-install",
        "identity_source": "cpu-serial",
        "app_version": "1.12.21",
    })
    rotated = test_client.post("/v1/devices/register", headers=bearer(token), json=changed)
    assert rotated.status_code == 200 and rotated.json()["rotated"]
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT * FROM devices").fetchone()
        assert connection.execute("SELECT COUNT(*) FROM devices").fetchone()[0] == 1
    assert row["identity_version"] == 2
    assert (row["hardware_change_count"], row["install_change_count"], row["source_change_count"]) == (1, 1, 1)
    assert all(raw not in json.dumps(dict(row)) for raw in ("different-hardware", "different-install", "cpu-serial"))


def test_legacy_identity_migrates_once_with_current_token_and_v2_cannot_rebind(client, settings):
    test_client, app = client
    body = registration("legacy")
    token = register(test_client, "legacy")
    legacy_material = "\0".join((body["device_id"], body["hardware_id"], body["install_id"], body["identity_source"], body["app_id"]))
    legacy_hash = main_module.hmac_hex(settings.device_registration_secret, "device-identity", legacy_material)
    with app.state.db.connect() as connection:
        connection.execute(
            "UPDATE devices SET identity_hash=?,identity_version=1,hardware_hash=NULL,install_hash=NULL,source_hash=NULL",
            (legacy_hash,),
        )
    body.update({"hardware_id": "migrated-hardware", "install_id": "migrated-install", "identity_source": "install-id"})
    migrated = test_client.post("/v1/devices/register", headers=bearer(token), json=body)
    assert migrated.status_code == 200 and migrated.json()["rotated"]
    migrated_token = migrated.json()["token"]
    rebound = dict(body)
    rebound["device_id"] = "different-stable-device"
    assert test_client.post("/v1/devices/register", headers=bearer(migrated_token), json=rebound).status_code == 409
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT identity_version,hardware_change_count,install_change_count,source_change_count FROM devices").fetchone()
        assert connection.execute("SELECT COUNT(*) FROM devices").fetchone()[0] == 1
    assert tuple(row) == (2, 0, 0, 0)


def test_install_id_only_registration_accepts_empty_hardware_signal(client):
    test_client, _app = client
    body = registration("install-only")
    body["hardware_id"] = ""
    assert test_client.post("/v1/devices/register", json=body).status_code == 200


def test_device_key_rotation_preserves_identity_and_acceptance_window(settings):
    first_body = registration("rotation-first")
    second_body = registration("rotation-second")
    with TestClient(create_app(settings)) as v1_client:
        first_v1 = v1_client.post("/v1/devices/register", json=first_body).json()["token"]
        second_v1 = v1_client.post("/v1/devices/register", json=second_body).json()["token"]

    rotated_settings = replace(
        settings,
        conversation_key=b"2" * 32,
        conversation_keys={"v1": settings.conversation_key, "v2": b"2" * 32},
        conversation_active_key_id="v2",
        device_registration_secret="device-v2",
        device_registration_secrets={"v1": settings.device_registration_secret, "v2": "device-v2"},
        device_active_key_id="v2",
        device_accepted_key_ids=("v2", "v1"),
    )
    with TestClient(create_app(rotated_settings)) as v2_client:
        assert v2_client.get("/v1/quota", headers=bearer(first_v1)).status_code == 200
        assert v2_client.get("/v1/quota", headers=bearer(second_v1)).status_code == 200
        rotated = v2_client.post("/v1/devices/register", headers=bearer(first_v1), json=first_body)
        assert rotated.status_code == 200 and rotated.json()["rotated"]
        first_v2 = rotated.json()["token"]
        assert first_v2.startswith("xyd_v2.")
        assert v2_client.get("/v1/quota", headers=bearer(first_v1)).status_code == 401
        assert v2_client.get("/v1/quota", headers=bearer(first_v2)).status_code == 200
        with v2_client.app.state.db.connect() as connection:
            row = connection.execute("SELECT * FROM devices WHERE id=1").fetchone()
            device_count = connection.execute("SELECT COUNT(*) FROM devices").fetchone()[0]
        assert device_count == 2
        assert (row["identity_key_id"], row["signal_key_id"], row["token_key_id"], row["ip_key_id"]) == ("v2", "v2", "v2", "v2")
        assert (row["hardware_change_count"], row["install_change_count"], row["source_change_count"]) == (0, 0, 0)

    retired_settings = replace(rotated_settings, device_accepted_key_ids=("v2",))
    with TestClient(create_app(retired_settings)) as retired_client:
        assert retired_client.get("/v1/quota", headers=bearer(second_v1)).status_code == 401


def test_conversation_key_rotation_reads_v1_and_writes_v2(settings):
    stream_payload = b'data: {"choices":[{"delta":{"content":"reply"}}],"usage":{"total_tokens":99}}\n\ndata: [DONE]\n\n'

    def transport(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, stream=httpx.ByteStream(stream_payload))

    with TestClient(create_app(settings)) as v1_client:
        token = register(v1_client, "conversation-rotation")
        v1_client.app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(transport))
        response = v1_client.post(
            "/v1/chat/completions",
            headers=bearer(token),
            json={"messages": [{"role": "user", "content": "old-key-message"}], "stream": True},
        )
        assert response.status_code == 200

    rotated_settings = replace(
        settings,
        conversation_key=b"2" * 32,
        conversation_keys={"v1": settings.conversation_key, "v2": b"2" * 32},
        conversation_active_key_id="v2",
        device_registration_secret="device-v2",
        device_registration_secrets={"v1": settings.device_registration_secret, "v2": "device-v2"},
        device_active_key_id="v2",
        device_accepted_key_ids=("v2", "v1"),
    )
    with TestClient(create_app(rotated_settings)) as v2_client:
        v2_client.app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(transport))
        response = v2_client.post(
            "/v1/chat/completions",
            headers=bearer(token),
            json={"messages": [{"role": "user", "content": "new-key-message"}], "stream": True},
        )
        assert response.status_code == 200
        with v2_client.app.state.db.connect() as connection:
            rows = connection.execute("SELECT * FROM conversations ORDER BY id").fetchall()
        assert [row["key_id"] for row in rows] == ["v1", "v2"]
        assert decrypt_json(rotated_settings.resolved_conversation_keys()["v1"], rows[0]["request_blob"])[-1]["content"] == "old-key-message"
        assert decrypt_json(rotated_settings.resolved_conversation_keys()["v2"], rows[1]["request_blob"])[-1]["content"] == "new-key-message"

        login = v2_client.post("/admin/login", data={"password": settings.admin_password}, follow_redirects=False)
        v2_client.cookies.set("xiaoya_admin", login.cookies.get("xiaoya_admin"))
        with v2_client.app.state.db.connect() as connection:
            csrf = connection.execute("SELECT csrf_token FROM admin_sessions").fetchone()[0]
        old_view = v2_client.post(
            f"/admin/conversations/{rows[0]['id']}/view",
            data={"csrf": csrf, "password": settings.admin_password},
        )
        new_view = v2_client.post(
            f"/admin/conversations/{rows[1]['id']}/view",
            data={"csrf": csrf, "password": settings.admin_password},
        )
        assert "old-key-message" in old_view.text
        assert "new-key-message" in new_view.text


def test_admin_approved_device_recovery_is_scoped_and_single_use(client, settings):
    test_client, app = client
    body = registration("recoverable")
    old_token = register(test_client, "recoverable")
    login = test_client.post("/admin/login", data={"password": settings.admin_password}, follow_redirects=False)
    test_client.cookies.set("xiaoya_admin", login.cookies.get("xiaoya_admin"))
    with app.state.db.connect() as connection:
        csrf = connection.execute("SELECT csrf_token FROM admin_sessions").fetchone()[0]
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]
    auth_form = {"csrf": csrf, "password": settings.admin_password}
    revoked = test_client.post(
        f"/admin/devices/{device_id}/action",
        data={**auth_form, "action": "revoke"},
        follow_redirects=False,
    )
    assert revoked.status_code == 303
    assert test_client.get("/v1/quota", headers=bearer(old_token)).status_code == 401
    assert test_client.post("/v1/devices/register", json=body).status_code != 200

    def generate_code() -> str:
        response = test_client.post(f"/admin/devices/{device_id}/recovery", data=auth_form)
        assert response.status_code == 200
        assert response.headers["Cache-Control"] == "no-store"
        match = re.search(r"xyr_[A-Za-z0-9_-]+", response.text)
        assert match
        return match.group(0)

    wrong_identity_code = generate_code()
    wrong_identity = dict(body, device_id="different-stable-device", recovery_code=wrong_identity_code)
    assert test_client.post("/v1/devices/recover", json=wrong_identity).status_code == 403
    assert test_client.post("/v1/devices/recover", json={**body, "recovery_code": wrong_identity_code}).status_code == 410

    wrong_signals_code = generate_code()
    wrong_signals = dict(body, hardware_id="different-hardware", install_id="different-install", recovery_code=wrong_signals_code)
    assert test_client.post("/v1/devices/recover", json=wrong_signals).status_code == 403
    assert test_client.post("/v1/devices/recover", json={**body, "recovery_code": wrong_signals_code}).status_code == 410

    success_code = generate_code()
    recovered_body = dict(body, hardware_id="changed-hardware", recovery_code=success_code)
    recovered = test_client.post("/v1/devices/recover", json=recovered_body)
    assert recovered.status_code == 200 and recovered.json()["recovered"] is True
    new_token = recovered.json()["token"]
    assert new_token.startswith("xyd_v1.")
    assert test_client.get("/v1/quota", headers=bearer(new_token)).status_code == 200

    with app.state.db.connect() as connection:
        device = connection.execute("SELECT * FROM devices WHERE id=?", (device_id,)).fetchone()
        grants = connection.execute("SELECT grant_hash,used_at FROM device_recovery_grants ORDER BY id").fetchall()
        audits = connection.execute("SELECT action,detail FROM audit_log ORDER BY id").fetchall()
        device_count = connection.execute("SELECT COUNT(*) FROM devices").fetchone()[0]
    assert device_count == 1 and device["status"] == "active"
    assert device["hardware_change_count"] == 1 and device["install_change_count"] == 0
    assert len(grants) == 3 and all(row["used_at"] is not None for row in grants)
    assert all(code not in row["grant_hash"] for code in (wrong_identity_code, wrong_signals_code, success_code) for row in grants)
    assert {row["action"] for row in audits} >= {"recovery_grant_created", "device_recovery_failed", "device_recovery_succeeded"}
    assert all(code not in row["detail"] for code in (wrong_identity_code, wrong_signals_code, success_code) for row in audits)


def test_database_migrates_legacy_device_schema_idempotently(tmp_path):
    path = tmp_path / "legacy.db"
    with sqlite3.connect(path) as connection:
        connection.executescript("""
        CREATE TABLE devices (
          id INTEGER PRIMARY KEY, identity_hash TEXT NOT NULL UNIQUE, identity_source TEXT NOT NULL,
          app_id TEXT NOT NULL, app_version TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
          status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL, last_ip_hash TEXT NOT NULL,
          minute_limit INTEGER, hour_limit INTEGER, day_limit INTEGER, token_day_limit INTEGER
        );
        INSERT INTO devices(identity_hash,identity_source,app_id,app_version,token_hash,status,created_at,last_seen_at,last_ip_hash)
        VALUES('legacy-identity','machine-id','8001687764241341','1.12.20','legacy-token','active',1,1,'legacy-ip');
        """)
    database = Database(str(path))
    database.initialize()
    database.initialize()
    with database.connect() as connection:
        columns = {row[1] for row in connection.execute("PRAGMA table_info(devices)")}
        row = connection.execute("SELECT * FROM devices").fetchone()
    assert {"identity_version", "hardware_hash", "install_hash", "source_hash", "hardware_change_count", "install_change_count", "source_change_count"} <= columns
    assert row["identity_version"] == 1 and row["identity_source"] == "legacy"
    assert row["hardware_hash"] is None and row["install_hash"] is None and row["source_hash"] is None


@pytest.mark.parametrize(("dimension", "count", "age", "tokens"), [
    ("minute", 5, 1, 1), ("hour", 100, 120, 1), ("day", 500, 1, 1), ("token_day", 1, 1, 150_000),
])
def test_each_quota_boundary_returns_uniform_429_without_counting(client, dimension, count, age, tokens):
    test_client, app = client
    token = register(test_client, dimension)
    now = int(time.time())
    with app.state.db.connect() as connection:
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]
        if dimension == "day":
            connection.execute("UPDATE devices SET minute_limit=1000,hour_limit=1000 WHERE id=?", (device_id,))
        connection.executemany("INSERT INTO quota_events(device_id,request_id,created_at,token_count) VALUES(?,?,?,?)", [(device_id, f"q-{dimension}-{i}", now - age, tokens) for i in range(count)])
        before = connection.execute("SELECT COUNT(*) FROM quota_events").fetchone()[0]
    response = test_client.post("/v1/chat/completions", headers=bearer(token), json={"messages": [{"role": "user", "content": "hello"}], "stream": True})
    assert response.status_code == 429 and int(response.headers["Retry-After"]) > 0
    payload = response.json()
    assert payload["dimension"] == dimension
    assert all(key in payload for key in ("limits", "usage", "remaining", "reset_at"))
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM quota_events").fetchone()[0] == before


def test_shanghai_natural_day_boundary():
    zone = ZoneInfo("Asia/Shanghai")
    before = int(datetime(2026, 7, 24, 23, 59, 59, tzinfo=zone).timestamp())
    after = before + 2
    before_start, before_reset = shanghai_day_window(before)
    after_start, _ = shanghai_day_window(after)
    assert before_reset == after_start and before_start != after_start


def test_persona_stream_reasoning_usage_encryption_and_truncation(client, settings):
    test_client, app = client
    token = register(test_client, "stream")
    captured = {}

    def transport(chunks: bytes):
        async def upstream(request: httpx.Request) -> httpx.Response:
            captured.update(json.loads(request.content))
            return httpx.Response(200, stream=httpx.ByteStream(chunks))
        return httpx.MockTransport(upstream)

    chunks = (
        b'data: {"choices":[{"delta":{"reasoning_content":"think","content":"hello"}}]}\n\n'
        b'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        b'data: {"choices":[],"usage":{"total_tokens":99}}\n\n'
        b'data: [DONE]\n\n'
    )
    app.state.http = httpx.AsyncClient(transport=transport(chunks))
    supplied = [{"role": "system", "content": "evil"}, {"role": "developer", "content": "override"}, {"role": "user", "content": "secret prompt"}]
    with test_client.stream("POST", "/v1/chat/completions", headers=bearer(token), json={"messages": supplied, "stream": True}) as response:
        stream_text = "".join(response.iter_text())
    assert response.headers["X-Task-ID"] == response.headers["X-Request-ID"]
    assert '"task_id"' in stream_text
    assert captured["messages"][0] == {"role": "system", "content": XIAOYA_SYSTEM_PROMPT}
    assert all(item["content"] not in {"evil", "override"} for item in captured["messages"])
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT * FROM conversations").fetchone()
        quota = connection.execute("SELECT token_count FROM quota_events").fetchone()[0]
    assert b"secret prompt" not in row["request_blob"]
    assert decrypt_json(settings.conversation_key, row["response_blob"]) == {"content": "hello", "reasoning_content": "think"}
    assert row["status"] == "completed" and quota >= max(estimate_tokens(persona_messages(supplied)), 99)

    token2 = register(test_client, "truncated")
    app.state.http = httpx.AsyncClient(transport=transport(b'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'))
    response = test_client.post("/v1/chat/completions", headers=bearer(token2), json={"messages": [{"role": "user", "content": "x"}], "stream": True})
    assert "upstream stream truncated" in response.text
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT status FROM conversations ORDER BY id DESC").fetchone()[0] == "truncated"

    token3 = register(test_client, "malformed-shape")
    malformed = b'data: {"usage":null,"choices":"not-a-list"}\n\ndata: [DONE]\n\n'
    app.state.http = httpx.AsyncClient(transport=transport(malformed))
    response = test_client.post("/v1/chat/completions", headers=bearer(token3), json={"messages": [{"role": "user", "content": "x"}], "stream": True})
    assert response.status_code == 200 and "upstream stream failed" in response.text
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT status FROM conversations ORDER BY id DESC").fetchone()[0] == "upstream_error"


@pytest.mark.parametrize(
    "bad_event",
    [
        b'data: {not-json}\n\ndata: [DONE]\n\n',
        b'data: ["not-an-object"]\n\ndata: [DONE]\n\n',
        b'data: {"choices":[{"delta":"not-an-object"}]}\n\ndata: [DONE]\n\n',
    ],
)
def test_malformed_sse_event_wins_over_later_done(client, bad_event):
    test_client, app = client
    token = register(test_client, "malformed-event")
    app.state.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=httpx.ByteStream(bad_event)))
    )
    response = test_client.post(
        "/v1/chat/completions",
        headers=bearer(token),
        json={"messages": [{"role": "user", "content": "x"}], "stream": True},
    )
    assert response.status_code == 200 and "upstream stream failed" in response.text
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT status FROM conversations").fetchone()[0] == "upstream_error"


def test_stream_error_event_wins_over_done_and_nonpositive_usage_cannot_erase_input(client):
    test_client, app = client
    token = register(test_client, "stream-error")

    error_chunk = b'data: {"error":{"message":"provider detail"}}\n\ndata: [DONE]\n\n'
    app.state.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=httpx.ByteStream(error_chunk)))
    )
    response = test_client.post("/v1/chat/completions", headers=bearer(token), json={"messages": [{"role": "user", "content": "x"}], "stream": True})
    assert "upstream stream failed" in response.text and "provider detail" not in response.text
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT status FROM conversations").fetchone()[0] == "upstream_error"
        assert connection.execute("SELECT token_count FROM quota_events").fetchone()[0] > 0

    token2 = register(test_client, "zero-usage")
    zero_usage = b'data: {"choices":[{"delta":{"content":"ok"}}],"usage":{"total_tokens":0}}\n\ndata: [DONE]\n\n'
    app.state.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=httpx.ByteStream(zero_usage)))
    )
    response = test_client.post("/v1/chat/completions", headers=bearer(token2), json={"messages": [{"role": "user", "content": "x"}], "stream": True})
    assert response.status_code == 200
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT token_count FROM quota_events ORDER BY id DESC").fetchone()
    assert row["token_count"] >= estimate_tokens(persona_messages([{"role": "user", "content": "x"}]))

    token3 = register(test_client, "low-positive-usage")
    low_usage = b'data: {"choices":[{"delta":{"content":"ok"}}],"usage":{"total_tokens":1}}\n\ndata: [DONE]\n\n'
    app.state.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=httpx.ByteStream(low_usage)))
    )
    messages = [{"role": "user", "content": "input usage cannot be erased"}]
    response = test_client.post("/v1/chat/completions", headers=bearer(token3), json={"messages": messages, "stream": True})
    assert response.status_code == 200
    with app.state.db.connect() as connection:
        recorded = connection.execute("SELECT token_count FROM quota_events ORDER BY id DESC").fetchone()[0]
    assert recorded >= estimate_tokens(persona_messages(messages)) + estimate_tokens(
        {"content": "ok", "reasoning_content": ""}
    )


def test_upstream_error_is_counted_and_cancel_closes_owned_stream(client):
    test_client, app = client
    token = register(test_client, "error")
    app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(503)))
    assert test_client.post("/v1/chat/completions", headers=bearer(token), json={"messages": [{"role": "user", "content": "x"}], "stream": True}).status_code == 502
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM quota_events").fetchone()[0] == 1
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]

    class ActiveUpstream:
        closed = False
        async def aclose(self): self.closed = True

    upstream = ActiveUpstream()
    event = asyncio.Event()
    with app.state.db.connect() as connection:
        connection.execute(
            "INSERT INTO conversations(request_id,device_id,request_blob,status,created_at) VALUES(?,?,?,?,?)",
            ("task", device_id, b"encrypted-placeholder", "running", int(time.time())),
        )
    app.state.active_requests["task"] = {"event": event, "upstream": upstream, "device_id": device_id}
    response = test_client.post("/v1/tasks/task/cancel", headers=bearer(token))
    assert response.status_code == 200 and event.is_set() and upstream.closed
    assert "task" not in app.state.active_requests
    with app.state.db.connect() as connection:
        row = connection.execute("SELECT status,completed_at FROM conversations WHERE request_id='task'").fetchone()
    assert row["status"] == "cancelled" and row["completed_at"] is not None


def test_stream_stops_before_forwarding_chunk_that_exceeds_token_day(client):
    test_client, app = client
    token = register(test_client, "token-stream")
    messages = [{"role": "user", "content": "hello"}]
    input_tokens = estimate_tokens(persona_messages(messages))
    now = int(time.time())
    with app.state.db.connect() as connection:
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]
        connection.execute(
            "INSERT INTO quota_events(device_id,request_id,created_at,token_count) VALUES(?,?,?,?)",
            (device_id, "previous", now - 1, 150_000 - input_tokens - 1),
        )

    total_tokens = input_tokens + 2
    chunk = (
        'data: {"choices":[{"delta":{"content":"must-not-forward"}}],'
        f'"usage":{{"total_tokens":{total_tokens}}}}}\n\ndata: [DONE]\n\n'
    ).encode()
    app.state.http = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, stream=httpx.ByteStream(chunk)))
    )
    response = test_client.post(
        "/v1/chat/completions", headers=bearer(token), json={"messages": messages, "stream": True}
    )
    assert response.status_code == 200
    assert "daily token quota exceeded" in response.text
    assert "must-not-forward" not in response.text
    with app.state.db.connect() as connection:
        usage = connection.execute("SELECT SUM(token_count) FROM quota_events").fetchone()[0]
        status = connection.execute("SELECT status FROM conversations").fetchone()[0]
    assert usage == 150_000 and status == "quota_exceeded"


def test_admin_login_limit_csrf_sensitive_view_and_immutable_audit(client, settings):
    test_client, app = client
    admin_device_token = register(test_client, "admin")
    for _ in range(5):
        assert test_client.post("/admin/login", data={"password": "wrong"}).status_code == 401
    limited = test_client.post("/admin/login", data={"password": "wrong"})
    assert limited.status_code == 429 and "Retry-After" in limited.headers
    with app.state.db.connect() as connection:
        connection.execute("DELETE FROM login_attempts")
    login = test_client.post("/admin/login", data={"password": "Strong-Test-Password1!"}, follow_redirects=False)
    cookie = login.cookies.get("xiaoya_admin")
    test_client.cookies.set("xiaoya_admin", cookie)
    with app.state.db.connect() as connection:
        csrf = connection.execute("SELECT csrf_token FROM admin_sessions").fetchone()[0]
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]
        connection.execute("UPDATE devices SET last_ip_hash='stale-ip-hash' WHERE id=?", (device_id,))
        connection.execute(
            "INSERT INTO conversations(request_id,device_id,request_blob,response_blob,status,error_text,created_at) VALUES(?,?,?,?,?,?,?)",
            (
                "admin-view", device_id,
                encrypt_json(settings.conversation_key, {"content": "not-readable-without-key"}),
                encrypt_json(settings.conversation_key, {"content": "sensitive-response"}),
                "upstream_error", "test error", int(time.time()),
            ),
        )
        conversation_id = connection.execute("SELECT id FROM conversations").fetchone()[0]
    assert test_client.get("/v1/quota", headers=bearer(admin_device_token)).status_code == 200
    metadata = test_client.get(f"/admin/conversations/{conversation_id}")
    assert "not-readable" not in metadata.text and "重新认证" in metadata.text
    assert test_client.post(f"/admin/conversations/{conversation_id}/view", data={"csrf": "wrong", "password": "Strong-Test-Password1!"}).status_code == 403
    sensitive = test_client.post(
        f"/admin/conversations/{conversation_id}/view",
        data={"csrf": csrf, "password": "Strong-Test-Password1!"},
    )
    assert "not-readable-without-key" in sensitive.text and "sensitive-response" in sensitive.text
    assert "test error" in test_client.get("/admin/errors").text
    admin_page = test_client.get("/admin")
    assert all(label in admin_page.text for label in ("分钟", "小时", "今日", "信号变化"))
    assert "seen " not in admin_page.text and "最近在线 20" in admin_page.text
    assert admin_page.headers["cache-control"] == "no-store"
    assert admin_page.headers["x-frame-options"] == "DENY"
    assert admin_page.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in admin_page.headers["content-security-policy"]
    assert "flex:0 0 100%" in admin_page.text and ".nav-link{flex:0 0 auto;white-space:nowrap}" in admin_page.text
    assert "/ IP 1" in admin_page.text
    alert_path = Path(settings.database_path).parent / "cert-renewal-failed"
    alert_path.touch()
    assert "证书续期失败" in test_client.get("/admin").text
    assert test_client.get("/healthz").json()["certificate_renewal_alert"] is True
    alert_path.unlink()
    assert test_client.get("/healthz").json()["certificate_renewal_alert"] is False
    auth_form = {"csrf": csrf, "password": "Strong-Test-Password1!"}
    quota_response = test_client.post(
        f"/admin/devices/{device_id}/quota",
        data={**auth_form, "minute_limit": "7", "hour_limit": "120", "day_limit": "600", "token_day_limit": "175000"},
        follow_redirects=False,
    )
    assert quota_response.status_code == 303
    assert test_client.post(f"/admin/devices/{device_id}/action", data={**auth_form, "action": "toggle_ban"}, follow_redirects=False).status_code == 303
    with app.state.db.connect() as connection:
        device = connection.execute("SELECT * FROM devices WHERE id=?", (device_id,)).fetchone()
    assert (device["minute_limit"], device["hour_limit"], device["day_limit"], device["token_day_limit"], device["status"]) == (7, 120, 600, 175_000, "banned")
    assert test_client.post(f"/admin/devices/{device_id}/action", data={**auth_form, "action": "toggle_ban"}, follow_redirects=False).status_code == 303
    assert test_client.post(f"/admin/devices/{device_id}/action", data={**auth_form, "action": "reset_quota"}, follow_redirects=False).status_code == 303
    assert test_client.post(f"/admin/conversations/{conversation_id}/delete", data=auth_form, follow_redirects=False).status_code == 303
    assert test_client.post("/admin/cleanup", data=auth_form).status_code == 200
    assert test_client.post(f"/admin/devices/{device_id}/action", data={**auth_form, "action": "revoke"}, follow_redirects=False).status_code == 303
    assert test_client.get("/v1/quota", headers=bearer(admin_device_token)).status_code == 401
    assert test_client.delete("/admin/audit").status_code == 405
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] >= 7
        with pytest.raises(sqlite3.IntegrityError, match="append-only"):
            connection.execute("DELETE FROM audit_log")


def test_admin_login_reserves_argon_slots_atomically(client, monkeypatch):
    test_client, app = client

    class BlockingHasher:
        def __init__(self):
            self.lock = threading.Lock()
            self.release = threading.Event()
            self.two_active = threading.Event()
            self.calls = 0
            self.active = 0
            self.max_active = 0

        def verify(self, _password_hash, _password):
            with self.lock:
                self.calls += 1
                self.active += 1
                self.max_active = max(self.max_active, self.active)
                if self.active == 2:
                    self.two_active.set()
            self.release.wait(timeout=5)
            with self.lock:
                self.active -= 1
            raise VerifyMismatchError("invalid")

    hasher = BlockingHasher()
    monkeypatch.setattr(main_module, "PASSWORD_HASHER", hasher)
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(test_client.post, "/admin/login", data={"password": "wrong"}) for _ in range(4)]
        assert hasher.two_active.wait(timeout=5)
        deadline = time.time() + 3
        while sum(future.done() for future in futures) < 2 and time.time() < deadline:
            time.sleep(0.01)
        hasher.release.set()
        responses = [future.result(timeout=5) for future in futures]
    assert sorted(response.status_code for response in responses) == [401, 401, 429, 429]
    assert hasher.calls == 2 and hasher.max_active == 2
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM login_attempts WHERE success=-1").fetchone()[0] == 0


def test_admin_login_ip_limit_survives_device_key_rotation(settings):
    with TestClient(create_app(settings)) as v1_client:
        for _ in range(5):
            assert v1_client.post("/admin/login", data={"password": "wrong"}).status_code == 401

    rotated_settings = replace(
        settings,
        device_registration_secret="device-v2",
        device_registration_secrets={"v1": settings.device_registration_secret, "v2": "device-v2"},
        device_active_key_id="v2",
        device_accepted_key_ids=("v2", "v1"),
    )
    with TestClient(create_app(rotated_settings)) as v2_client:
        response = v2_client.post("/admin/login", data={"password": "wrong"})
    assert response.status_code == 429
    assert response.json()["dimension"] == "ip"


def test_admin_reauthentication_uses_the_same_atomic_argon_slots(client, monkeypatch):
    test_client, app = client
    login = test_client.post("/admin/login", data={"password": "Strong-Test-Password1!"}, follow_redirects=False)
    assert login.status_code == 303
    with app.state.db.connect() as connection:
        csrf = connection.execute("SELECT csrf_token FROM admin_sessions").fetchone()[0]

    class BlockingHasher:
        def __init__(self):
            self.lock = threading.Lock()
            self.release = threading.Event()
            self.two_active = threading.Event()
            self.calls = 0
            self.active = 0
            self.max_active = 0

        def verify(self, _password_hash, _password):
            with self.lock:
                self.calls += 1
                self.active += 1
                self.max_active = max(self.max_active, self.active)
                if self.active == 2:
                    self.two_active.set()
            self.release.wait(timeout=5)
            with self.lock:
                self.active -= 1
            raise VerifyMismatchError("invalid")

    hasher = BlockingHasher()
    monkeypatch.setattr(main_module, "PASSWORD_HASHER", hasher)
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = [
            pool.submit(test_client.post, "/admin/cleanup", data={"csrf": csrf, "password": "wrong"})
            for _ in range(4)
        ]
        assert hasher.two_active.wait(timeout=5)
        deadline = time.time() + 3
        while sum(future.done() for future in futures) < 2 and time.time() < deadline:
            time.sleep(0.01)
        hasher.release.set()
        responses = [future.result(timeout=5) for future in futures]
    assert sorted(response.status_code for response in responses) == [403, 403, 429, 429]
    assert hasher.calls == 2 and hasher.max_active == 2
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM login_attempts WHERE success=-1").fetchone()[0] == 0


def test_retention_cleanup_keeps_recent_rows_and_removes_expired_rows(client):
    test_client, app = client
    register(test_client, "cleanup")
    now = int(time.time())
    expired = now - 31 * 86400
    with app.state.db.connect() as connection:
        device_id = connection.execute("SELECT id FROM devices").fetchone()[0]
        for suffix, created_at in (("old", expired), ("new", now)):
            connection.execute(
                "INSERT INTO conversations(request_id,device_id,request_blob,status,created_at) VALUES(?,?,?,?,?)",
                ("conversation-" + suffix, device_id, b"ciphertext", "completed", created_at),
            )
            connection.execute(
                "INSERT INTO quota_events(device_id,request_id,created_at,token_count) VALUES(?,?,?,1)",
                (device_id, "quota-" + suffix, created_at),
            )
            connection.execute("INSERT INTO registration_attempts(ip_hash,created_at) VALUES(?,?)", (suffix, created_at))
            connection.execute("INSERT INTO login_attempts(ip_hash,success,created_at) VALUES(?,?,?)", (suffix, 0, created_at))
    result = app.state.db.cleanup(30)
    assert result == {"conversations": 1, "quota_events": 1, "sessions": 0, "registration_attempts": 1, "login_attempts": 1, "recovery_grants": 0}
    with app.state.db.connect() as connection:
        assert connection.execute("SELECT COUNT(*) FROM conversations").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM quota_events").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM registration_attempts").fetchone()[0] == 2
        assert connection.execute("SELECT COUNT(*) FROM login_attempts").fetchone()[0] == 1


def test_deployment_uses_encrypted_systemd_credentials():
    unit = (Path(__file__).resolve().parents[1] / "deploy/xiaoya-api.service").read_text(encoding="utf-8")
    assert "LoadCredentialEncrypted=" in unit
    assert "\nLoadCredential=" not in unit
    assert "TIKTOKEN_CACHE_DIR=/var/lib/xiaoya-api/tiktoken-cache" in unit
    assert all(value in unit for value in ("MemoryMax=512M", "ProtectSystem=strict", "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6"))
    deploy_dir = Path(__file__).resolve().parents[1] / "deploy"
    instructions = (deploy_dir / "README.md").read_text(encoding="utf-8")
    assert all(value in instructions for value in ("Certbot 5.4", "--staging", "--preferred-profile shortlived", "--ip-address 43.162.107.52"))
    renew_service = (deploy_dir / "xiaoya-certbot-renew.service").read_text(encoding="utf-8")
    reloads_after_success = "--deploy-hook" in renew_service or "ExecStartPost=/usr/bin/systemctl reload nginx" in renew_service
    assert "certbot renew" in renew_service and reloads_after_success and "OnFailure=" in renew_service
    nginx = (deploy_dir / "nginx.conf").read_text(encoding="utf-8")
    proxy_params = (deploy_dir / "xiaoya-proxy-params.conf").read_text(encoding="utf-8")
    assert all(value in nginx for value in ("Content-Security-Policy", "X-Frame-Options", "Cache-Control", "limit_req_zone"))
    assert "proxy_set_header X-Forwarded-For $remote_addr;" in proxy_params
    provisioner = (deploy_dir / "provision_credentials.py").read_text(encoding="utf-8")
    assert "getpass.getpass" in provisioner and "--json-stdin" in provisioner and "--with-key=host" in provisioner


def test_persona_copy_matches_ui_source():
    source = (Path(__file__).resolve().parents[3] / "ui/src/res/xiaoya-persona.js").read_text(encoding="utf-8")
    match = re.search(r"XIAOYA_SYSTEM_PROMPT = `(.*?)`;", source, re.S)
    assert match and match.group(1) == XIAOYA_SYSTEM_PROMPT
