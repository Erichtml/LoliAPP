#!/usr/bin/env python3
import asyncio
import base64
import binascii
import hashlib
import json
import logging
import mimetypes
import os
import secrets
import signal
import time
import urllib.request
from collections import OrderedDict
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import websockets
from websockets.datastructures import Headers
from websockets.http11 import Response

HOST = os.environ.get("CHATY_HOST", "0.0.0.0")
PORT = int(os.environ.get("CHATY_PORT", "7940"))
ADMIN_TOKEN = os.environ.get("CHATY_ADMIN_TOKEN") or secrets.token_urlsafe(32)
DATA_DIR = Path("data")
DATA_DIR.mkdir(exist_ok=True)
MEDIA_DIR = DATA_DIR / "chaty_media"
MEDIA_DIR.mkdir(exist_ok=True)
UPLOAD_TMP_DIR = DATA_DIR / "chaty_upload_tmp"
UPLOAD_TMP_DIR.mkdir(exist_ok=True)


ADMIN_HTML_FILE = Path(__file__).with_name("admin.html")

STATE_FILE = DATA_DIR / "state.json"
USERS_FILE = DATA_DIR / "users.json"
MESSAGES_FILE = DATA_DIR / "messages.jsonl"
OFFLINE_MESSAGES_FILE = DATA_DIR / "offline_messages.json"

# 閰嶇疆
ENABLE_PUBLIC_GROUP = True
GROUP_ID = 1
GROUP_NAME = "Public Group"
DEBUG = os.environ.get("CHATY_DEBUG", "").lower() in {"1", "true", "yes", "on"}
HEARTBEAT_TIMEOUT = 45
SESSION_SWEEP_INTERVAL = 5
RETRY_TIMEOUT = 5
MAX_RETRIES = 3
ONLINE_LIST_INTERVAL = 60
CLIENT_DEDUPE_TTL = 90
MAX_RECENT_SEND_CACHE = 2000
AUTH_TIMEOUT = 12
MAX_WS_MESSAGE_SIZE = int(os.environ.get("CHATY_MAX_WS_MESSAGE_SIZE", str(2 * 1024 * 1024)))
MAX_DECRYPTED_MESSAGE_SIZE = int(os.environ.get("CHATY_MAX_DECRYPTED_MESSAGE_SIZE", str(1024 * 1024)))
MAX_INLINE_IMAGE_BYTES = int(os.environ.get("CHATY_MAX_INLINE_IMAGE_BYTES", str(1024 * 1024)))
MAX_ACTION_MESSAGE_BYTES = int(os.environ.get("CHATY_MAX_ACTION_MESSAGE_BYTES", str(128 * 1024)))
MAX_ECHO_LENGTH = int(os.environ.get("CHATY_MAX_ECHO_LENGTH", "128"))
MAX_CLIENT_MSG_ID_LENGTH = int(os.environ.get("CHATY_MAX_CLIENT_MSG_ID_LENGTH", "128"))
CLIENT_PASSWORD_LENGTH = int(os.environ.get("CHATY_CLIENT_PASSWORD_LENGTH", "32"))
HISTORY_BATCH_SIZE = int(os.environ.get("CHATY_HISTORY_BATCH_SIZE", "24"))
HISTORY_BATCH_DELAY_MS = int(os.environ.get("CHATY_HISTORY_BATCH_DELAY_MS", "35"))
NEW_DEVICE_HISTORY_DAYS = int(os.environ.get("CHATY_NEW_DEVICE_HISTORY_DAYS", "3"))
MAX_UPLOAD_BYTES = int(os.environ.get("CHATY_MAX_UPLOAD_BYTES", str(12 * 1024 * 1024)))
MAX_UPLOAD_CHUNK_BYTES = int(os.environ.get("CHATY_MAX_UPLOAD_CHUNK_BYTES", str(48 * 1024)))

# 榛樿澶村儚锛堝彲鏀规垚浣犺嚜宸辩殑锛?
DEFAULT_AVATAR = "https://q1.qlogo.cn/g?b=qq&nk=10000&s=640"

IMAGE_EXT_BY_MIME = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/bmp": ".bmp",
}

TEXT_UTF8 = "text/plain; charset=utf-8"
HTML_UTF8 = "text/html; charset=utf-8"
JSON_UTF8 = "application/json; charset=utf-8"
TRANSPORT_PREFIX = "data:image/jpeg;base64,"
TRANSPORT_NONCE_SIZE = 8
TRANSPORT_TAG_SIZE = 4
WS_LOGGER = logging.getLogger("chaty.websockets")
WS_LOGGER.addHandler(logging.NullHandler())
WS_LOGGER.propagate = False
WS_LOGGER.setLevel(logging.CRITICAL)
SHUTTING_DOWN = False


@dataclass
class ClientSession:
    token: str
    websocket: object
    conn_id: str
    public_base_url: str
    connected_at: int
    last_seen: int
    last_delivered_seq: int = 0
    battery: int = -1
    battery_status: str = ""
    activity_status: str = ""
    authenticated: bool = False
    password_verified: bool = False
    cipher_password: str = ""
    pending_messages: list = field(default_factory=list)
    client_last_seq: int = 0
    replay_recent_only: bool = False
    replay_task: object = None
    uploads: dict = field(default_factory=dict)
    send_lock: object = field(default_factory=asyncio.Lock)
    cleanup_done: bool = False


def debug_log(msg):
    if DEBUG:
        print(f"[DEBUG] {msg}")


def now_ts():
    return int(time.time())


def json_dumps(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def load_json(path, default):
    if not path.exists():
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, data):
    tmp = str(path) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def normalize_battery(value):
    try:
        battery = int(value)
    except Exception:
        return -1
    if battery < 0:
        return -1
    if battery > 100:
        return 100
    return battery


def normalize_battery_status(value):
    text = str(value or "").strip()
    if not text:
        return ""
    allowed = []
    for ch in text:
        if ch.isalnum() or ch in (" ", "-", "_", "/"):
            allowed.append(ch)
    return "".join(allowed)[:32]


def normalize_activity_status(value):
    text = str(value or "").strip()
    if not text:
        return ""
    allowed = []
    for ch in text:
        if ch.isprintable() and ch not in ("\r", "\n", "\t"):
            allowed.append(ch)
    return "".join(allowed)[:48]


def normalize_mac_address(value):
    text = str(value or "").strip().lower()
    if not text:
        return ""
    hex_only = []
    for ch in text:
        if ch in "0123456789abcdef":
            hex_only.append(ch)
        elif ch in (":", "-", ".", " "):
            continue
        else:
            return ""
    if len(hex_only) != 12:
        return ""
    return ":".join("".join(hex_only)[i:i + 2] for i in range(0, 12, 2))


def sanitize_echo(value):
    if value is None:
        return None
    return str(value)[:MAX_ECHO_LENGTH]


def sanitize_client_msg_id(value):
    if value is None:
        return ""
    return str(value).strip()[:MAX_CLIENT_MSG_ID_LENGTH]


def sanitize_client_password(value):
    text = str(value or "").strip()
    if not text:
        return ""
    return text[:128]


def hash_client_password(password):
    return hashlib.sha256(str(password or "").encode("utf-8")).hexdigest()


def ensure_payload_size(payload, limit=MAX_ACTION_MESSAGE_BYTES):
    try:
        raw_text = payload if isinstance(payload, str) else json_dumps(payload)
    except Exception:
        raw_text = str(payload)
    if len(raw_text.encode("utf-8")) > limit:
        raise ValueError("message payload too large")
    return payload


def fnv1a32(chunks):
    hval = 2166136261
    for chunk in chunks:
        if isinstance(chunk, str):
            chunk = chunk.encode("utf-8")
        for byte in chunk:
            hval ^= byte
            hval = (hval * 16777619) & 0xFFFFFFFF
    return hval


