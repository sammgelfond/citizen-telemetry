"""The LOGBOOK reader: one entry per Game.log. Every line here is made up."""

import json
import os
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from logbook import LOGBOOK_VERSION, Logbook, SessionReader, backup_logs, backup_name, read_session, ship_class
from mission_log import GameLogReader
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp

PLAYER_ID = "200012345"
HANDLE = "Test_Pilot"
MISSION = "11111111-2222-3333-4444-555555555555"
FAILED = "66666666-7777-8888-9999-000000000000"
OBJECTIVE = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
DEFINITION = "12345678-90ab-cdef-1234-567890abcdef"


def at(second: int) -> str:
    return f"<2026-12-01T20:{second // 60:02d}:{second % 60:02d}.000Z>"


SESSION = [
    f'{at(0)} BackupNameAttachment=" Build(9999999) 01 Dec 26 (21 00 00)"  -- used by backup system',
    f"{at(0)} Log started on Tue Dec  1 20:00:00 2026",
    f"{at(0)} FileVersion: 4.10.200.1234",
    f"{at(0)} Host CPU: Made-up CPU 3000",
    f"{at(1)} [Notice] <AccountLoginCharacterStatus_Character> Character: createdAt 1 - updatedAt 2 - geid {PLAYER_ID} - accountId 42 - name {HANDLE} - state STATE_CURRENT [Team_GameServices][Login]",
    f"{at(2)} [Notice] <Join PU> address[10.0.0.1] port[64090] shard[pub_test_1] locationId[1] [Team_GameServices][GIM][Matchmaking]",
    # Two flights in the same Cutlass, one in a Gladiator.
    f"{at(10)} [Notice] <Vehicle Control Flow> CVehicleMovementBase::ClearDriver: Local client node [7] releasing control token for 'DRAK_Cutlass_Black_5550001' [5550001] [Team_CGP4][Vehicle]",
    f"{at(20)} [Notice] <Vehicle Control Flow> CVehicleMovementBase::ClearDriver: Local client node [7] releasing control token for 'DRAK_Cutlass_Black_5550001' [5550001] [Team_CGP4][Vehicle]",
    f"{at(30)} [Notice] <Vehicle Control Flow> CVehicleMovementBase::ClearDriver: Local client node [7] releasing control token for 'ANVL_Gladiator_5550002' [5550002] [Team_CGP4][Vehicle]",
    f"{at(31)} [Notice] <Quantum Drive Arrived - Arrived at Final Destination> [ItemNavigation][CL][1] | NOT AUTH | ANVL_Gladiator_5550002[5550002]|CSCItemNavigation::OnQuantumDriveArrived|Quantum Drive has arrived at final destination [Team_CGP4][QuantumTravel]",
    f"{at(32)} [Notice] <Quantum Drive Arrived - Arrived at Final Destination> [ItemNavigation][CL][1] | NOT AUTH | ANVL_Gladiator_5550002[5550002]|CSCItemNavigation::OnQuantumDriveArrived|Quantum Drive has arrived at final destination [Team_CGP4][QuantumTravel]",
    # Lost: the Gladiator flown (crippled first, then destroyed, logged twice), a parked ship the
    # player owns. Not lost: an NPC, someone else's ship, a ship only crippled.
    f"{at(40)} [Notice] <Vehicle Destroyed> Vehicle 'ANVL_Gladiator_5550002' [5550002] class 'ANVL_Gladiator' (owner player [300000001], driver [0]) destroyed: reason [Combat] level [0] -> [1] flags [1] killer 'Npc' [1] authority [0] [Team_CGP4][Vehicle]",
    f"{at(41)} [Notice] <Vehicle Destroyed> Vehicle 'ANVL_Gladiator_5550002' [5550002] class 'ANVL_Gladiator' (owner player [300000001], driver [0]) destroyed: reason [Combat] level [1] -> [2] flags [1] killer 'Npc' [1] authority [0] [Team_CGP4][Vehicle]",
    f"{at(41)} [Notice] <Vehicle Destroyed> Vehicle 'ANVL_Gladiator_5550002' [5550002] class 'ANVL_Gladiator' (owner player [300000001], driver [0]) destroyed: reason [Combat] level [1] -> [2] flags [1] killer 'Npc' [1] authority [0] [Team_CGP4][Vehicle]",
    f"{at(42)} [Notice] <Vehicle Destroyed> Vehicle 'RSI_Aurora_MR_5550003' [5550003] class 'RSI_Aurora_MR' (owner player [{PLAYER_ID}], driver [0]) destroyed: reason [Collision] level [0] -> [2] flags [1] killer 'Nobody' [0] authority [0] [Team_CGP4][Vehicle]",
    f"{at(43)} [Notice] <Vehicle Destroyed> Vehicle 'ORIG_125a_PU_AI_CRIM_5550004' [5550004] class 'ORIG_125a_PU_AI_CRIM' (owner player [0], driver [0]) destroyed: reason [Combat] level [0] -> [2] flags [1] killer '{HANDLE}' [1] authority [0] [Team_CGP4][Vehicle]",
    f"{at(44)} [Notice] <Vehicle Destroyed> Vehicle 'MISC_Prospector_5550005' [5550005] class 'MISC_Prospector' (owner player [300000002], driver [0]) destroyed: reason [Combat] level [0] -> [2] flags [1] killer 'Other' [1] authority [0] [Team_CGP4][Vehicle]",
    f"{at(45)} [Notice] <Vehicle Destroyed> Vehicle 'DRAK_Cutlass_Black_5550001' [5550001] class 'DRAK_Cutlass_Black' (owner player [{PLAYER_ID}], driver [0]) destroyed: reason [Combat] level [0] -> [1] flags [1] killer 'Npc' [1] authority [0] [Team_CGP4][Vehicle]",
    # Shops.
    f"{at(50)} [Notice] <CEntityComponentShopUIProvider::SendShopBuyRequest> Sending SShopBuyRequest - playerId[{PLAYER_ID}] shopId[1] shopName[SCShop_Test_Pharmacy] kioskId[2] client_price[750.000000] itemClassGUID[{DEFINITION}] itemName[crlf_medgun_vial_01] quantity[3]  [Team_CoreGameplayFeatures][Shops][UI]",
    f"{at(51)} [Notice] <CEntityComponentCommodityUIProvider::SendCommoditySellRequest> Sending SShopCommoditySellRequest - playerId[{PLAYER_ID}] shopId[3] shopName[SCShop_Test_Admin] kioskId[4] amount[12345.500000] resourceGUID[{DEFINITION}] autoLoading[0] quantity[8] transactionMode[ResourceContainer] Cargo Box Data:  [boxSize[1] | unitAmount[8]] [Team_CoreGameplayFeatures][Shops][UI]",
    # A mission completed (title with the game's markup), one failed.
    f"{at(60)} [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [{MISSION}], generator name [Gen], contract [Test_Contract_0], contractDefinitionId[{DEFINITION}], objectiveId [{OBJECTIVE}], markerEntityId [9] [Team_MissionFeatures][Missions]",
    f'{at(60)} [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  Clear the Test Site <EM4>[25/50 Rep]</EM4>: " [1] to queue. New queue size: 1, MissionId: [{MISSION}], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]',
    f"{at(70)} [Notice] <EndMission> Ending mission for player. MissionId[{MISSION}] Player[{HANDLE}] PlayerId[{PLAYER_ID}] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Missions]",
    f'{at(71)} [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  Escort the Test Ship: " [2] to queue. New queue size: 1, MissionId: [{FAILED}], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]',
    f"{at(72)} [Notice] SendCommsNotification +Missions.MissionType.Escort,+Missions.Organization.TestOrg,+Missions.CommsNotifications.MissionAccept - [comms] - Mission: [{FAILED}] [Team_MissionFeatures][Missions]",
    f"{at(80)} [Notice] <EndMission> Ending mission for player. MissionId[{FAILED}] Player[{HANDLE}] PlayerId[{PLAYER_ID}] CompletionType[Fail] Reason[Mission Ended] [Team_MissionFeatures][Missions]",
    f"{at(90)} [Notice] <SystemQuit> CSystem::Quit invoked with - cause=1, reason=User closed the application, exitCode=0 [Team_Unknown][System]",
]


