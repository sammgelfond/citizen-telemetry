"""The letters of FAST JET, as real fonts: CT Strokes (400 and 700) and CT Seven, made from the strokes of web/src/mfd/stroke.ts.

    py tools/make_fonts.py

Needs fontTools with brotli (pip install fonttools brotli). Writes web/src/fonts/ct-*.woff2: run it again when stroke.ts changes.
"""

import math
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

WEB = Path(__file__).resolve().parents[1] / "web/src"
OUT = WEB / "fonts"
text = (WEB / "mfd/stroke.ts").read_text(encoding="utf-8")
CAP = 700
U = CAP / 6
ADV = 5.7


def table(name: str) -> dict[str, str]:
    body = re.search(r"const %s: Record<string, string> = \{(.*?)\n\};" % name, text, re.S).group(1)
    pairs = re.finditer(r'^\s*(?:"((?:[^"\\]|\\.)*)"|(\w)):\s*"([^"]*)"', body, re.M)
    return {pair.group(1) if pair.group(1) is not None else pair.group(2): pair.group(3) for pair in pairs}


G, D, SEG, BARS = table("G"), table("DOTS"), table("SEG"), table("BARS")
# Signs the cockpit writes and the screens do not.
G.update({"✓": "03 25 41", "›": "11 33 15", "[": "30 10 16 36", "]": "10 30 36 16"})
SAME = {"—": "-", "–": "-", "−": "-", "’": "'"}


def lines(char: str) -> list[list[tuple[float, float]]]:
    if char not in D:
        return [[(int(p[0]), int(p[1])) for p in line.split()] for line in G[char].split("|") if line]
    found = []
    for part in filter(None, re.split(r"(?=M)", D[char])):
        points = [tuple(map(float, p)) for p in re.findall(r"[ML]\s*([\d.]+) ([\d.]+)", part)]
        found.append([*points, points[0]] if "Z" in part else points)
    return found


def capsule(pen: TTGlyphPen, a, b, r: float) -> None:
    """A stroke with round ends, clockwise: filled in TrueType."""
    (x1, y1), (x2, y2), n = a, b, 5
    angle = math.atan2(y2 - y1, x2 - x1)
    points = []
    for cx, cy, start in ((x2, y2, angle - math.pi / 2), (x1, y1, angle + math.pi / 2)):
        turns = (start + math.pi * i / n for i in range(n + 1))
        points += [(round(cx + r * math.cos(t)), round(cy + r * math.sin(t))) for t in turns]
    points.reverse()
    draw(pen, [p for i, p in enumerate(points) if p != points[i - 1]])


def draw(pen: TTGlyphPen, points) -> None:
    pen.moveTo(points[0])
    for point in points[1:]:
        pen.lineTo(point)
    pen.closePath()


def path(source: str) -> list[tuple[float, float]]:
    x = y = 0.0
    points = []
    for command, args in re.findall(r"([MLHVZ])([^MLHVZ]*)", source):
        numbers = [float(n) for n in re.findall(r"-?\d*\.?\d+", args)]
        if command in "ML":
            for x, y in zip(numbers[::2], numbers[1::2]):
                points.append((x, y))
        elif command != "Z":
            x, y = (numbers[0], y) if command == "H" else (x, numbers[0])
            points.append((x, y))
    return points


def segment(pen: TTGlyphPen, points, k: float) -> None:
    """One bar of a seven-segment digit, leaning a little."""
    placed = [(round((x + 1.2 + (18 - y) * 0.07) * k), round(CAP - y * k)) for x, y in points]
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(placed, placed[1:] + placed[:1])) > 0:
        placed.reverse()
    draw(pen, placed)


def save(family: str, file: str, weight: int, glyphs: dict, cmap: dict, widths: dict) -> None:
    order = [".notdef"] + [g for g in glyphs if g != ".notdef"]
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(order)
    font.setupCharacterMap(cmap)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({g: (widths[g], glyphs[g].xMin if glyphs[g].numberOfContours else 0) for g in order})
    font.setupHorizontalHeader(ascent=900, descent=-220)
    font.setupNameTable({"familyName": family, "styleName": "Regular"})
    font.setupOS2(sTypoAscender=900, sTypoDescender=-220, usWinAscent=900, usWinDescent=220, sCapHeight=CAP, sxHeight=CAP, usWeightClass=weight)
    font.setupPost()
    font.font.flavor = "woff2"
    font.save(OUT / f"{file}.woff2")


def empty(widths: dict, glyphs: dict, blank: float, space: float) -> None:
    for name, width in ((".notdef", blank), ("space", space)):
        glyphs[name], widths[name] = TTGlyphPen(None).glyph(), round(width)


def strokes(weight: int, share: float) -> None:
    glyphs, cmap, widths = {}, {32: "space", 160: "space"}, {}
    empty(widths, glyphs, ADV * U, ADV * U * 0.8)
    for char in [*G, *D]:
        pen, name, thin = TTGlyphPen(None), f"g{ord(char):04x}", char in ".:,'!"
        shift = (0.85 - (1.4 if thin else 0)) * U
        for points in lines(char):
            placed = [(x * U + shift, CAP - y * U) for x, y in points]
            for a, b in zip(placed, placed[1:]):
                capsule(pen, a, b, CAP * share / 2 * (1.25 if char in ".:" else 1))
        glyphs[name], widths[name], cmap[ord(char)] = pen.glyph(), round((ADV - (2.8 if thin else 0)) * U), name
        if char.isalpha() and char.isascii():
            cmap[ord(char.lower())] = name
    cmap |= {ord(char): f"g{ord(to):04x}" for char, to in SAME.items()}
    save("CT Strokes", f"ct-strokes-{weight}", weight, glyphs, cmap, widths)


def seven() -> None:
    k = CAP / 18
    glyphs, cmap, widths = {}, {32: "space"}, {}
    empty(widths, glyphs, 12.6 * k, 6 * k)
    shapes = {char: ([path(BARS[bar]) for bar in bars], 12.6) for char, bars in SEG.items()}
    shapes |= {char: ([[(-0.7, 16), (1.5, 16), (1.5, 18), (-0.7, 18)]], 3) for char in ".,"}
    for char, (bars, width) in shapes.items():
        pen, name = TTGlyphPen(None), f"s{ord(char):04x}"
        for bar in bars:
            segment(pen, bar, k)
        glyphs[name], widths[name], cmap[ord(char)] = pen.glyph(), round(width * k), name
    cmap[0x2212] = cmap[0x2014] = "s002d"
    save("CT Seven", "ct-seven", 400, glyphs, cmap, widths)


strokes(400, 0.118)
strokes(700, 0.155)
seven()
