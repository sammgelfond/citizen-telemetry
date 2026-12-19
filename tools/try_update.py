"""Try an update for real: a published version installs the new build, as a player would.

    python tools/try_update.py OLD_ZIP NEW_ZIP WORK_DIR

OLD_ZIP is a `CitizenTelemetry-X-windows.zip` from GitHub (the Python app's 1.0.0, or a later one), NEW_ZIP the
one tools/build_app.sh made. WORK_DIR (outside the repository) must not exist: it gets a made-up install,
made-up settings and a made-up GitHub on this PC. Nothing of the player's is read or written, and the windows
open on a hidden desktop: nothing shows, and a game being played keeps the focus.

It then installs the new build over itself, under a higher version, to try the new updater too.
"""

import ctypes
import hashlib
import http.server
import json
import os
import subprocess
import sys
import threading
import time
import traceback
import urllib.request
import zipfile
from ctypes import wintypes
from pathlib import Path

DESKTOP = "CitizenTelemetryTest"
HIDDEN = "--hidden"
EXE = "CitizenTelemetry.exe"
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32 = ctypes.WinDLL("user32", use_last_error=True)


class StartupInfo(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD), ("lpReserved", wintypes.LPWSTR), ("lpDesktop", wintypes.LPWSTR), ("lpTitle", wintypes.LPWSTR),
        *[(name, wintypes.DWORD) for name in ("dwX", "dwY", "dwXSize", "dwYSize", "dwXCountChars", "dwYCountChars", "dwFillAttribute", "dwFlags")],
        ("wShowWindow", wintypes.WORD), ("cbReserved2", wintypes.WORD), ("lpReserved2", ctypes.c_void_p),
        *[(name, wintypes.HANDLE) for name in ("hStdInput", "hStdOutput", "hStdError")],
    ]


class ProcessInformation(ctypes.Structure):
    _fields_ = [("hProcess", wintypes.HANDLE), ("hThread", wintypes.HANDLE), ("dwProcessId", wintypes.DWORD), ("dwThreadId", wintypes.DWORD)]


def run_hidden(arguments: list[str]) -> int:
    """Run this script again on a desktop of its own, which everything it starts inherits."""
    user32.CreateDesktopW.restype = wintypes.HANDLE
    desktop = user32.CreateDesktopW(DESKTOP, None, None, 0, 0x10000000, None)  # GENERIC_ALL
    if not desktop:
        raise ctypes.WinError(ctypes.get_last_error())
    startup, process = StartupInfo(), ProcessInformation()
    startup.cb, startup.lpDesktop = ctypes.sizeof(startup), DESKTOP
    line = ctypes.create_unicode_buffer(subprocess.list2cmdline([sys.executable, str(Path(__file__).resolve()), HIDDEN, *arguments]))
    create_no_window = 0x08000000
    if not kernel32.CreateProcessW(None, line, None, None, False, create_no_window, None, None, ctypes.byref(startup), ctypes.byref(process)):
        raise ctypes.WinError(ctypes.get_last_error())
    kernel32.WaitForSingleObject(process.hProcess, 0xFFFFFFFF)
    code = wintypes.DWORD()
    kernel32.GetExitCodeProcess(process.hProcess, ctypes.byref(code))
    return code.value


# --- the made-up GitHub --------------------------------------------------------------------------------------


class GitHub(http.server.ThreadingHTTPServer):
    def __init__(self, zip_path: Path) -> None:
        super().__init__(("127.0.0.1", 0), Page)
        self.data = zip_path.read_bytes()
        self.version = ""
        self.address = f"http://127.0.0.1:{self.server_port}/releases"
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def releases(self) -> bytes:
        name = f"CitizenTelemetry-{self.version}-windows.zip"
        asset = {
            "name": name,
            "browser_download_url": f"http://127.0.0.1:{self.server_port}/{name}",
            "size": len(self.data),
            "digest": "sha256:" + hashlib.sha256(self.data).hexdigest(),
        }
        return json.dumps([{"tag_name": f"v{self.version}", "draft": False, "html_url": "https://github.com/", "assets": [asset]}]).encode()


class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        data = self.server.releases() if self.path == "/releases" else self.server.data
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_: object) -> None:
        pass


# --- the app ---------------------------------------------------------------------------------------------------


def powershell(command: str) -> str:
    result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command], capture_output=True, text=True, creationflags=0x08000000)
    return result.stdout


def processes(folder: Path) -> list[int]:
    """The app's processes started from this folder, never another copy's."""
    found = powershell(f"Get-Process CitizenTelemetry -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -like '{folder}\\*' }} | ForEach-Object {{ $_.Id }}")
    return [int(line) for line in found.split()]


def request(port: int, path: str, body: object = None) -> object:
    data = None if body is None else json.dumps(body).encode()
    call = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data, {"Content-Type": "application/json"})
    with urllib.request.urlopen(call, timeout=5) as answer:
        return json.loads(answer.read() or b"null")


def wait(what: str, look, seconds: int = 120):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            if found := look():
                return found
        except OSError:
            pass
        time.sleep(0.5)
    check(f"{what} (waited {seconds} s)", False)


