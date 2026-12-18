# PyInstaller recipe for the packaged app: one folder, CitizenTelemetry.exe and _internal.
# Build it with tools/build_exe.sh (it builds web/dist first and passes the version).
# -*- mode: python -*-
import os
from pathlib import Path

ROOT = Path(SPECPATH).parent
VERSION_FILE = os.environ.get("CT_VERSION_FILE")

a = Analysis(
    [str(ROOT / "app" / "telemetry_app.py")],
    pathex=[str(ROOT / "app")],
    datas=[
        (str(ROOT / "web" / "dist"), "web/dist"),
        (str(ROOT / "assets" / "app.ico"), "assets"),
        # The version, read by app_updates.current_version().
        (str(ROOT / "web" / "package.json"), "web"),
    ],
    # web_app is imported inside main(), after the console is set up.
    hiddenimports=["web_app"],
    excludes=["tkinter", "grpc_tools", "pip", "setuptools"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="CitizenTelemetry",
    icon=str(ROOT / "assets" / "app.ico"),
    version=VERSION_FILE,
    console=False,
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, name="CitizenTelemetry", upx=False)
