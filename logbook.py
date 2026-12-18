"""The LOGBOOK: one entry per game session, read from Star Citizen's Game.log files (read only).

The game keeps each session's log in ``logbackups``, so the logbook fills in with past sessions
too. Only technical lines are read (class names, states, shop requests), never the localized
notification words, except the mission titles the game shows. The log also holds the player's
name, ids, addresses and hardware: none of it is kept. The player's id is used while reading a
log, to tell their own ships apart, and forgotten afterwards.

What the log gives, per session: its game version and times, whether the game was quit (else it
crashed or was closed with Alt+F4), the ships flown and lost, quantum jumps, missions and how they
ended, shop purchases and commodity sales (as requested: a refused one still counts). Mission
rewards in aUEC are not in the log.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any

from mission_log import BACKUP_FOLDER, MissionTracker
from sc_keybinds import BRANCHES

# Bump when the reader learns something new: sessions still in logbackups are read again.
LOGBOOK_VERSION = 2

TIMESTAMP = re.compile(r"^<(\d{4}-\d\d-\d\dT[0-9:.]+Z)>")
BACKUP_NAME = re.compile(r'BackupNameAttachment="\s*([^"]+?)\s*"')
FILE_VERSION = re.compile(r"> FileVersion: (\d+\.\d+\.\d+)")
# The branch the game ran from, in its header: the launcher copies whole branch folders (logbackups
# included) into others, so the folder a log sits in does not say. Only the branch word is kept,
# never the path (it holds the install folder).
EXECUTABLE = re.compile(r"> Executable: .*[\\/](" + "|".join(map(re.escape, BRANCHES)) + r")[\\/]Bin64[\\/]", re.I)
ENVIRONMENT = re.compile(r"\] Environment:\s+(\S+)")
ENVIRONMENT_BRANCHES = {"PUB": "LIVE", "LIVE": "LIVE", "PTU": "PTU", "EPTU": "EPTU", "TECH-PREVIEW": "TECH-PREVIEW"}
CHARACTER = re.compile(r"<AccountLoginCharacterStatus_Character> Character: .*? geid (\d+) .*?state STATE_CURRENT")
RELEASE = re.compile(r"<Vehicle Control Flow> .*?releasing control token for '([^']+)' \[(\d+)\]")
DESTROYED = re.compile(
    r"<Vehicle Destroyed> Vehicle '[^']*' \[(?P<entity>\d+)\] class '(?P<ship>[^']+)' "
    r"\(owner player \[(?P<owner>\d+)\].*?reason \[(?P<reason>[^\]]*)\] level \[\d+\] -> \[(?P<level>\d+)\]"
)
BUY = re.compile(
    r"<CEntityComponentShopUIProvider::SendShopBuyRequest> .*?shopName\[(?P<shop>[^\]]*)\] "
    r".*?client_price\[(?P<price>[\d.]+)\].*?itemName\[(?P<item>[^\]]*)\] quantity\[(?P<quantity>\d+)\]"
)
SELL = re.compile(
    r"<CEntityComponentCommodityUIProvider::SendCommoditySellRequest> .*?shopName\[(?P<shop>[^\]]*)\] "
    r".*?amount\[(?P<amount>[\d.]+)\].*?quantity\[(?P<quantity>\d+)\]"
)
QUANTUM_ARRIVED = "<Quantum Drive Arrived - Arrived at Final Destination>"
JOIN_PU = "<Join PU>"
SYSTEM_QUIT = "<SystemQuit>"
# A vehicle at this level is gone for good (1 is crippled, still there).
DESTROYED_LEVEL = 2
ENTITY_NUMBER = re.compile(r"_\d+$")
MARKUP = re.compile(r"<EM\d>.*?</EM\d>|</?EM\d>", re.S)
# The header comes first; past it, the version lines are never looked for again.
HEADER_LINES = 200


def ship_class(entity: str) -> str:
    """'ANVL_Gladiator_9876543' -> 'ANVL_Gladiator': the entity's class, as telemetry names it."""
    return ENTITY_NUMBER.sub("", entity)


def _title(text: str | None) -> str | None:
    """A mission title without the game's markup ('… <EM4>[25/50 Rep]</EM4>')."""
    if not text:
        return None
    return " ".join(MARKUP.sub("", text).split()) or None


def _number(text: str) -> float:
    value = float(text)
    return int(value) if value.is_integer() else round(value, 2)


