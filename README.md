# Star Citizen Telemetry Reader

A Windows application for reading Star Citizen telemetry. Python receives the gRPC stream and writes logs; the Svelte/TypeScript interface is served locally and displayed in a pywebview window. The dark dashboard shows ship identification, flight instruments, landing gear, systems, shields, weapons and countermeasures, pilot status, events, force feedback, and turret telemetry.

**Star Citizen Live compatibility: build 13220821 (user-confirmed).**

The application is read-only and sends no commands to the game. Dashboard cards include a ship silhouette, flight instruments, shield quadrants, landing gear/VTOL, and a dedicated view for weapons, gimbals, and countermeasures. The telemetry does not provide ammunition counts or firing history. The local server is bound to `127.0.0.1`; phone access is not enabled.

## Screenshots

The telemetry values shown below are illustrative preview data.

| Dashboard | Sound profiles |
| --- | --- |
| ![Telemetry dashboard preview](screenshots/dashboard.png) | ![Sound profile selector and alert setup](screenshots/sound-alerts.png) |

![Repeat and volume controls for a sound alert](screenshots/sound-alert-rule.png)

## Customize the dashboard

Drag a card by its title to move it. While dragging, a preview marks the destination before you release. Drag the lower-right corner grip to resize a card; width snaps to the dashboard grid and height grows with the drag. Card sizes are saved in this browser and adapt to narrower screens. Use **−** to collapse a card to its title and **+** to expand it. **+ ADD CARD** shows another card, **×** removes it, and **RESET** restores the default layout. The layout is saved locally in `%LOCALAPPDATA%\CitizenTelemetry\dashboard-layout.json`.

Shield faces are numbered because the API reference does not specify their front/back/left/right orientation. Cards are visual only; no button controls the ship.

## Sound alerts

Open **ALERTS & SOUNDS** and use the single **WHAT TO LISTEN FOR** menu to choose any numeric, boolean, or state/text telemetry field, or a game event such as proximity warning, landing gear, or player death. Numeric fields can trigger when rising above, falling below, reaching an exact slider/typed threshold, or changing; boolean and state fields can trigger on changes or an exact value. Field-based alerts can repeat their sound every 1–60 seconds while the condition remains active, such as a low-altitude warning. Fields known to the telemetry schema are available before connecting, and any extra fields in the live stream appear automatically.

Sound files and preferences are stored in this browser's local IndexedDB database and are not uploaded. Alerts play only while the dashboard is open and telemetry is connected. Custom numeric fields are discovered from the telemetry stream; known flight, shield, and pilot metrics can also be configured before connecting.

Each alert has its own volume control. Save and load named profiles from the **SAVED PROFILES** menu; profiles include alert settings, embedded audio, repeat intervals, and volume levels. The profiles are stored in `config/saves/` beside the application, and loading one replaces the current alert settings.

## Install and launch

On Windows, double-click `installer.bat` to create the Python 3.15 virtual environment and install the application requirements. When it finishes, start the application with `lancer.bat`.

To install manually from PowerShell:

```powershell
py -3.15 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe telemetry_app.py
```

After installation, you can also launch the application by double-clicking `lancer.bat`. It accepts application options too, for example `lancer.bat --address 127.0.0.1:2942`.

The reader connects to `127.0.0.1:2942` by default. You can enter another address in the window or pass it at launch:

```powershell
.\.venv\Scripts\python.exe telemetry_app.py --address 127.0.0.1:2942
```

## Telemetry logging

Logging is disabled at startup. Click **START LOG** to write telemetry changes, then **STOP LOG** to close the file. Logs are created in `logs/` as JSON Lines (`.jsonl`) files, with a timestamp for each entry. Only changed fields are written; a `null` value means a field has returned to its default and is no longer being transmitted. The file is flushed after each entry and is not tracked by version control.

Logs may contain your aUEC balance, ship name, and identifiers supplied by the game. Keep them private before sharing.

## Enable in-game telemetry

The server must be enabled in the Star Citizen client. Settings vary by game version: for 4.10.x builds, research references `GRPC_CLIENT_SERVER_ENABLED=true` as a Windows environment variable inherited by the RSI Launcher; 5.0 versions may use `server.game.telemetry.enabled = 1` in `USER.cfg`. Check the release notes for your build before changing these settings.

The reference API normally listens on `127.0.0.1:2942`. Frames arrive after your character spawns in-game, not in menus or while loading. No authentication is used; keep the server bound to localhost and do not expose it to your network.

## Development

The compiled interface is in `web/dist`. To modify it, install its dependencies and rebuild:

```powershell
cd .\web
npm.cmd install
npm.cmd run check
npm.cmd run build
cd ..
```

Normal launch uses the compiled files and does not require Node.js. The Python server sends telemetry state to the interface over a local WebSocket.

The target schema is in `sc_telemetry_v1.proto`. After changing it, regenerate the gRPC/protobuf modules with:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m grpc_tools.protoc -I. --python_out=. --grpc_python_out=. sc_telemetry_v1.proto
```

Run the tests with:

```powershell
.\.venv\Scripts\python.exe -m unittest
```
