"""Made-up cockpits and HUDs, good and bad, with the Python app's answers, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/controls_cases.py
It writes src-tauri/tests/data/controls.json, and only reads the original app.
"""

import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT.parent / "citizen_telemetry" / "app"))

from controls import DEFAULT_CONTROLS, validate_controls  # noqa: E402
from game_input import SCAN_CODES  # noqa: E402
from hud_layouts import DEFAULT_HUD, default_huds, validate_huds  # noqa: E402

KEY = {"code": "KeyN", "label": "N"}
IMAGE = "0123456789abcdef0123456789abcdef.png"
DISPLAY = {"type": "display", "state": {"field": "a.b"}}


def band(start, **changes):
    return {"from": start, "color": "#FF0000", **changes}


def step(**changes):
    return {"key": KEY, **changes}


# One widget, with these settings over {"id": "b", "label": "GEAR"}.
WIDGETS = [
    {}, {"future": 1}, {"id": "a b"}, {"id": None}, {"id": "x" * 41}, {"label": None}, {"label": "  "}, {"label": " é "},
    {"label": "é" * 40}, {"label": "x" * 41}, {"label": 5}, {"type": "nope"}, {"type": None}, {"type": "toggle"}, {"type": "guarded"},
    # Keys.
    {"key": KEY}, {"key": {"code": "KeyN"}}, {"key": {"code": "Nope"}}, {"key": {"code": ""}}, {"key": {}}, {"key": 1}, {"key": []},
    {"key": {**KEY, "ctrl": True, "rightCtrl": True, "rightShift": True}}, {"key": {**KEY, "alt": 1}}, {"key": {**KEY, "rightAlt": "x"}},
    {"key": {**KEY, "label": ""}}, {"key": {**KEY, "shift": True, "alt": True, "rightAlt": True}}, {"key": {**KEY, "ctrl": None}},
    {"press": "hold", "holdMs": 50}, {"press": "hold", "holdMs": 3000}, {"holdMs": 49}, {"holdMs": 3001}, {"holdMs": 500.0}, {"holdMs": True},
    {"press": "repeat"}, {"press": None}, {"gameAction": "v_vtol_toggle"}, {"gameAction": "1x"}, {"gameAction": "_x"}, {"gameAction": "a b"},
    {"gameAction": "a" * 96}, {"gameAction": "a" * 97}, {"gameAction": ""},
    # Sequences.
    {"press": "sequence"}, {"press": "sequence", "steps": []}, {"press": "sequence", "steps": [step()] * 10, "gameAction": "v_x"},
    {"press": "sequence", "steps": [step()] * 11}, {"press": "sequence", "steps": [1]}, {"press": "sequence", "steps": [{}]},
    {"press": "sequence", "steps": [step(press="hold", holdMs=3000)] * 3}, {"press": "sequence", "steps": [step(press="hold", holdMs=3000)] * 4},
    {"press": "sequence", "steps": [step(delayMs=5000), step(delayMs=4840), step(delayMs=5000)]},
    {"press": "sequence", "steps": [step(delayMs=5000), step(delayMs=4760), step(delayMs=5000)]},
    {"press": "sequence", "steps": [step(delayMs=5000), step(delayMs=4761), step()]},
    {"press": "sequence", "steps": [step(delayMs=5001)]}, {"press": "sequence", "steps": [step(delayMs=-1)]},
    {"press": "sequence", "steps": [step(press="x")]}, {"press": "sequence", "steps": [step(), step(key={"code": "x"})]}, {"steps": "ignored"},
    # Zones.
    {"actions": [{"id": "up", "key": KEY, "label": " UP ", "gameAction": "v_up"}]}, {"actions": [{"id": "up"}, {"id": "up"}]},
    {"actions": [{"id": "main"}]}, {"actions": [{"id": "UP"}]}, {"actions": [{"id": "x" * 25}]}, {"actions": [{"id": "a_b"}]}, {"actions": [{}]},
    {"actions": [1]}, {"actions": {}}, {"actions": [{"id": f"z{n}"} for n in range(12)]}, {"actions": [{"id": f"z{n}"} for n in range(13)]},
    {"actions": [{"id": "a", "press": "sequence"}]}, {"actions": [{"id": "a", "holdMs": 1}]}, {"actions": [{"id": "a", "label": None}]},
    {"actions": [{"id": "a", "gameAction": 1}]}, {"actions": [{"id": "a", "press": "hold", "holdMs": 700}]},
    # State.
    {"state": None}, {"state": {}}, {"state": 1}, {"state": {"field": "a.b", "activeValue": "X_Y-1.0"}}, {"state": {"activeValue": "X"}},
    {"state": {"field": "a b"}}, {"state": {"field": ""}}, {"state": {"field": "a", "activeValue": "a b"}}, {"state": {"field": "a" * 161}},
    {"state": {"field": "a", "activeValue": 1}},
    # Kinds that cannot press.
    DISPLAY, {"type": "display"}, {**DISPLAY, "key": KEY}, {**DISPLAY, "press": "hold"}, {**DISPLAY, "actions": [{"id": "a"}]},
    {**DISPLAY, "gameAction": "v_x"},
    {"type": "card", "card": "shields"}, {"type": "card", "card": "shields", "actions": [{"id": "a", "key": KEY}]}, {"type": "card"},
    {"type": "card", "card": "nope"}, {"type": "card", "card": "fuel", "key": KEY}, {"type": "card", "card": "fuel", "gameAction": "v_x"},
    {"type": "decor", "decor": "plate", "label": ""}, {"type": "decor"}, {"type": "decor", "decor": "nope"}, {"type": "decor", "decor": "text", "key": KEY},
    {"type": "decor", "decor": "text", "state": {"field": "a"}}, {"type": "decor", "decor": "text", "actions": [{"id": "a"}]},
    {"card": "shields", "decor": "plate"}, {"type": "toggle", "control": "rocker"},
    {"control": "hold-ring", "key": KEY}, {"control": "rocker"}, {"control": "rocker", "key": KEY}, {"control": "keypad", "press": "hold"},
    {"control": "selector", "actions": [{"id": "a", "key": KEY}]}, {"control": "rotary", "gameAction": "v_x"}, {"control": "nope"}, {"control": 1},
    # Displays.
    *({**DISPLAY, "display": display} for display in [
        {}, 1, {"style": "nope"}, {"style": "gauge", "min": 0, "max": 1.5, "unit": " m/s "}, {"min": 1, "max": 1}, {"min": 2, "max": 1},
        {"min": True}, {"max": "1"}, {"max": 1e10}, {"min": -1e9}, {"unit": "x" * 9}, {"unit": None}, {"unit": "é" * 8},
        {"status": True}, {"status": True, "style": "bar"}, {"status": 1}, {"segments": 5}, {"segments": 5, "style": "bar"}, {"segments": 2},
        {"segments": 21}, {"segments": 3.0}, {"thresholds": None}, {"thresholds": {}}, {"thresholds": [1]}, {"thresholds": [{}]},
        {"thresholds": [band(0), band(7.5, label=" LOW ", blink=True)]}, {"thresholds": [band(1), band(1.0)]}, {"thresholds": [band(0, color="red")]},
        {"thresholds": [band(0, color=None)]}, {"thresholds": [band(0, label="x" * 13)]}, {"thresholds": [band(0, label=1)]},
        {"thresholds": [band(0, blink=1)]}, {"thresholds": [band(n) for n in range(6)]}, {"thresholds": [band(n) for n in range(7)]}, {"thresholds": [band("0")]},
    ]),
    # Places, on the 8×5 grid.
    *({"pos": pos} for pos in [
        None, 1, {}, {"x": 0, "y": 0, "w": 8, "h": 5}, {"page": 5, "x": 7, "y": 4, "w": 1, "h": 1}, {"page": 6, "x": 0, "y": 0, "w": 1, "h": 1},
        {"page": -1, "x": 0, "y": 0, "w": 1, "h": 1}, {"x": 7, "y": 0, "w": 2, "h": 1}, {"x": 0, "y": 4, "w": 1, "h": 2}, {"x": -1, "y": 0, "w": 1, "h": 1},
        {"x": 0, "y": 0, "w": 0, "h": 1}, {"x": 0.5, "y": 0, "w": 1, "h": 1}, {"x": True, "y": 0, "w": 1, "h": 1}, {"page": None, "x": 0, "y": 0, "w": 1, "h": 1},
    ]),
    # Style and look.
    *({"style": style} for style in [
        None, {}, 1, {"accent": "#D3B77F", "backlight": "#000000", "textSize": "huge", "shape": "round", "new": 1}, {"accent": "red"}, {"accent": "#12345"},
        {"backlight": 1}, {"textSize": "x"}, {"shape": "x"}, {"shape": None},
    ]),
    *({"look": look} for look in [
        {}, 1, {"idle": None}, {"idle": {}, "active": {"text": {}}}, {"idle": 1}, {"idle": {"background": 1}}, {"idle": {"border": []}}, {"active": {"text": ""}},
        {"idle": {"background": {"color": "#ABCDEF", "opacity": 100, "pattern": "grid", "image": IMAGE}}}, {"idle": {"background": {"image": "../x.png"}}},
        {"idle": {"background": {"image": IMAGE.upper()}}}, {"idle": {"background": {"image": IMAGE[:-3] + "svg"}}}, {"idle": {"background": {"opacity": 101}}},
        {"idle": {"background": {"opacity": 1.5}}}, {"idle": {"background": {"pattern": "x"}}}, {"idle": {"background": {"color": "x"}}},
        {"active": {"border": {"color": "#000000", "width": 8, "corners": 999, "glow": 24, "new": 1}}}, {"idle": {"border": {"width": 9}}},
        {"idle": {"border": {"corners": 1000}}}, {"idle": {"border": {"glow": -1}}}, {"idle": {"border": {"glow": True}}},
        {"idle": {"text": {"content": "", "font": "mono", "size": "large", "align": "left", "color": "#FFFFFF", "glow": 0}}}, {"idle": {"text": {"content": " A "}}},
        {"idle": {"text": {"content": "x" * 41}}}, {"idle": {"text": {"font": "x"}}}, {"idle": {"text": {"size": "x"}}}, {"idle": {"text": {"align": "x"}}},
        {"idle": {"text": {"glow": 25}}}, {"future": {}},
    ]),
    {"hidden": True, "locked": True}, {"hidden": 1}, {"locked": None},
]


