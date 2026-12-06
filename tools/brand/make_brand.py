"""Draw the logo (assets/logo.svg) and the GitHub social preview (assets/social-preview.png).

    .venv/Scripts/python.exe tools/brand/make_brand.py

The logo is the app icon's dial (tools/make_icon.py: same shapes and BRASS colours) as a vector.
The social preview is social-preview.html (logo, name, tagline and two pieces of the README
screenshots) shot at 1280×640 by Microsoft Edge in headless mode. Its fonts are bundled OFL
fonts from web/src/fonts, so nothing is loaded from the internet.
"""

from __future__ import annotations

import math
import os
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ASSETS = REPO / "assets"
EDGE = Path(os.environ.get("EDGE", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"))

BACKGROUND = "#1a1b18"
EDGE_COLOUR = "#3a3b34"
ACCENT = "#d3b77f"
BRIGHT = "#f0d7a2"
SIGNAL = "#73c9a4"
SIZE = 256
C = SIZE / 2  # centre; make_icon.py works in [-1, 1], one unit is C pixels here


def point(degrees: float, radius: float) -> tuple[float, float]:
    """A point at an angle (0 to the right, counter-clockwise) and radius in icon units."""
    angle = math.radians(degrees)
    return C + math.cos(angle) * radius * C, C - math.sin(angle) * radius * C


def arc(start: float, end: float, radius: float) -> str:
    """An SVG arc from angle `start` to `end` (counter-clockwise, so the SVG sweep flag is 0)."""
    x1, y1 = point(start, radius)
    x2, y2 = point(end, radius)
    large = 1 if (end - start) % 360 > 180 else 0
    return f"M{x1:.2f} {y1:.2f}A{radius * C:.2f} {radius * C:.2f} 0 {large} 0 {x2:.2f} {y2:.2f}"


def logo_svg() -> str:
    ring = 0.62
    thick = 0.10 * C
    ticks = []
    for degrees in range(-45, 226, 45):
        x1, y1 = point(degrees, 0.40)
        x2, y2 = point(degrees, 0.50)
        ticks.append(f'<path d="M{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}"/>')
    # The needle: from just behind the hub to 0.58 along 55°, narrowing toward its tip.
    needle = math.radians(55)
    along = (math.cos(needle), -math.sin(needle))
    across = (math.sin(needle), math.cos(needle))

    def at(distance: float, side: float) -> str:
        x = C + (along[0] * distance + across[0] * side) * C
        y = C + (along[1] * distance + across[1] * side) * C
        return f"{x:.2f} {y:.2f}"

    def half_width(distance: float) -> float:
        return 0.05 * (1 - distance / 0.8)

    base, tip = -0.05, 0.58
    needle_path = (
        f"M{at(base, half_width(base))}L{at(tip, half_width(tip))}"
        f"L{at(tip, -half_width(tip))}L{at(base, -half_width(base))}Z"
    )
    inset = 0.07 * C
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" width="{SIZE}" height="{SIZE}">
  <title>Citizen Telemetry</title>
  <rect width="{SIZE}" height="{SIZE}" rx="{0.42 * C:.2f}" fill="{EDGE_COLOUR}"/>
  <rect x="{inset:.2f}" y="{inset:.2f}" width="{SIZE - 2 * inset:.2f}" height="{SIZE - 2 * inset:.2f}" rx="{0.40 * 0.93 * C:.2f}" fill="{BACKGROUND}"/>
  <g fill="none" stroke-width="{thick:.2f}">
    <path d="{arc(15, 225, ring)}" stroke="{ACCENT}"/>
    <path d="{arc(-45, 15, ring)}" stroke="{SIGNAL}"/>
  </g>
  <g stroke="{ACCENT}" stroke-width="{0.05 * C:.2f}">
    {"".join(ticks)}
  </g>
  <path d="{needle_path}" fill="{BRIGHT}"/>
  <circle cx="{C}" cy="{C}" r="{0.11 * C:.2f}" fill="{BRIGHT}"/>
</svg>
"""


def shoot(page: Path, out: Path, width: int, height: int) -> None:
    """Screenshot a local page with headless Edge."""
    with tempfile.TemporaryDirectory() as profile:
        subprocess.run(
            [
                str(EDGE), "--headless=old", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                f"--user-data-dir={profile}", f"--window-size={width},{height}", "--virtual-time-budget=4000",
                f"--screenshot={out}", page.as_uri(),
            ],
            check=True,
            capture_output=True,
            timeout=120,
        )


def main() -> None:
    (ASSETS / "logo.svg").write_text(logo_svg(), encoding="utf-8", newline="\n")
    shoot(HERE / "social-preview.html", ASSETS / "social-preview.png", 1280, 640)
    print("wrote assets/logo.svg and assets/social-preview.png")


if __name__ == "__main__":
    main()
