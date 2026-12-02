"""Automations: press a Star Citizen keybind when a telemetry condition becomes true.

Rules are checked on the server for every telemetry frame. They only fire on the edge
(the condition goes from false to true), with a per-rule cooldown and an optional repeat
while the condition stays true. Nothing fires unless the player armed automations during
this session.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Mapping

from controls import FIELD_PATTERN, VALUE_PATTERN, _identifier, _is_int, _text, _validate_key
from dashboard import card_layout_path
from game_input import MAX_HOLD_MS, MIN_HOLD_MS
from sound_profiles import _write_json_atomically


AUTOMATIONS_FORMAT_VERSION = 1
MAX_RULES = 64
MAX_MATCH_VALUES = 12
MIN_COOLDOWN_MS = 1000
MAX_INTERVAL_MS = 600_000
DEFAULT_COOLDOWN_MS = 3000
DEFAULT_HOLD_MS = 500
OPERATORS = ("equals", "any_of", "above", "below", "is_on", "is_off")
PERCENT_FIELDS = {"vehicle.state.shields.level", "vehicle.state.health"}
ANNUNCIATOR_ALERTS = [
    "ANNUNCIATOR_STATE_MINOR_FLASHING",
    "ANNUNCIATOR_STATE_MINOR_ON",
    "ANNUNCIATOR_STATE_MAJOR_FLASHING",
    "ANNUNCIATOR_STATE_MAJOR_ON",
]

# Disabled and without a key: the player binds their own countermeasure key first.
DEFAULT_AUTOMATIONS: dict[str, Any] = {
    "version": AUTOMATIONS_FORMAT_VERSION,
    "rules": [
        {
            "id": "missile-countermeasures",
            "name": "MISSILE WARNING → COUNTERMEASURES",
            "enabled": False,
            "condition": {
                "field": "vehicle.state.annunciators.misl",
                "operator": "any_of",
                "values": list(ANNUNCIATOR_ALERTS),
                "threshold": None,
            },
            "key": None,
            "press": "tap",
            "holdMs": DEFAULT_HOLD_MS,
            "cooldownMs": DEFAULT_COOLDOWN_MS,
            "repeatMs": None,
        }
    ],
}


def automations_path() -> Path:
    return card_layout_path().with_name("automations.json")


def _interval(value: object, what: str, minimum: int) -> int:
    if not _is_int(value) or not minimum <= value <= MAX_INTERVAL_MS:  # type: ignore[operator]
        raise ValueError(f"{what} must be between {minimum} and {MAX_INTERVAL_MS} ms.")
    return value  # type: ignore[return-value]


def _validate_condition(condition: object) -> dict[str, Any]:
    if not isinstance(condition, dict):
        raise ValueError("Automation condition is invalid.")
    field_path = condition.get("field")
    if not isinstance(field_path, str) or not FIELD_PATTERN.match(field_path):
        raise ValueError("Automation field is invalid.")
    operator = condition.get("operator")
    if operator not in OPERATORS:
        raise ValueError("Automation comparison is invalid.")
    values: list[Any] = []
    threshold = None
    if operator in ("equals", "any_of"):
        raw_values = condition.get("values")
        if not isinstance(raw_values, list) or not raw_values or len(raw_values) > MAX_MATCH_VALUES:
            raise ValueError("Pick at least one value for the condition.")
        if operator == "equals" and len(raw_values) != 1:
            raise ValueError("'Equals' takes exactly one value.")
        for value in raw_values:
            if isinstance(value, bool) or (_is_int(value) or isinstance(value, float)):
                if isinstance(value, float) and not math.isfinite(value):
                    raise ValueError("Condition value is invalid.")
            elif not isinstance(value, str) or not VALUE_PATTERN.match(value):
                raise ValueError("Condition value is invalid.")
            if value not in values:
                values.append(value)
    elif operator in ("above", "below"):
        threshold = condition.get("threshold")
        if isinstance(threshold, bool) or not isinstance(threshold, (int, float)) or not math.isfinite(threshold):
            raise ValueError("Threshold must be a number.")
    return {"field": field_path, "operator": operator, "values": values, "threshold": threshold}


def _validate_rule(rule: object) -> dict[str, Any]:
    if not isinstance(rule, dict):
        raise ValueError("Automations contain an invalid rule.")
    enabled = rule.get("enabled", False)
    if not isinstance(enabled, bool):
        raise ValueError("Rule 'enabled' must be true or false.")
    press = rule.get("press", "tap")
    if press not in ("tap", "hold"):
        raise ValueError("Rule press must be 'tap' or 'hold'.")
    hold_ms = rule.get("holdMs", DEFAULT_HOLD_MS)
    if not _is_int(hold_ms) or not MIN_HOLD_MS <= hold_ms <= MAX_HOLD_MS:
        raise ValueError(f"Hold time must be between {MIN_HOLD_MS} and {MAX_HOLD_MS} ms.")
    repeat_ms = rule.get("repeatMs")
    return {
        "id": _identifier(rule.get("id"), "Rule"),
        "name": _text(rule.get("name"), "Rule name"),
        "enabled": enabled,
        "condition": _validate_condition(rule.get("condition")),
        "key": _validate_key(rule.get("key")),
        "press": press,
        "holdMs": hold_ms,
        "cooldownMs": _interval(rule.get("cooldownMs", DEFAULT_COOLDOWN_MS), "Cooldown", MIN_COOLDOWN_MS),
        "repeatMs": None if repeat_ms is None else _interval(repeat_ms, "Repeat interval", MIN_COOLDOWN_MS),
    }


def validate_automations(data: object) -> dict[str, Any]:
    if not isinstance(data, dict) or not isinstance(data.get("rules"), list):
        raise ValueError("Automations configuration is invalid.")
    if len(data["rules"]) > MAX_RULES:
        raise ValueError(f"At most {MAX_RULES} automations are allowed.")
    rules = []
    seen: set[str] = set()
    for raw in data["rules"]:
        rule = _validate_rule(raw)
        if rule["id"] in seen:
            raise ValueError("Two automations share the same identifier.")
        seen.add(rule["id"])
        rules.append(rule)
    return {"version": AUTOMATIONS_FORMAT_VERSION, "rules": rules}


def load_automations(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return validate_automations(DEFAULT_AUTOMATIONS)
    except json.JSONDecodeError as error:
        raise ValueError(f"Automations file is damaged: {error}") from error
    return validate_automations(data)


def save_automations(path: Path, data: object) -> dict[str, Any]:
    cleaned = validate_automations(data)
    _write_json_atomically(path, cleaned)
    return cleaned


def _percent(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return max(0.0, min(100.0, value * 100 if abs(value) <= 1 else float(value)))


def numeric_value(path: str, values: Mapping[str, object]) -> float | None:
    """Same units as the alerts tab: shields, hull and pilot health are percentages."""
    if path in PERCENT_FIELDS:
        return _percent(values.get(path))
    if path == "actor.vitals.health.current":
        current, maximum = values.get(path), values.get("actor.vitals.health.max")
        if isinstance(current, bool) or not isinstance(current, (int, float)):
            return None
        if isinstance(maximum, (int, float)) and not isinstance(maximum, bool) and maximum > 0:
            return max(0.0, min(100.0, current / maximum * 100))
        return _percent(current)
    value = values.get(path)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def condition_met(condition: Mapping[str, Any], values: Mapping[str, object]) -> bool:
    path = condition["field"]
    operator = condition["operator"]
    if operator in ("above", "below"):
        number = numeric_value(path, values)
        if number is None:
            return False
        return number >= condition["threshold"] if operator == "above" else number <= condition["threshold"]
    value = numeric_value(path, values) if path in PERCENT_FIELDS else values.get(path)
    if value is None:
        return False
    if operator == "is_on":
        return value is True or (not isinstance(value, bool) and isinstance(value, (int, float)) and value > 0)
    if operator == "is_off":
        return value is False or (not isinstance(value, bool) and isinstance(value, (int, float)) and value == 0)
    return any(_same(value, match) for match in condition["values"])


def _same(value: object, match: object) -> bool:
    # Booleans only match booleans, so True never equals 1.
    if isinstance(value, bool) or isinstance(match, bool):
        return type(value) is type(match) and value == match
    return value == match


@dataclass
class _RuleState:
    met: bool = False
    fired_since_met: bool = False
    # True while an event that began before arming/connecting is still going: never fire for it.
    suppressed: bool = False
    last_fired: float | None = None


@dataclass
class AutomationEngine:
    """Decides which rules fire on each frame. It never sends keys itself."""

    rules: list[dict[str, Any]] = field(default_factory=list)
    armed: bool = False
    _states: dict[str, _RuleState] = field(default_factory=dict)
    _has_baseline: bool = False

    def set_rules(self, rules: list[dict[str, Any]]) -> None:
        self.rules = rules
        self._states = {rule["id"]: self._states.get(rule["id"], _RuleState()) for rule in rules}

    def reset(self) -> None:
        """Forget the previous frame (after a disconnect), so the next frame is only a baseline."""
        self._has_baseline = False
        for state in self._states.values():
            state.met = False
            state.fired_since_met = False
            state.suppressed = False

    def met(self) -> dict[str, bool]:
        return {rule_id: state.met for rule_id, state in self._states.items()}

    def on_frame(self, values: Mapping[str, object], now: float) -> list[dict[str, Any]]:
        fired = []
        baseline_only = not self._has_baseline
        self._has_baseline = True
        for rule in self.rules:
            state = self._states.setdefault(rule["id"], _RuleState())
            was_met = state.met
            state.met = condition_met(rule["condition"], values)
            if not state.met:
                state.fired_since_met = False
                state.suppressed = False
                continue
            if baseline_only and not was_met:
                # Already true when the stream (re)started: not a new event, wait for the next edge.
                state.suppressed = True
                continue
            if not was_met:
                state.fired_since_met = False
            if not self.armed or not rule["enabled"] or rule["key"] is None:
                # Arming or enabling during an ongoing event does not fire; the next one will.
                state.suppressed = True
                continue
            if state.suppressed:
                continue
            since = math.inf if state.last_fired is None else (now - state.last_fired) * 1000
            if not state.fired_since_met:
                # New event; if the cooldown is still running it fires as soon as it ends.
                ready = since >= rule["cooldownMs"]
            else:
                ready = rule["repeatMs"] is not None and since >= rule["repeatMs"]
            if ready:
                state.last_fired = now
                state.fired_since_met = True
                fired.append(rule)
        return fired
