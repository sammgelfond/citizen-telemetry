"""Customizable visual telemetry cards for the Star Citizen desktop viewer."""

from __future__ import annotations

import json
import os
import tkinter as tk
from pathlib import Path
from tkinter import Menu
from typing import Callable


BACKGROUND = "#071318"
PANEL = "#0b1c22"
PANEL_INNER = "#0e252b"
PANEL_EDGE = "#1b4148"
ACCENT = "#51d9cf"
TEXT = "#d1e5e5"
MUTED = "#6e999d"
WARNING = "#f3bb62"
ERROR = "#f26b72"

DEFAULT_VALUE = "— NOT TRANSMITTED —"
GRID_COLUMNS = 4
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


def _number(value: object | None) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _percent(value: float | None) -> str:
    if value is None:
        return "--"
    ratio = value if abs(value) <= 1 else value / 100
    return f"{max(0, min(100, ratio * 100)):.0f}%"


def _indexed_records(values: dict[str, object], prefix: str) -> list[dict[str, object]]:
    records: dict[int, dict[str, object]] = {}
    for path, value in values.items():
        if not path.startswith(prefix):
            continue
        index, separator, field = path[len(prefix) :].partition(".")
        if separator and index.isdigit():
            records.setdefault(int(index), {})[field] = value
    return [records[index] for index in sorted(records)]


