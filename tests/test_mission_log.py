"""Mission reading from Game.log. Every line here is made up: never a real player's log."""

import asyncio
import json
import os
import tempfile
import time
import unittest
from pathlib import Path

from grid_layout import allowed_cards, validate_grid
from web_app import TelemetryWebApp
from mission_log import GameLogReader, MissionTracker, newest_game_log, previous_log, tracked_contract, with_tracked_contract


MISSION_A = "11111111-1111-1111-1111-111111111111"
MISSION_B = "22222222-2222-2222-2222-222222222222"
OBJ_A1 = "aaaaaaaa-0000-0000-0000-000000000001"
OBJ_A2 = "aaaaaaaa-0000-0000-0000-000000000002"
OBJ_B1 = "bbbbbbbb-0000-0000-0000-000000000001"
DEF_A = "dddddddd-0000-0000-0000-00000000000a"
ZERO = "00000000-0000-0000-0000-000000000000"
PLAYER = "TestPilot"


def at(second: int, body: str, prefix: str = "[Notice] ") -> str:
    return f"<2030-01-01T10:00:{second:02d}.000Z> {prefix}{body}"


def accept(second: int, mission: str, tags: str) -> str:
    return at(second, f"<CommsNotifications> SendCommsNotification +{tags},Missions.CommsNotifications.MissionAccept "
              f"- [cccccccc-0000-0000-0000-000000000000] - Mission: [{mission}], Player: {PLAYER}[1] [Team_X][Missions]")


def marker(second: int, mission: str, contract: str, objective: str, number: int) -> str:
    return at(second, f"<CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [{mission}], "
              f"generator name [Test_Generator], contract [{contract}], contractDefinitionId[{DEF_A}], "
              f"objectiveId [{objective}], markerEntityId [{number}], zoneHostId [1] [Team_X][Missions]")


def notify(second: int, text: str, mission: str, objective: str = "") -> list[str]:
    """A notification; a text with a newline spans several log lines, as in the game."""
    full = (f'<SHUDEvent_OnNotification> Added notification "{text}: " [3] to queue. New queue size: 1, '
            f"MissionId: [{mission}], ObjectiveId: [{objective}] [Team_X][Comms]")
    return [at(second, part, "[Notice] " if index == 0 else "") for index, part in enumerate(full.split("\n"))]


def upsert(second: int, mission: str, objective: str, state: str, flags: str = "ShowInLog|") -> str:
    return at(second, f"<ObjectiveUpserted> Received ObjectiveUpserted push message for: mission_id {mission} - "
              f"objective_id {objective} - state MISSION_OBJECTIVE_STATE_{state} - created 0 - flags={flags} [Team_X]")


def tracked(second: int, mission: str, objective: str, spam: bool = False) -> str:
    return at(second, f"<CObjectiveMarkerComponent::AddToPlayerDataBank> MissionObjectiveMarker_7[7] - Added to DataBank "
              f"of Player: {PLAYER}[1] - ZonePos: x: 1, missionId[{mission}], objectiveId[{objective}] [Team_X]",
              "[SPAM 12][Notice] " if spam else "[Notice] ")


def mission_ended(second: int, mission: str, state: str) -> str:
    return at(second, f"<MissionEnded> Received MissionEnded push message for: mission_id {mission} - mission_state MISSION_STATE_{state} [Team_X]")


def end_mission(second: int, mission: str, completion: str, reason: str) -> str:
    return at(second, f"<EndMission> Ending mission for player. MissionId[{mission}] Player[{PLAYER}] PlayerId[1] "
              f"CompletionType[{completion}] Reason[{reason}] [Team_X][Missions]")