class SessionReader:
    """One session's logbook entry, from its Game.log lines fed in order."""

    def __init__(self) -> None:
        self.missions = MissionTracker()
        self.lines = 0
        self.name: str | None = None
        self.version: str | None = None
        self.log_branch: str | None = None  # from the Executable line, else the Environment one
        self.environment: str | None = None
        self.started: str | None = None
        self.last: str | None = None
        self.quit = False
        self.universe = False
        self.quantum = 0
        self.ships: dict[str, None] = {}  # classes flown, in order
        self.flown: set[str] = set()  # entity numbers flown (never kept)
        self.player: str | None = None  # the player's id while reading (never kept)
        self.destroyed: list[tuple[str, str, str, str]] = []  # entity, owner, class, reason
        self.purchases: list[dict[str, Any]] = []
        self.sales: list[dict[str, Any]] = []

    def feed(self, line: str) -> None:
        self.lines += 1
        match = TIMESTAMP.match(line)
        if match:
            self.started = self.started or match.group(1)
            self.last = match.group(1)
        self.missions.feed(line)
        if self.lines <= HEADER_LINES:
            if self.name is None and (found := BACKUP_NAME.search(line)):
                self.name = found.group(1)
            elif self.version is None and (found := FILE_VERSION.search(line)):
                self.version = found.group(1)
            elif self.log_branch is None and "Executable:" in line and (found := EXECUTABLE.search(line)):
                self.log_branch = found.group(1).upper()
            elif self.environment is None and "Environment:" in line and (found := ENVIRONMENT.search(line)):
                self.environment = ENVIRONMENT_BRANCHES.get(found.group(1).upper())
        if "<" not in line:
            return
        if "<Vehicle Control Flow>" in line:
            if found := RELEASE.search(line):
                self.ships.setdefault(ship_class(found.group(1)), None)
                self.flown.add(found.group(2))
        elif QUANTUM_ARRIVED in line:
            self.quantum += 1
        elif "<Vehicle Destroyed>" in line:
            if (found := DESTROYED.search(line)) and int(found.group("level")) >= DESTROYED_LEVEL:
                self.destroyed.append((found.group("entity"), found.group("owner"), found.group("ship"), found.group("reason")))
        elif "SendShopBuyRequest>" in line:
            if found := BUY.search(line):
                self.purchases.append({
                    "shop": found.group("shop"),
                    "item": found.group("item"),
                    "quantity": int(found.group("quantity")),
                    "price": _number(found.group("price")),
                })
        elif "SendCommoditySellRequest>" in line:
            if found := SELL.search(line):
                self.sales.append({
                    "shop": found.group("shop"),
                    "quantity": int(found.group("quantity")),
                    "amount": _number(found.group("amount")),
                })
        elif "<AccountLoginCharacterStatus_Character>" in line:
            if found := CHARACTER.search(line):
                self.player = found.group(1)
        elif JOIN_PU in line:
            self.universe = True
        elif SYSTEM_QUIT in line:
            self.quit = True

    def _lost(self) -> list[dict[str, str]]:
        """Ships destroyed for good that the player flew this session or owns."""
        lost: list[dict[str, str]] = []
        seen: set[str] = set()
        for entity, owner, ship, reason in self.destroyed:
            mine = entity in self.flown or (self.player is not None and owner == self.player)
            if mine and entity not in seen:
                seen.add(entity)
                lost.append({"ship": ship, "reason": reason})
        return lost

    def _missions(self, finished: bool) -> list[dict[str, Any]]:
        """finished: the log is over (in logbackups), so a mission still going was cut short."""
        missions = sorted(self.missions.missions.values(), key=lambda mission: mission.order)
        return [
            {
                "title": _title(mission.title),
                "type": mission.mission_type,
                "organization": mission.organization,
                "definitionId": mission.definition_id,
                "state": "interrupted" if finished and mission.active else mission.state,
                "acceptedAt": mission.accepted_at,
                "endedAt": mission.ended_at,
            }
            for mission in missions
            if mission.accepted or not mission.active  # not one only seen in passing
        ]

    def entry(self, branch: str, name: str | None = None, finished: bool = True) -> dict[str, Any] | None:
        """The logbook entry; None for a log without a single timed line. finished is False for
        the Game.log the game may still be writing: the entry is then marked live."""
        if self.started is None:
            return None
        known = self.log_branch or self.environment
        branch = known or branch
        return {
            "id": f"{branch}/{self.name or name or self.started}",
            "branch": branch,
            "logBranch": known is not None,
            "version": self.version,
            "started": self.started,
            "ended": self.last,
            "quit": self.quit,
            "universe": self.universe,
            "ships": list(self.ships),
            "lost": self._lost(),
            "quantum": self.quantum,
            "missions": self._missions(finished),
            "purchases": self.purchases,
            "sales": self.sales,
            "reader": LOGBOOK_VERSION,
            "live": not finished,
        }


def _minor(version: object) -> str:
    """'4.10.201' -> '4.10': the release a session belongs to."""
    return ".".join(version.split(".")[:2]) if isinstance(version, str) else ""


