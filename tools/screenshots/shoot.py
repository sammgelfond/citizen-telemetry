"""The README pictures: the real app, with a made-up game, photographed in a browser without a window.

    ..\\citizen_telemetry\\.venv\\Scripts\\python.exe tools/screenshots/shoot.py EXE WORK_DIR [NAME...]

EXE is a build made while working on the app (target/quick or target/release), never one for players: those use the
player's settings. WORK_DIR (outside the repository) gets a made-up game, made-up settings and the pictures, in
WORK_DIR/shots: look at each before copying it to screenshots/. NAME: one or more of PICTURES, below (default: all).

The app opens on a hidden desktop: nothing shows, and a game being played keeps the focus. It sends no key
(CT_GAME_FOLDER). "blueprints" needs the game's recipes: CT_TABLES names a game-tables-LIVE.json the app kept, which is
only read; take that picture alone, the others expect made-up names. The telemetry comes from here, with the Python app's
made-up values (tools/perf) and its Python, which has grpc and aiohttp. The ship's picture is FleetYards', as the app
downloads it.
"""

import asyncio
import base64
import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent import futures
from ctypes import wintypes
from datetime import datetime, timedelta, timezone
from pathlib import Path

import aiohttp
import grpc

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ORIGINAL = REPO.parent / "citizen_telemetry"
sys.path.insert(0, str(ORIGINAL / "tools/perf"))
sys.dont_write_bytecode = True  # the Python app's folder is only read
from fake_game import ParseDict, pb, pb_grpc, unflatten  # noqa: E402

EDGE = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
# SLOT=1, 2…: several runs at the same time, each with its own WORK_DIR.
SLOT = int(os.environ.get("SLOT", "0"))
DESKTOP = f"CitizenTelemetryPictures{SLOT or ''}"
GAME_PORT, EDGE_PORT = 2961 + SLOT, 9378 + SLOT
WIDTH = 1440
SHIP = "DRAK_Marauder"
NO_MISSION = "00000000-0000-0000-0000-000000000000"
NOW = datetime.now(timezone.utc)


def stamp(time: datetime) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z")


# --- the made-up game -----------------------------------------------------------------------------------------------


def telemetry() -> dict:
    """A Marauder flying low over Hurston, in SCM."""
    read = lambda name: json.loads((ORIGINAL / "tools/perf" / name).read_text(encoding="utf-8"))  # noqa: E731
    values = {**read("values.json"), **read("ptu_values.json")}
    values = {path: value for path, value in values.items() if not path.startswith("vehicle.state.quantum_travel.")}
    moved = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_"
    return {
        **values,
        "vehicle.state.class_name": f"{SHIP}_200000304238",
        "vehicle.state.name": "Marauder",
        "vehicle.state.manufacturer": "Drake Interplanetary",
        "vehicle.state.flight.state.gear": moved + "DEPLOYED",
        "vehicle.state.flight.state.vtol": moved + "DEPLOYED",
        "vehicle.state.flight.state.is_landed": False,
        "vehicle.state.annunciators.misl": "ANNUNCIATOR_STATE_NOMINAL",
        "vehicle.state.quantum_travel.state": "QUANTUM_TRAVEL_STATE_IDLE",
        "vehicle.state.doors.open_state": "DOOR_OPEN_STATE_CLOSED",
        "vehicle.state.doors.lock_state": "DOOR_LOCK_STATE_LOCKED",
        "actor.state.operator_mode": "ACTOR_OPERATOR_MODE_FLIGHT",
        "actor.state.uec_balance": "1284500",
        "actor.state.tracked_contract.details.title": "Outpost Under Siege: Wave Defense",
        "actor.state.tracked_contract.details.giver_name": "Outpost Security",
        "actor.state.tracked_contract.details.current_objective.text": "Defeat Hostile Ships",
        "actor.state.tracked_contract.details.objectives_total": 3,
        "actor.state.tracked_contract.details.ends_at_unix_ms": str(int((NOW + timedelta(minutes=72)).timestamp() * 1000)),
    }