class TelemetryCard(tk.Frame):
    def __init__(
        self,
        parent: tk.Widget,
        card_id: str,
        on_remove: Callable[[str], None],
        on_collapse: Callable[[str, bool], None],
        collapsed: bool,
        on_drag_start: Callable[[str, tk.Event], None],
        on_drag_motion: Callable[[str, tk.Event], None],
        on_drag_end: Callable[[str, tk.Event], None],
    ) -> None:
        super().__init__(
            parent,
            bg=PANEL,
            highlightbackground=PANEL_EDGE,
            highlightcolor=PANEL_EDGE,
            highlightthickness=1,
        )
        self.card_id = card_id
        self.on_collapse = on_collapse
        self.on_drag_start = on_drag_start
        self.on_drag_motion = on_drag_motion
        self.on_drag_end = on_drag_end
        self.collapsed = collapsed
        self.current_values: dict[str, object] = {}
        self.value_labels: dict[str, tk.Label] = {}
        self.card_title = CARD_CATALOG[card_id][0]

        header = tk.Frame(self, bg=PANEL_INNER, padx=8, pady=5)
        header.pack(fill=tk.X)
        handle = tk.Label(
            header,
            text="⠿",
            bg=PANEL_INNER,
            fg=MUTED,
            font=("Segoe UI Symbol", 11, "bold"),
            cursor="fleur",
        )
        handle.pack(side=tk.LEFT, padx=(0, 7))
        title = tk.Label(
            header,
            text=self.card_title,
            bg=PANEL_INNER,
            fg=ACCENT,
            font=("Consolas", 9, "bold"),
            anchor=tk.W,
            cursor="fleur",
        )
        title.pack(side=tk.LEFT, fill=tk.X, expand=True)
        remove = tk.Button(
            header,
            text="×",
            command=lambda: on_remove(card_id),
            bg=PANEL_INNER,
            fg=MUTED,
            activebackground=ERROR,
            activeforeground=TEXT,
            relief=tk.FLAT,
            borderwidth=0,
            font=("Segoe UI", 10, "bold"),
            cursor="hand2",
            padx=5,
        )
        remove.pack(side=tk.RIGHT)
        self.collapse_button = tk.Button(
            header,
            text="+" if collapsed else "−",
            command=self.toggle_collapsed,
            bg=PANEL_INNER,
            fg=MUTED,
            activebackground=PANEL_EDGE,
            activeforeground=TEXT,
            relief=tk.FLAT,
            borderwidth=0,
            font=("Segoe UI", 10, "bold"),
            cursor="hand2",
            padx=5,
        )
        self.collapse_button.pack(side=tk.RIGHT)

        for widget in (header, handle, title):
            widget.bind("<ButtonPress-1>", lambda event, key=card_id: self.on_drag_start(key, event))
            widget.bind("<B1-Motion>", lambda event, key=card_id: self.on_drag_motion(key, event))
            widget.bind("<ButtonRelease-1>", lambda event, key=card_id: self.on_drag_end(key, event))

        self.body = tk.Frame(self, bg=PANEL, padx=9, pady=8)
        if not collapsed:
            self.body.pack(fill=tk.BOTH, expand=True)
        self.visual: tk.Canvas | None = None
        visual_height = CARD_CATALOG[card_id][2]
        if visual_height:
            self.visual = tk.Canvas(
                self.body,
                height=visual_height,
                bg=PANEL,
                highlightthickness=0,
                borderwidth=0,
            )
            self.visual.pack(fill=tk.X, pady=(0, 6))
            self.visual.bind("<Configure>", lambda _event: self._draw_visual())

        self.fields = tk.Frame(self.body, bg=PANEL)
        if card_id != "weapons":
            self.fields.pack(fill=tk.X)
            self.placeholder = tk.Label(
                self.fields,
                text="WAITING FOR DATA",
                bg=PANEL,
                fg=MUTED,
                font=("Consolas", 8),
                anchor=tk.W,
            )
            self.placeholder.pack(fill=tk.X, pady=2)

    def toggle_collapsed(self) -> None:
        self.collapsed = not self.collapsed
        self.on_collapse(self.card_id, self.collapsed)
        if self.collapsed:
            self.body.pack_forget()
            self.collapse_button.configure(text="+")
        else:
            self.body.pack(fill=tk.BOTH, expand=True)
            self.collapse_button.configure(text="−")

    def refresh(self, values: dict[str, object]) -> None:
        self.current_values = {
            key: value for key, value in values.items() if card_for_path(key) == self.card_id
        }
        if self.card_id == "weapons":
            self._draw_visual()
            return

        for key, value in self.current_values.items():
            label = self.value_labels.get(key)
            if label is None:
                self._create_value_row(key)
                label = self.value_labels[key]
            color = TEXT
            if isinstance(value, bool) and value:
                color = ACCENT
            elif isinstance(value, str) and "MAJOR" in value:
                color = ERROR
            label.configure(text=display_value(value), fg=color)

        for key, label in self.value_labels.items():
            if key not in self.current_values:
                label.configure(text=DEFAULT_VALUE, fg=MUTED)

        if self.visual is not None:
            self._draw_visual()

    def _create_value_row(self, key: str) -> None:
        if self.placeholder.winfo_exists():
            self.placeholder.destroy()
        row = tk.Frame(self.fields, bg=PANEL)
        row.pack(fill=tk.X, pady=2)
        tk.Label(
            row,
            text=field_label(key),
            bg=PANEL,
            fg=MUTED,
            font=("Consolas", 8),
            anchor=tk.W,
            justify=tk.LEFT,
            wraplength=230,
        ).pack(side=tk.LEFT, fill=tk.X, expand=True)
        value_label = tk.Label(
            row,
            text=DEFAULT_VALUE,
            bg=PANEL,
            fg=TEXT,
            font=("Consolas", 9, "bold"),
            anchor=tk.E,
            justify=tk.RIGHT,
            wraplength=260,
        )
        value_label.pack(side=tk.RIGHT, padx=(6, 0))
        self.value_labels[key] = value_label

    def _draw_visual(self) -> None:
        if self.visual is None:
            return
        self.visual.delete("all")
        card_drawers = {
            "ship": self._draw_ship,
            "shields": self._draw_shields,
            "landing_gear": self._draw_landing_gear,
            "fuel": self._draw_fuel,
            "vitals": self._draw_vitals,
            "weapons": self._draw_weapons,
        }
        drawer = card_drawers.get(self.card_id)
        if drawer is not None:
            drawer()

    def _draw_weapons(self) -> None:
        canvas = self.visual
        if canvas is None:
            return

        weapons = _indexed_records(self.current_values, "weapons.weapons.")
        countermeasures = _indexed_records(self.current_values, "weapons.countermeasures.")
        settings = sorted(
            (
                (key.rsplit(".", 1)[1], value)
                for key, value in self.current_values.items()
                if key.startswith("weapons.settings.") and not key.endswith(".gimbals_locked")
            ),
            key=lambda item: FIELD_LABELS.get(item[0], item[0]),
        )
        width = max(canvas.winfo_width(), 300)
        weapon_row_count = max(1, len(weapons))
        settings_row_count = (len(settings) + 1) // 2
        settings_height = 24 + settings_row_count * 18 if settings else 0
        weapon_end = 80 + weapon_row_count * 22
        footer_y = weapon_end + settings_height + 12
        canvas.configure(height=max(158, footer_y + 12))

        contained = [record["contained_in_preset"] for record in weapons if "contained_in_preset" in record]
        if weapons and len(contained) == len(weapons) and all(isinstance(value, bool) for value in contained):
            count_text = f"{sum(contained)}/{len(weapons)}"
            count_label = "CONFIGURED"
        elif weapons:
            count_text = str(len(weapons))
            count_label = "WEAPONS DETECTED"
        else:
            count_text = "--"
            count_label = "STANDBY"
        canvas.create_text(
            18,
            26,
            text=count_text,
            fill=ACCENT,
            font=("Consolas", 19, "bold"),
            anchor=tk.W,
        )
        canvas.create_text(
            19,
            48,
            text=count_label,
            fill=MUTED,
            font=("Consolas", 7, "bold"),
            anchor=tk.W,
        )
        preset_name = self.current_values.get("weapons.preset_name")
        preset_index = self.current_values.get("weapons.preset_index")
        if (isinstance(preset_name, str) and preset_name) or preset_index is not None:
            preset_label = (
                f"PRESET {preset_index} · {preset_name or 'UNNAMED'}"
                if preset_index is not None
                else str(preset_name)
            )
            canvas.create_text(
                19,
                61,
                text=preset_label,
                fill=MUTED,
                font=("Consolas", 7),
                anchor=tk.W,
                width=max(100, width - 35),
            )

        gimbals = self.current_values.get("weapons.settings.gimbals_locked")
        if isinstance(gimbals, bool):
            gimbal_label = "GIMBALS LOCKED" if gimbals else "GIMBALS FREE"
            gimbal_color = ACCENT if gimbals else WARNING
        else:
            gimbal_label = "GIMBALS —"
            gimbal_color = MUTED
        chip_width = min(190, max(110, width * 0.32))
        chip_center = width * 0.52
        canvas.create_rectangle(
            chip_center - chip_width / 2,
            14,
            chip_center + chip_width / 2,
            39,
            fill=PANEL_INNER,
            outline=gimbal_color,
            width=1,
        )
        canvas.create_text(
            chip_center,
            27,
            text=gimbal_label,
            fill=gimbal_color,
            font=("Consolas", 8, "bold"),
        )

        def countermeasure_total(counter_type: str) -> str:
            amounts = [
                _number(record.get("amount"))
                for record in countermeasures
                if record.get("type") == counter_type
            ]
            amounts = [amount for amount in amounts if amount is not None]
            return str(int(sum(amounts))) if amounts else "--"

        for offset, label, counter_type in (
            (94, "DECOYS", "COUNTERMEASURE_TYPE_DECOY"),
            (39, "NOISE", "COUNTERMEASURE_TYPE_NOISE"),
        ):
            x = width - offset
            amount = countermeasure_total(counter_type)
            color = ACCENT if amount != "--" else MUTED
            canvas.create_oval(x - 16, 10, x + 16, 42, outline=color, width=2)
            canvas.create_text(
                x,
                26,
                text=amount,
                fill=TEXT if amount != "--" else MUTED,
                font=("Consolas", 9, "bold"),
            )
            canvas.create_text(
                x,
                52,
                text=label,
                fill=MUTED,
                font=("Consolas", 6, "bold"),
            )

        canvas.create_line(12, 68, width - 12, 68, fill=PANEL_EDGE)
        if not weapons:
            canvas.create_text(
                17,
                89,
                text="NO WEAPONS REPORTED",
                fill=MUTED,
                font=("Consolas", 8),
                anchor=tk.W,
            )
        else:
            for index, record in enumerate(weapons):
                y = 84 + index * 22
                ready = record.get("ready_to_fire")
                powered = record.get("is_powered")
                if ready is True:
                    status, status_color = "READY", ACCENT
                elif powered is False:
                    status, status_color = "POWERED OFF", MUTED
                elif powered is True:
                    status, status_color = "STANDBY", WARNING
                else:
                    status, status_color = "UNKNOWN", MUTED
                if record.get("contained_in_preset") is False:
                    status, status_color = "NOT CONFIGURED", MUTED
                name = record.get("name")
                weapon_name = name if isinstance(name, str) and name else f"WEAPON {index + 1}"
                canvas.create_rectangle(13, y - 4, 20, y + 3, fill=status_color, outline="")
                canvas.create_text(
                    29,
                    y,
                    text=weapon_name,
                    fill=TEXT,
                    font=("Consolas", 8),
                    anchor=tk.W,
                    width=max(120, width - 160),
                )
                canvas.create_text(
                    width - 16,
                    y,
                    text=status,
                    fill=status_color,
                    font=("Consolas", 7, "bold"),
                    anchor=tk.E,
                )
                canvas.create_line(12, y + 10, width - 12, y + 10, fill=PANEL_EDGE)

        if settings:
            settings_y = weapon_end + 8
            canvas.create_text(
                14,
                settings_y,
                text="SETTINGS",
                fill=ACCENT,
                font=("Consolas", 7, "bold"),
                anchor=tk.W,
            )
            for index, (name, value) in enumerate(settings):
                column = index % 2
                row = index // 2
                left = 14 + column * (width / 2)
                right = (column + 1) * (width / 2) - 8
                y = settings_y + 20 + row * 18
                label = FIELD_LABELS.get(name, name.replace("_", " ").capitalize())
                color = ACCENT if value is True else TEXT if not isinstance(value, bool) else MUTED
                canvas.create_text(
                    left,
                    y,
                    text=label,
                    fill=MUTED,
                    font=("Consolas", 7),
                    anchor=tk.W,
                    width=max(80, width / 2 - 60),
                )
                canvas.create_text(
                    right,
                    y,
                    text=display_value(value),
                    fill=color,
                    font=("Consolas", 7, "bold"),
                    anchor=tk.E,
                )

        canvas.create_text(
            14,
            footer_y,
            text="AMMO COUNTS AND FIRING HISTORY NOT PROVIDED",
            fill=MUTED,
            font=("Consolas", 7),
            anchor=tk.W,
        )

    def _draw_ship(self) -> None:
        canvas = self.visual
        if canvas is None:
            return
        width = max(canvas.winfo_width(), 220)
        height = max(canvas.winfo_height(), 100)
        center = width * 0.5
        canvas.create_oval(center - 43, 7, center + 43, 91, outline=PANEL_EDGE, width=2)
        points = (
            center,
            14,
            center + 17,
            39,
            center + 31,
            48,
            center + 24,
            70,
            center,
            61,
            center - 24,
            70,
            center - 31,
            48,
            center - 17,
            39,
        )
        canvas.create_polygon(points, fill=PANEL_INNER, outline=ACCENT, width=2)
        canvas.create_line(center, 20, center, 59, fill=ACCENT, width=2)
        canvas.create_oval(center - 4, 76, center + 4, 84, fill=ACCENT, outline="")
        canvas.create_text(
            center,
            height - 19,
            text=self.current_values.get("vehicle.state.class_name", "SHIP").upper(),
            fill=MUTED,
            font=("Consolas", 8, "bold"),
        )

    def _draw_shields(self) -> None:
        canvas = self.visual
        if canvas is None:
            return
        width = max(canvas.winfo_width(), 220)
        height = max(canvas.winfo_height(), 150)
        center_x = width / 2
        center_y = height / 2 + 3
        level = _number(self.current_values.get("vehicle.state.shields.level"))
        faces = sorted(
            (
                (int(key.rsplit(".", 1)[1]), _number(value))
                for key, value in self.current_values.items()
                if key.startswith("vehicle.state.shields.faces.")
            ),
            key=lambda item: item[0],
        )
        positions = (
            (center_x, 20),
            (width - 47, center_y),
            (center_x, height - 20),
            (47, center_y),
        )
        canvas.create_text(
            center_x,
            9,
            text=f"GLOBAL  {_percent(level)}",
            fill=ACCENT,
            font=("Consolas", 9, "bold"),
        )
        canvas.create_polygon(
            center_x,
            center_y - 19,
            center_x + 14,
            center_y,
            center_x,
            center_y + 19,
            center_x - 14,
            center_y,
            fill=PANEL_INNER,
            outline=TEXT,
            width=2,
        )
        for index, (x, y) in enumerate(positions):
            face_value = faces[index][1] if index < len(faces) else None
            color = ACCENT if face_value is not None and face_value > 0 else PANEL_EDGE
            canvas.create_rectangle(x - 34, y - 15, x + 34, y + 15, fill=PANEL_INNER, outline=color)
            canvas.create_text(
                x,
                y - 5,
                text=f"FACE {index + 1}",
                fill=MUTED,
                font=("Consolas", 7, "bold"),
            )
            canvas.create_text(
                x,
                y + 7,
                text=_percent(face_value),
                fill=TEXT if face_value is not None else MUTED,
                font=("Consolas", 8, "bold"),
            )
        if len(faces) > 4:
            canvas.create_text(
                center_x,
                height - 4,
                text=f"+ {len(faces) - 4} AUTRES FACES",
                fill=MUTED,
                font=("Consolas", 7),
            )

    def _draw_landing_gear(self) -> None:
        canvas = self.visual
        if canvas is None:
            return
        width = max(canvas.winfo_width(), 220)
        center = width / 2
        gear = str(self.current_values.get("vehicle.state.flight.state.gear", ""))
        if gear.endswith("_DEPLOYED"):
            gear_color, status = ACCENT, "GEAR DEPLOYED"
        elif gear.endswith("_RETRACTED"):
            gear_color, status = MUTED, "GEAR RETRACTED"
        elif gear:
            gear_color, status = WARNING, "GEAR MOVING"
        else:
            gear_color, status = MUTED, "UNKNOWN STATE"

        canvas.create_oval(center - 40, 4, center + 40, 84, outline=PANEL_EDGE, width=2)
        body_points = (
            center,
            12,
            center + 13,
            36,
            center + 27,
            44,
            center + 21,
            57,
            center,
            50,
            center - 21,
            57,
            center - 27,
            44,
            center - 13,
            36,
        )
        canvas.create_polygon(body_points, fill=PANEL_INNER, outline=TEXT, width=2)
        for x, y in ((center - 23, 71), (center + 23, 71), (center, 76)):
            canvas.create_line(center, 48, x, y - 5, fill=gear_color, width=3)
            canvas.create_oval(x - 6, y - 5, x + 6, y + 7, outline=gear_color, width=2)
        canvas.create_text(
            center,
            105,
            text=status,
            fill=gear_color,
            font=("Consolas", 10, "bold"),
        )
        vtol = self.current_values.get("vehicle.state.flight.state.vtol")
        canvas.create_text(
            center,
            127,
            text=f"VTOL  {display_value(vtol) if vtol is not None else '--'}",
            fill=MUTED,
            font=("Consolas", 8),
        )

    def _draw_fuel(self) -> None:
        canvas = self.visual
        if canvas is None:
            return
        width = max(canvas.winfo_width(), 220)
        height = max(canvas.winfo_height(), 120)
        metrics = (
            ("H2", "vehicle.state.flight.instruments.hydrogen_fuel"),
            ("QT", "vehicle.state.flight.instruments.quantum_fuel"),
            ("BOOST", "vehicle.state.flight.instruments.boost.reserves"),
        )
        bar_width = min(38, width / 8)
        gap = width / 3
        for index, (label, key) in enumerate(metrics):
            value = _number(self.current_values.get(key))
            x = gap * (index + 0.5)
            top = 14
            bottom = height - 27
            canvas.create_rectangle(
                x - bar_width / 2,
                top,
                x + bar_width / 2,
                bottom,
                fill=PANEL_INNER,
                outline=PANEL_EDGE,
                width=2,
            )
            if value is not None:
                ratio = max(0.0, min(1.0, value if value <= 1 else value / 100))
                fill_height = (bottom - top) * ratio
                canvas.create_rectangle(
                    x - bar_width / 2 + 3,
                    bottom - fill_height,
                    x + bar_width / 2 - 3,
                    bottom - 3,
                    fill=ACCENT if ratio > 0.2 else WARNING,
                    outline="",
                )
            canvas.create_text(
                x,
                height - 15,
                text=f"{label}  {_percent(value)}",
                fill=TEXT if value is not None else MUTED,
                font=("Consolas", 7, "bold"),
            )

    def _draw_vitals(self) -> None:
        canvas = self.visual
        if canvas is None:
            return
        width = max(canvas.winfo_width(), 220)
        height = max(canvas.winfo_height(), 160)
        metrics = ("health", "oxygen", "hunger", "thirst")
        positions = (
            (width * 0.27, height * 0.31),
            (width * 0.73, height * 0.31),
            (width * 0.27, height * 0.74),
            (width * 0.73, height * 0.74),
        )
        radius = min(width / 9, height / 6, 31)
        for name, (x, y) in zip(metrics, positions):
            base = f"actor.vitals.{name}"
            current = _number(self.current_values.get(f"{base}.current"))
            maximum = _number(self.current_values.get(f"{base}.max"))
            ratio = None if current is None else (
                max(0.0, min(1.0, current / maximum)) if maximum else max(0.0, min(1.0, current))
            )
            canvas.create_oval(
                x - radius,
                y - radius,
                x + radius,
                y + radius,
                outline=PANEL_EDGE,
                width=6,
            )
            if ratio is not None:
                color = ERROR if ratio < 0.25 else ACCENT
                canvas.create_arc(
                    x - radius,
                    y - radius,
                    x + radius,
                    y + radius,
                    start=90,
                    extent=-360 * ratio,
                    style=tk.ARC,
                    outline=color,
                    width=6,
                )
            canvas.create_text(
                x,
                y,
                text=_percent(ratio),
                fill=TEXT if ratio is not None else MUTED,
                font=("Consolas", 8, "bold"),
            )
            canvas.create_text(
                x,
                y + radius + 10,
                text=FIELD_LABELS.get(name, name.upper()).upper(),
                fill=MUTED,
                font=("Consolas", 7, "bold"),
            )


