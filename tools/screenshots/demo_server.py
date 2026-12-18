"""Demo server for README screenshots: the real app with made-up telemetry, no game needed.

Usage: python demo_server.py REPO WORK_DIR [SECONDS]
Every file it writes lives in WORK_DIR; it never sends keys to a game. Options are
environment variables, read below: SHIPCLASS, SHIELD, GEARSTATE ("DEPLOYED,DEPLOYED,1"),
MACRO (1 or "running"), WIDGETS, THEME, SHIPPROFILE, DETACH ("cockpit,alerts"), PHONE, REALGAME. See shoot.sh.
"""

import json
import os
import sys
import time
from pathlib import Path

repo, scratch = Path(sys.argv[1]), Path(sys.argv[2])
tools = Path(__file__).resolve().parent
scratch.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(repo / "app"))

from sound_profiles import CurrentSoundAlertsStore, SoundProfileStore  # noqa: E402
from web_app import TelemetryWebApp  # noqa: E402
from aiohttp import web  # noqa: E402
from game_input import GameKeySender  # noqa: E402
from controls import load_controls, save_controls  # noqa: E402

demo = scratch / "demo-data"
demo.mkdir(exist_ok=True)
WAV = "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="


def audio():
    return {"type": "audio/wav", "base64": WAV}


alerts = [
    {"id": "custom-0b7a5f6e-1c51-4b55-9a0d-6a1f0c1e0001", "custom": True, "label": "Low shields", "enabled": True,
     "sourceType": "field", "fieldPath": "vehicle.state.shields.level", "valueKind": "number", "operator": "below",
     "threshold": 30, "repeat": True, "repeatIntervalSeconds": 3, "volume": 70, "fileName": "shield-warning.wav", "audio": audio()},
    {"id": "custom-0b7a5f6e-1c51-4b55-9a0d-6a1f0c1e0002", "custom": True, "label": "Gear down", "enabled": True,
     "sourceType": "gear_deployed", "volume": 80, "voice": {"line": "gear-down", "speaker": "heart", "style": "chime"}},
    {"id": "custom-0b7a5f6e-1c51-4b55-9a0d-6a1f0c1e0003", "custom": True, "label": "High G warning", "enabled": False,
     "sourceType": "field", "fieldPath": "vehicle.state.flight.instruments.g_meter.current", "valueKind": "number",
     "operator": "above", "threshold": 6, "volume": 55, "fileName": "g-limit.wav", "audio": audio()},
]
profile = {"format": "citizen-telemetry-sound-profile", "version": 1, "name": "Current alerts", "alerts": alerts}
(demo / "sound-alerts.json").write_text(json.dumps(profile), encoding="utf-8")
profiles_dir = demo / "profiles"
SoundProfileStore(profiles_dir).save_profile({**profile, "name": "Terrain Safety Demo"}, "terrain-safety-demo")

app = TelemetryWebApp()
app.current_sounds = CurrentSoundAlertsStore(demo / "sound-alerts.json")
app.sound_profiles = SoundProfileStore(profiles_dir)
app.grid_path = demo / "grid.json"
app.foot_grid_path = demo / "grid-foot.json"
app.dashboard_views_path = demo / "dashboard-views.json"
app.cockpit_auto_path = demo / "cockpit-auto.json"
# The app theme: BRASS, or APPTHEME=salvage etc. (never the player's own choice).
from app_themes import APP_THEMES  # noqa: E402

app.app_theme_path = demo / "app-theme.json"
app.app_theme = os.environ.get("APPTHEME", "brass") if os.environ.get("APPTHEME", "brass") in APP_THEMES else "brass"
app.dashboard_auto_switch = True  # not the player's own choice
app.layout_path = demo / "layout.json"
# The LOGBOOK: its own file (never the player's), filled from the made-up logs below only.
from logbook import Logbook  # noqa: E402

app.logbook = Logbook(demo / "logbook.json")
app.logbook.on_change = lambda: app.messages.put(("logbook", None))