class Game(pb_grpc.GameTelemetryServiceServicer):
    def TelemetryStream(self, request, context):
        frame = ParseDict(unflatten(telemetry()), pb.TelemetryStreamResponse(), ignore_unknown_fields=True)
        while context.is_active():
            yield frame
            time.sleep(0.5)


def start_game() -> grpc.Server:
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=4))
    pb_grpc.add_GameTelemetryServiceServicer_to_server(Game(), server)
    if not server.add_insecure_port(f"127.0.0.1:{GAME_PORT}"):
        raise SystemExit(f"Port {GAME_PORT} is taken")
    server.start()
    return server


def game_log() -> str:
    """The session being played: a mission done, which gave a blueprint, and two under way."""

    def at(minutes: float, body: str) -> str:
        return f"<{stamp(NOW - timedelta(minutes=minutes))}> [Notice] {body}"

    def notice(minutes: float, text: str, mission: str = NO_MISSION, objective: str = "") -> str:
        return at(minutes, f'<SHUDEvent_OnNotification> Added notification "{text}: " [1] to queue. New queue size: 1, '
                           f"MissionId: [{mission}], ObjectiveId: [{objective}] [Team]")

    def accept(minutes: float, mission: str, tags: str, title: str) -> list[str]:
        return [at(minutes, f"<CommsNotifications> SendCommsNotification +Missions.{tags},Missions.CommsNotifications.MissionAccept"
                            f" - [c] - Mission: [{mission}], Player: Demo[1] [Team]"),
                notice(minutes, f"Contract Accepted:  {title}", mission)]

    patrol, defense, delivery = (f"{letter * 8}-0000-0000-0000-000000000000" for letter in "cab")
    steps = [f"{letter * 8}-0000-0000-0000-00000000000{step}" for letter, step in ("a1", "a2", "b1")]
    lines = [
        at(64, 'BackupNameAttachment=" Build(1) made up"  -- used by backup system'),
        at(64, "FileVersion: 5.0.205.1"),
        at(62, "<Join PU> address[10.0.0.1] port[1] shard[made_up]"),
        at(60, f"<Vehicle Control Flow> ClearDriver: node [7] releasing control token for '{SHIP}_1' [1] [Team]"),
        at(50, "<Quantum Drive Arrived - Arrived at Final Destination> made up"),
        *accept(49, patrol, "MissionType.Patrol", "Patrol: Aberdeen Orbit"),
        *accept(40, defense, "MissionType.WaveAttack", "Outpost Under Siege: Wave Defense"),
        at(39, f"<CObjectiveMarkerComponent::AddToPlayerDataBank> Added to DataBank of Player: Demo[1], missionId[{defense}], objectiveId[x] [Team]"),
        notice(39, "New Objective: Fly to the outpost near Daymar", defense, steps[0]),
        *accept(35, delivery, "MissionType.Delivery", "Medical Supplies to Lorville"),
        notice(35, "New Objective: Pick up the cargo at Port Tressler", delivery, steps[2]),
        at(20.05, f"<EndMission> Ending mission for player. MissionId[{patrol}] Player[Demo] PlayerId[1] CompletionType[Complete] Reason[Mission Ended] [Team]"),
        notice(20, "Received Blueprint: Laser Repeater S3"),
        notice(12, "Objective Complete: Fly to the outpost near Daymar", defense, steps[0]),
        notice(11, "New Objective: Defeat Hostile Ships", defense, steps[1]),
        at(0, "<Made up> the last line"),
    ]
    return "\r\n".join(lines) + "\r\n"