def port_of(app: Path, not_pid: int = 0) -> tuple[int, int] | None:
    for pid in processes(app):
        if pid == not_pid:
            continue
        ports = powershell(f"Get-NetTCPConnection -State Listen -OwningProcess {pid} -ErrorAction SilentlyContinue | ForEach-Object {{ $_.LocalPort }}")
        for port in ports.split():
            return pid, int(port)
    return None


def check(what: str, true: object) -> None:
    print(f"{'ok    ' if true else 'FAILED'} {what}", flush=True)
    if not true:
        raise SystemExit(1)


def install(app: Path, github: GitHub, version: str) -> int:
    """INSTALL & RESTART in the running app; returns the new one's port."""
    github.version = version
    pid, port = wait("the app starts", lambda: port_of(app))

    def ready() -> bool:
        staged = app / "_update" / "version.txt"
        return staged.is_file() and staged.read_text(encoding="utf-8").strip() == version

    wait(f"{version} is downloaded", ready)
    time.sleep(1)
    answer = request(port, "/api/updates/install", {})
    check(f"INSTALL & RESTART accepted: {answer}", answer == {"installing": version})
    new_pid, new_port = wait("the new version starts", lambda: port_of(app, not_pid=pid))
    check("the old one closed", pid not in processes(app) and new_pid != pid)
    return new_port


def main(old_zip: Path, new_zip: Path, work: Path) -> None:
    local, app, exports = work / "local", work / "app" / "CitizenTelemetry", work / "app" / "CitizenTelemetry" / "config" / "saves"
    with zipfile.ZipFile(old_zip) as archive:
        archive.extractall(work / "app")
    new_version = new_zip.name.removeprefix("CitizenTelemetry-").removesuffix("-windows.zip")
    settings = local / "CitizenTelemetry"
    settings.mkdir(parents=True)
    (exports / "panels").mkdir(parents=True, exist_ok=True)
    (work / "game").mkdir()
    made_up = {
        "app-theme.json": {"theme": "strike"},
        "welcome.json": {"done": True},
        "sound-alerts.json": {
            "format": "citizen-telemetry-sound-profile", "version": 1, "name": "Current alerts",
            "alerts": [{"id": "gear-deployed", "enabled": True, "fileName": "a.ogg", "audio": {"type": "audio/ogg", "base64": "T2dnUw=="}}],
        },
    }
    for name, data in made_up.items():
        (settings / name).write_text(json.dumps(data), encoding="utf-8")
    (exports / "panels" / "mine.json").write_text("{}", encoding="utf-8")
    (app / "notes.txt").write_text("the player's", encoding="utf-8")

    github = GitHub(new_zip)
    github.version = new_version
    environment = {**os.environ, "LOCALAPPDATA": str(local), "CT_UPDATE_API": github.address, "CT_GAME_FOLDER": str(work / "game")}
    subprocess.Popen([str(app / EXE)], cwd=app, env=environment)
    try:
        port = install(app, github, new_version)
        check("the new files are in place", not (app / "_internal").exists() and (app / "licenses" / "rust-packages.md").is_file())
        check("the player's files stay", (app / "notes.txt").is_file() and (exports / "panels" / "mine.json").is_file())
        check("the exports joined the settings", (settings / "saves" / "panels" / "mine.json").is_file())
        check("the settings were backed up", (settings / "backup-before-2.0" / "app-theme.json").is_file())
        check("the alerts keep their sound", request(port, "/api/sound-alerts")["profile"] == made_up["sound-alerts.json"])
        check("the theme is the same", json.loads((settings / "app-theme.json").read_text(encoding="utf-8")) == made_up["app-theme.json"])
        wait("the window opens", lambda: (settings / "webview").is_dir())
        log = settings / "logs" / "app.log"
        wait("the page connects", lambda: "The interface is connected." in log.read_text(encoding="utf-8"))
        check("the new app writes its own log", True)
        wait("the old files are removed", lambda: not list(app.glob("*.old")) and not (app / "_update").exists(), 60)
        check("the old files are removed", True)

        github.version = "99.0.0"
        request(port, "/api/updates/check", {})
        install(app, github, "99.0.0")
        check("the new app updates itself", (settings / "logs" / "update.log").read_text(encoding="utf-8").count("Installed.") == 2)
    finally:
        for pid in processes(work):
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
    print("DONE", flush=True)


if __name__ == "__main__":
    if sys.argv[1:2] == [HIDDEN]:
        paths = [Path(path) for path in sys.argv[2:]]
        with (paths[2] / "result.txt").open("w", encoding="utf-8") as result:
            sys.stdout = sys.stderr = result
            try:
                main(*paths)
            except Exception:
                traceback.print_exc()
                code = 1
            except SystemExit as stop:
                code = stop.code
            else:
                code = 0
        os._exit(code)  # standard output is closed
    else:
        if len(sys.argv) != 4:
            raise SystemExit(__doc__)
        old, new, folder = (Path(path).resolve() for path in sys.argv[1:])
        folder.mkdir(parents=True)
        failed = run_hidden([str(old), str(new), str(folder)])
        print((folder / "result.txt").read_text(encoding="utf-8"))
        raise SystemExit(failed)
