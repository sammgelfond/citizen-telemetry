"""The telemetry schema built into StarCitizen.exe, used to decode what the game sends.

The game embeds the descriptors of its gRPC telemetry service (``sc/game/telemetry/v1/types.proto``
and ``api.proto``) in its executable. At each connection the app reads them (read only, under a
second) and decodes the stream with them, so a field CIG adds in a patch reaches the dashboard's
pickers, the alerts and the logs without a new version of the app. When they cannot be read, the
app's own ``sc_telemetry_v1.proto`` is used, as before.

``tools/telemetry_schema.py`` uses the same reader to compare both schemas.
"""

from __future__ import annotations

import json
import mmap
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
from google.protobuf.descriptor import Descriptor
from google.protobuf.message import Message

FILE_NAMES = ("sc/game/telemetry/v1/types.proto", "sc/game/telemetry/v1/api.proto")
SERVICE = "sc.game.telemetry.v1.GameTelemetryService"
METHOD = "TelemetryStream"
EXE_NAME = "StarCitizen.exe"
# Never kept, shown, logged or sent to the phone: the player's own name (PTU and later).
PRIVATE_PATHS = frozenset({"actor.state.player_name"})
# The frame's number and clock (PTU and later): they change every frame and show nothing.
SKIPPED_PREFIXES = ("header.",)


def _varint(data: bytes | mmap.mmap, index: int) -> tuple[int, int]:
    shift = result = 0
    while True:
        byte = data[index]
        result |= (byte & 0x7F) << shift
        index += 1
        if not byte & 0x80:
            return result, index
        shift += 7
        if shift > 63:
            raise ValueError("varint too long")


def _message_end(data: bytes | mmap.mmap, start: int) -> int:
    """Where a serialized FileDescriptorProto starting at start ends: walk its top-level fields."""
    index = start
    while index < len(data):
        try:
            key, after = _varint(data, index)
            field, wire = key >> 3, key & 7
            if not 1 <= field <= 20 or wire not in (0, 2):
                break
            if wire == 0:
                _, after = _varint(data, after)
            else:
                length, after = _varint(data, after)
                after += length
        except (IndexError, ValueError):
            break
        if after > len(data):
            break
        index = after
    return index


def find_descriptors(data: bytes | mmap.mmap) -> dict[str, descriptor_pb2.FileDescriptorProto]:
    """The telemetry FileDescriptorProtos embedded in data, by file name."""
    found: dict[str, descriptor_pb2.FileDescriptorProto] = {}
    for name in FILE_NAMES:
        needle = bytes([0x0A, len(name)]) + name.encode()
        position = data.find(needle)
        while position != -1 and name not in found:
            end = _message_end(data, position)
            descriptor = descriptor_pb2.FileDescriptorProto()
            try:
                descriptor.ParseFromString(bytes(data[position:end]))
            except Exception:  # noqa: BLE001 - a false match; keep looking
                descriptor = None
            if descriptor is not None and descriptor.name == name and (descriptor.message_type or descriptor.service):
                found[name] = descriptor
            position = data.find(needle, position + 1)
    return found


def read_exe(path: Path) -> dict[str, descriptor_pb2.FileDescriptorProto]:
    """The descriptors in an executable, read only."""
    with path.open("rb") as handle, mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ) as data:
        return find_descriptors(data)


@dataclass(frozen=True)
class StreamSchema:
    """How to call the telemetry stream and decode its frames."""

    path: str  # the gRPC method, "/package.Service/Method"
    request: bytes  # an empty request, serialized
    response: Callable[[bytes], Message]
    source: str  # "game" (read from StarCitizen.exe) or "app" (sc_telemetry_v1.proto)
    message: Descriptor  # the frame's type


def _schema_in(pool: descriptor_pool.DescriptorPool, source: str) -> StreamSchema:
    method = pool.FindServiceByName(SERVICE).methods_by_name[METHOD]
    if not getattr(method, "server_streaming", True):
        raise TypeError("the telemetry method is not a stream")
    request = message_factory.GetMessageClass(method.input_type)()
    response = message_factory.GetMessageClass(method.output_type)
    return StreamSchema(f"/{SERVICE}/{METHOD}", request.SerializeToString(), response.FromString, source, method.output_type)


