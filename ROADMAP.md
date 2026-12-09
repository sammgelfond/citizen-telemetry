# Roadmap

What is being tested now, what comes next, and what waits on the game. Plans change with your
feedback and with Star Citizen's patches: nothing here has a date.

```mermaid
flowchart LR
    NOW["🧪 <b>NOW</b><br/>1.0.0-rc.5 in testing<br/><br/>HUDs over the game<br/>LOGBOOK<br/>New cockpit panels"]
    NEXT["🎯 <b>NEXT</b><br/>1.0.0<br/><br/>Ready-made HUDs ✅<br/>Voice alerts ✅<br/>Fixes from your reports<br/>Fresh screenshots<br/>First stable release"]
    LATER["💡 <b>AFTER 1.0</b><br/><br/>LOGBOOK export and stats<br/>Phone vibration<br/>Flight charts"]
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

## 🧪 Now: testing 1.0.0-rc.5

The newest release. These parts have not been tried much in real play yet, so your reports count most here.

- [ ] **HUDs over the game** with Star Citizen in **Borderless** window mode: they stay on top (also after Alt+Tab), clicks reach the game, the game keeps the focus, MOVE HUDS drags and resizes them, the HUD key hides and shows them, and ON FOOT / IN A SHIP HUDs appear and disappear when they should.
- [ ] **LOGBOOK** with your own past sessions, in its own window and on the phone.
- [ ] **New cockpit panels** (FLIGHT, COMBAT, SYSTEMS, SALVAGE, MINING): every button pressing the right key in game, the targeting keypad and power rockers included.
- [ ] **The update from 1.0.0-rc.4** (INSTALL & RESTART).

## 🎯 Next: 1.0.0

- [x] **Ready-made HUDs** for COMBAT, LANDING, ON FOOT and MISSION, each shown at the right moment (done, in the next version).
- [x] **Voice alerts**: an alert can say a line ("Shields down", "Fuel low") in one of three voices, offline (done, in the next version).
- [ ] Fix what the rc.5 testing turns up.
- [ ] New screenshots in the README, showing the HUDs and the LOGBOOK.
- [ ] **1.0.0**, the first stable release, once no serious bug is left.

## 💡 After 1.0

| Idea | What it does |
| --- | --- |
| **LOGBOOK export** | Save your sessions to a file, or copy a session summary ready to paste on Discord (no handle, no ids). |
| **LOGBOOK stats** | Hours played per week, the ships you fly most, missions completed and failed by type. |
| **Phone vibration** | A short buzz when you press a cockpit button on the phone, with a switch to turn it off. |
| **Flight charts** | Curves of a recorded flight (speed, fuel, quantum jumps), read from RECORD TELEMETRY files. |

## ⏳ Waiting for the game

The app can only show what Star Citizen's telemetry sends. These are ready or planned, and come as soon as the values reach the LIVE servers:

| | Status |
| --- | --- |
| **Shields, hull, NAV / SCM mode** | Already built in the app. They show up by themselves when the game sends them again. |
| **Quantum travel** (destination, distance, time left) | Seen on a PTU build. Comes once it reaches LIVE. |
| **Location** (where you are, armistice zone) | Seen on a PTU build. Comes once it reaches LIVE. |
| **Tracked contract** (the mission you really track, its current objective) | Seen on a PTU build. Would replace the app's guess from `Game.log`. |
| **Game performance** (FPS, ping, server FPS) | Seen on a PTU build. Comes once it reaches LIVE. |
| **Cockpit buttons through the game's own actions** | Seen on a PTU build. Would make buttons work without matching keybinds. Studied after real tests, one press = one action. |

## 🚫 Not planned

- **Automated key presses** (macros, timed or chained inputs): RSI's Terms of Service ban automated inputs. Every key the app sends starts with your own press, one press for one action.
- **Ammunition counts and firing history**: the telemetry does not provide them.

## Have an idea?

[Open an issue](../../issues/new/choose) and pick **Idea or request**. What players ask for moves up this list.
