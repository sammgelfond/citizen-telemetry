"""Cockpit panels: buttons that press the player's Star Citizen keybinds."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from dashboard import card_layout_path
from game_actions import action_name
from game_input import MAX_HOLD_MS, MIN_HOLD_MS, SCAN_CODES, TAP_HOLD_SECONDS
from sound_profiles import _write_json_atomically


CONTROLS_FORMAT_VERSION = 1
MAX_PANELS = 24
MAX_BUTTONS_PER_PANEL = 48
MAX_TEXT_LENGTH = 40
DEFAULT_HOLD_MS = 500
# Sequences ("macros"): one button pressing several keys in a row.
MAX_STEPS = 10
MAX_STEP_DELAY_MS = 5000
MAX_SEQUENCE_MS = 10_000
# Extra keys of one widget, one per zone a face can press ("main" is the widget's own key).
# A press of a zone sends that zone's key only: one press, one key.
MAX_ACTIONS = 12
ACTION_ID_PATTERN = re.compile(r"^[a-z0-9-]{1,24}$")
MAIN_ACTION = "main"
# Widget types. "button" presses a key; "toggle" also shows the game state as a switch; "guarded"
# has a cover to lift first (in the UI only); "display" shows a telemetry value and never presses;
# "card" draws a dashboard card whose zones (actions) press their own keys, and has no key itself.
# "decor" is a decoration: it never presses anything, never lights, and sits under the widgets.
WIDGET_TYPES = ("button", "toggle", "guarded", "display", "card", "decor")
# Dashboard cards a "card" widget can draw (web/src/cards.ts).
CARDS = (
    "ship-systems",
    "gear-vtol",
    "flight",
    "ship",
    "shields",
    "fuel",
    "power",
    "weapons",
    "vitals",
    "environment",
    "flight-settings",
    "events",
    "missions",
    "foot-status",
)
# A "button" drawn as another control (web/src/widgets/); None is a plain button. Older versions
# ignore the field and show a plain button. "hold-ring" is kept pressed until its ring is full
# (in the UI only), then presses its key once. Zone-only controls have no key of their own: each
# zone presses its own key, one key per press. A "rocker" has two halves, a "rotary" knob a left
# side, a right side and a push, a "selector" three positions, a "keypad" twelve keys.
CONTROL_KINDS = ("hold-ring", "rocker", "rotary", "selector", "keypad")
ZONE_ONLY_CONTROLS = ("rocker", "rotary", "selector", "keypad")
# What a "decor" widget draws (web/src/widgets/DecorFace.svelte).
DECOR_KINDS = ("frame", "divider", "text", "stripe", "plate", "image")
DISPLAY_STYLES = ("number", "bar", "gauge", "lamp")
MAX_UNIT_LENGTH = 8
# Colour thresholds of a display: from each value up (compared with the number as shown, so 20
# for 20 %), the screen takes that colour, may blink and may name the state. Later fields of
# the display, kept on the existing styles so that older versions still load the cockpit:
# "status" makes a number display show the threshold's name; "segments" makes a bar a row of
# that many blocks, each in its threshold's colour. Older versions drop the three when they save.
MAX_THRESHOLDS = 6
MAX_THRESHOLD_LABEL = 12
MIN_SEGMENTS = 3
MAX_SEGMENTS = 20
# A page is a grid shaped like a phone held sideways. Each panel picks how fine its grid is;
# widgets without a position flow in order into the free cells.
# 48x27 has square cells on a 16:9 phone.
GRIDS = {"8x5": (8, 5), "16x10": (16, 10), "48x27": (48, 27)}
DEFAULT_GRID = "8x5"
PAGE_COLUMNS, PAGE_ROWS = GRIDS[DEFAULT_GRID]
MAX_PAGES = 6
# Look of a whole panel: materials, fonts and default colours. "standard" is the original look.
THEMES = ("standard", "industrial", "luxury", "military", "holo")
DEFAULT_THEME = "standard"
# When the cockpit turns to a page by itself in play: a panel's "pageShow" holds one rule per page
# (by page number; None: only by hand). The pager goes to the first page whose rule matches when
# the player's context changes, and stays put when none does. A field added to format 1 without a
# version change: 1.0.0 and older ignore it and drop it when they save. Must match PANEL_SHOW in
# cockpit.ts.
PANEL_SHOW = ("foot", "ship", "turret", "nav", "scm")
# Look of one widget. None colours follow the panel's theme.
TEXT_SIZES = ("small", "normal", "large", "huge")
SHAPES = ("rounded", "square", "round")
DEFAULT_STYLE: dict[str, Any] = {"accent": None, "backlight": None, "textSize": "normal", "shape": "rounded"}
# Full look of one widget, at rest ("idle") and lit ("active"). Every value may be None, which
# means "inherit": an active value falls back to the idle one, then to `style`, then to the
# panel theme. A widget without a look (None) looks exactly as before looks existed.
LOOK_STATES = ("idle", "active")
PATTERNS = ("none", "brushed", "dots", "scanlines", "carbon", "stripes", "grid")
FONTS = ("sans", "condensed", "light", "mono", "serif")
ALIGNS = ("left", "center", "right")
MAX_BORDER_WIDTH = 8
MAX_CORNERS = 999  # px; 999 draws a pill or a circle
MAX_GLOW = 24  # px
# Pictures the player added, stored by cockpit_images.py: named after their content.
IMAGE_NAME_PATTERN = re.compile(r"^[0-9a-f]{32}\.(png|jpg|webp)$")
COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
FIELD_PATTERN = re.compile(r"^[A-Za-z0-9_.]{1,160}$")
VALUE_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{1,80}$")


def _button(button_id: str, label: str, code: str, key_label: str, field: str) -> dict[str, Any]:
    return {
        "id": button_id,
        "label": label,
        "key": {"code": code, "label": key_label, "ctrl": False, "shift": False, "alt": False},
        "press": "tap",
        "holdMs": DEFAULT_HOLD_MS,
        "gameAction": None,
        "steps": [],
        "state": {"field": field, "activeValue": None},
        "type": "button",
        "display": {"style": "number", "min": None, "max": None, "unit": "", "thresholds": [], "status": False, "segments": None},
        "pos": None,
        "style": dict(DEFAULT_STYLE),
        "look": None,
        "actions": [],
        "card": None,
        "decor": None,
        "control": None,
        "hidden": False,
        "locked": False,
    }


# Star Citizen default keybinds; the player can change any of them in the editor.
DEFAULT_CONTROLS: dict[str, Any] = {
    "version": CONTROLS_FORMAT_VERSION,
    "panels": [
        {
            "id": "landing",
            "title": "LANDING",
            "grid": DEFAULT_GRID,
            "theme": DEFAULT_THEME,
            "buttons": [
                _button("gear", "LANDING GEAR", "KeyN", "N", "vehicle.state.flight.state.gear"),
                _button("vtol", "VTOL", "KeyK", "K", "vehicle.state.flight.state.vtol"),
                _button("lights", "LIGHTS", "KeyL", "L", "vehicle.state.lights_enabled"),
            ],
        }
    ],
}


def controls_path() -> Path:
    return card_layout_path().with_name("controls.json")


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value: object, what: str, allow_empty: bool = False) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{what} must be text.")
    cleaned = value.strip()
    if not cleaned and not allow_empty:
        raise ValueError(f"{what} cannot be empty.")
    if len(cleaned) > MAX_TEXT_LENGTH:
        raise ValueError(f"{what} is longer than {MAX_TEXT_LENGTH} characters.")
    return cleaned


def _identifier(value: object, what: str) -> str:
    if not isinstance(value, str) or not ID_PATTERN.match(value):
        raise ValueError(f"{what} identifier is invalid.")
    return value


RIGHT_MODIFIER_FIELDS = {"ctrl": "rightCtrl", "shift": "rightShift", "alt": "rightAlt"}


def _validate_key(key: object) -> dict[str, Any] | None:
    if key is None:
        return None
    if not isinstance(key, dict):
        raise ValueError("Button key is invalid.")
    code = key.get("code")
    if not isinstance(code, str) or code not in SCAN_CODES:
        raise ValueError("Button key is not supported.")
    modifiers = {}
    for name in ("ctrl", "shift", "alt"):
        flag = key.get(name, False)
        if not isinstance(flag, bool):
            raise ValueError("Key modifiers must be true or false.")
        modifiers[name] = flag
    # rightCtrl / rightShift / rightAlt: the right-hand modifier, kept only when set (and with the
    # modifier itself), so keys without them stay as before. 0.1.10 drops them and uses the left one.
    sides = {}
    for name, field in RIGHT_MODIFIER_FIELDS.items():
        side = key.get(field, False)
        if not isinstance(side, bool):
            raise ValueError("Key modifiers must be true or false.")
        if side and modifiers[name]:
            sides[field] = True
    label = _text(key.get("label", code), "Key label")
    return {"code": code, "label": label, **modifiers, **sides}


def _validate_state(state: object) -> dict[str, Any]:
    if state is None:
        return {"field": None, "activeValue": None}
    if not isinstance(state, dict):
        raise ValueError("Button state source is invalid.")
    field = state.get("field")
    active_value = state.get("activeValue")
    if field is not None and (not isinstance(field, str) or not FIELD_PATTERN.match(field)):
        raise ValueError("Button state field is invalid.")
    if active_value is not None and (not isinstance(active_value, str) or not VALUE_PATTERN.match(active_value)):
        raise ValueError("Button state value is invalid.")
    return {"field": field, "activeValue": active_value if field is not None else None}


def _hold(value: object) -> int:
    if not _is_int(value) or not MIN_HOLD_MS <= value <= MAX_HOLD_MS:
        raise ValueError(f"Hold time must be between {MIN_HOLD_MS} and {MAX_HOLD_MS} ms.")
    return value


def _validate_step(step: object, number: int) -> dict[str, Any]:
    if not isinstance(step, dict):
        raise ValueError(f"Step {number} is invalid.")
    key = _validate_key(step.get("key"))
    if key is None:
        raise ValueError(f"Step {number} has no key.")
    press = step.get("press", "tap")
    if press not in ("tap", "hold"):
        raise ValueError(f"Step {number}: press must be 'tap' or 'hold'.")
    delay_ms = step.get("delayMs", 0)
    if not _is_int(delay_ms) or not 0 <= delay_ms <= MAX_STEP_DELAY_MS:
        raise ValueError(f"Step {number}: the wait must be between 0 and {MAX_STEP_DELAY_MS} ms.")
    return {"key": key, "press": press, "holdMs": _hold(step.get("holdMs", DEFAULT_HOLD_MS)), "delayMs": delay_ms}


def sequence_duration_ms(steps: list[dict[str, Any]]) -> int:
    """How long a sequence takes, keys held and waits included (nothing waits after the last step)."""
    tap_ms = round(TAP_HOLD_SECONDS * 1000)
    return sum(
        (step["holdMs"] if step["press"] == "hold" else tap_ms) + (step["delayMs"] if index < len(steps) - 1 else 0)
        for index, step in enumerate(steps)
    )


def _validate_steps(steps: object) -> list[dict[str, Any]]:
    if not isinstance(steps, list) or not steps:
        raise ValueError("A sequence needs at least one step.")
    if len(steps) > MAX_STEPS:
        raise ValueError(f"A sequence can have at most {MAX_STEPS} steps.")
    cleaned = [_validate_step(step, number) for number, step in enumerate(steps, start=1)]
    if sequence_duration_ms(cleaned) > MAX_SEQUENCE_MS:
        raise ValueError(f"A sequence can last at most {MAX_SEQUENCE_MS // 1000} seconds.")
    return cleaned


def _number(value: object, what: str) -> float | None:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or abs(value) > 1e9:
        raise ValueError(f"{what} must be a number.")
    return value


def _validate_display(display: object) -> dict[str, Any]:
    if display is None:
        display = {}
    if not isinstance(display, dict):
        raise ValueError("Display settings are invalid.")
    style = display.get("style", "number")
    if style not in DISPLAY_STYLES:
        raise ValueError("Display style is not supported.")
    minimum = _number(display.get("min"), "Display minimum")
    maximum = _number(display.get("max"), "Display maximum")
    if minimum is not None and maximum is not None and minimum >= maximum:
        raise ValueError("Display maximum must be above its minimum.")
    unit = display.get("unit", "")
    if not isinstance(unit, str) or len(unit.strip()) > MAX_UNIT_LENGTH:
        raise ValueError(f"Display unit must be text of at most {MAX_UNIT_LENGTH} characters.")
    status = display.get("status", False)
    if not isinstance(status, bool):
        raise ValueError("Display status must be true or false.")
    segments = display.get("segments")
    if segments is not None and (not _is_int(segments) or not MIN_SEGMENTS <= segments <= MAX_SEGMENTS):
        raise ValueError(f"A bar has between {MIN_SEGMENTS} and {MAX_SEGMENTS} segments.")
    return {
        "style": style,
        "min": minimum,
        "max": maximum,
        "unit": unit.strip(),
        "thresholds": _validate_thresholds(display.get("thresholds")),
        # Only a number shows a status, and only a bar has segments.
        "status": status and style == "number",
        "segments": segments if style == "bar" else None,
    }


def _validate_thresholds(thresholds: object) -> list[dict[str, Any]]:
    if thresholds is None:
        return []
    if not isinstance(thresholds, list):
        raise ValueError("Display thresholds are invalid.")
    if len(thresholds) > MAX_THRESHOLDS:
        raise ValueError(f"A display has at most {MAX_THRESHOLDS} thresholds.")
    cleaned = []
    for number, threshold in enumerate(thresholds, start=1):
        if not isinstance(threshold, dict):
            raise ValueError(f"Threshold {number} is invalid.")
        start = _number(threshold.get("from"), f"Threshold {number}")
        if start is None:
            raise ValueError(f"Threshold {number} needs a value.")
        color = threshold.get("color")
        if not isinstance(color, str) or not COLOR_PATTERN.match(color):
            raise ValueError(f"Threshold {number} needs a colour like #ff6b4a.")
        label = threshold.get("label", "")
        if not isinstance(label, str) or len(label.strip()) > MAX_THRESHOLD_LABEL:
            raise ValueError(f"Threshold {number}: the name is at most {MAX_THRESHOLD_LABEL} characters.")
        blink = threshold.get("blink", False)
        if not isinstance(blink, bool):
            raise ValueError(f"Threshold {number}: blink must be true or false.")
        if any(other["from"] == start for other in cleaned):
            raise ValueError("Two thresholds start at the same value.")
        cleaned.append({"from": start, "color": color, "label": label.strip(), "blink": blink})
    return cleaned


def _validate_pos(pos: object) -> dict[str, int] | None:
    """Shape of a position; whether it fits depends on the panel's grid (see _check_places)."""
    if pos is None:
        return None
    if not isinstance(pos, dict):
        raise ValueError("Widget position is invalid.")
    page, x, y, w, h = (pos.get(key, 0 if key == "page" else None) for key in ("page", "x", "y", "w", "h"))
    if not all(_is_int(value) for value in (page, x, y, w, h)):
        raise ValueError("Widget position and size must be whole numbers.")
    assert isinstance(page, int) and isinstance(x, int) and isinstance(y, int) and isinstance(w, int) and isinstance(h, int)
    if not 0 <= page < MAX_PAGES:
        raise ValueError(f"A panel has at most {MAX_PAGES} pages.")
    return {"page": page, "x": x, "y": y, "w": w, "h": h}