def logbook() -> dict:
    sessions, notes, balances = [], {}, {}
    evening = NOW.replace(hour=19, minute=0, second=0)

    def session(days, minutes, ships, missions=(), lost=(), quantum=0, buys=(), sells=(), blueprints=(), gain=None, note="", branch="LIVE"):
        start = evening - timedelta(days=days)
        end, entry = start + timedelta(minutes=minutes), f"{branch}/Build(1) made up {days}"
        sessions.append({
            "id": entry, "branch": branch, "logBranch": True, "version": "5.0.205" if branch == "LIVE" else "5.1.200",
            "started": stamp(start), "ended": stamp(end), "visits": [[stamp(start), stamp(end)]],
            "quit": True, "closed": False, "universe": True, "live": False, "ships": ships, "quantum": quantum,
            "lost": [{"ship": ship, "reason": "Combat"} for ship in lost],
            "missions": [{"title": title, "state": state} for title, state in missions],
            "blueprints": [{"name": name, "at": stamp(start + timedelta(minutes=30)), "mission": mission} for name, mission in blueprints],
            "purchases": [{"shop": shop, "item": item, "quantity": count, "price": price} for shop, item, count, price in buys],
            "sales": [{"shop": shop, "quantity": count, "amount": amount} for shop, count, amount in sells],
            "reader": 4,
        })
        if note:
            notes[entry] = note
        if gain is not None:
            balances[entry] = [1_000_000, 1_000_000 + gain]

    siege, patrol, haul = "Outpost Under Siege: Wave Defense", "Patrol: Aberdeen Orbit", "Cargo Haul: Port Tressler to Everus"
    session(1, 142, [SHIP, "ANVL_Gladiator"], [(siege, "completed"), (patrol, "completed"), ("Medical Supplies to Lorville", "failed")],
            lost=["ANVL_Gladiator"], quantum=7, gain=86_500, buys=[("SCShop_Demo_Pharmacy", "Medpen", 6, 1500)],
            blueprints=[("Ballistic Cannon S4", siege), ("Combat Helmet", patrol)],
            note="Lost the Gladiator to the third wave. Bring more missiles next time.")
    session(2, 63, ["MISC_Starlancer"], [(haul, "completed")], quantum=4, sells=[("SCShop_Demo_Admin", 96, 204_100)], gain=204_100)
    session(4, 95, [SHIP], [("Salvage Contract", "abandoned"), ("Defend the Station", "completed")], quantum=3, gain=-12_400,
            blueprints=[("Shield Generator S2", "Defend the Station")])
    session(5, 48, ["ANVL_Gladiator"], [("Test Flight", "completed")], quantum=2, branch="PTU")
    session(6, 201, ["RSI_Perseus", SHIP], [("Combat Gauntlet: Scenario 5", "completed")] * 3, quantum=11, gain=151_000)
    session(33, 120, ["MISC_Starlancer"], [(haul, "completed")], quantum=5)
    session(36, 55, ["ANVL_Gladiator"], [("Bounty: Rogue Pilot", "failed")], quantum=1, branch="PTU")
    return {"format": "citizen-telemetry-logbook", "version": 1, "sessions": sessions, "notes": notes, "balances": balances}


# --- the made-up settings --------------------------------------------------------------------------------------------


def alerts() -> dict:
    audio = {"type": "audio/wav", "base64": "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="}
    alert = lambda number, label, **more: {"id": f"custom-0b7a5f6e-1c51-4b55-9a0d-6a1f0c1e000{number}", "custom": True, "label": label, **more}  # noqa: E731
    return {"format": "citizen-telemetry-sound-profile", "version": 1, "name": "Current alerts", "alerts": [
        alert(1, "Low shields", enabled=True, sourceType="field", fieldPath="vehicle.state.shields.level", valueKind="number",
              operator="below", threshold=30, repeat=True, repeatIntervalSeconds=3, volume=70, fileName="shield-warning.wav", audio=audio),
        alert(2, "Gear down", enabled=True, sourceType="gear_deployed", volume=80,
              voice={"line": "gear-down", "speaker": "heart", "style": "chime"}),
        alert(3, "High G warning", enabled=False, sourceType="field", fieldPath="vehicle.state.flight.instruments.g_meter.current",
              valueKind="number", operator="above", threshold=6, volume=55, fileName="g-limit.wav", audio=audio),
    ]}


