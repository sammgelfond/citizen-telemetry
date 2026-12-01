"""Dark tablet-style dashboard for Star Citizen's read-only telemetry stream."""

from __future__ import annotations

import argparse
import json
import queue
import threading
import time
import tkinter as tk
from collections.abc import Callable, Mapping
from datetime import datetime
from pathlib import Path
from tkinter import ttk
from typing import TextIO

import grpc
from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
import sc_telemetry_v1_pb2_grpc as pb_grpc


DEFAULT_ADDRESS = "127.0.0.1:2942"
DEFAULT_VALUE = "— NON TRANSMIS —"

BACKGROUND = "#071318"
PANEL = "#0b1c22"
PANEL_INNER = "#0e252b"
PANEL_EDGE = "#1b4148"
ACCENT = "#51d9cf"
TEXT = "#d1e5e5"
MUTED = "#6e999d"
WARNING = "#f3bb62"
ERROR = "#f26b72"

SECTION_CONFIG = (
    ("ship", "IDENTIFICATION VAISSEAU", 0),
    ("flight", "INSTRUMENTS & TRAIN", 0),
    ("weapons", "ARMEMENT", 0),
    ("systems", "SYSTÈMES VAISSEAU", 1),
    ("pilot", "ÉTAT DU PILOTE", 1),
    ("environment", "ENVIRONNEMENT", 1),
    ("events", "ÉVÉNEMENTS", 2),
    ("force_feedback", "RETOUR DE FORCE", 2),
    ("turret", "TOURELLE", 2),
    ("other", "AUTRES DONNÉES", 2),
)

FIELD_LABELS = {
    "active": "Actif",
    "altitude": "Altitude",
    "amount": "Quantité",
    "ambient_radiation_rate": "Radiation ambiante",
    "annunciators": "Voyants",
    "atmospheric_density": "Densité atmosphérique",
    "body_temperature": "Température corporelle",
    "boost": "Boost",
    "breathable_atmosphere": "Atmosphère respirable",
    "class_name": "Classe",
    "coolers": "Refroidisseurs",
    "cool": "Refroidissement",
    "crew_role": "Rôle d’équipage",
    "current": "Actuel",
    "damping": "Amortissement",
    "doors": "Portes",
    "enabled": "Activé",
    "engines": "Moteurs",
    "external_temperature": "Température extérieure",
    "faces": "Faces",
    "flight": "Vol",
    "gravity": "Gravité",
    "gravity_generators": "Générateurs de gravité",
    "g_meter": "Facteur G",
    "gear": "Train",
    "heading": "Cap",
    "health": "Intégrité",
    "heart_rate": "Rythme cardiaque",
    "hydrogen_fuel": "Carburant hydrogène",
    "ifcs_coupled": "Couplage IFCS",
    "ifcs_cruise_mode": "Mode croisière IFCS",
    "ifcs_esp": "ESP",
    "ifcs_g_safe": "G-safe",
    "ifcs_proximity_assist": "Assistance proximité",
    "ifcs_speed_limiter": "Limiteur de vitesse",
    "ifcs_stability": "Stabilité IFCS",
    "ifcs_wind_compensation": "Compensation du vent",
    "is_landed": "Au sol",
    "is_powered": "Alimentée",
    "lights_enabled": "Éclairage",
    "light_amplification": "Amplification lumineuse",
    "life_support": "Support de vie",
    "linear": "Linéaire",
    "lock_state": "Verrouillage",
    "locomotion": "Locomotion",
    "manufacturer": "Fabricant",
    "max": "Maximum",
    "mode": "Mode",
    "name": "Nom",
    "open_state": "Ouverture",
    "oxygen": "Oxygène",
    "preset_index": "Index de configuration",
    "preset_name": "Configuration d’armes",
    "pressure": "Pression",
    "power": "Alimentation",
    "powerplants": "Centrales électriques",
    "pwr": "Alimentation",
    "quantum_fuel": "Carburant quantique",
    "quantum": "Quantique",
    "radar_altitude": "Altitude radar",
    "ready_to_fire": "Prête à tirer",
    "resistance": "Résistance",
    "shields": "Boucliers",
    "shield_emitters": "Émetteurs de bouclier",
    "shield_generators": "Générateurs de bouclier",
    "shld": "Boucliers",
    "seat_name": "Siège",
    "sensors": "Capteurs",
    "speed": "Vitesse",
    "spooled": "En charge",
    "state": "État",
    "stick_shaker": "Vibreur de manche",
    "temperature": "Température",
    "thirst": "Soif",
    "thr": "Propulseurs",
    "thrust": "Propulseurs",
    "transformation": "Transformation",
    "type": "Type",
    "uec_balance": "Solde aUEC",
    "vertical_speed_indicator": "Vitesse verticale",
    "vitals": "Constantes vitales",
    "vtol": "VTOL",
    "weapons": "Armes",
    "weapon": "Arme",
    "wep": "Armes",
    "x": "X",
    "y": "Y",
    "z": "Z",
}