def widget(changes, widget_id="b"):
    return {"id": widget_id, "label": "GEAR", **changes}


def panel(buttons=(), **changes):
    return {"id": "p", "title": "DECK", "buttons": list(buttons), **changes}


def at(x, y, w, h, page=0, **changes):
    return {"pos": {"page": page, "x": x, "y": y, "w": w, "h": h}, **changes}


PLATE = {"type": "decor", "decor": "plate"}
COCKPITS = [
    None, [], {}, {"panels": {}}, {"panels": []}, {"panels": [1]}, {"panels": [{}]}, {"version": 9, "panels": [panel()], "x": 1},
    *({"panels": [panel(**changes)]} for changes in [
        {"id": "a/b"}, {"title": ""}, {"title": None}, {"title": " Pont "}, {"grid": "48x27"}, {"grid": "1x1"}, {"grid": None}, {"theme": "holo"},
        {"theme": "x"}, {"pageShow": ["foot", None, "scm", None, None]}, {"pageShow": ["x"]}, {"pageShow": [None] * 7}, {"pageShow": "foot"},
        {"show": "ship"}, {"show": "x"}, {"show": "ship", "pageShow": []}, {"pageShow": [1]},
        {"buttons": [widget({}), widget({})]}, {"buttons": [widget({}, f"b{n}") for n in range(48)]}, {"buttons": [widget({}, f"b{n}") for n in range(49)]},
        {"buttons": [widget(at(0, 0, 2, 2)), widget(at(1, 1, 2, 2), "c")]}, {"buttons": [widget(at(0, 0, 2, 2)), widget(at(2, 0, 2, 2), "c")]},
        {"buttons": [widget(at(0, 0, 2, 2)), widget(at(0, 0, 2, 2, page=1), "c")]},
        {"buttons": [widget(at(0, 0, 8, 5, **PLATE)), widget(at(1, 1, 2, 2), "c"), widget(at(0, 0, 8, 5, **PLATE), "d")]},
        {"grid": "48x27", "buttons": [widget(at(47, 26, 1, 1))]}, {"grid": "16x10", "buttons": [widget(at(15, 9, 2, 1))]},
    ]),
    {"panels": [panel(), panel()]}, {"panels": [panel([widget({})]), panel([widget({})], id="q")]},
    {"panels": [panel(id=f"p{n}") for n in range(24)]}, {"panels": [panel(id=f"p{n}") for n in range(25)]},
]

