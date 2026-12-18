"""Missions read from Star Citizen's Game.log (read only).

The game writes every accepted contract, each objective and the end of each mission in its
log. The notification texts are in the game's language, so missions and objectives are keyed
on the technical lines (ids, states, tags); the texts are only shown.

The game replaces Game.log at each launch and moves the old one to ``logbackups``. A normal
quit abandons every mission, so a new log starts with none. After a crash or Alt+F4 a mission
may carry on in the next session: its title is then looked up in the previous log.

Only mission data is kept: never the player's name, ids, addresses or hardware, which the log
also holds. The log has no mission brief: it comes from the game's own files (mission_texts.py),
looked up by the contract id the log gives.
"""

from __future__ import annotations

import re
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from injuries import InjuryTracker
from sc_keybinds import BRANCHES, game_folders


GUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
ZERO_GUID = "00000000-0000-0000-0000-000000000000"
LOG_NAME = "Game.log"
BACKUP_FOLDER = "logbackups"
# Ended missions kept in the snapshot, newest first, so the card can show how they ended.
MAX_ENDED = 5
# Objectives kept per mission in the snapshot (the newest).
MAX_OBJECTIVES = 6
# A notification text spread over more lines than this is given up.
MAX_NOTIFICATION_LINES = 12
READ_CHUNK = 4 * 1024 * 1024
POLL_SECONDS = 1.0
# Looking for the game on every drive is slow: done once, then again this often while no log is found.
RESCAN_SECONDS = 60.0

TIMESTAMP = re.compile(r"^<(\d{4}-\d\d-\d\dT[0-9:.]+Z)> ?")
ACCEPT = re.compile(rf"SendCommsNotification (?P<tags>\S+) - \[[^\]]*\] - Mission: \[(?P<id>{GUID})\]")
MARKER = re.compile(
    rf"<CLocalMissionPhaseMarker::CreateMarker> .*?missionId \[(?P<id>{GUID})\], "
    r"generator name \[(?P<generator>[^\]]*)\], contract \[(?P<contract>[^\]]*)\], "
    rf"contractDefinitionId\[(?P<definition>{GUID})\], objectiveId \[(?P<objective>[^\]]*)\]"
)
NOTIFICATION_START = '<SHUDEvent_OnNotification> Added notification "'
NOTIFICATION = re.compile(
    rf'Added notification "(?P<text>.*?)" \[\d+\] to queue\..*?MissionId: \[(?P<id>{GUID})\], '
    r"ObjectiveId: \[(?P<objective>[^\]]*)\]",
    re.S,
)
UPSERTED = re.compile(
    rf"<ObjectiveUpserted> .*?mission_id (?P<id>{GUID}) - objective_id (?P<objective>\S+) - "
    r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+) - created \d+ - flags=(?P<flags>\S*)"
)
OBJECTIVE_COMPLETE = re.compile(
    rf"<ObjectiveComplete> .*?mission_id (?P<id>{GUID}) - objective_id (?P<objective>\S+) - "
    r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+)"
)
ACTIVE_OBJECTIVE = re.compile(
    r"<CMissionLogEntry::UpdateActiveObjective> Objective updated id=(?P<objective>[^,\s]+), "
    r"flags=(?P<flags>\S*), hidden=\d, hiddenInUI=(?P<hidden>\d), .*?\[Text=(?P<text>.*?)\] \[Team_"
)
MISSION_ENDED = re.compile(rf"<MissionEnded> .*?mission_id (?P<id>{GUID}) - mission_state MISSION_STATE_(?P<state>[A-Z_]+)")
END_MISSION = re.compile(
    rf"<EndMission> .*?MissionId\[(?P<id>{GUID})\] .*?CompletionType\[(?P<type>\w+)\] Reason\[(?P<reason>[^\]]*)\]"
)
DATABANK_ADD = re.compile(rf"<CObjectiveMarkerComponent::AddToPlayerDataBank> .*?missionId\[(?P<id>{GUID})\]")
SYSTEM_QUIT = "<SystemQuit>"

