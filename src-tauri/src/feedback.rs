//! The FEEDBACK window: a bug or an idea, sent to our Cloudflare Worker (`feedback/`), which makes a GitHub issue of
//! it. The player sees the very text that leaves the PC first: `preview` cleans it, and `send` cleans it again.

use std::{env, time::Duration};

use axum::{Json, Router, http::StatusCode, routing::post};
use serde_json::{Value, json};

use crate::{
    app_log::{self, say},
    diagnostics, http_get,
    server::{Body, Failure},
};

/// Every installed copy has this address: it can never change.
const API_URL: &str = "https://feedback.citizen-telemetry.workers.dev/v1/feedback";
/// Tests and tools only: `node feedback/local.mjs`, on this PC, never anything else.
const TEST_API: &str = "CT_FEEDBACK_API";
const ISSUES: &str = "https://github.com/sammgelfond/citizen-telemetry/issues/";
/// The same limits as the Worker's (`feedback/src/message.mjs`).
const MIN_TEXT: usize = 10;
const MAX_TEXT: usize = 4000;
const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_ANSWER: u64 = 16 * 1024;

pub fn routes() -> Router<crate::server::Shared> {
    Router::new().route("/api/feedback/preview", post(preview)).route("/api/feedback", post(send))
}

/// What is sent, and nothing else.
fn message(body: &Value) -> Result<Value, String> {
    let kind = body["kind"].as_str().filter(|kind| matches!(*kind, "bug" | "idea")).ok_or("'kind' must be bug or idea.")?;
    let text = body["text"].as_str().ok_or("'text' must be a text.")?.replace("\r\n", "\n");
    let text: String = text.chars().filter(|letter| !letter.is_control() || matches!(letter, '\n' | '\t')).collect();
    // Before cleaning: a text far too long is not worth it.
    if text.chars().count() > 2 * MAX_TEXT {
        return Err(format!("Your message is too long: {MAX_TEXT} characters at most."));
    }
    let text = diagnostics::clean(text.trim());
    match text.chars().count() {
        length if length < MIN_TEXT => Err(format!("Write a little more: {MIN_TEXT} characters at least.")),
        length if length > MAX_TEXT => Err(format!("Your message is too long: {MAX_TEXT} characters at most.")),
        _ => Ok(json!({"kind": kind, "text": text, "app": app_log::version(), "windows": diagnostics::windows_version()})),
    }
}

/// The Worker's answer, for the player.
fn result(status: u16, answer: &Value) -> Result<Value, Failure> {
    let failed = |status, text: &str| Err(Failure(status, text.into()));
    match status {
        201 => {
            let url = answer["url"].as_str().filter(|url| url.starts_with(ISSUES));
            Ok(json!({"number": answer["number"].as_u64(), "url": url}))
        }
        429 => failed(StatusCode::TOO_MANY_REQUESTS, "Too many messages were sent today. Try again tomorrow, or use GitHub."),
        _ => failed(StatusCode::BAD_GATEWAY, "Your message could not be sent. Try again later, or use GitHub."),
    }
}

fn deliver(url: &str, message: &Value) -> Result<Value, Failure> {
    let sent = http_get::post_json(url, message, TIMEOUT, MAX_ANSWER);
    // Never the message itself: the log goes into bug reports.
    match &sent {
        Ok((201, _)) => say!("Feedback sent."),
        Ok((status, _)) => say!("Feedback was not sent: the server answered {status}."),
        Err(problem) => say!("Feedback was not sent: {problem}"),
    }
    let (status, answer) = sent.unwrap_or_default();
    result(status, &answer)
}

/// Where messages go; none with a made-up game, where nothing leaves the app (see CLAUDE.md).
fn address() -> Option<String> {
    let test = env::var(TEST_API).ok().filter(|api| api.starts_with("http://127.0.0.1:"));
    test.or_else(|| (!cfg!(test) && env::var_os("CT_GAME_FOLDER").is_none()).then(|| API_URL.into()))
}

async fn preview(Body(body): Body) -> Result<Json<Value>, Failure> {
    Ok(Json(message(&body)?))
}

async fn send(Body(body): Body) -> Result<Json<Value>, Failure> {
    let message = message(&body)?;
    let Some(url) = address() else {
        return Err(Failure(StatusCode::BAD_GATEWAY, "Nothing is sent with a made-up game folder.".into()));
    };
    let sent = tokio::task::spawn_blocking(move || deliver(&url, &message));
    Ok(Json(sent.await.map_err(|problem| Failure::broken("Could not send your message", problem))??))
}

#[cfg(test)]
mod tests {
    use std::{
        io::{Read, Write},
        net::TcpListener,
        thread,
    };

    use super::*;

