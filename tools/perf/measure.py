"""How much work the page does per second on each tab while the stream runs.

    .venv/Scripts/python.exe tools/perf/measure.py [--address 127.0.0.1:2960] [--runs 3] [TAB ...]

Reloads the main window (so it runs the web/dist on disk), connects it to ADDRESS and, on each
TAB (dashboard, cockpit, alerts by default), averages RUNS windows of 6 s of the page's main
thread: all tasks, script, layout and style, in ms per second.
"""
import argparse
import asyncio

import aiohttp

from cdp import Page, main_page_socket

KEYS = ("TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration")
SECONDS = 6


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--address", default="127.0.0.1:2960")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("tabs", nargs="*", default=["dashboard", "cockpit", "alerts"])
    args = parser.parse_args()
    async with aiohttp.ClientSession() as session:
        async with session.ws_connect(await main_page_socket(), max_msg_size=0) as socket:
            page = Page(socket)
            await page.call("Page.reload", ignoreCache=True)
            await asyncio.sleep(6)
            await page.call("Performance.enable")
            build = await page.evaluate("[...document.scripts].map(s => s.src.split('/').pop()).join(' ')")
            print(f"build: {build}")
            await page.connect(args.address)
            await asyncio.sleep(3)
            for tab in args.tabs:
                await page.show_tab(tab)
                await asyncio.sleep(2)
                runs = []
                for _ in range(args.runs):
                    before = await page.metrics()
                    await asyncio.sleep(SECONDS)
                    after = await page.metrics()
                    runs.append({key: (after[key] - before[key]) * 1000 / SECONDS for key in KEYS})
                mean = {key: sum(run[key] for run in runs) / len(runs) for key in KEYS}
                spread = ", ".join(f"{run['TaskDuration']:.0f}" for run in runs)
                print(
                    f"{tab:>10}: all {mean['TaskDuration']:5.0f} ms/s ({spread}), script {mean['ScriptDuration']:4.0f},"
                    f" layout {mean['LayoutDuration']:4.0f}, style {mean['RecalcStyleDuration']:4.0f}"
                )


asyncio.run(main())