def demo_logbook() -> None:
    """Made-up past sessions for the LOGBOOK tab (never read from the player's logs)."""
    from datetime import datetime, timedelta, timezone

    today = datetime.now(timezone.utc).replace(hour=19, minute=0, second=0, microsecond=0)

    def session(days_ago, minutes, ships, missions=(), lost=(), quantum=0, buys=(), sells=(), quit=True, note="",
                branch="LIVE", universe=True, playing=False):
        start = datetime.now(timezone.utc) - timedelta(minutes=minutes + 1) if playing else today - timedelta(days=days_ago)
        entry_id = f"{branch}/Build(1) demo {days_ago}"
        app.logbook.sessions[entry_id] = {
            "id": entry_id, "branch": branch, "version": "4.10.201" if branch == "LIVE" else "5.0.204",
            "started": start.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
            "ended": (start + timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
            "quit": quit, "universe": universe, "live": playing, "ships": list(ships),
            "lost": [{"ship": ship, "reason": reason} for ship, reason in lost], "quantum": quantum,
            "missions": [{"title": title, "type": None, "organization": None, "definitionId": None, "state": state,
                          "acceptedAt": None, "endedAt": None} for title, state in missions],
            "purchases": [{"shop": shop, "item": item, "quantity": quantity, "price": price} for shop, item, quantity, price in buys],
            "sales": [{"shop": shop, "quantity": quantity, "amount": amount} for shop, quantity, amount in sells],
            "reader": 1,
        }
        if note:
            app.logbook.notes[entry_id] = note
        if playing:
            app.logbook.live_id = entry_id  # the Game.log being followed

    session(0, 142, ["DRAK_Marauder", "ANVL_Gladiator"], [("Outpost Under Siege: Wave Defense", "completed"),
            ("Patrol: Aberdeen Orbit", "completed"), ("Medical Supplies to Lorville", "failed")],
            lost=[("ANVL_Gladiator", "Combat")], quantum=7,
            buys=[("SCShop_Demo_Pharmacy", "medpen", 6, 1500), ("SCShop_Demo_Weapons", "missile rack", 2, 42500)],
            note="Lost the Gladiator to the third wave. Bring more missiles next time.")
    session(1, 63, ["MISC_Starlancer"], [("Cargo Haul: Port Tressler to Everus", "completed")], quantum=4,
            sells=[("SCShop_Demo_Admin", 96, 204100)])
    session(3, 18, [], [("Bounty: Rogue Pilot", "interrupted")], quit=False)
    session(4, 95, ["DRAK_Marauder"], [("Salvage Contract", "abandoned"), ("Defend the Station", "completed")], quantum=3)
    session(2, 2, [], universe=False)
    session(5, 48, ["ANVL_Gladiator"], [("Test Flight: New Flight Model", "completed")], quantum=2, branch="PTU")
    session(6, 201, ["RSI_Perseus", "DRAK_Marauder"], [("Combat Gauntlet: Scenario 5", "completed")] * 3, quantum=11)
    session(-1, 38, ["DRAK_Cutlass_Black"], [("Investigate the Distress Beacon", "active")], quantum=2, quit=False,
            branch="PTU", playing=True)
    session(33, 120, ["MISC_Starlancer"], [("Cargo Haul: Area18 to Baijini Point", "completed")], quantum=5)
    session(36, 55, ["ANVL_Gladiator"], [("Bounty: Rogue Pilot", "failed")], quantum=1, branch="PTU")


demo_logbook()


def demo_game_log(folder: Path) -> Path:
    """A made-up Game.log with three missions (never the player's own log): the MISSIONS card."""
    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)

    def at(seconds_ago: float, body: str) -> str:
        stamp = (now - timedelta(seconds=seconds_ago)).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]
        return f"<{stamp}Z> [Notice] {body}"

    def accept(ago, mid, tags, contract, objective, title):
        return [
            at(ago, f"<CommsNotifications> SendCommsNotification +{tags},Missions.CommsNotifications.MissionAccept - [c] - Mission: [{mid}], Player: Demo[1] [Team]"),
            at(ago, f"<CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [{mid}], generator name [Demo], contract [{contract}], "
                    f"contractDefinitionId[dddddddd-0000-0000-0000-000000000000], objectiveId [{objective}], markerEntityId [1] [Team]"),
            at(ago, f'<SHUDEvent_OnNotification> Added notification "Contract Accepted:  {title}: " [1] to queue. New queue size: 1, MissionId: [{mid}], ObjectiveId: [] [Team]'),
        ]

    def objective(ago, label, text, mid, oid):
        return at(ago, f'<SHUDEvent_OnNotification> Added notification "{label}: {text}: " [2] to queue. New queue size: 1, MissionId: [{mid}], ObjectiveId: [{oid}] [Team]')

    a, b, c = (f"{n}{n}{n}{n}{n}{n}{n}{n}-0000-0000-0000-000000000000" for n in "abc")
    lines = [
        at(900, "Log started (demo)"),
        *accept(900, c, "Missions.Organization.Hurston.Security,Missions.MissionType.Patrol", "Hurston_Patrol_0", f"{c[:8]}-0000-0000-0000-000000000001", "Patrol: Aberdeen Orbit"),
        *accept(800, a, "Missions.Organization.Northrock.Security,Missions.MissionType.WaveAttack.Priority", "Northrock_WaveDefense_0",
                f"{a[:8]}-0000-0000-0000-000000000001", "Outpost Under Siege: Wave Defense"),
        objective(800, "New Objective", "Fly to the outpost near Daymar", a, f"{a[:8]}-0000-0000-0000-000000000001"),
        at(790, f"<CObjectiveMarkerComponent::AddToPlayerDataBank> MissionObjectiveMarker_1[1] - Added to DataBank of Player: Demo[1], missionId[{a}], objectiveId[x] [Team]"),
        *accept(700, b, "Missions.Organization.Covalex,Missions.MissionType.Delivery", "Covalex_Delivery_0", f"{b[:8]}-0000-0000-0000-000000000001", "Medical Supplies to Lorville"),
        objective(700, "New Objective", "Pick up the cargo at Port Tressler", b, f"{b[:8]}-0000-0000-0000-000000000001"),
        objective(300, "Objective Complete", "Fly to the outpost near Daymar", a, f"{a[:8]}-0000-0000-0000-000000000001"),
        objective(280, "New Objective", "Defeat Hostile Ships", a, f"{a[:8]}-0000-0000-0000-000000000002"),
        at(40, f"<MissionEnded> Received MissionEnded push message for: mission_id {c} - mission_state MISSION_STATE_COMPLETED [Team]"),
        at(40, f"<EndMission> Ending mission for player. MissionId[{c}] Player[Demo] PlayerId[1] CompletionType[Complete] Reason[Mission Ended] [Team]"),
    ]
    if os.environ.get("INJURIES"):  # ON FOOT STATUS: three made-up injuries
        for ago, text in ((600, "Minor Injury Detected - Left arm - Tier 3 Treatment Required"), (420, "Moderate Injury Detected - Torso - Tier 2 Treatment Required"), (200, "Severe Injury Detected - Right leg - Tier 1 Treatment Required")):
            lines.append(at(ago, f'<SHUDEvent_OnNotification> Added notification "{text}: " [9] to queue. New queue size: 1, MissionId: [00000000-0000-0000-0000-000000000000], ObjectiveId: [] [Team]'))
    log = folder / "LIVE" / "Game.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    log.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return folder


from mission_log import GameLogReader  # noqa: E402

# A made-up brief for the demo contracts: never read from the game's own files.
DEMO_BRIEFS = {
    "dddddddd-0000-0000-0000-000000000000": {
        "description": "Northrock outpost is under attack by waves of hostile ships near [Location].\n\n"
        "Hold them off until the last wave is down. Our pilots will cover the landing pad.\n\n"
        "Payment on completion.\n\nDispatch\nNorthrock Service Group",
    },
}
app.game_log = GameLogReader([demo_game_log(demo / "game")], texts=lambda _branch: DEMO_BRIEFS)
# Ship and weapon names: none from the game (the guessed names), never the player's Data.p4k.
from mission_texts import GameTable  # noqa: E402

