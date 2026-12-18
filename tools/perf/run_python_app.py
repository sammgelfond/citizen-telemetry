"""Starts a COPY of the Python app, cut off from the game, the network and the player's files.

Started by measure_app.py, never by hand: argument 1 is the copy's folder. LOCALAPPDATA and TEMP
already point to the sandbox. Prints two marks (time.time()) that measure_app.py reads.
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(sys.argv[1]) / "app"))
import web_app  # noqa: E402

App = web_app.TelemetryWebApp
original_init, original_start, original_socket = App.__init__, App.start, App._websocket
page_seen = False


def init(self, *args, **kwargs):
    original_init(self, *args, **kwargs)
    self.updates.enabled = False  # no request to GitHub
    self.ship_images.enabled = False  # no request for ship pictures


def start(self):
    url = original_start(self)
    print(f"MARK url {url}", flush=True)
    return url


async def websocket(self, request):
    global page_seen
    if not page_seen:  # the page's script runs and asks for the state
        page_seen = True
        print(f"MARK page {time.time()}", flush=True)
    return await original_socket(self, request)


App.__init__, App.start, App._websocket = init, start, websocket
App._scan_game_folders = lambda self: []  # never the player's game: no log, passphrase, p4k or .exe

web_app.run_web_app("127.0.0.1:2960")
