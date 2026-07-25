from __future__ import annotations

import argparse
import base64
import getpass
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys


CREDENTIAL_NAMES = (
    "upstream_api_key",
    "conversation_key",
    "device_registration_secret",
    "admin_password",
)


def validate_upstream_key(value: str) -> str:
    if not value.startswith("sk-") or len(value) < 32 or any(char.isspace() for char in value):
        raise ValueError("upstream API key must use the sk- prefix, be at least 32 characters, and contain no whitespace")
    return value


def validate_admin_password(value: str) -> str:
    classes = (
        any(char.islower() for char in value),
        any(char.isupper() for char in value),
        any(char.isdigit() for char in value),
        any(not char.isalnum() for char in value),
    )
    if len(value) < 14 or not all(classes):
        raise ValueError("administrator password must be 14+ characters with upper, lower, digit, and symbol")
    return value


def read_input(json_stdin: bool) -> tuple[str, str]:
    if json_stdin:
        payload = json.load(sys.stdin)
        if not isinstance(payload, dict):
            raise ValueError("stdin must contain a JSON object")
        return validate_upstream_key(str(payload.get("upstream_api_key", ""))), validate_admin_password(
            str(payload.get("admin_password", ""))
        )

    upstream = validate_upstream_key(getpass.getpass("Rotated upstream API key: "))
    admin = validate_admin_password(getpass.getpass("Administrator password: "))
    if admin != getpass.getpass("Confirm administrator password: "):
        raise ValueError("administrator passwords do not match")
    return upstream, admin


def initial_values(upstream: str, admin: str) -> dict[str, str]:
    conversation_value = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii").rstrip("=")
    conversation_keyring = {"active": "v1", "keys": {"v1": conversation_value}}
    device_keyring = {
        "active": "v1",
        "accepted": ["v1"],
        "keys": {"v1": secrets.token_urlsafe(48)},
    }
    return {
        "upstream_api_key": upstream,
        "conversation_key": json.dumps(conversation_keyring, separators=(",", ":")),
        "device_registration_secret": json.dumps(device_keyring, separators=(",", ":")),
        "admin_password": admin,
    }


def encrypt_credentials(values: dict[str, str], target_dir: Path) -> None:
    target_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(target_dir, 0o700)
    targets = {name: target_dir / f"{name}.cred" for name in CREDENTIAL_NAMES}
    existing = [str(path) for path in targets.values() if path.exists()]
    if existing:
        raise FileExistsError("refusing to overwrite existing encrypted credentials: " + ", ".join(existing))

    subprocess.run(["systemd-creds", "setup"], check=True, stdout=subprocess.DEVNULL)
    temporary: list[Path] = []
    try:
        for name in CREDENTIAL_NAMES:
            destination = targets[name]
            pending = destination.with_name(destination.name + f".new-{os.getpid()}")
            temporary.append(pending)
            subprocess.run(
                ["systemd-creds", "encrypt", "--with-key=host", f"--name={name}", "-", str(pending)],
                input=values[name].encode("utf-8"),
                check=True,
                stdout=subprocess.DEVNULL,
            )
            os.chmod(pending, 0o600)
        for name in CREDENTIAL_NAMES:
            os.replace(temporary.pop(0), targets[name])
    finally:
        for pending in temporary:
            pending.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Create initial encrypted Xiaoya API credentials without command-line secrets.")
    parser.add_argument("--json-stdin", action="store_true", help="read upstream_api_key and admin_password from a JSON object on stdin")
    parser.add_argument("--target", default="/etc/xiaoya-api/credentials", help="encrypted credential output directory")
    args = parser.parse_args()
    if os.name != "posix" or os.geteuid() != 0:
        parser.error("run this initializer as root on the target Linux server")
    os.umask(0o077)
    upstream, admin = read_input(args.json_stdin)
    encrypt_credentials(initial_values(upstream, admin), Path(args.target))
    print("Created four encrypted Xiaoya credentials; plaintext values were not written to disk or output.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (FileExistsError, ValueError, json.JSONDecodeError, subprocess.CalledProcessError) as error:
        print(f"Credential initialization failed: {error}", file=sys.stderr)
        raise SystemExit(1)
