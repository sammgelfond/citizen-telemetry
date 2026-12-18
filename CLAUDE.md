# Citizen Telemetry (Rust): notes for Claude

A full rewrite of Citizen Telemetry's Python side in Rust (Tauri), keeping the Svelte 5 interface.
Read `PLAN.md` first: it has the steps and where things stand.

## The original app

It is in `../citizen_telemetry` (Python, shipped to players). **Read it, never change it from here**: no edits,
commits or builds there. Its `CLAUDE.md` describes every feature and file format, and its tests
(`tests/`) say how each part must behave. The comparison starts from its commit `a8fa6da` (2026-12-18).

## Rules

- **Never send real keys or game actions in tests or tools**: use fakes. To run the app itself, always set
  `CT_GAME_FOLDER` (a made-up game folder): keys are then printed, never sent.
- **The game's files are read only** (`actionmaps.xml`, `attributes.xml`, `Game.log`, `logbackups`, `Data.p4k`,
  `StarCitizen.exe`). Tests use made-up files, never the player's.
- **No key-press automations**: one player press, one key (RSI's Terms of Service).
- **Never write to the original app's settings** (`%LOCALAPPDATA%\CitizenTelemetry`). During the trial this app
  uses `%LOCALAPPDATA%\CitizenTelemetryRust`; it may copy the originals there.
- The telemetry passphrase is a secret: never in a log, a response, the state message or a commit.
- No personal data in committed files or in requests to outside services.
- UI text and code in English; reply to the user in French.
- Light on RAM, CPU and GPU: measure against the Python app, in the same session.
- Commit and push only when the user asks.
