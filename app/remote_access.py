"""Phone access: pair a phone on the local Wi-Fi and let it view telemetry and press cockpit buttons.

Off until the player turns it on. A phone pairs once with a short-lived 6-digit code (or the
QR code that carries it) and then keeps a random token in a cookie; only the token's sha256 is
stored on disk, and the player can revoke any paired phone.
"""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import re
import secrets
import socket
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from dashboard import card_layout_path
from sound_profiles import _write_json_atomically


REMOTE_PORT = 2950
CODE_LIFETIME_SECONDS = 300
MAX_CODE_ATTEMPTS = 5
MAX_DEVICES = 10
COOKIE_NAME = "ct_phone"
COOKIE_MAX_AGE = 365 * 24 * 3600
SETTINGS_FORMAT_VERSION = 1
NAME_PATTERN = re.compile(r"[^A-Za-z0-9 ._()-]")

PRIVATE_NETWORKS = [
    ipaddress.ip_network(network)
    for network in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16")
]


def remote_settings_path() -> Path:
    return card_layout_path().with_name("phone-access.json")


def is_private_client(address: str | None) -> bool:
    """Only devices on the home network may connect, even if the firewall is opened wider."""
    if not address:
        return False
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return any(ip in network for network in PRIVATE_NETWORKS)


def address_rank(address: str) -> int:
    # Home routers almost always use 192.168.x; VPN tunnels (WireGuard...) are often 10.x.
    if address.startswith("192.168."):
        return 0
    if ipaddress.ip_address(address) in ipaddress.ip_network("172.16.0.0/12"):
        return 1
    return 2


def address_key(address: str) -> tuple[int, str]:
    return (address_rank(address), address)


def lan_addresses() -> list[str]:
    """Private IPv4 addresses of this PC, most likely home-network address first."""
    found: set[str] = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.add(str(info[4][0]))
    except OSError:
        pass
    try:
        # No packet is sent: this only asks Windows which interface has the default route.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("192.0.2.1", 9))
            found.add(probe.getsockname()[0])
    except OSError:
        pass
    usable = [
        address
        for address in found
        if is_private_client(address) and not address.startswith("169.254.")
    ]
    return sorted(usable, key=address_key)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def clean_device_name(user_agent: str | None) -> str:
    text = user_agent or ""
    match = re.search(r"\(([^)]*)\)", text)
    detail = match.group(1) if match else text
    parts = [part.strip() for part in detail.split(";") if part.strip()]
    android = next((part for part in parts if part.startswith("Android")), None)
    if android:
        model = parts[-1]
        name = " · ".join(part for part in (android, model if model != android else None) if part)
    else:
        name = parts[0] if parts else "Phone"
    return NAME_PATTERN.sub("", name.replace("·", "-"))[:40] or "Phone"


class RemoteAccess:
    """Settings, pairing codes and device tokens. Thread-safe; all times come from time.monotonic()."""

    def __init__(self, path: Path, clock=time.monotonic, wall_clock=time.time) -> None:  # type: ignore[no-untyped-def]
        self.path = path
        self.clock = clock
        self.wall_clock = wall_clock
        self._lock = threading.Lock()
        self.enabled = False
        self.devices: list[dict[str, Any]] = []
        self._code: str | None = None
        self._code_expires = 0.0
        self._code_attempts = 0
        self._load()

    # --- settings -------------------------------------------------------------------------

    def _load(self) -> None:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return
        if not isinstance(data, dict):
            return
        self.enabled = data.get("enabled") is True
        devices = data.get("devices")
        if isinstance(devices, list):
            for device in devices[:MAX_DEVICES]:
                if (
                    isinstance(device, dict)
                    and isinstance(device.get("id"), str)
                    and isinstance(device.get("hash"), str)
                    and re.fullmatch(r"[0-9a-f]{64}", device["hash"])
                ):
                    self.devices.append(
                        {
                            "id": device["id"][:40],
                            "name": str(device.get("name", "Phone"))[:40],
                            "hash": device["hash"],
                            "paired": float(device.get("paired", 0) or 0),
                        }
                    )

    def _save_locked(self) -> None:
        _write_json_atomically(
            self.path, {"version": SETTINGS_FORMAT_VERSION, "enabled": self.enabled, "devices": self.devices}
        )

    def set_enabled(self, enabled: bool) -> None:
        with self._lock:
            self.enabled = enabled
            if not enabled:
                self._code = None
            self._save_locked()

    def public_devices(self) -> list[dict[str, Any]]:
        with self._lock:
            return [{"id": d["id"], "name": d["name"], "paired": d["paired"]} for d in self.devices]

    def revoke(self, device_id: str) -> bool:
        with self._lock:
            before = len(self.devices)
            self.devices = [device for device in self.devices if device["id"] != device_id]
            if len(self.devices) == before:
                return False
            self._save_locked()
            return True

    # --- pairing ----------------------------------------------------------------------------

    def new_code(self) -> tuple[str, float]:
        """A fresh one-time 6-digit code; any previous code stops working."""
        with self._lock:
            self._code = f"{secrets.randbelow(1_000_000):06d}"
            self._code_expires = self.clock() + CODE_LIFETIME_SECONDS
            self._code_attempts = 0
            return self._code, CODE_LIFETIME_SECONDS

    def code_status(self) -> dict[str, Any] | None:
        with self._lock:
            if self._code is None or self.clock() >= self._code_expires:
                return None
            return {"code": self._code, "expiresIn": max(0, int(self._code_expires - self.clock()))}

    def pair(self, code: object, user_agent: str | None) -> str | None:
        """Return a new device token for the right code, or None. Wrong tries burn the code."""
        with self._lock:
            if not self.enabled or self._code is None or self.clock() >= self._code_expires:
                return None
            if not isinstance(code, str) or not hmac.compare_digest(code.strip(), self._code):
                self._code_attempts += 1
                if self._code_attempts >= MAX_CODE_ATTEMPTS:
                    self._code = None
                return None
            self._code = None  # one use only
            token = secrets.token_urlsafe(32)
            self.devices.append(
                {
                    "id": uuid.uuid4().hex[:12],
                    "name": clean_device_name(user_agent),
                    "hash": hash_token(token),
                    "paired": self.wall_clock(),
                }
            )
            self.devices = self.devices[-MAX_DEVICES:]
            self._save_locked()
            return token

    def device_for(self, token: str | None) -> dict[str, Any] | None:
        if not token:
            return None
        digest = hash_token(token)
        with self._lock:
            if not self.enabled:
                return None
            for device in self.devices:
                if hmac.compare_digest(device["hash"], digest):
                    return {"id": device["id"], "name": device["name"]}
        return None