app.item_names = GameTable(demo / "game-data", lambda *_args, **_kwargs: {}, "item names")
# Made-up specs for the demo ship, so the SHIP, FLIGHT and FUEL cards show them.
_DEMO_SHIP = {
    "crew": 2, "size": [31.5, 24.0, 8.5], "scm": 205, "boost": 450, "max": 1120,
    "hydrogen": 6.4, "quantum": 3.2, "career": "Combat", "role": "Heavy Fighter",
}
DEMO_SPECS = {"heavy fighter": _DEMO_SHIP, "drak_marauder": _DEMO_SHIP}  # SHIPCLASS in shoot.sh
app.ship_specs = GameTable(demo / "game-data", lambda *_args, **_kwargs: DEMO_SPECS, "ship specs")
# The game's keybinds: none (the app's own short list), unless REALGAME=1 for a local check of the
# picker against the installed game. Never use REALGAME for README screenshots.
app.game_folders = None if os.environ.get("REALGAME") else []
app.game_data_dir = demo / "game-data"
# The NEW TELEMETRY notice, with made-up values a patch might add (never the player's settings).
# ANIMATIONS: on (never the player's file).
app.animations_path = demo / "animations.json"
app.animations = True
# The WELCOME screen: hidden (never the player's file), unless WELCOME=1.
app.welcome_path = demo / "welcome.json"
app.welcome_done = not os.environ.get("WELCOME")
# HUDs: the default one, shown (never the player's file).
from hud_layouts import default_huds as _default_huds, set_shown as _set_shown
app.huds_path = demo / "huds.json"
app.huds = _set_shown(_default_huds(), "hud-flight", True)
# HUD windows that open nowhere (the tab then shows its desktop controls), and a made-up HUD key
# that is never registered with Windows (no hotkey backend here).
class _NoHud:
    def set_click_through(self, on): pass
    def position(self): return None
    def resize(self, width, height): pass
    def close(self): pass
class _NoHudBackend:
    def open_hud(self, *args): return _NoHud()
app.hud_windows.backend = _NoHudBackend()
app.hud_hotkey_path = demo / "hud-hotkey.json"
app.hud_hotkey.backend = None
app.hud_hotkey.key = {"code": "KeyH", "label": "H", "ctrl": True, "shift": True, "alt": False}
app.seen_fields_path = demo / "telemetry-schema.json"
app.passphrase_path = demo / "telemetry-passphrase.json"
app.seen_fields = set()
if os.environ.get("NEWTELEMETRY"):
    app.telemetry_schema = {"source": "game", "newFields": ["vehicle.state.ammo_racks.*.count", "vehicle.state.cargo.scu"]}