ENUM_LABELS = {
    "VEHICLE_TYPE_SPACESHIP": "Vaisseau spatial",
    "VEHICLE_TYPE_GROUND": "Véhicule terrestre",
    "VEHICLE_TYPE_GRAVLEV": "Gravlev",
    "VEHICLE_TYPE_BOAT": "Bateau",
    "VEHICLE_TYPE_UNSPECIFIED": "Non spécifié",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED": "Rentré",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING": "Sortie en cours",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED": "Sorti",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING": "Rentrée en cours",
    "VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED": "Non spécifié",
    "VEHICLE_MASTER_MODE_NAVIGATION": "Navigation",
    "VEHICLE_MASTER_MODE_SCM": "SCM",
    "VEHICLE_MASTER_MODE_STEALTH": "Furtif",
    "VEHICLE_MASTER_MODE_UNSPECIFIED": "Non spécifié",
    "ACTOR_LOCOMOTION_STATE_ON_FOOT": "À pied",
    "ACTOR_LOCOMOTION_STATE_EVA": "EVA",
    "ACTOR_LOCOMOTION_STATE_SEATED": "Assis",
    "ACTOR_LOCOMOTION_STATE_UNSPECIFIED": "Non spécifié",
    "ACTOR_CREW_ROLE_PILOT": "Pilote",
    "ACTOR_CREW_ROLE_GUNNER": "Tireur",
    "ACTOR_CREW_ROLE_CREW": "Équipage",
    "ACTOR_CREW_ROLE_UNSPECIFIED": "Non spécifié",
    "DOOR_OPEN_STATE_OPENED": "Ouverte",
    "DOOR_OPEN_STATE_CLOSED": "Fermée",
    "DOOR_LOCK_STATE_UNLOCKED": "Déverrouillée",
    "DOOR_LOCK_STATE_LOCKED": "Verrouillée",
    "ANNUNCIATOR_STATE_NOMINAL": "Normal",
    "ANNUNCIATOR_STATE_OFF": "Éteint",
    "ANNUNCIATOR_STATE_MINOR_FLASHING": "Alerte mineure clignotante",
    "ANNUNCIATOR_STATE_MINOR_ON": "Alerte mineure",
    "ANNUNCIATOR_STATE_MAJOR_FLASHING": "Alerte majeure clignotante",
    "ANNUNCIATOR_STATE_MAJOR_ON": "Alerte majeure",
    "ANNUNCIATOR_STATE_UNSPECIFIED": "Non spécifié",
    "COUNTERMEASURE_TYPE_DECOY": "Leurre",
    "COUNTERMEASURE_TYPE_NOISE": "Brouilleur",
    "COUNTERMEASURE_TYPE_UNSPECIFIED": "Non spécifié",
    "GAME_EVENT_TYPE_ACTOR_SPAWN": "Apparition",
    "GAME_EVENT_TYPE_ACTOR_DEAD": "Décès",
    "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT": "Prise de siège",
    "GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT": "Sortie du siège",
    "GAME_EVENT_TYPE_ACTOR_RESPAWN": "Réapparition",
    "GAME_EVENT_TYPE_ACTOR_DOWNED": "À terre",
    "GAME_EVENT_TYPE_UNSPECIFIED": "Non spécifié",
}