def schema_from(descriptors: dict[str, descriptor_pb2.FileDescriptorProto]) -> StreamSchema | None:
    """The stream as the game describes it, or None when its descriptors do not hold the service."""
    pool = descriptor_pool.DescriptorPool()
    added: set[str] = set()

    def add(name: str, seen: frozenset[str] = frozenset()) -> None:
        if name in added or name in seen:
            return
        descriptor = descriptors.get(name)
        if descriptor is None:  # a well-known type (timestamp…): take protobuf's own
            descriptor = descriptor_pb2.FileDescriptorProto()
            descriptor_pool.Default().FindFileByName(name).CopyToProto(descriptor)
        for dependency in descriptor.dependency:
            add(dependency, seen | {name})
        pool.Add(descriptor)
        added.add(name)

    try:
        for name in descriptors:
            add(name)
        return _schema_in(pool, "game")
    except Exception:  # noqa: BLE001 - anything odd in the game's descriptors: use the app's schema
        return None


def app_schema() -> StreamSchema:
    import sc_telemetry_v1_pb2

    return _schema_in(sc_telemetry_v1_pb2.DESCRIPTOR.pool, "app")


def game_executables(log_path: Path | None, folders: list[Path]) -> list[Path]:
    """StarCitizen.exe files to read, best first: the branch whose Game.log is followed (the one
    played last), then every branch of the game folders, LIVE first."""
    found: list[Path] = []

    def keep(branch: Path) -> None:
        exe = branch / "Bin64" / EXE_NAME
        if exe not in found and exe.is_file():
            found.append(exe)

    if log_path is not None:
        keep(log_path.parent)
    for folder in folders:
        try:
            branches = sorted((path for path in folder.iterdir() if path.is_dir()), key=lambda path: (path.name != "LIVE", path.name))
        except OSError:
            continue
        for branch in branches:
            keep(branch)
    return found


def load_stream_schema(executables: list[Path]) -> StreamSchema:
    """The game's schema from the first executable that has it, else the app's."""
    for exe in executables:
        try:
            schema = schema_from(read_exe(exe))
        except (OSError, ValueError):
            continue
        if schema is not None:
            return schema
    return app_schema()


def field_paths(message: Descriptor) -> set[str]:
    """Every value a frame can hold, as the dashboard names it ("vehicle.state.flight.instruments.speed");
    a repeated field is a "*" step, where frames carry 0, 1, 2…"""
    paths: set[str] = set()

    def walk(descriptor: Descriptor, prefix: str, seen: frozenset[str]) -> None:
        for field in descriptor.fields:
            path = f"{prefix}{field.name}"
            if field.is_repeated:
                path += ".*"
            if field.message_type is None:
                paths.add(path)
            elif field.message_type.full_name not in seen:  # a type inside itself: stop there
                walk(field.message_type, f"{path}.", seen | {field.message_type.full_name})

    walk(message, "", frozenset({message.full_name}))
    return paths


def new_fields(schema: StreamSchema) -> list[str]:
    """The values the game sends that the app's own schema does not know, sorted; none for the app's."""
    if schema.source != "game":
        return []
    added = field_paths(schema.message) - field_paths(app_schema().message)
    return sorted(path for path in added if path not in PRIVATE_PATHS and not path.startswith(SKIPPED_PREFIXES))


# --- the NEW TELEMETRY notice: the values the player has already seen it for ------------------

def load_seen_fields(path: Path) -> set[str]:
    """The new values the player pressed OK for (telemetry-schema.json beside the other settings)."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set()
    seen = data.get("seen") if isinstance(data, dict) else None
    return {field for field in seen if isinstance(field, str)} if isinstance(seen, list) else set()


def save_seen_fields(path: Path, seen: set[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary.write_text(json.dumps({"seen": sorted(seen)}, indent=2) + "\n", encoding="utf-8")
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()
