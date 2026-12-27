//! Follows Star Citizen's Game.log (read only): the missions, the injuries and the session being played.
//!
//! The game replaces Game.log at each launch and moves the old one to `logbackups`. A normal quit abandons
//! every mission, so a new log starts with none. After a crash or Alt+F4 a mission may carry on in the next
//! session: its title is then looked up in the previous log.

use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{atomic::Ordering, mpsc},
    thread,
    time::{Duration, Instant, SystemTime},
};

use serde_json::{Value, json};

use crate::{
    game::{self, BRANCHES},
    injuries::Injury,
    logbook::{self, SessionReader},
    missions::{Briefs, MissionTracker},
    rewards,
    server::Shared,
};

const POLL: Duration = Duration::from_secs(1);
/// Looking for the game on every drive is slow: done once, then again this often while no log is found.
const RESCAN: Duration = Duration::from_secs(60);
const READ_BUFFER: usize = 256 * 1024;

pub fn backups(branch: &Path) -> PathBuf {
    branch.join("logbackups")
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).ok().filter(fs::Metadata::is_file)?.modified().ok()
}

/// The branch whose log changed last: the one being played, or played last.
fn newest_log(folders: &[PathBuf]) -> Option<(&'static str, PathBuf)> {
    let mut best: Option<(SystemTime, &str, PathBuf)> = None;
    for branch in BRANCHES {
        let logs = folders.iter().map(|folder| folder.join(branch).join("Game.log"));
        let Some((time, log)) = logs.into_iter().find_map(|log| Some((modified(&log)?, log))) else { continue };
        if best.as_ref().is_none_or(|(newest, ..)| time > *newest) {
            best = Some((time, branch, log));
        }
    }
    best.map(|(_, branch, log)| (branch, log))
}

/// The log of the session before: the newest file in logbackups.
fn previous_log(log: &Path) -> Option<PathBuf> {
    let files = fs::read_dir(backups(log.parent()?)).ok()?.flatten().map(|entry| entry.path());
    let logs = files.filter(|path| path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("log")));
    logs.filter_map(|path| Some((modified(&path)?, path))).max().map(|(_, path)| path)
}

/// Each whole line from here on; what follows the last one stays in `rest`. `offset` counts the bytes read.
fn feed_lines(file: impl Read, offset: &mut u64, rest: &mut Vec<u8>, mut feed: impl FnMut(&str)) -> io::Result<()> {
    let mut file = BufReader::with_capacity(READ_BUFFER, file);
    loop {
        let before = rest.len();
        let result = file.read_until(b'\n', rest);
        *offset += (rest.len() - before) as u64;
        if result? == 0 || !rest.ends_with(b"\n") {
            return Ok(());
        }
        feed(String::from_utf8_lossy(rest).trim_end_matches(['\r', '\n']));
        rest.clear();
    }
}

/// A finished log, whole (it can be hundreds of MB).
pub fn read_lines(path: &Path, mut feed: impl FnMut(&str)) -> io::Result<()> {
    let mut rest = Vec::new();
    feed_lines(File::open(path)?, &mut 0, &mut rest, &mut feed)?;
    if !rest.is_empty() {
        feed(String::from_utf8_lossy(&rest).trim_end_matches('\r'));
    }
    Ok(())
}

/// What one log said so far.
#[derive(Default)]
struct Followed {
    branch: &'static str,
    path: PathBuf,
    tracker: MissionTracker,
    session: SessionReader,
    offset: u64,
    first_line: Option<Vec<u8>>,
    rest: Vec<u8>,
    previous: Option<MissionTracker>,
    looked_up: HashSet<String>,
}

