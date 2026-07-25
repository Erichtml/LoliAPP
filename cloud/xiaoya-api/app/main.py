from __future__ import annotations

import asyncio
import codecs
import html
import json
from pathlib import Path
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, time as datetime_time, timedelta
from typing import Any, AsyncIterator
from zoneinfo import ZoneInfo

import httpx
import tiktoken
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, FastAPI, Form, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, StreamingResponse
from pydantic import BaseModel, Field

from .config import Settings, validate_admin_password
from .db import Database
from .persona import persona_messages
from .security import PASSWORD_HASHER, constant_equals, csrf_token, decrypt_json, device_token_key_id, digest_token, encrypt_json, hmac_hex, new_token, signed_device_token


DEFAULT_LIMITS = {"minute": 5, "hour": 100, "day": 500, "token_day": 150_000}
REGISTRATION_LIMITS = {"minute": 3, "hour": 5, "day": 5}
REGISTRATION_WINDOWS = {"minute": 60, "hour": 3600, "day": 86400}
SUPPORTED_APP_ID = "8001687764241341"
ADMIN_LOGIN_IP_LIMIT = 5
ADMIN_LOGIN_IP_WINDOW = 900
ADMIN_LOGIN_GLOBAL_LIMIT = 30
ADMIN_LOGIN_GLOBAL_WINDOW = 60
ADMIN_ARGON_CONCURRENCY = 2
ADMIN_ARGON_PENDING_TTL = 120
RECOVERY_CODE_TTL = 600
# tiktoken 0.13 maps the GPT-5 family to o200k_base but has no gpt-5.4 alias yet.
TOKEN_ENCODING = tiktoken.get_encoding("o200k_base")


class RegisterBody(BaseModel):
    device_id: str = Field(min_length=3, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    hardware_id: str = Field(max_length=256)
    install_id: str = Field(min_length=3, max_length=256)
    identity_source: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:-]+$")
    app_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:-]+$")
    app_version: str = Field(min_length=1, max_length=32, pattern=r"^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][A-Za-z0-9.-]+)?$")


class RecoveryBody(RegisterBody):
    recovery_code: str = Field(min_length=24, max_length=160, pattern=r"^xyr_[A-Za-z0-9_-]+$")


class ChatBody(BaseModel):
    messages: list[dict[str, Any]] = Field(min_length=1)
    stream: bool = True


def estimate_tokens(value: Any) -> int:
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return max(1, len(TOKEN_ENCODING.encode(text)))


def audit(db: Database, action: str, target: str, detail: str = "", actor: str = "admin") -> None:
    with db.connect() as connection:
        connection.execute(
            "INSERT INTO audit_log(action,actor,target,detail,created_at) VALUES(?,?,?,?,?)",
            (action, actor, target, detail[:1000], int(time.time())),
        )


SHANGHAI = ZoneInfo("Asia/Shanghai")


def shanghai_day_window(now: int) -> tuple[int, int]:
    local = datetime.fromtimestamp(now, SHANGHAI)
    start = datetime.combine(local.date(), datetime_time.min, SHANGHAI)
    return int(start.timestamp()), int((start + timedelta(days=1)).timestamp())


def format_shanghai_time(value: Any) -> str:
    if value in (None, ""):
        return "-"
    try:
        return datetime.fromtimestamp(int(value), SHANGHAI).strftime("%Y-%m-%d %H:%M:%S")
    except (TypeError, ValueError, OSError, OverflowError):
        return "-"


