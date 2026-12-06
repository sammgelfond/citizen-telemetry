"""A long session, to catch leaks: memory of the page and the server, minute by minute.

    .venv/Scripts/python.exe tools/perf/memory.py [--minutes 25] [--address 127.0.0.1:2960]

Connects the main window to ADDRESS, then every minute shows DASHBOARD, COCKPIT and ALERTS in
turn, forces a garbage collection and prints the page's JS heap, DOM nodes and event listeners
and the server's private memory. A leak is a column that keeps climbing; a few MB of
jitter is normal.
"""
import argparse
import asyncio
import subprocess
import time

import aiohttp

from cdp import Page, main_page_socket

TABS = ("dashboard", "cockpit", "alerts")
SERVER_MEMORY = (
    "(Get-CimInstance Win32_Process -Filter \"Name='python.exe'\""
    " | Where-Object { $_.CommandLine -match 'telemetry_app.py' }"
    " | ForEach-Object { (Get-Process -Id $_.ProcessId).PrivateMemorySize64 } | Measure-Object -Sum).Sum"
)


def server_memory_mb() -> float:
    """The app's Python process, started from the sources (telemetry_app.py)."""
    out = subprocess.run(["powershell", "-NoProfile", "-Command", SERVER_MEMORY], capture_output=True, text=True).stdout
    return int(out.strip() or 0) / 1e6


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--minutes", type=int, default=25)
    parser.add_argument("--address", default="127.0.0.1:2960")
    args = parser.parse_args()
    async with aiohttp.ClientSession() as session:
        async with session.ws_connect(await main_page_socket(), max_msg_size=0) as socket:
            page = Page(socket)
            await asyncio.sleep(4)
            await page.call("Performance.enable")
            await page.connect(args.address)
            await asyncio.sleep(3)
            start = time.monotonic()
            print("min  heap MB  nodes  listeners  server MB", flush=True)
            for minute in range(args.minutes + 1):
                await page.call("HeapProfiler.collectGarbage")
                await asyncio.sleep(0.5)
                m = await page.metrics()
                print(
                    f"{minute:3d}  {m['JSHeapUsedSize'] / 1e6:7.2f}  {m['Nodes']:5.0f}  {m['JSEventListeners']:9.0f}"
                    f"  {server_memory_mb():9.1f}",
                    flush=True,
                )
                if minute == args.minutes:
                    break
                for tab in TABS:
                    await page.show_tab(tab)
                    await asyncio.sleep(19)
                await page.show_tab("dashboard")
                await asyncio.sleep(max(0.0, start + 60 * (minute + 1) - time.monotonic()))


asyncio.run(main())