    #[test]
    fn only_the_fields_shown_are_sent() {
        let body = json!({"kind": "bug", "text": "  The gear light\r\nstays on.\u{0}  ", "address": "x", "app": "9.9.9"});
        let sent = message(&body).unwrap();
        assert_eq!(sent["text"], "The gear light\nstays on.");
        assert_eq!(sent["app"], app_log::version());
        assert!(sent["windows"].as_str().unwrap().starts_with("10."));
        assert_eq!(sent.as_object().unwrap().len(), 4);
        assert_eq!(message(&sent).unwrap(), sent, "what was shown is what is sent");
    }

    #[test]
    fn addresses_and_folders_are_taken_out() {
        let body = json!({"kind": "idea", "text": r"See C:\Users\Someone\a.txt, write to pilot@example.com, 192.168.1.24"});
        let text = message(&body).unwrap()["text"].as_str().unwrap().to_owned();
        assert_eq!(text, r"See C:\Users\<user>\a.txt, write to <email>, <ip>");
    }

    #[test]
    fn a_text_too_short_or_too_long_is_refused() {
        let check = |kind: &str, text: String| message(&json!({"kind": kind, "text": text})).is_ok();
        assert!(check("bug", "é".repeat(MAX_TEXT)) && check("idea", "x".repeat(MIN_TEXT)));
        assert!(!check("bug", "é".repeat(MAX_TEXT + 1)) && !check("bug", "x".repeat(3 * MAX_TEXT)));
        assert!(!check("bug", format!("   {}   ", "x".repeat(MIN_TEXT - 1))));
        assert!(!check("other", "x".repeat(50)));
        assert!(message(&json!({"kind": "bug"})).is_err());
    }

    #[test]
    fn the_limits_are_the_workers() {
        let worker = include_str!("../../feedback/src/worker.mjs");
        let limits = include_str!("../../feedback/src/message.mjs");
        assert!(limits.contains(&format!("const MIN_TEXT = {MIN_TEXT};")));
        assert!(limits.contains(&format!("const MAX_TEXT = {MAX_TEXT};")));
        let config = include_str!("../../feedback/wrangler.jsonc");
        assert!(config.contains(r#""name": "feedback""#) && API_URL.starts_with("https://feedback."));
        assert!(worker.contains(&format!("\"{}\"", API_URL.split_once(".dev").unwrap().1)));
    }

    #[test]
    fn only_a_link_to_our_issues_is_shown() {
        let url = format!("{ISSUES}12");
        assert_eq!(result(201, &json!({"number": 12, "url": url})).unwrap(), json!({"number": 12, "url": url}));
        let other = result(201, &json!({"number": 12, "url": "https://evil.example/12"})).unwrap();
        assert_eq!(other["url"], Value::Null);
        assert_eq!(result(429, &Value::Null).unwrap_err().0, StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(result(503, &Value::Null).unwrap_err().0, StatusCode::BAD_GATEWAY);
    }

    /// A made-up server: answers once, and gives back what it was asked.
    fn server(answer: &'static str) -> (String, thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/v1/feedback", listener.local_addr().unwrap());
        let asked = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut data = Vec::new();
            let mut part = [0; 4096];
            while !data.ends_with(b"}") {
                let read = stream.read(&mut part).unwrap();
                assert!(read > 0, "cut short");
                data.extend_from_slice(&part[..read]);
            }
            stream.write_all(answer.as_bytes()).unwrap();
            String::from_utf8(data).unwrap()
        });
        (url, asked)
    }

    #[test]
    fn a_message_is_sent_with_nothing_about_the_player() {
        let (url, asked) = server("HTTP/1.1 201 Created\r\nContent-Length: 13\r\nConnection: close\r\n\r\n{\"number\":12}");
        let sent = message(&json!({"kind": "bug", "text": "The gear light stays on."})).unwrap();
        assert_eq!(deliver(&url, &sent).unwrap()["number"], 12);
        let asked = asked.join().unwrap();
        let (head, body) = asked.split_once("\r\n\r\n").unwrap();
        let head = head.to_lowercase();
        assert!(head.starts_with("post /v1/feedback ") && head.contains("content-type: application/json"), "{head}");
        assert!(head.contains("user-agent: citizentelemetry\r\n") && !head.contains("origin:"), "{head}");
        assert_eq!(serde_json::from_str::<Value>(body).unwrap(), sent);
    }

    #[test]
    fn a_refusal_or_no_server_is_told() {
        let (url, _) = server("HTTP/1.1 429 Too Many Requests\r\nContent-Length: 17\r\nConnection: close\r\n\r\n{\"error\":\"limit\"}");
        let sent = message(&json!({"kind": "idea", "text": "A made-up idea."})).unwrap();
        assert_eq!(deliver(&url, &sent).unwrap_err().0, StatusCode::TOO_MANY_REQUESTS);
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        assert_eq!(deliver(&format!("http://127.0.0.1:{port}/"), &sent).unwrap_err().0, StatusCode::BAD_GATEWAY);
    }
}
