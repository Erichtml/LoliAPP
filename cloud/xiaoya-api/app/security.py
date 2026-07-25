from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import re
from typing import Any

from argon2 import PasswordHasher
from argon2.low_level import Type
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


PASSWORD_HASHER = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2, hash_len=32, salt_len=16, type=Type.ID)
KEY_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,32}$")


def digest_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hmac_hex(secret: str, purpose: str, value: str) -> str:
    payload = (purpose + "\0" + value).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def signed_device_token(secret: str, key_id: str = "v1") -> str:
    if not KEY_ID_PATTERN.fullmatch(key_id):
        raise ValueError("invalid device token key ID")
    payload = secrets.token_urlsafe(32)
    signature = hmac_hex(secret, "device-token-v2", key_id + "\0" + payload)
    return "xyd_" + key_id + "." + payload + "." + signature


def valid_device_token(secret: str, token: str) -> bool:
    return device_token_key_id({"v1": secret}, ("v1",), token) is not None


def device_token_key_id(secrets_by_id: dict[str, str], accepted_key_ids: tuple[str, ...], token: str) -> str | None:
    if not token.startswith("xyd_"):
        return None
    parts = token[4:].split(".")
    if len(parts) == 3:
        key_id, payload, supplied = parts
        secret = secrets_by_id.get(key_id)
        if key_id not in accepted_key_ids or secret is None or not KEY_ID_PATTERN.fullmatch(key_id):
            return None
        expected = hmac_hex(secret, "device-token-v2", key_id + "\0" + payload)
        return key_id if constant_equals(expected, supplied) else None
    if len(parts) == 2:
        payload, supplied = parts
        for key_id in accepted_key_ids:
            secret = secrets_by_id.get(key_id)
            if secret is not None and constant_equals(hmac_hex(secret, "device-token", payload), supplied):
                return key_id
    return None


def new_token() -> str:
    return secrets.token_urlsafe(32)


def constant_equals(left: str, right: str) -> bool:
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))


def encrypt_json(key: bytes, value: Any) -> bytes:
    nonce = secrets.token_bytes(12)
    plaintext = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return nonce + AESGCM(key).encrypt(nonce, plaintext, b"xiaoya-conversation-v1")


def decrypt_json(key: bytes, blob: bytes) -> Any:
    nonce, ciphertext = blob[:12], blob[12:]
    plaintext = AESGCM(key).decrypt(nonce, ciphertext, b"xiaoya-conversation-v1")
    return json.loads(plaintext.decode("utf-8"))


def csrf_token() -> str:
    return base64.urlsafe_b64encode(secrets.token_bytes(24)).decode("ascii").rstrip("=")