def deck() -> dict:
    """A Marauder's own panel, with two sequences."""
    key = lambda code, label, alt=False: {"code": code, "label": label, "ctrl": False, "shift": False, "alt": alt}  # noqa: E731
    step = lambda bound, press, wait: {"key": bound, "press": press, "holdMs": 800, "delayMs": wait}  # noqa: E731

    def button(name, label, at, icon, bound=None, field=None, value=None, steps=(), detail=None):
        return {"id": name, "type": "button", "label": label, "key": bound, "press": "sequence" if steps else "tap", "holdMs": 500,
                "steps": list(steps), "state": {"field": field, "activeValue": value}, "tile": {"icon": icon, "detail": detail},
                "pos": {"page": 0, "x": at[0], "y": at[1], "w": 2, "h": 2}}

    flight, (gear, engines, vtol) = "vehicle.state.flight.state", (key("KeyN", "N"), key("KeyI", "I"), key("KeyK", "K"))
    return {"panels": [{"id": "deck", "title": "MARAUDER DECK", "buttons": [
        button("gear", "LANDING GEAR", (0, 0), "gear", gear, f"{flight}.gear", detail=f"{flight}.is_landed"),
        button("vtol", "VTOL", (2, 0), "vtol", vtol, f"{flight}.vtol"),
        button("lights", "LIGHTS", (4, 0), "lights", key("KeyL", "L"), "vehicle.state.lights_enabled"),
        button("doors", "DOORS", (6, 0), "doors", key("KeyO", "O", alt=True), "vehicle.state.doors.open_state", "DOOR_OPEN_STATE_OPENED"),
        button("takeoff", "TAKEOFF", (0, 2), "takeoff",
               steps=[step(key("KeyU", "U"), "tap", 2000), step(engines, "hold", 1000), step(key("KeyN", "N", alt=True), "tap", 0)]),
        button("landing", "LANDING PREP", (2, 2), "landing", steps=[step(gear, "tap", 500), step(vtol, "tap", 0)]),
    ]}]}


def ready_dashboards() -> list[dict]:
    """Two of ours, as if taken in the GALLERY."""
    script = "const {READY}=await import('./web/src/dashboards/ready.ts');console.log(JSON.stringify(READY.slice(0,2).map(({about,...one})=>one)))"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", script], cwd=REPO, capture_output=True, text=True, encoding="utf-8", check=True).stdout)


# Made up: what the player wants to craft, and what they own.
BLUEPRINTS = {
    "craft-list.json": {"craft": ["Yeager", "11-Series Broadsword Cannon", "Polar"], "have": ["Iron"]},
    "imported-blueprints.json": {"blueprints": ["Yeager", "Polar", "11-Series Broadsword Cannon", "10-Series Greatsword Cannon", "AD4B Ballistic Gatling",
                                                "Attrition-3 Repeater", "CF-337 Panther Repeater", "Antium Core Jet", "Antium Helmet Jet"]},
}


def prepare(work: Path) -> None:
    if (work / "local").exists() or (work / "game").exists():
        raise SystemExit(f"{work} was used already: give a new folder")
    settings, branch = work / "local/CitizenTelemetryRust", work / "game/LIVE"
    files = {
        "welcome.json": {"done": True},
        "whats-new.json": {"seen": json.loads((REPO / "web/package.json").read_text(encoding="utf-8"))["version"]},
        "tips.json": {"tips": []},
        "sound-alerts.json": alerts(),
        "logbook.json": logbook(),
        "dashboards.json": {"version": 1, "shown": {"ship": None, "foot": None}, "dashboards": ready_dashboards()},
    }
    settings.mkdir(parents=True)
    for name, data in files.items():
        (settings / name).write_text(json.dumps(data), encoding="utf-8")
    branch.mkdir(parents=True)
    (branch / "Game.log").write_text(game_log(), encoding="utf-8")
    (work / "shots").mkdir(exist_ok=True)
    if tables := os.environ.get("CT_TABLES"):
        kept = json.loads(Path(tables).read_text(encoding="utf-8"))
        archive = branch / "Data.p4k"
        archive.write_bytes(b"made up")
        kept["source"].update(size=archive.stat().st_size, modified=archive.stat().st_mtime_ns)
        (settings / "game-data").mkdir()
        (settings / "game-data/game-tables-LIVE.json").write_text(json.dumps(kept), encoding="utf-8")
        for name, data in BLUEPRINTS.items():
            (settings / name).write_text(json.dumps(data), encoding="utf-8")


