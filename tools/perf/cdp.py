"""A small DevTools client for the app's main window (WebView2 started with a debugging port)."""
import asyncio
import json
import urllib.error
import urllib.request
from typing import Any

import aiohttp

DEVTOOLS = "http://127.0.0.1:9222/json"
CONNECT = (
    "(() => { const a = document.querySelector('#address'); if (!a) return;"
    " a.value = ADDRESS; a.dispatchEvent(new Event('input'));"
    " [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'CONNECT')?.click(); })()"
)


async def main_page_socket(wait: float = 60) -> str:
    """The main window's DevTools socket (detached windows have `window=` in their URL)."""
    for _ in range(int(wait)):
        try:
            targets = json.loads(urllib.request.urlopen(DEVTOOLS).read())
            return next(t for t in targets if t["type"] == "page" and "window=" not in t["url"])["webSocketDebuggerUrl"]
        except (urllib.error.URLError, StopIteration, ConnectionError):
            await asyncio.sleep(1)
    raise SystemExit("No app window on port 9222: start it with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222")


class Page:
    def __init__(self, socket: aiohttp.ClientWebSocketResponse) -> None:
        self.socket = socket
        self.next_id = 0

    async def call(self, method: str, **params: Any) -> dict:
        self.next_id += 1
        await self.socket.send_json({"id": self.next_id, "method": method, "params": params})
        while True:
            message = await self.socket.receive_json()
            if message.get("id") == self.next_id:
                return message.get("result", {})

    async def evaluate(self, expression: str) -> Any:
        result = await self.call("Runtime.evaluate", expression=expression, returnByValue=True, awaitPromise=True)
        return result.get("result", {}).get("value")

    async def metrics(self) -> dict[str, float]:
        return {item["name"]: item["value"] for item in (await self.call("Performance.getMetrics"))["metrics"]}

    async def connect(self, address: str) -> None:
        await self.evaluate(CONNECT.replace("ADDRESS", json.dumps(address)))

    async def show_tab(self, tab: str) -> None:
        await self.evaluate(f"document.querySelector('#{tab}-tab')?.click()")