class TelemetryDashboard(tk.Frame):
    def __init__(self, parent: tk.Widget, layout_path: Path | None = None) -> None:
        super().__init__(parent, bg=BACKGROUND)
        self.layout_path = layout_path or card_layout_path()
        self.values: dict[str, object] = {}
        self.cards: dict[str, TelemetryCard] = {}
        self.collapsed_cards: set[str] = set()
        self.dragged_card: str | None = None
        self.drag_target: str | None = None
        self.layout_error: str | None = None
        try:
            self.layout = load_card_layout(self.layout_path)
        except (OSError, ValueError) as error:
            self.layout = list(DEFAULT_CARD_LAYOUT)
            self.layout_error = f"Default layout: {error}"

        toolbar = tk.Frame(self, bg=PANEL, padx=9, pady=7)
        toolbar.pack(fill=tk.X, pady=(0, 7))
        self.add_button = self._button(toolbar, "+ ADD CARD", self._open_add_menu)
        self._button(toolbar, "RESET", self.restore_default_layout)
        tk.Label(
            toolbar,
            text="DRAG HEADER · − COLLAPSE / + EXPAND · × REMOVE",
            bg=PANEL,
            fg=MUTED,
            font=("Consolas", 8),
        ).pack(side=tk.LEFT, padx=(7, 0))
        self.notice = tk.StringVar(value=self.layout_error or "LAYOUT SAVED ON THIS COMPUTER")
        tk.Label(
            toolbar,
            textvariable=self.notice,
            bg=PANEL,
            fg=WARNING if self.layout_error else MUTED,
            font=("Consolas", 8),
            anchor=tk.E,
        ).pack(side=tk.RIGHT, padx=(8, 0))

        content_area = tk.Frame(self, bg=BACKGROUND)
        content_area.pack(fill=tk.BOTH, expand=True)
        self.canvas = tk.Canvas(content_area, bg=BACKGROUND, highlightthickness=0, borderwidth=0)
        scrollbar = tk.Scrollbar(
            content_area,
            orient=tk.VERTICAL,
            command=self.canvas.yview,
            bg=PANEL,
            troughcolor=BACKGROUND,
            activebackground=ACCENT,
            highlightthickness=0,
            relief=tk.FLAT,
        )
        self.canvas.configure(yscrollcommand=scrollbar.set)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)
        self.canvas.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        self.content = tk.Frame(self.canvas, bg=BACKGROUND)
        self.content_window = self.canvas.create_window((0, 0), window=self.content, anchor="nw")
        self.drag_preview = tk.Frame(
            self.content,
            bg=PANEL_INNER,
            highlightbackground=ACCENT,
            highlightcolor=ACCENT,
            highlightthickness=3,
        )
        self.drag_preview_title = tk.Label(
            self.drag_preview,
            text="",
            bg=PANEL_INNER,
            fg=ACCENT,
            font=("Consolas", 10, "bold"),
            justify=tk.CENTER,
        )
        self.drag_preview_title.pack(expand=True)
        self.drag_preview_hint = tk.Label(
            self.drag_preview,
            text="RELEASE TO PLACE",
            bg=PANEL_INNER,
            fg=TEXT,
            font=("Consolas", 8, "bold"),
        )
        self.drag_preview_hint.pack(pady=(0, 12))
        self.content.bind("<Configure>", self._update_scroll_region)
        self.canvas.bind("<Configure>", self._resize_content)
        self.bind_all("<MouseWheel>", self._scroll)

        for column in range(GRID_COLUMNS):
            self.content.grid_columnconfigure(column, weight=1, uniform="dashboard-column")
        self.empty_message = tk.Label(
            self.content,
            text="NO CARDS SHOWN · USE “+ ADD CARD”",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Consolas", 10, "bold"),
            pady=30,
        )
        self._render_cards()

    @staticmethod
    def _button(parent: tk.Widget, text: str, command: Callable[[], None]) -> tk.Button:
        button = tk.Button(
            parent,
            text=text,
            command=command,
            bg=PANEL_INNER,
            fg=ACCENT,
            activebackground=PANEL_EDGE,
            activeforeground=TEXT,
            relief=tk.FLAT,
            borderwidth=0,
            padx=9,
            pady=6,
            font=("Consolas", 8, "bold"),
            cursor="hand2",
        )
        button.pack(side=tk.LEFT, padx=(0, 5))
        return button

    def _resize_content(self, event: tk.Event) -> None:
        self.canvas.itemconfigure(self.content_window, width=event.width)

    def _update_scroll_region(self, event: tk.Event) -> None:
        self.canvas.configure(scrollregion=(0, 0, event.width, event.height))

    def _scroll(self, event: tk.Event) -> None:
        if self.winfo_exists():
            self.canvas.yview_scroll(int(-event.delta / 120), "units")

    def _render_cards(self) -> None:
        self.drag_preview.place_forget()
        for card in self.cards.values():
            card.destroy()
        self.cards.clear()
        row = 0
        column = 0
        for card_id in self.layout:
            span = CARD_CATALOG[card_id][1]
            if column + span > GRID_COLUMNS:
                row += 1
                column = 0
            card = TelemetryCard(
                self.content,
                card_id,
                self.remove_card,
                self._set_card_collapsed,
                card_id in self.collapsed_cards,
                self._drag_start,
                self._drag_motion,
                self._drag_end,
            )
            card.grid(row=row, column=column, columnspan=span, sticky="nsew", padx=5, pady=5)
            self.cards[card_id] = card
            column += span
            if column >= GRID_COLUMNS:
                row += 1
                column = 0
        if self.layout:
            self.empty_message.grid_forget()
        else:
            self.empty_message.grid(row=0, column=0, columnspan=GRID_COLUMNS, sticky="ew")
        for card in self.cards.values():
            card.refresh(self.values)

    def update_values(self, values: dict[str, object]) -> None:
        self.values = values
        for card in self.cards.values():
            card.refresh(values)

    def clear_values(self) -> None:
        self.update_values({})

    def _open_add_menu(self) -> None:
        menu = Menu(self, tearoff=False, bg=PANEL_INNER, fg=TEXT, activebackground=PANEL_EDGE)
        available = [card_id for card_id in CARD_CATALOG if card_id not in self.layout]
        if not available:
            menu.add_command(label="All cards are already shown", state=tk.DISABLED)
        else:
            for card_id in available:
                title = CARD_CATALOG[card_id][0]
                menu.add_command(label=title, command=lambda key=card_id: self.add_card(key))
        try:
            menu.tk_popup(self.add_button.winfo_rootx(), self.add_button.winfo_rooty() + self.add_button.winfo_height())
        finally:
            menu.grab_release()

    def add_card(self, card_id: str) -> None:
        if card_id not in CARD_CATALOG or card_id in self.layout:
            return
        self.layout.append(card_id)
        self._persist_layout()
        self._render_cards()

    def remove_card(self, card_id: str) -> None:
        if card_id not in self.layout:
            return
        self.layout.remove(card_id)
        self.collapsed_cards.discard(card_id)
        self._persist_layout()
        self._render_cards()

    def restore_default_layout(self) -> None:
        self.layout = list(DEFAULT_CARD_LAYOUT)
        self.collapsed_cards.clear()
        self._persist_layout()
        self._render_cards()

    def _persist_layout(self) -> None:
        try:
            save_card_layout(self.layout_path, self.layout)
        except OSError as error:
            self.notice.set(f"SAVE ERROR: {error}")
            return
        self.notice.set("LAYOUT SAVED")

    def _card_at(self, x: int, y: int) -> str | None:
        for card_id, card in self.cards.items():
            left = card.winfo_rootx()
            top = card.winfo_rooty()
            if left <= x <= left + card.winfo_width() and top <= y <= top + card.winfo_height():
                return card_id
        return None

    def _set_card_collapsed(self, card_id: str, collapsed: bool) -> None:
        if collapsed:
            self.collapsed_cards.add(card_id)
        else:
            self.collapsed_cards.discard(card_id)

    def _drag_start(self, card_id: str, _event: tk.Event) -> None:
        self.dragged_card = card_id
        self.drag_preview.place_forget()

    def _drag_motion(self, card_id: str, event: tk.Event) -> None:
        if self.dragged_card != card_id:
            return
        target = self._card_at(event.x_root, event.y_root)
        if target == card_id:
            target = None
        if target != self.drag_target:
            if self.drag_target in self.cards:
                self.cards[self.drag_target].configure(highlightbackground=PANEL_EDGE, highlightthickness=1)
            self.drag_target = target
            if target in self.cards:
                self.cards[target].configure(highlightbackground=ACCENT, highlightthickness=3)
                self.drag_preview_title.configure(
                    text=f"DROP PREVIEW · BEFORE\n{CARD_CATALOG[target][0]}"
                )
                self.drag_preview.place(in_=self.cards[target], relwidth=1, relheight=1)
            else:
                self.drag_preview.place_forget()

    def _drag_end(self, card_id: str, event: tk.Event) -> None:
        if self.dragged_card != card_id:
            return
        self.drag_preview.place_forget()
        target = self._card_at(event.x_root, event.y_root)
        if target is not None and target != card_id:
            self.layout.remove(card_id)
            self.layout.insert(self.layout.index(target), card_id)
            self._persist_layout()
            self._render_cards()
        elif target is None:
            self.layout.remove(card_id)
            self.layout.append(card_id)
            self._persist_layout()
            self._render_cards()
        elif card_id in self.cards:
            self.cards[card_id].configure(highlightbackground=PANEL_EDGE, highlightthickness=1)
        self.dragged_card = None
        self.drag_target = None