def _overlaps(a: dict[str, int], b: dict[str, int]) -> bool:
    return (
        a["page"] == b["page"]
        and a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"]
        and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"]
    )


def _check_places(buttons: list[dict[str, Any]], grid: str) -> None:
    columns, rows = GRIDS[grid]
    placed: list[dict[str, int]] = []
    for button in buttons:
        pos = button["pos"]
        if pos is None:
            continue
        if not (0 <= pos["x"] and 1 <= pos["w"] and pos["x"] + pos["w"] <= columns
                and 0 <= pos["y"] and 1 <= pos["h"] and pos["y"] + pos["h"] <= rows):
            raise ValueError("Widget is outside its page.")
        # Decorations sit on their own layer, under the widgets: only widgets may not overlap.
        if button["type"] == "decor":
            continue
        if any(_overlaps(pos, other) for other in placed):
            raise ValueError("Two widgets overlap on the same page.")
        placed.append(pos)


def _color(value: object, what: str) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not COLOR_PATTERN.fullmatch(value):
        raise ValueError(f"{what} must be a colour like #d3b77f.")
    return value.lower()


def _validate_style(style: object) -> dict[str, Any]:
    if style is None:
        style = {}
    if not isinstance(style, dict):
        raise ValueError("Widget style is invalid.")
    text_size = style.get("textSize", DEFAULT_STYLE["textSize"])
    if text_size not in TEXT_SIZES:
        raise ValueError("Text size is not supported.")
    shape = style.get("shape", DEFAULT_STYLE["shape"])
    if shape not in SHAPES:
        raise ValueError("Widget shape is not supported.")
    # Unknown keys are dropped: a newer version may add some.
    return {
        "accent": _color(style.get("accent"), "Accent colour"),
        "backlight": _color(style.get("backlight"), "Backlight colour"),
        "textSize": text_size,
        "shape": shape,
    }