def rc4_bytes(key_bytes, data_bytes):
    if not key_bytes:
        raise ValueError("empty transport key")
    sbox = list(range(256))
    j = 0
    key_len = len(key_bytes)
    for i in range(256):
        j = (j + sbox[i] + key_bytes[i % key_len]) & 0xFF
        sbox[i], sbox[j] = sbox[j], sbox[i]
    i = 0
    j = 0
    output = bytearray()
    for byte in data_bytes:
        i = (i + 1) & 0xFF
        j = (j + sbox[i]) & 0xFF
        sbox[i], sbox[j] = sbox[j], sbox[i]
        stream_byte = sbox[(sbox[i] + sbox[j]) & 0xFF]
        output.append(byte ^ stream_byte)
    return bytes(output)


def encrypt_transport_text(text, password):
    plain_bytes = str(text).encode("utf-8")
    if len(plain_bytes) > MAX_DECRYPTED_MESSAGE_SIZE:
        raise ValueError("message too large")
    nonce = secrets.token_bytes(TRANSPORT_NONCE_SIZE)
    key_bytes = str(password).encode("utf-8") + b"|" + nonce
    cipher_bytes = rc4_bytes(key_bytes, plain_bytes)
    tag_bytes = fnv1a32([password, nonce, plain_bytes]).to_bytes(TRANSPORT_TAG_SIZE, "big")
    packet = nonce + tag_bytes + cipher_bytes
    return TRANSPORT_PREFIX + base64.b64encode(packet).decode("ascii")


def decrypt_transport_text(raw_text, password):
    if not isinstance(raw_text, str):
        raise ValueError("invalid packet type")
    if len(raw_text) > MAX_WS_MESSAGE_SIZE:
        raise ValueError("packet too large")
    if not raw_text.startswith(TRANSPORT_PREFIX):
        raise ValueError("missing transport prefix")
    encoded = raw_text[len(TRANSPORT_PREFIX) :].strip()
    try:
        packet = base64.b64decode(encoded, validate=False)
    except Exception as exc:
        raise ValueError("invalid base64 packet") from exc
    min_len = TRANSPORT_NONCE_SIZE + TRANSPORT_TAG_SIZE
    if len(packet) < min_len:
        raise ValueError("transport packet too short")
    nonce = packet[:TRANSPORT_NONCE_SIZE]
    tag = packet[TRANSPORT_NONCE_SIZE:min_len]
    cipher_bytes = packet[min_len:]
    key_bytes = str(password).encode("utf-8") + b"|" + nonce
    plain_bytes = rc4_bytes(key_bytes, cipher_bytes)
    if len(plain_bytes) > MAX_DECRYPTED_MESSAGE_SIZE:
        raise ValueError("decrypted payload too large")
    expected_tag = fnv1a32([password, nonce, plain_bytes]).to_bytes(TRANSPORT_TAG_SIZE, "big")
    if tag != expected_tag:
        raise ValueError("transport tag mismatch")
    try:
        return plain_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError("invalid utf-8 payload") from exc


def parse_json_object(raw_text):
    if not isinstance(raw_text, str):
        raise ValueError("payload must be text")
    if len(raw_text.encode("utf-8")) > MAX_DECRYPTED_MESSAGE_SIZE:
        raise ValueError("payload too large")
    try:
        data = json.loads(raw_text)
    except Exception as exc:
        raise ValueError("invalid json payload") from exc
    if not isinstance(data, dict):
        raise ValueError("payload must be object")
    return data


def guess_ext_from_bytes(binary):
    if binary.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if binary.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if binary.startswith(b"GIF87a") or binary.startswith(b"GIF89a"):
        return ".gif"
    if binary.startswith(b"RIFF") and binary[8:12] == b"WEBP":
        return ".webp"
    if binary.startswith(b"BM"):
        return ".bmp"
    return ".jpg"


def parse_cq_params(params_str):
    params = OrderedDict()
    for item in str(params_str or "").split(","):
        if not item:
            continue
        key, sep, value = item.partition("=")
        if not sep:
            continue
        params[key] = value
    return params


def build_cq_segment(seg_type, params):
    parts = []
    for key, value in params.items():
        parts.append(f"{key}={value}")
    return f"[CQ:{seg_type},{','.join(parts)}]"


def is_inline_image_source(source):
    src = str(source or "")
    return src.startswith("base64://") or src.startswith("data:image/")


def is_local_image_source(source):
    src = str(source or "")
    return src.startswith("file://") or src.startswith("/userdisk/") or src.startswith("./") or src.startswith("../")


def decode_inline_image(source):
    src = str(source or "")
    preferred_ext = ""
    if src.startswith("data:image/"):
        prefix, _, payload = src.partition(",")
        mime = prefix[5:].split(";")[0].strip().lower()
        preferred_ext = IMAGE_EXT_BY_MIME.get(mime, "")
        raw = payload
    elif src.startswith("base64://"):
        raw = src[9:]
    else:
        raise ValueError("unsupported inline image source")
    raw = raw.strip()
    if not raw:
        raise ValueError("empty image payload")
    try:
        binary = base64.b64decode(raw, validate=False)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("invalid base64 image") from exc
    if not binary:
        raise ValueError("empty image bytes")
    if len(binary) > MAX_INLINE_IMAGE_BYTES:
        raise ValueError("inline image too large")
    if not preferred_ext:
        preferred_ext = guess_ext_from_bytes(binary)
    return binary, preferred_ext


def save_binary_image(binary, preferred_ext):
    ext = preferred_ext or guess_ext_from_bytes(binary)
    digest = hashlib.sha1(binary).hexdigest()
    file_path = MEDIA_DIR / f"{digest}{ext}"
    if not file_path.exists():
        with open(file_path, "wb") as f:
            f.write(binary)
    return file_path.name


def upload_public_url(public_base_url, saved_name):
    return f"{public_base_url}/media/{saved_name}"


def cleanup_session_uploads(session):
    if not session or not getattr(session, "uploads", None):
        return
    for upload in list(session.uploads.values()):
        tmp_path = upload.get("tmp_path")
        if not tmp_path:
            continue
        try:
            Path(tmp_path).unlink(missing_ok=True)
        except Exception:
            pass
    session.uploads.clear()


def resolve_public_media_url(public_base_url, source):
    if not source:
        return source
    src = str(source)
    try:
        if is_inline_image_source(src):
            binary, preferred_ext = decode_inline_image(src)
            return f"{public_base_url}/media/{save_binary_image(binary, preferred_ext)}"
        if is_local_image_source(src):
            local_path = src.replace("file://", "", 1)
            file_path = Path(local_path)
            if file_path.exists() and file_path.is_file():
                binary = file_path.read_bytes()
                preferred_ext = file_path.suffix.lower()
                return f"{public_base_url}/media/{save_binary_image(binary, preferred_ext)}"
    except Exception as exc:
        debug_log(f"鍥剧墖钀界洏澶辫触: {exc}")
    return src


def normalize_message_payload(message, public_base_url):
    if isinstance(message, list):
        normalized = []
        for seg in message:
            if not isinstance(seg, dict):
                normalized.append(seg)
                continue
            cloned = json.loads(json_dumps(seg))
            if cloned.get("type") == "image":
                data = cloned.setdefault("data", {})
                src = data.get("url") or data.get("file") or ""
                final_url = resolve_public_media_url(public_base_url, src)
                data["file"] = final_url
                data["url"] = final_url
            normalized.append(cloned)
        return normalized

    if not isinstance(message, str):
        return message

    result = []
    index = 0
    text = message
    while True:
        start = text.find("[CQ:image,", index)
        if start < 0:
            result.append(text[index:])
            break
        end = text.find("]", start)
        if end < 0:
            result.append(text[index:])
            break
        result.append(text[index:start])
        segment = text[start + 10:end]
        params = parse_cq_params(segment)
        src = params.get("url") or params.get("file") or ""
        final_url = resolve_public_media_url(public_base_url, src)
        params["file"] = final_url
        params["url"] = final_url
        result.append(build_cq_segment("image", params))
        index = end + 1
    return "".join(result)