nominal = "ANNUNCIATOR_STATE_NOMINAL"
app.latest_values = {
    "vehicle.state.class_name": "Heavy Fighter",
    "vehicle.state.name": "Vanguard Sentinel",
    "vehicle.state.manufacturer": "Aegis Dynamics",
    "vehicle.state.type": "VEHICLE_TYPE_SPACESHIP",
    "vehicle.state.health": 0.98,
    "vehicle.state.lights_enabled": True,
    "vehicle.state.shields.level": 0.84,
    "vehicle.state.shields.faces.0": 0.92,
    "vehicle.state.shields.faces.1": 0.81,
    "vehicle.state.shields.faces.2": 0.77,
    "vehicle.state.shields.faces.3": 0.86,
    "vehicle.state.flight.instruments.speed": 212.4,
    "vehicle.state.flight.instruments.vertical_speed_indicator": -4.2,
    "vehicle.state.flight.instruments.altitude": 1840.0,
    "vehicle.state.flight.instruments.g_meter.current": 1.2,
    "vehicle.state.flight.instruments.heading": 128.0,
    "vehicle.state.flight.instruments.radar_altitude": 46.0,
    "vehicle.state.flight.instruments.atmospheric_density": 0.74,
    "vehicle.state.flight.instruments.g_meter.max": 9.0,
    "vehicle.state.master_mode.spooled": True,
    "vehicle.state.flight.instruments.hydrogen_fuel": 0.71,
    "vehicle.state.flight.instruments.quantum_fuel": 0.93,
    "vehicle.state.flight.instruments.boost.reserves": 0.64,
    "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING",
    "vehicle.state.flight.state.vtol": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
    "vehicle.state.flight.settings.ifcs_coupled.enabled": True,
    "vehicle.state.flight.settings.ifcs_g_safe.enabled": True,
    "vehicle.state.flight.settings.ifcs_cruise_mode.enabled": False,
    "vehicle.state.flight.settings.ifcs_proximity_assist.enabled": True,
    "vehicle.state.flight.settings.ifcs_proximity_assist.active": True,
    "vehicle.state.flight.settings.ifcs_coupled.active": True,
    "vehicle.state.flight.settings.ifcs_esp.enabled": False,
    "vehicle.state.flight.settings.ifcs_speed_limiter.enabled": True,
    "vehicle.state.flight.settings.ifcs_proximity_assist_landing.enabled": True,
    "vehicle.state.flight.settings.ifcs_gravity_compensation.enabled": True,
    "vehicle.state.flight.settings.ifcs_stability.enabled": True,
    "vehicle.state.flight.settings.ifcs_core.enabled": True,
    "vehicle.state.flight.settings.ifcs_command_behaviour.enabled": True,
    "vehicle.state.flight.settings.ifcs_command_behaviour.active": True,
    "vehicle.state.flight.settings.ifcs_spacebreak_enables_boost": False,
    "vehicle.state.flight.settings.ifcs_g_safe_disabled_by_boost": False,
    "vehicle.state.flight.settings.advanced_hud_enabled_nav": True,
    "vehicle.state.flight.settings.advanced_hud_enabled_scm": True,
    "vehicle.state.flight.settings.advanced_hud_labels": True,
    "vehicle.state.flight.settings.course_prediction": True,
    "vehicle.state.flight.settings.flight_light_amplification": False,
    "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_SCM",
    "vehicle.state.power.powerplants": True,
    "vehicle.state.power.engines": True,
    "vehicle.state.power.weapons": True,
    "vehicle.state.power.coolers": True,
    "vehicle.state.power.life_support": True,
    "vehicle.state.power.sensors": True,
    "vehicle.state.power.shield_emitters": True,
    "vehicle.state.power.shield_generators": True,
    "vehicle.state.power.gravity_generators": False,
    **{f"vehicle.state.annunciators.{code}": nominal for code in ("pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr")},
    "vehicle.state.annunciators.prox": "ANNUNCIATOR_STATE_OFF",
    "vehicle.state.annunciators.hit": "ANNUNCIATOR_STATE_OFF",
    "vehicle.state.annunciators.misl": "ANNUNCIATOR_STATE_OFF",
    "weapons.preset_index": 1,
    "weapons.preset_name": "Forward guns",
    "weapons.settings.gimbals_locked": False,
    "weapons.weapons.0.name": "KLWE_LaserRepeater_S3_200000305710",
    "weapons.weapons.0.is_powered": True,
    "weapons.weapons.0.ready_to_fire": True,
    "weapons.weapons.0.contained_in_preset": True,
    "weapons.weapons.1.name": "KLWE_LaserRepeater_S3_200000305711",
    "weapons.weapons.1.is_powered": True,
    "weapons.weapons.1.ready_to_fire": True,
    "weapons.weapons.1.contained_in_preset": True,
    "weapons.weapons.2.name": "KLWE_LaserRepeater_S3_200000305712",
    "weapons.weapons.2.is_powered": True,
    "weapons.weapons.2.ready_to_fire": True,
    "weapons.weapons.2.contained_in_preset": True,
    "weapons.weapons.3.name": "KLWE_LaserRepeater_S3_200000305713",
    "weapons.weapons.3.is_powered": True,
    "weapons.weapons.3.ready_to_fire": True,
    "weapons.weapons.3.contained_in_preset": True,
    "weapons.weapons.4.name": "KLWE_LaserRepeater_S3_200000305714",
    "weapons.weapons.4.is_powered": True,
    "weapons.weapons.4.ready_to_fire": True,
    "weapons.weapons.4.contained_in_preset": True,
    "weapons.weapons.5.name": "KLWE_LaserRepeater_S3_200000305715",
    "weapons.weapons.5.is_powered": True,
    "weapons.weapons.5.ready_to_fire": True,
    "weapons.weapons.5.contained_in_preset": True,
    "weapons.weapons.6.name": "AMRS_LaserCannon_S5_200000305799",
    "weapons.weapons.6.is_powered": True,
    "weapons.weapons.6.ready_to_fire": False,
    "weapons.weapons.6.contained_in_preset": False,
    "weapons.settings.precision_lines": True,
    "weapons.settings.staggered_fire": False,
    "weapons.settings.use_lag_pips": False,
    "weapons.settings.use_single_pips": False,
    "weapons.settings.use_fading_pips": False,
    "weapons.settings.magnified_ui": False,
    "weapons.settings.fallback_convergence_distance": False,
    "weapons.countermeasures.0.type": "COUNTERMEASURE_TYPE_DECOY",
    "weapons.countermeasures.0.amount": 48,
    "weapons.countermeasures.1.type": "COUNTERMEASURE_TYPE_NOISE",
    "weapons.countermeasures.1.amount": 5,
    "actor.vitals.health.current": 90,
    "actor.vitals.health.max": 100,
    "actor.vitals.oxygen.current": 80,
    "actor.vitals.oxygen.max": 100,
    "actor.vitals.hunger.current": 64,
    "actor.vitals.hunger.max": 100,
    "actor.vitals.thirst.current": 58,
    "actor.vitals.thirst.max": 100,
    "actor.vitals.heart_rate": 74,
    "actor.state.crew_role": "ACTOR_CREW_ROLE_PILOT",
    "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
    "actor.state.seat_name": "Pilot seat",
    "actor.state.uec_balance": "125000",  # a 64-bit number arrives as text
    "actor.vitals.body_temperature.current": 37.1,
    "actor.vitals.gravity": 0.92,
    "actor.vitals.pressure": 0.87,
    "actor.vitals.intoxication_level": 0,
    "actor.environment.external_temperature": -12.5,
    "actor.environment.breathable_atmosphere": False,
    "actor.environment.ambient_radiation_rate": 0.02,
    "events.events.0.type": "GAME_EVENT_TYPE_ACTOR_SPAWN",
    "events.events.1.type": "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT",
}

class NoKeys:
    def find_game_window(self): return 1
    def is_foreground(self, hwnd): return True
    def focus_window(self, hwnd): return "already"
    def send(self, event): return True

app.key_sender = GameKeySender(NoKeys(), sleep=lambda s: None)


class NoGameActions:
    """A made-up list of in-game actions; triggering one does nothing (never the real game)."""
    def list(self):
        return [
            {"action": "v_ifcs_gsafe_on", "category": "spaceship_movement", "holdable": False},
            {"action": "v_ifcs_gsafe_off", "category": "spaceship_movement", "holdable": False},
            {"action": "v_toggle_landing_system", "category": "spaceship_movement", "holdable": False},
            {"action": "v_vtol_toggle", "category": "spaceship_movement", "holdable": False},
            {"action": "v_open_all_doors", "category": "seat_general", "holdable": False},
            {"action": "v_power_toggle_shields", "category": "spaceship_power", "holdable": False},
            {"action": "v_invoke_ping", "category": "spaceship_radar", "holdable": True},
        ]
    def trigger(self, action, hold_ms):
        from game_actions import Result
        return Result("OK")

from game_actions import GameActions
app.game_actions = GameActions(NoGameActions())
app.game_actions.refresh()

def key(code, label, **mods):
    return {"code": code, "label": label, "ctrl": mods.get("ctrl", False), "shift": mods.get("shift", False), "alt": mods.get("alt", False)}

def button(bid, label, k, field, active=None, press="tap"):
    return {"id": bid, "label": label, "key": k, "press": press, "holdMs": 800, "state": {"field": field, "activeValue": active}}

app.controls_path = demo / "controls.json"
# Never the player's own files: templates, packs and pictures stay in the demo folder.
from cockpit_images import CockpitImages as _DemoImages
from user_templates import TemplateStore as _DemoTemplates
app.cockpit_images = _DemoImages(demo / "images")
# Nor the player's paired phones (device names and dates): an empty list, phone access off.
from remote_access import RemoteAccess as _DemoRemote  # noqa: E402