def backup_name(path: Path) -> str | None:
    """'Game Build(123) 08 Dec 26 (15 08 30).log' -> 'Build(123) 08 Dec 26 (15 08 30)'."""
    stem = path.stem
    return stem[len("Game "):].strip() if stem.startswith("Game Build") else None


def read_session(path: Path, branch: str) -> dict[str, Any] | None:
    """A whole log file's entry, streamed (a log can be hundreds of MB)."""
    reader = SessionReader()
    with path.open("rb") as file:
        for raw in file:
            reader.feed(raw.decode("utf-8", "replace").rstrip("\r\n"))
    return reader.entry(branch, backup_name(path))


# --- the stored logbook ---------------------------------------------------------------------

LOGBOOK_FORMAT = "citizen-telemetry-logbook"
MAX_NOTE = 2000
# While the history is read, the file is saved this often (files read), so a closed app keeps them.
SAVE_EVERY = 25
# The live session is saved at most this often (seconds); it is complete only once in logbackups.
LIVE_SAVE_SECONDS = 30.0


def logbook_path() -> Path:
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    return base / "CitizenTelemetry" / "logbook.json"


def backup_logs(folders: list[Path]) -> list[tuple[str, Path]]:
    """(branch, log) for every past session the game keeps, oldest first."""
    found: list[tuple[float, str, Path]] = []
    for folder in folders:
        for branch in BRANCHES:
            try:
                for path in (folder / branch / BACKUP_FOLDER).glob("Game Build*.log"):
                    found.append((path.stat().st_mtime, branch, path))
            except OSError:
                continue
    return [(branch, path) for _, branch, path in sorted(found)]