def _choice(value: object, choices: tuple[str, ...], what: str) -> str | None:
    if value is None:
        return None
    if value not in choices:
        raise ValueError(f"{what} is not supported.")
    assert isinstance(value, str)
    return value


def _amount(value: object, maximum: int, what: str) -> int | None:
    if value is None:
        return None
    if not _is_int(value) or not 0 <= value <= maximum:
        raise ValueError(f"{what} must be a whole number from 0 to {maximum}.")
    assert isinstance(value, int)
    return value


def _section(value: object, what: str) -> dict[str, Any]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(f"{what} settings are invalid.")
    return value


def _validate_look_state(state: object) -> dict[str, Any]:
    state = _section(state, "Widget look")
    background = _section(state.get("background"), "Background")
    border = _section(state.get("border"), "Border")
    text = _section(state.get("text"), "Text")
    image = background.get("image")
    if image is not None and (not isinstance(image, str) or not IMAGE_NAME_PATTERN.fullmatch(image)):
        raise ValueError("Background picture is invalid.")
    content = text.get("content")
    # Unknown keys are dropped, as in _validate_style.
    return {
        "background": {
            "color": _color(background.get("color"), "Background colour"),
            "opacity": _amount(background.get("opacity"), 100, "Background opacity"),
            "pattern": _choice(background.get("pattern"), PATTERNS, "Background pattern"),
            "image": image,
        },
        "border": {
            "color": _color(border.get("color"), "Border colour"),
            "width": _amount(border.get("width"), MAX_BORDER_WIDTH, "Border width"),
            "corners": _amount(border.get("corners"), MAX_CORNERS, "Corner size"),
            "glow": _amount(border.get("glow"), MAX_GLOW, "Border glow"),
        },
        "text": {
            # None shows the widget name; "" shows no text.
            "content": None if content is None else _text(content, "Widget text", allow_empty=True),
            "font": _choice(text.get("font"), FONTS, "Font"),
            "size": _choice(text.get("size"), TEXT_SIZES, "Text size"),
            "align": _choice(text.get("align"), ALIGNS, "Text alignment"),
            "color": _color(text.get("color"), "Text colour"),
            "glow": _amount(text.get("glow"), MAX_GLOW, "Text glow"),
        },
    }


