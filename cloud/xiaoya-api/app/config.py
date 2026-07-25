from __future__ import annotations

import base64
import json
import os
import re
from dataclasses import dataclass
from pathlib import Path


def _secret(env_name: str, credential_name: str) -> str:
    value = os.getenv(env_name, "").strip()
    if value:
        return value
    credential_dir = os.getenv("CREDENTIALS_DIRECTORY")
    if credential_dir:
        path = Path(credential_dir) / credential_name
        if path.is_file():
            return path.read_text(encoding="utf-8").strip()
    return ""


KEY_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,32}$")


def _decode_conversation_key(value: str) -> bytes:
    try:
        return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    except Exception as exc:
        raise RuntimeError("CONVERSATION_KEY values must be URL-safe base64") from exc


def _parse_keyring(raw: str, name: str, decoder):
    if not raw.startswith("{"):
        return "v1", {"v1": decoder(raw)}, ("v1",)
    try:
        payload = json.loads(raw)
        active = payload["active"]
        raw_keys = payload["keys"]
        raw_accepted = payload.get("accepted")
    except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"{name} keyring must be valid JSON with active and keys") from exc
    if not isinstance(active, str) or not isinstance(raw_keys, dict) or not raw_keys:
        raise RuntimeError(f"{name} keyring must define active and non-empty keys")
    if not all(isinstance(key_id, str) and isinstance(value, str) for key_id, value in raw_keys.items()):
        raise RuntimeError(f"{name} keyring keys and values must be strings")
    if raw_accepted is None:
        accepted = tuple(raw_keys)
    elif isinstance(raw_accepted, list) and all(isinstance(key_id, str) for key_id in raw_accepted):
        accepted = tuple(raw_accepted)
    else:
        raise RuntimeError(f"{name} keyring accepted must be a list of key IDs")
    return active, {key_id: decoder(value) for key_id, value in raw_keys.items()}, accepted


@dataclass(frozen=True, slots=True)
class Settings:
    database_path: str
    upstream_api_key: str
    conversation_key: bytes
    device_registration_secret: str
    admin_password: str
    upstream_url: str = "https://forcode.shop/v1"
    upstream_model: str = "gpt-5.4"
    session_secure: bool = True
    retention_days: int = 30
    conversation_keys: dict[str, bytes] | None = None
    conversation_active_key_id: str = "v1"
    device_registration_secrets: dict[str, str] | None = None
    device_active_key_id: str = "v1"
    device_accepted_key_ids: tuple[str, ...] = ("v1",)

    @classmethod
    def from_env(cls) -> "Settings":
        conversation_active, conversation_keys, _conversation_accepted = _parse_keyring(
            _secret("CONVERSATION_KEY", "conversation_key"), "CONVERSATION_KEY", _decode_conversation_key
        )
        device_active, device_keys, device_accepted = _parse_keyring(
            _secret("DEVICE_REGISTRATION_SECRET", "device_registration_secret"), "DEVICE_REGISTRATION_SECRET", lambda value: value
        )
        settings = cls(
            database_path=os.getenv("DATABASE_PATH", "/var/lib/xiaoya-api/xiaoya.db"),
            upstream_api_key=_secret("UPSTREAM_API_KEY", "upstream_api_key"),
            conversation_key=conversation_keys[conversation_active],
            device_registration_secret=device_keys[device_active],
            admin_password=_secret("ADMIN_PASSWORD", "admin_password"),
            upstream_url=os.getenv("UPSTREAM_URL", "https://forcode.shop/v1").rstrip("/"),
            upstream_model=os.getenv("UPSTREAM_MODEL", "gpt-5.4"),
            session_secure=os.getenv("SESSION_SECURE", "true").lower() not in {"0", "false", "no"},
            retention_days=int(os.getenv("RETENTION_DAYS", "30")),
            conversation_keys=conversation_keys,
            conversation_active_key_id=conversation_active,
            device_registration_secrets=device_keys,
            device_active_key_id=device_active,
            device_accepted_key_ids=device_accepted,
        )
        settings.validate()
        return settings

    def validate(self) -> None:
        conversation_keys = self.resolved_conversation_keys()
        device_keys = self.resolved_device_registration_secrets()
        if not KEY_ID_PATTERN.fullmatch(self.conversation_active_key_id) or self.conversation_active_key_id not in conversation_keys:
            raise RuntimeError("CONVERSATION_KEY active key ID is invalid or missing")
        if any(not KEY_ID_PATTERN.fullmatch(key_id) or len(key) != 32 for key_id, key in conversation_keys.items()):
            raise RuntimeError("CONVERSATION_KEY key IDs must be safe and every key must decode to exactly 32 bytes")
        if self.conversation_key != conversation_keys[self.conversation_active_key_id]:
            raise RuntimeError("conversation_key must equal the active conversation key")
        if not KEY_ID_PATTERN.fullmatch(self.device_active_key_id) or self.device_active_key_id not in device_keys:
            raise RuntimeError("DEVICE_REGISTRATION_SECRET active key ID is invalid or missing")
        if any(not KEY_ID_PATTERN.fullmatch(key_id) or not value for key_id, value in device_keys.items()):
            raise RuntimeError("DEVICE_REGISTRATION_SECRET key IDs must be safe and values must be non-empty")
        if not self.device_accepted_key_ids or self.device_active_key_id not in self.device_accepted_key_ids or any(key_id not in device_keys for key_id in self.device_accepted_key_ids):
            raise RuntimeError("DEVICE_REGISTRATION_SECRET accepted IDs must exist and include active")
        if self.device_registration_secret != device_keys[self.device_active_key_id]:
            raise RuntimeError("device_registration_secret must equal the active device key")
        for name, value in (
            ("UPSTREAM_API_KEY", self.upstream_api_key),
            ("ADMIN_PASSWORD", self.admin_password),
        ):
            if not value:
                raise RuntimeError(f"{name} is required")
        if self.upstream_model != "gpt-5.4":
            raise RuntimeError("UPSTREAM_MODEL must be gpt-5.4")
        if self.upstream_url != "https://forcode.shop/v1":
            raise RuntimeError("UPSTREAM_URL must be https://forcode.shop/v1")
        if self.retention_days < 1:
            raise RuntimeError("RETENTION_DAYS must be positive")

    def resolved_conversation_keys(self) -> dict[str, bytes]:
        return self.conversation_keys or {"v1": self.conversation_key}

    def resolved_device_registration_secrets(self) -> dict[str, str]:
        return self.device_registration_secrets or {"v1": self.device_registration_secret}


def validate_admin_password(password: str) -> None:
    classes = (
        any(c.islower() for c in password),
        any(c.isupper() for c in password),
        any(c.isdigit() for c in password),
        any(not c.isalnum() for c in password),
    )
    if len(password) < 14 or not all(classes):
        raise RuntimeError("ADMIN_PASSWORD must be 14+ characters with upper, lower, digit and symbol")
