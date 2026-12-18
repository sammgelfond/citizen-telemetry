# Roadmap

What is being tested now, what comes next, and what waits on the game. Plans change with your
feedback and with Star Citizen's patches: nothing here has a date.

## Telemetry status

[![Telemetry: LIVE 4.10 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20LIVE%204.10-ACTIVE-2ea043)](ROADMAP.md#telemetry-status) [![Telemetry: PTU 5.0 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20PTU%205.0-ACTIVE-2ea043)](ROADMAP.md#telemetry-status)

| Game build | Telemetry |
| --- | --- |
| **LIVE 4.10** | 🟢 **Active**: the app reads the game's telemetry. |
| **PTU 5.0** | 🟢 **Active**: the app reads the game's telemetry (the 5.0 passphrase is read from the game's settings). |

```mermaid
flowchart LR
    NOW["🧪 <b>NOW</b><br/>1.0.0 released<br/><br/>Voice alerts and MY LINES<br/>HUDs over the game<br/>LOGBOOK"]
    NEXT["🎯 <b>NEXT</b><br/>Next update<br/><br/>Cockpit pages that follow you<br/>New SETTINGS window<br/>LOGBOOK: LIVE and PTU apart<br/>ON FOOT STATUS card<br/>Star Citizen 5.0 ready"]
    LATER["💡 <b>AFTER 1.0</b><br/><br/>LOGBOOK export and stats<br/>Checklists<br/>Stream Deck, OBS, RGB lights<br/>Party by code, online backup"]
    GAME["⏳ <b>WHEN THE GAME SENDS IT</b><br/><br/>Quantum travel, location<br/>Tracked contract<br/>Shields, hull, NAV / SCM"]

    NOW --> NEXT --> LATER
    GAME -.-> LATER

    classDef now fill:#2f6b3a,stroke:#7fd48f,color:#ffffff
    classDef next fill:#7a5a14,stroke:#f0c25a,color:#ffffff
    classDef later fill:#23476e,stroke:#7fb4f0,color:#ffffff
    classDef game fill:#4a4a4a,stroke:#b0b0b0,color:#ffffff,stroke-dasharray: 5 5
    class NOW now
    class NEXT next
    class LATER later
    class GAME game
```

| | Meaning |
| --- | --- |
| 🧪 | Released, being tested: tell us how it goes |
| 🎯 | Next on the list |
| 💡 | Planned or being considered |
| ⏳ | Ready or planned, but waiting for Star Citizen to send the values |
| 🚫 | Not planned, and why |

## 🧪 Now: 1.0.0

The first stable release. These parts have not been tried much in real play yet, so your reports count most here.

