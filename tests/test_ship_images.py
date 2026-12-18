import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from ship_images import (
    INDEX_REFRESH_FOR_BROKEN_LINK_SECONDS,
    MODELS_URL,
    RETRY_AFTER_FAILURE_SECONDS,
    ShipImages,
    match_identifier,
    normalize_class_name,
    parse_models,
)
from web_app import TelemetryWebApp

WEBP = b"RIFF\x10\x00\x00\x00WEBPVP8X" + b"\x00" * 10
MARAUDER_URL = "https://api.fleetyards.net/files/marauder_top.webp"
VANGUARD_URL = "https://api.fleetyards.net/files/vanguard_top.webp"
IDRIS_URL = "https://api.fleetyards.net/files/idris_top.webp"


def models_payload(marauder_url: str = MARAUDER_URL) -> bytes:
    return json.dumps({"items": [
        {"scIdentifier": "drak_marauder", "media": {"topView": {"smallUrl": marauder_url}}},
        {"scIdentifier": "aegs_idris_m_pu", "media": {"topView": {"smallUrl": IDRIS_URL}}},
        {"scIdentifier": "aegs_vanguard", "media": {"topView": {"smallUrl": VANGUARD_URL}}},
        {"scIdentifier": "aegs_vanguard_sentinel", "media": {"topView": {"smallUrl": VANGUARD_URL + "?s"}}},
        {"scIdentifier": "rsi_galaxy", "media": {"topView": {"smallUrl": "https://fleetyards.net/files/galaxy.webp"}}},
        {"scIdentifier": "evil", "media": {"topView": {"smallUrl": "https://elsewhere.example/x.webp"}}},
        {"scIdentifier": "no_image", "media": {}},
    ]}).encode()


class Clock:
    def __init__(self) -> None:
        self.now = 1_000_000.0

    def __call__(self) -> float:
        return self.now


class FakeFetch:
    def __init__(self) -> None:
        self.calls: list[str] = []
        self.fail = False
        self.image = WEBP
        self.marauder_url = MARAUDER_URL
        self.broken: set[str] = set()

    async def __call__(self, url: str, max_bytes: int) -> bytes:
        self.calls.append(url)
        if self.fail:
            raise OSError("offline")
        if url in self.broken:
            raise OSError("404")
        return models_payload(self.marauder_url) if url == MODELS_URL else self.image


class MatchingTests(unittest.TestCase):
    def test_class_names_map_to_fleetyards_identifiers(self) -> None:
        self.assertEqual(normalize_class_name("DRAK_Marauder_200000304238"), "drak_marauder")
        self.assertIsNone(normalize_class_name("../../etc"))
        self.assertIsNone(normalize_class_name(None))
        known = set(parse_models(json.loads(models_payload())))
        self.assertEqual(
            known, {"drak_marauder", "aegs_idris_m_pu", "aegs_vanguard", "aegs_vanguard_sentinel", "rsi_galaxy"}
        )
        self.assertEqual(match_identifier("DRAK_Marauder_200000304238", known), "drak_marauder")
        self.assertEqual(match_identifier("AEGS_Vanguard_Sentinel_1", known), "aegs_vanguard_sentinel")
        self.assertEqual(match_identifier("AEGS_Vanguard_Warden", known), "aegs_vanguard")
        self.assertIsNone(match_identifier("MISC_Prospector", known))
        # The game's player Idris is AEGS_Idris_M; FleetYards lists it as aegs_idris_m_pu.
        self.assertEqual(match_identifier("AEGS_Idris_M_1234", known), "aegs_idris_m_pu")
        self.assertEqual(match_identifier("AEGS_Idris_M_PU_AI_Xenothreat_9", known), "aegs_idris_m_pu")


class ShipImagesTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.fetch = FakeFetch()
        self.clock = Clock()
        self.images = ShipImages(Path(self.directory.name), fetch=self.fetch, clock=self.clock)

    async def asyncTearDown(self) -> None:
        self.directory.cleanup()

    async def test_downloads_once_then_uses_the_cache(self) -> None:
        self.assertEqual(await self.images.image_for("DRAK_Marauder_42"), (WEBP, "image/webp"))
        self.assertEqual(await self.images.image_for("DRAK_Marauder_43"), (WEBP, "image/webp"))
        self.assertEqual(self.fetch.calls, [MODELS_URL, MARAUDER_URL])
        # A new run reads the list and the image from disk.
        again = ShipImages(Path(self.directory.name), fetch=self.fetch, clock=self.clock)
        self.assertEqual(await again.image_for("DRAK_Marauder_42"), (WEBP, "image/webp"))
        self.assertEqual(len(self.fetch.calls), 2)

    async def test_offline_or_bad_answers_show_nothing_and_back_off(self) -> None:
        self.fetch.fail = True
        self.assertIsNone(await self.images.image_for("DRAK_Marauder_42"))
        self.assertIsNone(await self.images.image_for("DRAK_Marauder_42"))
        self.assertEqual(self.fetch.calls, [MODELS_URL])  # no retry storm
        self.fetch.fail = False
        self.fetch.image = b"<html>not an image</html>"
        self.clock.now += RETRY_AFTER_FAILURE_SECONDS + 1
        self.assertIsNone(await self.images.image_for("DRAK_Marauder_42"))
        self.assertFalse((Path(self.directory.name) / "images" / "drak_marauder.img").exists())

    async def test_a_stale_image_link_refreshes_the_list_once(self) -> None:
        self.assertEqual(await self.images.image_for("AEGS_Idris_M_7"), (WEBP, "image/webp"))
        # FleetYards replaces the Marauder picture: the cached link now fails.
        self.fetch.broken.add(MARAUDER_URL)
        self.fetch.marauder_url = MARAUDER_URL + "?new"
        self.clock.now += INDEX_REFRESH_FOR_BROKEN_LINK_SECONDS + 1
        self.fetch.calls.clear()
        self.assertEqual(await self.images.image_for("DRAK_Marauder_42"), (WEBP, "image/webp"))
        self.assertEqual(self.fetch.calls, [MARAUDER_URL, MODELS_URL, MARAUDER_URL + "?new"])

    async def test_a_broken_link_on_a_fresh_list_does_not_refetch_the_list(self) -> None:
        self.fetch.broken.add(MARAUDER_URL)
        self.assertIsNone(await self.images.image_for("DRAK_Marauder_42"))
        self.assertEqual(self.fetch.calls, [MODELS_URL, MARAUDER_URL])

    async def test_clear_cache_forgets_list_and_pictures_but_keeps_the_setting(self) -> None:
        directory = Path(self.directory.name)
        await self.images.image_for("DRAK_Marauder_42")
        self.images.set_enabled(True)
        info = self.images.cache_info()
        self.assertEqual(info["images"], 1)
        self.assertGreater(info["bytes"], len(WEBP))  # the picture and the model list
        self.fetch.fail = True
        self.assertIsNone(await self.images.image_for("AEGS_Idris_M_1"))  # a failure, now backing off
        self.fetch.fail = False

        self.clock.now += 5
        self.assertEqual(self.images.clear_cache(), info)
        self.assertEqual(self.images.cache_info(), {"images": 0, "bytes": 0})
        self.assertFalse((directory / "index.json").exists())
        self.assertTrue((directory / "settings.json").exists())
        self.assertEqual(self.images.cleared, int(self.clock.now))
        # Both come back on their own, with no wait left over from the failure.
        self.fetch.calls.clear()
        self.assertEqual(await self.images.image_for("AEGS_Idris_M_1"), (WEBP, "image/webp"))
        self.assertEqual(self.fetch.calls, [MODELS_URL, IDRIS_URL])
        # A new run reads the setting and the time of the clear.
        again = ShipImages(directory, fetch=self.fetch, clock=self.clock)
        self.assertTrue(again.enabled)
        self.assertEqual(again.cleared, int(self.clock.now))
        # Two clears in the same second still give two different times.
        again.clear_cache()
        self.assertEqual(again.cleared, int(self.clock.now) + 1)

    async def test_turned_off_means_no_request(self) -> None:
        self.images.set_enabled(False)
        self.assertIsNone(await self.images.image_for("DRAK_Marauder_42"))
        self.assertEqual(self.fetch.calls, [])
        self.assertFalse(ShipImages(Path(self.directory.name), fetch=self.fetch).enabled)


class ShipImageRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.ship_images = ShipImages(Path(self.directory.name), fetch=FakeFetch())
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_route_serves_the_image_and_the_setting_turns_it_off(self) -> None:
        response = await self.client.get("/api/ship-image/DRAK_Marauder_42")
        self.assertEqual(response.status, 200)
        self.assertEqual(response.content_type, "image/webp")
        self.assertEqual((await self.client.get("/api/ship-image/MISC_Prospector")).status, 404)
        response = await self.client.post("/api/ship-images", json={"enabled": False})
        self.assertEqual(response.status, 200)
        self.assertFalse(self.app._state()["shipImages"])
        self.assertEqual((await self.client.get("/api/ship-image/DRAK_Marauder_42")).status, 404)

    async def test_cache_routes_report_and_clear(self) -> None:
        await self.client.get("/api/ship-image/DRAK_Marauder_42")
        response = await self.client.get("/api/ship-images/cache")
        self.assertEqual(response.status, 200)
        self.assertEqual((await response.json())["images"], 1)
        response = await self.client.post("/api/ship-images/cache/clear", json={})
        self.assertEqual(response.status, 200)
        body = await response.json()
        self.assertEqual(body["freed"]["images"], 1)
        self.assertEqual((body["images"], body["bytes"]), (0, 0))
        self.assertGreater(self.app._state()["shipImagesCleared"], 0)


if __name__ == "__main__":
    unittest.main()
