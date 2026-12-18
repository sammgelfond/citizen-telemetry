"""In-game actions a cockpit button can send instead of a key (Star Citizen 5.0 and later).

With Options → Local Services → Game Telemetry Actions on, the game lists the actions apps may
trigger (`ListTriggerableActions`: name, category, holdable; never firing) and runs one when asked
(`TriggerGameAction`, optionally held). One press of a button sends one action, once: the app never
repeats or chains them on its own (RSI's rules on automated inputs). The call carries the same
passphrase as the telemetry stream; it is read at each call and never kept or logged.
"""

from __future__ import annotations

import re
import threading
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

import grpc

SERVICE = "sc.game.telemetry.v1.GameTelemetryService"
LIST_METHOD = f"/{SERVICE}/ListTriggerableActions"
TRIGGER_METHOD = f"/{SERVICE}/TriggerGameAction"
# Action names as the game gives them (v_ifcs_gsafe_on, toggleEquipHelmet, pc_pit_inventory).
ACTION_PATTERN = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,95}")
CALL_TIMEOUT = 2.0
MAX_ACTIONS = 1000

# What the game answers (TriggerGameActionStatus), shortened.
OK = "OK"
UNKNOWN_ACTION = "UNKNOWN_ACTION"
MAP_INACTIVE = "MAP_INACTIVE"
RATE_LIMITED = "RATE_LIMITED"
FAILED = "FAILED"
HOLD_NOT_ALLOWED = "HOLD_NOT_ALLOWED"
FILTERED = "FILTERED"
# The call certainly did not run: no game, a game without the method (LIVE), passphrase refused.
UNREACHABLE = "UNREACHABLE"
# No answer in time, or an error that does not say: the game may have done it, so the key is
# never pressed after it (a toggle would flip back, a door close again).
NO_ANSWER = "NO_ANSWER"
# gRPC codes that mean the request was never carried out.
NOT_RUN_CODES = frozenset({grpc.StatusCode.UNAVAILABLE, grpc.StatusCode.UNIMPLEMENTED, grpc.StatusCode.UNAUTHENTICATED, grpc.StatusCode.PERMISSION_DENIED})

# Refusals after which the button's key is pressed instead: the action could not run, the key may.
# Not RATE_LIMITED (the key would get round the game's limit) nor MAP_INACTIVE (not now: the key
# would do nothing either).
KEY_FALLBACK = frozenset({UNKNOWN_ACTION, FAILED, HOLD_NOT_ALLOWED, FILTERED, UNREACHABLE})

STATUS_TEXT = {
    UNKNOWN_ACTION: "The game does not know this action.",
    MAP_INACTIVE: "Not available right now: take the right seat or mode first.",
    RATE_LIMITED: "Too fast: the game takes one action at a time. Press again in a moment.",
    FAILED: "The game could not do this action.",
    HOLD_NOT_ALLOWED: "This action cannot be held: set the press to TAP.",
    FILTERED: "The game refused this action (Game Telemetry Actions may be off in its options).",
    UNREACHABLE: "The game did not answer.",
    NO_ANSWER: "The game did not answer in time; nothing else was sent. Check in game before pressing again.",
}


def action_name(value: object) -> str | None:
    """A saved action name, or None; raises ValueError for anything else."""
    if value is None:
        return None
    if not isinstance(value, str) or not ACTION_PATTERN.fullmatch(value):
        raise ValueError("Game action is invalid.")
    return value


@dataclass(frozen=True)
class Result:
    status: str
    message: str = ""

    @property
    def ok(self) -> bool:
        return self.status == OK


class ActionsClient(Protocol):
    def list(self) -> list[dict[str, Any]]: ...

    def trigger(self, action: str, hold_ms: int | None) -> Result: ...


class NotSent(Exception):
    """No connection to the game: the request was never sent."""