app.remote = _DemoRemote(demo / "phone.json")
app.templates = _DemoTemplates(demo / "templates.json")
app.template_export_dir = demo / "saves" / "templates"
app.panel_export_dir = demo / "saves" / "panels"
app.my_voices_dir = demo / "voices"  # never the player's own lines
save_controls(app.controls_path, {"panels": [
    {"id": "landing", "title": "LANDING", "buttons": [
        button("gear", "LANDING GEAR", key("KeyN", "N"), "vehicle.state.flight.state.gear"),
        button("vtol", "VTOL", key("KeyK", "K"), "vehicle.state.flight.state.vtol"),
        button("lights", "LIGHTS", key("KeyL", "L"), "vehicle.state.lights_enabled"),
        button("doors", "DOORS", key("KeyO", "O", alt=True), "vehicle.state.doors.open_state", "DOOR_OPEN_STATE_OPENED"),
    ]},
    {"id": "systems", "title": "SYSTEMS", "buttons": [
        button("engines", "ENGINES", key("KeyI", "I"), "vehicle.state.power.engines"),
        button("shields", "SHIELDS", key("KeyO", "O"), "vehicle.state.power.shield_generators"),
        button("weapons", "WEAPONS", key("KeyP", "P"), "vehicle.state.power.weapons"),
        button("gravity", "GRAVITY", key("KeyG", "G", ctrl=True), "vehicle.state.power.gravity_generators"),
        button("mode", "NAV / SCM", key("KeyB", "B"), "vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_SCM", press="hold"),
    ]},
]})

app.latest_values["vehicle.state.annunciators.misl"] = "ANNUNCIATOR_STATE_MAJOR_FLASHING"
app.latest_values["vehicle.state.flight.state.is_landed"] = False
app.latest_values["vehicle.state.doors.open_state"] = "DOOR_OPEN_STATE_CLOSED"
app.latest_values["vehicle.state.doors.lock_state"] = "DOOR_LOCK_STATE_UNLOCKED"

SHOT = """<!doctype html><body style="margin:0;background:#111210">
<iframe id=f src="SRC" style="border:0;width:WIDTHpx;height:HEIGHTpx"></iframe>
<script>
const f=document.getElementById('f');
f.onload=()=>setTimeout(()=>{const d=f.contentDocument;
 const st=d.createElement('style'); st.textContent='*,*::before,*::after{transition:none!important}'; d.head.appendChild(st);
 const b=[...d.querySelectorAll('button')].find(x=>x.textContent.includes('CLICK')); b&&b.click();
 // DRAG name@fx@fy: drag the INSERT card whose title holds name over the grid at that fraction of
 // its width and height (DROP also lets it go there).
 const drag=(n)=>{const w=f.contentWindow; const [name,fx,fy]=n.slice(5).split('@'); const card=[...d.querySelectorAll('button.card')].find(x=>(x.getAttribute('title')||'').toLowerCase().includes(name.toLowerCase())); const cv=d.querySelector('.canvas'); if(!card||!cv)return; const dt=new w.DataTransfer(); card.dispatchEvent(new w.DragEvent('dragstart',{bubbles:true,dataTransfer:dt})); setTimeout(()=>{const r=cv.getBoundingClientRect(); const o={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+r.width*fx,clientY:r.top+r.height*fy}; cv.dispatchEvent(new w.DragEvent('dragover',o)); if(n.startsWith('DROP ')){cv.dispatchEvent(new w.DragEvent('drop',o)); card.dispatchEvent(new w.DragEvent('dragend',{bubbles:true}));}},200);};
// TRASH name: drag that widget on the grid over the INSERT column (TRASHDROP also lets it go there).
 const trash=(n)=>{const w=f.contentWindow; const name=n.slice(n.indexOf(' ')+1); const grip=[...d.querySelectorAll('button.grip')].find(x=>(x.getAttribute('aria-label')||'').startsWith('Move '+name+'.')); const bin=d.querySelector('[data-trash]'); if(!grip||!bin)return; const g=grip.getBoundingClientRect(), r=bin.getBoundingClientRect(); const at=(x,y)=>({bubbles:true,cancelable:true,pointerId:1,pointerType:'mouse',isPrimary:true,button:0,buttons:1,clientX:x,clientY:y}); grip.dispatchEvent(new w.PointerEvent('pointerdown',at(g.left+g.width/2,g.top+g.height/2))); grip.dispatchEvent(new w.PointerEvent('pointermove',at(g.left+g.width/2-40,g.top+g.height/2))); setTimeout(()=>{grip.dispatchEvent(new w.PointerEvent('pointermove',at(r.left+r.width/2,r.top+200))); if(n.startsWith('TRASHDROP '))grip.dispatchEvent(new w.PointerEvent('pointerup',at(r.left+r.width/2,r.top+200)));},150);};
// IMPORTPANEL: the first saved panel, renamed SHARED DECK, given as a panel file to IMPORT FROM FILE (menu open).
 const importPanel=async()=>{const w=f.contentWindow; const b=await (await fetch('/api/controls')).json(); const p=b.controls.panels[0]; const pack={format:'citizen-telemetry-cockpit-panel',version:1,name:'SHARED DECK',panel:{...p,title:'SHARED DECK'},pictures:{}}; const dt=new w.DataTransfer(); dt.items.add(new w.File([JSON.stringify(pack)],'shared-deck.json',{type:'application/json'})); const input=d.querySelector('input[aria-label="Import a panel file"]'); if(!input)return; input.files=dt.files; input.dispatchEvent(new w.Event('change',{bubbles:true}));};
 const next=(names)=>{if(!names.length)return; const n=names[0]; setTimeout(()=>{if(n.startsWith('DRAG ')||n.startsWith('DROP ')){drag(n); setTimeout(()=>next(names.slice(1)),400); return;}if(n.startsWith('TRASH ')||n.startsWith('TRASHDROP ')){trash(n); setTimeout(()=>next(names.slice(1)),400); return;}if(n==='IMPORTPANEL'){importPanel(); setTimeout(()=>next(names.slice(1)),800); return;} const all=[...d.querySelectorAll('button')]; const c=all.find(x=>x.getAttribute('aria-label')===n)||all.find(x=>(x.getAttribute('aria-label')||'').startsWith('Move '+n+'.'))||all.find(x=>x.getAttribute('aria-label')==='Edit '+n)||all.find(x=>(x.getAttribute('aria-label')||'').startsWith(n+':'))||all.find(x=>x.textContent.includes(n)); c&&(c.click(),c.focus()); next(names.slice(1));},600);};
 next('SECOND'.split(',').filter(Boolean));},1000);
</script></body>"""
original = app._serve_file
async def serve(request):
    if request.match_info.get("path") == "__report":
        with open(scratch / "overlap-result.txt", "a", encoding="utf-8") as fh:
            fh.write(request.query.get("t", "") + chr(10))
        return web.Response(text="ok")
    if request.match_info.get("path") == "__overlap.js":
        return web.Response(text=(tools / "overlap.js").read_text(encoding="utf-8"), content_type="application/javascript")
    if request.match_info.get("path") == "" and request.query.get("check"):
        page = (repo / "web" / "dist" / "index.html").read_text(encoding="utf-8")
        return web.Response(text=page.replace("</body>", '<script src="/__overlap.js"></script></body>'), content_type="text/html")
    if request.match_info.get("path") == "__overlap":
        return web.Response(text=(tools / "overlap.html").read_text(encoding="utf-8"), content_type="text/html")
    if request.match_info.get("path") == "__shot":
        page = SHOT.replace("SRC", request.query.get("src") or ("/" + (("#" + request.query["h"]) if request.query.get("h") else ""))).replace("WIDTH", request.query.get("w", "1440")).replace("HEIGHT", request.query.get("ht", "2400")).replace("CLICK", request.query.get("c", "")).replace("SECOND", request.query.get("c2", ""))
        return web.Response(text=page, content_type="text/html")
    return await original(request)