- [ ] **Voice alerts** in real play: the lines, the COCKPIT CHIME and RADIO sounds, SAY TWICE, and your own lines from [Citizen Telemetry Voices](https://github.com/sammgelfond/citizen-telemetry-voices) under MY LINES. Tell us if a word sounds wrong.
- [ ] **Ready-made HUDs** (COMBAT, LANDING, ON FOOT, MISSION) showing at the right moment.

- [ ] **HUDs over the game** with Star Citizen in **Borderless** window mode: they stay on top (also after Alt+Tab), clicks reach the game, the game keeps the focus, MOVE HUDS drags and resizes them, the HUD key hides and shows them, and ON FOOT / IN A SHIP HUDs appear and disappear when they should.
- [ ] **LOGBOOK** with your own past sessions, in its own window and on the phone.
- [ ] **New cockpit panels** (FLIGHT, COMBAT, SYSTEMS, SALVAGE, MINING): every button pressing the right key in game, the targeting keypad and power rockers included.
- [ ] **The update from 1.0.0-rc.5** (INSTALL & RESTART).

## 🎯 Next: the next update

Already built, coming in the next update:

- [x] **Cockpit pages that follow you**: each page can show by itself ON FOOT, IN A SHIP, IN A TURRET, in NAV or SCM mode, on the PC, the phone and in FULL SCREEN ([#6](../../issues/6)).
- [x] **A real SETTINGS window**: categories on the left, one at a time on the right.
- [x] **LOGBOOK: LIVE and PTU told apart**: each session takes its branch from its own log, copies made by the launcher are merged, a coloured chip per branch, sessions grouped by month, PLAYING NOW.
- [x] **Star Citizen 5.0 ready**: the telemetry passphrase read from the game, cockpit buttons that can ask the game itself (GAME ACTION), CPU, GPU and shard in the footer.
- [x] **ON FOOT STATUS card**: health, oxygen, food, water, your injuries, where you are and your balance, on the ON FOOT dashboard, in the cockpit and in a HUD.
- [x] Smaller fixes: shorter seat names, no QT SPOOLED in SCM, one-bubble shields, the ship's colour follows its hull, a HUD key needs Ctrl, Shift or Alt.
- [ ] Fix what the 1.0.0 testing turns up.

Done in 1.0.0: ready-made HUDs, voice alerts with your own lines, the two-column ALERTS & SOUNDS, new README screenshots with the HUDs and the LOGBOOK.

## 💡 After 1.0

| Idea | What it does |
| --- | --- |
| **LOGBOOK export** | Save your sessions to a file, or copy a session summary ready to paste on Discord (no handle, no ids). |
| **LOGBOOK stats** | Hours played per week, the ships you fly most, missions completed and failed by type. |
| **Phone vibration** | A short buzz when you press a cockpit button on the phone, with a switch to turn it off. |
| **Flight charts** | Curves of a recorded flight (speed, fuel, quantum jumps), read from RECORD TELEMETRY files. |
| **Gains per session** | The aUEC you gained or lost in each LOGBOOK session. |
| **Checklists** | A checklist card (take-off, landing…) whose lines tick themselves from the telemetry. |
| **After-combat report** | A short summary once a fight is over: shields, hull, decoys and noise used. |
| **Mission ending alert** | A sound when the time left on the mission you track runs out. |
| **Stream Deck** | A plugin to put your cockpit buttons on a Stream Deck. |
| **OBS overlay** | A source to show a HUD in your streams. |
| **RGB lights** | Lighting (iCUE, VIRPIL…) that reacts to your alert rules. |
| **App website** | A simple page for the app, with the download button. |
| **Party by code** | Join friends with a code and see their ship, where they are and their mission. |
| **Online backup and gallery** | Back up your panels, HUDs and alerts online, and share panels with other players. |

## ⏳ Waiting for the game

The app can only show what Star Citizen's telemetry sends. These are ready or planned, and come as soon as the values reach the LIVE servers:

| | Status |
| --- | --- |
| **Shields, hull, NAV / SCM mode** | Already built in the app. They show up by themselves when the game sends them again. |
| **Quantum travel** (state of the jump) | Built in the app (QUANTUM line in FLIGHT). Shows once Star Citizen 5.0 reaches LIVE. |
| **Location** (where you are, armistice zone, CrimeStat) | Built in the app (top of ENVIRONMENT). Shows once Star Citizen 5.0 reaches LIVE. |
| **Tracked contract** (the mission you really track, its progress) | Built in the app (MISSIONS). Replaces the app's guess from `Game.log` once Star Citizen 5.0 reaches LIVE. |
| **Game performance** (FPS, CPU, GPU, ping, server, shard) | Built in the app (footer). Shows once Star Citizen 5.0 reaches LIVE. |
| **Cockpit buttons through the game's own actions** | Built in the app (SEND: GAME ACTION, one press = one action, the key as backup). Works once Star Citizen 5.0 reaches LIVE. |

## 🚫 Not planned

- **Automated key presses** (macros, timed or chained inputs): RSI's Terms of Service ban automated inputs. Every key the app sends starts with your own press, one press for one action.
- **Ammunition counts and firing history**: the telemetry does not provide them.

## Have an idea?

[Open an issue](../../issues/new/choose) and pick **Idea or request**. What players ask for moves up this list.
