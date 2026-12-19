"""RAM, CPU and start time of the Python app and of this one, their own process and WebView2 apart.

    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/perf/measure_app.py --sandbox DIR --rust EXE [--runs 3]

EXE is the .exe of tools/build_app.sh; the two apps take turns, in the same session. Without --rust, the
Python app alone. About 5 minutes per run of both.

Copies the original app into DIR (it is never run or written to in place), with empty settings, and
feeds it with its own fake game. Each run: start, then DASHBOARD not connected, live at 10 and at
20 frames/s. The window is kept on top without taking the focus: a covered WebView2 stops drawing
(a live run whose GPU process does nothing is reported and left out).
Do not minimise it, lock the PC or run anything heavy meanwhile.

Start time: from the launch to the window being visible, and to the page's script asking for the state.
RAM: private working set (what Task Manager shows) and private bytes (committed), at the window's end.
CPU: % of ONE core, over the window. No DevTools and no extra client is attached during a window.
"""
import argparse
import asyncio
import ctypes
import json
import os
import shutil
import statistics
import subprocess
import sys
import time
from ctypes import wintypes as w
from pathlib import Path

import aiohttp

HERE = Path(__file__).resolve().parent
ORIGINAL = HERE.parents[2] / "citizen_telemetry"
PORTS = {10: 2960, 20: 2961}
# Chromium stops drawing a window it believes covered: off, so that every run does the same work.
# Both apps get it; a run whose browser process does not have it stops.
ALWAYS_DRAW = "--disable-features=CalculateNativeWinOcclusion"
BUSY = {"StarCitizen.exe", "CitizenTelemetry.exe"}

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
u32 = ctypes.WinDLL("user32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)


class Entry(ctypes.Structure):
    _fields_ = [("size", w.DWORD), ("usage", w.DWORD), ("pid", w.DWORD), ("heap", ctypes.c_size_t), ("module", w.DWORD),
                ("threads", w.DWORD), ("parent", w.DWORD), ("priority", w.LONG), ("flags", w.DWORD), ("name", w.WCHAR * 260)]


class Memory(ctypes.Structure):  # PROCESS_MEMORY_COUNTERS_EX2 (Windows 11 22H2 and later)
    _fields_ = [("cb", w.DWORD), ("faults", w.DWORD)] + [
        (name, ctypes.c_size_t)
        for name in ("peak_ws", "ws", "peak_paged", "paged", "peak_nonpaged", "nonpaged", "pagefile", "peak_pagefile",
                     "private", "private_ws")
    ] + [("shared_commit", ctypes.c_uint64)]


ntdll = ctypes.WinDLL("ntdll")
ntdll.NtQueryInformationProcess.argtypes = (w.HANDLE, ctypes.c_int, ctypes.c_char_p, w.ULONG, ctypes.POINTER(w.ULONG))
k32.CreateToolhelp32Snapshot.restype = w.HANDLE
k32.Process32FirstW.argtypes = k32.Process32NextW.argtypes = (w.HANDLE, ctypes.POINTER(Entry))
k32.OpenProcess.restype = w.HANDLE
k32.CloseHandle.argtypes = (w.HANDLE,)
k32.GetProcessTimes.argtypes = (w.HANDLE,) + (ctypes.POINTER(w.FILETIME),) * 4
psapi.GetProcessMemoryInfo.argtypes = (w.HANDLE, ctypes.POINTER(Memory), w.DWORD)
u32.SetWindowPos.argtypes = (w.HWND, w.HWND) + (ctypes.c_int,) * 4 + (w.UINT,)
u32.PostMessageW.argtypes = (w.HWND, w.UINT, w.WPARAM, w.LPARAM)


def processes() -> dict[int, tuple[int, str]]:
    snapshot = k32.CreateToolhelp32Snapshot(2, 0)
    entry = Entry(size=ctypes.sizeof(Entry))
    found = {}
    more = k32.Process32FirstW(snapshot, ctypes.byref(entry))
    while more:
        found[entry.pid] = (entry.parent, entry.name)
        more = k32.Process32NextW(snapshot, ctypes.byref(entry))
    k32.CloseHandle(snapshot)
    return found


def read(pid: int) -> dict | None:
    handle = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not handle:
        return None
    try:
        times = [w.FILETIME() for _ in range(4)]
        memory = Memory(cb=ctypes.sizeof(Memory))
        if not k32.GetProcessTimes(handle, *map(ctypes.byref, times)):
            return None
        if not psapi.GetProcessMemoryInfo(handle, ctypes.byref(memory), memory.cb):
            raise ctypes.WinError(ctypes.get_last_error())
        created, _, kernel, user = ((t.dwHighDateTime << 32 | t.dwLowDateTime) / 1e7 for t in times)
        return {"created": created, "cpu": kernel + user, "private": memory.private / 2**20, "ws": memory.private_ws / 2**20}
    finally:
        k32.CloseHandle(handle)


def tree(root: int) -> dict[int, dict]:
    """The launched process and its descendants; a reused parent id is caught by the creation times."""
    listed, found, todo = processes(), {}, [root]
    while todo:
        pid = todo.pop()
        data = read(pid) if pid in listed else None
        parent = found.get(listed[pid][0]) if pid in listed else None
        if data is None or (parent and data["created"] < parent["created"]):
            continue
        found[pid] = {**data, "name": listed[pid][1]}
        todo += [child for child, (up, _) in listed.items() if up == pid and child not in found]
    # The venv's python.exe only starts the real one: it is not part of the app.
    if any(listed[pid][0] == root and item["name"] == "python.exe" for pid, item in found.items()):
        found.pop(root, None)
    return found


def role(pid: int) -> str:
    """A WebView2 process's part (renderer, gpu-process, utility...), from its command line."""
    handle = k32.OpenProcess(0x1000, False, pid)
    if not handle:
        return "?"
    try:
        buffer, size = ctypes.create_string_buffer(65536), w.ULONG()
        if ntdll.NtQueryInformationProcess(handle, 60, buffer, len(buffer), ctypes.byref(size)):  # ProcessCommandLineInformation
            return "?"
        line = buffer.raw[16:size.value].decode("utf-16-le", "ignore")
        return line.split("--type=")[1].split()[0].strip('"\0') if "--type=" in line else "browser"
    finally:
        k32.CloseHandle(handle)


def group(item: dict) -> str:
    return "webview2" if item["name"].lower() == "msedgewebview2.exe" else "app"


def main_window(pids: set[int]) -> int | None:
    found = []

    @ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def look(hwnd, _):
        pid, rect = w.DWORD(), w.RECT()
        u32.GetWindowThreadProcessId(w.HWND(hwnd), ctypes.byref(pid))
        if pid.value in pids and u32.IsWindowVisible(w.HWND(hwnd)) and u32.GetWindowTextLengthW(w.HWND(hwnd)):
            u32.GetWindowRect(w.HWND(hwnd), ctypes.byref(rect))
            if rect.right - rect.left > 300:
                found.append(hwnd)
        return True

    u32.EnumWindows(look, 0)
    return found[0] if found else None


def window_state(hwnd: int) -> str:
    """"ok", or why the window cannot be drawing; and whether it is the one in use."""
    h, cloaked, rect = w.HWND(hwnd), w.DWORD(), w.RECT()
    ctypes.windll.dwmapi.DwmGetWindowAttribute(h, 14, ctypes.byref(cloaked), 4)  # DWMWA_CLOAKED
    u32.GetWindowRect(h, ctypes.byref(rect))
    if u32.IsIconic(h):
        return "minimised"
    if not u32.IsWindowVisible(h) or cloaked.value:
        return "hidden"
    on_top = u32.GetWindowLongW(h, -20) & 8  # WS_EX_TOPMOST
    where = f"{rect.left},{rect.top} {rect.right - rect.left}x{rect.bottom - rect.top}"
    return f"{'on top' if on_top else 'NOT on top'}{', focused' if u32.GetForegroundWindow() == hwnd else ''} at {where}"


async def state(url: str, command: dict | None = None) -> dict:
    """One short visit: the state message, after an optional command. Never open during a window."""
    async with aiohttp.ClientSession() as session, session.ws_connect(url + "ws", max_msg_size=0) as socket:
        if command:
            await socket.send_json(command)
            await asyncio.sleep(0.5)
        while True:
            message = await socket.receive_json()
            if "frameCount" in message:
                return message


async def sample(url: str, root: int, hwnd: int, seconds: float) -> dict:
    frames = (await state(url))["frameCount"]
    started = time.perf_counter()
    await asyncio.sleep(1)
    before, start = tree(root), time.perf_counter()
    seen: dict[str, int] = {}
    while time.perf_counter() - start < seconds:
        now_state = window_state(hwnd)
        seen[now_state] = seen.get(now_state, 0) + 1
        await asyncio.sleep(1)
    after, elapsed = tree(root), time.perf_counter() - start
    now = await state(url)
    result = {"fps": (now["frameCount"] - frames) / (time.perf_counter() - started), "status": now["statusText"], "window": seen}
    if before.keys() != after.keys():
        print("  note: a process started or ended during this window", flush=True)
    for name in ("app", "webview2"):
        items = {pid: item for pid, item in after.items() if group(item) == name}
        used = sum(item["cpu"] - before.get(pid, {"cpu": 0})["cpu"] for pid, item in items.items())
        result[name] = {"processes": len(items), "ws": sum(i["ws"] for i in items.values()),
                        "private": sum(i["private"] for i in items.values()), "cpu": 100 * used / elapsed}
    result["roles"] = {}
    for pid, item in after.items():
        if group(item) == "webview2":
            used = 100 * (item["cpu"] - before.get(pid, {"cpu": 0})["cpu"]) / elapsed
            result["roles"][role(pid)] = result["roles"].get(role(pid), 0) + used
    return result


def prepare(sandbox: Path) -> None:
    copy = sandbox / "app-copy"
    if copy.exists():
        raise SystemExit(f"{copy} exists: give a new --sandbox")
    skip = shutil.ignore_patterns("__pycache__")
    for part in ("app", "web/dist", "assets", "tools/perf"):
        shutil.copytree(ORIGINAL / part, copy / part, ignore=skip)
    shutil.copy(ORIGINAL / "web/package.json", copy / "web/package.json")
    (sandbox / "temp").mkdir()


def environment(sandbox: Path, run: str, app: str) -> dict[str, str]:
    settings = sandbox / f"settings-{run}" / {"python": "CitizenTelemetry", "rust": "CitizenTelemetryRust"}[app]
    (settings / "ship-images").mkdir(parents=True)
    (settings / "ship-images" / "settings.json").write_text('{"enabled": false}\n', encoding="utf-8")
    (sandbox / "no-game").mkdir(exist_ok=True)
    (settings / "welcome.json").write_text('{"done": true}\n', encoding="utf-8")
    return {**os.environ, "LOCALAPPDATA": str(settings.parent), "TEMP": str(sandbox / "temp"), "TMP": str(sandbox / "temp"),
            "PYTHONPYCACHEPREFIX": str(sandbox / "pycache"), "PYTHONIOENCODING": "utf-8",
            "CT_GAME_FOLDER": str(sandbox / "no-game"),  # the Rust app: no game, no key sent
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": ALWAYS_DRAW}


def marks_in(log: Path, app: str) -> dict[str, str]:
    """The server's address, and when the page first asked for the state."""
    lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
    if app == "python":
        return dict(line.split()[1:] for line in lines if line.startswith("MARK "))
    found = {"url": line for line in lines if line.startswith("http://127.0.0.1:")}
    if any(line.endswith(" The interface is connected.") for line in lines):
        found["page"] = str(time.time())  # read every 10 ms
    return found


def command_line(pid: int) -> str:
    handle = k32.OpenProcess(0x1000, False, pid)
    try:
        buffer, size = ctypes.create_string_buffer(65536), w.ULONG()
        if not handle or ntdll.NtQueryInformationProcess(handle, 60, buffer, len(buffer), ctypes.byref(size)):
            return ""
        return buffer.raw[16:size.value].decode("utf-16-le", "ignore")
    finally:
        k32.CloseHandle(handle)


async def one_run(sandbox: Path, run: str, app_name: str, args) -> dict:
    busy = {name for _, name in processes().values()} & BUSY
    if busy:
        raise SystemExit(f"Close {', '.join(sorted(busy))} first: it would change the numbers.")
    log = sandbox / f"run-{run}.log"
    env = environment(sandbox, run, app_name)
    command = {"python": [sys.executable, str(HERE / "run_python_app.py"), str(sandbox / "app-copy")],
               "rust": [str(args.rust), "--address", "127.0.0.1:2960"]}[app_name]
    with log.open("w", encoding="utf-8") as output:
        launched = time.time()
        app = subprocess.Popen(command, cwd=sandbox, env=env, stdout=output, stderr=subprocess.STDOUT)
    hwnd, shown, marks = None, None, {}
    try:
        while not (hwnd and "page" in marks):
            if app.poll() is not None or time.time() - launched > 60:
                raise SystemExit(f"The app did not start: see {log}")
            if not hwnd:
                hwnd = main_window(set(tree(app.pid)))
                shown = time.time() if hwnd else None
            if "page" not in marks:
                marks = marks_in(log, app_name)
            await asyncio.sleep(0.01)
        result = {"start": {"window": shown - launched, "page": float(marks["page"]) - launched}}
        if args.warm_up_only:
            await asyncio.sleep(3)
            return result
        browsers = [pid for pid, item in tree(app.pid).items() if group(item) == "webview2" and role(pid) == "browser"]
        if not browsers or "CalculateNativeWinOcclusion" not in command_line(browsers[0]):
            raise SystemExit(f"{app_name}: WebView2 did not get {ALWAYS_DRAW}")
        u32.SetWindowPos(hwnd, w.HWND(-1), 0, 0, 0, 0, 0x0013)  # on top; no move, no size, no focus
        await asyncio.sleep(args.settle)
        result["idle"] = await sample(marks["url"], app.pid, hwnd, args.seconds)
        for rate, port in PORTS.items():
            for _ in range(20):
                if (await state(marks["url"], {"command": "disconnect"}))["statusText"] != "DISCONNECTING…":
                    break
            await asyncio.sleep(2)
            await state(marks["url"], {"command": "connect", "address": f"127.0.0.1:{port}"})
            await asyncio.sleep(args.settle)
            result[f"live{rate}"] = await sample(marks["url"], app.pid, hwnd, args.seconds)
            if result[f"live{rate}"]["status"] != "LIVE TELEMETRY":
                raise SystemExit(f"Not live at {rate}/s: {result[f'live{rate}']['status']}")
            if result[f"live{rate}"]["roles"].get("gpu-process", 0) < 1:
                print(f"  WARNING: run {run}, live {rate}/s: the page was NOT DRAWN (window covered?)", flush=True)
                result["not_drawn"] = True
        if args.hold:
            print(f"holding, window {hwnd}", flush=True)
            await asyncio.sleep(args.hold)
        return result
    finally:
        if hwnd:
            u32.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE, as the player would
        try:
            app.wait(20)
        except subprocess.TimeoutExpired:
            print("  note: the app had to be stopped", flush=True)
            for pid in (*tree(app.pid), app.pid):
                subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)


def report(runs: list[dict]) -> None:
    def middle(*path: str) -> str:
        values = []
        for run in runs:
            for key in path:
                run = run[key]
            values.append(run)
        return f"{statistics.median(values):.2f} ({min(values):.2f}-{max(values):.2f})"

    print(f"\nmedian (min-max) of {len(runs)} runs")
    print(f"start: window {middle('start', 'window')} s, page {middle('start', 'page')} s")
    for phase in ("idle", "live10", "live20"):
        print(f"{phase}: frames/s {middle(phase, 'fps')}")
        for name in ("app", "webview2"):
            print(f"  {name:>8}: private WS {middle(phase, name, 'ws')} MB, private bytes {middle(phase, name, 'private')} MB,"
                  f" CPU {middle(phase, name, 'cpu')} % of a core, processes {middle(phase, name, 'processes')}")
        print("  WebView2 CPU:", ", ".join(f"{part} {middle(phase, 'roles', part)}" for part in runs[0][phase]["roles"]))


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--sandbox", type=Path, required=True, help="a new folder for the copy and its settings")
    parser.add_argument("--rust", type=Path, help="the Rust app's .exe, as built for players")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--seconds", type=float, default=30)
    parser.add_argument("--settle", type=float, default=15)
    parser.add_argument("--hold", type=float, default=0, help="keep the window open this long after each run, to look at it")
    args = parser.parse_args()
    sandbox = args.sandbox.resolve()
    prepare(sandbox)
    games = []
    try:
        for rate, port in PORTS.items():
            games.append(subprocess.Popen(
                [sys.executable, str(sandbox / "app-copy/tools/perf/fake_game.py"), "--port", str(port), "--rate", str(rate)],
                env={**os.environ, "PYTHONPYCACHEPREFIX": str(sandbox / "pycache")}))
        await asyncio.sleep(3)
        if any(game.poll() is not None for game in games):
            raise SystemExit("The fake game did not start (is its port taken?)")
        args.warm_up_only = True
        apps = ["python", "rust"] if args.rust else ["python"]
        for app in apps:
            print(f"{app}, warm-up (not counted):", await one_run(sandbox, f"{app}-warmup", app, args), flush=True)
        args.warm_up_only = False
        runs = {app: [] for app in apps}
        for number in range(1, args.runs + 1):
            for app in apps if number % 2 else apps[::-1]:
                runs[app].append(await one_run(sandbox, f"{app}-{number}", app, args))
                print(f"{app}, run {number}:", json.dumps(runs[app][-1]), flush=True)
        (sandbox / "results.json").write_text(json.dumps(runs, indent=1), encoding="utf-8")
        for app in apps:
            drawn = [run for run in runs[app] if "not_drawn" not in run]
            if drawn:
                print(f"\n=== {app}")
                report(drawn)
    finally:
        for game in games:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(game.pid)], capture_output=True)


asyncio.run(main())
