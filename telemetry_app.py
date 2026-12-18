"""gRPC connection, frame decoding and logging for Star Citizen's read-only telemetry."""

from __future__ import annotations

import argparse
import json
import queue
import sys
import threading
import traceback
from collections.abc import Callable, Mapping
from datetime import datetime
from pathlib import Path
from typing import TextIO

import grpc
from google.protobuf.json_format import MessageToDict

from game_schema import PRIVATE_PATHS, SKIPPED_PREFIXES, StreamSchema, app_schema, new_fields
from telemetry_passphrase import auth_problem
from app_paths import data_dir, is_packaged, resource_dir, unblock_libraries
from dashboard import DEFAULT_VALUE


DEFAULT_ADDRESS = "127.0.0.1:2942"

# What the status line says when the game refuses the passphrase (auth_problem() reasons).
AUTH_STATUS = {
    "missing": "THE GAME ASKS FOR A PASSPHRASE · TURN ON GAME TELEMETRY IN THE GAME'S OPTIONS, OR TYPE IT IN SETTINGS → TELEMETRY",
    "wrong": "THE GAME REFUSED THE PASSPHRASE · CHECK SETTINGS → TELEMETRY",
    "not-yet": "THE GAME HAS NO PASSPHRASE YET · RETRYING…",
    "too-many": "TOO MANY WRONG PASSPHRASES · RETRYING…",
    "changed": "THE GAME MADE A NEW PASSPHRASE · RECONNECTING…",
}
# Refusals the app retries on its own (a few times): the game is about to accept it.
RETRIED_AUTH_PROBLEMS = frozenset({"not-yet", "too-many", "changed"})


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


def frame_values(data: Mapping[str, object]) -> dict[str, object]:
    """A decoded frame as dotted paths, without the player's name or the frame header."""
    return {
        path: value
        for path, value in flatten_telemetry(data).items()
        if path not in PRIVATE_PATHS and not path.startswith(SKIPPED_PREFIXES)
    }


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
        self.directory = directory or data_dir() / "logs"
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

    def __init__(
        self,
        address: str,
        messages: queue.Queue[tuple[str, object]],
        schema: Callable[[], StreamSchema] | None = None,
        passphrase: Callable[[], str | None] | None = None,
    ) -> None:
        self.address = address
        self.messages = messages
        # The game's passphrase (5.0 and later), read on the worker thread at each connection;
        # sent as 'authorization: Bearer <passphrase>' and never logged.
        self.load_passphrase = passphrase or (lambda: None)
        self.passphrase_sent = False
        # Frames arrived: a stream that then stops while the game still runs may mean a new passphrase (REGENERATE).
        self.streamed = False
        # Why the game refused the call (auth_problem() reasons, "missing" when none was sent), or None.
        self.auth_problem: str | None = None
        # Reads the game's own schema (StarCitizen.exe) on the worker thread; the app's when None.
        self.load_schema = schema or app_schema
        self.schema: StreamSchema | None = None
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

    def _schema(self) -> StreamSchema:
        try:
            return self.load_schema()
        except Exception as error:  # noqa: BLE001 - never lose the stream over the schema
            print(f"Could not read the game's telemetry schema ({error}); using the app's.", flush=True)
            return app_schema()

    def _passphrase(self) -> str | None:
        try:
            return self.load_passphrase()
        except Exception as error:  # noqa: BLE001 - try without it: the game says if it needs one
            print(f"Could not read the telemetry passphrase ({type(error).__name__}).", flush=True)
            return None

    def _auth_status(self, error: grpc.RpcError) -> str | None:
        detail = error.details() or ""
        problem = auth_problem(detail)
        if problem is None and error.code() == grpc.StatusCode.UNAUTHENTICATED:
            problem = "wrong"
        if problem == "wrong" and not self.passphrase_sent:
            problem = "missing"
        self.auth_problem = problem
        return AUTH_STATUS.get(problem) if problem else None

    def _new_fields(self) -> list[str]:
        try:
            return new_fields(self.schema)
        except Exception:  # noqa: BLE001 - only a notice: never lose the stream over it
            return []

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
            self.schema = self._schema()
            print(f"Telemetry decoded with the {self.schema.source} schema.", flush=True)
            self.messages.put(("schema", {"source": self.schema.source, "newFields": self._new_fields()}))
            stream = self.channel.unary_stream(
                self.schema.path,
                request_serializer=lambda request: request,
                response_deserializer=self.schema.response,
            )
            passphrase = self._passphrase()
            self.passphrase_sent = passphrase is not None
            metadata = (("authorization", f"Bearer {passphrase}"),) if passphrase is not None else None
            self.call = stream(self.schema.request, metadata=metadata)
            if self.stop_event.is_set():
                self.call.cancel()
                return
            for frame in self.call:
                if self.stop_event.is_set():
                    break
                self.streamed = True
                data = MessageToDict(
                    frame,
                    preserving_proto_field_name=True,
                    always_print_fields_with_no_presence=True,
                )
                self.messages.put(("frame", frame_values(data)))
            if not self.stop_event.is_set():
                self.messages.put(("ended", "The game closed the telemetry stream."))
        except grpc.FutureTimeoutError:
            if not self.stop_event.is_set():
                self.messages.put(
                    ("error", f"No gRPC server responded at {self.address} (connection timed out).")
                )
        except grpc.RpcError as error:
            if not self.stop_event.is_set():
                status = self._auth_status(error)
                if status is None:
                    detail = error.details() or "gRPC error without details"
                    status = f"gRPC error {error.code().name}: {detail}"
                self.messages.put(("error", status))
        finally:
            if self.channel is not None:
                self.channel.close()
            self.messages.put(("finished", None))


