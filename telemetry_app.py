"""Local desktop viewer for Star Citizen's read-only gRPC telemetry stream."""

from __future__ import annotations

import argparse
import json
import queue
import threading
import time
import tkinter as tk
from collections.abc import Mapping
from datetime import datetime
from pathlib import Path
from tkinter import ttk
from typing import TextIO

import grpc
from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
import sc_telemetry_v1_pb2_grpc as pb_grpc


DEFAULT_ADDRESS = "127.0.0.1:2942"
DEFAULT_VALUE = "(non transmis — valeur par défaut)"


def flatten_telemetry(value: object, prefix: str = "", result: dict[str, object] | None = None) -> dict[str, object]:
    """Convert nested protobuf JSON data to dotted paths for the table."""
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


def display_value(value: object) -> str:
    if isinstance(value, bool):
        return "Oui" if value else "Non"
    if isinstance(value, float):
        return f"{value:.6g}"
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
                data = MessageToDict(frame, preserving_proto_field_name=True)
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
        self.log_writer = TelemetryLogWriter()
        self.log_needs_snapshot = False
        self.frame_count = 0
        self.connected_at: float | None = None
        self.has_received_frame = False

        root.title("Star Citizen — Télémétrie")
        root.geometry("1000x680")
        root.minsize(720, 440)

        container = ttk.Frame(root, padding=16)
        container.pack(fill=tk.BOTH, expand=True)
        ttk.Label(container, text="TÉLÉMÉTRIE STAR CITIZEN", font=("Segoe UI", 18, "bold")).pack(anchor=tk.W)
        ttk.Label(
            container,
            text="Lecture locale du flux de télémétrie du jeu — aucune commande n’est envoyée.",
        ).pack(anchor=tk.W, pady=(2, 14))

        controls = ttk.Frame(container)
        controls.pack(fill=tk.X, pady=(0, 10))
        ttk.Label(controls, text="Adresse gRPC :").pack(side=tk.LEFT)
        self.address_entry = ttk.Entry(controls, width=28)
        self.address_entry.insert(0, address)
        self.address_entry.pack(side=tk.LEFT, padx=(8, 8))
        self.connect_button = ttk.Button(controls, text="Connecter", command=self.connect)
        self.connect_button.pack(side=tk.LEFT)
        self.disconnect_button = ttk.Button(
            controls, text="Déconnecter", command=self.disconnect, state=tk.DISABLED
        )
        self.disconnect_button.pack(side=tk.LEFT, padx=(8, 0))

        log_controls = ttk.Frame(container)
        log_controls.pack(fill=tk.X, pady=(0, 10))
        self.log_button = ttk.Button(log_controls, text="Démarrer le log", command=self.toggle_logging)
        self.log_button.pack(side=tk.LEFT)
        self.log_status = tk.StringVar(value="Log désactivé.")
        ttk.Label(log_controls, textvariable=self.log_status).pack(side=tk.LEFT, padx=(10, 0))

        self.status = tk.StringVar(value="Déconnecté")
        self.status_label = ttk.Label(container, textvariable=self.status)
        self.status_label.pack(anchor=tk.W, pady=(0, 8))

        table_frame = ttk.Frame(container)
        table_frame.pack(fill=tk.BOTH, expand=True)
        self.table = ttk.Treeview(table_frame, columns=("path", "value"), show="headings")
        self.table.heading("path", text="Champ")
        self.table.heading("value", text="Valeur")
        self.table.column("path", width=420, minwidth=200, stretch=True)
        self.table.column("value", width=420, minwidth=160, stretch=True)
        scrollbar = ttk.Scrollbar(table_frame, orient=tk.VERTICAL, command=self.table.yview)
        self.table.configure(yscrollcommand=scrollbar.set)
        self.table.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)

        self.footer = tk.StringVar(value="En attente de connexion.")
        ttk.Label(container, textvariable=self.footer).pack(anchor=tk.W, pady=(8, 0))

        self.root.protocol("WM_DELETE_WINDOW", self.close)
        self.root.after(100, self._process_messages)

    def connect(self) -> None:
        address = self.address_entry.get().strip()
        if not address:
            self.status.set("Saisis une adresse au format hôte:port.")
            return
        self.latest_values.clear()
        self.frame_count = 0
        self.connected_at = None
        self.has_received_frame = False
        for item in self.table.get_children():
            self.table.delete(item)
        self.footer.set("Aucune trame reçue.")
        self.status.set(f"Connexion à {address}…")
        self.connect_button.configure(state=tk.DISABLED)
        self.address_entry.configure(state=tk.DISABLED)
        self.disconnect_button.configure(state=tk.NORMAL)
        self.connection = TelemetryConnection(address, self.messages)
        self.connection.start()

    def disconnect(self) -> None:
        self.connected_at = None
        if self.connection is not None:
            self.connection.stop()
        self.status.set("Déconnexion…")
        self.disconnect_button.configure(state=tk.DISABLED)

    def toggle_logging(self) -> None:
        if self.log_writer.is_active:
            try:
                path = self.log_writer.stop()
            except OSError as error:
                self.log_needs_snapshot = False
                self.log_button.configure(text="Démarrer le log")
                self.log_status.set(f"Erreur lors de la fermeture du log : {error}")
                return
            self.log_needs_snapshot = False
            self.log_button.configure(text="Démarrer le log")
            self.log_status.set(f"Log arrêté : {self._relative_log_path(path)}")
            return

        try:
            path = self.log_writer.start()
        except OSError as error:
            self.log_status.set(f"Impossible de démarrer le log : {error}")
            return
        self.log_needs_snapshot = True
        self.log_button.configure(text="Arrêter le log")
        self.log_status.set(f"Log actif : {self._relative_log_path(path)}")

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

    def _process_messages(self) -> None:
        while True:
            try:
                kind, payload = self.messages.get_nowait()
            except queue.Empty:
                break

            if kind == "connected":
                self.connected_at = time.monotonic()
                self.status.set("Connecté — en attente des trames (elles commencent après l’apparition en jeu).")
            elif kind == "frame":
                self._show_frame(payload)
            elif kind == "error":
                self.connected_at = None
                self.status.set(str(payload))
            elif kind == "ended":
                self.connected_at = None
                self.status.set(str(payload))
            elif kind == "finished":
                self.connection = None
                self.connect_button.configure(state=tk.NORMAL)
                self.address_entry.configure(state=tk.NORMAL)
                self.disconnect_button.configure(state=tk.DISABLED)
                if self.status.get() == "Déconnexion…":
                    self.status.set("Déconnecté")

        if self.connected_at is not None and not self.has_received_frame:
            if time.monotonic() - self.connected_at >= 15:
                self.status.set(
                    "Serveur joignable, aucune trame reçue : vérifie que tu as spawné dans le jeu."
                )
        self.root.after(100, self._process_messages)

    def _show_frame(self, values: object) -> None:
        if not isinstance(values, dict):
            return
        self.has_received_frame = True
        self.frame_count += 1
        changes = changed_values(values, self.latest_values)
        for key in sorted(changes):
            value = values.get(key, DEFAULT_VALUE)
            rendered = display_value(value) if key in values else DEFAULT_VALUE
            if self.table.exists(key):
                self.table.item(key, values=(key, rendered))
            else:
                self.table.insert("", tk.END, iid=key, values=(key, rendered))
        self.latest_values = values
        self.footer.set(f"{self.frame_count:,} trames reçues.")
        self.status.set("Connecté — flux de télémétrie actif.")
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
                self.log_button.configure(text="Démarrer le log")
                self.log_status.set(f"Erreur d’écriture du log : {error} (fichier : {self._relative_log_path(path)})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Afficher la télémétrie locale de Star Citizen.")
    parser.add_argument("--address", default=DEFAULT_ADDRESS, help="Adresse gRPC (défaut : %(default)s)")
    args = parser.parse_args()
    root = tk.Tk()
    TelemetryViewer(root, args.address)
    root.mainloop()


if __name__ == "__main__":
    main()
