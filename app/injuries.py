"""Injuries the game announces in Game.log (read only), for the ON FOOT STATUS card.

The telemetry only has the player's overall health. The log has the notification shown on screen:
"Minor Injury Detected - Left arm - Tier 3 Treatment Required: ". Its texts come from the game's
global.ini (hud_actorStatus_injuryWarning_…, read in 4.10 and 5.0): three severities, each with the
medical bed it needs, and six parts of the body. They are in the game's language: only English is
read here.

The log says when an injury starts, not when it is treated: this is the last one announced for each
part, not the player's state. A death or a respawn (telemetry events) starts a new body, a new log
starts with none, and the player can clear one by hand.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Mapping
from typing import Any


BODY_PARTS = {
    "head": "head",
    "torso": "torso",
    "left arm": "left-arm",
    "right arm": "right-arm",
    "left leg": "left-leg",
    "right leg": "right-leg",
}
# The bed each severity needs (hospitalLevel_1 is Tier 3 in global.ini: the lightest).
TIERS = {"minor": 3, "moderate": 2, "severe": 1}
# The spaces around the last word vary between game versions ("Required: ", "Required : ").
INJURY = re.compile(
    r"^\s*(?P<severity>Minor|Moderate|Severe|No) Injury Detected\b"
    r"(?:\s*-\s*(?P<part>Head|Torso|(?:Left|Right) (?:arm|leg))\b)?",
    re.I,
)
# A new body: what was hurt no longer is.
NEW_BODY_EVENTS = ("GAME_EVENT_TYPE_ACTOR_DEAD", "GAME_EVENT_TYPE_ACTOR_RESPAWN")


class InjuryTracker:
    """The last injury announced for each part of the body, from notification texts fed in order."""

    def __init__(self) -> None:
        self._injuries: dict[str, dict[str, Any]] = {}

    def notification(self, text: str, time: str | None) -> None:
        match = INJURY.match(text)
        if match is None:
            return
        severity = match.group("severity").lower()
        part = BODY_PARTS.get((match.group("part") or "").lower())
        if severity == "no":
            # In the game's texts, but never seen in a log yet: taken at its word.
            if part is None:
                self._injuries.clear()
            else:
                self._injuries.pop(part, None)
        elif part is not None:
            self._injuries[part] = {"part": part, "severity": severity, "tier": TIERS[severity], "at": time or ""}

    def snapshot(self) -> list[dict[str, Any]]:
        """Newest first."""
        return sorted((dict(injury) for injury in self._injuries.values()), key=lambda injury: injury["at"], reverse=True)


def uncleared(injuries: list[dict[str, Any]], cleared: Mapping[str, str]) -> list[dict[str, Any]]:
    """Without those announced up to the moment each part was cleared ({part: time})."""
    return [injury for injury in injuries if injury["at"] > cleared.get(injury["part"], "")]


def new_body(previous: Mapping[str, object], current: Mapping[str, object]) -> bool:
    """Whether this frame brings a death or a respawn the frame before did not have."""
    def count(values: Mapping[str, object]) -> Counter[object]:
        return Counter(
            value for path, value in values.items()
            if path.startswith("events.events.") and path.endswith(".type") and value in NEW_BODY_EVENTS
        )

    return bool(count(current) - count(previous))
