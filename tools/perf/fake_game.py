"""A stand-in for the game's telemetry server, to measure the app without the game.

    .venv/Scripts/python.exe tools/perf/fake_game.py [--port 2960] [--rate 10] [--values FILE] [--ptu]

Sends the made-up values of values.json (the demo server's) as frames, RATE per second, every
number moving a little each frame (--ptu adds the made-up values of ptu_values.json: quantum
travel, location, tracked contract, performance, as the PTU's schema has them): a worst case, since the game changes far fewer at a time.
It only serves telemetry; it never touches the game or sends keys.
"""
import argparse
import json
import math
import sys
import time
from concurrent import futures
from pathlib import Path

import grpc
from google.protobuf.json_format import ParseDict

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "app"))
import sc_telemetry_v1_pb2 as pb  # noqa: E402
import sc_telemetry_v1_pb2_grpc as pb_grpc  # noqa: E402


def unflatten(flat: dict) -> dict:
    """{"a.b.0.c": 1} → {"a": {"b": [{"c": 1}]}}, the shape of the stream's messages."""
    root: dict = {}
    for path, value in flat.items():
        parts = path.split(".")
        node = root
        for part, following in zip(parts, parts[1:]):
            if isinstance(node, list):
                key = int(part)
                while len(node) <= key:
                    node.append(None)
                if node[key] is None:
                    node[key] = [] if following.isdigit() else {}
                node = node[key]
            else:
                node = node.setdefault(part, [] if following.isdigit() else {})
        last = parts[-1]
        if isinstance(node, list):
            index = int(last)
            while len(node) <= index:
                node.append(None)
            node[index] = value
        else:
            node[last] = value
    return root


class Service(pb_grpc.GameTelemetryServiceServicer):
    def __init__(self, values: dict, rate: float) -> None:
        self.values = values
        self.rate = rate

    def TelemetryStream(self, request, context):
        frame = 0
        while context.is_active():
            moment = frame / self.rate
            values = {
                path: value * (1 + 0.05 * math.sin(moment + len(path))) if isinstance(value, float) else value
                for path, value in self.values.items()
            }
            yield ParseDict(unflatten(values), pb.TelemetryStreamResponse(), ignore_unknown_fields=True)
            frame += 1
            time.sleep(1 / self.rate)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=2960)
    parser.add_argument("--rate", type=float, default=10.0, help="frames per second")
    parser.add_argument("--values", type=Path, default=HERE / "values.json")
    parser.add_argument("--ptu", action="store_true", help="add the PTU's new values (made up)")
    args = parser.parse_args()
    values = json.loads(args.values.read_text(encoding="utf-8"))
    if args.ptu:
        values.update(json.loads((HERE / "ptu_values.json").read_text(encoding="utf-8")))
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=4))
    pb_grpc.add_GameTelemetryServiceServicer_to_server(Service(values, args.rate), server)
    server.add_insecure_port(f"127.0.0.1:{args.port}")
    server.start()
    print(f"fake game on 127.0.0.1:{args.port}, {args.rate:g} frames/s", flush=True)
    server.wait_for_termination()


if __name__ == "__main__":
    main()
