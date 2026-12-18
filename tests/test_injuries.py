"""Injuries read from Game.log notifications. Every line here is made up."""

import asyncio
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from injuries import InjuryTracker, new_body, uncleared
from mission_log import GameLogReader
from test_mission_log import MISSION_A, ZERO, at, feed, notify
from web_app import TelemetryWebApp


ARM = "Minor Injury Detected - Left arm - Tier 3 Treatment Required"


def parts(injuries: list[dict]) -> dict[str, int]:
    return {injury["part"]: injury["tier"] for injury in injuries}


def events(*names: str) -> dict[str, object]:
    return {f"events.events.{index}.type": f"GAME_EVENT_TYPE_ACTOR_{name}" for index, name in enumerate(names)}


class InjuryTrackerTests(unittest.TestCase):
    def test_every_part_and_severity_the_game_has(self) -> None:
        severities = (("Minor", 3), ("Moderate", 2), ("Severe", 1))
        names = ("Head", "Torso", "Left arm", "Right arm", "Left leg", "Right leg")
        for word, tier in severities:
            for name in names:
                with self.subTest(severity=word, part=name):
                    tracker = InjuryTracker()
                    tracker.notification(f"{word} Injury Detected - {name} - Tier {tier} Treatment Required : ", "t")
                    self.assertEqual(parts(tracker.snapshot()), {name.lower().replace(" ", "-"): tier})

    def test_the_log_gives_the_part_the_bed_and_the_time(self) -> None:
        tracker = feed(notify(5, ARM, ZERO))
        self.assertEqual(
            tracker.injuries.snapshot(),
            [{"part": "left-arm", "severity": "minor", "tier": 3, "at": "2030-01-01T10:00:05.000Z"}],
        )
        self.assertEqual(tracker.missions, {})

    def test_the_newest_for_a_part_wins_and_newest_come_first(self) -> None:
        tracker = feed([
            *notify(1, ARM, ZERO),
            *notify(2, "Moderate Injury Detected - Torso - Tier 2 Treatment Required", ZERO),
            *notify(3, "Severe Injury Detected - Left arm - Tier 1 Treatment Required", ZERO),
        ])
        self.assertEqual([(i["part"], i["tier"]) for i in tracker.injuries.snapshot()], [("left-arm", 1), ("torso", 2)])

    def test_other_notifications_are_not_injuries(self) -> None:
        tracker = feed([
            *notify(1, "Incapacitated: While incapacitated, ask others", ZERO),
            *notify(2, "Medical Bed: Use the Treatment tab to heal injuries", ZERO),
            *notify(3, "Minor Injury Detected - Tail - Tier 3 Treatment Required", ZERO),
            *notify(4, ARM, MISSION_A),  # a mission's own text
        ])
        self.assertEqual(tracker.injuries.snapshot(), [])

    def test_no_injury_detected_drops_the_part_or_all(self) -> None:
        tracker = InjuryTracker()
        for name in ("Head", "Torso", "Left leg"):
            tracker.notification(f"Minor Injury Detected - {name} - Tier 3 Treatment Required", "t")
        tracker.notification("No Injury Detected - Torso", "t")
        self.assertEqual(set(parts(tracker.snapshot())), {"head", "left-leg"})
        tracker.notification("No Injury Detected", "t")
        self.assertEqual(tracker.snapshot(), [])


class ClearingTests(unittest.TestCase):
    def test_cleared_until_the_part_is_hurt_again(self) -> None:
        arm = {"part": "left-arm", "at": "2030-01-01T10:00:05.000Z"}
        self.assertEqual(uncleared([arm], {"left-arm": arm["at"]}), [])
        self.assertEqual(uncleared([arm], {"head": "2031"}), [arm])
        again = {**arm, "at": "2030-01-01T10:00:09.000Z"}
        self.assertEqual(uncleared([again], {"left-arm": arm["at"]}), [again])

    def test_a_death_or_a_respawn_is_a_new_body_once(self) -> None:
        self.assertTrue(new_body(events("SPAWN"), events("SPAWN", "DEAD")))
        self.assertTrue(new_body(events("DEAD"), events("DEAD", "RESPAWN")))
        self.assertFalse(new_body(events("SPAWN", "DEAD"), events("DEAD")))  # the list only moved up
        self.assertFalse(new_body({}, events("DOWNED", "ENTER_SEAT")))  # downed, then revived

    def test_none_once_the_game_quit(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            log = Path(directory) / "LIVE" / "Game.log"
            log.parent.mkdir()
            log.write_text("\n".join(notify(1, ARM, ZERO)) + "\n", encoding="utf-8")
            reader = GameLogReader([Path(directory)])
            reader.poll()
            self.assertEqual(parts(reader.injuries()), {"left-arm": 3})
            with log.open("a", encoding="utf-8") as file:
                file.write(at(9, "<SystemQuit> CSystem::Quit invoked [Team_X]") + "\n")
            reader.poll()
            self.assertEqual(reader.injuries(), [])


class WebAppInjuryTests(unittest.IsolatedAsyncioTestCase):
    async def test_the_state_the_clear_button_and_a_new_body(self) -> None:
        app = TelemetryWebApp()
        injuries = feed([
            *notify(1, ARM, ZERO),
            *notify(2, "Severe Injury Detected - Head - Tier 1 Treatment Required", ZERO),
        ]).injuries.snapshot()
        for injury in injuries:
            injury["at"] = injury["at"].replace("2030", "2020")  # before now
        app.messages.put(("injuries", injuries))
        poll = asyncio.create_task(app._poll_telemetry())
        client = TestClient(TestServer(app._create_http_app()))
        await client.start_server()
        try:
            await asyncio.sleep(0.15)
            self.assertEqual(parts(app._state()["injuries"]), {"head": 1, "left-arm": 3})
            for body in ({}, {"part": "tail"}, {"part": 3}):
                self.assertEqual((await client.post("/api/injuries/clear", json=body)).status, 400)
            self.assertEqual((await client.post("/api/injuries/clear", json={"part": "left-arm"})).status, 200)
            self.assertEqual(parts(app._state()["injuries"]), {"head": 1})

            app.messages.put(("frame", events("DEAD")))  # first frame: an older event, maybe
            await asyncio.sleep(0.15)
            self.assertEqual(parts(app._state()["injuries"]), {"head": 1})
            app.messages.put(("frame", events("DEAD", "RESPAWN")))
            await asyncio.sleep(0.15)
            self.assertEqual(app._state()["injuries"], [])
        finally:
            poll.cancel()
            await asyncio.gather(poll, return_exceptions=True)
            await client.close()


if __name__ == "__main__":
    unittest.main()