OBJECTIVE_STATES = {"INPROGRESS": "active", "COMPLETED": "completed", "FAILED": "failed", "WITHDRAWN": "withdrawn"}
# EndMission's CompletionType is the most precise end; MissionEnded comes before or after it.
COMPLETION_TYPES = {"Complete": "completed", "Fail": "failed", "Abandon": "abandoned"}
MISSION_STATES = {"COMPLETED": "completed", "FAILED": "failed"}
PRECISE_ENDS = {"completed", "failed", "abandoned"}
# English notification labels. In another language an objective's second notification is its end.
COMPLETE_LABELS = {"objective complete", "objective completed"}
FAILED_LABELS = {"objective failed"}
NEW_LABELS = {"new objective", "objective updated"}


@dataclass
class Objective:
    id: str
    order: int
    text: str | None = None
    state: str = "active"
    hidden: bool = False
    announced: bool = False  # a notification named it already


@dataclass
class Mission:
    id: str
    order: int
    title: str | None = None
    contract: str | None = None
    definition_id: str | None = None
    mission_type: str | None = None
    organization: str | None = None
    state: str = "active"
    accepted_at: str | None = None
    ended_at: str | None = None
    accepted: bool = False  # this log has its accept lines (else it began in the session before)
    objectives: dict[str, Objective] = field(default_factory=dict)

    @property
    def active(self) -> bool:
        return self.state == "active"


def _clean_text(text: str) -> str:
    """'  Go to Yela\\n: ' -> 'Go to Yela': the game ends notification texts with ': '."""
    text = " ".join(text.split())
    while text.endswith(":"):
        text = text[:-1].rstrip()
    return text


def _split_notification(text: str) -> tuple[str, str]:
    """'Contract Accepted:  Title: ' -> ('contract accepted', 'Title')."""
    label, separator, rest = text.partition(":")
    if not separator:
        return "", _clean_text(text)
    return " ".join(label.split()).lower(), _clean_text(rest)


def _plain_objective_text(text: str) -> str | None:
    """The log's own objective text, if it is not a template ('Go to ~mission(Location)').

    A text ending with ':' ('Ship Health:') is a label for a value the log never gives.
    """
    raw = text.strip()
    if not raw or raw.endswith(":") or "~" in raw or "%" in raw or raw.startswith("<"):
        return None
    return _clean_text(raw)


def _tag_value(tags: list[str], prefix: str) -> str | None:
    values = [tag[len(prefix):] for tag in tags if tag.startswith(prefix) and len(tag) > len(prefix)]
    return min(values, key=len) if values else None


