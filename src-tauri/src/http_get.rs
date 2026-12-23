//! Requests to public sites: Windows' own TLS and certificates, and a User-Agent that says nothing about the
//! player.

use std::{io, io::Write, time::Duration};

use serde_json::Value;
use ureq::{
    Agent,
    tls::{RootCerts, TlsConfig, TlsProvider},
};

const USER_AGENT: &str = "CitizenTelemetry";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);

/// Plain HTTP only from this PC (the tests' fake sites).
fn agent(url: &str, timeout: Duration, status_is_error: bool) -> Agent {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    Agent::config_builder()
        .timeout_global(Some(timeout))
        .timeout_connect(Some(CONNECT_TIMEOUT))
        .user_agent(USER_AGENT)
        .https_only(!url.starts_with("http://127.0.0.1:"))
        .tls_config(tls)
        .http_status_as_error(status_is_error)
        .build()
        .new_agent()
}

/// Writes what `url` answers into `output`: an error past `max` bytes or `timeout`.
pub fn get(url: &str, timeout: Duration, max: u64, output: &mut dyn Write) -> Result<(), String> {
    let mut answer = agent(url, timeout, true).get(url).call().map_err(|problem| problem.to_string())?;
    let mut body = answer.body_mut().with_config().limit(max).reader();
    io::copy(&mut body, output).map(drop).map_err(|problem| problem.to_string())
}

/// One header of what `url` answers, whatever its status; the body is not read.
pub fn header(url: &str, name: &str, timeout: Duration) -> Result<Option<String>, String> {
    let answer = agent(url, timeout, false).get(url).call().map_err(|problem| problem.to_string())?;
    Ok(answer.headers().get(name).and_then(|value| value.to_str().ok()).map(str::to_owned))
}

/// The answer's status, whatever it is, and its JSON (null when it has none).
pub fn post_json(url: &str, body: &Value, timeout: Duration, max: u64) -> Result<(u16, Value), String> {
    let request = agent(url, timeout, false).post(url).header("Content-Type", "application/json");
    let mut answer = request.send(body.to_string()).map_err(|problem| problem.to_string())?;
    let text = answer.body_mut().with_config().limit(max).read_to_string().unwrap_or_default();
    Ok((answer.status().as_u16(), serde_json::from_str(&text).unwrap_or_default()))
}