def _all_inherited(value: object) -> bool:
    if isinstance(value, dict):
        return all(_all_inherited(item) for item in value.values())
    return value is None


def _validate_look(look: object) -> dict[str, Any] | None:
    """A widget's own look, or None when it only follows its style and the panel theme."""
    if look is None:
        return None
    if not isinstance(look, dict):
        raise ValueError("Widget look is invalid.")
    cleaned = {name: _validate_look_state(look.get(name)) for name in LOOK_STATES}
    return None if _all_inherited(cleaned) else cleaned


def _validate_action(action: object, number: int) -> dict[str, Any]:
    if not isinstance(action, dict):
        raise ValueError(f"Zone {number} is invalid.")
    action_id = action.get("id")
    if not isinstance(action_id, str) or not ACTION_ID_PATTERN.fullmatch(action_id) or action_id == MAIN_ACTION:
        raise ValueError(f"Zone {number} has an invalid identifier.")
    press = action.get("press", "tap")
    if press not in ("tap", "hold"):
        raise ValueError(f"Zone {number}: press must be 'tap' or 'hold'.")
    return {
        "id": action_id,
        "label": _text(action.get("label", ""), f"Zone {number} name", allow_empty=True),
        "key": _validate_key(action.get("key")),
        "press": press,
        "holdMs": _hold(action.get("holdMs", DEFAULT_HOLD_MS)),
        # The in-game action this zone sends (Star Citizen 5.0); its key is the fallback.
        "gameAction": _game_action(action.get("gameAction"), f"Zone {number}"),
    }


