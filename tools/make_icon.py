"""Draw the app icon (assets/app.ico): a brass dial on a dark rounded square, BRASS theme colours.

No image library: each size is drawn with 4x4 supersampling and stored as a PNG inside the .ico.
    .venv/Scripts/python.exe tools/make_icon.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

BACKGROUND = (0x1A, 0x1B, 0x18)
EDGE = (0x3A, 0x3B, 0x34)
ACCENT = (0xD3, 0xB7, 0x7F)
BRIGHT = (0xF0, 0xD7, 0xA2)
SIGNAL = (0x73, 0xC9, 0xA4)
SIZES = (16, 24, 32, 48, 64, 128, 256)
SAMPLES = 4


def rounded_square(x: float, y: float, radius: float) -> bool:
    """Inside the unit square [-1, 1]² with corners of the given radius."""
    qx, qy = abs(x) - (1 - radius), abs(y) - (1 - radius)
    if qx <= 0 or qy <= 0:
        return abs(x) <= 1 and abs(y) <= 1
    return qx * qx + qy * qy <= radius * radius


def colour_at(x: float, y: float, size: int) -> tuple[int, int, int, int] | None:
    """Colour of the point (x, y) in [-1, 1]², y down; None is transparent."""
    if not rounded_square(x, y, 0.42):
        return None
    if not rounded_square(x / 0.93, y / 0.93, 0.40):
        return (*EDGE, 255)
    r = math.hypot(x, y)
    angle = math.degrees(math.atan2(-y, x))  # 0 to the right, counter-clockwise, y up
    thick = 0.13 if size <= 24 else 0.10
    # The dial: an arc from lower left over the top to lower right (225° to -45°).
    sweep = angle if angle >= -45 else angle + 360
    if 0.62 - thick / 2 <= r <= 0.62 + thick / 2 and -45 <= sweep <= 225:
        return (*(SIGNAL if sweep <= 15 else ACCENT), 255)
    # Ticks inside the arc (only where they can be seen).
    if size >= 48 and 0.40 <= r <= 0.50:
        for tick in range(-45, 226, 45):
            if abs(sweep - tick) * math.pi / 180 * r < 0.025:
                return (*ACCENT, 255)
    # The needle, pointing up-right, and its hub.
    needle = math.radians(55)
    nx, ny = math.cos(needle), -math.sin(needle)
    along = x * nx + y * ny
    across = abs(-x * ny + y * nx)
    width = 0.075 if size <= 32 else 0.05
    if -0.05 <= along <= 0.58 and across <= width * (1 - along / 0.8):
        return (*BRIGHT, 255)
    if r <= (0.14 if size <= 32 else 0.11):
        return (*BRIGHT, 255)
    return (*BACKGROUND, 255)


def render(size: int) -> bytes:
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter: none
        for px in range(size):
            total = [0, 0, 0, 0]
            for sy in range(SAMPLES):
                for sx in range(SAMPLES):
                    x = ((px + (sx + 0.5) / SAMPLES) / size) * 2 - 1
                    y = ((py + (sy + 0.5) / SAMPLES) / size) * 2 - 1
                    colour = colour_at(x, y, size)
                    if colour is not None:
                        for i in range(3):
                            total[i] += colour[i] * colour[3]
                        total[3] += colour[3]
            alpha = total[3] / (SAMPLES * SAMPLES)
            if total[3]:
                row += bytes(round(total[i] / total[3]) for i in range(3))
            else:
                row += b"\0\0\0"
            row.append(round(alpha))
        rows.append(bytes(row))
    return png(size, b"".join(rows))


def png(size: int, raw: bytes) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit RGBA
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def ico(images: list[tuple[int, bytes]]) -> bytes:
    out = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    for size, data in images:
        side = 0 if size >= 256 else size
        out += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return out + b"".join(data for _, data in images)


def main() -> None:
    target = Path(__file__).resolve().parent.parent / "assets"
    target.mkdir(exist_ok=True)
    images = [(size, render(size)) for size in SIZES]
    (target / "app.ico").write_bytes(ico(images))
    (target / "app-256.png").write_bytes(images[-1][1])
    print(f"→ {target / 'app.ico'}")


if __name__ == "__main__":
    main()
