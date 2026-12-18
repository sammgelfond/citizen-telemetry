"""Card catalog, field labels and saved card order for the telemetry dashboard."""

from __future__ import annotations

import json
import os
from pathlib import Path


DEFAULT_VALUE = "— NOT TRANSMITTED —"
DEFAULT_CARD_LAYOUT = (
    "flight",
    "ship",
    "shields",
    "landing_gear",
    "fuel",
    "power",
    "weapons",
    "vitals",
    "environment",
    "flight_settings",
    "events",
    "missions",
    "foot_status",
    "force_feedback",
    "turret",
    "other",
)

CARD_CATALOG = {
    "flight": ("FLIGHT & INSTRUMENTS", 2, 0),
    "ship": ("SHIP", 2, 130),
    "shields": ("SHIELD QUADRANTS", 1, 190),
    "landing_gear": ("GEAR & VTOL", 1, 170),
    "fuel": ("FUEL", 1, 135),
    "power": ("POWER & INDICATORS", 1, 0),
    "weapons": ("WEAPONS & COUNTERMEASURES", 2, 210),
    "vitals": ("PILOT STATUS", 1, 180),
    "environment": ("ENVIRONMENT", 1, 0),
    "flight_settings": ("FLIGHT SETTINGS", 2, 0),
    "events": ("EVENTS", 1, 0),
    "missions": ("MISSIONS", 1, 0),
    "foot_status": ("ON FOOT STATUS", 1, 0),
    "force_feedback": ("FORCE FEEDBACK", 1, 0),
    "turret": ("TURRET", 1, 0),
    "other": ("OTHER DATA", 2, 0),
}

FIELD_LABELS = {
    "active": "Active",
    "altitude": "Altitude",
    "amount": "Amount",
    "ambient_radiation_rate": "Ambient radiation",
    "annunciators": "Indicators",
    "atmospheric_density": "Atmospheric density",
    "body_temperature": "Body temperature",
    "boost": "Boost",
    "breathable_atmosphere": "Breathable atmosphere",
    "class_name": "Class",
    "coolers": "Coolers",
    "cool": "Cooling",
    "crew_role": "Crew role",
    "current": "Current",
    "damping": "Damping",
    "doors": "Doors",
    "enabled": "Enabled",
    "engines": "Engines",
    "external_temperature": "External temperature",
    "faces": "Faces",
    "flight": "Flight",
    "gravity": "Gravity",
    "gravity_generators": "Gravity generators",
    "g_meter": "G-force",
    "gear": "Landing gear",
    "heading": "Heading",
    "health": "Health",
    "heart_rate": "Heart rate",
    "hydrogen_fuel": "Hydrogen fuel",
    "magnified_ui": "Magnified UI",
    "contained_in_preset": "In preset",
    "fallback_convergence_distance": "Fallback convergence",
    "gimbals_locked": "Gimbals locked",
    "ifcs_coupled": "IFCS coupled",
    "ifcs_cruise_mode": "IFCS cruise mode",
    "ifcs_esp": "ESP",
    "ifcs_g_safe": "G-safe",
    "ifcs_proximity_assist": "Proximity assist",
    "ifcs_speed_limiter": "Speed limiter",
    "ifcs_stability": "IFCS stability",
    "ifcs_wind_compensation": "Wind compensation",
    "is_landed": "Landed",
    "is_powered": "Powered",
    "lights_enabled": "Lights",
    "light_amplification": "Light amplification",
    "life_support": "Life support",
    "linear": "Linear",
    "lock_state": "Lock state",
    "locomotion": "Locomotion",
    "manufacturer": "Manufacturer",
    "max": "Maximum",
    "mode": "Mode",
    "name": "Name",
    "open_state": "Open state",
    "oxygen": "Oxygen",
    "preset_index": "Preset index",
    "preset_name": "Weapon preset",
    "pressure": "Pressure",
    "power": "Power",
    "powerplants": "Power plants",
    "pwr": "Power",
    "precision_lines": "Precision lines",
    "quantum_fuel": "Quantum fuel",
    "quantum": "Quantum",
    "radar_altitude": "Radar altitude",
    "ready_to_fire": "Ready to fire",
    "resistance": "Resistance",
    "shields": "Shields",
    "shield_emitters": "Shield emitters",
    "shield_generators": "Shield generators",
    "shld": "Shields",
    "seat_name": "Seat",
    "sensors": "Sensors",
    "speed": "Speed",
    "spooled": "Spooled",
    "state": "State",
    "stick_shaker": "Stick shaker",
    "temperature": "Temperature",
    "thirst": "Thirst",
    "thr": "Thrusters",
    "transformation": "Transformation",
    "type": "Type",
    "uec_balance": "aUEC balance",
    "use_fading_pips": "Fading pips",
    "use_lag_pips": "Lag pips",
    "use_single_pips": "Single pip",
    "staggered_fire": "Staggered fire",
    "vertical_speed_indicator": "Vertical speed",
    "vtol": "VTOL",
    "weapons": "Weapons",
    "x": "X",
    "y": "Y",
    "z": "Z",
}