def _game_action(value: object, what: str) -> str | None:
    try:
        return action_name(value)
    except ValueError:
        raise ValueError(f"{what}: the game action is invalid.") from None


def _validate_actions(actions: object) -> list[dict[str, Any]]:
    if actions is None:
        return []
    if not isinstance(actions, list):
        raise ValueError("Widget zones are invalid.")
    if len(actions) > MAX_ACTIONS:
        raise ValueError(f"A widget can have at most {MAX_ACTIONS} zones.")
    cleaned = [_validate_action(action, number) for number, action in enumerate(actions, start=1)]
    if len({action["id"] for action in cleaned}) != len(cleaned):
        raise ValueError("Two zones of a widget share the same identifier.")
    return cleaned


def find_action(button: dict[str, Any], action_id: str) -> dict[str, Any] | None:
    """The zone of a widget a press names, or None. "main" is the widget's own key, not a zone."""
    return next((action for action in button.get("actions", []) if action["id"] == action_id), None)


def _validate_button(button: object) -> dict[str, Any]:
    if not isinstance(button, dict):
        raise ValueError("Panel contains an invalid button.")
    kind = button.get("type", "button")
    if kind not in WIDGET_TYPES:
        raise ValueError("Widget type is not supported.")
    press = button.get("press", "tap")
    if press not in ("tap", "hold", "sequence"):
        raise ValueError("Button press must be 'tap', 'hold' or 'sequence'.")
    key = _validate_key(button.get("key"))
    # A sequence presses its own steps' keys.
    game_action = _game_action(button.get("gameAction"), "Button") if press != "sequence" else None
    state = _validate_state(button.get("state"))
    actions = _validate_actions(button.get("actions"))
    if kind == "display":
        # A display only shows a value: it can never press anything.
        if key is not None or game_action is not None or press != "tap" or actions:
            raise ValueError("A display cannot press a key.")
        if state["field"] is None:
            raise ValueError("A display needs a telemetry value to show.")
    card = button.get("card")
    if kind == "card":
        # Only its zones press keys: one press of a zone, that zone's key.
        if card not in CARDS:
            raise ValueError("Dashboard card is not supported.")
        if key is not None or game_action is not None or press != "tap":
            raise ValueError("A dashboard card has no key of its own: its zones have keys.")
    else:
        card = None
    decor = button.get("decor")
    if kind == "decor":
        # A decoration only shows: no key, no zone, no light.
        if decor not in DECOR_KINDS:
            raise ValueError("Decoration is not supported.")
        if key is not None or game_action is not None or press != "tap" or actions or state["field"] is not None:
            raise ValueError("A decoration cannot press a key or show a value.")
    else:
        decor = None
    control = button.get("control")
    if kind == "button" and control is not None:
        if control not in CONTROL_KINDS:
            raise ValueError("Control is not supported.")
        if control in ZONE_ONLY_CONTROLS and (key is not None or game_action is not None or press != "tap"):
            raise ValueError("This control has no key of its own: its zones have keys.")
    else:
        control = None
    return {
        "id": _identifier(button.get("id"), "Button"),
        "type": kind,
        # A divider, a stripe or a plate may have no text.
        "label": _text(button.get("label"), "Button name", allow_empty=kind == "decor"),
        "key": key,
        "press": press,
        "holdMs": _hold(button.get("holdMs", DEFAULT_HOLD_MS)),
        # The in-game action a press sends (Star Citizen 5.0); the key is pressed when the game cannot.
        "gameAction": game_action,
        "steps": _validate_steps(button.get("steps")) if press == "sequence" else [],
        "state": state,
        "display": _validate_display(button.get("display")),
        "pos": _validate_pos(button.get("pos")),
        "style": _validate_style(button.get("style")),
        "look": _validate_look(button.get("look")),
        "actions": actions,
        "card": card,
        "decor": decor,
        "control": control,
        # Editor layers: a hidden widget is drawn only while editing; a locked one cannot be moved.
        "hidden": _flag(button.get("hidden", False), "Hidden"),
        "locked": _flag(button.get("locked", False), "Locked"),
    }