impl Followed {
    /// Read what the game wrote since the last time; true when it is another log.
    fn read(&mut self, branch: &'static str, path: &Path) -> io::Result<bool> {
        let mut file = File::open(path)?;
        let mut head = Vec::new();
        file.by_ref().take(512).read_to_end(&mut head)?;
        let first_line = head.iter().position(|byte| *byte == b'\n').map(|end| head[..end].to_vec());
        let size = file.seek(SeekFrom::End(0))?;
        let another = first_line.is_some() && self.first_line.is_some() && first_line != self.first_line;
        let replaced = path != self.path || size < self.offset || another;
        if replaced {
            *self = Self { branch, path: path.into(), ..Self::default() };
        }
        if self.first_line.is_none() {
            self.first_line = first_line;
        }
        file.seek(SeekFrom::Start(self.offset))?;
        let (tracker, session) = (&mut self.tracker, &mut self.session);
        feed_lines(file, &mut self.offset, &mut self.rest, |line| {
            tracker.feed(line);
            session.feed(line);
        })?;
        self.recover_titles();
        Ok(replaced)
    }

    fn recover_titles(&mut self) {
        let mut missing = self.tracker.untitled(&self.looked_up).peekable();
        if missing.peek().is_none() {
            return;
        }
        let previous = self.previous.get_or_insert_with(|| {
            let mut tracker = MissionTracker::default();
            if let Some(log) = previous_log(&self.path) {
                // Read as far as it goes: a title less is all that is lost.
                let _ = read_lines(&log, |line| tracker.feed(line));
            }
            tracker
        });
        let mut found = Vec::new();
        for mission in missing {
            if let Some(old) = previous.find(&mission.id) {
                mission.complete_from(old);
            }
            found.push(mission.id.clone());
        }
        self.looked_up.extend(found);
    }
}

/// Follows the newest Game.log; each poll() reads what the game wrote since the last one.
struct Reader<Scan> {
    scan: Scan,
    folders: Option<(Instant, Vec<PathBuf>)>,
    log: Option<Followed>,
}

/// What a poll found.
#[derive(Debug, PartialEq)]
enum News {
    Nothing,
    /// The same log goes on.
    More,
    /// Another log, or none any more.
    Another,
}

impl<Scan: Fn() -> Vec<PathBuf>> Reader<Scan> {
    fn new(scan: Scan) -> Self {
        Self { scan, folders: None, log: None }
    }

    fn poll(&mut self) -> News {
        let stale = |(at, _): &(Instant, _)| self.log.is_none() && at.elapsed() >= RESCAN;
        if self.folders.as_ref().is_none_or(stale) {
            self.folders = Some((Instant::now(), (self.scan)()));
        }
        let folders = self.folders.as_ref().map_or(&[][..], |(_, folders)| folders);
        let Some((branch, path)) = newest_log(folders) else {
            return if self.log.take().is_some() { News::Another } else { News::Nothing };
        };
        let log = self.log.get_or_insert_default();
        let offset = log.offset;
        match log.read(branch, &path) {
            Ok(true) => News::Another,
            Ok(false) if log.offset != offset => News::More,
            // A log that cannot be read now: try again at the next poll.
            _ => News::Nothing,
        }
    }

    /// The branch followed, and whether a mission has a contract to look up in the game's files.
    fn branch(&self) -> Option<(&Path, bool)> {
        let log = self.log.as_ref()?;
        Some((log.path.parent()?, log.tracker.has_contracts()))
    }

    fn missions(&self, briefs: Option<&Briefs>) -> Value {
        let Some(log) = self.log.as_ref().filter(|log| !log.branch.is_empty()) else { return crate::missions::none() };
        let (tracked, missions) = log.tracker.snapshot(briefs);
        json!({
            "available": true,
            "branch": log.branch,
            "gameClosed": log.tracker.closed,
            "trackedId": tracked,
            "missions": missions,
        })
    }

    /// None once the game quit.
    fn injuries(&self) -> Vec<Injury> {
        let log = self.log.as_ref().filter(|log| !log.tracker.closed);
        log.map(|log| log.tracker.injuries.snapshot()).unwrap_or_default()
    }

    /// The branch and the missions, for SCMDB.
    fn followed(&self) -> Option<(&str, &MissionTracker)> {
        let log = self.log.as_ref().filter(|log| !log.branch.is_empty())?;
        Some((log.session.branch().unwrap_or(log.branch), &log.tracker))
    }

