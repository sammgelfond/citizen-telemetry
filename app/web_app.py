"""Local web bridge for the telemetry dashboard."""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import queue
import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from aiohttp import WSMsgType, web

from app_paths import data_dir, resource_dir
from app_updates import AppUpdates, updates_settings_path

from app_themes import app_theme_path, load_app_theme, save_app_theme, APP_THEMES
from cockpit_images import CockpitImages, cockpit_images_directory
from my_voices import list_lines, my_voices_directory, read_line
from controls import MAIN_ACTION, DEFAULT_CONTROLS, controls_path, find_action, find_button, validate_controls
from sc_keybinds import (
    BRANCHES,
    game_data_dir,
    game_folder_path,
    game_folders,
    game_root,
    load_game_folder,
    load_keybinds,
    save_game_folder,
)
from ship_profiles import DEFAULT_PROFILE, active_profile, get_profile, load_profiles, save_profile, ship_key
from dashboard import DEFAULT_CARD_LAYOUT, card_layout_path, load_card_layout, save_card_layout
from detached_windows import TAB_TITLES, WINDOW_IDS, DetachedWindows, windows_path
from ship_images import ShipImages, ship_images_directory
from remote_access import (
    COOKIE_MAX_AGE,
    COOKIE_NAME,
    REMOTE_PORT,
    RemoteAccess,
    address_key,
    is_private_client,
    lan_addresses,
    remote_settings_path,
)
from game_input import GameBusyError, GameInputError, GameKeySender
from mission_log import GameLogReader, GameLogWatcher, with_tracked_contract
from injuries import BODY_PARTS, new_body, uncleared
from item_names import item_name, load_item_names
from ship_specs import load_ship_specs, specs_for
from mission_texts import GameTable, game_data_summary, reload_game_data
from grid_layout import (
    GRID_VIEWS,
    allowed_cards,
    dashboard_views_path,
    foot_grid_layout_path,
    grid_layout_path,
    load_auto_switch,
    load_grid_layout,
    save_auto_switch,
    save_grid_layout,
)
from sound_profiles import CurrentSoundAlertsStore, SoundProfileStore
from panel_packs import export_panel, import_panel, reveal_file
from diagnostics import write_diagnostic
from logbook import MAX_NOTE, Logbook, LogbookImporter, SessionReader, logbook_path
from user_templates import TemplateStore, export_pack, import_pack, templates_path
from game_schema import StreamSchema, game_executables, load_seen_fields, load_stream_schema, save_seen_fields
from game_actions import KEY_FALLBACK, GameActions, GrpcActionsClient, Result as ActionResult
from telemetry_app import RETRIED_AUTH_PROBLEMS, TelemetryConnection, TelemetryLogWriter, changed_values
from telemetry_passphrase import (
    MAX_LENGTH as MAX_PASSPHRASE, game_passphrase, load_typed_passphrase, passphrase_path, save_typed_passphrase, sendable,
)
from welcome import load_welcome_done, save_welcome_done, welcome_path
from app_motion import animations_path, load_animations, save_animations
from hud_layouts import add_hud, export_hud, huds_path, import_hud, keep_places, load_huds, save_huds, set_places, set_shown
from hud_layouts import set_size as set_hud_size
from hud_hotkey import HudHotkey, hotkey_path, load_hotkey, save_hotkey
from hud_windows import HudWindows, Place


# The web interface ships with the app; exports go where the player finds them (beside the .exe).
WEB_DIST = resource_dir() / "web" / "dist"
DATA_ROOT = data_dir()
SOUND_PROFILE_DIR = DATA_ROOT / "config" / "saves"
# Template packs go in a folder of their own: the sound profile list reads every file in saves.
TEMPLATE_EXPORT_DIR = SOUND_PROFILE_DIR / "templates"
# Exported cockpit panels: a folder of their own, so the sound profile list never reads them.
PANEL_EXPORT_DIR = SOUND_PROFILE_DIR / "panels"
# Exported HUDs: a folder of their own too.
HUD_EXPORT_DIR = SOUND_PROFILE_DIR / "huds"
DEFAULT_ADDRESS = "127.0.0.1:2942"
NO_FRAMES_HINT_SECONDS = 15
# When the game refuses the passphrase for a moment (none made yet, a new one, too many tries),
# the app connects again on its own, a few times, after this delay.
AUTH_RETRY_SECONDS = 3.0
MAX_AUTH_RETRIES = 5
CLIENT_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]{1,64}$")
MACRO_BUSY_RETRIES = 10
# A second press this soon after the start is a double-click, not a request to stop.
MACRO_STOP_GRACE_SECONDS = 0.4
MACRO_BUSY_WAIT_SECONDS = 0.1
REVISION_KEYS = ("grid", "sounds", "controls", "huds")
NO_FRAMES_STATUS = "SERVER REACHABLE · NO FRAMES YET, SPAWN IN GAME"


LOCAL_HOSTNAMES = {"127.0.0.1", "localhost"}
REMOTE_APP = web.AppKey("remote", bool)
PHONE_DEVICE = web.RequestKey("device", object)


def _hostname(host: str | None) -> str:
    if not host:
        return ""
    if host.startswith("["):
        return host[1:].split("]", 1)[0].lower()
    return host.rsplit(":", 1)[0].lower() if host.count(":") == 1 else host.lower()


@web.middleware
async def local_host_only(request: web.Request, handler: Any) -> web.StreamResponse:
    """Block DNS rebinding: the PC app only answers to its own loopback name."""
    if _hostname(request.host) not in LOCAL_HOSTNAMES:
        return web.json_response({"error": "Unknown host."}, status=421)
    return await handler(request)


@web.middleware
async def same_origin_only(request: web.Request, handler: Any) -> web.StreamResponse:
    """Refuse requests sent by other web pages (their Origin is a different site)."""
    origin = request.headers.get("Origin")
    if origin is not None and origin != f"{request.scheme}://{request.host}":
        return web.json_response({"error": "Cross-origin requests are not allowed."}, status=403)
    if request.method == "POST" and request.content_type != "application/json":
        return web.json_response({"error": "Expected a JSON request body."}, status=415)
    return await handler(request)


# Telemetry fields naming the ship by its class; weapons are "weapons.weapons.<n>.name".
ITEM_NAME_PATHS = frozenset({"vehicle.state.class_name", "vehicle.state.name"})