class MissionTracker:
    """Builds the missions from Game.log lines, fed in order."""

    def __init__(self) -> None:
        self.missions: dict[str, Mission] = {}
        self.objective_owner: dict[str, str] = {}
        self.tracked_id: str | None = None
        self.closed = False  # the game quit at the end of this log
        self.injuries = InjuryTracker()  # announced by notifications too (injuries.py)
        self._counter = 0
        self._pending: str | None = None
        self._pending_lines = 0
        self._pending_time: str | None = None

    def _next(self) -> int:
        self._counter += 1
        return self._counter

    def _mission(self, mission_id: str) -> Mission:
        mission = self.missions.get(mission_id)
        if mission is None:
            mission = Mission(mission_id, self._next())
            self.missions[mission_id] = mission
        return mission

    def _objective(self, mission: Mission, objective_id: str) -> Objective:
        objective = mission.objectives.get(objective_id)
        if objective is None:
            objective = Objective(objective_id, self._next())
            mission.objectives[objective_id] = objective
            self.objective_owner[objective_id] = mission.id
        return objective

    def feed(self, line: str) -> None:
        match = TIMESTAMP.match(line)
        time = match.group(1) if match else None
        body = line[match.end():] if match else line
        if self._pending is not None:
            # The rest of a notification whose text spans several lines.
            self._pending += "\n" + body
            self._pending_lines += 1
            if self._notification(self._pending, self._pending_time):
                self._pending = None
            elif self._pending_lines >= MAX_NOTIFICATION_LINES:
                self._pending = None
            return
        if NOTIFICATION_START in body:
            if not self._notification(body, time):
                self._pending = body
                self._pending_lines = 1
                self._pending_time = time
            return
        self._event(body, time)

    def _event(self, body: str, time: str | None) -> None:
        if "<CObjectiveMarkerComponent::AddToPlayerDataBank>" in body:
            if match := DATABANK_ADD.search(body):
                mission_id = match.group("id")
                if mission_id != ZERO_GUID:
                    self._mission(mission_id)
                    self.tracked_id = mission_id
        elif "<ObjectiveUpserted>" in body:
            if match := UPSERTED.search(body):
                self._objective_state(match.group("id"), match.group("objective"), match.group("state"), match.group("flags"))
        elif "<CMissionLogEntry::UpdateActiveObjective>" in body:
            if match := ACTIVE_OBJECTIVE.search(body):
                self._active_objective(match)
        elif "<ObjectiveComplete>" in body:
            if match := OBJECTIVE_COMPLETE.search(body):
                self._objective_state(match.group("id"), match.group("objective"), match.group("state"), None)
        elif "SendCommsNotification " in body and "MissionAccept" in body:
            if match := ACCEPT.search(body):
                mission = self._mission(match.group("id"))
                tags = [tag.lstrip("+") for tag in match.group("tags").split(",")]
                mission.mission_type = mission.mission_type or _tag_value(tags, "Missions.MissionType.")
                mission.organization = mission.organization or _tag_value(tags, "Missions.Organization.")
                if mission.mission_type and "." in mission.mission_type:
                    mission.mission_type = mission.mission_type.split(".")[0]
                mission.accepted_at = mission.accepted_at or time
                mission.accepted = True
        elif "<CLocalMissionPhaseMarker::CreateMarker>" in body:
            if match := MARKER.search(body):
                mission = self._mission(match.group("id"))
                mission.contract = match.group("contract") or mission.contract
                mission.definition_id = match.group("definition").lower()
                mission.accepted_at = mission.accepted_at or time
                mission.accepted = True
                objective_id = match.group("objective")
                if objective_id and mission.active:
                    self._objective(mission, objective_id)
        elif "<MissionEnded>" in body:
            if match := MISSION_ENDED.search(body):
                mission = self._mission(match.group("id"))
                state = MISSION_STATES.get(match.group("state"))
                if state and mission.state not in PRECISE_ENDS:
                    self._end(mission, state, time)
                elif mission.active:
                    self._end(mission, "ended", time)
        elif "<EndMission>" in body:
            if match := END_MISSION.search(body):
                mission = self._mission(match.group("id"))
                self._end(mission, COMPLETION_TYPES.get(match.group("type"), "ended"), time)
        elif SYSTEM_QUIT in body:
            self.closed = True

    def _end(self, mission: Mission, state: str, time: str | None) -> None:
        if state == "ended" and not mission.active:
            return
        mission.state = state
        mission.ended_at = mission.ended_at or time

    def _objective_state(self, mission_id: str, objective_id: str, state: str, flags: str | None) -> None:
        if mission_id == ZERO_GUID or objective_id.startswith("phase_"):
            return  # phase_… objectives are the mission's overall phase, never shown
        mission = self._mission(mission_id)
        objective = self._objective(mission, objective_id)
        objective.state = OBJECTIVE_STATES.get(state, objective.state)
        if flags is not None:
            tokens = set(flags.split("|"))
            objective.hidden = bool(tokens & {"Hidden", "HiddenInUI"})

    def _active_objective(self, match: re.Match[str]) -> None:
        objective_id = match.group("objective")
        mission = self.missions.get(self.objective_owner.get(objective_id, ""))
        if mission is None:
            return  # this line has no mission id: only objectives already seen are updated
        objective = self._objective(mission, objective_id)
        tokens = set(match.group("flags").split("|"))
        objective.hidden = match.group("hidden") == "1" or "Hidden" in tokens
        if objective.text is None:
            objective.text = _plain_objective_text(match.group("text"))

    def _notification(self, text: str, time: str | None) -> bool:
        """Handle a whole notification; False while its text is not complete yet."""
        match = NOTIFICATION.search(text)
        if match is None:
            return False
        mission_id = match.group("id")
        if mission_id == ZERO_GUID:
            self.injuries.notification(match.group("text"), time)
            return True
        mission = self._mission(mission_id)
        label, content = _split_notification(match.group("text"))
        objective_id = match.group("objective").strip()
        if not objective_id:
            if mission.title is None and content:
                mission.title = content
            mission.accepted_at = mission.accepted_at or time
            return True
        objective = self._objective(mission, objective_id)
        if content:
            objective.text = content
        if label in COMPLETE_LABELS:
            objective.state = "completed"
        elif label in FAILED_LABELS:
            objective.state = "failed"
        elif label not in NEW_LABELS and objective.announced:
            objective.state = "completed"
        objective.announced = True
        objective.hidden = False
        return True

    def snapshot(self, texts: dict[str, dict[str, str]] | None = None) -> dict[str, Any]:
        """texts: {contract id: {"title", "description"}} from the game's files, if known."""
        active = sorted((m for m in self.missions.values() if m.active), key=lambda m: m.order)
        ended = sorted(
            (m for m in self.missions.values() if not m.active),
            key=lambda m: (m.ended_at or "", m.order),
            reverse=True,
        )[:MAX_ENDED]
        tracked = self.tracked_id if self.tracked_id in self.missions and self.missions[self.tracked_id].active else None
        return {
            "trackedId": tracked,
            "missions": [self._mission_view(mission, mission.id == tracked, texts) for mission in active + ended],
        }

    @staticmethod
    def _mission_view(mission: Mission, tracked: bool, texts: dict[str, dict[str, str]] | None = None) -> dict[str, Any]:
        shown = sorted(
            (o for o in mission.objectives.values() if o.text and not o.hidden and o.state != "withdrawn"),
            key=lambda o: o.order,
        )
        current = next((o.text for o in reversed(shown) if o.state == "active"), None)
        brief = (texts or {}).get(mission.definition_id or "") or {}
        # The log's title is filled in; the game's own may hold [placeholders], so only as a stand-in.
        title = mission.title or (brief.get("title") if "[" not in brief.get("title", "[") else None)
        return {
            "id": mission.id,
            "title": title,
            "contract": mission.contract,
            "type": mission.mission_type,
            "organization": mission.organization,
            "state": mission.state,
            "tracked": tracked,
            "acceptedAt": mission.accepted_at,
            "endedAt": mission.ended_at,
            "objective": current if mission.active else None,
            "objectives": [{"text": o.text, "state": o.state} for o in shown[-MAX_OBJECTIVES:]],
            "description": brief.get("description"),
            "definitionId": mission.definition_id,
        }