def two_missions() -> list[str]:
    return [
        at(0, f"<Legacy login response> [CIG-net] User Login Success - Handle[{PLAYER}] [Team_X]"),
        at(1, "<GenerateLocationProperty> Generated Locations - variablename: Drop, locations: (X) contract: Offered_Contract_0 [Team_X]"),
        *notify(2, "Entered Monitored Space", ZERO),
        accept(3, MISSION_A, "Missions.Organization.TestGuild,Missions.Organization.TestGuild.North,Missions.MissionType.WaveAttack.Priority"),
        marker(3, MISSION_A, "TestGuild_Waves_0", OBJ_A1, 7),
        at(3, f"<CommsNotifications> CommsNotification [c] skipped - Mission [{MISSION_A}] not tracked by Player: {PLAYER}[1] [Team_X]"),
        *notify(3, "Contract Accepted:  Practice Run: Part #1", MISSION_A),
        *notify(3, "New Objective: Fly to the test area", MISSION_A, OBJ_A1),
        tracked(4, MISSION_A, OBJ_A1),
        accept(5, MISSION_B, "Missions.MissionType.DefendShip,Missions.Organization.TestPolice"),
        marker(5, MISSION_B, "TestPolice_Defend_0", OBJ_B1, 8),
        *notify(5, "Contract Accepted:  Ship In Trouble", MISSION_B),
    ]


def feed(lines: list[str]) -> MissionTracker:
    tracker = MissionTracker()
    for line in lines:
        tracker.feed(line)
    return tracker


def missions(tracker: MissionTracker) -> dict[str, dict]:
    return {mission["id"]: mission for mission in tracker.snapshot()["missions"]}