app._serve_file = serve
class _H:
    def bring_to_front(self): pass
    def close(self): pass
    def toggle_fullscreen(self): pass
class FakeWindows:
    def open(self, *args, **kwargs): return _H()
    def is_on_screen(self, g): return True
import os
app.windows.path = demo / "windows.json"
app.windows.backend = FakeWindows()
app.updates.enabled = False  # never ask GitHub from the demo
app.windows.base_url = "http://x/"
if os.environ.get("DETACH"):
    for tab in os.environ["DETACH"].split(","):
        app.windows.open(tab)
# PTUDATA=1: the values the PTU's schema adds (quantum travel, location, tracked contract,
# performance), made up in tools/perf/ptu_values.json. Without it the demo is what LIVE sends.
if os.environ.get("PTUDATA"):
    app.latest_values.update(json.loads((Path(__file__).resolve().parents[1] / "perf" / "ptu_values.json").read_text(encoding="utf-8")))
    # The contract's time limit, 72 minutes from now, so the card shows a real countdown.
    app.latest_values["actor.state.tracked_contract.details.ends_at_unix_ms"] = str(int(time.time() * 1000) + 72 * 60_000)
    # GAMESTATE=FRONT_END|LOADING|MENU: the header's game chip (main menu, loading, a menu open in game).
    if os.environ.get("GAMESTATE") == "MENU":
        app.latest_values["game.menu_open"] = True
    elif os.environ.get("GAMESTATE"):
        app.latest_values["game.state"] = "GAME_STATE_" + os.environ["GAMESTATE"]
# LOCOMOTION=ON_FOOT / EVA / SEATED: what the player is doing (the dashboard's AUTO follows it).
if os.environ.get("LOCOMOTION"):
    app.latest_values["actor.state.locomotion"] = "ACTOR_LOCOMOTION_STATE_" + os.environ["LOCOMOTION"]
    if os.environ["LOCOMOTION"] != "SEATED":
        for _path in ("actor.state.crew_role", "actor.state.seat_name"):
            app.latest_values.pop(_path, None)
# SHOWWHEN=1: SHOW WHEN rules on the demo panels (LANDING on foot, SYSTEMS in SCM, which the demo
# ship is in), so the cockpit's AUTO opens SYSTEMS, or LANDING with LOCOMOTION=ON_FOOT.
if os.environ.get("SHOWWHEN"):
    _c = load_controls(app.controls_path)
    for _panel in _c["panels"]:
        _panel["pageShow"] = {"landing": ["foot"], "systems": ["scm"]}.get(_panel["id"], [])
    save_controls(app.controls_path, _c)
app.frame_count = 1
app.status_text = "LIVE TELEMETRY"
app.status_tone = "good"
from ship_images import ShipImages
app.ship_images = ShipImages(scratch / "ship-cache")  # never the player's own cache
if os.environ.get("SHIPCLASS"):
    app.latest_values["vehicle.state.class_name"] = os.environ["SHIPCLASS"]
    if "Marauder" in os.environ["SHIPCLASS"]:
        app.latest_values["vehicle.state.name"] = "Marauder"
        app.latest_values["vehicle.state.manufacturer"] = "Drake Interplanetary"
    if os.environ.get("SHIELD"):
        lvl = float(os.environ["SHIELD"])
        app.latest_values["vehicle.state.shields.level"] = lvl
        for i in range(4):
            app.latest_values[f"vehicle.state.shields.faces.{i}"] = max(0.0, lvl - 0.03 * i)
if os.environ.get("GEARSTATE"):
    _g, _v, _l = os.environ["GEARSTATE"].split(",")
    _p = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_"
    for _path, _val in (("vehicle.state.flight.state.gear", _g), ("vehicle.state.flight.state.vtol", _v)):
        if _val == "none": app.latest_values.pop(_path, None)
        else: app.latest_values[_path] = _p + _val
    app.latest_values["vehicle.state.flight.state.is_landed"] = _l == "1"