# --- the mission the game says is tracked (telemetry, PTU 13359551 and later) ------------------

TRACKED_CONTRACT = "actor.state.tracked_contract.details."


def _text(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def _count(value: Any) -> int | None:
    """A whole number from the stream (int64 values arrive as text), else None."""
    if isinstance(value, bool):
        return None
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value)
    return value if isinstance(value, int) and value >= 0 else None


def tracked_contract(values: dict[str, Any]) -> dict[str, Any] | None:
    """The contract the game says the player tracks, from the telemetry values; None when the game
    sends none (LIVE 13220821 has no such field) or it is empty."""
    def get(key: str) -> Any:
        return values.get(TRACKED_CONTRACT + key)

    contract_id, title = _text(get("contract_id")), _text(get("title"))
    if contract_id is None and title is None:
        return None
    ends = _count(get("ends_at_unix_ms"))
    ends_at = None
    if ends:
        try:
            ends_at = datetime.fromtimestamp(ends / 1000, timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        except (OverflowError, OSError, ValueError):
            ends_at = None
    done, total = _count(get("objectives_completed")), _count(get("objectives_total"))
    return {
        "id": contract_id,
        "title": title,
        "giver": _text(get("giver_name")),
        "objective": _text(get("current_objective.text")),
        "progress": {"done": min(done or 0, total), "total": total} if total else None,
        "endsAt": ends_at,
    }


def with_tracked_contract(snapshot: dict[str, Any], values: dict[str, Any]) -> dict[str, Any]:
    """The Game.log snapshot with the game's own tracked contract: that mission becomes the tracked
    one (instead of the log's guess), with its current objective, progress and end time. A contract
    the log does not know is shown from the telemetry alone. Without one, the snapshot as it is."""
    contract = tracked_contract(values)
    if contract is None:
        return snapshot
    missions = [dict(mission) for mission in snapshot.get("missions", [])]
    by_id = next((m for m in missions if contract["id"] and contract["id"] in (m.get("id"), m.get("definitionId"))), None)
    if by_id is not None and by_id.get("state") != "active":
        return snapshot  # the log saw it end: the stream may lag behind
    active = [m for m in missions if m.get("state") == "active"]
    match = by_id or next(
        (m for m in active if contract["title"] and (m.get("title") or "").casefold() == contract["title"].casefold()),
        None,
    )
    if match is None:
        match = {
            "id": f"tracked-{contract['id'] or 'contract'}", "title": contract["title"], "contract": None, "type": None,
            "organization": None, "state": "active", "tracked": True, "acceptedAt": None, "endedAt": None,
            "objective": None, "objectives": [], "description": None, "definitionId": None,
        }
        missions.insert(len(active), match)
    for mission in missions:
        mission["tracked"] = mission is match
    match["title"] = match.get("title") or contract["title"]
    if contract["objective"]:
        match["objective"] = contract["objective"]
        if not match.get("objectives"):
            match["objectives"] = [{"text": contract["objective"], "state": "active"}]
    match["giver"] = contract["giver"]
    match["progress"] = contract["progress"]
    match["endsAt"] = contract["endsAt"]
    return {**snapshot, "available": True, "trackedId": match["id"], "trackedBy": "game", "missions": missions}


def find_game_logs(folders: list[Path] | None = None) -> dict[str, Path]:
    """{branch: Game.log} for each installed branch that has a log."""
    logs: dict[str, Path] = {}
    for folder in game_folders() if folders is None else folders:
        for branch in BRANCHES:
            path = folder / branch / LOG_NAME
            try:
                if branch not in logs and path.is_file():
                    logs[branch] = path
            except OSError:
                continue
    return logs


def newest_game_log(folders: list[Path] | None = None) -> tuple[str, Path] | None:
    """The branch whose log changed last: the one being played, or played last."""
    best: tuple[float, str, Path] | None = None
    for branch, path in find_game_logs(folders).items():
        try:
            modified = path.stat().st_mtime
        except OSError:
            continue
        if best is None or modified > best[0]:
            best = (modified, branch, path)
    return None if best is None else (best[1], best[2])


def previous_log(log: Path) -> Path | None:
    """The log of the session before: the newest file in logbackups."""
    try:
        backups = [path for path in (log.parent / BACKUP_FOLDER).glob("*.log") if path.is_file()]
        return max(backups, key=lambda path: path.stat().st_mtime) if backups else None
    except OSError:
        return None


def read_log(path: Path) -> MissionTracker:
    tracker = MissionTracker()
    with path.open("rb") as file:
        for raw in file:
            tracker.feed(raw.decode("utf-8", "replace").rstrip("\r\n"))
    return tracker


class GameLogReader:
    """Follows the newest Game.log; each poll() reads what the game wrote since the last one."""

    def __init__(
        self,
        folders: list[Path] | None = None,
        scan: Callable[[], list[Path]] = game_folders,
        texts: Callable[[Path], dict[str, dict[str, str]] | None] | None = None,
        session: Callable[[], Any] | None = None,
    ) -> None:
        self.folders = folders
        # Makes a reader fed the same lines (the LOGBOOK's SessionReader), new for each log.
        self._new_session = session
        self.session: Any = None
        self.logs_seen = 0  # counts the logs followed, so a new session can be noticed
        # Mission briefs for a branch folder, or None while they are not ready (never waits).
        self.texts = texts
        self._scan = scan
        self._scanned: list[Path] | None = None
        self._scanned_at = 0.0
        self.branch: str | None = None
        self.path: Path | None = None
        self.tracker = MissionTracker()
        self._offset = 0
        self._first_line: bytes | None = None
        self._rest = b""
        self._previous: MissionTracker | None = None
        self._looked_up: set[str] = set()

    def _start_over(self, branch: str | None, path: Path | None) -> None:
        self.branch = branch
        self.path = path
        self.tracker = MissionTracker()
        self._offset = 0
        self._first_line = None
        self._rest = b""
        self._previous = None
        self._looked_up = set()
        self.session = self._new_session() if self._new_session is not None and path is not None else None
        self.logs_seen += 1

    def rescan(self) -> None:
        """Look for the game again at the next poll (the player picked another folder)."""
        self._scanned = None

    def _game_folders(self) -> list[Path]:
        if self.folders is not None:
            return self.folders
        now = time.monotonic()
        if self._scanned is None or (self.path is None and now - self._scanned_at >= RESCAN_SECONDS):
            self._scanned = self._scan()
            self._scanned_at = now
        return self._scanned

    def poll(self) -> None:
        found = newest_game_log(self._game_folders())
        if found is None:
            if self.path is not None:
                self._start_over(None, None)
            return
        branch, path = found
        try:
            with path.open("rb") as file:
                head = file.read(512)
                first_line = head.split(b"\n", 1)[0] if b"\n" in head else None
                size = file.seek(0, 2)
                replaced = (
                    path != self.path
                    or size < self._offset
                    or (first_line is not None and self._first_line is not None and first_line != self._first_line)
                )
                if replaced:
                    self._start_over(branch, path)
                if self._first_line is None:
                    self._first_line = first_line
                file.seek(self._offset)
                while chunk := file.read(READ_CHUNK):
                    self._offset += len(chunk)
                    lines = (self._rest + chunk).split(b"\n")
                    self._rest = lines.pop()
                    for raw in lines:
                        line = raw.decode("utf-8", "replace").rstrip("\r")
                        self.tracker.feed(line)
                        if self.session is not None:
                            self.session.feed(line)
        except OSError:
            return
        self._recover_titles()

    def _recover_titles(self) -> None:
        """A mission without a title began in the session before (crash or Alt+F4): look there."""
        missing = [
            m for m in self.tracker.missions.values()
            if m.title is None and not m.accepted and m.id not in self._looked_up
        ]
        if not missing or self.path is None:
            return
        if self._previous is None:
            previous = previous_log(self.path)
            try:
                self._previous = read_log(previous) if previous is not None else MissionTracker()
            except OSError:
                self._previous = MissionTracker()
        for mission in missing:
            self._looked_up.add(mission.id)
            old = self._previous.missions.get(mission.id)
            if old is None:
                continue
            mission.title = mission.title or old.title
            mission.contract = mission.contract or old.contract
            mission.definition_id = mission.definition_id or old.definition_id
            mission.mission_type = mission.mission_type or old.mission_type
            mission.organization = mission.organization or old.organization
            mission.accepted_at = mission.accepted_at or old.accepted_at
            for objective_id, objective in old.objectives.items():
                if objective_id in mission.objectives and mission.objectives[objective_id].text is None:
                    mission.objectives[objective_id].text = objective.text

    def injuries(self) -> list[dict[str, Any]]:
        """The injuries this log announced; none once the game quit."""
        return [] if self.tracker.closed else self.tracker.injuries.snapshot()

    def snapshot(self) -> dict[str, Any]:
        texts = None
        # The briefs are read only once a mission needs them: the first read takes a while.
        if self.texts is not None and self.path is not None and any(m.definition_id for m in self.tracker.missions.values()):
            texts = self.texts(self.path.parent)
        return {
            "available": self.path is not None,
            "branch": self.branch,
            "gameClosed": self.tracker.closed,
            **self.tracker.snapshot(texts),
        }


class GameLogWatcher:
    """Polls the reader on a thread and hands each new snapshot to on_change."""

    def __init__(
        self,
        reader: GameLogReader,
        on_change: Callable[[dict[str, Any]], None],
        interval: float = POLL_SECONDS,
        after_poll: Callable[[GameLogReader], None] | None = None,
    ) -> None:
        self.reader = reader
        self.on_change = on_change
        # Run on this thread after each poll (the LOGBOOK's live session), never at the same time.
        self.after_poll = after_poll
        self.interval = interval
        self.stop_event = threading.Event()
        self.thread = threading.Thread(target=self._run, name="game-log-watcher", daemon=True)
        self._last: dict[str, Any] | None = None

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()

    def _run(self) -> None:
        while not self.stop_event.is_set():
            try:
                self.reader.poll()
                if self.after_poll is not None:
                    self.after_poll(self.reader)
                snapshot = self.reader.snapshot()
                if snapshot != self._last:
                    self._last = snapshot
                    self.on_change(snapshot)
            except Exception:  # a broken log line must never stop the app
                pass
            self.stop_event.wait(self.interval)