class MissionTrackerTests(unittest.TestCase):
    def test_an_accepted_mission_has_its_title_type_organization_and_objective(self) -> None:
        mission = missions(feed(two_missions()))[MISSION_A]
        self.assertEqual(mission["title"], "Practice Run: Part #1")
        self.assertEqual(mission["contract"], "TestGuild_Waves_0")
        self.assertEqual(mission["type"], "WaveAttack")
        self.assertEqual(mission["organization"], "TestGuild")
        self.assertEqual(mission["state"], "active")
        self.assertEqual(mission["objective"], "Fly to the test area")
        self.assertEqual(mission["acceptedAt"], "2030-01-01T10:00:03.000Z")

    def test_offered_contracts_and_zone_notifications_are_not_missions(self) -> None:
        tracker = feed(two_missions())
        self.assertEqual(set(tracker.missions), {MISSION_A, MISSION_B})
        self.assertNotIn("Offered_Contract_0", json.dumps(tracker.snapshot()))

    def test_the_snapshot_holds_no_player_name(self) -> None:
        tracker = feed(two_missions() + [mission_ended(9, MISSION_A, "COMPLETED"), end_mission(9, MISSION_A, "Complete", "Mission Ended")])
        self.assertNotIn(PLAYER, json.dumps(tracker.snapshot()))

    def test_tracking_follows_the_last_marker_added_and_its_switches(self) -> None:
        lines = two_missions()
        self.assertEqual(feed(lines).snapshot()["trackedId"], MISSION_A)
        switched = lines + [tracked(6, MISSION_B, OBJ_B1)]
        self.assertEqual(feed(switched).snapshot()["trackedId"], MISSION_B)
        self.assertTrue(missions(feed(switched))[MISSION_B]["tracked"])
        back = switched + [tracked(7, MISSION_A, OBJ_A1, spam=True)]
        self.assertEqual(feed(back).snapshot()["trackedId"], MISSION_A)

    def test_a_tracked_mission_that_ends_is_no_longer_tracked(self) -> None:
        lines = two_missions() + [mission_ended(9, MISSION_A, "COMPLETED")]
        self.assertIsNone(feed(lines).snapshot()["trackedId"])

    def test_objective_completion_spans_lines_and_the_next_objective_takes_over(self) -> None:
        lines = two_missions() + [
            *notify(6, "Objective Complete: Fly to the test area\n", MISSION_A, OBJ_A1),
            upsert(7, MISSION_A, OBJ_A2, "INPROGRESS", "Hidden|ShowInLog|"),
        ]
        mission = missions(feed(lines))[MISSION_A]
        self.assertIsNone(mission["objective"])
        self.assertEqual(mission["objectives"], [{"text": "Fly to the test area", "state": "completed"}])
        lines += notify(8, "New Objective: Defeat the targets", MISSION_A, OBJ_A2)
        lines.append(upsert(8, MISSION_A, OBJ_A2, "INPROGRESS", "ShowInLog|ShowProgress|"))
        self.assertEqual(missions(feed(lines))[MISSION_A]["objective"], "Defeat the targets")

    def test_an_objective_hidden_in_the_ui_is_not_shown(self) -> None:
        lines = two_missions() + [upsert(6, MISSION_A, OBJ_A1, "INPROGRESS", "HiddenInUI|ShowInLog|")]
        mission = missions(feed(lines))[MISSION_A]
        self.assertIsNone(mission["objective"])
        self.assertEqual(mission["objectives"], [])

    def test_a_second_notification_ends_an_objective_in_any_language(self) -> None:
        lines = two_missions() + notify(6, "Objectif terminé: Fly to the test area", MISSION_A, OBJ_A1)
        self.assertEqual(missions(feed(lines))[MISSION_A]["objectives"][0]["state"], "completed")

    def test_objective_text_comes_from_the_objective_line_only_when_it_is_plain(self) -> None:
        def active(objective: str, text: str) -> str:
            return at(7, f"<CMissionLogEntry::UpdateActiveObjective> Objective updated id={objective}, flags=ShowInLog|, "
                      f"hidden=0, hiddenInUI=0, markerHidden=0, uiDisplay[Priority=1][Text={text}] [Team_X][Missions]")

        templated = two_missions() + [upsert(6, MISSION_B, OBJ_A2, "INPROGRESS"), active(OBJ_A2, "Ship Health:"), active(OBJ_B1, "Go to ~mission(Location)")]
        self.assertIsNone(missions(feed(templated))[MISSION_B]["objective"])
        plain = two_missions() + [upsert(6, MISSION_B, OBJ_A2, "INPROGRESS"), active(OBJ_A2, "Protect the Ship")]
        self.assertEqual(missions(feed(plain))[MISSION_B]["objective"], "Protect the Ship")

    def test_a_completed_mission(self) -> None:
        lines = two_missions() + [
            mission_ended(9, MISSION_A, "COMPLETED"),
            end_mission(9, MISSION_A, "Complete", "Mission Ended"),
            *notify(9, "Contract Complete: Practice Run: Part #1", MISSION_A),
        ]
        mission = missions(feed(lines))[MISSION_A]
        self.assertEqual(mission["state"], "completed")
        self.assertEqual(mission["endedAt"], "2030-01-01T10:00:09.000Z")
        self.assertIsNone(mission["objective"])
        self.assertEqual(mission["title"], "Practice Run: Part #1")

    def test_a_failed_mission(self) -> None:
        lines = two_missions() + [
            upsert(9, MISSION_B, "phase_eeeeeeee-0000-0000-0000-000000000000", "FAILED", "Hidden|OverallPhase|"),
            mission_ended(9, MISSION_B, "FAILED"),
            end_mission(9, MISSION_B, "Fail", "Mission Ended"),
        ]
        mission = missions(feed(lines))[MISSION_B]
        self.assertEqual(mission["state"], "failed")
        self.assertEqual(mission["objectives"], [])

    def test_an_abandoned_mission_keeps_its_end_whatever_comes_after(self) -> None:
        lines = two_missions() + [end_mission(9, MISSION_A, "Abandon", "Player left"), mission_ended(9, MISSION_A, "ENDED")]
        self.assertEqual(missions(feed(lines))[MISSION_A]["state"], "abandoned")

    def test_active_missions_come_first_then_the_newest_ended(self) -> None:
        lines = two_missions() + [mission_ended(9, MISSION_A, "COMPLETED")]
        self.assertEqual([m["id"] for m in feed(lines).snapshot()["missions"]], [MISSION_B, MISSION_A])

    def test_a_mission_gets_its_brief_from_the_game_files_by_contract_id(self) -> None:
        texts = {DEF_A: {"title": "Practice Run", "description": "Fly out.\n\nShoot the targets."}}
        views = {m["id"]: m for m in feed(two_missions()).snapshot(texts)["missions"]}
        self.assertEqual(views[MISSION_A]["description"], "Fly out.\n\nShoot the targets.")
        self.assertEqual(views[MISSION_A]["title"], "Practice Run: Part #1")  # the log's own title wins
        self.assertIsNone(missions(feed(two_missions()))[MISSION_A]["description"])

    def test_the_game_files_title_stands_in_only_without_placeholders(self) -> None:
        lines = [accept(3, MISSION_A, "Missions.MissionType.Patrol"), marker(3, MISSION_A, "TestGuild_Patrol_0", OBJ_A1, 7)]
        plain = feed(lines).snapshot({DEF_A: {"title": "Quiet Patrol"}})["missions"][0]
        self.assertEqual(plain["title"], "Quiet Patrol")
        filled = feed(lines).snapshot({DEF_A: {"title": "Patrol near [Location]"}})["missions"][0]
        self.assertIsNone(filled["title"])

    def test_a_game_quit_marks_the_log_closed(self) -> None:
        tracker = feed(two_missions() + [at(20, "<SystemQuit> CSystem::Quit invoked with - cause=1 [Team_X]")])
        self.assertTrue(tracker.closed)


class GameLogReaderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.game = Path(self.temp.name) / "StarCitizen"
        self.live = self.game / "LIVE"
        self.live.mkdir(parents=True)
        self.log = self.live / "Game.log"
        self.reader = GameLogReader([self.game])

    def tearDown(self) -> None:
        self.temp.cleanup()

    def write(self, lines: list[str], mode: str = "w", end: str = "\n") -> None:
        with self.log.open(mode, encoding="utf-8", newline="") as file:
            file.write("\r\n".join(lines) + end)

    def test_no_log_means_no_missions(self) -> None:
        self.log.unlink(missing_ok=True)
        self.reader.poll()
        self.assertEqual(self.reader.snapshot(), {"available": False, "branch": None, "gameClosed": False, "trackedId": None, "missions": []})

    def test_reads_the_log_then_only_what_was_added(self) -> None:
        lines = two_missions()
        self.write(lines[:6], end="")  # the last line is still being written
        self.reader.poll()
        self.assertEqual(self.reader.snapshot()["branch"], "LIVE")
        self.write(lines[6:], mode="a")
        self.reader.poll()
        titles = {m["title"] for m in self.reader.snapshot()["missions"]}
        self.assertEqual(titles, {"Practice Run: Part #1", "Ship In Trouble"})

    def test_a_new_log_starts_with_no_mission(self) -> None:
        self.write([at(0, "Log started on session one")] + two_missions())
        self.reader.poll()
        self.assertEqual(len(self.reader.snapshot()["missions"]), 2)
        self.write([at(0, "Log started on session two, a longer first line than before")] + two_missions()[:2])
        self.reader.poll()
        self.assertEqual(self.reader.snapshot()["missions"], [])

    def test_a_mission_carried_over_after_a_crash_finds_its_title_in_the_previous_log(self) -> None:
        backups = self.live / "logbackups"
        backups.mkdir()
        (backups / "Game Build(1) older.log").write_text(at(0, "Log started old") + "\n", encoding="utf-8")
        newest = backups / "Game Build(1) newer.log"
        newest.write_text("\n".join([at(0, "Log started before")] + two_missions()) + "\n", encoding="utf-8")
        old = time.time() - 100
        os.utime(backups / "Game Build(1) older.log", (old, old))
        self.assertEqual(previous_log(self.log), newest)
        self.write([at(0, "Log started now"), upsert(4, MISSION_A, OBJ_A1, "INPROGRESS")])
        self.reader.poll()
        mission = self.reader.snapshot()["missions"][0]
        self.assertEqual(mission["title"], "Practice Run: Part #1")
        self.assertEqual(mission["type"], "WaveAttack")
        self.assertEqual(mission["objective"], "Fly to the test area")

    def test_the_briefs_are_asked_for_the_logs_branch_only_once_a_mission_has_a_contract(self) -> None:
        asked = []

        def texts(folder: Path) -> dict | None:
            asked.append(folder)
            return {DEF_A: {"description": "Brief"}}

        reader = GameLogReader([self.game], texts=texts)
        self.write([at(0, "Log started")])
        reader.poll()
        reader.snapshot()
        self.assertEqual(asked, [])
        self.write(two_missions(), mode="a")
        reader.poll()
        self.assertEqual(reader.snapshot()["missions"][0]["description"], "Brief")
        self.assertEqual(asked, [self.live])

    def test_briefs_not_ready_yet_leave_the_missions_as_they_are(self) -> None:
        reader = GameLogReader([self.game], texts=lambda folder: None)
        self.write(two_missions())
        reader.poll()
        self.assertEqual({m["description"] for m in reader.snapshot()["missions"]}, {None})

    def test_the_drives_are_searched_once_not_on_every_poll(self) -> None:
        self.write([at(0, "live")])
        scans = []
        reader = GameLogReader(scan=lambda: scans.append(1) or [self.game])
        for _ in range(5):
            reader.poll()
        self.assertEqual(len(scans), 1)
        self.assertTrue(reader.snapshot()["available"])

    def test_a_mission_still_being_accepted_does_not_read_the_previous_log(self) -> None:
        lines = two_missions()
        self.write(lines[:4])  # accept line read, title not yet
        self.reader.poll()
        self.assertIsNone(self.reader._previous)

    def test_the_branch_played_last_wins(self) -> None:
        ptu = self.game / "PTU"
        ptu.mkdir()
        (ptu / "Game.log").write_text(at(0, "ptu") + "\n", encoding="utf-8")
        old = time.time() - 100
        self.write([at(0, "live")])
        os.utime(self.log, (old, old))
        self.assertEqual(newest_game_log([self.game]), ("PTU", ptu / "Game.log"))


