# Roadmap

What is being tested now and what comes next. Plans change with your
feedback and with Star Citizen's patches: nothing here has a date.

## Telemetry status

[![Telemetry: LIVE 5.0 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20LIVE%205.0-ACTIVE-2ea043)](ROADMAP.md#telemetry-status)

| Game build | Telemetry |
| --- | --- |
| **LIVE 5.0** | 🟢 **Active with 2.0.0 and later**: the passphrase the game now asks for is read from its settings. 1.0.0 and older cannot connect. |

```mermaid
flowchart LR
    NOW["🧪 <b>NOW</b><br/>2.10.0<br/><br/>BLUEPRINTS tab<br/>TO CRAFT<br/>LINK WITH SCMDB"]
    NEXT["🎯 <b>NEXT</b><br/>2.11.0<br/><br/>Your own DASHBOARDS<br/>Your ship in 3D<br/>A better phone page"]
    LATER["💡 <b>LATER</b><br/><br/>The app in French<br/>New looks for COCKPIT and HUDS<br/>LOGBOOK export"]

    NOW --> NEXT --> LATER

    classDef now fill:#2f6b3a,stroke:#7fd48f,color:#ffffff
    classDef next fill:#7a5a14,stroke:#f0c25a,color:#ffffff
    classDef later fill:#23476e,stroke:#7fb4f0,color:#ffffff
    class NOW now
    class NEXT next
    class LATER later
```

| | Meaning |
| --- | --- |
| 🧪 | Released, being tested: tell us how it goes |
| 🎯 | Next on the list |
| 💡 | Planned or being considered |
| 🚫 | Not planned, and why |

## 🧪 Now: 2.10.0

What your blueprints take and where to mine it, and the same blueprints on scmdb.net ([what changed](CHANGELOG.md)). Your reports count most on these parts:

- [ ] **TO CRAFT**: the materials and their amounts against a real fabricator, and the places: is the material really mined there?
- [ ] **LINK WITH SCMDB**: the three steps in your browser, then a blueprint won in game and one ticked on the site.
- [ ] **TITLES**: the name at the right moment when you reach a place or get into a ship, never twice, and the sounds.
- [ ] **THEME MAKER**: a theme of yours on the PC, the HUDs and the phone, and **THEMES** in the GALLERY.
- [ ] **THE TOUR**: is something unclear, or missing?
- [ ] **THE GALLERY**: panels, HUDs and widgets of other players in your own game (your keys may differ), sharing yours, and NEW VERSION.
- [ ] **CLOUD SAVE** and the account with Discord, above all on a second PC.
- [ ] **LANDING CALLS**: the heights at the right moment, the three warnings, and quiet when you do not land.
- [ ] **ROUND TRIP**, in TRADE → ROUTES: the load there and the load back, against what the shops really take.
- [ ] **BACKUP** and RESTORE with your own settings, above all on another PC.
- [ ] **TRADE**: the place it says you are in, the size of your hold, the SCU a shop has and still buys against its own terminal, the card during a jump, and the low fuel strip.
- [ ] **MY RUNS**: a purchase and its sale, with the right amounts, place and profit.
- [ ] **Quantum range**: the Gm shown before and after a long jump, against what the tank really loses.
- [ ] **HUDS**: the seven new HUDs in play, HUDs that stay over the game, and MOVE HUDS: moving and resizing them.
- [ ] **BRIDGE**, the second dashboard: above all its NOW card, in a fight and at landing.
- [ ] **Ready-made alerts**: TOUCHDOWN, FUEL LOW and OXYGEN LOW at the right moment.
- [ ] **LOGBOOK STATS** with your own sessions.
- [ ] **STREAM CARD** in OBS: the card, its banners, and the summary at the end.
- [ ] **MAP card**: your place and your jumps in Stanton, Pyro and Nyx, your pin following a jump to its end, the flag of a mission, distances, and both styles.
- [ ] **Sharing a DASHBOARD layout** ([#10](../../issues/10)): EXPORT and IMPORT… in EDIT LAYOUT.
- [ ] **Automatic connection**: the app opened before or after the game, and the game restarted.
- [ ] **WANTED BLUEPRINTS**: the missions, places and ranks shown for a blueprint, the strip and the chime when you accept one of those missions, and what the MISSIONS card says it can give.
- [ ] **STREAM DECK**: installing the plugin, cockpit buttons and values on a real deck, in play.
- ⏸️ **SOCIAL is paused**, in every version, while we [ask CIG](https://github.com/cig-oss/starcitizen-sdk/issues/12) whether players may share their telemetry in a party. Nothing to test there for now.
- [ ] **FEEDBACK** and **START WITH WINDOWS**.
- [ ] **The new top bar and dashboard**: the ready-made layouts, FIT TO WINDOW on your screen, and the frames that turn orange or red.
- [ ] **Cockpit tiles** on the PC and the phone, MAKE TILES on your own panels, and USE MY KEYS.
- [ ] **The ready-made panels**: COMPLETE, SALVAGE and MINING in real play.
- [ ] **The update from an older version** (INSTALL & RESTART, or the installer): your settings, panels, HUDs and alerts still there.
- [ ] **What Star Citizen 5.0 sends**: quantum travel, location, the tracked contract, ping and server; and shields, hull and NAV / SCM mode on your ship.
- [ ] **Cockpit buttons that ask the game itself** (SEND: GAME ACTION).
- [ ] **Cockpit pages that follow you** ([#6](../../issues/6)): IN A TURRET, NAV and SCM above all.
- [ ] **ON FOOT STATUS card**: your injuries, read from the game's log.
- [ ] **HUDs over the game** with Star Citizen in **Borderless** window mode: on top (also after Alt+Tab), clicks reaching the game, the HUD key, two screens with different scales.
- [ ] **Voice alerts** in real play, and your own lines from [Citizen Telemetry Voices](https://github.com/sammgelfond/citizen-telemetry-voices) under MY LINES.
- [ ] **LOGBOOK** with your own past sessions: restarts joined, the blueprints you received and those still to get, aUEC won or spent, and the summary when you quit the game.
- [ ] **Cockpit buttons on a double-tap bind**, and **ground vehicles** such as the Ursa.

## 🎯 Next: 2.11.0

Already built, and being tried before it is released:

- [ ] **DASHBOARDS of your own**: up to 16, from an empty one or from one of our nine, with screens like a fighter jet's or a Star Citizen ship's. You lay them out as you do a HUD. The two dashboards of today stay.
- [ ] **Your ship in 3D** on those dashboards.
- [ ] **Dashboards in the GALLERY**: try and add those of other players, and share yours.
- [ ] **Three new themes**: HOLOGRAM, RADAR and AMBER.
- [ ] **A better page on phones and tablets**: the screen stays on, the arrow keys go from tab to tab, a text size for each device, and LOGBOOK notes.
- [ ] **TITLES for what you earn**: the money and items of a mission, and a blueprint you receive.
- [ ] **FUEL and FLIGHT cards**: the hydrogen time left even when you are not burning any, and COUPLED and CRUISE beside the speed.

Still to do:

- [ ] Fix what the 2.10.0 testing turns up.

## 💡 Later

| Idea | What it does |
| --- | --- |
| **The app in French** | French first, then other languages. Players will be able to correct a translation, or add one. |
| **New looks for COCKPIT and HUDS** | The looks of the new dashboards for your panels, their buttons and your HUDs. |
| **LOGBOOK export** | Save all your sessions to a file. Copying one session for Discord is in 2.1.0. |
| **Flight charts** | Curves of a recorded flight (speed, fuel, quantum jumps), read from RECORD TELEMETRY files. |
| **Mission ending alert** | A sound when the time left on the mission you track runs out. |
| **HUDs in OBS** | A source to show any of your HUDs in your streams. |
| **RGB lights** | Lighting (iCUE, VIRPIL…) that reacts to your alert rules. |

## 🚫 Not planned

- **Automated key presses** (macros, timed or chained inputs): RSI's Terms of Service ban automated inputs. Every key the app sends starts with your own press, one press for one action.
- **Ammunition counts and firing history**: the telemetry does not provide them.

## Have an idea?

[Open an issue](../../issues/new/choose) and pick **Idea or request**. What players ask for moves up this list.
