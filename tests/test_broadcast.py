import json
import unittest

from web_app import TelemetryWebApp


class FakeClient:
    def __init__(self, *, closed: bool = False, broken: bool = False) -> None:
        self.closed = closed
        self.broken = broken
        self.sent: list[str] = []

    async def send_str(self, text: str) -> None:
        if self.broken:
            raise ConnectionError("gone")
        self.sent.append(text)


class BroadcastTests(unittest.IsolatedAsyncioTestCase):
    async def test_every_client_gets_the_same_state_text(self) -> None:
        app = TelemetryWebApp()
        app.latest_values = {"actor.vitals.heart_rate": 72}
        first, second = FakeClient(), FakeClient()
        app.clients.update({first, second})
        await app._broadcast_state()
        self.assertEqual(len(first.sent), 1)
        self.assertIs(first.sent[0], second.sent[0])
        message = json.loads(first.sent[0])
        self.assertEqual(message["type"], "state")
        self.assertEqual(message["values"], {"actor.vitals.heart_rate": 72})

    async def test_closed_and_broken_clients_are_dropped(self) -> None:
        app = TelemetryWebApp()
        good, closed, broken = FakeClient(), FakeClient(closed=True), FakeClient(broken=True)
        app.clients.update({good, closed, broken})
        await app._broadcast_state()
        self.assertEqual(app.clients, {good})
        self.assertEqual(len(good.sent), 1)


if __name__ == "__main__":
    unittest.main()
