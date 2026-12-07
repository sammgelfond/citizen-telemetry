"""Compare the telemetry schema built into StarCitizen.exe with the app's sc_telemetry_v1.proto.

The game embeds the descriptors of its gRPC telemetry service (sc/game/telemetry/v1/api.proto and
types.proto) in its executable. This tool finds them (read only, never changing the game's files),
lists what differs from the app's schema, and can write the game's schema as a .proto file.

    .venv/Scripts/python.exe tools/telemetry_schema.py                 every branch found (LIVE, PTU...)
    .venv/Scripts/python.exe tools/telemetry_schema.py PATH\\StarCitizen.exe
    .venv/Scripts/python.exe tools/telemetry_schema.py --proto OUT.proto   also write the game's schema

Exit code: 0 same schema, 1 differences, 2 nothing could be read.
"""

from __future__ import annotations

import argparse
import mmap
import re
import sys
from pathlib import Path

from google.protobuf import descriptor_pb2

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FILE_NAMES = ("sc/game/telemetry/v1/types.proto", "sc/game/telemetry/v1/api.proto")
FIELD = descriptor_pb2.FieldDescriptorProto
SCALARS = {
    FIELD.TYPE_DOUBLE: "double", FIELD.TYPE_FLOAT: "float", FIELD.TYPE_INT64: "int64",
    FIELD.TYPE_UINT64: "uint64", FIELD.TYPE_INT32: "int32", FIELD.TYPE_FIXED64: "fixed64",
    FIELD.TYPE_FIXED32: "fixed32", FIELD.TYPE_BOOL: "bool", FIELD.TYPE_STRING: "string",
    FIELD.TYPE_BYTES: "bytes", FIELD.TYPE_UINT32: "uint32", FIELD.TYPE_SFIXED32: "sfixed32",
    FIELD.TYPE_SFIXED64: "sfixed64", FIELD.TYPE_SINT32: "sint32", FIELD.TYPE_SINT64: "sint64",
}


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


def app_descriptors() -> list[descriptor_pb2.FileDescriptorProto]:
    import sc_telemetry_v1_pb2

    descriptor = descriptor_pb2.FileDescriptorProto()
    sc_telemetry_v1_pb2.DESCRIPTOR.CopyToProto(descriptor)
    return [descriptor]


def _type_name(field: descriptor_pb2.FieldDescriptorProto) -> str:
    return field.type_name.rsplit(".", 1)[-1] if field.type_name else SCALARS.get(field.type, str(field.type))


def _label(field: descriptor_pb2.FieldDescriptorProto) -> str:
    if field.label == FIELD.LABEL_REPEATED:
        return "repeated"
    return "optional" if field.proto3_optional else ""


def flatten(descriptors: list[descriptor_pb2.FileDescriptorProto]) -> dict[str, dict[str, tuple]]:
    """Every message and enum by full name ("VehicleState", "VehicleDoorState.DoorOpenState"),
    with its fields (name → number, label, type) or values (name → number)."""
    types: dict[str, dict[str, tuple]] = {}

    def walk(prefix: str, messages, enums) -> None:
        for enum in enums:
            types[f"enum {prefix}{enum.name}"] = {value.name: (value.number,) for value in enum.value}
        for message in messages:
            name = f"{prefix}{message.name}"
            types[f"message {name}"] = {
                field.name: (field.number, _label(field), _type_name(field))
                for field in message.field
                if not field.name.startswith("_")
            }
            walk(f"{name}.", message.nested_type, message.enum_type)

    for descriptor in descriptors:
        walk("", descriptor.message_type, descriptor.enum_type)
    return types


def _describe(entry: tuple) -> str:
    if len(entry) == 1:
        return f"= {entry[0]}"
    number, label, kind = entry
    return f"{(label + ' ') if label else ''}{kind} = {number}"


def compare(game: dict[str, dict[str, tuple]], app: dict[str, dict[str, tuple]]) -> list[str]:
    """Lines saying what differs, game first: "+" only in the game, "-" only in the app, "~" changed."""
    lines = []
    for name in sorted(set(game) | set(app)):
        if name not in app:
            lines.append(f"+ {name} (new in the game: {len(game[name])} entries)")
            for entry, value in game[name].items():
                lines.append(f"+     {entry} {_describe(value)}")
            continue
        if name not in game:
            lines.append(f"- {name} (the app expects it; the game no longer has it)")
            continue
        for entry in sorted(set(game[name]) | set(app[name]), key=lambda key: (game[name].get(key) or app[name][key])[0]):
            if entry not in app[name]:
                lines.append(f"+ {name}.{entry} {_describe(game[name][entry])}")
            elif entry not in game[name]:
                lines.append(f"- {name}.{entry} {_describe(app[name][entry])}")
            elif game[name][entry] != app[name][entry]:
                lines.append(f"~ {name}.{entry}: app {_describe(app[name][entry])}, game {_describe(game[name][entry])}")
    return lines