# --- the app, on a hidden desktop --------------------------------------------------------------------------------------


class StartupInfo(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD), ("lpReserved", wintypes.LPWSTR), ("lpDesktop", wintypes.LPWSTR), ("lpTitle", wintypes.LPWSTR),
        *[(name, wintypes.DWORD) for name in ("dwX", "dwY", "dwXSize", "dwYSize", "dwXCountChars", "dwYCountChars", "dwFillAttribute", "dwFlags")],
        ("wShowWindow", wintypes.WORD), ("cbReserved2", wintypes.WORD), ("lpReserved2", ctypes.c_void_p),
        *[(name, wintypes.HANDLE) for name in ("hStdInput", "hStdOutput", "hStdError")],
    ]


class ProcessInformation(ctypes.Structure):
    _fields_ = [("hProcess", wintypes.HANDLE), ("hThread", wintypes.HANDLE), ("dwProcessId", wintypes.DWORD), ("dwThreadId", wintypes.DWORD)]


def start_app(exe: Path, work: Path) -> int:
    kernel32, user32 = (ctypes.WinDLL(name, use_last_error=True) for name in ("kernel32", "user32"))
    user32.CreateDesktopW.restype = wintypes.HANDLE
    if not user32.CreateDesktopW(DESKTOP, None, None, 0, 0x10000000, None):  # GENERIC_ALL
        raise ctypes.WinError(ctypes.get_last_error())
    os.environ.update(LOCALAPPDATA=str(work / "local"), CT_GAME_FOLDER=str(work / "game"))
    startup, process = StartupInfo(), ProcessInformation()
    startup.cb, startup.lpDesktop = ctypes.sizeof(startup), DESKTOP
    line = ctypes.create_unicode_buffer(subprocess.list2cmdline([str(exe), "--address", f"127.0.0.1:{GAME_PORT}"]))
    if not kernel32.CreateProcessW(None, line, None, None, False, 0, None, None, ctypes.byref(startup), ctypes.byref(process)):
        raise ctypes.WinError(ctypes.get_last_error())
    return process.dwProcessId


def address_of(pid: int) -> str:
    """The app's server: the only port it listens on."""
    for _ in range(60):
        for line in subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, errors="replace", encoding="ascii").stdout.splitlines():
            parts = line.split()
            if len(parts) == 5 and parts[4] == str(pid) and parts[1].startswith("127.0.0.1:") and parts[2].endswith(":0"):
                return f"http://{parts[1]}"
        time.sleep(0.5)
    raise SystemExit("The app did not start")


# --- the pictures -------------------------------------------------------------------------------------------------------