ENUM_LABELS = {
    "VEHICLE_TYPE_SPACESHIP": "Spaceship",
    "VEHICLE_TYPE_GROUND": "Ground vehicle",
    "VEHICLE_TYPE_GRAVLEV": "Gravlev",
    "VEHICLE_TYPE_BOAT": "Boat",
    "VEHICLE_TYPE_UNSPECIFIED": "Unspecified",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED": "Retracted",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING": "Deploying",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED": "Deployed",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING": "Retracting",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED": "Unspecified",
    "VEHICLE_MASTER_MODE_NAVIGATION": "Navigation",
    "VEHICLE_MASTER_MODE_SCM": "SCM",
    "VEHICLE_MASTER_MODE_STEALTH": "Stealth",
    "VEHICLE_MASTER_MODE_UNSPECIFIED": "Unspecified",
    "ACTOR_LOCOMOTION_STATE_ON_FOOT": "On foot",
    "ACTOR_LOCOMOTION_STATE_EVA": "EVA",
    "ACTOR_LOCOMOTION_STATE_SEATED": "Seated",
    "ACTOR_LOCOMOTION_STATE_UNSPECIFIED": "Unspecified",
    "ACTOR_CREW_ROLE_PILOT": "Pilot",
    "ACTOR_CREW_ROLE_GUNNER": "Gunner",
    "ACTOR_CREW_ROLE_CREW": "Crew",
    "ACTOR_CREW_ROLE_UNSPECIFIED": "Unspecified",
    "DOOR_OPEN_STATE_OPENED": "Open",
    "DOOR_OPEN_STATE_CLOSED": "Closed",
    "DOOR_LOCK_STATE_UNLOCKED": "Unlocked",
    "DOOR_LOCK_STATE_LOCKED": "Locked",
    "ANNUNCIATOR_STATE_NOMINAL": "Normal",
    "ANNUNCIATOR_STATE_OFF": "Off",
    "ANNUNCIATOR_STATE_MINOR_FLASHING": "Minor alert flashing",
    "ANNUNCIATOR_STATE_MINOR_ON": "Minor alert",
    "ANNUNCIATOR_STATE_MAJOR_FLASHING": "Major alert flashing",
    "ANNUNCIATOR_STATE_MAJOR_ON": "Major alert",
    "ANNUNCIATOR_STATE_UNSPECIFIED": "Unspecified",
    "COUNTERMEASURE_TYPE_DECOY": "Decoy",
    "COUNTERMEASURE_TYPE_NOISE": "Noise",
    "COUNTERMEASURE_TYPE_UNSPECIFIED": "Unspecified",
    "GAME_EVENT_TYPE_ACTOR_SPAWN": "Spawn",
    "GAME_EVENT_TYPE_ACTOR_DEAD": "Death",
    "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT": "Entered seat",
    "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT": "Left seat",
    "GAME_EVENT_TYPE_ACTOR_RESPAWN": "Respawn",
    "GAME_EVENT_TYPE_ACTOR_DOWNED": "Downed",
    "GAME_EVENT_TYPE_UNSPECIFIED": "Unspecified",
}


def display_value(value: object) -> str:
    if isinstance(value, bool):
        return "ON" if value else "OFF"
    if isinstance(value, float):
        return f"{value:.5g}"
    if isinstance(value, str):
        return ENUM_LABELS.get(value, value)
    return str(value)


def field_label(path: str) -> str:
    parts = path.split(".")
    leaf = parts[-1]
    label = FIELD_LABELS.get(leaf, leaf.replace("_", " ").capitalize())

    if path.startswith("weapons.weapons."):
        return f"Weapon {int(parts[2]) + 1} · {label}"
    if path.startswith("weapons.countermeasures."):
        return f"Countermeasure {int(parts[2]) + 1} · {label}"
    if path.startswith("events.events."):
        return f"Event {int(parts[2]) + 1} · {label}"
    if path.startswith("vehicle.state.shields.faces."):
        return f"Face {int(parts[-1]) + 1}"
    if leaf in {"current", "max", "enabled", "active", "resistance", "damping"} and len(parts) > 1:
        parent = FIELD_LABELS.get(parts[-2], parts[-2].replace("_", " ").capitalize())
        return f"{parent} · {label}"
    if leaf in {"name", "type", "state"} and len(parts) > 1:
        parent = FIELD_LABELS.get(parts[-2], parts[-2].replace("_", " ").capitalize())
        return f"{parent} · {label}"
    return label


def card_for_path(path: str) -> str:
    if path.startswith("vehicle.state.flight.instruments"):
        return "flight"
    if path.startswith("vehicle.state.flight.state"):
        return "landing_gear"
    if path.startswith("vehicle.state.flight.settings"):
        return "flight_settings"
    if path.startswith("vehicle.state.shields"):
        return "shields"
    if path.startswith(("vehicle.state.power", "vehicle.state.annunciators", "vehicle.state.doors")):
        return "power"
    if path.startswith("vehicle.state"):
        return "ship"
    if path.startswith("weapons"):
        return "weapons"
    if path.startswith(("actor.vitals", "actor.state")):
        return "vitals"
    if path.startswith("actor.environment"):
        return "environment"
    if path.startswith("events"):
        return "events"
    if path.startswith("force_feedback"):
        return "force_feedback"
    if path.startswith("turret"):
        return "turret"
    return "other"


def card_layout_path() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    return base / "CitizenTelemetry" / "dashboard-layout.json"


def load_card_layout(path: Path) -> list[str]:
    try:
        layout = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return list(DEFAULT_CARD_LAYOUT)
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid layout file: {error}") from error

    if (
        not isinstance(layout, list)
        or any(not isinstance(card_id, str) or card_id not in CARD_CATALOG for card_id in layout)
        or len(layout) != len(set(layout))
    ):
        raise ValueError("Layout file contains unknown or duplicate cards.")
    return layout


def save_card_layout(path: Path, layout: list[str]) -> None:
    if any(card_id not in CARD_CATALOG for card_id in layout) or len(layout) != len(set(layout)):
        raise ValueError("Layout contains unknown or duplicate cards.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(layout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