def read_admin_html():
    try:
        content = ADMIN_HTML_FILE.read_text(encoding="utf-8")
        if content.strip():
            return content
    except Exception:
        pass
    return "<!doctype html><html><body><h1>Chaty Admin</h1><p>admin.html is empty.</p></body></html>"


def response_bytes(status_code, reason, body, content_type=TEXT_UTF8, extra_headers=None):
    if isinstance(body, str):
        body = body.encode("utf-8")
    headers = Headers()
    headers["Content-Type"] = content_type
    headers["Content-Length"] = str(len(body))
    headers["Cache-Control"] = "no-store"
    if extra_headers:
        for key, value in extra_headers.items():
            headers[key] = value
    return Response(status_code, reason, headers, body)


def get_request_path(websocket):
    request = getattr(websocket, "request", None)
    if request is not None:
        if hasattr(request, "path"):
            return request.path
        if hasattr(request, "target"):
            return request.target
    if hasattr(websocket, "path"):
        return websocket.path
    return "/"


def sanitize_token(value):
    token = str(value or "").strip()
    return token[:128]


def build_public_base_url(websocket):
    request = getattr(websocket, "request", None)
    headers = getattr(request, "headers", None)
    host = None
    if headers:
        host = headers.get("Host")
    if not host:
        host = f"127.0.0.1:{PORT}"
    return f"http://{host}"


def is_ws_open(ws):
    try:
        if hasattr(ws, "state"):
            return ws.state.name == "OPEN"
        if hasattr(ws, "open"):
            return ws.open
        return True
    except Exception:
        return False


def build_recent_send_key(token, action, client_msg_id):
    return f"{token}|{action}|{client_msg_id}"


# ---------- 鎸佷箙鍖栫姸鎬?----------
state = load_json(STATE_FILE, {"next_seq": 1})
users_data = load_json(USERS_FILE, {})
if isinstance(users_data, list):
    users_data = {uid: {"last_seq": 0} for uid in users_data}

known_users = set(users_data.keys())
all_messages = []
messages_by_seq = {}
ONLINE_USERS = {}
RECENT_SEND_CACHE = OrderedDict()
delivery_states = {}
offline_messages = {}


def load_offline_messages():
    global offline_messages
    offline_messages = load_json(OFFLINE_MESSAGES_FILE, {})


def save_offline_messages():
    save_json(OFFLINE_MESSAGES_FILE, offline_messages)


def persist_state():
    save_json(STATE_FILE, state)
    save_json(USERS_FILE, users_data)


def get_user_data(token):
    if token not in users_data:
        users_data[token] = {
            "last_seq": 0,
            "nickname": token,
            "avatar": DEFAULT_AVATAR,
            "last_battery": -1,
            "battery_status": "",
            "activity_status": "",
            "last_heartbeat": 0,
            "last_online_at": 0,
            "last_offline_at": 0,
            "client_password_hash": "",
            "client_password_updated_at": 0,
        }
        known_users.add(token)
    else:
        users_data[token].setdefault("last_seq", 0)
        users_data[token].setdefault("nickname", token)
        users_data[token].setdefault("avatar", DEFAULT_AVATAR)
        users_data[token].setdefault("last_battery", -1)
        users_data[token].setdefault("battery_status", "")
        users_data[token].setdefault("activity_status", "")
        users_data[token].setdefault("last_heartbeat", 0)
        users_data[token].setdefault("last_online_at", 0)
        users_data[token].setdefault("last_offline_at", 0)
        users_data[token].setdefault("client_password_hash", "")
        users_data[token].setdefault("client_password_updated_at", 0)
    return users_data[token]


def get_user_nickname(token):
    return get_user_data(token).get("nickname", token)


def get_user_avatar(token):
    return get_user_data(token).get("avatar", DEFAULT_AVATAR)


def get_user_last_seq(token):
    return get_user_data(token).get("last_seq", 0)


def update_user_last_seq(token, seq):
    data = get_user_data(token)
    if seq > data.get("last_seq", 0):
        data["last_seq"] = seq


def ensure_user_exists(token):
    if token not in users_data:
        get_user_data(token)
        debug_log(f"鏂扮敤鎴锋敞鍐? {token}")
        return True
    return False


def append_message(msg):
    all_messages.append(msg)
    messages_by_seq[msg["seq"]] = msg
    with open(MESSAGES_FILE, "a", encoding="utf-8") as f:
        f.write(json_dumps(msg) + "\n")