class MissionsCardTests(unittest.TestCase):
    def test_both_dashboard_views_accept_the_missions_card(self) -> None:
        card = [{"id": "missions", "x": 0, "y": 0, "w": 6, "h": 10}]
        self.assertEqual(validate_grid(card, allowed_cards("foot")), card)
        self.assertEqual(validate_grid(card, allowed_cards("ship")), card)


class WebAppMissionTests(unittest.IsolatedAsyncioTestCase):
    async def test_a_snapshot_from_the_watcher_reaches_the_state_sent_to_every_screen(self) -> None:
        app = TelemetryWebApp()
        self.assertEqual(app._state()["missions"]["missions"], [])
        snapshot = feed(two_missions()).snapshot()
        app.messages.put(("missions", snapshot))
        task = asyncio.create_task(app._poll_telemetry())
        await asyncio.sleep(0.15)
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        self.assertEqual(app._state()["missions"], snapshot)


def log_mission(mission_id: str, title: str, state: str = "active", definition: str | None = None, tracked: bool = False) -> dict:
    """A mission as the Game.log snapshot gives it (made up)."""
    return {
        "id": mission_id, "title": title, "contract": None, "type": None, "organization": None, "state": state,
        "tracked": tracked, "acceptedAt": None, "endedAt": None, "objective": "Old objective" if state == "active" else None,
        "objectives": [{"text": "Old objective", "state": "active"}], "description": None, "definitionId": definition,
    }


def contract_values(**details) -> dict:
    """Telemetry values of a tracked contract (made up), as the PTU's schema names them."""
    return {f"actor.state.tracked_contract.details.{key}": value for key, value in details.items()}