class TelemetryWebApp:
    def __init__(self, address: str = DEFAULT_ADDRESS) -> None:
        self.address = address
        self.current_address = address
        self.messages: queue.Queue[tuple[str, object]] = queue.Queue()
        self.connection: TelemetryConnection | None = None
        self.latest_values: dict[str, object] = {}
        self.connected_at: float | None = None
        self.frame_count = 0
        self.status_text = "DISCONNECTED"
        self.status_tone = "warning"
        self.log_writer = TelemetryLogWriter()
        self.log_needs_snapshot = False
        self.log_status = "LOG INACTIVE"
        self.clients: set[web.WebSocketResponse] = set()
        self.layout_path = card_layout_path()
        self.grid_path = grid_layout_path()
        self.foot_grid_path = foot_grid_layout_path()
        self.dashboard_views_path = dashboard_views_path()
        self.dashboard_auto_switch = load_auto_switch(self.dashboard_views_path)
        # Cockpit AUTO: panels with a SHOW WHEN rule turn up by themselves (same file format).
        self.cockpit_auto_path = self.dashboard_views_path.with_name("cockpit-auto.json")
        self.cockpit_auto_switch = load_auto_switch(self.cockpit_auto_path)
        self.app_theme_path = app_theme_path()
        self.app_theme = load_app_theme(self.app_theme_path)
        # SETTINGS → ANIMATIONS: decorative motion on every window and the phone.
        self.animations_path = animations_path()
        self.animations = load_animations(self.animations_path)
        # WELCOME: the first-start screen, shown on the PC until the player closes it.
        self.welcome_path = welcome_path()
        self.welcome_done = load_welcome_done(self.welcome_path)
        # The game's telemetry schema at the last connection, and the new values already seen.
        self.telemetry_schema: dict[str, Any] | None = None
        self.seen_fields_path = card_layout_path().with_name("telemetry-schema.json")
        self.seen_fields = load_seen_fields(self.seen_fields_path)
        # The game's telemetry passphrase (5.0): typed in SETTINGS, else read from the game's profile at each
        # connection. Only where it came from is kept here, never the passphrase itself.
        self.passphrase_path = passphrase_path()
        self.passphrase_source: dict[str, str | None] = {"source": None, "branch": None}
        self.auth_retries = 0
        self.auth_retry_at: float | None = None
        # In-game actions a cockpit button can send instead of its key (5.0): the list is asked once
        # the stream is live. Tests and the demo server replace the client: never the real game there.
        self.game_actions = GameActions(GrpcActionsClient(lambda: self.current_address, self._telemetry_passphrase))
        self._actions_listed = False
        self.controls_path = controls_path()
        self.key_sender: GameKeySender | None = None
        # Ship flown last (profile key); kept while the game reports no class name.
        self.ship: str | None = None
        self.active_profiles = {"controls": DEFAULT_PROFILE}
        # Sequence (macro) running now: {"buttonId", "step", "steps"}; pressing it again stops it.
        self.macro: dict[str, Any] | None = None
        self._macro_cancel: asyncio.Event | None = None
        self._macro_started = 0.0
        self.macro_stop_grace = MACRO_STOP_GRACE_SECONDS
        self.remote = RemoteAccess(remote_settings_path())
        self.ship_images = ShipImages(ship_images_directory())
        self.updates = AppUpdates(updates_settings_path())
        self._tasks: set[asyncio.Task[Any]] = set()
        self.cockpit_images = CockpitImages(cockpit_images_directory())
        # The player's own spoken lines (Citizen Telemetry Voices writes them; read only here).
        self.my_voices_dir = my_voices_directory()
        self.templates = TemplateStore(templates_path())
        self.template_export_dir = TEMPLATE_EXPORT_DIR
        self.panel_export_dir = PANEL_EXPORT_DIR
        self.last_panel_export: Path | None = None  # SHOW FILE opens only this file
        self.reveal_file = reveal_file
        # SETTINGS → BUG REPORT: the app's log is read there, the zip written beside it.
        self.logs_dir = DATA_ROOT / "logs"
        self.diagnostics_dir = self.logs_dir / "diagnostics"
        self.remote_port = REMOTE_PORT
        self.remote_bind = "0.0.0.0"  # every interface; the guard still only answers home-network devices
        self.remote_hosts: set[str] | None = None  # LAN addresses the phone may use as Host
        self.remote_client_allowed = is_private_client
        self.remote_error: str | None = None
        self.remote_sockets: dict[web.WebSocketResponse, str] = {}
        self._remote_runner: web.AppRunner | None = None
        self.windows = DetachedWindows(windows_path())
        self.windows.on_change = self._broadcast_soon
        # HUDs: see-through windows over the game (huds.json); they close with the main window.
        self.huds_path = huds_path()
        self.huds = load_huds(self.huds_path)
        self._huds_lock = threading.Lock()
        self.hud_windows = HudWindows()
        self.hud_export_dir = HUD_EXPORT_DIR
        self.last_hud_export: Path | None = None  # SHOW FILE opens only this file
        self.hud_windows.on_change = self._broadcast_soon
        self.hud_windows.on_places = self._keep_hud_places
        self.windows.on_close_all = self.hud_windows.close_all
        # The HUD key hides and shows them all, even in game (run_web_app gives it Windows' backend).
        self.hud_hotkey_path = hotkey_path()
        self.hud_hotkey = HudHotkey(None, lambda: self.hud_windows.set_off(not self.hud_windows.off))
        self.hud_hotkey.key = load_hotkey(self.hud_hotkey_path)
        self.updates.on_change = self._broadcast_soon
        # Bumped on every save so other windows know to reload; 'by' is the saving window.
        self.revisions: dict[str, dict[str, Any]] = {key: {"n": 0, "by": None} for key in REVISION_KEYS}
        self.sound_profiles = SoundProfileStore(SOUND_PROFILE_DIR)
        self.current_sounds = CurrentSoundAlertsStore(self.layout_path.with_name("sound-alerts.json"))
        # Missions read from the game's Game.log (read only); the watcher starts with the server.
        # Where to look for the game (None: every drive) and where its default keys and mission
        # briefs are cached.
        self.game_folders: list[Path] | None = None
        # SETTINGS → GAME FOLDER: the StarCitizen folder the player picked, looked at first.
        self.game_folder_path = game_folder_path()
        self.game_folder = load_game_folder(self.game_folder_path)
        self.game_data_dir = game_data_dir()
        self.mission_texts = GameTable(self.game_data_dir)
        # The names the game shows for ships and weapons, read from the followed Game.log's branch.
        self.item_names = GameTable(self.game_data_dir, load_item_names, "item names")
        # The flown ship's own specs (crew, size, speeds, tanks), from the same branch.
        self.ship_specs = GameTable(self.game_data_dir, load_ship_specs, "ship specs")
        # The LOGBOOK: past sessions from logbackups, the one being played from the same reader.
        self.logbook = Logbook(logbook_path())
        self.logbook.on_change = lambda: self.messages.put(("logbook", None))
        self.logbook_importer: LogbookImporter | None = None
        self._logbook_logs_seen = 0
        self.game_log = GameLogReader(scan=self._scan_game_folders, texts=self.mission_texts, session=SessionReader)
        self._reloading_game_data = False
        self.game_log_watcher: GameLogWatcher | None = None
        self.missions: dict[str, Any] = self.game_log.snapshot()
        # Injuries the same log announced, and when each part of the body was cleared (✕, or a new body).
        self.injuries: list[dict[str, Any]] = []
        self.injuries_cleared: dict[str, str] = {}
        self._injuries_sent: list[dict[str, Any]] = []  # the watcher thread's own copy
        self.ready = threading.Event()
        self.start_error: BaseException | None = None
        self.thread: threading.Thread | None = None
        self.loop: asyncio.AbstractEventLoop | None = None
        self.shutdown_event: asyncio.Event | None = None
        self._runner: web.AppRunner | None = None
        self.url: str | None = None

    def start(self) -> str:
        if not (WEB_DIST / "index.html").is_file():
            raise FileNotFoundError(
                f"Web interface is missing: {WEB_DIST / 'index.html'}. "
                "Build it with 'npm.cmd install' and 'npm.cmd run build' in web\\."
            )
        self._keep_welcome_pending()
        self.thread = threading.Thread(target=self._run_server, name="telemetry-web-server", daemon=True)
        self.thread.start()
        if not self.ready.wait(timeout=10):
            raise TimeoutError("The local server did not start within the expected time.")
        if self.start_error is not None:
            raise RuntimeError("Could not start the local server.") from self.start_error
        if self.url is None:
            raise RuntimeError("The local server started without an available address.")
        return self.url

    def stop(self) -> None:
        log_error: OSError | None = None
        if self.connection is not None:
            self.connection.stop()
        if self.game_log_watcher is not None:
            self.game_log_watcher.stop()
        if self.logbook_importer is not None:
            self.logbook_importer.stop()
        try:
            self.logbook.save_if_changed()  # the live session as it is now
        except OSError:
            pass
        if self.log_writer.is_active:
            try:
                self.log_writer.stop()
            except OSError as error:
                log_error = error
        if self.loop is not None and self.shutdown_event is not None:
            self.loop.call_soon_threadsafe(self.shutdown_event.set)
        if self.thread is not None:
            self.thread.join(timeout=3)
        if log_error is not None:
            raise RuntimeError(f"Could not close the log: {log_error}") from log_error

    def _run_server(self) -> None:
        try:
            asyncio.run(self._serve())
        except Exception as error:
            self.start_error = error
            self.ready.set()

    async def _serve(self) -> None:
        self.loop = asyncio.get_running_loop()
        self.shutdown_event = asyncio.Event()
        self._runner = web.AppRunner(self._create_http_app(), access_log=None)
        await self._runner.setup()
        site = web.TCPSite(self._runner, "127.0.0.1", 0)
        await site.start()
        server = site._server
        if server is None or not server.sockets:
            raise RuntimeError("The local server could not acquire a port.")
        port = server.sockets[0].getsockname()[1]
        self.url = f"http://127.0.0.1:{port}/"
        self.windows.base_url = self.url
        self.hud_windows.base_url = self.url
        self.ready.set()

        if self.remote.enabled:
            await self._start_remote()
        self.logbook_importer = LogbookImporter(self.logbook, self._find_game_folders)
        self.logbook_importer.start()
        self.game_log_watcher = GameLogWatcher(
            self.game_log, lambda snapshot: self.messages.put(("missions", snapshot)), after_poll=self._after_log_poll
        )
        self.game_log_watcher.start()
        poll_task = asyncio.create_task(self._poll_telemetry())
        update_task = asyncio.create_task(self.updates.run())
        try:
            await self.shutdown_event.wait()
        finally:
            self.game_log_watcher.stop()
            poll_task.cancel()
            update_task.cancel()
            await asyncio.gather(poll_task, update_task, return_exceptions=True)
            for client in tuple(self.clients):
                await client.close()
            await self._stop_remote()
            if self._runner is not None:
                await self._runner.cleanup()

    def _create_http_app(self) -> web.Application:
        self._apply_profiles()
        app = web.Application(client_max_size=64 * 1024 * 1024, middlewares=[local_host_only, same_origin_only])
        app.router.add_get("/ws", self._websocket)
        app.router.add_get("/api/remote/whoami", self._whoami)
        app.router.add_get("/api/remote", self._get_remote)
        app.router.add_post("/api/remote/enable", self._enable_remote)
        app.router.add_post("/api/ship-images", self._set_ship_images)
        app.router.add_post("/api/updates", self._set_updates)
        app.router.add_post("/api/updates/check", self._check_updates)
        app.router.add_post("/api/updates/install", self._install_update)
        app.router.add_get("/api/ship-images/cache", self._get_ship_images_cache)
        app.router.add_post("/api/ship-images/cache/clear", self._clear_ship_images_cache)
        app.router.add_get("/api/game-data", self._get_game_data)
        app.router.add_post("/api/game-data/reload", self._reload_game_data)
        app.router.add_post("/api/telemetry-schema/seen", self._see_new_fields)
        app.router.add_post("/api/diagnostics", self._save_diagnostic)
        app.router.add_get("/api/logbook", self._get_logbook)
        app.router.add_post("/api/logbook/note", self._set_logbook_note)
        app.router.add_get("/api/game-folder", self._get_game_folder)
        app.router.add_post("/api/game-folder", self._set_game_folder)
        app.router.add_post("/api/game-folder/browse", self._browse_game_folder)
        app.router.add_post("/api/cockpit-images", self._add_cockpit_image)
        app.router.add_post("/api/remote/code", self._new_remote_code)
        app.router.add_post("/api/remote/revoke", self._revoke_remote)
        app.router.add_get("/api/layout", self._get_layout)
        app.router.add_post("/api/layout", self._save_layout)
        app.router.add_get("/api/grid", self._get_grid)
        app.router.add_post("/api/grid", self._save_grid)
        app.router.add_post("/api/dashboard-views", self._set_dashboard_views)
        app.router.add_post("/api/cockpit-auto", self._set_cockpit_auto)
        app.router.add_post("/api/app-theme", self._set_app_theme)
        app.router.add_post("/api/welcome", self._set_welcome)
        app.router.add_post("/api/animations", self._set_animations)
        app.router.add_post("/api/injuries/clear", self._clear_injury)
        app.router.add_get("/api/telemetry-passphrase", self._get_telemetry_passphrase)
        app.router.add_get("/api/game-actions", self._get_game_actions)
        app.router.add_post("/api/telemetry-passphrase", self._set_telemetry_passphrase)
        app.router.add_get("/api/controls", self._get_controls)
        app.router.add_post("/api/controls", self._save_controls)
        app.router.add_post("/api/controls/press", self._press_control)
        app.router.add_get("/api/ship-image/{name}", self._get_ship_image)
        app.router.add_get("/api/cockpit-images/{name}", self._get_cockpit_image)
        app.router.add_get("/api/keybinds", self._get_keybinds)
        app.router.add_post("/api/windows/open", self._open_window)
        app.router.add_post("/api/windows/close", self._close_window)
        app.router.add_post("/api/windows/fullscreen", self._set_window_fullscreen)
        app.router.add_get("/api/huds", self._get_huds)
        app.router.add_post("/api/huds", self._save_huds)
        app.router.add_post("/api/huds/export", self._export_hud)
        app.router.add_post("/api/huds/show", self._show_hud_file)
        app.router.add_post("/api/huds/import", self._import_hud)
        app.router.add_post("/api/huds/shown", self._set_hud_shown)
        app.router.add_post("/api/huds/move", self._move_huds)
        app.router.add_post("/api/huds/size", self._size_hud)
        app.router.add_post("/api/huds/off", self._set_huds_off)
        app.router.add_post("/api/huds/toggle-key", self._set_hud_toggle_key)
        app.router.add_get("/api/sound-alerts", self._get_current_sounds)
        app.router.add_post("/api/sound-alerts", self._save_current_sounds)
        app.router.add_get("/api/sound-profiles", self._get_sound_profiles)
        app.router.add_post("/api/sound-profiles", self._save_sound_profile)
        app.router.add_get("/api/sound-profiles/{profile_id}", self._load_sound_profile)
        app.router.add_get("/api/my-voices", self._get_my_voices)
        app.router.add_get("/api/my-voices/{name}", self._get_my_voice)
        # The player's widget templates: edited on the PC only, never from a phone.
        app.router.add_get("/api/templates", self._get_templates)
        app.router.add_post("/api/templates", self._save_templates)
        app.router.add_post("/api/templates/export", self._export_templates)
        app.router.add_post("/api/templates/import", self._import_templates)
        # Whole panels in a file, to share them (PC only, like templates).
        app.router.add_post("/api/panels/export", self._export_panel)
        app.router.add_post("/api/panels/import", self._import_panel)
        app.router.add_post("/api/panels/show", self._show_panel_file)
        app.router.add_get("/{path:.*}", self._serve_file)
        return app

    def _create_remote_app(self) -> web.Application:
        """What a paired phone may reach: telemetry, reads, and cockpit presses. No settings."""
        app = web.Application(client_max_size=64 * 1024, middlewares=[self._remote_guard, same_origin_only])
        app[REMOTE_APP] = True
        app.router.add_get("/ws", self._websocket)
        app.router.add_get("/api/remote/whoami", self._whoami)
        app.router.add_post("/api/remote/pair", self._pair_remote)
        app.router.add_get("/api/grid", self._get_grid)
        app.router.add_get("/api/controls", self._get_controls)
        app.router.add_post("/api/controls/press", self._press_control)
        app.router.add_get("/api/ship-image/{name}", self._get_ship_image)
        app.router.add_get("/api/cockpit-images/{name}", self._get_cockpit_image)
        app.router.add_get("/api/logbook", self._get_logbook)  # read only on the phone
        app.router.add_get("/{path:.*}", self._serve_file)
        return app

    @web.middleware
    async def _remote_guard(self, request: web.Request, handler: Any) -> web.StreamResponse:
        if not self.remote_client_allowed(request.remote):
            return web.json_response({"error": "Only devices on your home network can connect."}, status=403)
        hosts = self.remote_hosts if self.remote_hosts is not None else set(lan_addresses())
        if _hostname(request.host) not in hosts:
            return web.json_response({"error": "Unknown host."}, status=421)
        path = request.path
        if path.startswith("/api/") or path == "/ws":
            device = self.remote.device_for(request.cookies.get(COOKIE_NAME))
            if device is None and path not in ("/api/remote/pair", "/api/remote/whoami"):
                return web.json_response({"error": "This phone is not paired."}, status=401)
            request[PHONE_DEVICE] = device
        return await handler(request)

    async def _start_remote(self) -> None:
        if self._remote_runner is not None:
            return
        self.remote_hosts = set(lan_addresses())
        runner = web.AppRunner(self._create_remote_app(), access_log=None)
        await runner.setup()
        try:
            await web.TCPSite(runner, self.remote_bind, self.remote_port).start()
        except OSError as error:
            await runner.cleanup()
            self.remote_error = f"Port {self.remote_port} is not available: {error.strerror or error}"
            return
        self.remote_error = None
        self._remote_runner = runner

    async def _stop_remote(self) -> None:
        await self._close_remote_sockets(None)
        if self._remote_runner is not None:
            runner, self._remote_runner = self._remote_runner, None
            await runner.cleanup()

    async def _close_remote_sockets(self, device_id: str | None) -> None:
        """Disconnect one phone (after revoking it), or every phone when device_id is None."""
        for client, owner in tuple(self.remote_sockets.items()):
            if device_id is None or owner == device_id:
                self.remote_sockets.pop(client, None)
                await client.close()

    def _remote_info(self) -> dict[str, Any]:
        addresses = sorted(self.remote_hosts, key=address_key) if self.remote_hosts else lan_addresses()
        return {
            "enabled": self.remote.enabled,
            "listening": self._remote_runner is not None,
            "port": self.remote_port,
            "addresses": addresses,
            "devices": self.remote.public_devices(),
            "pairing": self.remote.code_status(),
            "error": self.remote_error,
        }

    async def _whoami(self, request: web.Request) -> web.Response:
        if not request.app.get(REMOTE_APP):
            return web.json_response({"remote": False, "paired": True})
        device = request.get(PHONE_DEVICE)
        return web.json_response({"remote": True, "paired": device is not None, "device": device})

    async def _get_remote(self, _request: web.Request) -> web.Response:
        if self._remote_runner is not None:
            # The PC may have a new address since phone access was turned on (DHCP, other Wi-Fi).
            self.remote_hosts = set(lan_addresses())
        return web.json_response(self._remote_info())

    async def _enable_remote(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        enabled = payload.get("enabled") if isinstance(payload, dict) else None
        if not isinstance(enabled, bool):
            return web.json_response({"error": "'enabled' must be true or false."}, status=400)
        try:
            self.remote.set_enabled(enabled)
        except OSError as error:
            return web.json_response({"error": f"Could not save phone access: {error}"}, status=500)
        if enabled:
            await self._start_remote()
        else:
            self.remote_error = None
            await self._stop_remote()
        await self._broadcast_state()
        return web.json_response(self._remote_info())

    async def _new_remote_code(self, _request: web.Request) -> web.Response:
        if not self.remote.enabled:
            return web.json_response({"error": "Turn phone access on first."}, status=409)
        self.remote.new_code()
        return web.json_response(self._remote_info())

    async def _revoke_remote(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        device_id = payload.get("id") if isinstance(payload, dict) else None
        if not isinstance(device_id, str):
            return web.json_response({"error": "Device identifier is missing."}, status=400)
        try:
            removed = self.remote.revoke(device_id)
        except OSError as error:
            return web.json_response({"error": f"Could not save phone access: {error}"}, status=500)
        if not removed:
            return web.json_response({"error": "This phone is not paired."}, status=404)
        await self._close_remote_sockets(device_id)
        await self._broadcast_state()
        return web.json_response(self._remote_info())

    async def _pair_remote(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        code = payload.get("code") if isinstance(payload, dict) else None
        try:
            token = self.remote.pair(code, request.headers.get("User-Agent"))
        except OSError as error:
            return web.json_response({"error": f"Could not save the pairing: {error}"}, status=500)
        if token is None:
            return web.json_response(
                {"error": "Wrong or expired code. Show a new code on the PC and try again."}, status=403
            )
        response = web.json_response({"paired": True})
        response.set_cookie(
            COOKIE_NAME, token, max_age=COOKIE_MAX_AGE, httponly=True, samesite="Strict", path="/"
        )
        await self._broadcast_state()
        return response

    async def _serve_file(self, request: web.Request) -> web.StreamResponse:
        requested = request.match_info.get("path", "")
        candidate = (WEB_DIST / requested).resolve()
        try:
            candidate.relative_to(WEB_DIST.resolve())
        except ValueError:
            raise web.HTTPNotFound()
        if candidate.is_file():
            return web.FileResponse(candidate)
        if "." not in Path(requested).name:
            return web.FileResponse(WEB_DIST / "index.html")
        raise web.HTTPNotFound()

    async def _get_layout(self, _request: web.Request) -> web.Response:
        try:
            layout = load_card_layout(self.layout_path)
        except (OSError, ValueError) as error:
            return web.json_response({"error": str(error)}, status=500)
        return web.json_response({"layout": layout})

    async def _save_layout(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        layout = payload.get("layout") if isinstance(payload, dict) else None
        valid_cards = set(DEFAULT_CARD_LAYOUT)
        if (
            not isinstance(layout, list)
            or any(not isinstance(card, str) or card not in valid_cards for card in layout)
            or len(layout) != len(set(layout))
        ):
            return web.json_response({"error": "Layout contains unknown or duplicate cards."}, status=400)
        try:
            save_card_layout(self.layout_path, layout)
        except OSError as error:
            return web.json_response({"error": f"Could not save layout: {error}"}, status=500)
        return web.json_response({"layout": layout})

    def _grid_view(self, request: web.Request) -> tuple[str, Path] | None:
        """?view=ship (the default) or ?view=foot: which dashboard view, and its file."""
        view = request.query.get("view", "ship")
        if view not in GRID_VIEWS:
            return None
        return view, (self.foot_grid_path if view == "foot" else self.grid_path)

    async def _get_grid(self, request: web.Request) -> web.Response:
        found = self._grid_view(request)
        if found is None:
            return web.json_response({"error": "Unknown dashboard view."}, status=400)
        view, path = found
        try:
            grid = load_grid_layout(path, allowed_cards(view))
        except (OSError, ValueError) as error:
            return web.json_response({"error": str(error)}, status=500)
        return web.json_response({"grid": grid})

    async def _save_grid(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        if not isinstance(payload, dict):
            return web.json_response({"error": "Grid payload is invalid."}, status=400)
        found = self._grid_view(request)
        if found is None:
            return web.json_response({"error": "Unknown dashboard view."}, status=400)
        view, path = found
        try:
            grid = save_grid_layout(path, payload.get("grid"), allowed_cards(view))
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save grid: {error}"}, status=500)
        await self._bump_revision("grid", request)
        return web.json_response({"grid": grid})

    async def _set_dashboard_views(self, request: web.Request) -> web.Response:
        return await self._set_auto_switch(request, "dashboard")

    async def _set_cockpit_auto(self, request: web.Request) -> web.Response:
        return await self._set_auto_switch(request, "cockpit")

    async def _set_auto_switch(self, request: web.Request, which: str) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        enabled = payload.get("autoSwitch") if isinstance(payload, dict) else None
        if not isinstance(enabled, bool):
            return web.json_response({"error": "'autoSwitch' must be true or false."}, status=400)
        path = self.dashboard_views_path if which == "dashboard" else self.cockpit_auto_path
        try:
            await asyncio.to_thread(save_auto_switch, path, enabled)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        if which == "dashboard":
            self.dashboard_auto_switch = enabled
        else:
            self.cockpit_auto_switch = enabled
        await self._broadcast_state()
        return web.json_response({"autoSwitch": enabled})

    async def _set_animations(self, request: web.Request) -> web.Response:
        """PC only: SETTINGS → ANIMATIONS, for every window and the phone."""
        payload = await self._json_object(request)
        enabled = payload.get("enabled") if payload is not None else None
        if not isinstance(enabled, bool):
            return web.json_response({"error": "'enabled' must be true or false."}, status=400)
        try:
            await asyncio.to_thread(save_animations, self.animations_path, enabled)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        self.animations = enabled
        await self._broadcast_state()
        return web.json_response({"enabled": enabled})

    def _keep_welcome_pending(self) -> None:
        """A new player's WELCOME stays until closed: written now, before this run adds other
        settings that would make the next start take this PC for an older install."""
        if self.welcome_done or self.welcome_path.exists():
            return
        try:
            save_welcome_done(self.welcome_path, False)
        except OSError as error:
            print(f"Could not save the welcome screen setting: {error}", flush=True)

    async def _set_welcome(self, request: web.Request) -> web.Response:
        """PC only: the WELCOME screen was closed (done) or is asked for again from SETTINGS."""
        payload = await self._json_object(request)
        done = payload.get("done") if payload is not None else None
        if not isinstance(done, bool):
            return web.json_response({"error": "'done' must be true or false."}, status=400)
        try:
            await asyncio.to_thread(save_welcome_done, self.welcome_path, done)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        self.welcome_done = done
        await self._broadcast_state()
        return web.json_response({"done": done})

    async def _clear_injury(self, request: web.Request) -> web.Response:
        """PC only: the ✕ of ON FOOT STATUS (treated: the game does not say it). Kept for this run."""
        payload = await self._json_object(request)
        part = payload.get("part") if payload is not None else None
        if not isinstance(part, str) or part not in BODY_PARTS.values():
            return web.json_response({"error": "'part' must be a part of the body."}, status=400)
        for injury in self.injuries:
            if injury["part"] == part:
                self.injuries_cleared[part] = max(injury["at"], self.injuries_cleared.get(part, ""))
        await self._broadcast_state()
        return web.json_response({"ok": True})

    async def _set_app_theme(self, request: web.Request) -> web.Response:
        """PC only (not routed on the phone's server): the whole app's theme, for every window."""
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        theme = payload.get("theme") if isinstance(payload, dict) else None
        if theme not in APP_THEMES:
            return web.json_response({"error": "Unknown app theme."}, status=400)
        try:
            await asyncio.to_thread(save_app_theme, self.app_theme_path, theme)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        self.app_theme = theme
        await self._broadcast_state()
        return web.json_response({"theme": theme})

    def _telemetry_schema_state(self) -> dict[str, Any] | None:
        """{source, newFields, unseen} from the last connection; None before the first one."""
        if self.telemetry_schema is None:
            return None
        fields = [field for field in self.telemetry_schema.get("newFields", []) if isinstance(field, str)]
        return {
            "source": self.telemetry_schema.get("source"),
            "newFields": fields,
            "unseen": [field for field in fields if field not in self.seen_fields],
        }

    # --- LOGBOOK -----------------------------------------------------------------------------

    def _after_log_poll(self, reader: GameLogReader) -> None:
        """On the Game.log watcher's thread, after each read."""
        injuries = reader.injuries()
        if injuries != self._injuries_sent:
            self._injuries_sent = injuries
            self.messages.put(("injuries", injuries))
        self._logbook_poll(reader)

    def _logbook_poll(self, reader: GameLogReader) -> None:
        """On the Game.log watcher's thread: the session being played, and a new one noticed."""
        if reader.logs_seen != self._logbook_logs_seen:
            self._logbook_logs_seen = reader.logs_seen
            if self.logbook_importer is not None:
                self.logbook_importer.rescan()  # the session before is in logbackups now
        if reader.session is not None and reader.branch is not None:
            self.logbook.update_live(reader.session.entry(reader.branch, finished=False))

    async def _get_logbook(self, _request: web.Request) -> web.Response:
        """Every session, newest first, with the player's notes (PC and phone), and the names the
        game shows for the ships and items in it (from the followed Game.log's branch, when already
        read)."""
        view = await asyncio.to_thread(self.logbook.view)
        log = self.game_log.path
        table = self.item_names(log.parent) if log is not None else None
        names: dict[str, str] = {}
        if table:
            for session in view["sessions"]:
                classes = [
                    *session.get("ships", []),
                    *(lost.get("ship") for lost in session.get("lost", [])),
                    *(buy.get("item") for buy in session.get("purchases", [])),
                ]
                for raw in classes:
                    if isinstance(raw, str) and raw not in names and (found := item_name(table, raw)):
                        names[raw] = found["name"]
        return web.json_response({**view, "names": names})

    async def _set_logbook_note(self, request: web.Request) -> web.Response:
        """PC only: the player's own note on a session; empty text removes it."""
        payload = await self._json_object(request)
        if payload is None or not isinstance(payload.get("id"), str) or not isinstance(payload.get("text"), str):
            return web.json_response({"error": "Expected {id, text}."}, status=400)
        if len(payload["text"]) > MAX_NOTE:
            return web.json_response({"error": f"A note holds at most {MAX_NOTE} characters."}, status=400)
        try:
            await asyncio.to_thread(self.logbook.set_note, payload["id"], payload["text"])
        except KeyError:
            return web.json_response({"error": "No such session."}, status=404)
        except OSError as error:
            return web.json_response({"error": f"Could not save the note: {error}"}, status=500)
        return web.json_response({"ok": True})

    def _diagnostic_summary(self) -> dict[str, Any]:
        """What a bug report needs to know about the app now: never a telemetry value, a phone's
        name or the player's layouts (diagnostics.py scrubs the rest)."""
        log = self.game_log.path
        missions = self.missions.get("missions") if isinstance(self.missions, dict) else None
        return {
            "app": {"version": self.updates.version, "update": self.updates.snapshot()},
            "connection": {
                "address": self.current_address,
                "active": self.connection is not None,
                "status": self.status_text,
                "frames": self.frame_count,
                "log": self.log_writer.is_active,
            },
            # The names of the values the game sends now, not what they hold.
            "telemetryFields": sorted(self.latest_values),
            "telemetrySchema": self._telemetry_schema_state(),
            "game": {
                **self._game_folder_view(),
                "followedLog": str(log) if log is not None else None,
                "missions": len(missions) if isinstance(missions, list) else None,
                "data": game_data_summary(self.game_data_dir),
            },
            "settings": {
                "appTheme": self.app_theme,
                "animations": self.animations,
                "shipImages": self.ship_images.enabled,
                "dashboardAutoSwitch": self.dashboard_auto_switch,
                "cockpitAutoSwitch": self.cockpit_auto_switch,
                "detachedTabs": self.windows.open_tabs(),
                "fullscreenWindows": self.windows.fullscreen_windows(),
                "huds": len(self.huds["huds"]),
                "hudsShown": self.hud_windows.open_ids(),
            },
            "phone": {
                "enabled": self.remote.enabled,
                "listening": self._remote_runner is not None,
                "paired": len(self.remote.devices),
                "connected": len(set(self.remote_sockets.values())),
                "error": self.remote_error,
            },
        }

    async def _save_diagnostic(self, _request: web.Request) -> web.Response:
        """PC only: SETTINGS → BUG REPORT writes the diagnostic zip and shows it in Explorer."""
        try:
            summary = await asyncio.to_thread(self._diagnostic_summary)
            path = await asyncio.to_thread(write_diagnostic, summary, self.logs_dir, self.diagnostics_dir)
        except OSError as error:
            return web.json_response({"error": f"Could not write the file: {error}"}, status=500)
        try:
            self.reveal_file(path)
        except OSError:
            pass  # the file is there; its name is shown in SETTINGS
        return web.json_response({"file": path.name})

    async def _see_new_fields(self, request: web.Request) -> web.Response:
        """PC only: OK on the NEW TELEMETRY notice. Only values still new are kept, so a value the
        app learns later drops out, and one the game drops and adds again is shown again."""
        state = self._telemetry_schema_state()
        seen = set(state["newFields"]) if state else set()
        try:
            await asyncio.to_thread(save_seen_fields, self.seen_fields_path, seen)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        self.seen_fields = seen
        await self._broadcast_state()
        return web.json_response({"seen": sorted(seen)})

    # --- per-ship profiles -------------------------------------------------------------------

    def _profiles(self, kind: str) -> dict[str, Any]:
        return load_profiles(self.controls_path, validate_controls, DEFAULT_CONTROLS)

    def _profile_view(self, kind: str, profiles: dict[str, Any], name: str) -> dict[str, Any]:
        return {
            kind: get_profile(profiles, name),
            "profile": name,
            "active": active_profile(profiles, self.ship),
            "ship": self.ship,
            "ships": sorted(profiles["ships"]),
        }

    async def _get_profile(self, kind: str, request: web.Request) -> web.Response:
        try:
            profiles = self._profiles(kind)
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not load {kind}: {error}"}, status=500)
        name = active_profile(profiles, self.ship)
        wanted = request.query.get("profile")
        # A phone always gets the profile in use; only the PC editor picks another one.
        if wanted and not request.app.get(REMOTE_APP):
            if get_profile(profiles, wanted) is None:
                return web.json_response({"error": "This ship has no profile."}, status=404)
            name = wanted
        return web.json_response(self._profile_view(kind, profiles, name))

    async def _save_profile(self, kind: str, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        if not isinstance(payload, dict) or kind not in payload:
            return web.json_response({"error": f"{kind.capitalize()} payload is invalid."}, status=400)
        name = payload.get("profile", DEFAULT_PROFILE)
        try:
            profiles = save_profile(self.controls_path, validate_controls, DEFAULT_CONTROLS, name, payload[kind])
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save {kind}: {error}"}, status=500)
        self._apply_profiles()
        await self._bump_revision(kind, request)
        shown = name if get_profile(profiles, name) is not None else active_profile(profiles, self.ship)
        return web.json_response(self._profile_view(kind, profiles, shown))

    def _apply_profiles(self) -> set[str]:
        """Use the profiles of the current ship; returns the kinds whose profile changed."""
        changed = set()
        try:
            controls = active_profile(self._profiles("controls"), self.ship)
        except (OSError, ValueError):
            controls = DEFAULT_PROFILE
        if controls != self.active_profiles["controls"]:
            self.active_profiles["controls"] = controls
            changed.add("controls")
        return changed

    def _on_ship(self, class_name: object) -> None:
        key = ship_key(class_name)
        if key is None or key == self.ship:
            return
        self.ship = key
        for kind in self._apply_profiles():
            self.revisions[kind] = {"n": self.revisions[kind]["n"] + 1, "by": None}

    async def _get_keybinds(self, request: web.Request) -> web.Response:
        """The player's Star Citizen keybinds (read only), for the cockpit editor on the PC."""
        branch = request.query.get("branch")
        folders = await asyncio.to_thread(self._find_game_folders)
        return web.json_response(await asyncio.to_thread(load_keybinds, branch, folders, self.game_data_dir))

    async def _get_controls(self, request: web.Request) -> web.Response:
        return await self._get_profile("controls", request)

    async def _save_controls(self, request: web.Request) -> web.Response:
        return await self._save_profile("controls", request)

    async def _press_control(self, request: web.Request) -> web.Response:
        """Press the key saved for a button, or for one of its zones ("action").

        Only saved keys can be sent, never arbitrary ones, and a press sends one key: the zone's.
        """
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        button_id = payload.get("buttonId") if isinstance(payload, dict) else None
        if not isinstance(button_id, str):
            return web.json_response({"error": "Button identifier is missing."}, status=400)
        action_id = payload.get("action", MAIN_ACTION)
        if not isinstance(action_id, str):
            return web.json_response({"error": "Zone identifier is invalid."}, status=400)
        try:
            profiles = self._profiles("controls")
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not load cockpit panels: {error}"}, status=500)
        in_use = active_profile(profiles, self.ship)
        if payload.get("profile", in_use) != in_use:
            return web.json_response(
                {"error": "You changed ship: these panels are not the ones in use. Reload the cockpit."},
                status=409,
            )
        button = find_button(get_profile(profiles, in_use), button_id)
        if button is None:
            return web.json_response({"error": "This button no longer exists. Save the panel first."}, status=404)
        if button["type"] == "display":
            return web.json_response({"error": "This is a display: it has no key to press."}, status=400)
        if button["type"] == "decor":
            return web.json_response({"error": "This is a decoration: it has no key to press."}, status=400)
        # A phone tap cannot bring the game forward and must never type into another app.
        from_phone = bool(request.app.get(REMOTE_APP))
        if action_id != MAIN_ACTION:
            return await self._press_zone(button, action_id, from_phone)
        if button["press"] == "sequence":
            return await self._run_sequence(button, from_phone)
        if self.macro is not None:
            return web.json_response({"error": "A sequence is running. Press it again to stop it."}, status=409)
        return await self._press_target(button, from_phone, {"pressed": button_id}, "button")

    async def _press_zone(self, button: dict[str, Any], action_id: str, from_phone: bool) -> web.Response:
        """One zone of a widget: its own key, tapped or held, and nothing else."""
        action = find_action(button, action_id)
        if action is None:
            return web.json_response({"error": "This zone no longer exists. Save the panel first."}, status=404)
        if self.macro is not None:
            return web.json_response({"error": "A sequence is running. Press it again to stop it."}, status=409)
        return await self._press_target(action, from_phone, {"pressed": button["id"], "action": action_id}, "zone")

    def _actions_live(self) -> bool:
        """The game is streaming: an action can be sent now."""
        return self.connection is not None and self.frame_count > 0

    async def _press_target(self, target: dict[str, Any], from_phone: bool, reply: dict[str, Any], what: str) -> web.Response:
        """One press of a widget or a zone: its in-game action when it has one and the game takes it,
        else its key. Exactly one of the two, once."""
        hold_ms = target["holdMs"] if target["press"] == "hold" else None
        action = target.get("gameAction")
        result: ActionResult | None = None
        if action is not None and self._actions_live():
            result = await asyncio.to_thread(self.game_actions.trigger, action, hold_ms)
            if result.ok:
                return web.json_response({**reply, "via": "game"})
            if result.status not in KEY_FALLBACK:
                return web.json_response({"error": result.message, "status": result.status}, status=409)
        key = target["key"]
        if key is None:
            if action is not None:
                problem = result.message if result is not None else "The game is not connected: connect first."
                return web.json_response({"error": problem}, status=409)
            return web.json_response({"error": f"No key is bound to this {what}."}, status=400)
        try:
            await self._press_key(key, hold_ms, from_phone)
        except GameInputError as error:
            return web.json_response({"error": str(error)}, status=409)
        return web.json_response({**reply, "via": "key"})

    async def _press_key(self, key: dict[str, Any], hold_ms: int | None, require_foreground: bool) -> None:
        await asyncio.to_thread(
            self._sender().press,
            key["code"],
            ctrl=key["ctrl"],
            shift=key["shift"],
            alt=key["alt"],
            hold_ms=hold_ms,
            require_foreground=require_foreground,
            right_ctrl=key.get("rightCtrl", False),
            right_shift=key.get("rightShift", False),
            right_alt=key.get("rightAlt", False),
        )

    async def _run_sequence(self, button: dict[str, Any], from_phone: bool) -> web.Response:
        """Press each step in turn. Only the first step from the PC may bring the game forward:
        if the player switches away meanwhile, the sequence stops instead of typing elsewhere."""
        if self.macro is not None:
            if self.macro["buttonId"] == button["id"] and self._macro_cancel is not None:
                if time.monotonic() - self._macro_started < self.macro_stop_grace:
                    return web.json_response({"ignored": button["id"]})
                self._macro_cancel.set()
                return web.json_response({"stopping": button["id"]})
            return web.json_response({"error": "Another sequence is running. Press it again to stop it."}, status=409)
        steps = button["steps"]
        cancel = asyncio.Event()
        self._macro_cancel = cancel
        self._macro_started = time.monotonic()
        self.macro = {"buttonId": button["id"], "step": 0, "steps": len(steps)}
        try:
            for index, step in enumerate(steps):
                if cancel.is_set():
                    return web.json_response({"stopped": button["id"], "step": index})
                self.macro = {**self.macro, "step": index + 1}
                await self._broadcast_state()
                try:
                    await self._press_step(step, require_foreground=from_phone or index > 0)
                except GameInputError as error:
                    return web.json_response(
                        {"error": f"Stopped at step {index + 1} of {len(steps)}: {error}", "step": index + 1},
                        status=409,
                    )
                if step["delayMs"] and index < len(steps) - 1:
                    try:
                        await asyncio.wait_for(cancel.wait(), step["delayMs"] / 1000)
                    except asyncio.TimeoutError:
                        pass
            if cancel.is_set():
                return web.json_response({"stopped": button["id"], "step": len(steps)})
            return web.json_response({"pressed": button["id"], "steps": len(steps)})
        finally:
            self.macro = None
            self._macro_cancel = None
            await self._broadcast_state()

    async def _press_step(self, step: dict[str, Any], require_foreground: bool) -> None:
        """Another press at the same moment (e.g. from the phone) gets a short while to finish first."""
        for attempt in range(MACRO_BUSY_RETRIES):
            try:
                await self._press_key(step["key"], step["holdMs"] if step["press"] == "hold" else None, require_foreground)
                return
            except GameBusyError:
                if attempt == MACRO_BUSY_RETRIES - 1:
                    raise
                await asyncio.sleep(MACRO_BUSY_WAIT_SECONDS)

    async def _bump_revision(self, key: str, request: web.Request) -> None:
        client = request.headers.get("X-Client-Id", "")
        self.revisions[key] = {
            "n": self.revisions[key]["n"] + 1,
            "by": client if CLIENT_ID_PATTERN.match(client) else None,
        }
        await self._broadcast_state()

    async def _window_tab(self, request: web.Request) -> str | web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        tab = payload.get("tab") if isinstance(payload, dict) else None
        if not isinstance(tab, str) or tab not in TAB_TITLES:
            return web.json_response({"error": "Unknown tab."}, status=400)
        return tab

    async def _open_window(self, request: web.Request) -> web.Response:
        tab = await self._window_tab(request)
        if isinstance(tab, web.Response):
            return tab
        if not self.windows.available:
            return web.json_response({"error": "Separate windows are only available in the desktop app."}, status=409)
        try:
            await asyncio.to_thread(self.windows.open, tab)
        except Exception as error:  # noqa: BLE001 - report any window failure to the user
            return web.json_response({"error": f"Could not open the window: {error}"}, status=500)
        return web.json_response({"detached": self.windows.open_tabs()})

    async def _close_window(self, request: web.Request) -> web.Response:
        tab = await self._window_tab(request)
        if isinstance(tab, web.Response):
            return tab
        await asyncio.to_thread(self.windows.close, tab)
        return web.json_response({"closed": tab})

    async def _set_window_fullscreen(self, request: web.Request) -> web.Response:
        """{window: "main" or a tab, on: bool}: the real Windows full screen (F11 in the page)."""
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        window = payload.get("window") if isinstance(payload, dict) else None
        on = payload.get("on") if isinstance(payload, dict) else None
        if not isinstance(window, str) or window not in WINDOW_IDS:
            return web.json_response({"error": "Unknown window."}, status=400)
        if not isinstance(on, bool):
            return web.json_response({"error": "'on' must be true or false."}, status=400)
        if not self.windows.available:
            return web.json_response({"error": "Full screen is only available in the desktop app."}, status=409)
        try:
            await asyncio.to_thread(self.windows.set_fullscreen, window, on)
        except LookupError as error:
            return web.json_response({"error": str(error)}, status=409)
        except Exception as error:  # noqa: BLE001 - report any window failure to the user
            return web.json_response({"error": f"Could not change full screen: {error}"}, status=500)
        return web.json_response({"fullscreen": self.windows.fullscreen_windows()})

    async def _get_huds(self, _request: web.Request) -> web.Response:
        """PC only: the HUDs, for SETTINGS and for each HUD window's own page."""
        return web.json_response(self.huds)  # replaced whole on each save, never changed in place

    async def _huds_changed(self, request: web.Request) -> web.Response:
        """After a save: open and close the HUD windows to match, tell the other windows."""
        error_text = None
        try:
            await asyncio.to_thread(self.hud_windows.sync, self.huds["huds"])
        except Exception as error:  # noqa: BLE001 - report any window failure to the player
            error_text = f"Saved, but a HUD window could not open: {error}"
        await self._bump_revision("huds", request)
        if error_text:
            return web.json_response({"error": error_text}, status=500)
        return web.json_response(self.huds)

    async def _save_huds(self, request: web.Request) -> web.Response:
        """PC only: the whole HUD list {huds} (new, duplicated, deleted ones); spots stay as they are."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "Invalid JSON body."}, status=400)

        def save() -> None:
            with self._huds_lock:
                self.huds = save_huds(self.huds_path, keep_places(self.huds, payload))

        try:
            await asyncio.to_thread(save)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save the HUDs: {error}"}, status=500)
        return await self._huds_changed(request)

    async def _export_hud(self, request: web.Request) -> web.Response:
        """PC only: {id}: write that saved HUD, with its pictures, to config/saves/huds."""
        payload = await self._json_object(request)
        hud_id = payload.get("id") if payload is not None else None
        hud = next((item for item in self.huds["huds"] if item["id"] == hud_id), None)
        if hud is None:
            return web.json_response({"error": "There is no such HUD."}, status=404)
        try:
            path = await asyncio.to_thread(export_hud, hud, self.cockpit_images, self.hud_export_dir)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not export the HUD: {error}"}, status=500)
        self.last_hud_export = path
        try:
            shown = str(path.relative_to(DATA_ROOT))
        except ValueError:
            shown = str(path)
        return web.json_response({"file": shown})

    async def _show_hud_file(self, _request: web.Request) -> web.Response:
        """SHOW FILE: the last exported HUD file in Explorer. Never a path from the request."""
        path = self.last_hud_export
        if path is None or not path.is_file():
            return web.json_response({"error": "Export a HUD first."}, status=404)
        try:
            self.reveal_file(path)
        except OSError as error:
            return web.json_response({"error": f"Could not open the folder: {error}"}, status=500)
        return web.json_response({"ok": True})

    async def _import_hud(self, request: web.Request) -> web.Response:
        """PC only: {pack}: the HUD of a HUD file, checked, with new identifiers, added hidden."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "This file is not a Citizen Telemetry HUD."}, status=400)

        def add() -> None:
            hud = import_hud(payload.get("pack"), self.cockpit_images)
            with self._huds_lock:
                self.huds = save_huds(self.huds_path, add_hud(self.huds, hud))

        try:
            await asyncio.to_thread(add)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not import the HUD: {error}"}, status=500)
        return await self._huds_changed(request)

    async def _set_hud_shown(self, request: web.Request) -> web.Response:
        """PC only: {id, shown}: open or close one HUD window, and remember it."""
        payload = await self._json_object(request)
        hud_id = payload.get("id") if payload is not None else None
        shown = payload.get("shown") if payload is not None else None
        if not isinstance(hud_id, str) or not isinstance(shown, bool):
            return web.json_response({"error": "Give a HUD 'id' and 'shown' true or false."}, status=400)
        try:
            await asyncio.to_thread(self._save_hud_shown, hud_id, shown)
        except LookupError as error:
            return web.json_response({"error": str(error)}, status=404)
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not save the HUDs: {error}"}, status=500)
        return await self._huds_changed(request)

    async def _move_huds(self, request: web.Request) -> web.Response:
        """PC only: {on}: MOVE HUDS. While on, the HUD windows take the mouse and can be dragged;
        turning it off saves where they were left."""
        payload = await self._json_object(request)
        on = payload.get("on") if payload is not None else None
        if not isinstance(on, bool):
            return web.json_response({"error": "'on' must be true or false."}, status=400)
        places = await asyncio.to_thread(self.hud_windows.set_moving, on)
        if places:
            try:
                await asyncio.to_thread(self._keep_hud_places, places)
            except (OSError, ValueError) as error:
                return web.json_response({"error": f"Could not save where the HUDs are: {error}"}, status=500)
        await self._broadcast_state()
        return web.json_response({"moving": on})

    async def _size_hud(self, request: web.Request) -> web.Response:
        """PC only: {id, width, height, save}: a HUD window's corner dragged during MOVE HUDS. The
        window follows at once; `save` (the drag ended) keeps the size in huds.json."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        hud_id, width, height, save = (payload.get(key) for key in ("id", "width", "height", "save"))
        if not isinstance(hud_id, str) or not isinstance(save, bool):
            return web.json_response({"error": "Give a HUD 'id', its 'width' and 'height', and 'save'."}, status=400)
        try:
            set_hud_size(self.huds, hud_id, width, height)  # checks before the window changes
        except LookupError as error:
            return web.json_response({"error": str(error)}, status=404)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        assert isinstance(width, int) and isinstance(height, int)
        await asyncio.to_thread(self.hud_windows.resize, hud_id, (width, height))
        if not save:
            return web.json_response({"width": width, "height": height})

        def keep() -> None:
            with self._huds_lock:
                self.huds = save_huds(self.huds_path, set_hud_size(self.huds, hud_id, width, height))

        try:
            await asyncio.to_thread(keep)
        except (LookupError, ValueError, OSError) as error:
            return web.json_response({"error": f"Could not save the HUD size: {error}"}, status=500)
        return await self._huds_changed(request)

    async def _set_huds_off(self, request: web.Request) -> web.Response:
        """PC only: {off}: hide every HUD for now, or show them again (the HUD key does the same)."""
        payload = await self._json_object(request)
        off = payload.get("off") if payload is not None else None
        if not isinstance(off, bool):
            return web.json_response({"error": "'off' must be true or false."}, status=400)
        self.hud_windows.set_off(off)
        await self._broadcast_state()
        return web.json_response({"off": off})

    async def _set_hud_toggle_key(self, request: web.Request) -> web.Response:
        """PC only: {key}: the key that hides and shows every HUD (null: none)."""
        payload = await self._json_object(request)
        if payload is None or "key" not in payload:
            return web.json_response({"error": "Give a 'key' (or null)."}, status=400)
        try:
            key = await asyncio.to_thread(save_hotkey, self.hud_hotkey_path, payload["key"])
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save the HUD key: {error}"}, status=500)
        await asyncio.to_thread(self.hud_hotkey.set_key, key)
        await self._broadcast_state()
        return web.json_response(self.hud_hotkey.state())

    def _save_hud_shown(self, hud_id: str, shown: bool) -> None:
        with self._huds_lock:
            self.huds = save_huds(self.huds_path, set_shown(self.huds, hud_id, shown))

    def _keep_hud_places(self, places: dict[str, Place]) -> None:
        """Save the spots the player dragged the HUDs to (any thread)."""
        with self._huds_lock:
            self.huds = save_huds(self.huds_path, set_places(self.huds, places))

    def _broadcast_soon(self) -> None:
        """Called from window threads: schedule a state broadcast on the server loop."""
        loop = self.loop
        if loop is None or loop.is_closed():
            return
        try:
            loop.call_soon_threadsafe(lambda: asyncio.ensure_future(self._broadcast_state()))
        except RuntimeError:
            pass  # loop shutting down

    def _sender(self) -> GameKeySender:
        if self.key_sender is None:
            self.key_sender = GameKeySender()
        return self.key_sender

    async def _get_ship_image(self, request: web.Request) -> web.Response:
        found = await self.ship_images.image_for(request.match_info.get("name"))
        if found is None:
            return web.json_response({"error": "No image for this ship."}, status=404)
        data, content_type = found
        return web.Response(body=data, content_type=content_type, headers={"Cache-Control": "private, max-age=86400"})

    async def _get_my_voices(self, _request: web.Request) -> web.Response:
        lines = await asyncio.to_thread(list_lines, self.my_voices_dir)
        return web.json_response({"lines": lines}, headers={"Cache-Control": "no-store"})

    async def _get_my_voice(self, request: web.Request) -> web.Response:
        data = await asyncio.to_thread(read_line, self.my_voices_dir, request.match_info.get("name"))
        if data is None:
            return web.json_response({"error": "No such line."}, status=404)
        # The tool may write a line again under the same name: never keep an old copy.
        return web.Response(body=data, content_type="audio/ogg", headers={"Cache-Control": "no-cache"})

    async def _get_cockpit_image(self, request: web.Request) -> web.Response:
        found = await asyncio.to_thread(self.cockpit_images.read, request.match_info.get("name"))
        if found is None:
            return web.json_response({"error": "No such picture."}, status=404)
        data, content_type = found
        # Names are content hashes: a name always means the same picture.
        return web.Response(body=data, content_type=content_type, headers={"Cache-Control": "private, max-age=31536000, immutable"})

    async def _add_cockpit_image(self, request: web.Request) -> web.Response:
        """Store a picture sent as base64 JSON ({"data": ...}); the answer gives its name."""
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        encoded = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(encoded, str):
            return web.json_response({"error": "'data' must be the picture in base64."}, status=400)
        try:
            data = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError):
            return web.json_response({"error": "'data' must be the picture in base64."}, status=400)
        try:
            name = await asyncio.to_thread(self.cockpit_images.save, data)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save the picture: {error}"}, status=500)
        return web.json_response({"name": name})

    async def _set_ship_images(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        enabled = payload.get("enabled") if isinstance(payload, dict) else None
        if not isinstance(enabled, bool):
            return web.json_response({"error": "'enabled' must be true or false."}, status=400)
        try:
            self.ship_images.set_enabled(enabled)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        await self._broadcast_state()
        return web.json_response({"enabled": enabled})

    def _keep_task(self, coroutine: Any) -> None:
        """Run in the background, holding a reference (the loop only keeps weak ones)."""
        task = asyncio.create_task(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _set_updates(self, request: web.Request) -> web.Response:
        """SETTINGS → CHECK FOR UPDATES on or off."""
        payload = await self._json_object(request)
        enabled = payload.get("enabled") if payload is not None else None
        if not isinstance(enabled, bool):
            return web.json_response({"error": "'enabled' must be true or false."}, status=400)
        try:
            await asyncio.to_thread(self.updates.set_enabled, enabled)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        if enabled:
            self._keep_task(self.updates.check())
        await self._broadcast_state()
        return web.json_response(self.updates.snapshot())

    async def _check_updates(self, _request: web.Request) -> web.Response:
        """SETTINGS → CHECK NOW (even with the automatic check off); the state follows its progress."""
        self._keep_task(self.updates.check(force=True))
        return web.json_response(self.updates.snapshot())

    async def _install_update(self, _request: web.Request) -> web.Response:
        """INSTALL & RESTART: start the new .exe, then close this app so it can swap the files."""
        try:
            await asyncio.to_thread(self.updates.start_install)
        except (RuntimeError, OSError) as error:
            return web.json_response({"error": str(error)}, status=409)
        # Let the answer reach the page first.
        asyncio.get_running_loop().call_later(0.5, lambda: threading.Thread(target=self.windows.quit, daemon=True).start())
        return web.json_response({"installing": self.updates.latest})

    async def _get_ship_images_cache(self, _request: web.Request) -> web.Response:
        return web.json_response(await asyncio.to_thread(self.ship_images.cache_info))

    async def _clear_ship_images_cache(self, _request: web.Request) -> web.Response:
        """SETTINGS → CLEAR CACHE: the FleetYards pictures and model list only, never the player's data."""
        try:
            freed = await asyncio.to_thread(self.ship_images.clear_cache)
        except OSError as error:
            return web.json_response({"error": f"Could not clear the cache: {error}"}, status=500)
        await self._broadcast_state()
        return web.json_response({"freed": freed, **await asyncio.to_thread(self.ship_images.cache_info)})

    async def _get_game_data(self, _request: web.Request) -> web.Response:
        """SETTINGS → GAME DATA: what was read from the game's files, per branch."""
        return web.json_response({"branches": await asyncio.to_thread(game_data_summary, self.game_data_dir)})

    async def _reload_game_data(self, _request: web.Request) -> web.Response:
        """SETTINGS → RELOAD GAME DATA: read the default keys, mission briefs, item names and ship specs from Data.p4k again."""
        if self._reloading_game_data:
            return web.json_response({"error": "Already reading the game data."}, status=409)
        self._reloading_game_data = True
        try:
            folders = await asyncio.to_thread(self._find_game_folders)
            tables = {"missions": self.mission_texts, "names": self.item_names, "specs": self.ship_specs}
            results = await asyncio.to_thread(reload_game_data, folders, self.game_data_dir, tables)
        finally:
            self._reloading_game_data = False
        if not results:
            return web.json_response({"error": "Star Citizen was not found."}, status=404)
        return web.json_response({"branches": results})

    def _telemetry_passphrase(self) -> str | None:
        """The passphrase to send: the one typed in SETTINGS, else the game's profile's. Runs on the connection's thread."""
        typed = load_typed_passphrase(self.passphrase_path)
        if typed is not None:
            self.passphrase_source = {"source": "typed", "branch": None}
            return typed
        found = game_passphrase(self.game_log.path, self._find_game_folders())
        if found is None:
            self.passphrase_source = {"source": None, "branch": None}
            return None
        passphrase, branch = found
        self.passphrase_source = {"source": "game", "branch": branch}
        return passphrase

    async def _get_telemetry_passphrase(self, _request: web.Request) -> web.Response:
        """PC only: where the passphrase comes from ({source: typed|game|null, branch}), never the passphrase."""
        await asyncio.to_thread(self._telemetry_passphrase)
        return web.json_response(self.passphrase_source)

    async def _set_telemetry_passphrase(self, request: web.Request) -> web.Response:
        """PC only: SETTINGS → TELEMETRY, a passphrase typed by hand ({passphrase: str|null}; null: the game's)."""
        payload = await self._json_object(request)
        if payload is None or "passphrase" not in payload:
            return web.json_response({"error": "'passphrase' is missing."}, status=400)
        raw = payload["passphrase"]
        if raw is not None and not isinstance(raw, str):
            return web.json_response({"error": "'passphrase' must be text or null."}, status=400)
        passphrase = raw.strip() if isinstance(raw, str) and raw.strip() else None
        if passphrase is not None and not sendable(passphrase):
            return web.json_response(
                {"error": f"A passphrase is up to {MAX_PASSPHRASE} letters, digits or signs (no accents)."}, status=400
            )
        try:
            await asyncio.to_thread(save_typed_passphrase, self.passphrase_path, passphrase)
        except OSError as error:
            return web.json_response({"error": f"Could not save the passphrase: {error}"}, status=500)
        await asyncio.to_thread(self._telemetry_passphrase)
        return web.json_response(self.passphrase_source)

    async def _list_game_actions(self) -> None:
        await asyncio.to_thread(self.game_actions.refresh)

    async def _get_game_actions(self, _request: web.Request) -> web.Response:
        """PC only: the actions the game lets the cockpit send ({actions|null, problem})."""
        if self.game_actions.view()["actions"] is None and self._actions_live():
            await asyncio.to_thread(self.game_actions.refresh)
        return web.json_response(self.game_actions.view())

    def _connect(self) -> None:
        self._actions_listed = False
        self.game_actions.forget()
        self.latest_values = {}
        self.connected_at = None
        self.frame_count = 0
        self.status_text = f"CONNECTING TO {self.current_address}…"
        self.status_tone = "warning"
        self.connection = TelemetryConnection(
            self.current_address, self.messages, self._telemetry_schema, self._telemetry_passphrase
        )
        self.connection.start()

    def _telemetry_schema(self) -> StreamSchema:
        """The game's own telemetry schema (StarCitizen.exe of the branch played last), else the app's.
        Runs on the connection's thread."""
        return load_stream_schema(game_executables(self.game_log.path, self._find_game_folders()))

    def _scan_game_folders(self) -> list[Path]:
        return game_folders(self.game_folder)

    def _find_game_folders(self) -> list[Path]:
        """Where to look for the game: the fixed list (tests, demo) or the picked folder, then every drive."""
        return self.game_folders if self.game_folders is not None else self._scan_game_folders()

    def _game_folder_view(self) -> dict[str, Any]:
        found = []
        for folder in self._find_game_folders():
            try:
                branches = [branch for branch in BRANCHES if (folder / branch).is_dir()]
            except OSError:
                continue
            if branches:
                found.append({"folder": str(folder), "branches": branches})
        return {"chosen": str(self.game_folder) if self.game_folder else None, "found": found}

    async def _get_game_folder(self, _request: web.Request) -> web.Response:
        """SETTINGS → GAME FOLDER: the picked folder and every install found."""
        return web.json_response(await asyncio.to_thread(self._game_folder_view))

    async def _set_game_folder(self, request: web.Request) -> web.Response:
        """Pick the StarCitizen folder by hand (null: search every drive again)."""
        payload = await self._json_object(request)
        if payload is None or "folder" not in payload:
            return web.json_response({"error": "'folder' is missing."}, status=400)
        raw = payload["folder"]
        if raw is not None and not isinstance(raw, str):
            return web.json_response({"error": "'folder' must be text or null."}, status=400)
        text = (raw or "").strip().strip('"').strip()
        folder: Path | None = None
        if text:
            folder = await asyncio.to_thread(game_root, Path(text))
            if folder is None:
                return web.json_response(
                    {"error": "No Star Citizen install in this folder: pick the StarCitizen folder, the one that holds LIVE."},
                    status=400,
                )
        try:
            await asyncio.to_thread(save_game_folder, self.game_folder_path, folder)
        except OSError as error:
            return web.json_response({"error": f"Could not save the setting: {error}"}, status=500)
        self.game_folder = folder
        self.game_log.rescan()
        return web.json_response(await asyncio.to_thread(self._game_folder_view))

    async def _browse_game_folder(self, _request: web.Request) -> web.Response:
        """BROWSE…: Windows' own folder picker, over the main window; null when cancelled."""
        start = str(self.game_folder) if self.game_folder else ""
        try:
            picked = await asyncio.to_thread(self.windows.choose_folder, start)
        except RuntimeError as error:
            return web.json_response({"error": str(error)}, status=409)
        return web.json_response({"folder": picked})

    async def _get_current_sounds(self, _request: web.Request) -> web.Response:
        try:
            profile = self.current_sounds.load()
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not load sound alerts: {error}"}, status=500)
        return web.json_response({"profile": profile})

    async def _save_current_sounds(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        if not isinstance(payload, dict):
            return web.json_response({"error": "Sound alerts payload is invalid."}, status=400)
        try:
            self.current_sounds.save(payload.get("profile"))
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save sound alerts: {error}"}, status=500)
        await self._bump_revision("sounds", request)
        return web.json_response({"saved": True})

    async def _get_sound_profiles(self, _request: web.Request) -> web.Response:
        try:
            profiles = self.sound_profiles.list_profiles()
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not list sound profiles: {error}"}, status=500)
        return web.json_response({"profiles": profiles})

    async def _save_sound_profile(self, request: web.Request) -> web.Response:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest):
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        if not isinstance(payload, dict) or not isinstance(payload.get("profile"), dict):
            return web.json_response({"error": "Sound profile payload is invalid."}, status=400)
        profile_id = payload.get("id")
        if profile_id is not None and not isinstance(profile_id, str):
            return web.json_response({"error": "Sound profile identifier is invalid."}, status=400)
        try:
            profile = self.sound_profiles.save_profile(payload["profile"], profile_id)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save sound profile: {error}"}, status=500)
        return web.json_response({"profile": profile})

    async def _load_sound_profile(self, request: web.Request) -> web.Response:
        profile_id = request.match_info["profile_id"]
        try:
            profile = self.sound_profiles.load_profile(profile_id)
        except FileNotFoundError:
            return web.json_response({"error": "Sound profile was not found."}, status=404)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not load sound profile: {error}"}, status=500)
        return web.json_response({"profile": profile})

    # --- the player's widget templates ----------------------------------------------------------

    @staticmethod
    async def _json_object(request: web.Request) -> dict[str, Any] | None:
        try:
            payload = await request.json()
        except (json.JSONDecodeError, web.HTTPBadRequest, UnicodeDecodeError):
            return None
        return payload if isinstance(payload, dict) else None

    async def _get_templates(self, _request: web.Request) -> web.Response:
        try:
            templates = await asyncio.to_thread(self.templates.load)
        except (OSError, ValueError) as error:
            return web.json_response({"error": f"Could not load your templates: {error}"}, status=500)
        return web.json_response({"templates": templates})

    async def _save_templates(self, request: web.Request) -> web.Response:
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        try:
            templates = await asyncio.to_thread(self.templates.save, payload.get("templates"))
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not save your templates: {error}"}, status=500)
        return web.json_response({"templates": templates})

    async def _export_templates(self, request: web.Request) -> web.Response:
        """Write a pack with the templates named in "ids" (all when absent) to config/saves/templates."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        ids = payload.get("ids")
        try:
            templates = await asyncio.to_thread(self.templates.load)
            if ids is not None:
                if not isinstance(ids, list):
                    raise ValueError("'ids' must be a list of template identifiers.")
                templates = [template for template in templates if template["id"] in ids]
            path = await asyncio.to_thread(
                export_pack, templates, payload.get("name", "My templates"), self.cockpit_images, self.template_export_dir
            )
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not export your templates: {error}"}, status=500)
        try:
            shown = str(path.relative_to(DATA_ROOT))
        except ValueError:
            shown = str(path)
        return web.json_response({"file": shown, "count": len(templates)})

    async def _import_templates(self, request: web.Request) -> web.Response:
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "This file is not a Citizen Telemetry template pack."}, status=400)
        try:
            existing = await asyncio.to_thread(self.templates.load)
            merged, added = await asyncio.to_thread(import_pack, payload.get("pack"), existing, self.cockpit_images)
            templates = await asyncio.to_thread(self.templates.save, merged)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not import the templates: {error}"}, status=500)
        return web.json_response({"templates": templates, "added": added})

    async def _export_panel(self, request: web.Request) -> web.Response:
        """Write the panel in "panel" (as shown in the editor, saved or not) to config/saves/panels."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "Invalid JSON body."}, status=400)
        try:
            path = await asyncio.to_thread(export_panel, payload.get("panel"), self.cockpit_images, self.panel_export_dir)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not export the panel: {error}"}, status=500)
        self.last_panel_export = path
        try:
            shown = str(path.relative_to(DATA_ROOT))
        except ValueError:
            shown = str(path)
        return web.json_response({"file": shown})

    async def _show_panel_file(self, request: web.Request) -> web.Response:
        """SHOW FILE: the last exported panel file in Explorer. Never a path from the request."""
        path = self.last_panel_export
        if path is None or not path.is_file():
            return web.json_response({"error": "Export the panel first."}, status=404)
        try:
            self.reveal_file(path)
        except OSError as error:
            return web.json_response({"error": f"Could not open the folder: {error}"}, status=500)
        return web.json_response({"ok": True})

    async def _import_panel(self, request: web.Request) -> web.Response:
        """The panel of a panel file, checked, with new identifiers; the editor adds it, DONE saves it."""
        payload = await self._json_object(request)
        if payload is None:
            return web.json_response({"error": "This file is not a Citizen Telemetry panel."}, status=400)
        try:
            panel = await asyncio.to_thread(import_panel, payload.get("pack"), self.cockpit_images)
        except ValueError as error:
            return web.json_response({"error": str(error)}, status=400)
        except OSError as error:
            return web.json_response({"error": f"Could not import the panel: {error}"}, status=500)
        return web.json_response({"panel": panel})

    async def _websocket(self, request: web.Request) -> web.WebSocketResponse:
        client = web.WebSocketResponse(heartbeat=25, max_msg_size=16 * 1024)
        await client.prepare(request)
        self.clients.add(client)
        device = request.get(PHONE_DEVICE) if request.app.get(REMOTE_APP) else None
        if device is not None:
            self.remote_sockets[client] = device["id"]
            await self._broadcast_state()  # the PC shows how many phones are connected
        else:
            await client.send_json(self._state())
        try:
            async for message in client:
                if message.type == WSMsgType.TEXT:
                    if request.app.get(REMOTE_APP):
                        # Connecting, logging and settings stay on the PC.
                        await client.send_json({"type": "error", "message": "Not available from the phone."})
                        continue
                    await self._handle_command(client, message.data)
                elif message.type == WSMsgType.ERROR:
                    break
        finally:
            self.clients.discard(client)
            if self.remote_sockets.pop(client, None) is not None:
                asyncio.ensure_future(self._broadcast_state())
        return client

    async def _handle_command(self, client: web.WebSocketResponse, raw_message: str) -> None:
        try:
            command = json.loads(raw_message)
        except json.JSONDecodeError:
            await client.send_json({"type": "error", "message": "Invalid command JSON."})
            return
        if not isinstance(command, dict):
            await client.send_json({"type": "error", "message": "Invalid command format."})
            return

        action = command.get("command")
        if action == "connect":
            address = command.get("address")
            if not isinstance(address, str) or not address.strip():
                self.status_text = "ENTER A HOST:PORT ADDRESS"
                self.status_tone = "warning"
            elif self.connection is not None:
                self.status_text = "A CONNECTION IS ALREADY ACTIVE"
                self.status_tone = "warning"
            else:
                self.current_address = address.strip()
                self.auth_retries = 0
                self.auth_retry_at = None
                self._connect()
        elif action == "disconnect":
            self.auth_retry_at = None
            if self.connection is not None:
                self.connection.stop()
                self.status_text = "DISCONNECTING…"
            else:
                self.status_text = "DISCONNECTED"
            self.status_tone = "warning"
        elif action == "start_log":
            self._start_log()
        elif action == "stop_log":
            self._stop_log()
        else:
            await client.send_json({"type": "error", "message": "Unknown command."})
            return
        await self._broadcast_state()

    def _start_log(self) -> None:
        if self.log_writer.is_active:
            self.log_status = "LOG IS ALREADY ACTIVE"
            return
        try:
            path = self.log_writer.start()
        except OSError as error:
            self.log_status = f"LOG ERROR: {error}"
            return
        self.log_needs_snapshot = True
        self.log_status = f"LOG ACTIVE: {path.name}"

    def _stop_log(self) -> None:
        if not self.log_writer.is_active:
            self.log_status = "LOG IS ALREADY STOPPED"
            return
        try:
            path = self.log_writer.stop()
        except OSError as error:
            self.log_status = f"LOG CLOSE ERROR: {error}"
            return
        self.log_needs_snapshot = False
        self.log_status = f"LOG STOPPED: {path.name if path else 'no file'}"

    async def _poll_telemetry(self) -> None:
        while True:
            changed = False
            while True:
                try:
                    kind, payload = self.messages.get_nowait()
                except queue.Empty:
                    break
                changed = True
                if kind == "connected":
                    self.connected_at = time.monotonic()
                    self.status_text = "SERVER CONNECTED · WAITING FOR FRAMES"
                    self.status_tone = "good"
                elif kind == "frame" and isinstance(payload, dict):
                    self.frame_count += 1
                    self.auth_retries = 0
                    if not self._actions_listed:
                        self._actions_listed = True
                        asyncio.create_task(self._list_game_actions())
                    changes = changed_values(payload, self.latest_values)
                    # Not on the first frame: its events may be older than the injuries.
                    if self.latest_values and new_body(self.latest_values, payload):
                        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
                        self.injuries_cleared = dict.fromkeys(BODY_PARTS.values(), now)
                    self.latest_values = payload
                    self._on_ship(payload.get("vehicle.state.class_name"))
                    self.status_text = "LIVE TELEMETRY"
                    self.status_tone = "good"
                    self._record_frame(changes)
                elif kind == "schema" and isinstance(payload, dict):
                    self.telemetry_schema = payload
                elif kind == "missions" and isinstance(payload, dict):
                    self.missions = payload
                elif kind == "injuries" and isinstance(payload, list):
                    self.injuries = payload
                elif kind == "logbook":
                    pass  # the state's logbook status changed: windows fetch it again
                elif kind in {"error", "ended"}:
                    self.connected_at = None
                    self.status_text = str(payload)
                    self.status_tone = "warning"
                elif kind == "finished":
                    finished = self.connection
                    self.connection = None
                    self.connected_at = None
                    if self._retry_after(finished):
                        if self.auth_retries < MAX_AUTH_RETRIES:
                            self.auth_retries += 1
                            self.auth_retry_at = time.monotonic() + AUTH_RETRY_SECONDS
                        else:
                            self.status_text = self.status_text.rsplit(" · ", 1)[0] + " · PRESS CONNECT"
                    if self.status_text == "DISCONNECTING…":
                        self.status_text = "DISCONNECTED"
                    elif self.status_tone == "good":
                        self.status_text = "STREAM ENDED"
                        self.status_tone = "warning"
            if self.auth_retry_at is not None and time.monotonic() >= self.auth_retry_at:
                self.auth_retry_at = None
                if self.connection is None:
                    self._connect()
                    changed = True
            if self._waiting_too_long_for_frames():
                self.connected_at = None
                self.status_text = NO_FRAMES_STATUS
                self.status_tone = "warning"
                changed = True
            if changed:
                await self._broadcast_state()
            await asyncio.sleep(0.05)

    def _retry_after(self, finished: TelemetryConnection | None) -> bool:
        """Connect again on its own after this connection? Never after DISCONNECT. Yes when the game refuses the
        passphrase for a moment, or when a stream that sent one stops while live (REGENERATE ends it: the new
        passphrase is read again), and then while the game still refuses it (it may save the new one late).
        A game that no longer answers ends the retries."""
        if finished is None or self.status_text == "DISCONNECTING…":
            return False
        problem = finished.auth_problem
        if problem in RETRIED_AUTH_PROBLEMS:
            return True
        if problem == "wrong" and self.auth_retries > 0:
            return True
        if problem is None and finished.passphrase_sent and finished.streamed:
            self.status_text = "THE TELEMETRY STOPPED · RECONNECTING…"
            return True
        return False

    def _waiting_too_long_for_frames(self) -> bool:
        return (
            self.connected_at is not None
            and self.frame_count == 0
            and self.connection is not None
            and time.monotonic() - self.connected_at >= NO_FRAMES_HINT_SECONDS
        )

    def _record_frame(self, changes: dict[str, object | None]) -> None:
        if not self.log_writer.is_active:
            return
        log_changes: dict[str, object | None] = (
            self.latest_values if self.log_needs_snapshot else changes
        )
        if not log_changes:
            return
        try:
            self.log_writer.record(log_changes)
            self.log_needs_snapshot = False
        except OSError as error:
            path = self.log_writer.path
            try:
                self.log_writer.stop()
            except OSError as close_error:
                error = OSError(f"{error}; could not close file: {close_error}")
            self.log_needs_snapshot = False
            self.log_status = f"LOG WRITE ERROR: {error} · {path.name if path else ''}"

    def _state(self) -> dict[str, Any]:
        return {
            "type": "state",
            "values": self.latest_values,
            "statusText": self.status_text,
            "statusTone": self.status_tone,
            "frameCount": self.frame_count,
            "address": self.current_address,
            "connectionActive": self.connection is not None,
            "logActive": self.log_writer.is_active,
            "logStatus": self.log_status,
            "windowsAvailable": self.windows.available,
            "detachedTabs": self.windows.open_tabs(),
            "fullscreenWindows": self.windows.fullscreen_windows(),
            "hudWindows": {
                "available": self.hud_windows.available,
                "open": self.hud_windows.open_ids(),
                "moving": self.hud_windows.moving,
                "off": self.hud_windows.off,
                "toggleKey": self.hud_hotkey.key,
                "toggleKeyProblem": self.hud_hotkey.problem,
            },
            "revisions": self.revisions,
            "shipImages": self.ship_images.enabled,
            "shipImagesCleared": self.ship_images.cleared,
            "update": self.updates.snapshot(),
            "telemetrySchema": self._telemetry_schema_state(),
            "dashboardAutoSwitch": self.dashboard_auto_switch,
            "cockpitAutoSwitch": self.cockpit_auto_switch,
            "appTheme": self.app_theme,
            "welcome": not self.welcome_done,
            "animations": self.animations,
            "shipProfile": {"ship": self.ship, **self.active_profiles},
            "macro": self.macro,
            "missions": with_tracked_contract(self.missions, self.latest_values),
            "injuries": uncleared(self.injuries, self.injuries_cleared),
            "logbook": self.logbook.status(),
            "itemNames": self._item_names(),
            "shipSpecs": self._ship_specs(),
            "phoneAccess": {
                "enabled": self.remote.enabled,
                "listening": self._remote_runner is not None,
                "phones": len(set(self.remote_sockets.values())),
                "paired": len(self.remote.devices),
                "pairing": self.remote.code_status() is not None,
                "error": self.remote_error,
            },
        }

    def _item_names(self) -> dict[str, dict[str, str]]:
        """{class name as telemetry sends it: {"name", "short"}} for the ship and weapons on
        screen now, from the game's own names; empty until they are read (never waits)."""
        values = self.latest_values
        raws = {
            value for path, value in values.items()
            if isinstance(value, str) and value
            and (path in ITEM_NAME_PATHS or (path.startswith("weapons.weapons.") and path.endswith(".name")))
        }
        log = self.game_log.path
        if not raws or log is None:
            return {}
        names = self.item_names(log.parent)
        if not names:
            return {}
        return {raw: found for raw in sorted(raws) if (found := item_name(names, raw))}

    def _ship_specs(self) -> dict[str, Any] | None:
        """The flown ship's own specs, with the class they are for; None until they are read."""
        raw = self.latest_values.get("vehicle.state.class_name")
        log = self.game_log.path
        if not isinstance(raw, str) or not raw or log is None:
            return None
        ships = self.ship_specs(log.parent)
        found = specs_for(ships, raw) if ships else None
        return {"ship": raw, **found} if found else None

    async def _broadcast_state(self) -> None:
        # One JSON text for every window and phone, not one per client.
        text = json.dumps(self._state())
        for client in tuple(self.clients):
            if client.closed:
                self.clients.discard(client)
                continue
            try:
                await client.send_str(text)
            except (ConnectionError, RuntimeError):
                self.clients.discard(client)


def _use_own_taskbar_icon() -> None:
    """The taskbar shows the app's icon, not Python's, when run from the sources."""
    try:
        import ctypes

        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("CitizenTelemetry")
    except (AttributeError, OSError):
        pass


def run_web_app(address: str) -> None:
    import webview

    from detached_windows import PyWebviewBackend
    from hud_windows import PyWebviewHudBackend

    app = TelemetryWebApp(address)
    url = app.start()
    try:
        app.windows.backend = PyWebviewBackend()
        # Where the player left it, full screen if it was; closing it closes the detached ones too.
        app.windows.open_main(url)
        # The HUDs shown last time, over whatever is in front (they never take the focus).
        app.hud_windows.backend = PyWebviewHudBackend()
        try:
            from hud_hotkey import default_backend

            app.hud_hotkey.backend = default_backend()
            app.hud_hotkey.set_key(app.hud_hotkey.key)
        except Exception as error:  # noqa: BLE001 - the app still starts without its HUD key
            print(f"The HUD key could not be listened to: {error}")
        try:
            app.hud_windows.sync(app.huds["huds"])
        except Exception as error:  # noqa: BLE001 - the app still starts without its HUDs
            print(f"HUD windows could not open: {error}")
        _use_own_taskbar_icon()
        icon = resource_dir() / "assets" / "app.ico"
        webview.start(icon=str(icon) if icon.is_file() else None)
    finally:
        app.stop()
