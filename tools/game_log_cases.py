"""Made-up Game.log lines and logbooks, with the Python app's answers, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/game_log_cases.py
It writes src-tauri/tests/data/game_log.json. Every line is made up (by the original app's own test helpers):
it never reads the player's game or logbook.
"""

import json
import random
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT.parent / "citizen_telemetry"
sys.path[:0] = [str(ORIGINAL / "app"), str(ORIGINAL / "tests")]

from logbook import Logbook, SessionReader  # noqa: E402
from mission_log import with_tracked_contract  # noqa: E402
from test_logbook import SESSION, session_lines  # noqa: E402
from test_mission_log import (  # noqa: E402
    DEF_A, MISSION_A, MISSION_B, OBJ_A1, OBJ_A2, OBJ_B1, ZERO, accept, at, contract_values, end_mission, log_mission, marker,
    mission_ended, notify, tracked, two_missions, upsert,
)

random.seed(7)
MISSIONS = [MISSION_A, MISSION_B, *(f"{n}3333333-3333-3333-3333-33333333333{n}" for n in range(8))]
OBJECTIVES = [OBJ_A1, OBJ_A2, OBJ_B1, "phase_x", "", *(f"cccccccc-0000-0000-0000-00000000000{n}" for n in range(8))]
TEXTS = ["Contract Accepted:  Go <EM4>[1/2 Rep]</EM4>", "New Objective: Fly there", "Objective Complete: Fly there\n", "Objective  failed: No\n\n",
         "Objectif terminé : Été à Yéla", "Objective Updated: 3 / 4 : :", "no label", "Objective Complete:", "a \"quoted\" [3] text: x",
         "Minor Injury Detected - Left arm - Tier 3 Treatment Required", "severe injury detected-HEAD", "Moderate Injury Detected - Torso : ",
         "No Injury Detected - Left arm", "No Injury Detected", "Minor Injury Detectedly - Head", "Severe Injury Detected - Tail", "x\n" * 14]
TAGS = ["Missions.Organization.A.B,+Missions.Organization.Ab,Missions.MissionType.Waves.Priority", "Missions.MissionType.", "+Missions.MissionType.Escort",
        "Other"]
STATES = ["INPROGRESS", "COMPLETED", "FAILED", "WITHDRAWN", "ENDED", "UNKNOWN"]
FLAGS = ["", "ShowInLog|", "Hidden|ShowInLog|", "HiddenInUI|", "HiddenX|"]


def active(second: int, objective: str, text: str, flags: str, hidden: int) -> str:
    return at(second, f"<CMissionLogEntry::UpdateActiveObjective> Objective updated id={objective}, flags={flags}, hidden=0, "
              f"hiddenInUI={hidden}, markerHidden=0, uiDisplay[Priority=1][Text={text}] [Team_X][Missions]")


def any_lines(second: int) -> list[str]:
    pick = random.choice
    mission, objective = pick(MISSIONS), pick(OBJECTIVES)
    return pick([
        lambda: [accept(second, mission, pick(TAGS))],
        lambda: [marker(second, mission, pick(["", "Contract_0"]), objective, 7)],
        lambda: notify(second, pick(TEXTS), pick([mission, mission, ZERO]), objective),
        lambda: notify(second, pick(TEXTS), mission),
        lambda: [upsert(second, pick([mission, mission, ZERO]), objective, pick(STATES), pick(FLAGS))],
        lambda: [upsert(second, mission, objective, pick(STATES)).replace("ObjectiveUpserted>", "ObjectiveComplete>")],
        lambda: [active(second, objective, pick(["Protect it", "Health:", "Go to ~mission(X)", "50%", "<x>", " ", "Two  spaces"]), pick(FLAGS), pick([0, 1]))],
        lambda: [tracked(second, pick([mission, ZERO]), objective, pick([True, False]))],
        lambda: [mission_ended(second, mission, pick(STATES))],
        lambda: [end_mission(second, mission, pick(["Complete", "Fail", "Abandon", "Other"]), "Mission Ended")],
        lambda: [pick(SESSION)],
        lambda: [pick(SESSION).replace("5550003", "5550001")],
        lambda: [pick(["", "no time", "<2030-01-01T10:00:00Z>", "<bad> x", "<2030-01-01T10:00:59.5Z>  <SystemQuit>"])],
    ])()


HEADERS = [
    ["Executable: D:\\Games\\Somebody\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe"],
    ["Executable: C:/SC/StarCitizen/tech-preview/Bin64/StarCitizen.exe", "[Trace] Environment:   PUB"],
    ["Executable: C:\\SC\\Other\\Bin64\\StarCitizen.exe", "[Trace] Environment:   pub"],
    ["[Trace] Environment:   EPTU"], ["[Trace] Environment:   MADEUP"],
]

# The second run of each log: with the game's own texts.
BRIEFS = {DEF_A: {"title": "Quiet Patrol", "description": "Fly out.\n\nCome back."}, "12345678-90ab-cdef-1234-567890abcdef": {"title": "Patrol near [Location]"}}