def load_messages():
    if not MESSAGES_FILE.exists():
        return
    with open(MESSAGES_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
                all_messages.append(msg)
                messages_by_seq[msg["seq"]] = msg
                if msg["seq"] >= state["next_seq"]:
                    state["next_seq"] = msg["seq"] + 1
            except Exception:
                continue


load_messages()
load_offline_messages()
print(f"Loaded {len(all_messages)} messages, next_seq={state['next_seq']}")
print(f"Registered users: {len(known_users)}")


def prune_recent_send_cache():
    now = time.time()
    while RECENT_SEND_CACHE:
        _, payload = next(iter(RECENT_SEND_CACHE.items()))
        if len(RECENT_SEND_CACHE) > MAX_RECENT_SEND_CACHE or now - payload.get("ts", now) > CLIENT_DEDUPE_TTL:
            RECENT_SEND_CACHE.popitem(last=False)
            continue
        break


def remember_recent_send(token, action, client_msg_id, message_id):
    if not client_msg_id:
        return
    prune_recent_send_cache()
    RECENT_SEND_CACHE[build_recent_send_key(token, action, client_msg_id)] = {
        "message_id": message_id,
        "ts": time.time(),
    }


def get_recent_send(token, action, client_msg_id):
    if not client_msg_id:
        return None
    prune_recent_send_cache()
    payload = RECENT_SEND_CACHE.get(build_recent_send_key(token, action, client_msg_id))
    if not payload:
        return None
    if time.time() - payload.get("ts", 0) > CLIENT_DEDUPE_TTL:
        RECENT_SEND_CACHE.pop(build_recent_send_key(token, action, client_msg_id), None)
        return None
    return payload


def update_session_heartbeat(session, battery, battery_status="", activity_status=None):
    now = now_ts()
    session.last_seen = now
    if battery >= 0:
        session.battery = battery
    if battery_status:
        session.battery_status = battery_status
    if activity_status is not None:
        session.activity_status = normalize_activity_status(activity_status)
    data = get_user_data(session.token)
    data["last_heartbeat"] = now
    if battery >= 0:
        data["last_battery"] = battery
    if battery_status:
        data["battery_status"] = battery_status
    if activity_status is not None:
        data["activity_status"] = session.activity_status


def make_message(seq, message_type, user_id, message, target_id=None):
    nickname = get_user_nickname(user_id)
    avatar = get_user_avatar(user_id)
    msg = {
        "post_type": "message",
        "time": now_ts(),
        "self_id": GROUP_ID,
        "seq": seq,
        "message_id": seq,
        "message_type": message_type,
        "sub_type": "normal",
        "user_id": user_id,
        "message": message,
    }
    sender = {
        "user_id": user_id,
        "nickname": nickname,
        "avatar": avatar,
    }
    if message_type == "group":
        msg["group_id"] = GROUP_ID
        sender["card"] = nickname
        msg["sender"] = sender
    elif message_type == "private":
        if target_id is not None:
            msg["target_id"] = target_id
        msg["sub_type"] = "friend"
        msg["sender"] = sender
    return msg


async def safe_send_raw(ws, raw_text):
    try:
        if is_ws_open(ws):
            await ws.send(raw_text)
            return True
        return False
    except Exception as exc:
        debug_log(f"鍙戦€佸け璐? {exc}")
        return False


async def send_session_payload(session, payload, plain=False):
    raw_text = payload if isinstance(payload, str) else json_dumps(payload)
    if len(raw_text.encode("utf-8")) > MAX_WS_MESSAGE_SIZE:
        debug_log("鍙戦€佸凡鎷掔粷: payload exceeds websocket limit")
        return False
    if session and session.authenticated and not plain:
        try:
            raw_text = encrypt_transport_text(raw_text, session.cipher_password)
        except Exception as exc:
            debug_log(f"鍙戦€佸姞瀵嗗け璐? {exc}")
            return False
    target_ws = session.websocket if session else None
    if not target_ws:
        return False
    send_lock = getattr(session, "send_lock", None)
    if send_lock is None:
        return await safe_send_raw(target_ws, raw_text)
    async with send_lock:
        return await safe_send_raw(target_ws, raw_text)


def is_session_ready(session):
    return bool(session and session.password_verified and is_ws_open(session.websocket))


def is_session_online(session, now=None):
    if not session or not session.password_verified:
        return False
    if not is_ws_open(session.websocket):
        return False
    now = now if now is not None else now_ts()
    return now - int(session.last_seen or 0) <= HEARTBEAT_TIMEOUT


def _save_pending_as_offline(token):
    """Save queued messages as offline for later replay."""
    session = ONLINE_USERS.get(token)
    if not session or not session.pending_messages:
        return
    offline_messages.setdefault(token, [])
    for msg in session.pending_messages:
        offline_messages[token].append(msg)
    session.pending_messages.clear()
    save_offline_messages()
    debug_log(f"[{token}] stored offline messages: {len(offline_messages.get(token, []))}")


async def _do_send_batch(session, batch, batch_id):
    """Send a batch of messages to a session."""
    payload = {
        "post_type": "message_batch",
        "batch_id": batch_id,
        "messages": batch,
        "time": now_ts(),
    }
    return await send_session_payload(session, payload)


async def _retry_timer(session, batch, batch_id):
    """Background retry timer for unacknowledged batch."""
    await asyncio.sleep(RETRY_TIMEOUT)
    token = session.token
    state = delivery_states.get(token)
    if not state or state.get("batch_id") != batch_id:
        return
    state["retry_count"] = state.get("retry_count", 0) + 1
    if state["retry_count"] > MAX_RETRIES:
        debug_log(f"[{token}] 娑堟伅纭瓒呮椂({MAX_RETRIES}娆￠噸璇曞け璐?锛屾柇寮€杩炴帴")
        _save_pending_as_offline(token)
        delivery_states.pop(token, None)
        drop_session_if_current(token, session.conn_id)
        try:
            await session.websocket.close(code=1011, reason="delivery timeout")
        except Exception:
            pass
    else:
        debug_log(f"[{session.token}] delivery ack pending, retry {state['retry_count']} (batch={batch_id})")
        await _do_send_batch(session, batch, batch_id)
        state["retry_task"] = asyncio.create_task(_retry_timer(session, batch, batch_id))


async def _deliver_batch(session, batch):
    """Deliver a batch of messages and start retry timer."""
    token = session.token
    batch_id = hashlib.sha1(f"{token}|{time.time()}|{len(batch)}".encode()).hexdigest()[:16]
    state = {
        "awaiting_ack": True,
        "retry_count": 0,
        "current_batch": batch,
        "batch_id": batch_id,
    }
    delivery_states[token] = state
    await _do_send_batch(session, batch, batch_id)
    state["retry_task"] = asyncio.create_task(_retry_timer(session, batch, batch_id))


def _try_deliver(session):
    """Try to deliver pending messages if not awaiting ack."""
    token = session.token
    if not session.pending_messages:
        return
    state = delivery_states.get(token)
    if state and state.get("awaiting_ack"):
        return
    batch = list(session.pending_messages)
    session.pending_messages.clear()
    asyncio.create_task(_deliver_batch(session, batch))


def queue_message_for_session(session, msg):
    """Queue a message for reliable delivery to a session."""
    session.pending_messages.append(msg)
    _try_deliver(session)


async def send_replay(session, last_seq):
    token = session.token
    snapshot = list(all_messages)
    cutoff_ts = now_ts() - NEW_DEVICE_HISTORY_DAYS * 86400 if session.replay_recent_only else 0
    replay_items = []

    for msg in snapshot:
        seq = int(msg.get("seq", 0) or 0)
        if seq <= last_seq:
            continue
        if cutoff_ts and int(msg.get("time", 0) or 0) < cutoff_ts:
            continue

        should_send = False
        chat_type = str(msg.get("message_type", ""))
        if chat_type == "group":
            should_send = True
        elif chat_type == "private":
            uid = str(msg.get("user_id", ""))
            tid = str(msg.get("target_id", ""))
            if token == uid or token == tid:
                should_send = True
        if not should_send:
            continue

        sender = msg.get("sender") or {}
        chat_id = str(msg.get("group_id" if chat_type == "group" else "user_id", ""))
        if chat_type == "private":
            sender_id = str(msg.get("user_id", ""))
            target_id = str(msg.get("target_id", ""))
            chat_id = target_id if sender_id == token and target_id else sender_id
        sender = msg.get("sender") or {}
        replay_items.append(
            {
                "seq": seq,
                "message_id": int(msg.get("message_id", seq) or seq),
                "chat_type": chat_type,
                "chat_id": chat_id,
                "sender_id": str(msg.get("user_id", "")),
                "sender_name": sender.get("card") or sender.get("nickname") or str(msg.get("user_id", "")),
                "time": int(msg.get("time", 0) or 0),
                "message": msg.get("message", ""),
            }
        )

    total = len(replay_items)
    await send_session_payload(
        session,
        {
            "post_type": "relay",
            "relay_type": "history_summary",
            "data": {
                "total": total,
                "last_seq": int(last_seq or 0),
                "recent_only": session.replay_recent_only,
                "days": NEW_DEVICE_HISTORY_DAYS if session.replay_recent_only else 0,
                "batch_size": HISTORY_BATCH_SIZE,
            },
        },
    )

    if total == 0:
        await send_session_payload(
            session,
            {
                "post_type": "relay",
                "relay_type": "history_complete",
                "data": {"total": 0, "last_seq": int(last_seq or 0)},
            },
        )
        print(f"[{token}] history sync complete: 0")
        return

    delay_seconds = max(0, HISTORY_BATCH_DELAY_MS) / 1000.0
    total_batches = (total + HISTORY_BATCH_SIZE - 1) // HISTORY_BATCH_SIZE

    for batch_index, start in enumerate(range(0, total, HISTORY_BATCH_SIZE), 1):
        current = ONLINE_USERS.get(token)
        if current is not session or not is_session_ready(session):
            return
        batch = replay_items[start:start + HISTORY_BATCH_SIZE]
        ok = await send_session_payload(
            session,
            {
                "post_type": "relay",
                "relay_type": "history_message_batch",
                "batch_index": batch_index,
                "total_batches": total_batches,
                "data": batch,
            },
        )
        if not ok:
            return
        if delay_seconds > 0 and batch_index < total_batches:
            await asyncio.sleep(delay_seconds)

    await send_session_payload(
        session,
        {
            "post_type": "relay",
            "relay_type": "history_complete",
            "data": {
                "total": total,
                "last_seq": int(replay_items[-1].get("seq", last_seq) or last_seq),
                "recent_only": session.replay_recent_only,
            },
        },
    )
    print(f"[{token}] 鍘嗗彶鍚屾瀹屾垚: {total} 鏉?(last_seq>{last_seq}, recent_only={session.replay_recent_only})")


def drop_session_if_current(token, conn_id):
    current = ONLINE_USERS.get(token)
    if current and current.conn_id == conn_id:
        ONLINE_USERS.pop(token, None)
        return True
    return False


async def broadcast_group(msg):
    seq = msg["seq"]
    for token, session in list(ONLINE_USERS.items()):
        if not session.password_verified:
            continue
        if seq <= session.last_delivered_seq:
            continue
        queue_message_for_session(session, msg)
    persist_state()


async def send_private_to_user(token, msg):
    session = ONLINE_USERS.get(token)
    if not session or not session.password_verified:
        return False
    seq = msg["seq"]
    if seq <= session.last_delivered_seq:
        return True
    queue_message_for_session(session, msg)
    return True


async def broadcast_profile_update(token):
    data = get_user_data(token)
    notice = {
        "post_type": "notice",
        "notice_type": "profile_update",
        "time": now_ts(),
        "user_id": token,
        "nickname": data.get("nickname", token),
        "avatar": data.get("avatar", DEFAULT_AVATAR),
    }
    for session in list(ONLINE_USERS.values()):
        await send_session_payload(session, notice)


def build_online_status_payload():
    """Build online status list with battery info."""
    now = now_ts()
    users = []
    online_tokens = {token for token, session in ONLINE_USERS.items() if is_session_online(session, now)}
    for user_id in sorted(known_users):
        data = get_user_data(user_id)
        session = ONLINE_USERS.get(user_id)
        online = user_id in online_tokens
        battery = data.get("last_battery", -1)
        battery_status = data.get("battery_status", "")
        activity_status = data.get("activity_status", "")
        if session:
            if session.battery >= 0:
                battery = session.battery
            if session.battery_status:
                battery_status = session.battery_status
            activity_status = session.activity_status or activity_status
        users.append({
            "user_id": user_id,
            "nickname": data.get("nickname", user_id),
            "avatar": data.get("avatar", DEFAULT_AVATAR),
            "battery": battery,
            "battery_status": battery_status,
            "activity_status": activity_status,
            "online": online,
        })
    return {
        "post_type": "notice",
        "notice_type": "online_status",
        "time": now_ts(),
        "online_count": len(online_tokens),
        "total_count": len(users),
        "users": users,
    }


async def broadcast_online_status():
    """Broadcast online status to all connected users."""
    payload = build_online_status_payload()
    for session in list(ONLINE_USERS.values()):
        if session.password_verified:
            await send_session_payload(session, payload)


async def online_status_loop():
    """Periodic online status broadcast every ONLINE_LIST_INTERVAL seconds."""
    while not SHUTTING_DOWN:
        await asyncio.sleep(ONLINE_LIST_INTERVAL)
        if not SHUTTING_DOWN:
            await broadcast_online_status()


def get_stranger_info(token):
    data = get_user_data(token)
    session = ONLINE_USERS.get(token)
    battery = data.get("last_battery", -1)
    battery_status = data.get("battery_status", "")
    activity_status = data.get("activity_status", "")
    if session and session.battery >= 0:
        battery = session.battery
    if session and session.battery_status:
        battery_status = session.battery_status
    if session and session.activity_status:
        activity_status = session.activity_status
    return {
        "user_id": token,
        "nickname": data.get("nickname", token),
        "avatar": data.get("avatar", DEFAULT_AVATAR),
        "sex": "unknown",
        "age": 0,
        "battery": battery,
        "battery_status": battery_status,
        "activity_status": activity_status,
    }


def get_friend_list():
    friends = []
    for user_id in sorted(known_users):
        data = get_user_data(user_id)
        friends.append(
            {
                "user_id": user_id,
                "nickname": data.get("nickname", user_id),
                "avatar": data.get("avatar", DEFAULT_AVATAR),
                "remark": "",
            }
        )
    return friends


def get_group_list():
    if not ENABLE_PUBLIC_GROUP:
        return []
    return [
        {
            "group_id": GROUP_ID,
            "group_name": GROUP_NAME,
            "member_count": len(known_users),
        }
    ]


def get_group_member_list():
    members = []
    for user_id in sorted(known_users):
        data = get_user_data(user_id)
        members.append(
            {
                "group_id": GROUP_ID,
                "user_id": user_id,
                "nickname": data.get("nickname", user_id),
                "card": data.get("nickname", user_id),
                "avatar": data.get("avatar", DEFAULT_AVATAR),
            }
        )
    return members


def get_login_info(token):
    data = get_user_data(token)
    return {
        "user_id": token,
        "nickname": data.get("nickname", token),
        "avatar": data.get("avatar", DEFAULT_AVATAR),
    }


def get_online_list():
    now = now_ts()
    return [token for token, session in ONLINE_USERS.items() if is_session_online(session, now)]


async def cleanup_disconnected_session(session, reason="", close_code=None):
    if not session or getattr(session, "cleanup_done", False):
        return False
    session.cleanup_done = True
    token = session.token
    conn_id = session.conn_id
    replay_task = session.replay_task
    if replay_task:
        replay_task.cancel()
    cleanup_session_uploads(session)
    state = delivery_states.get(token)
    if state:
        rt = state.get("retry_task")
        if rt:
            rt.cancel()
        delivery_states.pop(token, None)
    _save_pending_as_offline(token)
    was_current = drop_session_if_current(token, conn_id)
    if close_code is not None:
        await close_bad_client(session.websocket, close_code, reason or "server closing")
    if not was_current:
        return False
    d = get_user_data(token)
    d["last_offline_at"] = now_ts()
    persist_state()
    if not SHUTTING_DOWN and session.password_verified:
        if reason:
            print(f"[鏂紑] {token} 绂荤嚎({reason})锛屽綋鍓嶅湪绾? {get_online_list()}")
        else:
            print(f"[鏂紑] {token} 绂荤嚎锛屽綋鍓嶅湪绾? {get_online_list()}")
    if SHUTTING_DOWN:
        return True
    offline_notice = {
        "post_type": "notice",
        "notice_type": "friend_offline",
        "user_id": token,
        "time": now_ts(),
    }
    online_status = build_online_status_payload()
    for other_session in list(ONLINE_USERS.values()):
        if not other_session.password_verified:
            continue
        await send_session_payload(other_session, offline_notice)
        await send_session_payload(other_session, online_status)
    return True


async def session_watchdog_loop():
    while not SHUTTING_DOWN:
        await asyncio.sleep(SESSION_SWEEP_INTERVAL)
        if SHUTTING_DOWN:
            return
        now = now_ts()
        for session in list(ONLINE_USERS.values()):
            if not session or getattr(session, "cleanup_done", False):
                continue
            if session.password_verified:
                if now - int(session.last_seen or 0) > HEARTBEAT_TIMEOUT:
                    await cleanup_disconnected_session(session, "heartbeat timeout", 1011)
                    continue
                if not is_ws_open(session.websocket):
                    await cleanup_disconnected_session(session, "socket closed")


async def reply(session, echo, data=None, status="ok", retcode=0, msg=""):
    resp = {
        "status": status,
        "retcode": retcode,
        "data": data if data is not None else {},
        "message": msg,
        "msg": msg,
        "wording": msg,
    }
    if echo is not None:
        resp["echo"] = echo
    await send_session_payload(session, resp)


def admin_devices_payload():
    now = now_ts()
    device_ids = set(known_users) | set(ONLINE_USERS.keys())
    devices = []
    for token in device_ids:
        data = get_user_data(token)
        session = ONLINE_USERS.get(token)
        online = False
        connected_at = 0
        last_seen = int(data.get("last_heartbeat", 0) or 0)
        battery = normalize_battery(data.get("last_battery", -1))
        battery_status = normalize_battery_status(data.get("battery_status", ""))
        activity_status = normalize_activity_status(data.get("activity_status", ""))
        if session and is_ws_open(session.websocket):
            connected_at = session.connected_at
            last_seen = max(last_seen, session.last_seen)
            if session.battery >= 0:
                battery = session.battery
            if session.battery_status:
                battery_status = session.battery_status
            if session.activity_status:
                activity_status = session.activity_status
            online = session.password_verified and (now - last_seen <= HEARTBEAT_TIMEOUT)
        devices.append(
            {
                "token": token,
                "nickname": data.get("nickname", token),
                "avatar": data.get("avatar", DEFAULT_AVATAR),
                "online": online,
                "battery": battery,
                "battery_status": battery_status,
                "activity_status": activity_status,
                "last_seq": int(data.get("last_seq", 0) or 0),
                "last_seen": last_seen,
                "connected_at": connected_at,
                "last_online_at": int(data.get("last_online_at", 0) or 0),
                "last_offline_at": int(data.get("last_offline_at", 0) or 0),
            }
        )
    devices.sort(key=lambda item: (0 if item["online"] else 1, -item["last_seen"], item["token"]))
    return {
        "now": now,
        "online_count": sum(1 for item in devices if item["online"]),
        "total_count": len(devices),
        "heartbeat_timeout": HEARTBEAT_TIMEOUT,
        "devices": devices,
    }


async def process_request(_connection, request):
    parsed = urlparse(request.path)
    path = parsed.path or "/"
    qs = parse_qs(parsed.query)

    if path == "/healthz":
        return response_bytes(200, "OK", "ok\n")

    if path == "/admin" or path == "/admin.html":
        token = qs.get("token", [""])[0]
        if token != ADMIN_TOKEN:
            return response_bytes(403, "Forbidden", "forbidden\n")
        return response_bytes(200, "OK", read_admin_html(), HTML_UTF8)

    if path == "/admin/api/devices":
        token = qs.get("token", [""])[0]
        if token != ADMIN_TOKEN:
            return response_bytes(403, "Forbidden", json_dumps({"ok": False, "error": "forbidden"}), JSON_UTF8)
        return response_bytes(200, "OK", json_dumps({"ok": True, "data": admin_devices_payload()}), JSON_UTF8)

    if path.startswith("/media/"):
        file_name = Path(unquote(path[len("/media/") :])).name
        file_path = MEDIA_DIR / file_name
        if not file_path.exists() or not file_path.is_file():
            return response_bytes(404, "Not Found", "not found\n")
        content_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
        body = file_path.read_bytes()
        return response_bytes(200, "OK", body, content_type, {"Cache-Control": "public, max-age=31536000, immutable"})

    return None


async def close_bad_client(websocket, code, reason):
    try:
        await websocket.close(code=code, reason=reason[:120])
    except Exception:
        pass


def build_connect_notice_payload(token):
    return {
        "post_type": "meta_event",
        "meta_event_type": "lifecycle",
        "sub_type": "connect",
        "time": now_ts(),
        "self_id": token,
    }


async def finalize_authenticated_session(session):
    token = session.token
    d = get_user_data(token)
    d["last_online_at"] = now_ts()
    persist_state()
    await send_session_payload(session, build_connect_notice_payload(token))
    print(f"[杩炴帴] {token}({d.get('nickname')}) 涓婄嚎锛屽綋鍓嶅湪绾? {get_online_list()}")
    if session.replay_task and not session.replay_task.done():
        session.replay_task.cancel()
    session.replay_task = asyncio.create_task(send_replay(session, session.client_last_seq))
    for other_token, other_session in list(ONLINE_USERS.items()):
        if other_token == token or not other_session.password_verified:
            continue
        await send_session_payload(
            other_session,
            {
                "post_type": "notice",
                "notice_type": "friend_add",
                "user_id": token,
                "nickname": d.get("nickname"),
                "avatar": d.get("avatar"),
                "time": now_ts(),
            },
        )
    await broadcast_online_status()


async def authenticate_client(websocket):
    public_base_url = build_public_base_url(websocket)
    try:
        first_message = await asyncio.wait_for(websocket.recv(), timeout=AUTH_TIMEOUT)
    except asyncio.TimeoutError:
        await close_bad_client(websocket, 1008, "auth timeout")
        return None, 0
    except websockets.exceptions.ConnectionClosed as exc:
        debug_log(f"鎻℃墜闃舵杩炴帴鍏抽棴: code={getattr(exc, 'code', '?')} reason={getattr(exc, 'reason', '')}")
        return None, 0

    if not isinstance(first_message, str):
        await close_bad_client(websocket, 1003, "text auth required")
        return None, 0
    try:
        auth_packet = parse_json_object(first_message)
    except ValueError:
        await close_bad_client(websocket, 1008, "invalid auth packet")
        return None, 0

    action = str(auth_packet.get("action") or "")
    if action != "auth":
        await close_bad_client(websocket, 1008, "auth required")
        return None, 0

    params = auth_packet.get("params", {})
    if not isinstance(params, dict):
        params = {}
    token = sanitize_token(params.get("access_token") or auth_packet.get("access_token"))
    if not token:
        await close_bad_client(websocket, 1008, "missing access_token")
        return None, 0
    mac_address = normalize_mac_address(
        params.get("mac_address")
        or params.get("mac")
        or auth_packet.get("mac_address")
        or auth_packet.get("mac")
    )

    client_last_seq = 0
    try:
        client_last_seq = int(params.get("last_seq", 0) or 0)
    except Exception:
        client_last_seq = 0

    init_nickname = str(params.get("nickname") or "")[:64]
    init_avatar = str(params.get("avatar") or "")[:512]
    battery = normalize_battery(params.get("battery"))
    battery_status = normalize_battery_status(params.get("battery_status") or params.get("status"))
    activity_status = normalize_activity_status(params.get("activity_status") or params.get("activity"))

    ensure_user_exists(token)
    d = get_user_data(token)
    profile_changed = False
    if init_nickname:
        d["nickname"] = init_nickname
        profile_changed = True
    if init_avatar:
        d["avatar"] = init_avatar
        profile_changed = True

    server_last_seq = get_user_last_seq(token)
    last_seq = client_last_seq if client_last_seq > 0 else 0
    old_session = ONLINE_USERS.get(token)
    conn_id = hashlib.sha1(f"{token}|{time.time()}|{id(websocket)}".encode("utf-8")).hexdigest()[:16]
    session = ClientSession(
        token=token,
        websocket=websocket,
        conn_id=conn_id,
        public_base_url=public_base_url,
        connected_at=now_ts(),
        last_seen=now_ts(),
        last_delivered_seq=last_seq,
        battery=battery if battery >= 0 else normalize_battery(d.get("last_battery", -1)),
        battery_status=battery_status or normalize_battery_status(d.get("battery_status", "")),
        activity_status=activity_status if activity_status or activity_status == "" else normalize_activity_status(d.get("activity_status", "")),
        authenticated=True,
        password_verified=False,
        cipher_password=mac_address or token,
        client_last_seq=last_seq,
        replay_recent_only=(client_last_seq <= 0),
    )
    ONLINE_USERS[token] = session
    update_session_heartbeat(session, session.battery, session.battery_status, session.activity_status)
    persist_state()

    if old_session and old_session.websocket is not websocket:
        asyncio.create_task(close_bad_client(old_session.websocket, 1012, "replaced by new connection"))

    echo = auth_packet.get("echo")
    await reply(
        session,
        echo,
        {
            "user_id": token,
            "nickname": d.get("nickname", token),
            "avatar": d.get("avatar", DEFAULT_AVATAR),
            "battery": session.battery,
            "battery_status": session.battery_status,
            "activity_status": session.activity_status,
            "mac_address": mac_address or token,
            "cipher_mode": "mac" if mac_address else "token",
            "auth_stage": "password_required",
            "password_required": True,
            "password_length": CLIENT_PASSWORD_LENGTH,
            "recent_history_days": NEW_DEVICE_HISTORY_DAYS,
            "history_mode": "recent" if session.replay_recent_only else "incremental",
        },
        "ok",
        0,
        "auth transport ok",
    )
    return session, last_seq


def decode_client_packet(session, raw_message):
    if not isinstance(raw_message, str):
        raise ValueError("binary payload not supported")
    decrypted = decrypt_transport_text(raw_message, session.cipher_password)
    return parse_json_object(decrypted)


async def handle_client_message(session, data):
    token = session.token
    update_session_heartbeat(session, session.battery, session.battery_status, session.activity_status)

    action = data.get("action")
    echo = sanitize_echo(data.get("echo"))
    params = data.get("params", {})
    if not isinstance(params, dict):
        params = {}
    client_msg_id = sanitize_client_msg_id(data.get("client_msg_id") or params.get("client_msg_id"))

    debug_log(f"鏀跺埌 [{token}] 鐨勮姹? action={action}")

    if not session.password_verified:
        if action != "auth_password":
            await reply(session, echo, {"auth_stage": "password_required"}, "failed", 401, "password auth required")
            return
        password = sanitize_client_password(params.get("password") or params.get("client_password"))
        if len(password) != CLIENT_PASSWORD_LENGTH:
            await reply(session, echo, {}, "failed", 1, f"password must be {CLIENT_PASSWORD_LENGTH} chars")
            await close_bad_client(session.websocket, 1008, "invalid password length")
            return
        user_data = get_user_data(token)
        stored_hash = str(user_data.get("client_password_hash", "") or "")
        password_hash = hash_client_password(password)
        if stored_hash and stored_hash != password_hash:
            await reply(session, echo, {}, "failed", 1, "password auth failed")
            await close_bad_client(session.websocket, 1008, "password auth failed")
            return
        if not stored_hash:
            user_data["client_password_hash"] = password_hash
            user_data["client_password_updated_at"] = now_ts()
            persist_state()
        session.password_verified = True
        await reply(
            session,
            echo,
            {
                "auth_stage": "ready",
                "password_verified": True,
                "user_id": token,
                "nickname": user_data.get("nickname", token),
                "recent_history_days": NEW_DEVICE_HISTORY_DAYS,
                "history_mode": "recent" if session.replay_recent_only else "incremental",
            },
            "ok",
            0,
            "password auth ok",
        )
        await finalize_authenticated_session(session)
        offline_batch = offline_messages.get(token, [])
        if offline_batch:
            for m in offline_batch:
                session.pending_messages.append(m)
            offline_messages.pop(token, None)
            save_offline_messages()
            _try_deliver(session)
            debug_log(f"[{token}] replayed offline messages: {len(offline_batch)}")
        return

    if action == "heartbeat":
        battery = normalize_battery(params.get("battery"))
        battery_status = normalize_battery_status(params.get("battery_status") or params.get("status"))
        activity_status = normalize_activity_status(params.get("activity_status") or params.get("activity"))
        update_session_heartbeat(session, battery, battery_status, activity_status)
        await reply(
            session,
            echo,
            {
                "time": now_ts(),
                "battery": battery,
                "battery_status": battery_status,
                "activity_status": activity_status,
                "online": True,
            },
            "ok",
            0,
            "heartbeat ok",
        )
        await broadcast_online_status()
        return

    if action == "upload_begin":
        upload_id = sanitize_echo(params.get("upload_id")) or ""
        try:
            total_size = int(params.get("total_size", 0) or 0)
        except Exception:
            total_size = 0
        file_name = str(params.get("file_name") or "image.jpg")[:128]
        mime = str(params.get("mime") or "")[:64]
        if not upload_id:
            await reply(session, echo, {}, "failed", 1, "missing upload_id")
            return
        if total_size <= 0 or total_size > MAX_UPLOAD_BYTES:
            await reply(session, echo, {}, "failed", 1, "invalid upload size")
            return
        preferred_ext = Path(file_name).suffix.lower()
        if not preferred_ext:
            preferred_ext = IMAGE_EXT_BY_MIME.get(mime, "")
        tmp_path = UPLOAD_TMP_DIR / f"{session.token}_{session.conn_id}_{upload_id}.part"
        try:
            with open(tmp_path, "wb") as f:
                pass
        except Exception:
            await reply(session, echo, {}, "failed", 1, "cannot create upload temp file")
            return
        session.uploads[upload_id] = {
            "tmp_path": str(tmp_path),
            "total_size": total_size,
            "written": 0,
            "preferred_ext": preferred_ext,
            "mime": mime,
        }
        await reply(session, echo, {"upload_id": upload_id, "chunk_limit": MAX_UPLOAD_CHUNK_BYTES})
        return

    if action == "upload_chunk":
        upload_id = sanitize_echo(params.get("upload_id")) or ""
        upload = session.uploads.get(upload_id)
        if not upload:
            await reply(session, echo, {}, "failed", 1, "upload not found")
            return
        raw_chunk = str(params.get("data") or "").strip()
        if not raw_chunk:
            await reply(session, echo, {}, "failed", 1, "empty upload chunk")
            return
        try:
            binary = base64.b64decode(raw_chunk, validate=False)
        except Exception:
            await reply(session, echo, {}, "failed", 1, "invalid upload chunk")
            return
        if not binary:
            await reply(session, echo, {}, "failed", 1, "empty upload chunk")
            return
        if len(binary) > MAX_UPLOAD_CHUNK_BYTES:
            await reply(session, echo, {}, "failed", 1, "upload chunk too large")
            return
        if upload["written"] + len(binary) > upload["total_size"]:
            await reply(session, echo, {}, "failed", 1, "upload overflow")
            return
        try:
            with open(upload["tmp_path"], "ab") as f:
                f.write(binary)
            upload["written"] += len(binary)
        except Exception:
            await reply(session, echo, {}, "failed", 1, "failed to write upload chunk")
            return
        if upload["written"] == len(binary) or upload["written"] == upload["total_size"]:
            pass
        await reply(session, echo, {"upload_id": upload_id, "written": upload["written"]})
        return

    if action == "upload_commit":
        upload_id = sanitize_echo(params.get("upload_id")) or ""
        upload = session.uploads.get(upload_id)
        if not upload:
            await reply(session, echo, {}, "failed", 1, "upload not found")
            return
        if upload["written"] != upload["total_size"]:
            await reply(session, echo, {}, "failed", 1, "upload incomplete")
            return
        try:
            binary = Path(upload["tmp_path"]).read_bytes()
            saved_name = save_binary_image(binary, upload.get("preferred_ext") or "")
            url = upload_public_url(session.public_base_url, saved_name)
        except Exception:
            await reply(session, echo, {}, "failed", 1, "failed to finalize upload")
            return
        try:
            Path(upload["tmp_path"]).unlink(missing_ok=True)
        except Exception:
            pass
        session.uploads.pop(upload_id, None)
        await reply(
            session,
            echo,
            {
                "upload_id": upload_id,
                "url": url,
                "size": upload["total_size"],
            },
        )
        return

    if action == "msg_ack":
        batch_id = str(params.get("batch_id", ""))
        count = int(params.get("count", 0) or 0)
        delivery_state = delivery_states.get(token)
        if delivery_state and delivery_state.get("batch_id") == batch_id and delivery_state.get("awaiting_ack"):
            rt = delivery_state.get("retry_task")
            if rt:
                rt.cancel()
            for msg in delivery_state.get("current_batch", []):
                seq = msg["seq"]
                if seq > session.last_delivered_seq:
                    session.last_delivered_seq = seq
                    update_user_last_seq(token, seq)
            persist_state()
            debug_log(f"[{token}] 娑堟伅纭: batch={batch_id}, count={count}")
        delivery_states.pop(token, None)
        _try_deliver(session)
        await reply(session, echo, {"ack": True, "count": count})
        return

    if action == "send_msg":
        msg_type = params.get("message_type", "")
        if not msg_type:
            if params.get("group_id"):
                msg_type = "group"
            elif params.get("user_id"):
                msg_type = "private"
        if str(msg_type) == "private" or (not params.get("group_id") and params.get("user_id")):
            action = "send_private_msg"
        else:
            action = "send_group_msg"
        debug_log(f"send_msg 閲嶅畾鍚戜负 {action}")

    if action == "get_login_info":
        await reply(session, echo, get_login_info(token))
        return

    if action == "get_friend_list":
        await reply(session, echo, get_friend_list())
        return

    if action == "get_group_list":
        await reply(session, echo, get_group_list())
        return

    if action == "get_group_member_list":
        await reply(session, echo, get_group_member_list())
        return

    if action == "get_group_member_info":
        target = str(params.get("user_id", ""))
        if target:
            d = get_user_data(target)
            await reply(
                session,
                echo,
                {
                    "group_id": GROUP_ID,
                    "user_id": target,
                    "nickname": d.get("nickname", target),
                    "card": d.get("nickname", target),
                    "avatar": d.get("avatar", DEFAULT_AVATAR),
                },
            )
        else:
            await reply(session, echo, {}, "failed", 1, "Missing user_id")
        return

    if action == "get_stranger_info":
        target = str(params.get("user_id", ""))
        if target:
            ensure_user_exists(target)
            await reply(session, echo, get_stranger_info(target))
        else:
            await reply(session, echo, {}, "failed", 1, "Missing user_id")
        return

    if action == "get_online_list":
        await reply(session, echo, get_online_list())
        return

    if action == "set_profile":
        nickname = params.get("nickname")
        avatar = params.get("avatar")
        d = get_user_data(token)
        changed = False
        if nickname is not None and isinstance(nickname, str) and nickname.strip():
            d["nickname"] = nickname.strip()[:64]
            changed = True
        if avatar is not None and isinstance(avatar, str):
            d["avatar"] = avatar.strip()[:512]
            changed = True
        if changed:
            persist_state()
            print(f"[璧勬枡鏇存柊] {token}: nickname={d.get('nickname')}, avatar={d.get('avatar')[:50]}")
            await broadcast_profile_update(token)
        await reply(
            session,
            echo,
            {
                "user_id": token,
                "nickname": d.get("nickname"),
                "avatar": d.get("avatar"),
            },
        )
        return

    if action in ("set_qq_profile", "set_group_card"):
        nickname = params.get("nickname") or params.get("card")
        if nickname:
            d = get_user_data(token)
            d["nickname"] = str(nickname).strip()[:64]
            persist_state()
            await broadcast_profile_update(token)
            print(f"[鏄电О鏇存柊] {token}: {d['nickname']}")
        await reply(session, echo, {})
        return

    if action == "send_group_msg":
        group_id = params.get("group_id")
        try:
            message = normalize_message_payload(params.get("message", ""), session.public_base_url)
            ensure_payload_size(message)
        except Exception as exc:
            await reply(session, echo, {}, "failed", 1, f"Invalid message: {exc}")
            return
        if group_id != GROUP_ID or not ENABLE_PUBLIC_GROUP:
            await reply(session, echo, {}, "failed", 1, "Invalid group_id")
            return
        cached = get_recent_send(token, action, client_msg_id)
        if cached:
            await reply(session, echo, {"message_id": cached["message_id"], "client_msg_id": client_msg_id}, "ok", 0, "sent")
            return
        seq = state["next_seq"]
        state["next_seq"] += 1
        msg = make_message(seq, "group", token, message)
        append_message(msg)
        remember_recent_send(token, action, client_msg_id, seq)
        await broadcast_group(msg)
        print(f"[缇よ亰] {token}: {str(message)[:50]}")
        await reply(session, echo, {"message_id": seq, "client_msg_id": client_msg_id, "time": msg["time"]}, "ok", 0, "sent")
        return

    if action == "send_private_msg":
        target_id = params.get("user_id")
        try:
            message = normalize_message_payload(params.get("message", ""), session.public_base_url)
            ensure_payload_size(message)
        except Exception as exc:
            await reply(session, echo, {}, "failed", 1, f"Invalid message: {exc}")
            return
        if not target_id:
            await reply(session, echo, {}, "failed", 1, "Missing user_id")
            return
        target_id = str(target_id)
        ensure_user_exists(target_id)
        cached = get_recent_send(token, action, client_msg_id)
        if cached:
            await reply(session, echo, {"message_id": cached["message_id"], "client_msg_id": client_msg_id}, "ok", 0, "sent")
            return
        seq = state["next_seq"]
        state["next_seq"] += 1
        msg = make_message(seq, "private", token, message, target_id=target_id)
        append_message(msg)
        remember_recent_send(token, action, client_msg_id, seq)
        sent_to_target = await send_private_to_user(target_id, msg)
        if token != target_id:
            await send_private_to_user(token, msg)
        persist_state()
        print(f"[绉佽亰] {token} -> {target_id}: {str(message)[:50]} (target_online={sent_to_target})")
        await reply(session, echo, {"message_id": seq, "client_msg_id": client_msg_id, "time": msg["time"]}, "ok", 0, "sent")
        return

    debug_log(f"鏈煡璇锋眰: {action}")
    await reply(session, echo, {}, "failed", 1404, f"Unknown action: {action}")


async def handler(websocket):
    session = None
    try:
        session, _last_seq = await authenticate_client(websocket)
        if not session:
            return
        async for raw_message in websocket:
            try:
                data = decode_client_packet(session, raw_message)
            except ValueError as exc:
                debug_log(f"[{session.token}] 涓㈠純闈炴硶鍔犲瘑鍖? {exc}")
                await close_bad_client(websocket, 1008, "invalid encrypted packet")
                break
            try:
                await handle_client_message(session, data)
            except Exception as exc:
                debug_log(f"[{session.token}] 澶勭悊娑堟伅澶辫触: {exc}")
                try:
                    await reply(session, data.get("echo"), {}, "failed", 1, "server error")
                except Exception:
                    pass
    except websockets.exceptions.ConnectionClosed as exc:
        debug_log(f"杩炴帴鍏抽棴: code={getattr(exc, 'code', '?')} reason={getattr(exc, 'reason', '')}")
    except Exception as exc:
        debug_log(f"杩炴帴澶勭悊寮傚父: {exc}")
        await close_bad_client(websocket, 1011, "server error")
    finally:
        if not session:
            return
        await cleanup_disconnected_session(session)


async def main():
    global SHUTTING_DOWN
    stop_event = asyncio.Event()

    def request_shutdown():
        global SHUTTING_DOWN
        SHUTTING_DOWN = True
        stop_event.set()

    loop = asyncio.get_running_loop()
    for sig_name in ("SIGINT", "SIGTERM"):
        sig = getattr(signal, sig_name, None)
        if sig is None:
            continue
        try:
            loop.add_signal_handler(sig, request_shutdown)
        except NotImplementedError:
            pass

    print("=" * 50)
    print("Chaty service started")
    print(f"Listening on: {HOST}:{PORT}")
    print(f"Data directory: {DATA_DIR.absolute()}")
    print(f"Public group: {'enabled' if ENABLE_PUBLIC_GROUP else 'disabled'} (group: {GROUP_ID})")
    print(f"Admin page: http://127.0.0.1:{PORT}/admin?token=<CHATY_ADMIN_TOKEN>")
    print("=" * 50)

    # Start periodic status tasks
    online_task = asyncio.create_task(online_status_loop())
    watchdog_task = asyncio.create_task(session_watchdog_loop())

    async with websockets.serve(
        handler,
        HOST,
        PORT,
        process_request=process_request,
        logger=WS_LOGGER,
        max_size=MAX_WS_MESSAGE_SIZE,
        max_queue=8,
        compression=None,
        ping_interval=20,
        ping_timeout=20,
    ):
        await stop_event.wait()
    online_task.cancel()
    watchdog_task.cancel()
    try:
        await online_task
    except asyncio.CancelledError:
        pass
    try:
        await watchdog_task
    except asyncio.CancelledError:
        pass
    print("Chaty service stopped")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