if os.environ.get("MACRO"):
    from controls import load_controls
    _c = load_controls(app.controls_path)
    _k = lambda code, label: {"code": code, "label": label, "ctrl": False, "shift": False, "alt": False}
    _c["panels"][0]["buttons"].append({"id": "takeoff", "label": "TAKEOFF", "key": None, "press": "sequence", "holdMs": 500,
        "steps": [{"key": _k("KeyU", "U"), "press": "tap", "holdMs": 500, "delayMs": 2000},
                  {"key": _k("KeyI", "I"), "press": "hold", "holdMs": 800, "delayMs": 1000},
                  {"key": {**_k("KeyN", "N"), "alt": True}, "press": "tap", "holdMs": 500, "delayMs": 0}],
        "state": {"field": None, "activeValue": None}})
    _c["panels"][0]["buttons"].append({"id": "landing-seq", "label": "LANDING PREP", "key": None, "press": "sequence", "holdMs": 500,
        "steps": [{"key": _k("KeyN", "N"), "press": "tap", "holdMs": 500, "delayMs": 500},
                  {"key": _k("KeyK", "K"), "press": "tap", "holdMs": 500, "delayMs": 0}],
        "state": {"field": None, "activeValue": None}})
    save_controls(app.controls_path, _c)
    if os.environ.get("MACRO") == "running":
        app.macro = {"buttonId": "landing-seq", "step": 1, "steps": 2}
if os.environ.get("WIDGETS"):
    from controls import load_controls
    _c = load_controls(app.controls_path)
    _k = lambda code, label: {"code": code, "label": label, "ctrl": False, "shift": False, "alt": False}
    _no = {"field": None, "activeValue": None}
    _w = lambda **f: {"key": None, "press": "tap", "holdMs": 500, "steps": [], "state": _no, **f}
    _show = lambda field, style, lo, hi, unit: {"style": style, "min": lo, "max": hi, "unit": unit}
    _at = lambda x, y, w, h, page=0: {"page": page, "x": x, "y": y, "w": w, "h": h}
    _c["panels"].insert(0, {"id": "widgets", "title": "NEW WIDGETS", "buttons": [
        _w(id="w-lights", type="toggle", label="LIGHTS", key=_k("KeyL", "L"), pos=_at(0, 0, 2, 2),
           state={"field": "vehicle.state.flight.state.gear", "activeValue": None}),
        _w(id="w-eject", type="guarded", label="EJECT", key=_k("KeyY", "Y"), press="hold", holdMs=800, pos=_at(2, 0, 2, 3)),
        _w(id="w-shields", type="display", label="SHIELDS", state={"field": "vehicle.state.shields.level", "activeValue": None},
           display=_show(0, "bar", 0, 1, "%"), pos=_at(4, 0, 4, 1)),
        _w(id="w-speed", type="display", label="SPEED", state={"field": "vehicle.state.flight.instruments.speed", "activeValue": None},
           display=_show(0, "gauge", 0, 400, "m/s"), pos=_at(4, 1, 2, 3), style={"accent": "#6fb7ff"}),
        _w(id="w-landed", type="display", label="LANDED", state={"field": "vehicle.state.flight.state.is_landed", "activeValue": None},
           display=_show(0, "lamp", None, None, ""), pos=_at(6, 1, 1, 1)),
        _w(id="w-qt", label="QT", key=_k("KeyB", "B"), pos=_at(7, 1, 1, 1), style={"shape": "round", "backlight": "#6fb7ff"},
           state={"field": "vehicle.state.flight.state.gear", "activeValue": None}),
        _w(id="w-horn", label="HORN", key=_k("KeyH", "H"), pos=_at(6, 2, 2, 2), style={"textSize": "huge", "shape": "square"}),
        _w(id="w-flares", label="FLARES", key=_k("KeyG", "G"), pos=_at(0, 2, 2, 1)),
        _w(id="w-power", type="toggle", label="POWER", key=_k("KeyU", "U"), pos=_at(0, 0, 4, 5, page=1),
           state={"field": "vehicle.state.flight.state.gear", "activeValue": None}),
    ]})
    _c["panels"].insert(0 if os.environ.get("FINEFIRST") else 1, {"id": "fine", "title": "FINE GRID", "grid": "16x10", "buttons": [
        _w(id="f-a", label="A", key=_k("KeyA", "A"), pos=_at(0, 0, 1, 1)),
        _w(id="f-b", label="B", key=_k("KeyB", "B"), pos=_at(1, 0, 1, 1), state={"field": "vehicle.state.flight.state.gear", "activeValue": None}),
        _w(id="f-long", label="LONG LABEL HERE", key=_k("KeyC", "C"), pos=_at(2, 0, 2, 1)),
        _w(id="f-big", label="MISSILES", key=_k("KeyD", "D"), pos=_at(0, 1, 2, 2)),
        _w(id="f-sw", type="toggle", label="DOORS", key=_k("KeyE", "E"), pos=_at(2, 1, 2, 2),
           state={"field": "vehicle.state.flight.state.gear", "activeValue": None}),
        _w(id="f-spd", type="display", label="SPD", state={"field": "vehicle.state.flight.instruments.speed", "activeValue": None},
           display=_show(0, "number", None, None, "m/s"), pos=_at(4, 0, 3, 1)),
        _w(id="f-g", type="guarded", label="EJECT", key=_k("KeyF", "F"), pos=_at(4, 1, 2, 2)),
    ]})
    save_controls(app.controls_path, _c)