def _flag(value: object, what: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"{what} must be true or false.")
    return value


def _page_show(panel: dict[str, Any]) -> list[str | None]:
    """A panel's SHOW WHEN rules, one per page, without the empty ones at the end."""
    rules = panel.get("pageShow")
    if rules is None:
        # A test build kept one rule for the whole panel: it becomes its first page's.
        rules = [panel["show"]] if panel.get("show") is not None else []
    if not isinstance(rules, list) or len(rules) > MAX_PAGES:
        raise ValueError("Panel page rules are invalid.")
    for rule in rules:
        if rule is not None and rule not in PANEL_SHOW:
            raise ValueError("Panel show rule is not supported.")
    rules = list(rules)
    while rules and rules[-1] is None:
        rules.pop()
    return rules


def validate_controls(data: object) -> dict[str, Any]:
    """Return a clean copy of the cockpit configuration or raise ValueError."""
    if not isinstance(data, dict) or not isinstance(data.get("panels"), list):
        raise ValueError("Cockpit configuration is invalid.")
    panels = data["panels"]
    if len(panels) > MAX_PANELS:
        raise ValueError(f"At most {MAX_PANELS} panels are allowed.")
    panel_ids: set[str] = set()
    button_ids: set[str] = set()
    cleaned = []
    for panel in panels:
        if not isinstance(panel, dict) or not isinstance(panel.get("buttons"), list):
            raise ValueError("Cockpit configuration contains an invalid panel.")
        panel_id = _identifier(panel.get("id"), "Panel")
        if panel_id in panel_ids:
            raise ValueError("Two panels share the same identifier.")
        panel_ids.add(panel_id)
        if len(panel["buttons"]) > MAX_BUTTONS_PER_PANEL:
            raise ValueError(f"A panel can hold at most {MAX_BUTTONS_PER_PANEL} buttons.")
        grid = panel.get("grid", DEFAULT_GRID)
        if grid not in GRIDS:
            raise ValueError("Panel grid is not supported.")
        theme = panel.get("theme", DEFAULT_THEME)
        if theme not in THEMES:
            raise ValueError("Panel theme is not supported.")
        page_show = _page_show(panel)
        buttons = []
        for raw_button in panel["buttons"]:
            button = _validate_button(raw_button)
            if button["id"] in button_ids:
                raise ValueError("Two buttons share the same identifier.")
            button_ids.add(button["id"])
            buttons.append(button)
        _check_places(buttons, grid)
        cleaned.append({"id": panel_id, "title": _text(panel.get("title"), "Panel name"), "grid": grid, "theme": theme, "pageShow": page_show, "buttons": buttons})
    return {"version": CONTROLS_FORMAT_VERSION, "panels": cleaned}


def load_controls(path: Path) -> dict[str, Any]:
    """Return the saved cockpit, or the default Landing panel when nothing is saved."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return validate_controls(DEFAULT_CONTROLS)
    except json.JSONDecodeError as error:
        raise ValueError(f"Cockpit file is damaged: {error}") from error
    return validate_controls(data)


def save_controls(path: Path, data: object) -> dict[str, Any]:
    cleaned = validate_controls(data)
    _write_json_atomically(path, cleaned)
    return cleaned


def find_button(controls: dict[str, Any], button_id: str) -> dict[str, Any] | None:
    for panel in controls["panels"]:
        for button in panel["buttons"]:
            if button["id"] == button_id:
                return button
    return None