SHOWS = {**DISPLAY, **at(0, 0, 4, 4)}
HUD = {"id": "h", "name": "ONE", "width": 200, "height": 100, "buttons": [widget(SHOWS)]}
HUDS = [
    None, {}, {"huds": 1}, {"huds": []}, {"huds": [1]}, {"huds": [{}]}, {"huds": [HUD]}, {"huds": [HUD, HUD]}, {"huds": [HUD, {**HUD, "id": "i"}]},
    {"huds": [{**HUD, "id": f"h{n}", "buttons": []} for n in range(8)]}, {"huds": [{**HUD, "id": f"h{n}", "buttons": []} for n in range(9)]},
    *({"huds": [{**HUD, **changes}]} for changes in [
        {"id": "a b"}, {"id": 1}, {"name": ""}, {"theme": "military"}, {"theme": "x"}, {"theme": None}, {"shown": True, "x": -5, "y": 100000}, {"shown": 1},
        {"x": 1.5}, {"y": 100001}, {"width": 79}, {"height": 2161}, {"width": None}, {"opacity": 30}, {"opacity": 29}, {"opacity": None},
        {"background": "none"}, {"background": "x"}, {"background": None},
        {"show": {"when": "foot", "field": "a"}}, {"show": {"when": "x"}}, {"show": 1}, {"show": {"when": "value"}}, {"show": {"when": "value", "field": " a "}},
        {"show": {"when": "value", "field": "a", "equals": " X "}}, {"show": {"when": "value", "field": "a", "equals": " "}}, {"show": {"when": "value", "field": "a", "equals": 1}},
        {"show": {"when": "value", "field": "a" * 201}}, {"show": {"when": "value", "field": "  "}},
        {"buttons": [widget({})]}, {"buttons": [widget(DISPLAY)]}, {"buttons": [widget({**DISPLAY, **at(0, 0, 4, 4, page=1)})]}, {"buttons": [widget({**DISPLAY, **at(45, 0, 4, 4)})]},
        {"buttons": [widget({"type": "card", "card": "fuel", "actions": [{"id": "a", "key": KEY}], **at(0, 0, 24, 10)})]}, {"buttons": [widget({**PLATE, **at(0, 0, 4, 4)})]},
    ]),
    {"huds": [DEFAULT_HUD]},
]


def answer(check, data):
    try:
        return {"ok": check(copy.deepcopy(data))}
    except ValueError as error:
        return {"error": str(error)}


def cases(check, inputs):
    return [
        {"name": f"{number}: {json.dumps(data, ensure_ascii=False)[:160]}", "input": data, "answer": answer(check, data)}
        for number, data in enumerate(inputs)
    ]


controls = [*({"panels": [panel([widget(changes)])]} for changes in WIDGETS), *COCKPITS, DEFAULT_CONTROLS]
result = {
    "cases": cases(validate_controls, controls),
    "default": validate_controls(DEFAULT_CONTROLS),
    "scanCodes": SCAN_CODES,
    "hudCases": cases(validate_huds, HUDS),
    "defaultHuds": default_huds(),
}
path = ROOT / "src-tauri" / "tests" / "data" / "controls.json"
path.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
good = sum("ok" in case["answer"] for case in result["cases"] + result["hudCases"])
print(len(result["cases"]), "cockpits,", len(result["hudCases"]), "HUDs,", good, "accepted")