def flatten_telemetry(
    value: object, prefix: str = "", result: dict[str, object] | None = None
) -> dict[str, object]:
    """Convert nested protobuf JSON data to dotted paths for the dashboard."""
    if result is None:
        result = {}
    if isinstance(value, Mapping):
        for key, item in value.items():
            flatten_telemetry(item, f"{prefix}{key}.", result)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            flatten_telemetry(item, f"{prefix}{index}.", result)
    elif prefix:
        result[prefix[:-1]] = value
    return result


def section_for_path(path: str) -> str:
    if path.startswith("vehicle.state.flight.instruments") or path.startswith(
        "vehicle.state.flight.state"
    ):
        return "flight"
    if path.startswith("vehicle.state.flight.settings"):
        return "systems"
    if path.startswith(
        (
            "vehicle.state.power",
            "vehicle.state.annunciators",
            "vehicle.state.shields",
            "vehicle.state.master_mode",
            "vehicle.state.doors",
        )
    ):
        return "systems"
    if path.startswith("vehicle.state"):
        return "ship"
    if path.startswith("weapons"):
        return "weapons"
    if path.startswith(("actor.vitals", "actor.state")):
        return "pilot"
    if path.startswith("actor.environment"):
        return "environment"
    if path.startswith("events"):
        return "events"
    if path.startswith("force_feedback"):
        return "force_feedback"
    if path.startswith("turret"):
        return "turret"
    return "other"


def field_label(path: str) -> str:
    parts = path.split(".")
    leaf = parts[-1]
    label = FIELD_LABELS.get(leaf, leaf.replace("_", " ").capitalize())

    if path.startswith("weapons.weapons."):
        index = parts[2]
        item = f"Arme {int(index) + 1}"
        if leaf in {"current", "max", "enabled", "active"} and len(parts) > 4:
            label = f"{FIELD_LABELS.get(parts[-2], parts[-2])} · {label}"
        return f"{item} · {label}"
    if path.startswith("weapons.countermeasures."):
        return f"Contre-mesure {int(parts[2]) + 1} · {label}"
    if path.startswith("events.events."):
        return f"Événement {int(parts[2]) + 1} · {label}"
    if path.startswith("vehicle.state.shields.faces."):
        return f"Face {int(parts[-1]) + 1}"
    if leaf in {"current", "max", "enabled", "active", "resistance", "damping"} and len(parts) > 1:
        parent = FIELD_LABELS.get(parts[-2], parts[-2].replace("_", " ").capitalize())
        return f"{parent} · {label}"
    if leaf in {"name", "type", "state"} and len(parts) > 1:
        parent = FIELD_LABELS.get(parts[-2], parts[-2].replace("_", " ").capitalize())
        return f"{parent} · {label}"
    return label


def display_value(value: object) -> str:
    if isinstance(value, bool):
        return "ACTIF" if value else "INACTIF"
    if isinstance(value, float):
        return f"{value:.6g}"
    if isinstance(value, str):
        return ENUM_LABELS.get(value, value)
    return str(value)


def changed_values(current: dict[str, object], previous: dict[str, object]) -> dict[str, object | None]:
    """Return fields changed since the previous frame; None means the field returned to default."""
    changes: dict[str, object | None] = {}
    for key in current.keys() | previous.keys():
        if current.get(key, DEFAULT_VALUE) != previous.get(key, DEFAULT_VALUE):
            changes[key] = current[key] if key in current else None
    return changes