class Page:
    def __init__(self, socket: aiohttp.ClientWebSocketResponse) -> None:
        self.socket, self.number = socket, 0

    async def send(self, method: str, **params) -> dict:
        self.number += 1
        await self.socket.send_json({"id": self.number, "method": method, "params": params})
        async for message in self.socket:
            answer = message.json()
            if answer.get("id") == self.number:
                if "error" in answer:
                    raise SystemExit(f"{method}: {answer['error']}")
                return answer["result"]
        raise SystemExit("The browser closed")

    async def run(self, script: str):
        result = await self.send("Runtime.evaluate", expression=script, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in result:
            raise SystemExit(f"{script[:80]}: {result['exceptionDetails']}")
        return result["result"].get("value")

    async def click(self, text: str) -> None:
        """A click on the button with this text or this name; on every HUD's switch, with TICK, or the one of TITLES."""
        if text in (TICK, TITLES):
            await self.run(f"document.querySelectorAll('main {'.titles header' if text == TITLES else ':not(.titles *)'} > input[type=checkbox]:not(:checked)').forEach(box=>box.click())")
            return await asyncio.sleep(2)
        if text == SHAPE:  # made once, by the page: some fifteen seconds here
            for _ in range(60):
                if await self.run("!!document.querySelector('canvas[aria-label=\"Your ship in 3D\"]')"):
                    return await asyncio.sleep(4)
                await asyncio.sleep(1)
            raise SystemExit("The ship in 3D was not made")
        place = await self.run(
            f"(()=>{{const t={json.dumps(text)},all=[...document.querySelectorAll('button')].filter(b=>b.offsetParent);"
            "const b=all.find(b=>b.textContent.trim()===t)||all.find(b=>(b.getAttribute('aria-label')||'').startsWith(t))"
            "||all.find(b=>b.textContent.includes(t));if(!b)return null;b.scrollIntoView({block:'nearest'});"
            "const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()")
        if not place:
            raise SystemExit(f"No button {text!r}")
        for kind in ("mousePressed", "mouseReleased"):
            await self.send("Input.dispatchMouseEvent", type=kind, button="left", clickCount=1, **place)
        await self.send("Input.dispatchMouseEvent", type="mouseMoved", x=0, y=0)
        await asyncio.sleep(1)


TICK, TITLES, SHAPE = "(tick every box)", "(turn TITLES on)", "(wait for the ship in 3D)"
TAKE = "★ FROM THE GALLERY"

# name: (tab, height, buttons pressed, the part kept: a CSS selector, or None for the whole page)
PICTURES = {
    "dashboard": ("dashboard", 900, [], None),
    "dashboard-edit": ("dashboard", 900, ["EDIT LAYOUT"], None),
    "cockpit": ("cockpit", 900, [], None),
    "cockpit-sequence": ("cockpit", 1000, ["EDIT PANELS", "Move TAKEOFF"], None),
    "sound-alerts": ("alerts", 900, [], None),
    "sound-alert-rule": ("alerts", 900, ["Edit Gear down"], ".editor"),
    # Before "huds", whose HUDs would be under the title. "huds" is better alone: TITLES stays on and open here.
    "titles": ("huds", 1050, [TITLES, "▶ PLACE"], None),
    "huds": ("huds", 1290, [TAKE, "Add COMBAT", TAKE, "Add LANDING", TAKE, "SHOW ALL", "Add MISSION", TICK], None),
    "logbook": ("logbook", 1100, ["Marauder · Gladiator"], None),
    "logbook-stats": ("logbook", 900, ["STATS"], None),
    "blueprints": ("blueprints", 1100, ["TO CRAFT", "SHIP WEAPON"], None),
    # With `node gallery/local.mjs` and CT_GALLERY_API: only what is ours, never what players shared.
    "gallery": ("cockpit", 900, ["GALLERY", "SHOW ALL"], None),
    "gallery-huds": ("huds", 900, [TAKE, "SHOW ALL"], None),
    "theme-maker": ("dashboard", 900, ["Settings", "APPEARANCE", "+ MAKE YOURS"], None),
    # Better alone: the panel added stays.
    "cockpit-starfighter": ("cockpit", 900, ["EDIT PANELS", "+ PANEL", TAKE, "Add STARFIGHTER", "DONE", SHAPE], None),
    "cockpit-fast-jet": ("cockpit", 900, ["EDIT PANELS", "+ PANEL", TAKE, "Add FAST JET", "DONE"], None),
    # The last ones: the dashboard chosen stays.
    "dashboard-fast-jet": ("dashboard", 900, ["DASHBOARDS ▾", "FAST JET"], None),
    "dashboard-starfighter": ("dashboard", 900, ["DASHBOARDS ▾", "STARFIGHTER", SHAPE], None),
    "dashboard-bridge": ("dashboard", 900, ["DASHBOARDS ▾", "BRIDGE"], None),
}
# SCALE=1.5 for the site's pictures: sharper, the same page.
SCALE = float(os.environ.get("SCALE", "1"))


async def shoot(url: str, work: Path, names: list[str]) -> None:
    edge = subprocess.Popen([str(EDGE), "--headless=new", "--disable-gpu", f"--user-data-dir={work / 'edge'}", "--lang=en-GB",
                             f"--remote-debugging-port={EDGE_PORT}", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        async with aiohttp.ClientSession() as web:
            await connect(web, url)
            for name in names:
                tab, height, buttons, part = PICTURES[name]
                if name == "cockpit-sequence":
                    body = {"profile": SHIP.lower(), "controls": deck()}
                    async with web.post(f"{url}/api/controls", json=body) as answer:
                        if answer.status != 200:
                            raise SystemExit(await answer.text())
                target = await new_tab(web)
                async with web.ws_connect(target["webSocketDebuggerUrl"], max_msg_size=0) as socket:
                    page = Page(socket)
                    await page.send("Emulation.setDeviceMetricsOverride", width=WIDTH, height=height, deviceScaleFactor=SCALE, mobile=False)
                    await page.send("Emulation.setScrollbarsHidden", hidden=True)
                    await page.send("Page.navigate", url=f"{url}/#{tab}")
                    await asyncio.sleep(5)
                    for text in buttons:
                        await page.click(text)
                    await page.run("document.activeElement?.blur()")
                    await asyncio.sleep(1)
                    clip = {}
                    if part:
                        box = await page.run(f"(()=>{{const e=document.querySelector({json.dumps(part)});if(!e)return null;"
                                             "const r=e.getBoundingClientRect();const end=Math.max(...[...e.children].map(c=>c.getBoundingClientRect().bottom))+14;return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:Math.min(end,r.bottom)-r.y,scale:1}})()")
                        if not box:
                            raise SystemExit(f"{name}: nothing matches {part}")
                        clip = {"clip": box, "captureBeyondViewport": True}
                    picture = await page.send("Page.captureScreenshot", **clip)
                    (work / "shots" / f"{name}.png").write_bytes(base64.b64decode(picture["data"]))
                    print(work / "shots" / f"{name}.png", flush=True)
                async with web.get(f"http://127.0.0.1:{EDGE_PORT}/json/close/{target['id']}"):
                    pass
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(edge.pid)], capture_output=True)


async def connect(web: aiohttp.ClientSession, url: str) -> None:
    """Press CONNECT, and wait for the ship: its picture is downloaded then."""
    async with web.ws_connect(f"{url}/ws") as socket:
        await socket.send_json({"command": "connect", "address": f"127.0.0.1:{GAME_PORT}"})
        async with asyncio.timeout(30):
            async for message in socket:
                if '"LIVE TELEMETRY"' in message.data:
                    break
    await asyncio.sleep(10)


async def new_tab(web: aiohttp.ClientSession) -> dict:
    for _ in range(40):
        try:
            async with web.put(f"http://127.0.0.1:{EDGE_PORT}/json/new?about:blank") as answer:
                return await answer.json(content_type=None)
        except aiohttp.ClientError:
            await asyncio.sleep(0.25)
    raise SystemExit("Microsoft Edge did not start")


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    exe, work, names = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3:] or list(PICTURES)
    unknown = [name for name in names if name not in PICTURES]
    if unknown:
        raise SystemExit(f"Unknown: {', '.join(unknown)}. One of {', '.join(PICTURES)}")
    prepare(work)
    game, pid = start_game(), start_app(exe, work)
    try:
        asyncio.run(shoot(address_of(pid), work, names))
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
        game.stop(0)
        for folder in ("local", "game", "edge"):
            shutil.rmtree(work / folder, ignore_errors=True)


if __name__ == "__main__":
    main()