if os.environ.get("LOOKS"):
    # Widgets with their own look (idle and active), one of them on a picture made here.
    import struct as _struct
    import zlib as _zlib
    from cockpit_images import CockpitImages
    from controls import load_controls
    def _png(width, height, pixel):
        rows = b"".join(b"\x00" + b"".join(pixel(x, y) for x in range(width)) for y in range(height))
        chunk = lambda kind, data: _struct.pack(">I", len(data)) + kind + data + _struct.pack(">I", _zlib.crc32(kind + data))
        return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", _struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", _zlib.compress(rows)) + chunk(b"IEND", b""))
    app.cockpit_images = CockpitImages(demo / "images")
    _picture = app.cockpit_images.save(_png(64, 40, lambda x, y: bytes((20 + x * 2, 40 + y * 3, 120 + (x ^ y) % 90))))
    _c = load_controls(app.controls_path)
    _state = lambda background=None, border=None, text=None: {"background": background or {}, "border": border or {}, "text": text or {}}
    _looks = {
        "w-lights": {"idle": _state({"color": "#1d2b3a", "pattern": "carbon"}, {"color": "#3f7fbf", "width": 2, "corners": 14},
                                    {"font": "condensed", "color": "#cfe6ff"}),
                     "active": _state({"color": "#0f4a3a"}, {"color": "#5dffc0", "glow": 10}, {"content": "LIGHTS ON", "glow": 6})},
        "w-flares": {"idle": _state({"image": _picture, "opacity": 90}, {"width": 0}, {"align": "center", "size": "large", "glow": 4})},
        "w-horn": {"idle": _state({"color": "#5a1f1f", "pattern": "stripes"}, {"color": "#ff6b4a", "width": 3, "corners": 0},
                                  {"content": "HORN!", "font": "mono", "align": "right", "color": "#ffd9cc"})},
        "w-qt": {"active": _state({"color": "#2a1a4a"}, {"color": "#b48cff", "glow": 14}, {"color": "#e8dcff"})},
    }
    for _panel in _c["panels"]:
        for _b in _panel["buttons"]:
            if _b["id"] in _looks:
                _b["look"] = _looks[_b["id"]]
    save_controls(app.controls_path, _c)
if os.environ.get("THRESHOLDS"):
    # Screens with colour thresholds, fed values that land in each of them.
    from controls import load_controls
    _c = load_controls(app.controls_path)
    _level = [{"from": 0, "color": "#ff5a4a", "label": "CRITICAL", "blink": True},
              {"from": 25, "color": "#ffb347", "label": "LOW", "blink": False},
              {"from": 50, "color": "#5dd39e", "label": "OK", "blink": False}]
    _g_load = [{"from": 0, "color": "#5dd39e", "label": "OK", "blink": False},
               {"from": 5, "color": "#ffb347", "label": "HIGH", "blink": False},
               {"from": 7.5, "color": "#ff5a4a", "label": "DANGER", "blink": True}]
    _i = "vehicle.state.flight.instruments"
    def _screen(sid, label, field, x, y, w, h, **display):
        return {"id": sid, "label": label, "type": "display", "key": None, "press": "tap", "holdMs": 500, "steps": [],
                "state": {"field": field, "activeValue": None}, "pos": {"page": 0, "x": x, "y": y, "w": w, "h": h},
                "display": {"min": 0, "max": 1, "unit": "%", "thresholds": _level, **display}}
    _c["panels"].insert(0, {"id": "screens", "title": "SCREENS", "buttons": [
        _screen("t-shields", "SHIELDS", "vehicle.state.shields.level", 0, 0, 4, 1, style="bar", segments=12),
        _screen("t-hull", "HULL", "vehicle.state.health", 4, 0, 4, 1, style="bar"),
        _screen("t-quantum", "QUANTUM FUEL", f"{_i}.quantum_fuel", 0, 1, 4, 1, style="bar", segments=10),
        _screen("t-fuel", "FUEL", f"{_i}.hydrogen_fuel", 4, 1, 2, 1, style="number", status=True),
        _screen("t-fuel-n", "HYDROGEN", f"{_i}.hydrogen_fuel", 6, 1, 2, 1, style="number"),
        _screen("t-g", "G-FORCE", f"{_i}.g_meter.current", 0, 2, 3, 3, style="gauge", max=9, unit="G", thresholds=_g_load),
        _screen("t-speed", "SPEED", f"{_i}.speed", 3, 2, 3, 3, style="gauge", max=400, unit="m/s", thresholds=[
            {"from": 0, "color": "#6fb7ff", "label": "", "blink": False},
            {"from": 300, "color": "#ff5a4a", "label": "", "blink": False}]),
    ]})
    save_controls(app.controls_path, _c)
    app.latest_values.update({
        f"{_i}.hydrogen_fuel": 0.18, f"{_i}.quantum_fuel": 0.36, "vehicle.state.health": 0.98,
        f"{_i}.g_meter.current": 6.1, f"{_i}.speed": 212.4,
    })
if os.environ.get("THEME"):
    from controls import load_controls
    _c = load_controls(app.controls_path)
    for _panel in _c["panels"]:
        _panel["theme"] = os.environ["THEME"]
    save_controls(app.controls_path, _c)
if os.environ.get("SHIPCLASS"):
    app._on_ship(os.environ["SHIPCLASS"])
if os.environ.get("SHIPPROFILE"):
    from ship_profiles import save_profile, ship_key
    from controls import validate_controls, DEFAULT_CONTROLS
    import copy as _copy
    from controls import load_controls as _lc
    _p = _copy.deepcopy(_lc(app.controls_path)); _p["panels"][0]["title"] = "MARAUDER DECK"
    save_profile(app.controls_path, validate_controls, DEFAULT_CONTROLS, ship_key(os.environ["SHIPCLASS"]), _p)
    app.ship = None
    app._on_ship(os.environ["SHIPCLASS"])
if os.environ.get("PHONE"):
    import web_app as _wa
    from remote_access import RemoteAccess
    _wa.lan_addresses = lambda: ["192.168.1.31", "10.6.0.2", "127.0.0.1"]
    app.remote = RemoteAccess(demo / "phone.json")
    app.remote.set_enabled(True)
    app.remote_bind = "127.0.0.1"
    app.remote_port = 2951
    app.remote_client_allowed = lambda address: True
    first, _ = app.remote.new_code()
    app.remote.pair(first, "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36")
    code, _ = app.remote.new_code()
    (scratch / "phone-code.txt").write_text(code)
    _info = app._remote_info
    def _shown():
        info = _info()
        info["addresses"] = [a for a in info["addresses"] if a != "127.0.0.1"]
        return info
    app._remote_info = _shown
# PHONEVIEW=1: the page takes itself for a paired phone (the PC server answers all the phone asks).
if os.environ.get("PHONEVIEW"):
    from aiohttp import web as _web
    async def _phone_whoami(_request):
        return _web.json_response({"remote": True, "paired": True, "device": None})
    app._whoami = _phone_whoami
print(app.start(), flush=True)
time.sleep(int(sys.argv[3]) if len(sys.argv) > 3 else 40)
