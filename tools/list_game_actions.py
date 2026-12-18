"""List the in-game actions Star Citizen lets telemetry apps trigger (5.0 and later). Read only.

It calls only `ListTriggerableActions`, which answers with the list CIG allows (name, category,
whether it can be held); it never calls `TriggerGameAction`, so nothing happens in the game. The
game must be running with Game Telemetry and Game Telemetry Actions on; the passphrase is read
from the game's settings like the app does (never printed).

    .venv/Scripts/python.exe tools/list_game_actions.py [--address 127.0.0.1:2942] [--out FILE.json]

Exit code: 0 listed, 1 the game answered without a list (actions off, refused), 2 no game.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path

import grpc

APP = Path(__file__).resolve().parents[1] / "app"
sys.path.insert(0, str(APP))

from telemetry_app import DEFAULT_ADDRESS  # noqa: E402
from telemetry_passphrase import auth_problem, game_passphrase  # noqa: E402

LIST_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/ListTriggerableActions"


def list_actions(address: str, passphrase: str | None, timeout: float = 5.0) -> list[dict[str, object]]:
    """The actions the game allows, as {action, category, holdable}, sorted by category then name."""
    import sc_telemetry_v1_pb2 as pb

    channel = grpc.insecure_channel(address)
    try:
        call: Callable = channel.unary_unary(
            LIST_METHOD,
            request_serializer=pb.ListTriggerableActionsRequest.SerializeToString,
            response_deserializer=pb.ListTriggerableActionsResponse.FromString,
        )
        metadata = (("authorization", f"Bearer {passphrase}"),) if passphrase is not None else None
        response = call(pb.ListTriggerableActionsRequest(), metadata=metadata, timeout=timeout)
    finally:
        channel.close()
    actions = [
        {"action": item.action_name, "category": item.category, "holdable": item.holdable}
        for item in response.actions
    ]
    return sorted(actions, key=lambda item: (str(item["category"]), str(item["action"])))


def report(actions: list[dict[str, object]]) -> str:
    lines = [f"{len(actions)} actions the game lets apps trigger:"]
    category = None
    for item in actions:
        if item["category"] != category:
            category = item["category"]
            lines.append(f"\n[{category or 'no category'}]")
        lines.append(f"  {item['action']}{'  (can be held)' if item['holdable'] else ''}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--address", default=DEFAULT_ADDRESS)
    parser.add_argument("--out", type=Path, help="also write the list to this JSON file")
    args = parser.parse_args(argv)

    from sc_keybinds import game_folder_path, game_folders, load_game_folder

    found = game_passphrase(None, game_folders(load_game_folder(game_folder_path())))
    passphrase = found[0] if found else None
    print(f"Passphrase: {'read from ' + found[1] if found else 'none found (the game may refuse)'}.")
    try:
        actions = list_actions(args.address, passphrase)
    except grpc.RpcError as error:
        code = error.code()
        if code in (grpc.StatusCode.UNAVAILABLE, grpc.StatusCode.DEADLINE_EXCEEDED):
            print(f"No game answered at {args.address}: start Star Citizen with Game Telemetry on.")
            return 2
        problem = auth_problem(error.details() or "")
        print(f"The game refused: {code.name} ({'passphrase ' + problem if problem else error.details()}).")
        return 1
    print(report(actions))
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps({"actions": actions}, indent=2) + "\n", encoding="utf-8")
        print(f"\nSaved: {args.out}")
    return 0 if actions else 1


if __name__ == "__main__":
    raise SystemExit(main())
