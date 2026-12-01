"""Dark tablet-style desktop viewer for Star Citizen's read-only telemetry."""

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
from typing import Callable, TextIO

import grpc
from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
import sc_telemetry_v1_pb2_grpc as pb_grpc
from dashboard import (
    ACCENT,
    BACKGROUND,
    DEFAULT_VALUE,
    MUTED,
    PANEL,
    PANEL_INNER,
    PANEL_EDGE,
    TEXT,
    TelemetryDashboard,
    WARNING,
)


DEFAULT_ADDRESS = "127.0.0.1:2942"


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
            raise RuntimeError("The log is already active.")
        self.directory.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.now().astimezone().strftime("%Y%m%d-%H%M%S-%f")
        path = self.directory / f"telemetry-{timestamp}.jsonl"
        self.file = path.open("x", encoding="utf-8", newline="\n")
        self.path = path
        return path

    def record(self, changes: Mapping[str, object | None]) -> None:
        if self.file is None:
            raise RuntimeError("The log is not active.")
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
                self.messages.put(("ended", "The game closed the telemetry stream."))
        except grpc.FutureTimeoutError:
            if not self.stop_event.is_set():
                self.messages.put(
                    ("error", f"No gRPC server responded at {self.address} (connection timed out).")
                )
        except grpc.RpcError as error:
            if not self.stop_event.is_set():
                detail = error.details() or "gRPC error without details"
                self.messages.put(("error", f"gRPC error {error.code().name}: {detail}"))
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

        root.title("Star Citizen | Flight Telemetry")
        root.geometry("1440x920")
        root.minsize(1000, 680)
        root.configure(background=BACKGROUND)

        header = tk.Frame(root, bg=BACKGROUND, padx=16, pady=10)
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

        self.status = tk.StringVar(value="DISCONNECTED")
        self.status_label = tk.Label(
            header,
            textvariable=self.status,
            bg=BACKGROUND,
            fg=WARNING,
            font=("Consolas", 10, "bold"),
            padx=12,
        )
        self.status_label.pack(side=tk.RIGHT)

        toolbar = tk.Frame(root, bg=PANEL, padx=12, pady=8)
        toolbar.pack(fill=tk.X, padx=16, pady=(0, 8))
        tk.Label(toolbar, text="ADDRESS", bg=PANEL, fg=MUTED, font=("Consolas", 9, "bold")).pack(
            side=tk.LEFT, padx=(0, 8)
        )
        self.address_entry = tk.Entry(
            toolbar,
            width=23,
            bg=PANEL_INNER,
            fg=TEXT,
            insertbackground=ACCENT,
            relief=tk.FLAT,
            font=("Consolas", 10),
        )
        self.address_entry.insert(0, address)
        self.address_entry.pack(side=tk.LEFT, ipady=5, padx=(0, 8))
        self.connect_button = self._toolbar_button(toolbar, "CONNECT", self.connect)
        self.disconnect_button = self._toolbar_button(toolbar, "DISCONNECT", self.disconnect)
        self.disconnect_button.configure(state=tk.DISABLED)
        self.log_button = self._toolbar_button(toolbar, "START LOG", self.toggle_logging)
        self.log_status = tk.StringVar(value="LOG INACTIVE")
        tk.Label(
            toolbar,
            textvariable=self.log_status,
            bg=PANEL,
            fg=MUTED,
            font=("Consolas", 9),
        ).pack(side=tk.RIGHT, padx=(8, 0))

        self.dashboard = TelemetryDashboard(root)
        self.dashboard.pack(fill=tk.BOTH, expand=True, padx=16, pady=(0, 7))

        self.footer = tk.StringVar(value="WAITING FOR FRAMES  ·  0 FIELDS")
        tk.Label(
            root,
            textvariable=self.footer,
            bg=BACKGROUND,
            fg=MUTED,
            font=("Consolas", 9),
            anchor=tk.W,
            padx=16,
            pady=5,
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
            padx=11,
            pady=6,
            font=("Consolas", 9, "bold"),
            cursor="hand2",
        )
        button.pack(side=tk.LEFT, padx=(0, 7))
        return button

    def connect(self) -> None:
        address = self.address_entry.get().strip()
        if not address:
            self._set_status("ENTER A HOST:PORT ADDRESS", WARNING)
            return
        self.latest_values.clear()
        self.frame_count = 0
        self.connected_at = None
        self.has_received_frame = False
        self.dashboard.clear_values()
        self.footer.set("WAITING FOR FRAMES  ·  0 FIELDS")
        self._set_status(f"CONNECTING TO {address}…", WARNING)
        self.connect_button.configure(state=tk.DISABLED)
        self.address_entry.configure(state=tk.DISABLED)
        self.disconnect_button.configure(state=tk.NORMAL)
        self.connection = TelemetryConnection(address, self.messages)
        self.connection.start()

    def disconnect(self) -> None:
        self.connected_at = None
        if self.connection is not None:
            self.connection.stop()
        self._set_status("DISCONNECTING…", WARNING)
        self.disconnect_button.configure(state=tk.DISABLED)

    def toggle_logging(self) -> None:
        if self.log_writer.is_active:
            try:
                path = self.log_writer.stop()
            except OSError as error:
                self.log_needs_snapshot = False
                self.log_button.configure(text="START LOG")
                self.log_status.set(f"LOG ERROR: {error}")
                return
            self.log_needs_snapshot = False
            self.log_button.configure(text="START LOG")
            self.log_status.set(f"LOG STOPPED: {self._relative_log_path(path)}")
            return

        try:
            path = self.log_writer.start()
        except OSError as error:
            self.log_status.set(f"LOG ERROR: {error}")
            return
        self.log_needs_snapshot = True
        self.log_button.configure(text="STOP LOG")
        self.log_status.set(f"LOG ACTIVE: {self._relative_log_path(path)}")

    @staticmethod
    def _relative_log_path(path: Path | None) -> str:
        if path is None:
            return "no file"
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

                messagebox.showerror("Log error", f"Could not close the log file: {error}")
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
                self._set_status("SERVER CONNECTED · WAITING FOR FRAMES", ACCENT)
            elif kind == "frame":
                self._show_frame(payload)
            elif kind == "error":
                self.connected_at = None
                self._set_status(str(payload), WARNING)
            elif kind == "ended":
                self.connected_at = None
                self._set_status(str(payload), WARNING)
            elif kind == "finished":
                self.connection = None
                self.connect_button.configure(state=tk.NORMAL)
                self.address_entry.configure(state=tk.NORMAL)
                self.disconnect_button.configure(state=tk.DISABLED)
                if self.status.get() == "DISCONNECTING…":
                    self._set_status("DISCONNECTED", WARNING)

        if self.connected_at is not None and not self.has_received_frame:
            if time.monotonic() - self.connected_at >= 15:
                self._set_status("SERVER REACHABLE · NO FRAMES, SPAWN IN GAME", WARNING)
        self.root.after(100, self._process_messages)

    def _show_frame(self, values: object) -> None:
        if not isinstance(values, dict):
            return
        self.has_received_frame = True
        self.frame_count += 1
        changes = changed_values(values, self.latest_values)
        self.latest_values = values
        self.dashboard.update_values(values)
        self.footer.set(f"STREAM ACTIVE  ·  {self.frame_count:,} FRAMES  ·  {len(values)} FIELDS")
        self._set_status("LIVE TELEMETRY  ·  READ ONLY", ACCENT)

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
                    error = OSError(f"{error}; could not close file: {close_error}")
                self.log_needs_snapshot = False
                self.log_button.configure(text="START LOG")
                self.log_status.set(f"LOG WRITE ERROR: {error} · {self._relative_log_path(path)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Display local Star Citizen telemetry.")
    parser.add_argument("--address", default=DEFAULT_ADDRESS, help="gRPC address (default: %(default)s)")
    args = parser.parse_args()
    from web_app import run_web_app

    run_web_app(args.address)


if __name__ == "__main__":
    main()