class Logbook:
    """The entries and the player's notes, in logbook.json. Thread-safe: the history is read on
    its own thread, the live session on the Game.log watcher's, the notes on the server's."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.lock = threading.Lock()
        self.sessions: dict[str, dict[str, Any]] = {}
        self.notes: dict[str, str] = {}
        self.revision = 0
        self.importing: dict[str, int] | None = None  # {"done", "total"} while the history is read
        self.on_change: Callable[[], None] = lambda: None
        self._live_saved = 0.0
        self._dirty = False  # changed since the last save
        self.live_id: str | None = None  # the session of the Game.log followed now
        self._load()
        # Copies are merged after the logs still on disk are read again (import_backups): those
        # tell which branch each release ran from, for the copies whose files are gone.

    def _load(self) -> None:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        if not isinstance(data, dict) or data.get("format") != LOGBOOK_FORMAT:
            return
        sessions = data.get("sessions")
        if isinstance(sessions, list):
            self.sessions = {entry["id"]: entry for entry in sessions if isinstance(entry, dict) and isinstance(entry.get("id"), str)}
        notes = data.get("notes")
        if isinstance(notes, dict):
            self.notes = {key: value for key, value in notes.items() if isinstance(key, str) and isinstance(value, str)}

    def save(self) -> None:
        with self.lock:
            data = {
                "format": LOGBOOK_FORMAT,
                "version": 1,
                "sessions": sorted(self.sessions.values(), key=lambda entry: entry.get("started") or ""),
                "notes": dict(self.notes),
            }
            self._dirty = False
        self.path.parent.mkdir(parents=True, exist_ok=True)
        partial = self.path.with_name(self.path.name + ".tmp")
        partial.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        os.replace(partial, self.path)

    def save_if_changed(self) -> None:
        if self._dirty:
            self.save()

    def _changed(self) -> None:
        self._dirty = True
        self.revision += 1
        self.on_change()

    def needs(self, entry_id: str) -> bool:
        """Read this past session (again): unknown, read by an older reader, or saved while live."""
        entry = self.sessions.get(entry_id)
        return entry is None or entry.get("reader") != LOGBOOK_VERSION or bool(entry.get("live"))

    def _done_names(self) -> set[str]:
        """The backup names read whole by this reader, whatever branch they were filed under (a
        copy in another branch's logbackups is the same session)."""
        with self.lock:
            return {
                entry_id.split("/", 1)[-1]
                for entry_id, entry in self.sessions.items()
                if entry.get("reader") == LOGBOOK_VERSION and not entry.get("live")
            }

    def merge_copies(self) -> int:
        """One entry per session: copies of a log filed under several branches (the launcher copies
        branch folders) are merged. The entry whose branch was read from its log wins; else the
        branch most logs of that version ran from; else LIVE. Notes follow. Returns copies dropped."""
        with self.lock:
            groups: dict[str, list[str]] = {}
            for entry_id in self.sessions:
                groups.setdefault(entry_id.split("/", 1)[-1], []).append(entry_id)
            copies = [ids for ids in groups.values() if len(ids) > 1]
            if not copies:
                return 0
            ran_from: dict[str, Counter[str]] = {}
            for entry in self.sessions.values():
                if entry.get("logBranch") and isinstance(entry.get("branch"), str):
                    ran_from.setdefault(_minor(entry.get("version")), Counter())[entry["branch"]] += 1

            def rank(entry_id: str) -> tuple[int, int, int]:
                entry = self.sessions[entry_id]
                usual = ran_from.get(_minor(entry.get("version")))
                likely = usual.most_common(1)[0][0] if usual else "LIVE"
                return (
                    1 if entry.get("logBranch") and entry.get("reader") == LOGBOOK_VERSION else 0,
                    1 if entry.get("logBranch") else 0,
                    1 if entry.get("branch") == likely else 0,
                )

            dropped = 0
            for ids in copies:
                keep = max(ids, key=rank)
                texts = [self.notes[entry_id] for entry_id in [keep, *ids] if entry_id in self.notes]
                for entry_id in ids:
                    if entry_id != keep:
                        del self.sessions[entry_id]
                        self.notes.pop(entry_id, None)
                        dropped += 1
                unique = list(dict.fromkeys(texts))
                if unique:
                    self.notes[keep] = "\n\n".join(unique)[:MAX_NOTE]
        self._changed()
        return dropped

    def put(self, entry: dict[str, Any]) -> bool:
        with self.lock:
            if self.sessions.get(entry["id"]) == entry:
                return False
            self.sessions[entry["id"]] = entry
        self._changed()
        return True

    def update_live(self, entry: dict[str, Any] | None) -> None:
        """The session being played (Game.log), saved now and then."""
        if entry is None:
            return
        self.live_id = entry["id"]
        stored = self.sessions.get(entry["id"])
        if stored is not None and not stored.get("live"):
            return  # already read whole from logbackups
        if self.put(entry) and time.monotonic() - self._live_saved >= LIVE_SAVE_SECONDS:
            self._live_saved = time.monotonic()
            try:
                self.save()
            except OSError:
                pass

    def set_note(self, entry_id: str, text: str) -> None:
        text = text.strip()[:MAX_NOTE]
        with self.lock:
            if entry_id not in self.sessions:
                raise KeyError(entry_id)
            if text:
                self.notes[entry_id] = text
            else:
                self.notes.pop(entry_id, None)
        self._changed()
        self.save()

    def import_backups(self, logs: list[tuple[str, Path]], stop: threading.Event | None = None) -> int:
        """Read the past sessions not in the logbook yet; returns how many were read."""
        done = self._done_names()
        todo = [(branch, path) for branch, path in logs if backup_name(path) not in done and self.needs(f"{branch}/{backup_name(path)}")]
        if not todo:
            if self.merge_copies():
                self.save()
            return 0
        read = 0
        self.importing = {"done": 0, "total": len(todo)}
        self.on_change()
        try:
            for branch, path in todo:
                if stop is not None and stop.is_set():
                    break
                try:
                    entry = read_session(path, branch)
                except OSError:
                    entry = None
                if entry is not None:
                    self.put(entry)
                read += 1
                self.importing = {"done": read, "total": len(todo)}
                if read % SAVE_EVERY == 0:
                    self.save()
                    self.on_change()
        finally:
            self.importing = None
            self.merge_copies()
            self._changed()
            try:
                self.save()
            except OSError:
                pass
        return read

    def status(self) -> dict[str, Any]:
        """For the state message: small, so every window and phone knows when to fetch it again."""
        return {"revision": self.revision, "sessions": len(self.sessions), "importing": self.importing}

    def view(self) -> dict[str, Any]:
        """Every entry, newest first, with its note."""
        with self.lock:
            # live: the log followed now (the game may still write it); unclosed: saved while live,
            # but no longer followed and not yet read whole from logbackups.
            sessions = [
                {
                    **entry,
                    "live": bool(entry.get("live")) and entry_id == self.live_id,
                    "unclosed": bool(entry.get("live")) and entry_id != self.live_id,
                    "note": self.notes.get(entry_id, ""),
                }
                for entry_id, entry in self.sessions.items()
            ]
        sessions.sort(key=lambda entry: entry.get("started") or "", reverse=True)
        return {"revision": self.revision, "importing": self.importing, "sessions": sessions}


class LogbookImporter:
    """Reads the history on its own thread at start, then again when a new session begins."""

    def __init__(self, logbook: Logbook, folders: Callable[[], list[Path]]) -> None:
        self.logbook = logbook
        self.folders = folders
        self.stop_event = threading.Event()
        self.wake = threading.Event()
        self.thread = threading.Thread(target=self._run, name="logbook-importer", daemon=True)

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()
        self.wake.set()

    def rescan(self) -> None:
        self.wake.set()

    def _run(self) -> None:
        while not self.stop_event.is_set():
            try:
                self.logbook.import_backups(backup_logs(self.folders()), self.stop_event)
            except Exception:  # a broken log must never stop the app
                pass
            self.wake.wait()
            self.wake.clear()