class TrackedContractTests(unittest.TestCase):
    """The game's own tracked contract (telemetry, PTU and later) over the Game.log's guess."""

    def setUp(self) -> None:
        self.snapshot = {
            "available": True, "branch": "LIVE", "gameClosed": False, "trackedId": "m-old",
            "missions": [
                log_mission("m-old", "Old Patrol", tracked=True),
                log_mission("m-sweep", "Made-up Security Sweep", definition="def-sweep"),
                log_mission("m-done", "Finished Run", state="completed", definition="def-done"),
            ],
        }

    def test_live_without_the_field_changes_nothing(self) -> None:
        values = {"actor.state.crime_stat": 0, "vehicle.state.flight.instruments.speed": 120.0}
        self.assertIs(with_tracked_contract(self.snapshot, values), self.snapshot)
        self.assertIsNone(tracked_contract(contract_values(title="  ", contract_id="")))

    def test_the_game_says_which_mission_is_tracked(self) -> None:
        values = contract_values(
            contract_id="def-sweep", title="Made-up Security Sweep", giver_name="Made-up Enforcement",
            **{"current_objective.text": "Scan the second waypoint"},
            objectives_completed=1, objectives_total=4, ends_at_unix_ms="4102444800000",
        )
        merged = with_tracked_contract(self.snapshot, values)
        self.assertEqual(merged["trackedId"], "m-sweep")
        self.assertEqual(merged["trackedBy"], "game")
        tracked = [m["id"] for m in merged["missions"] if m["tracked"]]
        self.assertEqual(tracked, ["m-sweep"])
        sweep = merged["missions"][1]
        self.assertEqual(sweep["objective"], "Scan the second waypoint")
        self.assertEqual(sweep["objectives"], [{"text": "Old objective", "state": "active"}])  # the log's list stays
        self.assertEqual(sweep["progress"], {"done": 1, "total": 4})
        self.assertEqual(sweep["endsAt"], "2100-01-01T00:00:00Z")
        self.assertEqual(sweep["giver"], "Made-up Enforcement")
        self.assertTrue(self.snapshot["missions"][0]["tracked"], "the log's snapshot is not changed in place")

    def test_matched_by_mission_id_or_by_title(self) -> None:
        by_id = with_tracked_contract(self.snapshot, contract_values(contract_id="m-sweep"))
        self.assertEqual(by_id["trackedId"], "m-sweep")
        by_title = with_tracked_contract(self.snapshot, contract_values(contract_id="unknown", title="made-up SECURITY sweep"))
        self.assertEqual(by_title["trackedId"], "m-sweep")

    def test_a_contract_the_log_does_not_know_is_shown_from_the_stream(self) -> None:
        empty = {"available": False, "branch": None, "gameClosed": False, "trackedId": None, "missions": []}
        merged = with_tracked_contract(empty, contract_values(
            contract_id="c-9", title="Made-up Delivery", **{"current_objective.text": "Pick up the box"},
        ))
        self.assertTrue(merged["available"])
        (mission,) = merged["missions"]
        self.assertEqual((mission["id"], mission["title"], mission["tracked"]), ("tracked-c-9", "Made-up Delivery", True))
        self.assertEqual(mission["objectives"], [{"text": "Pick up the box", "state": "active"}])
        self.assertIsNone(mission["progress"])
        # Placed after the log's active missions, before the ended ones.
        merged = with_tracked_contract(self.snapshot, contract_values(contract_id="c-9", title="Made-up Delivery"))
        self.assertEqual([m["id"] for m in merged["missions"]], ["m-old", "m-sweep", "tracked-c-9", "m-done"])

    def test_a_mission_the_log_saw_end_is_not_brought_back(self) -> None:
        self.assertIs(with_tracked_contract(self.snapshot, contract_values(contract_id="def-done", title="Finished Run")), self.snapshot)

    def test_odd_numbers_are_ignored(self) -> None:
        contract = tracked_contract(contract_values(title="X", objectives_completed=9, objectives_total=4, ends_at_unix_ms="soon"))
        self.assertEqual(contract["progress"], {"done": 4, "total": 4})
        self.assertIsNone(contract["endsAt"])
        self.assertIsNone(tracked_contract(contract_values(title="X", objectives_total=True))["progress"])


if __name__ == "__main__":
    unittest.main()
