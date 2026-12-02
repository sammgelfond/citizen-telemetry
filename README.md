# Citizen Telemetry

**A read-only, real-time Star Citizen telemetry dashboard for Windows.**

[English](README.md) · [Français](README.fr.md)

View your ship, flight instruments, shields, systems, weapons, and more in a local desktop app. The Python backend receives telemetry over gRPC; the Svelte dashboard runs inside a native window.

> **Compatibility:** user-confirmed with Star Citizen Live build `13220821`. Game updates may change telemetry compatibility.

## Dashboard preview

The screenshots show illustrative preview data.

| Live dashboard | Sound alerts |
| --- | --- |
| ![Telemetry dashboard](screenshots/dashboard.png) | ![Sound alerts and saved profiles](screenshots/sound-alerts.png) |

| Layout editing | Alert rule |
| --- | --- |
| ![Dashboard layout editing on a 12-column grid](screenshots/dashboard-edit.png) | ![Sound alert repeat and volume controls](screenshots/sound-alert-rule.png) |

## What you can do

- Monitor ship status, flight data, shields, landing gear, weapons, and other telemetry.
- Click **EDIT LAYOUT** to place cards anywhere on a 12-column grid, resize them freely, add or remove them; your layout is saved on your computer.
- Create sound alerts for telemetry values and game events, with repeat intervals and per-alert volume.
- Save and load named sound profiles.
- Optionally record telemetry changes to timestamped JSONL log files.

The app is **read-only**: it displays telemetry and does not send controls or commands to the game. The telemetry API does not provide ammunition counts or firing history.

## Get started

**Requirements:** Windows and Python 3.15 with the Python Launcher (`py`). Node.js is not needed to run the app.

1. Download or clone this repository.
2. Double-click `installer.bat` to create the virtual environment and install Python requirements.
3. Double-click `lancer.bat` to start the dashboard.
4. Enable the game's telemetry server for your game version and enter the game. Data normally becomes available after your character spawns.

The app connects to `127.0.0.1:2942` by default. You can enter another server address in the app or pass one when launching:

```powershell
.\lancer.bat --address 127.0.0.1:2942
```

### Manual installation

From PowerShell in the repository folder:

```powershell
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe telemetry_app.py
```

## Privacy and safety

- The telemetry server binds to `127.0.0.1` by default. Keep it local; do not expose it to your network.
- Sound files, alert rules, and dashboard layout are saved on your computer (in `%LOCALAPPDATA%\CitizenTelemetry`) and restored at every launch.
- Logging is off until you choose **START LOG**. Logs can contain your aUEC balance, ship name, and game-provided identifiers; treat them as private.

## Troubleshooting

- **The installer cannot find Python:** install Python 3.15 and its Python Launcher, then run `installer.bat` again.
- **The dashboard has no telemetry:** check that the telemetry server is enabled for your game version, confirm its address and port, and enter the game world.
- **The window does not open:** run `lancer.bat` from a terminal to see any error message.

## Development

The compiled dashboard is included in `web/dist`, so Node.js is only needed when changing the web interface:

```powershell
cd .\web
npm.cmd install
npm.cmd run check
npm.cmd run build
cd ..
```

Run the Python tests with:

```powershell
.\.venv\Scripts\python.exe -m unittest
```

This is an independent community project and is not affiliated with Cloud Imperium Games.