def read(lines: list[str], branch: str = "LIVE") -> dict:
    reader = SessionReader()
    for line in lines:
        reader.feed(line)
    entry = reader.entry(branch)
    assert entry is not None
    return entry


class LogbookTests(unittest.TestCase):
    def test_a_whole_session(self) -> None:
        entry = read(SESSION)
        self.assertEqual(entry["id"], "LIVE/Build(9999999) 01 Dec 26 (21 00 00)")
        self.assertEqual(entry["version"], "4.10.200")
        self.assertEqual(entry["started"], "2026-12-01T20:00:00.000Z")
        self.assertEqual(entry["ended"], "2026-12-01T20:01:30.000Z")
        self.assertTrue(entry["quit"])
        self.assertTrue(entry["universe"])
        self.assertEqual(entry["ships"], ["DRAK_Cutlass_Black", "ANVL_Gladiator"])
        self.assertEqual(entry["quantum"], 2)
        self.assertEqual(entry["reader"], LOGBOOK_VERSION)

    def test_lost_ships_are_the_ones_flown_or_owned_and_gone_for_good(self) -> None:
        self.assertEqual(read(SESSION)["lost"], [
            {"ship": "ANVL_Gladiator", "reason": "Combat"},
            {"ship": "RSI_Aurora_MR", "reason": "Collision"},
        ])

    def test_shops(self) -> None:
        entry = read(SESSION)
        self.assertEqual(entry["purchases"], [{"shop": "SCShop_Test_Pharmacy", "item": "crlf_medgun_vial_01", "quantity": 3, "price": 750}])
        self.assertEqual(entry["sales"], [{"shop": "SCShop_Test_Admin", "quantity": 8, "amount": 12345.5}])

    def test_missions(self) -> None:
        missions = read(SESSION)["missions"]
        self.assertEqual([(m["title"], m["state"]) for m in missions], [
            ("Clear the Test Site", "completed"),
            ("Escort the Test Ship", "failed"),
        ])
        self.assertEqual(missions[0]["definitionId"], DEFINITION)
        self.assertEqual((missions[1]["type"], missions[1]["organization"]), ("Escort", "TestOrg"))

    def test_nothing_about_the_player_is_kept(self) -> None:
        text = json.dumps(read(SESSION))
        for secret in (PLAYER_ID, HANDLE, "10.0.0.1", "Made-up CPU", "pub_test_1", "300000001"):
            self.assertNotIn(secret, text)

    def test_a_crash_and_a_session_without_the_universe(self) -> None:
        entry = read([line for line in SESSION if "<SystemQuit>" not in line and "<Join PU>" not in line])
        self.assertFalse(entry["quit"])
        self.assertFalse(entry["universe"])

    def test_without_the_player_id_only_ships_flown_count(self) -> None:
        entry = read([line for line in SESSION if "AccountLoginCharacterStatus" not in line])
        self.assertEqual([lost["ship"] for lost in entry["lost"]], ["ANVL_Gladiator"])

    def test_a_log_without_times_has_no_entry(self) -> None:
        reader = SessionReader()
        reader.feed("nothing here")
        self.assertIsNone(reader.entry("LIVE"))

    def test_names(self) -> None:
        self.assertEqual(ship_class("RSI_Constellation_Mk5_Centaurus_123456"), "RSI_Constellation_Mk5_Centaurus")
        self.assertEqual(ship_class("ANVL_Hornet_F7CS_Mk2"), "ANVL_Hornet_F7CS_Mk2")
        self.assertEqual(backup_name(Path("Game Build(1) 01 Dec 26 (21 00 00).log")), "Build(1) 01 Dec 26 (21 00 00)")
        self.assertIsNone(backup_name(Path("PSOCacheGen Build(1) 01 Dec 26 (21 00 00).log")))

    def test_a_backup_file_keeps_the_id_its_live_log_had(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "Game Build(9999999) 01 Dec 26 (21 00 00).log"
            path.write_bytes(("\r\n".join(SESSION) + "\r\n").encode("utf-8"))
            self.assertEqual(read_session(path, "LIVE"), read(SESSION))
            # A backup whose header lost its name line still gets it from the file name.
            path.write_bytes(("\n".join(SESSION[1:]) + "\n").encode("utf-8"))
            self.assertEqual(read_session(path, "LIVE")["id"], "LIVE/Build(9999999) 01 Dec 26 (21 00 00)")


class BranchTests(unittest.TestCase):
    """The branch is the one the log says it ran from, not the folder the file sits in: the RSI
    launcher copies a whole branch folder, logbackups included, into another."""

    def test_the_executable_path_names_the_branch(self) -> None:
        lines = SESSION[:3] + [f"{at(0)} Executable: D:\\Games\\Somebody\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe"] + SESSION[3:]
        entry = read(lines, "PTU")
        self.assertEqual(entry["branch"], "LIVE")
        self.assertEqual(entry["id"], "LIVE/Build(9999999) 01 Dec 26 (21 00 00)")
        self.assertTrue(entry["logBranch"])
        self.assertNotIn("Somebody", json.dumps(entry), "only the branch word is kept")
        ptu = read(SESSION[:3] + [f"{at(0)} Executable: C:\\SC\\StarCitizen\\ptu\\Bin64\\StarCitizen.exe"] + SESSION[3:], "LIVE")
        self.assertEqual(ptu["branch"], "PTU")

    def test_the_environment_line_when_there_is_no_executable_line(self) -> None:
        self.assertEqual(read(SESSION[:3] + [f"{at(0)} [Trace] Environment:   PUB"] + SESSION[3:], "PTU")["branch"], "LIVE")
        self.assertEqual(read(SESSION[:3] + [f"{at(0)} [Trace] Environment:   PTU"] + SESSION[3:], "LIVE")["branch"], "PTU")
        self.assertEqual(read(SESSION[:3] + [f"{at(0)} [Trace] Environment:   MADEUP"] + SESSION[3:], "PTU")["branch"], "PTU")

    def test_without_either_the_folder_says(self) -> None:
        entry = read(SESSION, "PTU")
        self.assertEqual(entry["branch"], "PTU")
        self.assertFalse(entry["logBranch"])


def session_lines(name: str, day: int, quit: bool = True) -> list[str]:
    """A short made-up session: started on that day, one mission still going at the end."""
    stamp = f"<2026-11-{day:02d}T10:00:00.000Z>"
    lines = [
        f'{stamp} BackupNameAttachment=" {name}"  -- used by backup system',
        f"{stamp} FileVersion: 4.10.200.1",
        f'{stamp} [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  Unfinished Job: " [1] to queue. New queue size: 1, MissionId: [{MISSION}], ObjectiveId: [] [Team]',
        f"{stamp} [Notice] SendCommsNotification +Missions.MissionType.Delivery,+Missions.CommsNotifications.MissionAccept - [c] - Mission: [{MISSION}] [Team]",
    ]
    if quit:
        lines.append(f"{stamp} [Notice] <SystemQuit> CSystem::Quit invoked with - cause=1, reason=Quit [Team]")
    return lines


def write_log(path: Path, lines: list[str], modified: int | None = None) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(("\r\n".join(lines) + "\r\n").encode("utf-8"))
    if modified is not None:
        os.utime(path, (modified, modified))
    return path


class StoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.game = self.base / "StarCitizen"
        backups = self.game / "LIVE" / "logbackups"
        write_log(backups / "Game Build(1) 01 Nov 26 (11 00 00).log", session_lines("Build(1) 01 Nov 26 (11 00 00)", 1), 1_000)
        write_log(backups / "Game Build(1) 02 Nov 26 (11 00 00).log", session_lines("Build(1) 02 Nov 26 (11 00 00)", 2, quit=False), 2_000)
        write_log(backups / "PSOCacheGen Build(1) 02 Nov 26 (11 00 00).log", ["<2026-11-02T10:00:00.000Z> not a game session"], 3_000)
        self.path = self.base / "local" / "logbook.json"

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_the_history_is_read_once_and_kept(self) -> None:
        logs = backup_logs([self.game])
        self.assertEqual([path.name[:24] for _, path in logs], ["Game Build(1) 01 Nov 26 ", "Game Build(1) 02 Nov 26 "])
        logbook = Logbook(self.path)
        changes: list[int] = []
        logbook.on_change = lambda: changes.append(1)
        self.assertEqual(logbook.import_backups(logs), 2)
        self.assertIsNone(logbook.importing)
        self.assertTrue(changes)
        again = Logbook(self.path)
        self.assertEqual(sorted(again.sessions), ["LIVE/Build(1) 01 Nov 26 (11 00 00)", "LIVE/Build(1) 02 Nov 26 (11 00 00)"])
        self.assertEqual(again.import_backups(logs), 0, "nothing new: nothing read")
        view = again.view()["sessions"]
        self.assertEqual([entry["started"][:10] for entry in view], ["2026-11-02", "2026-11-01"], "newest first")

    def test_a_mission_still_going_when_a_past_log_ends_was_interrupted(self) -> None:
        logbook = Logbook(self.path)
        logbook.import_backups(backup_logs([self.game]))
        states = [entry["missions"][0]["state"] for entry in logbook.sessions.values()]
        self.assertEqual(states, ["interrupted", "interrupted"])
        reader = SessionReader()
        for line in session_lines("Build(1) 03 Nov 26 (11 00 00)", 3, quit=False):
            reader.feed(line)
        self.assertEqual(reader.entry("LIVE", finished=False)["missions"][0]["state"], "active")

    def test_the_live_session_is_read_again_once_in_logbackups(self) -> None:
        logbook = Logbook(self.path)
        reader = SessionReader()
        lines = session_lines("Build(1) 03 Nov 26 (11 00 00)", 3)
        for line in lines[:2]:
            reader.feed(line)
        logbook.update_live(reader.entry("LIVE", finished=False))
        entry_id = "LIVE/Build(1) 03 Nov 26 (11 00 00)"
        self.assertTrue(logbook.sessions[entry_id]["live"])
        self.assertTrue(logbook.needs(entry_id))
        write_log(self.game / "LIVE" / "logbackups" / "Game Build(1) 03 Nov 26 (11 00 00).log", lines, 4_000)
        self.assertEqual(logbook.import_backups(backup_logs([self.game])), 3)
        self.assertFalse(logbook.sessions[entry_id]["live"])
        self.assertEqual(len(logbook.sessions[entry_id]["missions"]), 1)
        # The finished entry stays: the live log's last state never replaces it.
        logbook.update_live(reader.entry("LIVE", finished=False))
        self.assertFalse(logbook.sessions[entry_id]["live"])

    def test_notes_are_kept_when_a_session_is_read_again(self) -> None:
        logbook = Logbook(self.path)
        logbook.import_backups(backup_logs([self.game]))
        entry_id = "LIVE/Build(1) 01 Nov 26 (11 00 00)"
        logbook.set_note(entry_id, "  Lost the cargo near Yela.  ")
        with self.assertRaises(KeyError):
            logbook.set_note("LIVE/nothing", "x")
        logbook.sessions[entry_id]["reader"] = 0  # as if read by an older version
        logbook.import_backups(backup_logs([self.game]))
        again = Logbook(self.path)
        self.assertEqual(again.notes, {entry_id: "Lost the cargo near Yela."})
        self.assertEqual(next(e for e in again.view()["sessions"] if e["id"] == entry_id)["note"], "Lost the cargo near Yela.")
        again.set_note(entry_id, "")
        self.assertEqual(Logbook(self.path).notes, {})

    def test_a_copied_log_is_one_session_under_the_branch_it_ran_from(self) -> None:
        lines = session_lines("Build(1) 01 Nov 26 (11 00 00)", 1)
        lines.insert(1, "<2026-11-01T10:00:00.000Z> Executable: C:\\Games\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe")
        for branch in ("LIVE", "PTU"):
            write_log(self.game / branch / "logbackups" / "Game Build(1) 01 Nov 26 (11 00 00).log", lines, 1_000)
        logbook = Logbook(self.path)
        logbook.import_backups(backup_logs([self.game]))
        self.assertEqual(sorted(logbook.sessions), ["LIVE/Build(1) 01 Nov 26 (11 00 00)", "LIVE/Build(1) 02 Nov 26 (11 00 00)"])
        self.assertEqual(logbook.import_backups(backup_logs([self.game])), 0, "the copy is not read again at every scan")

    def test_copies_saved_by_an_older_version_are_merged(self) -> None:
        def entry(branch: str, name: str, version: str, log_branch: bool | None = None) -> dict:
            data = {"id": f"{branch}/{name}", "branch": branch, "version": version, "started": "2026-11-01T10:00:00.000Z", "reader": 1, "live": False}
            if log_branch is not None:
                data["logBranch"] = log_branch
            return data

        sessions = [
            # Read again by this version: the copy without a known branch goes.
            entry("LIVE", "Build(5) A", "5.0.200", True), entry("PTU", "Build(5) A", "5.0.200"),
            entry("PTU", "Build(6) B", "5.0.201", True),
            entry("PTU", "Build(10) F", "5.0.203", True),
            # Neither known: the branch most 5.0 logs were read from wins (PTU).
            entry("LIVE", "Build(7) C", "5.0.202"), entry("PTU", "Build(7) C", "5.0.202"),
            # Neither known and no log of that version read: LIVE.
            entry("LIVE", "Build(8) D", "4.9.180"), entry("PTU", "Build(8) D", "4.9.180"),
            entry("PTU", "Build(9) E", "4.9.180"),
        ]
        self.path.parent.mkdir(parents=True)
        notes = {"PTU/Build(5) A": "Note on the copy.", "PTU/Build(7) C": "One.", "LIVE/Build(7) C": "Two."}
        self.path.write_text(json.dumps({"format": "citizen-telemetry-logbook", "version": 1, "sessions": sessions, "notes": notes}), encoding="utf-8")
        logbook = Logbook(self.path)
        self.assertEqual(len(logbook.sessions), 9, "kept as saved until the logs are read again")
        self.assertEqual(logbook.import_backups([]), 0)
        self.assertEqual(sorted(logbook.sessions), ["LIVE/Build(5) A", "LIVE/Build(8) D", "PTU/Build(10) F", "PTU/Build(6) B", "PTU/Build(7) C", "PTU/Build(9) E"])
        self.assertEqual(logbook.notes["LIVE/Build(5) A"], "Note on the copy.", "a note follows the session it was written on")
        self.assertIn("One.", logbook.notes["PTU/Build(7) C"])
        self.assertIn("Two.", logbook.notes["PTU/Build(7) C"])
        self.assertEqual(len(logbook.notes), 2)
        self.assertEqual(sorted(Logbook(self.path).sessions), sorted(logbook.sessions), "the merge is saved")

    def test_only_the_followed_log_is_live(self) -> None:
        logbook = Logbook(self.path)
        for name, day in (("Build(1) 03 Nov 26 (11 00 00)", 3), ("Build(1) 04 Nov 26 (11 00 00)", 4)):
            reader = SessionReader()
            for line in session_lines(name, day, quit=False):
                reader.feed(line)
            logbook.update_live(reader.entry("LIVE", finished=False))
        view = {entry["id"]: entry for entry in logbook.view()["sessions"]}
        self.assertTrue(view["LIVE/Build(1) 04 Nov 26 (11 00 00)"]["live"])
        self.assertFalse(view["LIVE/Build(1) 04 Nov 26 (11 00 00)"]["unclosed"])
        self.assertFalse(view["LIVE/Build(1) 03 Nov 26 (11 00 00)"]["live"], "an older log is no longer being played")
        self.assertTrue(view["LIVE/Build(1) 03 Nov 26 (11 00 00)"]["unclosed"])
        restarted = {entry["id"]: entry for entry in Logbook(self.path).view()["sessions"]}
        self.assertFalse(any(entry["live"] for entry in restarted.values()), "after a restart, until the watcher feeds one")

    def test_a_damaged_file_starts_an_empty_logbook(self) -> None:
        self.path.parent.mkdir(parents=True)
        self.path.write_text("{not json", encoding="utf-8")
        self.assertEqual(Logbook(self.path).sessions, {})

    def test_the_game_log_reader_feeds_the_session(self) -> None:
        live = write_log(self.game / "LIVE" / "Game.log", session_lines("Build(1) 03 Nov 26 (11 00 00)", 3, quit=False))
        reader = GameLogReader([self.game], session=SessionReader)
        reader.poll()
        self.assertEqual(reader.logs_seen, 1)
        entry = reader.session.entry("LIVE", finished=False)
        self.assertEqual(entry["id"], "LIVE/Build(1) 03 Nov 26 (11 00 00)")
        with live.open("ab") as file:
            file.write(b"<2026-11-03T11:00:00.000Z> [Notice] <SystemQuit> CSystem::Quit invoked [Team]\r\n")
        reader.poll()
        self.assertTrue(reader.session.entry("LIVE", finished=False)["quit"])
        self.assertEqual(reader.logs_seen, 1)


class LogbookRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.logbook = Logbook(self.base / "logbook.json")  # never the player's own
        self.app.remote = RemoteAccess(self.base / "phone.json")
        self.app.remote.set_enabled(True)
        # The test client connects from 127.0.0.1; treat it as a phone on the home network.
        self.app.remote_client_allowed = lambda address: address == "127.0.0.1"
        self.app.remote_hosts = {"127.0.0.1"}
        self.app.key_sender = fake_sender(FakeBackend())
        reader = SessionReader()
        for line in SESSION:
            reader.feed(line)
        self.app.logbook.put(reader.entry("LIVE"))
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def pair(self) -> None:
        code = (await (await self.pc.post("/api/remote/code", json={})).json())["pairing"]["code"]
        self.assertEqual((await self.phone.post("/api/remote/pair", json={"code": code})).status, 200)

    async def test_pc_and_phone_read_it(self) -> None:
        self.assertEqual((await self.phone.get("/api/logbook")).status, 401, "an unpaired phone reads nothing")
        await self.pair()
        for client in (self.pc, self.phone):
            response = await client.get("/api/logbook")
            self.assertEqual(response.status, 200)
            sessions = (await response.json())["sessions"]
            self.assertEqual(sessions[0]["ships"], ["DRAK_Cutlass_Black", "ANVL_Gladiator"])
        self.assertEqual(self.app._state()["logbook"]["sessions"], 1)

    async def test_only_the_pc_writes_notes(self) -> None:
        await self.pair()
        entry_id = "LIVE/Build(9999999) 01 Dec 26 (21 00 00)"
        response = await self.pc.post("/api/logbook/note", json={"id": entry_id, "text": "Good run."})
        self.assertEqual(response.status, 200, await response.text())
        self.assertEqual(self.app.logbook.notes[entry_id], "Good run.")
        self.assertEqual((await self.pc.post("/api/logbook/note", json={"id": "LIVE/none", "text": "x"})).status, 404)
        self.assertEqual((await self.pc.post("/api/logbook/note", json={"id": entry_id, "text": "x" * 2001})).status, 400)
        response = await self.phone.post("/api/logbook/note", json={"id": entry_id, "text": "From the phone"})
        self.assertNotEqual(response.status, 200)
        self.assertEqual(self.app.logbook.notes[entry_id], "Good run.")


if __name__ == "__main__":
    unittest.main()