class GrpcActionsClient:
    """The game's own service, at the telemetry address (127.0.0.1:2942)."""

    def __init__(self, address: Callable[[], str], passphrase: Callable[[], str | None]) -> None:
        self.address = address
        self.passphrase = passphrase

    def _call(self, method: str, request: Any, response: Any, timeout: float = CALL_TIMEOUT) -> Any:
        """Raises NotSent when no connection could be made (the request never left), else RpcError."""
        passphrase = self.passphrase()
        metadata = (("authorization", f"Bearer {passphrase}"),) if passphrase is not None else None
        channel = grpc.insecure_channel(self.address())
        try:
            # Connect first: on Windows a closed port also ends in DEADLINE_EXCEEDED, which after
            # sending would mean "the game may have done it".
            try:
                grpc.channel_ready_future(channel).result(timeout=CALL_TIMEOUT)
            except grpc.FutureTimeoutError as error:
                raise NotSent from error
            call = channel.unary_unary(method, request_serializer=type(request).SerializeToString, response_deserializer=response.FromString)
            return call(request, metadata=metadata, timeout=timeout)
        finally:
            channel.close()

    def list(self) -> list[dict[str, Any]]:
        import sc_telemetry_v1_pb2 as pb

        reply = self._call(LIST_METHOD, pb.ListTriggerableActionsRequest(), pb.ListTriggerableActionsResponse)
        return [
            {"action": item.action_name, "category": item.category, "holdable": bool(item.holdable)}
            for item in list(reply.actions)[:MAX_ACTIONS]
            if ACTION_PATTERN.fullmatch(item.action_name)
        ]

    def trigger(self, action: str, hold_ms: int | None) -> Result:
        import sc_telemetry_v1_pb2 as pb

        request = pb.TriggerGameActionRequest(action_name=action)
        if hold_ms is not None:
            request.hold_ms = hold_ms
        try:
            # A held action may answer only once let go: wait for the hold too.
            reply = self._call(TRIGGER_METHOD, request, pb.TriggerGameActionResponse, CALL_TIMEOUT + (hold_ms or 0) / 1000)
        except NotSent:
            return Result(UNREACHABLE, STATUS_TEXT[UNREACHABLE])
        except grpc.RpcError as error:
            code = error.code() if callable(getattr(error, "code", None)) else None
            status = UNREACHABLE if code in NOT_RUN_CODES else NO_ANSWER
            return Result(status, STATUS_TEXT[status])
        name = pb.TriggerGameActionStatus.Name(reply.status).removeprefix("TRIGGER_GAME_ACTION_STATUS_")
        if name == "UNSPECIFIED":
            name = FAILED
        return Result(name, STATUS_TEXT.get(name, ""))


class GameActions:
    """The list the game allows (read once per connection) and one action per press."""

    def __init__(self, client: ActionsClient) -> None:
        self.client = client
        self.actions: list[dict[str, Any]] | None = None
        self.problem: str | None = None
        self._lock = threading.Lock()

    def refresh(self) -> None:
        """Ask the game for its list (blocking: run it on a thread)."""
        try:
            actions = sorted(self.client.list(), key=lambda item: (item["category"], item["action"]))
        except grpc.RpcError as error:
            with self._lock:
                self.actions = None
                self.problem = (
                    "Turn on Game Telemetry Actions in the game's options (Local Services)."
                    if error.code() in (grpc.StatusCode.PERMISSION_DENIED, grpc.StatusCode.UNIMPLEMENTED, grpc.StatusCode.FAILED_PRECONDITION)
                    else "The game did not give its list of actions."
                )
            return
        except NotSent:
            with self._lock:
                self.actions = None
                self.problem = "The game did not give its list of actions."
            return
        with self._lock:
            self.actions = actions
            self.problem = None if actions else "The game allows no action right now."

    def forget(self) -> None:
        with self._lock:
            self.actions = None
            self.problem = None

    def view(self) -> dict[str, Any]:
        with self._lock:
            return {"actions": self.actions, "problem": self.problem}

    def trigger(self, action: str, hold_ms: int | None) -> Result:
        """One action, once (blocking: run it on a thread)."""
        return self.client.trigger(action, hold_ms)
