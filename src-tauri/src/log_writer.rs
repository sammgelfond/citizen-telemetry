//! START LOG: the telemetry written to `logs/telemetry-….jsonl`, one line per frame with what changed.

use std::{
    fs::{self, File},
    io::{self, Write},
    path::{Path, PathBuf},
};

use chrono::{Local, SecondsFormat};
use serde_json::{Map, Value, json};

use crate::frame::Values;

#[derive(Default)]
pub struct LogWriter {
    active: Option<(File, String)>,
    /// The last line's values; empty at the start, so the first line holds every value.
    last: Values,
    status: Option<String>,
}

fn folder(settings: &Path) -> PathBuf {
    settings.join("logs")
}

/// What changed since the frame before; null for a value that is gone.
fn changes(now: &Values, before: &Values) -> Map<String, Value> {
    let gone = before.keys().filter(|path| !now.contains_key(*path)).map(|path| (path.clone(), Value::Null));
    let changed = now.iter().filter(|(path, value)| before.get(*path) != Some(value));
    changed.map(|(path, value)| (path.clone(), value.clone())).chain(gone).collect()
}

impl LogWriter {
    pub fn is_active(&self) -> bool {
        self.active.is_some()
    }

    pub fn status(&self) -> &str {
        self.status.as_deref().unwrap_or("LOG INACTIVE")
    }

    pub fn start(&mut self, settings: &Path) {
        self.status = Some(if self.is_active() {
            "LOG IS ALREADY ACTIVE".into()
        } else {
            match self.open(settings) {
                Ok(name) => format!("LOG ACTIVE: {name}"),
                Err(problem) => format!("LOG ERROR: {problem}"),
            }
        });
    }

    fn open(&mut self, settings: &Path) -> io::Result<String> {
        let folder = folder(settings);
        fs::create_dir_all(&folder)?;
        let name = format!("telemetry-{}.jsonl", Local::now().format("%Y%m%d-%H%M%S-%6f"));
        self.active = Some((File::create_new(folder.join(&name))?, name.clone()));
        self.last.clear();
        Ok(name)
    }

    pub fn stop(&mut self) {
        self.status = Some(match self.active.take() {
            Some((_, name)) => format!("LOG STOPPED: {name}"),
            None => "LOG IS ALREADY STOPPED".into(),
        });
    }

    pub fn record(&mut self, values: &Values) {
        let Some((file, name)) = &mut self.active else { return };
        let changes = changes(values, &self.last);
        if changes.is_empty() {
            return;
        }
        let time = Local::now().to_rfc3339_opts(SecondsFormat::Millis, false);
        let line = format!("{}\n", json!({"timestamp": time, "changes": changes}));
        if let Err(problem) = file.write_all(line.as_bytes()) {
            self.status = Some(format!("LOG WRITE ERROR: {problem} · {name}"));
            self.active = None;
            return;
        }
        self.last.clone_from(values);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_log_holds_every_value_then_the_changes() {
        let settings = crate::settings::test_folder();
        let values = |value: Value| value.as_object().unwrap().clone();
        let mut log = LogWriter::default();
        log.record(&values(json!({"a": 1})));
        assert_eq!(log.status(), "LOG INACTIVE");
        log.start(&settings);
        log.start(&settings);
        assert_eq!(log.status(), "LOG IS ALREADY ACTIVE");
        for frame in [json!({"a": 1, "b": "é"}), json!({"a": 1, "b": "é"}), json!({"a": 2})] {
            log.record(&values(frame));
        }
        log.stop();
        assert!(log.status().starts_with("LOG STOPPED: telemetry-") && !log.is_active());
        let path = fs::read_dir(folder(&settings)).unwrap().next().unwrap().unwrap().path();
        let text = fs::read_to_string(path).unwrap();
        let lines: Vec<Value> = text.lines().map(|line| serde_json::from_str(line).unwrap()).collect();
        assert_eq!(lines.len(), 2, "an unchanged frame writes nothing");
        assert_eq!(lines[0]["changes"], json!({"a": 1, "b": "é"}));
        assert_eq!(lines[1]["changes"], json!({"a": 2, "b": null}));
        fs::remove_dir_all(settings).unwrap();
    }
}