    /// The session being played, for the LOGBOOK.
    fn session(&self) -> Option<Value> {
        self.log.as_ref().and_then(|log| log.session.entry(log.branch, None, false))
    }
}

/// Follow Game.log, and read the past sessions into the LOGBOOK, each on its own thread.
pub fn start(app: &Shared) {
    let (wake, woken) = mpsc::channel::<()>();
    let importer = app.clone();
    thread::spawn(move || {
        loop {
            importer.logbook.import(&logbook::past_logs(&game::folders(&importer.folder)));
            if woken.recv().is_err() {
                return;
            }
            while woken.try_recv().is_ok() {}
        }
    });
    let app = app.clone();
    thread::spawn(move || {
        let mut reader = Reader::new(|| game::folders(&app.folder));
        let mut tables_read = 0;
        loop {
            if app.game_moved.swap(false, Ordering::Relaxed) {
                reader.folders = None;
            }
            let news = reader.poll();
            if news == News::Another {
                let _ = wake.send(()); // the session before is in logbackups now
            }
            if news != News::Nothing {
                app.scmdb.follow(reader.followed(), news == News::Another);
            }
            let revision = app.tables.revision.load(Ordering::Acquire);
            if news != News::Nothing || revision != tables_read {
                tables_read = revision;
                let branch = reader.branch();
                // The first reading takes a while: only once a mission needs it.
                let tables = branch.filter(|(_, needed)| *needed).and_then(|(branch, _)| app.tables.get(branch));
                let mut missions = reader.missions(tables.as_ref().map(|tables| &tables.briefs));
                let (branch, injuries) = (branch.map(|(branch, _)| branch.to_owned()), reader.injuries());
                // First: a blueprint just received is no longer one to get.
                let session = reader.session();
                let blueprints = session.as_ref().and_then(|entry| entry["blueprints"].as_array().cloned()).unwrap_or_default();
                if let Some(entry) = session {
                    app.logbook.update_live(entry);
                    app.logbook.follow_trades(|| app.place());
                }
                if let Some((branch, _)) = reader.followed() {
                    let mut received = app.logbook.received(branch);
                    crate::crafting::add_imported(&mut received, branch, &app.imported_blueprints());
                    if let Some(tables) = &tables {
                        rewards::add_to_missions(&mut missions, &tables.sources, &received);
                        rewards::add_gifts(&mut missions, &tables.gifts);
                    }
                    rewards::add_received(&mut missions, &blueprints, &received, &app.wanted_blueprints());
                }
                app.follow_log(branch, missions, injuries);
            }
            thread::sleep(POLL);
        }
    });
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;
    use crate::settings;

    const MISSION: &str = "11111111-1111-1111-1111-111111111111";
    const OBJECTIVE: &str = "aaaaaaaa-0000-0000-0000-000000000001";

    fn at(second: u8, text: &str) -> String {
        format!("<2030-01-01T10:00:{second:02}.000Z> [Notice] {text}\r\n")
    }

    fn notify(second: u8, text: &str, objective: &str) -> String {
        let start = "<SHUDEvent_OnNotification> Added notification";
        at(second, &format!("{start} \"{text}: \" [3] to queue. New queue size: 1, MissionId: [{MISSION}], ObjectiveId: [{objective}] [T]"))
    }

    fn accepted() -> String {
        let accept = "SendCommsNotification +Missions.MissionType.WaveAttack,+Missions.CommsNotifications.MissionAccept";
        at(1, &format!("{accept} - [c] - Mission: [{MISSION}], Player: TestPilot[1] [T]"))
            + &notify(2, "Contract Accepted:  Practice Run", "")
            + &notify(3, "New Objective: Fly to the test area", OBJECTIVE)
    }

    fn write(path: &Path, text: &str, age: u64) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
        let time = SystemTime::now() - Duration::from_secs(age);
        File::options().write(true).open(path).unwrap().set_modified(time).unwrap();
    }

    fn append(path: &Path, text: &str) {
        File::options().append(true).open(path).unwrap().write_all(text.as_bytes()).unwrap();
    }

    fn titles(missions: &Value) -> Vec<&str> {
        missions["missions"].as_array().unwrap().iter().map(|mission| mission["title"].as_str().unwrap_or("?")).collect()
    }

    #[test]
    fn the_log_then_only_what_was_added_then_a_new_one() {
        let game = settings::test_folder();
        let scans = std::cell::Cell::new(0);
        let mut reader = Reader::new(|| {
            scans.set(scans.get() + 1);
            vec![game.clone()]
        });
        assert_eq!(reader.poll(), News::Nothing);
        assert_eq!(reader.missions(None), crate::missions::none());
        reader.folders = None;

        let log = game.join("LIVE/Game.log");
        let text = at(0, "Log started, first session") + &accepted();
        let (first, second) = text.split_at(text.len() - 40);
        write(&log, first, 0);
        assert_eq!(reader.poll(), News::Another);
        assert_eq!(reader.missions(None)["branch"], "LIVE");
        assert_eq!(reader.missions(None)["missions"][0]["objective"], Value::Null, "its line is still being written");
        assert_eq!(reader.poll(), News::Nothing);
        append(&log, second);
        assert_eq!(reader.poll(), News::More);
        assert_eq!(titles(&reader.missions(None)), ["Practice Run"]);
        assert_eq!(reader.missions(None)["missions"][0]["objective"], "Fly to the test area");
        assert_eq!(reader.session().unwrap()["missions"][0]["state"], "active");

        write(&log, &(at(0, "Log started, second session, a longer first line") + &"x\r\n".repeat(900)), 0);
        assert_eq!(reader.poll(), News::Another);
        assert_eq!(reader.missions(None)["missions"], json!([]));
        assert_eq!(scans.get(), 2, "the drives are not searched at every poll");

        fs::remove_file(&log).unwrap();
        assert_eq!(reader.poll(), News::Another);
        assert_eq!(reader.missions(None)["available"], false);
        fs::remove_dir_all(game).unwrap();
    }

    #[test]
    fn a_mission_carried_over_after_a_crash_finds_its_title() {
        let game = settings::test_folder();
        let before = game.join("LIVE/logbackups");
        write(&before.join("Game Build(1) older.log"), &at(0, "older"), 100);
        write(&before.join("Game Build(1) newer.log"), &accepted(), 50);
        let upsert = format!(
            "<ObjectiveUpserted> push message for: mission_id {MISSION} - objective_id {OBJECTIVE} - \
             state MISSION_OBJECTIVE_STATE_INPROGRESS - created 0 - flags=ShowInLog| [T]"
        );
        write(&game.join("LIVE/Game.log"), &(at(0, "now") + &at(4, &upsert)), 0);
        let mut reader = Reader::new(|| vec![game.clone()]);
        reader.poll();
        let mission = &reader.missions(None)["missions"][0];
        assert_eq!((&mission["title"], &mission["type"]), (&json!("Practice Run"), &json!("WaveAttack")));
        assert_eq!(mission["objective"], "Fly to the test area");
        fs::remove_dir_all(game).unwrap();
    }

    #[test]
    fn the_branch_played_last_and_no_injury_once_the_game_quit() {
        let game = settings::test_folder();
        write(&game.join("LIVE/Game.log"), &at(0, "live"), 100);
        let hurt = notify(1, "Minor Injury Detected - Left arm - Tier 3 Treatment Required", "")
            .replace(MISSION, "00000000-0000-0000-0000-000000000000");
        let log = game.join("PTU/Game.log");
        write(&log, &hurt, 0);
        let mut reader = Reader::new(|| vec![game.clone()]);
        reader.poll();
        assert_eq!(reader.missions(None)["branch"], "PTU");
        assert_eq!(reader.injuries().len(), 1);
        append(&log, &at(9, "<SystemQuit> CSystem::Quit invoked"));
        reader.poll();
        assert!(reader.injuries().is_empty());
        assert_eq!(reader.missions(None)["gameClosed"], true);
        fs::remove_dir_all(game).unwrap();
    }
}