def _packaged_output() -> Path | None:
    """The packaged app has no console: what Python would print goes to logs/app.log instead."""
    if not is_packaged() or sys.stderr is not None:
        return None
    path = data_dir() / "logs" / "app.log"
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        stream = path.open("w", encoding="utf-8", buffering=1)
    except OSError:
        return None
    sys.stdout = sys.stderr = stream
    return path


def _show_startup_error(error: BaseException, log: Path | None) -> None:
    """Without a console, a failed start would vanish without a word: say it in a message box."""
    import ctypes

    where = f"\n\nDetails: {log}" if log is not None else ""
    hint = ""
    if "Python.Runtime" in str(error):
        hint = (
            "\n\nWindows may be blocking the app's files because they were downloaded. "
            "Right-click the downloaded zip, choose Properties, tick Unblock, click OK, "
            "then unzip it again."
        )
    text = f"Citizen Telemetry could not start.\n\n{type(error).__name__}: {error}{hint}{where}"
    ctypes.windll.user32.MessageBoxW(None, text, "Citizen Telemetry", 0x10)  # MB_ICONERROR


def _apply_update(arguments: list[str]) -> None:
    """Run by the new .exe from _update: swap the files in, then start the app again."""
    from app_updates import run_apply_update

    try:
        run_apply_update(arguments)
    except Exception as error:  # noqa: BLE001 - the old files are back; say what happened
        traceback.print_exc()
        import ctypes

        text = f"The update could not be installed; the app was left as it was.\n\n{type(error).__name__}: {error}"
        ctypes.windll.user32.MessageBoxW(None, text, "Citizen Telemetry", 0x10)
        sys.exit(1)


def main() -> None:
    log = _packaged_output()
    if len(sys.argv) == 4 and sys.argv[1] == "--apply-update":
        _apply_update(sys.argv[2:])
        return
    parser = argparse.ArgumentParser(description="Display local Star Citizen telemetry.")
    parser.add_argument("--address", default=DEFAULT_ADDRESS, help="gRPC address (default: %(default)s)")
    args = parser.parse_args()
    try:
        if is_packaged():
            unblock_libraries(resource_dir())
        from web_app import run_web_app

        run_web_app(args.address)
    except Exception as error:
        if not is_packaged():
            raise
        traceback.print_exc()
        _show_startup_error(error, log)
        sys.exit(1)


if __name__ == "__main__":
    main()
