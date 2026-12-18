# Performance checks

Tools to measure the app without the game: a fake telemetry server and two DevTools scripts.
They never touch the game or send keys.

## Setup

1. Back up `%LOCALAPPDATA%\CitizenTelemetry\windows.json`: the run moves windows around.
2. Start the fake game (made-up values from the demo server, every number moving):

   ```sh
   .venv/Scripts/python.exe tools/perf/fake_game.py --rate 10
   ```

3. Start the app from the sources with a debugging port:

   ```sh
   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 .venv/Scripts/python.exe app/telemetry_app.py
   ```

4. Afterwards, close the app and the fake game and put `windows.json` back.

## Page work per tab

```sh
cd tools/perf && ../../.venv/Scripts/python.exe measure.py
```

It reloads the main window (so it runs the `web/dist` on disk), connects it to the fake game and
prints, for DASHBOARD, COCKPIT and ALERTS, the page's main-thread time in ms per second.

To compare two builds, measure in the same session: copy `web/dist` aside, `git checkout <old> --
web/dist` (and `git clean -fd web/dist`), measure, then put the new `web/dist` back and measure
again. The script prints which build ran.

Reference (fake game at 10 frames/s, 2026-12-06): DASHBOARD 359 → 49 ms/s, COCKPIT 405 → 79,
ALERTS 56 → 22, before and after removing transitions on live values and freezing the hidden
cockpit. It is a worst case: the fake game changes every number on every frame.

## Long session (leaks)

```sh
cd tools/perf && ../../.venv/Scripts/python.exe memory.py --minutes 25
```

Every minute it shows each tab in turn, forces a garbage collection and prints the page's JS heap,
DOM nodes and listeners and the server's memory. A column that keeps climbing is a leak.