def log(name: str, lines: list[str]) -> dict:
    reader = SessionReader()
    for line in lines:
        reader.feed(line)
    tracker = reader.missions
    return {
        "name": name, "lines": lines, "snapshot": tracker.snapshot(), "briefed": tracker.snapshot(BRIEFS), "injuries": tracker.injuries.snapshot(), "closed": tracker.closed,
        "entry": reader.entry("PTU"), "live": reader.entry("LIVE", "x", finished=False),
    }


def logs() -> list[dict]:
    cases = [log("two missions", two_missions()), log("session", SESSION), log("crash", session_lines("Build(1)", 2, quit=False)), log("no time", ["x"])]
    cases += [log(f"header {n}", SESSION[:3] + [f"<2026-12-01T20:00:00.000Z> {line}" for line in lines] + SESSION[3:]) for n, lines in enumerate(HEADERS)]
    cases.append(log("late header", ["x"] * 200 + SESSION))
    for price in ("0.005000", "2.675000", "1234567.891", "99999999999.5"):
        cases.append(log(f"price {price}", [line.replace("750.000000", price).replace("12345.500000", price) for line in SESSION]))
    for n in range(40):
        lines = [line for second in range(random.choice([5, 20, 59])) for line in any_lines(second)]
        # The Rust version drops the missions going on when the player enters the universe again (its own test, in
        # missions.rs), the Python app does not: here they enter it before any mission.
        cases.append(log(f"random {n}", sorted(lines, key=lambda line: "<Join PU>" not in line)))
    return cases


def contracts() -> list[dict]:
    snapshot = {
        "available": True, "branch": "LIVE", "gameClosed": False, "trackedId": "m-old",
        "missions": [
            log_mission("m-old", "Old Patrol", tracked=True), log_mission("m-sweep", "Made-up Sécurity Sweep", definition="def-sweep"),
            {**log_mission("m-bare", None), "objectives": []}, log_mission("m-done", "Finished Run", state="completed", definition="def-done"),
        ],
    }
    nothing = {"available": False, "branch": None, "gameClosed": False, "trackedId": None, "missions": []}
    more = {"giver_name": " Made-up ", "current_objective.text": "Scan it", "objectives_completed": 1, "objectives_total": 4, "ends_at_unix_ms": "4102444800000"}
    cases = []
    for start in (snapshot, nothing):
        for who in ({}, {"title": "  ", "contract_id": ""}, {"contract_id": "def-sweep"}, {"contract_id": "m-bare", "title": "Named"}, {"contract_id": "def-done"},
                    {"title": "made-up SÉCURITY sweep"}, {"title": "finished run"}, {"contract_id": "c-9", "title": "Made-up Delivery"}, {"title": 3}):
            for details in ({}, more, {"objectives_total": True}, {"objectives_total": "4", "objectives_completed": 9}, {"objectives_total": 0},
                            {"objectives_total": 4.0}, {"objectives_total": -1}, {"objectives_total": "+3"}, {"ends_at_unix_ms": "soon"}, {"ends_at_unix_ms": 0},
                            {"ends_at_unix_ms": 1999}, {"ends_at_unix_ms": 999999999999999}, {"ends_at_unix_ms": "99999999999999999999999"}):
                values = contract_values(**who, **details)
                cases.append({"snapshot": start, "values": values, "expected": with_tracked_contract(start, values)})
    return cases


def merges() -> list[dict]:
    def entry(branch: str, name: str, version: str | None, log_branch: bool | None, reader: int) -> dict:
        data = {"id": f"{branch}/{name}", "branch": branch, "version": version, "started": "2026-11-01T10:00:00.000Z", "reader": reader, "live": False}
        return data if log_branch is None else {**data, "logBranch": log_branch}

    cases = []
    for _ in range(60):
        sessions, notes = [], {}
        for name in range(random.randint(1, 8)):
            # In the order the Rust version keeps them: the Python app breaks ties by the order of its file.
            for branch in sorted(random.sample(["EPTU", "LIVE", "PTU"], random.choice([1, 2, 2, 3]))):
                made = entry(branch, f"Build({name})", random.choice(["5.0.200", "5.0.201", "4.9.1", None]), random.choice([None, None, False, True]), random.choice([1, 2]))
                sessions.append(made)
                if random.random() < 0.5:
                    notes[made["id"]] = random.choice(["One.", "Two.", "é" * 1500])
        before = {"format": "citizen-telemetry-logbook", "version": 1, "sessions": sessions, "notes": notes}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "logbook.json"
            path.write_text(json.dumps(before), encoding="utf-8")
            book = Logbook(path)
            # A tie between branches is decided by the first one seen: left out.
            counts: dict[str, dict[str, int]] = {}
            for made in sessions:
                if made.get("logBranch"):
                    release = ".".join((made["version"] or "").split(".")[:2])
                    counts.setdefault(release, {}).setdefault(made["branch"], 0)
                    counts[release][made["branch"]] += 1
            if any(sorted(found.values())[-2:].count(max(found.values())) > 1 for found in counts.values()):
                continue
            book.import_backups([])
            cases.append({"before": before, "after": json.loads(path.read_text(encoding="utf-8"))})
    return cases


if __name__ == "__main__":
    target = ROOT / "src-tauri" / "tests" / "data" / "game_log.json"
    data = {"briefs": BRIEFS, "logs": logs(), "contracts": contracts(), "merges": merges()}
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print({key: len(value) for key, value in data.items()}, target.stat().st_size, "bytes")