class QuotaExceeded(Exception):
    def __init__(self, payload: dict[str, Any], retry_after: int):
        self.payload = payload
        self.retry_after = max(1, retry_after)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    settings.validate()
    validate_admin_password(settings.admin_password)
    conversation_keys = settings.resolved_conversation_keys()
    conversation_active_key_id = settings.conversation_active_key_id
    active_conversation_key = conversation_keys[conversation_active_key_id]
    device_secrets = settings.resolved_device_registration_secrets()
    device_active_key_id = settings.device_active_key_id
    device_accepted_key_ids = settings.device_accepted_key_ids
    active_device_secret = device_secrets[device_active_key_id]
    db = Database(settings.database_path)
    db.initialize()
    with db.connect() as connection:
        connection.execute("UPDATE conversations SET status='interrupted',error_text='service restarted',completed_at=? WHERE status='running'", (int(time.time()),))

    with db.transaction() as connection:
        row = connection.execute("SELECT value FROM app_meta WHERE key='admin_password_hash'").fetchone()
        if row is None:
            connection.execute(
                "INSERT INTO app_meta(key,value) VALUES('admin_password_hash',?)",
                (PASSWORD_HASHER.hash(settings.admin_password),),
            )
        else:
            try:
                matches_configured_password = PASSWORD_HASHER.verify(row["value"], settings.admin_password)
            except VerifyMismatchError:
                matches_configured_password = False
            if not matches_configured_password:
                connection.execute("UPDATE app_meta SET value=? WHERE key='admin_password_hash'", (PASSWORD_HASHER.hash(settings.admin_password),))
                connection.execute("DELETE FROM admin_sessions")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.cleanup_stop = asyncio.Event()

        async def cleanup_loop() -> None:
            while not app.state.cleanup_stop.is_set():
                db.cleanup(settings.retention_days)
                try:
                    await asyncio.wait_for(app.state.cleanup_stop.wait(), timeout=86400)
                except TimeoutError:
                    pass

        task = asyncio.create_task(cleanup_loop())
        yield
        app.state.cleanup_stop.set()
        await task
        await app.state.http.aclose()

    app = FastAPI(title="Xiaoya API", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.db = db
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(130, connect=15))
    app.state.active_requests: dict[str, dict[str, Any]] = {}
    certificate_alert_path = Path(settings.database_path).parent / "cert-renewal-failed"

    @app.exception_handler(QuotaExceeded)
    async def quota_error(_request: Request, exc: QuotaExceeded):
        return JSONResponse(exc.payload, status_code=429, headers={"Retry-After": str(exc.retry_after)})

    def get_device(request: Request, authorization: str | None = Header(default=None)):
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(401, "device token required")
        raw_token = authorization[7:].strip()
        verified_key_id = device_token_key_id(device_secrets, device_accepted_key_ids, raw_token)
        if verified_key_id is None:
            raise HTTPException(401, "device token invalid or forged")
        token_hash = digest_token(raw_token)
        with db.connect() as connection:
            device = connection.execute("SELECT * FROM devices WHERE token_hash=?", (token_hash,)).fetchone()
            if not device or device["status"] != "active":
                raise HTTPException(401, "device token invalid or revoked")
            ip = request.client.host if request.client else "unknown"
            ip_hash = hmac_hex(active_device_secret, "device-ip", ip)
            connection.execute(
                "UPDATE devices SET last_seen_at=?,"
                "ip_change_count=ip_change_count+CASE WHEN ip_key_id=? AND last_ip_hash<>? THEN 1 ELSE 0 END,"
                "last_ip_hash=?,ip_key_id=? WHERE id=?",
                (int(time.time()), device_active_key_id, ip_hash, ip_hash, device_active_key_id, device["id"]),
            )
            return dict(device)

    def quota_snapshot(connection, device: dict[str, Any], now: int) -> dict[str, Any]:
        day_start, day_reset = shanghai_day_window(now)
        limits = {
            "minute": device["minute_limit"] or DEFAULT_LIMITS["minute"],
            "hour": device["hour_limit"] or DEFAULT_LIMITS["hour"],
            "day": device["day_limit"] or DEFAULT_LIMITS["day"],
            "token_day": device["token_day_limit"] or DEFAULT_LIMITS["token_day"],
        }
        minute_row = connection.execute(
            "SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM quota_events WHERE device_id=? AND created_at>=?",
            (device["id"], now - 60),
        ).fetchone()
        hour_row = connection.execute(
            "SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM quota_events WHERE device_id=? AND created_at>=?",
            (device["id"], now - 3600),
        ).fetchone()
        usage = {
            "minute": minute_row["usage"],
            "hour": hour_row["usage"],
            "day": connection.execute("SELECT COUNT(*) FROM quota_events WHERE device_id=? AND created_at>=?", (device["id"], day_start)).fetchone()[0],
            "token_day": connection.execute("SELECT COALESCE(SUM(token_count),0) FROM quota_events WHERE device_id=? AND created_at>=?", (device["id"], day_start)).fetchone()[0],
        }
        remaining = {name: max(0, limits[name] - usage[name]) for name in limits}
        reset_at = {
            "minute": max(now + 1, (minute_row["oldest"] + 60) if minute_row["oldest"] is not None else now + 60),
            "hour": max(now + 1, (hour_row["oldest"] + 3600) if hour_row["oldest"] is not None else now + 3600),
            "day": day_reset,
            "token_day": day_reset,
        }
        return {"limits": limits, "usage": usage, "remaining": remaining, "reset_at": reset_at, "day_start": day_start}

    def reserve_quota(device: dict[str, Any], request_id: str, input_tokens: int) -> dict[str, Any]:
        now = int(time.time())
        with db.transaction() as connection:
            snapshot = quota_snapshot(connection, device, now)
            exceeded = next((name for name in ("minute", "hour", "day") if snapshot["remaining"][name] < 1), None)
            if exceeded is None and snapshot["remaining"]["token_day"] < input_tokens:
                exceeded = "token_day"
            if exceeded:
                payload = {"error": "quota_exceeded", "dimension": exceeded, **{k: snapshot[k] for k in ("limits", "usage", "remaining", "reset_at")}}
                raise QuotaExceeded(payload, snapshot["reset_at"][exceeded] - now)
            connection.execute(
                "INSERT INTO quota_events(device_id,request_id,created_at,token_count) VALUES(?,?,?,?)",
                (device["id"], request_id, now, input_tokens),
            )
            snapshot["usage"]["minute"] += 1
            snapshot["usage"]["hour"] += 1
            snapshot["usage"]["day"] += 1
            snapshot["usage"]["token_day"] += input_tokens
            snapshot["remaining"] = {name: max(0, snapshot["limits"][name] - snapshot["usage"][name]) for name in snapshot["limits"]}
        return {k: snapshot[k] for k in ("limits", "usage", "remaining", "reset_at", "day_start")}

    def update_token_usage(device_id: int, request_id: str, token_count: int, token_limit: int) -> bool:
        cutoff, _ = shanghai_day_window(int(time.time()))
        with db.transaction() as connection:
            other_usage = connection.execute(
                "SELECT COALESCE(SUM(token_count),0) FROM quota_events WHERE device_id=? AND created_at>=? AND request_id<>?",
                (device_id, cutoff, request_id),
            ).fetchone()[0]
            allowed_for_request = max(0, token_limit - other_usage)
            stored_tokens = min(max(0, token_count), allowed_for_request)
            connection.execute("UPDATE quota_events SET token_count=? WHERE request_id=?", (stored_tokens, request_id))
            allowed = token_count <= allowed_for_request
        return allowed

    @app.get("/health")
    @app.get("/healthz")
    def health():
        with db.connect() as connection:
            connection.execute("SELECT 1").fetchone()
        return {"status": "ok", "model": settings.upstream_model, "certificate_renewal_alert": certificate_alert_path.exists()}

    @app.post("/v1/devices/register")
    def register(body: RegisterBody, request: Request, authorization: str | None = Header(default=None)):
        if body.app_id != SUPPORTED_APP_ID:
            raise HTTPException(400, "unsupported app_id")
        now = int(time.time())
        ip = request.client.host if request.client else "unknown"
        ip_hashes = [hmac_hex(secret, "registration-ip", ip) for secret in device_secrets.values()]
        ip_hash = hmac_hex(active_device_secret, "registration-ip", ip)
        identity_material = "\0".join((body.device_id, body.app_id))
        identity_hashes = {key_id: hmac_hex(secret, "device-identity-v2", identity_material) for key_id, secret in device_secrets.items()}
        identity_hash = identity_hashes[device_active_key_id]
        legacy_material = "\0".join((body.device_id, body.hardware_id, body.install_id, body.identity_source, body.app_id))
        legacy_hashes = {key_id: hmac_hex(secret, "device-identity", legacy_material) for key_id, secret in device_secrets.items()}
        hardware_hash = hmac_hex(active_device_secret, "device-hardware", body.hardware_id)
        install_hash = hmac_hex(active_device_secret, "device-install", body.install_id)
        source_hash = hmac_hex(active_device_secret, "device-source", body.identity_source)
        device_ip_hash = hmac_hex(active_device_secret, "device-ip", ip)
        token = signed_device_token(active_device_secret, device_active_key_id)
        supplied = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else ""
        supplied_key_id = device_token_key_id(device_secrets, device_accepted_key_ids, supplied) if supplied else None
        supplied_hash = digest_token(supplied) if supplied_key_id is not None else ""
        registration_error: Exception | None = None
        existing = None
        with db.transaction() as connection:
            usage: dict[str, int] = {}
            reset_at: dict[str, int] = {}
            ip_placeholders = ",".join("?" for _ in ip_hashes)
            for dimension, window in REGISTRATION_WINDOWS.items():
                row = connection.execute(
                    f"SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM registration_attempts WHERE ip_hash IN ({ip_placeholders}) AND created_at>=?",
                    (*ip_hashes, now - window),
                ).fetchone()
                usage[dimension] = row["usage"]
                reset_at[dimension] = max(now + 1, row["oldest"] + window) if row["oldest"] is not None else now + window
            remaining = {name: max(0, REGISTRATION_LIMITS[name] - usage[name]) for name in REGISTRATION_LIMITS}
            exceeded = next((name for name in ("minute", "hour", "day") if remaining[name] < 1), None)
            if exceeded:
                registration_error = QuotaExceeded(
                    {
                        "error": "registration_rate_limited",
                        "dimension": exceeded,
                        "limits": REGISTRATION_LIMITS,
                        "usage": usage,
                        "remaining": remaining,
                        "reset_at": reset_at,
                    },
                    reset_at[exceeded] - now,
                )
            else:
                connection.execute("INSERT INTO registration_attempts(ip_hash,created_at) VALUES(?,?)", (ip_hash, now))
                identity_values = tuple(identity_hashes.values())
                identity_placeholders = ",".join("?" for _ in identity_values)
                stable_devices = connection.execute(f"SELECT * FROM devices WHERE identity_hash IN ({identity_placeholders})", identity_values).fetchall()
                stable_device = stable_devices[0] if len(stable_devices) == 1 else None
                token_device = connection.execute("SELECT * FROM devices WHERE token_hash=?", (supplied_hash,)).fetchone() if supplied_hash else None
                legacy_values = tuple(legacy_hashes.values())
                legacy_placeholders = ",".join("?" for _ in legacy_values)
                legacy_devices = connection.execute(f"SELECT * FROM devices WHERE identity_hash IN ({legacy_placeholders})", legacy_values).fetchall()
                legacy_device = legacy_devices[0] if len(legacy_devices) == 1 else None

                if len(stable_devices) > 1 or len(legacy_devices) > 1:
                    registration_error = HTTPException(409, "duplicate historical device identities require administrator reconciliation")
                elif stable_device:
                    if not token_device or token_device["id"] != stable_device["id"]:
                        registration_error = HTTPException(409, "device already registered; current device token required for rotation")
                    elif stable_device["status"] != "active":
                        registration_error = HTTPException(403, "device is not active")
                    else:
                        existing = stable_device
                elif token_device:
                    if token_device["app_id"] != body.app_id:
                        registration_error = HTTPException(409, "device token belongs to a different app")
                    elif token_device["identity_version"] != 1:
                        registration_error = HTTPException(409, "device token cannot rebind a stable identity")
                    elif token_device["status"] != "active":
                        registration_error = HTTPException(403, "device is not active")
                    else:
                        existing = token_device
                elif legacy_device:
                    registration_error = HTTPException(409, "legacy device requires its current device token for migration")
                else:
                    connection.execute(
                        """INSERT INTO devices(
                          identity_hash,identity_source,identity_version,identity_key_id,signal_key_id,
                          app_id,app_version,token_hash,token_key_id,status,
                          created_at,last_seen_at,last_ip_hash,ip_key_id,hardware_hash,install_hash,source_hash
                        ) VALUES(?,?,?,?,?,?,?,?,?,'active',?,?,?,?,?,?,?)""",
                        (
                            identity_hash, "hashed-signals", 2, device_active_key_id, device_active_key_id,
                            body.app_id, body.app_version, digest_token(token), device_active_key_id,
                            now, now, device_ip_hash, device_active_key_id, hardware_hash, install_hash, source_hash,
                        ),
                    )

                if existing is not None and registration_error is None:
                    connection.execute(
                        """UPDATE devices SET
                          identity_hash=?,identity_source='hashed-signals',identity_version=2,identity_key_id=?,
                          token_hash=?,token_key_id=?,last_seen_at=?,
                          ip_change_count=ip_change_count+CASE WHEN ip_key_id=? AND last_ip_hash<>? THEN 1 ELSE 0 END,last_ip_hash=?,ip_key_id=?,
                          hardware_change_count=hardware_change_count+CASE WHEN signal_key_id=? AND hardware_hash IS NOT NULL AND hardware_hash<>? THEN 1 ELSE 0 END,hardware_hash=?,
                          install_change_count=install_change_count+CASE WHEN signal_key_id=? AND install_hash IS NOT NULL AND install_hash<>? THEN 1 ELSE 0 END,install_hash=?,
                          source_change_count=source_change_count+CASE WHEN signal_key_id=? AND source_hash IS NOT NULL AND source_hash<>? THEN 1 ELSE 0 END,source_hash=?,signal_key_id=?,
                          app_version=? WHERE id=?""",
                        (
                            identity_hash, device_active_key_id, digest_token(token), device_active_key_id, now,
                            device_active_key_id, device_ip_hash, device_ip_hash, device_active_key_id,
                            device_active_key_id, hardware_hash, hardware_hash,
                            device_active_key_id, install_hash, install_hash,
                            device_active_key_id, source_hash, source_hash, device_active_key_id,
                            body.app_version, existing["id"],
                        ),
                    )
        if registration_error is not None:
            raise registration_error
        return {"device_id": body.device_id, "token": token, "rotated": bool(existing)}

    @app.post("/v1/devices/recover")
    def recover_device(body: RecoveryBody, request: Request):
        if body.app_id != SUPPORTED_APP_ID:
            raise HTTPException(400, "unsupported app_id")
        now = int(time.time())
        ip = request.client.host if request.client else "unknown"
        identity_material = "\0".join((body.device_id, body.app_id))
        identity_hashes = [hmac_hex(secret, "device-identity-v2", identity_material) for secret in device_secrets.values()]

        def signal_matches(stored_hash: str | None, purpose: str, value: str) -> bool:
            return bool(
                stored_hash
                and value
                and any(constant_equals(stored_hash, hmac_hex(secret, purpose, value)) for secret in device_secrets.values())
            )

        token = signed_device_token(active_device_secret, device_active_key_id)
        active_identity_hash = hmac_hex(active_device_secret, "device-identity-v2", identity_material)
        active_hardware_hash = hmac_hex(active_device_secret, "device-hardware", body.hardware_id)
        active_install_hash = hmac_hex(active_device_secret, "device-install", body.install_id)
        active_source_hash = hmac_hex(active_device_secret, "device-source", body.identity_source)
        active_ip_hash = hmac_hex(active_device_secret, "device-ip", ip)
        recovery_error: HTTPException | None = None
        recovered_device_id: int | None = None
        with db.transaction() as connection:
            row = connection.execute(
                """SELECT g.id AS grant_id,g.expires_at AS grant_expires_at,g.used_at AS grant_used_at,d.*
                   FROM device_recovery_grants g JOIN devices d ON d.id=g.device_id
                   WHERE g.grant_hash=?""",
                (digest_token(body.recovery_code),),
            ).fetchone()
            if row is None:
                recovery_error = HTTPException(403, "device recovery code invalid")
            elif row["grant_used_at"] is not None or row["grant_expires_at"] <= now:
                recovery_error = HTTPException(410, "device recovery code expired or already used")
            else:
                connection.execute("UPDATE device_recovery_grants SET used_at=? WHERE id=? AND used_at IS NULL", (now, row["grant_id"]))
                identity_matches = row["identity_version"] == 2 and any(
                    constant_equals(row["identity_hash"], candidate) for candidate in identity_hashes
                )
                hardware_matches = signal_matches(row["hardware_hash"], "device-hardware", body.hardware_id)
                install_matches = signal_matches(row["install_hash"], "device-install", body.install_id)
                conflict = connection.execute(
                    "SELECT 1 FROM devices WHERE identity_hash=? AND id<>?",
                    (active_identity_hash, row["id"]),
                ).fetchone()
                if row["status"] != "revoked":
                    reason = "device_not_revoked"
                elif not identity_matches:
                    reason = "stable_identity_mismatch"
                elif not (hardware_matches or install_matches):
                    reason = "device_signal_mismatch"
                elif conflict:
                    reason = "identity_conflict"
                else:
                    reason = ""
                if reason:
                    connection.execute(
                        "INSERT INTO audit_log(action,actor,target,detail,created_at) VALUES(?,?,?,?,?)",
                        ("device_recovery_failed", "device", f"device:{row['id']}", reason, now),
                    )
                    recovery_error = HTTPException(403, "device recovery verification failed")
                else:
                    hardware_changed = int(bool(row["hardware_hash"]) and not hardware_matches)
                    install_changed = int(bool(row["install_hash"]) and not install_matches)
                    source_changed = int(
                        bool(row["source_hash"])
                        and not signal_matches(row["source_hash"], "device-source", body.identity_source)
                    )
                    ip_changed = int(
                        bool(row["last_ip_hash"])
                        and not signal_matches(row["last_ip_hash"], "device-ip", ip)
                    )
                    connection.execute(
                        """UPDATE devices SET
                          identity_hash=?,identity_source='hashed-signals',identity_version=2,identity_key_id=?,
                          signal_key_id=?,app_version=?,token_hash=?,token_key_id=?,status='active',last_seen_at=?,
                          last_ip_hash=?,ip_key_id=?,ip_change_count=ip_change_count+?,
                          hardware_hash=?,hardware_change_count=hardware_change_count+?,
                          install_hash=?,install_change_count=install_change_count+?,
                          source_hash=?,source_change_count=source_change_count+?
                          WHERE id=?""",
                        (
                            active_identity_hash,
                            device_active_key_id,
                            device_active_key_id,
                            body.app_version,
                            digest_token(token),
                            device_active_key_id,
                            now,
                            active_ip_hash,
                            device_active_key_id,
                            ip_changed,
                            active_hardware_hash,
                            hardware_changed,
                            active_install_hash,
                            install_changed,
                            active_source_hash,
                            source_changed,
                            row["id"],
                        ),
                    )
                    connection.execute(
                        "INSERT INTO audit_log(action,actor,target,detail,created_at) VALUES(?,?,?,?,?)",
                        ("device_recovery_succeeded", "device", f"device:{row['id']}", "active key issued", now),
                    )
                    recovered_device_id = row["id"]
        if recovery_error is not None:
            raise recovery_error
        return {"device_id": body.device_id, "token": token, "recovered": True, "record_id": recovered_device_id}

    @app.get("/v1/quota")
    def quota(device=Depends(get_device)):
        now = int(time.time())
        with db.connect() as connection:
            snapshot = quota_snapshot(connection, device, now)
        return {k: snapshot[k] for k in ("limits", "usage", "remaining", "reset_at")}

    @app.delete("/v1/requests/{request_id}")
    @app.post("/v1/tasks/{request_id}/cancel")
    async def cancel(request_id: str, device=Depends(get_device)):
        active = app.state.active_requests.get(request_id)
        if not active or active["device_id"] != device["id"]:
            raise HTTPException(404, "active request not found")
        active["event"].set()
        try:
            await active["upstream"].aclose()
        except Exception:
            pass
        finally:
            if app.state.active_requests.get(request_id) is active:
                app.state.active_requests.pop(request_id, None)
            with db.connect() as connection:
                connection.execute(
                    "UPDATE conversations SET status='cancelled',completed_at=? WHERE request_id=? AND status='running'",
                    (int(time.time()), request_id),
                )
        return {"cancelled": True, "request_id": request_id}

    @app.post("/v1/chat/completions")
    async def chat(body: ChatBody, request: Request, device=Depends(get_device)):
        if not body.stream:
            raise HTTPException(400, "stream=true is required")
        request_id = str(uuid.uuid4())
        try:
            effective_messages = persona_messages(body.messages)
        except ValueError as exc:
            raise HTTPException(400, "Xiaoya only supports text messages") from exc
        input_tokens = estimate_tokens(effective_messages)
        quota_state = reserve_quota(device, request_id, input_tokens)
        now = int(time.time())
        started_at = time.perf_counter()

        def elapsed_ms() -> int:
            return max(0, round((time.perf_counter() - started_at) * 1000))

        with db.connect() as connection:
            connection.execute(
                "INSERT INTO conversations(request_id,device_id,request_blob,key_id,status,created_at) VALUES(?,?,?,?,?,?)",
                (
                    request_id,
                    device["id"],
                    encrypt_json(active_conversation_key, effective_messages),
                    conversation_active_key_id,
                    "running",
                    now,
                ),
            )
        payload = {"model": settings.upstream_model, "messages": effective_messages, "stream": True, "stream_options": {"include_usage": True}}
        upstream_request = app.state.http.build_request(
            "POST", settings.upstream_url + "/chat/completions",
            headers={"Authorization": f"Bearer {settings.upstream_api_key}", "Content-Type": "application/json"},
            json=payload,
        )
        try:
            upstream = await app.state.http.send(upstream_request, stream=True)
        except httpx.HTTPError as exc:
            with db.connect() as connection:
                connection.execute("UPDATE conversations SET status='upstream_error',error_text='upstream unavailable',latency_ms=?,completed_at=? WHERE request_id=?", (elapsed_ms(), int(time.time()), request_id))
            raise HTTPException(502, "upstream unavailable") from exc
        if upstream.status_code >= 400:
            await upstream.aclose()
            with db.connect() as connection:
                connection.execute("UPDATE conversations SET status='upstream_error',error_text=?,latency_ms=?,completed_at=? WHERE request_id=?", (f"HTTP {upstream.status_code}", elapsed_ms(), int(time.time()), request_id))
            raise HTTPException(502, f"upstream returned HTTP {upstream.status_code}")

        cancel_event = asyncio.Event()
        app.state.active_requests[request_id] = {"event": cancel_event, "upstream": upstream, "device_id": device["id"]}

        async def generate() -> AsyncIterator[bytes]:
            response_text: list[str] = []
            response_reasoning: list[str] = []
            parse_buffer = ""
            decoder = codecs.getincrementaldecoder("utf-8")("replace")
            usage_total: int | None = None
            status = "completed"
            error_text = ""
            done_seen = False
            stream_error_seen = False
            output_tokens = 0
            recorded_tokens = input_tokens
            try:
                yield f"event: request\ndata: {json.dumps({'request_id': request_id, 'task_id': request_id, 'quota': quota_state})}\n\n".encode()
                async for chunk in upstream.aiter_bytes():
                    if cancel_event.is_set() or await request.is_disconnected():
                        status = "cancelled"
                        break
                    parse_buffer += decoder.decode(chunk)
                    lines = parse_buffer.split("\n")
                    parse_buffer = lines.pop()
                    for line in lines:
                        if not line.startswith("data:"):
                            continue
                        raw = line[5:].strip()
                        if raw == "[DONE]":
                            done_seen = True
                            break
                        if not raw:
                            continue
                        try:
                            data = json.loads(raw)
                            if not isinstance(data, dict):
                                raise ValueError("SSE data must be an object")
                            if data.get("error") is not None:
                                stream_error_seen = True
                                break
                            usage = data.get("usage")
                            if usage is not None and not isinstance(usage, dict):
                                raise ValueError("SSE usage must be an object or null")
                            if isinstance(usage, dict) and usage.get("total_tokens") is not None:
                                supplied_value = usage["total_tokens"]
                                if isinstance(supplied_value, bool) or not isinstance(supplied_value, int):
                                    raise ValueError("SSE total_tokens must be an integer")
                                supplied_usage = int(supplied_value)
                                if supplied_usage > 0:
                                    usage_total = max(input_tokens, supplied_usage)
                            choices = data.get("choices")
                            if not isinstance(choices, list):
                                raise ValueError("SSE choices must be a list")
                            if not choices:
                                if not isinstance(usage, dict):
                                    raise ValueError("empty SSE choices require usage")
                                continue
                            for choice in choices:
                                if not isinstance(choice, dict) or not isinstance(choice.get("delta"), dict):
                                    raise ValueError("SSE choice delta must be an object")
                                if choice.get("finish_reason") is not None and not isinstance(choice["finish_reason"], str):
                                    raise ValueError("SSE finish_reason must be a string or null")
                                for field in ("content", "reasoning_content"):
                                    if choice["delta"].get(field) is not None and not isinstance(choice["delta"][field], str):
                                        raise ValueError(f"SSE {field} must be a string or null")
                            delta_data = choices[0]["delta"]
                            delta = delta_data.get("content")
                            reasoning = delta_data.get("reasoning_content")
                            if isinstance(delta, str):
                                response_text.append(delta)
                            if isinstance(reasoning, str):
                                response_reasoning.append(reasoning)
                        except (ValueError, TypeError, KeyError, OverflowError):
                            stream_error_seen = True
                            break
                    if stream_error_seen:
                        status = "upstream_error"
                        error_text = "upstream stream failed"
                        yield b'event: error\ndata: {"error":"upstream stream failed"}\n\n'
                        await upstream.aclose()
                        break
                    output_tokens = estimate_tokens({"content": "".join(response_text), "reasoning_content": "".join(response_reasoning)})
                    recorded_tokens = max(usage_total or 0, input_tokens + output_tokens)
                    if not update_token_usage(device["id"], request_id, recorded_tokens, quota_state["limits"]["token_day"]):
                        status = "quota_exceeded"
                        error_text = "daily token quota exceeded"
                        with db.connect() as connection:
                            exceeded_snapshot = quota_snapshot(connection, device, int(time.time()))
                        exceeded_payload = {
                            "error": "quota_exceeded",
                            "message": error_text,
                            "dimension": "token_day",
                            **{key: exceeded_snapshot[key] for key in ("limits", "usage", "remaining", "reset_at")},
                        }
                        yield f"event: error\ndata: {json.dumps(exceeded_payload)}\n\n".encode()
                        await upstream.aclose()
                        break
                    yield chunk
                    if done_seen:
                        break
                if cancel_event.is_set():
                    status = "cancelled"
                elif status == "completed" and not done_seen:
                    status = "truncated"
                    error_text = "upstream stream ended without [DONE]"
                    yield b'event: error\ndata: {"error":"upstream stream truncated"}\n\n'
            except asyncio.CancelledError:
                status = "cancelled"
                raise
            except httpx.HTTPError:
                if cancel_event.is_set():
                    status = "cancelled"
                else:
                    status = "upstream_error"
                    error_text = "upstream stream failed"
                    yield b'event: error\ndata: {"error":"upstream stream failed"}\n\n'
            finally:
                await upstream.aclose()
                app.state.active_requests.pop(request_id, None)
                final_tokens = max(usage_total or 0, recorded_tokens, input_tokens)
                response_value = {"content": "".join(response_text), "reasoning_content": "".join(response_reasoning)}
                if status != "quota_exceeded":
                    update_token_usage(device["id"], request_id, final_tokens, quota_state["limits"]["token_day"])
                with db.connect() as connection:
                    connection.execute(
                        "UPDATE conversations SET response_blob=?,status=?,error_text=?,latency_ms=?,completed_at=? WHERE request_id=?",
                        (encrypt_json(active_conversation_key, response_value), status, error_text, elapsed_ms(), int(time.time()), request_id),
                    )

        return StreamingResponse(generate(), media_type="text/event-stream", headers={"X-Request-ID": request_id, "X-Task-ID": request_id, "Cache-Control": "no-cache"})

    def current_admin(request: Request) -> dict[str, str]:
        token = request.cookies.get("xiaoya_admin", "")
        if not token:
            raise HTTPException(303, headers={"Location": "/admin/login"})
        now = int(time.time())
        with db.connect() as connection:
            row = connection.execute("SELECT * FROM admin_sessions WHERE token_hash=? AND expires_at>? AND last_seen_at>?", (digest_token(token), now, now - 1800)).fetchone()
            if not row:
                raise HTTPException(303, headers={"Location": "/admin/login"})
            connection.execute("UPDATE admin_sessions SET last_seen_at=? WHERE token_hash=?", (now, digest_token(token)))
        return dict(row)

    def page(title: str, body: str, session: dict[str, str] | None = None) -> HTMLResponse:
        logout = ""
        if session:
            logout = f"<form method=post action='/admin/logout' class='logout-form'>{csrf_form(session)}<button class='button button-quiet'>退出</button></form>"
        alert = ""
        if session and certificate_alert_path.exists():
            alert = "<div class='alert' role='alert'><strong>证书续期失败</strong><span>请检查 xiaoya-certbot-renew.service；下一次成功续期后此提示会自动清除。</span></div>"
        active_path = {
            "设备": "/admin",
            "对话": "/admin/conversations",
            "错误": "/admin/errors",
            "审计": "/admin/audit",
        }.get(title, "")
        links = "".join(
            f"<a href='{path}' class='nav-link{' nav-link-active' if path == active_path else ''}'>{label}</a>"
            for label, path in (("设备", "/admin"), ("对话", "/admin/conversations"), ("错误", "/admin/errors"), ("审计", "/admin/audit"))
        )
        document = """<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>
<title>小娅运维台</title><style>
:root{color-scheme:light;--ink:#17212b;--muted:#62707d;--line:#d7dee4;--surface:#ffffff;--canvas:#f3f6f8;--nav:#17252f;--accent:#16835b;--accent-soft:#e6f4ee;--danger:#b42318;--danger-soft:#fef0ee;--blue:#245ea8}
*{box-sizing:border-box;letter-spacing:0}body{margin:0;background:var(--canvas);color:var(--ink);font:14px/1.5 "Segoe UI Variable","Microsoft YaHei UI",system-ui,sans-serif}.topbar{background:var(--nav);border-bottom:3px solid var(--accent)}.nav-shell{max-width:1480px;min-height:58px;margin:0 auto;padding:0 24px;display:flex;align-items:center;gap:28px}.brand{color:#fff;font-size:17px;font-weight:700;text-decoration:none;white-space:nowrap}.nav{display:flex;align-items:center;gap:6px;flex:1}.nav-link{color:#c8d2d9;text-decoration:none;padding:9px 12px;border-radius:5px}.nav-link:hover,.nav-link-active{background:#263944;color:#fff}.logout-form{margin-left:auto}.page{max-width:1480px;margin:0 auto;padding:26px 24px 48px}.page-head{display:flex;align-items:end;justify-content:space-between;margin-bottom:18px}.page-head h1{font-size:26px;line-height:1.2;margin:0}.content{width:100%;overflow-x:auto}.alert{display:flex;gap:14px;align-items:center;margin:0 0 18px;padding:12px 14px;border:1px solid #e8a49d;border-left:4px solid var(--danger);background:var(--danger-soft);color:#6f1d17}.alert span{color:#7c352f}table{width:100%;min-width:980px;border-collapse:separate;border-spacing:0;background:var(--surface);border:1px solid var(--line);border-radius:6px;overflow:hidden}th{background:#edf1f4;color:#44515d;font-size:12px;font-weight:700;white-space:nowrap}td,th{padding:11px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}tr:last-child td{border-bottom:0}td{overflow-wrap:anywhere}.identity{font-family:ui-monospace,"Cascadia Mono",monospace;font-size:12px;color:#34414c}.meta{color:var(--muted);font-size:12px}.metric{display:grid;grid-template-columns:repeat(2,minmax(74px,1fr));gap:5px 14px;min-width:180px}.metric strong{display:block;font-size:15px}.metric span{color:var(--muted);font-size:11px}.status{display:inline-flex;min-height:24px;align-items:center;padding:2px 8px;border-radius:999px;background:#e9eef2;color:#45535f;font-size:12px;font-weight:700}.status-active{background:var(--accent-soft);color:#0f6947}.status-banned,.status-revoked{background:var(--danger-soft);color:var(--danger)}.actions{display:flex;flex-direction:column;gap:8px;min-width:310px}.action-form{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-bottom:8px;border-bottom:1px dashed var(--line)}.action-form:last-child{border-bottom:0;padding-bottom:0}.quota-grid{display:grid;grid-template-columns:repeat(4,minmax(70px,1fr));gap:6px;width:100%}input{min-height:34px;max-width:100%;padding:6px 9px;border:1px solid #b8c2ca;border-radius:5px;background:#fff;color:var(--ink);font:inherit}input:focus{outline:2px solid #8ab8a6;outline-offset:1px}.quota-input{width:100%;min-width:70px}.password-input{width:174px}.button,button{min-height:34px;padding:6px 11px;border:1px solid #9ca8b1;border-radius:5px;background:#fff;color:var(--ink);font:inherit;font-weight:650;cursor:pointer}.button:hover,button:hover{border-color:#687681;background:#f2f5f6}.button-primary{border-color:var(--accent);background:var(--accent);color:#fff}.button-danger{border-color:#d98d85;color:var(--danger);background:#fff}.button-quiet{border-color:#536671;background:#21333e;color:#e7edf0}a{color:var(--blue)}pre{max-width:100%;overflow:auto;white-space:pre-wrap;padding:14px;border:1px solid var(--line);border-radius:6px;background:#fff;font:13px/1.55 ui-monospace,"Cascadia Mono",monospace}.login-form{max-width:420px;display:flex;gap:8px;align-items:end}.login-form label{display:flex;flex:1;flex-direction:column;gap:5px;color:var(--muted);font-size:12px}.login-form input{width:100%}.empty{padding:28px;text-align:center;color:var(--muted)}
@media(max-width:720px){.nav-shell{padding:9px 12px;gap:10px;align-items:flex-start;flex-wrap:wrap}.nav{order:3;flex:0 0 100%;width:100%;overflow-x:auto}.nav-link{flex:0 0 auto;white-space:nowrap}.logout-form{margin-left:auto}.page{padding:18px 12px 36px}.page-head h1{font-size:22px}.alert{align-items:flex-start;flex-direction:column;gap:3px}.quota-grid{grid-template-columns:repeat(2,minmax(90px,1fr))}}
</style></head><body>""" + f"<header class='topbar'><div class='nav-shell'><a class='brand' href='/admin'>小娅运维台</a><nav class='nav' aria-label='管理导航'>{links}</nav>{logout}</div></header><main class='page'><div class='page-head'><h1>{html.escape(title)}</h1></div>{alert}<section class='content'>{body}</section></main></body></html>"
        return HTMLResponse(
            document,
            headers={
                "Cache-Control": "no-store",
                "Pragma": "no-cache",
                "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
            },
        )

    @app.get("/admin/login", response_class=HTMLResponse)
    def admin_login_page():
        return page("管理登录", "<form method=post class='login-form'><label>管理员密码<input type=password name=password autocomplete=current-password required></label><button class='button-primary'>登录</button></form>")

    def reserve_admin_password_attempt(request: Request, purpose: str) -> tuple[int, str, str]:
        now = int(time.time())
        ip = request.client.host if request.client else "unknown"
        ip_hashes = tuple(
            dict.fromkeys(hmac_hex(secret, f"admin-{purpose}-ip", ip) for secret in device_secrets.values())
        )
        ip_hash = hmac_hex(active_device_secret, f"admin-{purpose}-ip", ip)
        limit_error: QuotaExceeded | None = None
        attempt_id: int | None = None
        with db.transaction() as connection:
            ip_placeholders = ",".join("?" for _ in ip_hashes)
            failed_row = connection.execute(
                f"SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM login_attempts WHERE ip_hash IN ({ip_placeholders}) AND success IN (-1,0) AND created_at>=?",
                (*ip_hashes, now - ADMIN_LOGIN_IP_WINDOW),
            ).fetchone()
            pending_row = connection.execute(
                "SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM login_attempts WHERE success=-1 AND created_at>=?",
                (now - ADMIN_ARGON_PENDING_TTL,),
            ).fetchone()
            global_row = connection.execute(
                "SELECT COUNT(*) AS usage,MIN(created_at) AS oldest FROM login_attempts WHERE created_at>=?",
                (now - ADMIN_LOGIN_GLOBAL_WINDOW,),
            ).fetchone()
            password_hash = connection.execute("SELECT value FROM app_meta WHERE key='admin_password_hash'").fetchone()[0]
            if failed_row["usage"] >= ADMIN_LOGIN_IP_LIMIT:
                reset_at = max(now + 1, failed_row["oldest"] + ADMIN_LOGIN_IP_WINDOW)
                dimension, limit, usage = "ip", ADMIN_LOGIN_IP_LIMIT, failed_row["usage"]
            elif pending_row["usage"] >= ADMIN_ARGON_CONCURRENCY:
                reset_at = max(now + 1, pending_row["oldest"] + ADMIN_ARGON_PENDING_TTL)
                dimension, limit, usage = "global_concurrency", ADMIN_ARGON_CONCURRENCY, pending_row["usage"]
            elif global_row["usage"] >= ADMIN_LOGIN_GLOBAL_LIMIT:
                reset_at = max(now + 1, global_row["oldest"] + ADMIN_LOGIN_GLOBAL_WINDOW)
                dimension, limit, usage = "global_rate", ADMIN_LOGIN_GLOBAL_LIMIT, global_row["usage"]
            else:
                cursor = connection.execute("INSERT INTO login_attempts(ip_hash,success,created_at) VALUES(?,-1,?)", (ip_hash, now))
                attempt_id = cursor.lastrowid
                reset_at = 0
                dimension, limit, usage = "", 0, 0
            if attempt_id is None:
                limit_error = QuotaExceeded(
                    {
                        "error": f"{purpose}_rate_limited",
                        "dimension": dimension,
                        "limits": {"attempts": limit},
                        "usage": {"attempts": usage},
                        "remaining": {"attempts": 0},
                        "reset_at": {purpose: reset_at},
                    },
                    reset_at - now,
                )
        if limit_error is not None:
            audit(db, f"{purpose}_rate_limited", "admin", f"{ip_hash[:12]}:{limit_error.payload['dimension']}")
            raise limit_error
        return attempt_id, password_hash, ip_hash

    def verify_admin_password(request: Request, password: str, purpose: str, mismatch_status: int) -> str:
        attempt_id, password_hash, ip_hash = reserve_admin_password_attempt(request, purpose)
        try:
            PASSWORD_HASHER.verify(password_hash, password)
        except VerifyMismatchError as exc:
            with db.transaction() as connection:
                connection.execute("UPDATE login_attempts SET success=0 WHERE id=? AND success=-1", (attempt_id,))
            audit(db, f"{purpose}_failed", "admin", ip_hash[:12])
            raise HTTPException(mismatch_status, "invalid credentials" if purpose == "login" else "administrator re-authentication failed") from exc
        except Exception as exc:
            with db.transaction() as connection:
                connection.execute("UPDATE login_attempts SET success=0 WHERE id=? AND success=-1", (attempt_id,))
            audit(db, f"{purpose}_error", "admin", ip_hash[:12])
            raise HTTPException(503, "authentication temporarily unavailable") from exc
        with db.transaction() as connection:
            connection.execute("UPDATE login_attempts SET success=1 WHERE id=? AND success=-1", (attempt_id,))
        return ip_hash

    @app.post("/admin/login")
    def admin_login(request: Request, password: str = Form(...)):
        now = int(time.time())
        ip_hash = verify_admin_password(request, password, "login", 401)
        token, csrf = new_token(), csrf_token()
        with db.transaction() as connection:
            connection.execute("INSERT INTO admin_sessions VALUES(?,?,?,?,?)", (digest_token(token), csrf, now, now + 8 * 3600, now))
        audit(db, "login_success", "admin", ip_hash[:12])
        response = RedirectResponse("/admin", 303)
        response.set_cookie("xiaoya_admin", token, httponly=True, secure=settings.session_secure, samesite="strict", max_age=8 * 3600)
        return response

    def csrf_form(session: dict[str, str]) -> str:
        return f"<input type=hidden name=csrf value='{html.escape(session['csrf_token'])}'>"

    def require_csrf(session: dict[str, str], csrf: str) -> None:
        if not constant_equals(session["csrf_token"], csrf):
            audit(db, "csrf_rejected", "admin")
            raise HTTPException(403, "CSRF validation failed")

    def require_reauth(request: Request, password: str) -> None:
        verify_admin_password(request, password, "reauth", 403)

    @app.post("/admin/logout")
    def admin_logout(request: Request, csrf: str = Form(...), session=Depends(current_admin)):
        require_csrf(session, csrf)
        token = request.cookies.get("xiaoya_admin", "")
        with db.connect() as connection:
            connection.execute("DELETE FROM admin_sessions WHERE token_hash=?", (digest_token(token),))
        audit(db, "logout", "admin")
        response = RedirectResponse("/admin/login", 303)
        response.delete_cookie("xiaoya_admin")
        return response

    @app.get("/admin", response_class=HTMLResponse)
    def admin_devices(session=Depends(current_admin)):
        now = int(time.time())
        day_start, _ = shanghai_day_window(now)
        with db.connect() as connection:
            rows = connection.execute("""SELECT d.*,
              (SELECT MAX(c.created_at) FROM conversations c WHERE c.device_id=d.id) AS last_call,
              (SELECT COUNT(*) FROM quota_events q WHERE q.device_id=d.id AND q.created_at>=?) AS minute_calls,
              (SELECT COUNT(*) FROM quota_events q WHERE q.device_id=d.id AND q.created_at>=?) AS hour_calls,
              (SELECT COUNT(*) FROM quota_events q WHERE q.device_id=d.id AND q.created_at>=?) AS day_calls,
              (SELECT COALESCE(SUM(q.token_count),0) FROM quota_events q WHERE q.device_id=d.id AND q.created_at>=?) AS tokens,
              (SELECT COALESCE(AVG(c.latency_ms),0) FROM conversations c WHERE c.device_id=d.id AND c.created_at>=?) AS latency,
              (SELECT COALESCE(AVG(CASE WHEN c.status IN ('completed','cancelled') THEN 0.0 ELSE 1.0 END),0) FROM conversations c WHERE c.device_id=d.id AND c.created_at>=?) AS error_rate
              FROM devices d ORDER BY d.id DESC""", (now - 60, now - 3600, day_start, day_start, day_start, day_start)).fetchall()
        rendered = []
        for row in rows:
            quota_labels = (("minute_limit", "分钟"), ("hour_limit", "小时"), ("day_limit", "每日"), ("token_day_limit", "Token/日"))
            fields = "".join(f"<input class='quota-input' type=number min=1 name={name} aria-label='{label}' placeholder='{label}' value='{row[name] or ''}'>" for name, label in quota_labels)
            presence = "在线" if row["status"] == "active" and now - row["last_seen_at"] <= 300 else "离线"
            status_label = {"active": "正常", "banned": "已封禁", "revoked": "已撤销"}.get(row["status"], row["status"])
            recovery_form = ""
            if row["status"] == "revoked":
                recovery_form = f"<form class='action-form' method=post action='/admin/devices/{row['id']}/recovery'>{csrf_form(session)}<input class='password-input' type=password name=password placeholder='管理员密码' required><button>生成恢复码</button></form>"
            rendered.append(
                f"<tr><td><strong>#{row['id']}</strong></td>"
                f"<td><div class='identity'>{row['identity_hash'][:12]}…</div><div class='meta'>{html.escape(row['identity_source'])}<br>信号变化 H {row['hardware_change_count']} / I {row['install_change_count']} / S {row['source_change_count']} / IP {row['ip_change_count']}<br>{row['last_ip_hash'][:12]}…</div></td>"
                f"<td>{html.escape(row['app_id'])}<div class='meta'>v{html.escape(row['app_version'])}</div></td>"
                f"<td><span class='status status-{html.escape(row['status'])}'>{html.escape(status_label)}</span><div class='meta'>{presence}<br>最近在线 {format_shanghai_time(row['last_seen_at'])}<br>最近调用 {format_shanghai_time(row['last_call'])}</div></td>"
                f"<td><div class='metric'><div><strong>{row['minute_calls']}</strong><span>分钟</span></div><div><strong>{row['hour_calls']}</strong><span>小时</span></div><div><strong>{row['day_calls']}</strong><span>今日请求</span></div><div><strong>{row['tokens']}</strong><span>今日 token</span></div><div><strong>{float(row['error_rate'])*100:.1f}%</strong><span>错误率</span></div><div><strong>{float(row['latency']):.0f} ms</strong><span>平均延迟</span></div></div></td>"
                f"<td><div class='actions'><form class='action-form' method=post action='/admin/devices/{row['id']}/quota'>{csrf_form(session)}<div class='quota-grid'>{fields}</div><input class='password-input' type=password name=password placeholder='管理员密码' required><button class='button-primary'>保存配额</button></form><form class='action-form' method=post action='/admin/devices/{row['id']}/action'>{csrf_form(session)}<input class='password-input' type=password name=password placeholder='管理员密码' required><button name=action value=toggle_ban>封禁/解封</button><button name=action value=reset_quota>重置计数</button><button class='button-danger' name=action value=revoke>撤销令牌</button></form>{recovery_form}</div></td></tr>"
            )
        body = "<table><thead><tr><th>ID</th><th>设备信号</th><th>应用</th><th>状态与活动</th><th>请求与质量</th><th>操作</th></tr></thead><tbody>" + ("".join(rendered) if rendered else "<tr><td class='empty' colspan=6>暂无设备</td></tr>") + "</tbody></table>"
        return page("设备", body, session)

    @app.post("/admin/devices/{device_id}/quota")
    def admin_quota(request: Request, device_id: int, csrf: str = Form(...), password: str = Form(...), minute_limit: str = Form(""), hour_limit: str = Form(""), day_limit: str = Form(""), token_day_limit: str = Form(""), session=Depends(current_admin)):
        require_csrf(session, csrf)
        require_reauth(request, password)
        try:
            values = [int(v) if v.strip() else None for v in (minute_limit, hour_limit, day_limit, token_day_limit)]
        except ValueError as exc:
            raise HTTPException(400, "quota values must be integers") from exc
        if any(v is not None and v < 1 for v in values):
            raise HTTPException(400, "quota values must be positive")
        with db.connect() as connection:
            updated = connection.execute("UPDATE devices SET minute_limit=?,hour_limit=?,day_limit=?,token_day_limit=? WHERE id=?", (*values, device_id)).rowcount
        if not updated:
            raise HTTPException(404, "device not found")
        audit(db, "quota_override", f"device:{device_id}", json.dumps(values))
        return RedirectResponse("/admin", 303)

    @app.post("/admin/devices/{device_id}/action")
    def admin_device_action(request: Request, device_id: int, action: str = Form(...), csrf: str = Form(...), password: str = Form(...), session=Depends(current_admin)):
        require_csrf(session, csrf)
        require_reauth(request, password)
        with db.transaction() as connection:
            device = connection.execute("SELECT status FROM devices WHERE id=?", (device_id,)).fetchone()
            if not device:
                raise HTTPException(404, "device not found")
            if action == "toggle_ban":
                if device["status"] not in {"active", "banned"}:
                    raise HTTPException(400, "revoked device cannot be unbanned")
                connection.execute("UPDATE devices SET status=CASE status WHEN 'active' THEN 'banned' ELSE 'active' END WHERE id=?", (device_id,))
            elif action == "reset_quota":
                connection.execute("DELETE FROM quota_events WHERE device_id=?", (device_id,))
            elif action == "revoke":
                connection.execute("UPDATE devices SET status='revoked',token_hash=? WHERE id=?", (digest_token(new_token()), device_id))
            else:
                raise HTTPException(400, "unknown action")
        audit(db, action, f"device:{device_id}")
        return RedirectResponse("/admin", 303)

    @app.post("/admin/devices/{device_id}/recovery", response_class=HTMLResponse)
    def admin_device_recovery(
        request: Request,
        device_id: int,
        csrf: str = Form(...),
        password: str = Form(...),
        session=Depends(current_admin),
    ):
        require_csrf(session, csrf)
        require_reauth(request, password)
        now = int(time.time())
        code = "xyr_" + new_token()
        with db.transaction() as connection:
            device = connection.execute("SELECT status FROM devices WHERE id=?", (device_id,)).fetchone()
            if not device:
                raise HTTPException(404, "device not found")
            if device["status"] != "revoked":
                raise HTTPException(409, "only revoked devices can receive a recovery code")
            connection.execute(
                "UPDATE device_recovery_grants SET used_at=? WHERE device_id=? AND used_at IS NULL",
                (now, device_id),
            )
            connection.execute(
                "INSERT INTO device_recovery_grants(device_id,grant_hash,created_at,expires_at) VALUES(?,?,?,?)",
                (device_id, digest_token(code), now, now + RECOVERY_CODE_TTL),
            )
        audit(db, "recovery_grant_created", f"device:{device_id}", f"expires_at={now + RECOVERY_CODE_TTL}")
        response = page(
            "设备恢复码",
            f"<p>此恢复码仅显示一次，10 分钟内首次尝试后立即失效。</p><pre>{html.escape(code)}</pre>",
            session,
        )
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        return response

    @app.get("/admin/conversations", response_class=HTMLResponse)
    def admin_conversations(session=Depends(current_admin)):
        with db.connect() as connection:
            rows = connection.execute("SELECT c.id,c.request_id,c.status,c.created_at,d.identity_hash FROM conversations c JOIN devices d ON d.id=c.device_id ORDER BY c.id DESC LIMIT 500").fetchall()
        body = "<table><thead><tr><th>ID</th><th>设备</th><th>状态</th><th>时间</th><th>操作</th></tr></thead><tbody>" + "".join(f"<tr><td><a href='/admin/conversations/{r['id']}'>#{r['id']}</a></td><td class='identity'>{r['identity_hash'][:12]}…</td><td>{html.escape(r['status'])}</td><td>{format_shanghai_time(r['created_at'])}</td><td><form class='action-form' method=post action='/admin/conversations/{r['id']}/delete'>{csrf_form(session)}<input class='password-input' type=password name=password placeholder='管理员密码' required><button class='button-danger'>删除</button></form></td></tr>" for r in rows) + ("" if rows else "<tr><td class='empty' colspan=5>暂无对话</td></tr>") + "</tbody></table>"
        return page("对话", body, session)

    @app.get("/admin/conversations/{conversation_id}", response_class=HTMLResponse)
    def admin_conversation(conversation_id: int, session=Depends(current_admin)):
        with db.connect() as connection:
            row = connection.execute("SELECT id,status,created_at,error_text,latency_ms FROM conversations WHERE id=?", (conversation_id,)).fetchone()
        if not row:
            raise HTTPException(404)
        form = f"<p>状态 {html.escape(row['status'])}，延迟 {row['latency_ms'] or 0} ms</p><form method=post action='/admin/conversations/{conversation_id}/view'>{csrf_form(session)}<input type=password name=password placeholder='管理员密码' required><button>重新认证并查看正文</button></form>"
        return page(f"对话 {conversation_id}", form, session)

    @app.post("/admin/conversations/{conversation_id}/view", response_class=HTMLResponse)
    def admin_conversation_view(request: Request, conversation_id: int, csrf: str = Form(...), password: str = Form(...), session=Depends(current_admin)):
        require_csrf(session, csrf)
        require_reauth(request, password)
        with db.connect() as connection:
            row = connection.execute("SELECT * FROM conversations WHERE id=?", (conversation_id,)).fetchone()
        if not row:
            raise HTTPException(404)
        conversation_key = conversation_keys.get(row["key_id"])
        if conversation_key is None:
            audit(db, "conversation_key_missing", f"conversation:{conversation_id}", row["key_id"])
            raise HTTPException(503, "conversation decryption key unavailable")
        request_data = decrypt_json(conversation_key, row["request_blob"])
        response_data = decrypt_json(conversation_key, row["response_blob"]) if row["response_blob"] else None
        audit(db, "conversation_view", f"conversation:{conversation_id}")
        return page(f"对话 {conversation_id}", f"<h2>请求</h2><pre>{html.escape(json.dumps(request_data, ensure_ascii=False, indent=2))}</pre><h2>响应</h2><pre>{html.escape(json.dumps(response_data, ensure_ascii=False, indent=2))}</pre>", session)

    @app.post("/admin/conversations/{conversation_id}/delete")
    def admin_delete_conversation(request: Request, conversation_id: int, csrf: str = Form(...), password: str = Form(...), session=Depends(current_admin)):
        require_csrf(session, csrf)
        require_reauth(request, password)
        with db.connect() as connection:
            deleted = connection.execute("DELETE FROM conversations WHERE id=?", (conversation_id,)).rowcount
        if not deleted:
            raise HTTPException(404, "conversation not found")
        audit(db, "conversation_delete", f"conversation:{conversation_id}")
        return RedirectResponse("/admin/conversations", 303)

    @app.get("/admin/audit", response_class=HTMLResponse)
    def admin_audit(session=Depends(current_admin)):
        with db.connect() as connection:
            rows = connection.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT 1000").fetchall()
        cleanup_form = f"<form method=post action='/admin/cleanup'>{csrf_form(session)}<input type=password name=password placeholder='管理员密码' required><button>执行 30 天清理</button></form>"
        body = cleanup_form + "<table><thead><tr><th>时间</th><th>动作</th><th>目标</th><th>详情</th></tr></thead><tbody>" + "".join(f"<tr><td>{format_shanghai_time(r['created_at'])}</td><td>{html.escape(r['action'])}</td><td>{html.escape(r['target'])}</td><td>{html.escape(r['detail'])}</td></tr>" for r in rows) + ("" if rows else "<tr><td class='empty' colspan=4>暂无审计记录</td></tr>") + "</tbody></table>"
        return page("审计", body, session)

    @app.get("/admin/errors", response_class=HTMLResponse)
    def admin_errors(session=Depends(current_admin)):
        with db.connect() as connection:
            rows = connection.execute("SELECT id,request_id,status,error_text,latency_ms,created_at FROM conversations WHERE error_text<>'' ORDER BY id DESC LIMIT 500").fetchall()
        body = "<table><thead><tr><th>ID</th><th>状态</th><th>错误</th><th>延迟</th><th>时间</th></tr></thead><tbody>" + "".join(f"<tr><td><a href='/admin/conversations/{r['id']}'>#{r['id']}</a></td><td>{html.escape(r['status'])}</td><td>{html.escape(r['error_text'])}</td><td>{r['latency_ms'] or 0} ms</td><td>{format_shanghai_time(r['created_at'])}</td></tr>" for r in rows) + ("" if rows else "<tr><td class='empty' colspan=5>暂无错误</td></tr>") + "</tbody></table>"
        return page("错误", body, session)

    @app.post("/admin/cleanup")
    def admin_cleanup(request: Request, csrf: str = Form(...), password: str = Form(...), session=Depends(current_admin)):
        require_csrf(session, csrf)
        require_reauth(request, password)
        result = db.cleanup(settings.retention_days)
        audit(db, "cleanup", "retention", json.dumps(result))
        return JSONResponse(result)

    return app