def to_proto(descriptors: dict[str, descriptor_pb2.FileDescriptorProto]) -> str:
    """The game's schema as one readable .proto file (types first, then the service)."""
    out = ['syntax = "proto3";', ""]
    package = next(iter(descriptors.values())).package
    out += [f"package {package};", ""]

    def enum(item, indent: str) -> None:
        out.append(f"{indent}enum {item.name} {{")
        out.extend(f"{indent}  {value.name} = {value.number};" for value in item.value)
        out.append(f"{indent}}}")

    def message(item, indent: str) -> None:
        out.append(f"{indent}message {item.name} {{")
        for nested in item.enum_type:
            enum(nested, indent + "  ")
        for nested in item.nested_type:
            message(nested, indent + "  ")
        for field in item.field:
            label = _label(field)
            out.append(f"{indent}  {(label + ' ') if label else ''}{_type_name(field)} {field.name} = {field.number};")
        for reserved in item.reserved_range:
            last = reserved.end - 1
            out.append(f"{indent}  reserved {reserved.start}{'' if last == reserved.start else f' to {last}'};")
        out.append(f"{indent}}}")

    for name in FILE_NAMES:
        descriptor = descriptors.get(name)
        if descriptor is None:
            continue
        for service in descriptor.service:
            out.append(f"service {service.name} {{")
            for method in service.method:
                stream = "stream " if method.server_streaming else ""
                out.append(f"  rpc {method.name} ({method.input_type.rsplit('.', 1)[-1]}) returns ({stream}{method.output_type.rsplit('.', 1)[-1]});")
            out += ["}", ""]
        for item in descriptor.enum_type:
            enum(item, "")
            out.append("")
        for item in descriptor.message_type:
            message(item, "")
            out.append("")
    return "\n".join(out).rstrip() + "\n"


def build_of(branch: Path) -> str | None:
    """The build number in the branch's Game.log (read only), if any."""
    try:
        with (branch / "Game.log").open("r", encoding="utf-8", errors="replace") as log:
            for _, line in zip(range(400), log):
                match = re.search(r"Changelist: (\d+)", line)
                if match:
                    return match.group(1)
    except OSError:
        pass
    return None


def default_executables() -> list[Path]:
    from sc_keybinds import game_folder_path, game_folders, load_game_folder

    found = []
    for folder in game_folders(load_game_folder(game_folder_path())):  # SETTINGS → GAME FOLDER first
        for branch in sorted(folder.iterdir()):
            exe = branch / "Bin64" / "StarCitizen.exe"
            if exe.is_file():
                found.append(exe)
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("exe", nargs="*", type=Path, help="StarCitizen.exe files (default: every branch found)")
    parser.add_argument("--proto", type=Path, help="write the (first) game schema read to this .proto file")
    args = parser.parse_args(argv)

    executables = args.exe or default_executables()
    if not executables:
        print("No StarCitizen.exe found. Give its path.", file=sys.stderr)
        return 2
    app = flatten(app_descriptors())
    status = 2
    written = False
    for exe in executables:
        branch = exe.parent.parent
        build = build_of(branch)
        print(f"== {branch.name} ({exe}){f', build {build}' if build else ''}")
        try:
            descriptors = read_exe(exe)
        except OSError as error:
            print(f"   cannot read it: {error}")
            continue
        if not descriptors:
            print("   no telemetry schema found in this executable")
            continue
        game = flatten(list(descriptors.values()))
        lines = compare(game, app)
        if lines:
            print(f"   {len(lines)} difference(s); + only in the game, - only in the app, ~ changed:")
            print("\n".join(f"   {line}" for line in lines))
            status = 1
        else:
            print(f"   same schema as the app ({len(game)} types)")
            status = 0 if status == 2 else status
        if args.proto and not written:
            args.proto.write_text(to_proto(descriptors), encoding="utf-8")
            print(f"   game schema written to {args.proto}")
            written = True
    return status


if __name__ == "__main__":
    sys.exit(main())