class TelemetryLogWriter:
    """Write changed telemetry fields as timestamped JSON Lines records."""

    def __init__(self, directory: Path | None = None) -> None:
        self.directory = directory or Path(__file__).resolve().parent / "logs"
        self.file: TextIO | None = None
        self.path: Path | None = None

    @property
    def is_active(self) -> bool:
        return self.file is not None

    def start(self) -> Path:
        if self.is_active:
            raise RuntimeError("Le journal est déjà actif.")
        self.directory.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S-%f")
        path = self.directory / f"telemetry-{timestamp}.jsonl"
        self.file = path.open("x", encoding="utf-8", newline="\n")
        self.path = path
        return path

    def record(self, changes: Mapping[str, object | None]) -> None:
        if self.file is None:
            raise RuntimeError("Le journal n’est pas actif.")
        entry = {
            "timestamp": datetime.now().astimezone().isoformat(timespec="milliseconds"),
            "changes": changes,
        }
        self.file.write(json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.file.flush()

    def stop(self) -> Path | None:
        if self.file is None:
            return self.path
        file = self.file
        self.file = None
        try:
            file.flush()
        finally:
            file.close()
        return self.path


class TelemetryConnection:
    """Owns the gRPC channel and stream on a worker thread."""

    def __init__(self, address: str, messages: queue.Queue[tuple[str, object]]) -> None:
        self.address = address
        self.messages = messages
        self.stop_event = threading.Event()
        self.channel: grpc.Channel | None = None
        self.ready_future: grpc.Future | None = None
        self.call: grpc.Call | None = None
        self.thread = threading.Thread(target=self._run, daemon=True)

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()
        if self.ready_future is not None:
            self.ready_future.cancel()
        if self.call is not None:
            self.call.cancel()
        if self.channel is not None:
            self.channel.close()

    def _run(self) -> None:
        self.channel = grpc.insecure_channel(self.address)
        try:
            if self.stop_event.is_set():
                return
            self.ready_future = grpc.channel_ready_future(self.channel)
            if self.stop_event.is_set():
                self.ready_future.cancel()
                return
            self.ready_future.result(timeout=5)
            if self.stop_event.is_set():
                return

            self.messages.put(("connected", None))
            stub = pb_grpc.GameTelemetryServiceStub(self.channel)
            self.call = stub.TelemetryStream(pb.TelemetryStreamRequest())
            if self.stop_event.is_set():
                self.call.cancel()
                return
            for frame in self.call:
                if self.stop_event.is_set():
                    break
                data = MessageToDict(
                    frame,
                    preserving_proto_field_name=True,
                    always_print_fields_with_no_presence=True,
                )
                self.messages.put(("frame", flatten_telemetry(data)))
            if not self.stop_event.is_set():
                self.messages.put(("ended", "Le jeu a fermé le flux de télémétrie."))
        except grpc.FutureTimeoutError:
            if not self.stop_event.is_set():
                self.messages.put(
                    ("error", f"Aucun serveur gRPC ne répond à {self.address} (délai de connexion dépassé).")
                )
        except grpc.RpcError as error:
            if not self.stop_event.is_set():
                detail = error.details() or "erreur gRPC sans détail"
                self.messages.put(("error", f"Erreur gRPC {error.code().name}: {detail}"))
        finally:
            if self.channel is not None:
                self.channel.close()
            self.messages.put(("finished", None))


class TelemetryViewer:
    def __init__(self, root: tk.Tk, address: str) -> None:
        self.root = root
        self.messages: queue.Queue[tuple[str, object]] = queue.Queue()
        self.connection: TelemetryConnection | None = None
        self.latest_values: dict[str, object] = {}
        self.rows: dict[str, tuple[tk.Label, tk.Label]] = {}
        self.log_writer = TelemetryLogWriter()
        self.log_needs_snapshot = False
        self.frame_count = 0
        self.connected_at: float | None = None
        self.has_received_frame = False
        self.panel_bodies: dict[str, tk.Frame] = {}
        self.panel_placeholders: dict[str, tk.Label] = {}

        root.title("Star Citizen | Flight Telemetry")
        root.geometry("1360x860")
        root.minsize(1000, 650)
        root.configure(background=BACKGROUND)

        style = ttk.Style(root)
        style.theme_use("clam")
        style.configure(
            "Telemetry.Vertical.TScrollbar",
            background=PANEL,
            troughcolor=BACKGROUND,
            bordercolor=BACKGROUND,
            arrowcolor=ACCENT,
        )

        header = tk.Frame(root, bg=BACKGROUND, padx=16, pady=12)
        header.pack(fill=tk.X)
        title_block = tk.Frame(header, bg=BACKGROUND)
        title_block.pack(side=tk.LEFT, fill=tk.X, expand=True)
        tk.Label(
            title_block,
            text="FLIGHT DECK  /  TELEMETRY",
            bg=BACKGROUND,
            fg=ACCENT,
            font=("Consolas", 17, "bold"),
        ).pack(anchor=tk.W)
        tk.Label(
            title_block,
            text="STAR CITIZEN  ·  LOCAL DATA LINK  ·  READ ONLY",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Consolas", 9),
        ).pack(anchor=tk.W, pady=(2, 0))

        self.status = tk.StringVar(value="DÉCONNECTÉ")
        self.status_label = tk.Label(
            header,
            textvariable=self.status,
            bg=BACKGROUND,
            fg=WARNING,
            font=("Consolas", 10, "bold"),
            padx=12,
        )
        self.status_label.pack(side=tk.RIGHT)

        toolbar = tk.Frame(root, bg=PANEL, padx=12, pady=9)
        toolbar.pack(fill=tk.X, padx=16, pady=(0, 9))
        tk.Label(toolbar, text="ADRESSE", bg=PANEL, fg=MUTED, font=("Consolas", 9, "bold")).pack(
            side=tk.LEFT, padx=(0, 8)
        )
        self.address_entry = tk.Entry(
            toolbar,
            width=24,
            bg=PANEL_INNER,
            fg=TEXT,
            insertbackground=ACCENT,
            relief=tk.FLAT,
            font=("Consolas", 10),
        )
        self.address_entry.insert(0, address)
        self.address_entry.pack(side=tk.LEFT, ipady=5, padx=(0, 8))
        self.connect_button = self._toolbar_button(toolbar, "CONNECTER", self.connect)
        self.disconnect_button = self._toolbar_button(toolbar, "DÉCONNECTER", self.disconnect)
        self.disconnect_button.configure(state=tk.DISABLED)
        self.log_button = self._toolbar_button(toolbar, "DÉMARRER LE LOG", self.toggle_logging)
        self.log_status = tk.StringVar(value="LOG INACTIF")
        tk.Label(
            toolbar,
            textvariable=self.log_status,
            bg=PANEL,
            fg=MUTED,
            font=("Consolas", 9),
        ).pack(side=tk.RIGHT, padx=(8, 0))

        self.dashboard = tk.Canvas(
            root,
            bg=BACKGROUND,
            highlightthickness=0,
            borderwidth=0,
        )
        scrollbar = ttk.Scrollbar(
            root,
            orient=tk.VERTICAL,
            command=self.dashboard.yview,
            style="Telemetry.Vertical.TScrollbar",
        )
        self.dashboard.configure(yscrollcommand=scrollbar.set)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y, padx=(0, 8), pady=(0, 8))
        self.dashboard.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=(16, 0), pady=(0, 8))

        self.dashboard_content = tk.Frame(self.dashboard, bg=BACKGROUND, padx=2, pady=2)
        self.dashboard_window = self.dashboard.create_window(
            (0, 0), window=self.dashboard_content, anchor="nw"
        )
        self.dashboard_content.bind("<Configure>", self._update_scroll_region)
        self.dashboard.bind("<Configure>", self._resize_dashboard_content)
        self.root.bind_all("<MouseWheel>", self._scroll_dashboard)

        columns: list[tk.Frame] = []
        for column_index in range(3):
            column = tk.Frame(self.dashboard_content, bg=BACKGROUND)
            column.grid(row=0, column=column_index, sticky="nsew", padx=5)
            self.dashboard_content.grid_columnconfigure(column_index, weight=1, uniform="dashboard")
            columns.append(column)
        self.dashboard_content.grid_rowconfigure(0, weight=1)

        for section, title, column_index in SECTION_CONFIG:
            self._create_panel(columns[column_index], section, title)

        self.footer = tk.StringVar(value="EN ATTENTE DE TRAMES  ·  0 CHAMP")
        tk.Label(
            root,
            textvariable=self.footer,
            bg=BACKGROUND,
            fg=MUTED,
            font=("Consolas", 9),
            anchor=tk.W,
            padx=16,
            pady=6,
        ).pack(fill=tk.X, side=tk.BOTTOM)

        self.root.protocol("WM_DELETE_WINDOW", self.close)
        self.root.after(100, self._process_messages)

    @staticmethod
    def _toolbar_button(parent: tk.Widget, text: str, command: Callable[[], None]) -> tk.Button:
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
            padx=12,
            pady=7,
            font=("Consolas", 9, "bold"),
            cursor="hand2",
        )
        button.pack(side=tk.LEFT, padx=(0, 7))
        return button

    def _create_panel(self, parent: tk.Frame, section: str, title: str) -> None:
        card = tk.Frame(
            parent,
            bg=PANEL,
            highlightbackground=PANEL_EDGE,
            highlightcolor=PANEL_EDGE,
            highlightthickness=1,
        )
        card.pack(fill=tk.X, pady=(0, 10))
        tk.Label(
            card,
            text=f"▸  /{title}",
            bg=PANEL,
            fg=ACCENT,
            font=("Consolas", 9, "bold"),
            anchor=tk.W,
            padx=10,
            pady=9,
        ).pack(fill=tk.X)
        tk.Frame(card, bg=PANEL_EDGE, height=1).pack(fill=tk.X)
        body = tk.Frame(card, bg=PANEL, padx=9, pady=7)
        body.pack(fill=tk.X)
        self.panel_bodies[section] = body
        self._set_panel_placeholder(section)

    def _set_panel_placeholder(self, section: str) -> None:
        body = self.panel_bodies[section]
        if not body.winfo_children():
            placeholder = tk.Label(
                body,
                text="EN ATTENTE DE DONNÉES",
                bg=PANEL,
                fg=MUTED,
                font=("Consolas", 8),
                anchor=tk.W,
                pady=3,
            )
            placeholder.pack(fill=tk.X)
            self.panel_placeholders[section] = placeholder

    def _update_scroll_region(self, event: tk.Event) -> None:
        self.dashboard.configure(scrollregion=(0, 0, event.width, event.height))

    def _resize_dashboard_content(self, event: tk.Event) -> None:
        self.dashboard.itemconfigure(self.dashboard_window, width=event.width)

    def _scroll_dashboard(self, event: tk.Event) -> None:
        self.dashboard.yview_scroll(int(-event.delta / 120), "units")

    def _clear_dashboard(self) -> None:
        self.rows.clear()
        for section, body in self.panel_bodies.items():
            for child in body.winfo_children():
                child.destroy()
            self._set_panel_placeholder(section)

    def connect(self) -> None:
        address = self.address_entry.get().strip()
        if not address:
            self._set_status("SAISIS UNE ADRESSE HÔTE:PORT", WARNING)
            return
        self.latest_values.clear()
        self.frame_count = 0
        self.connected_at = None
        self.has_received_frame = False
        self._clear_dashboard()
        self.footer.set("EN ATTENTE DE TRAMES  ·  0 CHAMP")
        self._set_status(f"CONNEXION À {address}…", WARNING)
        self.connect_button.configure(state=tk.DISABLED)
        self.address_entry.configure(state=tk.DISABLED)
        self.disconnect_button.configure(state=tk.NORMAL)
        self.connection = TelemetryConnection(address, self.messages)
        self.connection.start()

    def disconnect(self) -> None:
        self.connected_at = None
        if self.connection is not None:
            self.connection.stop()
        self._set_status("DÉCONNEXION…", WARNING)
        self.disconnect_button.configure(state=tk.DISABLED)

    def toggle_logging(self) -> None:
        if self.log_writer.is_active:
            try:
                path = self.log_writer.stop()
            except OSError as error:
                self.log_needs_snapshot = False
                self.log_button.configure(text="DÉMARRER LE LOG")
                self.log_status.set(f"ERREUR LOG : {error}")
                return
            self.log_needs_snapshot = False
            self.log_button.configure(text="DÉMARRER LE LOG")
            self.log_status.set(f"LOG ARRÊTÉ : {self._relative_log_path(path)}")
            return

        try:
            path = self.log_writer.start()
        except OSError as error:
            self.log_status.set(f"ERREUR LOG : {error}")
            return
        self.log_needs_snapshot = True
        self.log_button.configure(text="ARRÊTER LE LOG")
        self.log_status.set(f"LOG ACTIF : {self._relative_log_path(path)}")

    @staticmethod
    def _relative_log_path(path: Path | None) -> str:
        if path is None:
            return "aucun fichier"
        try:
            return str(path.relative_to(Path(__file__).resolve().parent))
        except ValueError:
            return str(path)

    def close(self) -> None:
        if self.connection is not None:
            self.connection.stop()
        if self.log_writer.is_active:
            try:
                self.log_writer.stop()
            except OSError as error:
                from tkinter import messagebox

                messagebox.showerror("Erreur du journal", f"Impossible de fermer le fichier log : {error}")
        self.root.destroy()

    def _set_status(self, text: str, color: str) -> None:
        self.status.set(text)
        self.status_label.configure(fg=color)

    def _process_messages(self) -> None:
        while True:
            try:
                kind, payload = self.messages.get_nowait()
            except queue.Empty:
                break

            if kind == "connected":
                self.connected_at = time.monotonic()
                self._set_status("SERVEUR CONNECTÉ · EN ATTENTE DE TRAMES", ACCENT)
            elif kind == "frame":
                self._show_frame(payload)
            elif kind == "error":
                self.connected_at = None
                self._set_status(str(payload), ERROR)
            elif kind == "ended":
                self.connected_at = None
                self._set_status(str(payload), WARNING)
            elif kind == "finished":
                self.connection = None
                self.connect_button.configure(state=tk.NORMAL)
                self.address_entry.configure(state=tk.NORMAL)
                self.disconnect_button.configure(state=tk.DISABLED)
                if self.status.get() == "DÉCONNEXION…":
                    self._set_status("DÉCONNECTÉ", WARNING)

        if self.connected_at is not None and not self.has_received_frame:
            if time.monotonic() - self.connected_at >= 15:
                self._set_status(
                    "SERVEUR JOIGNABLE · AUCUNE TRAME, APPARAIS EN JEU",
                    WARNING,
                )
        self.root.after(100, self._process_messages)

    def _update_value(self, key: str, value: object) -> None:
        section = section_for_path(key)
        body = self.panel_bodies[section]
        if key not in self.rows:
            placeholder = self.panel_placeholders.pop(section, None)
            if placeholder is not None:
                placeholder.destroy()
            row = tk.Frame(body, bg=PANEL)
            row.pack(fill=tk.X, pady=3)
            label = tk.Label(
                row,
                text=field_label(key),
                bg=PANEL,
                fg=MUTED,
                font=("Consolas", 8),
                anchor=tk.W,
                justify=tk.LEFT,
                wraplength=230,
            )
            label.pack(side=tk.LEFT, fill=tk.X, expand=True)
            value_label = tk.Label(
                row,
                bg=PANEL,
                fg=TEXT,
                font=("Consolas", 9, "bold"),
                anchor=tk.E,
                justify=tk.RIGHT,
                wraplength=260,
            )
            value_label.pack(side=tk.RIGHT, padx=(8, 0))
            self.rows[key] = (label, value_label)
        value_label = self.rows[key][1]
        if value == DEFAULT_VALUE:
            value_label.configure(text=DEFAULT_VALUE, fg=MUTED)
        else:
            rendered = display_value(value)
            color = ERROR if isinstance(value, str) and "MAJOR" in value else TEXT
            if isinstance(value, bool) and value:
                color = ACCENT
            value_label.configure(text=rendered, fg=color)

    def _show_frame(self, values: object) -> None:
        if not isinstance(values, dict):
            return
        self.has_received_frame = True
        self.frame_count += 1
        changes = changed_values(values, self.latest_values)
        for key in sorted(changes):
            value = values.get(key, DEFAULT_VALUE)
            self._update_value(key, value)
        self.latest_values = values
        self.footer.set(f"FLUX ACTIF  ·  {self.frame_count:,} TRAMES  ·  {len(values)} CHAMPS")
        self._set_status("TÉLÉMÉTRIE EN DIRECT  ·  LECTURE SEULE", ACCENT)
        if self.log_writer.is_active:
            log_changes = values if self.log_needs_snapshot else changes
            if not log_changes:
                return
            try:
                self.log_writer.record(log_changes)
                self.log_needs_snapshot = False
            except OSError as error:
                path = self.log_writer.path
                try:
                    path = self.log_writer.stop()
                except OSError as close_error:
                    error = OSError(f"{error}; fermeture du fichier impossible : {close_error}")
                self.log_needs_snapshot = False
                self.log_button.configure(text="DÉMARRER LE LOG")
                self.log_status.set(f"ERREUR D’ÉCRITURE LOG : {error} · {self._relative_log_path(path)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Afficher la télémétrie locale de Star Citizen.")
    parser.add_argument("--address", default=DEFAULT_ADDRESS, help="Adresse gRPC (défaut : %(default)s)")
    args = parser.parse_args()
    root = tk.Tk()
    TelemetryViewer(root, args.address)
    root.mainloop()


if __name__ == "__main__":
    main()
