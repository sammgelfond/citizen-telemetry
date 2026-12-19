//! Downloads from public sites: Windows' own TLS and certificates, and a User-Agent that says nothing about the
//! player.

use std::{io, io::Write, time::Duration};

use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

const USER_AGENT: &str = "CitizenTelemetry";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);

/// Writes what `url` answers into `output`: an error past `max` bytes or `timeout`. Plain HTTP only from this PC
/// (the tests' fake sites).
pub fn get(url: &str, timeout: Duration, max: u64, output: &mut dyn Write) -> Result<(), String> {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(timeout))
        .timeout_connect(Some(CONNECT_TIMEOUT))
        .user_agent(USER_AGENT)
        .https_only(!url.starts_with("http://127.0.0.1:"))
        .tls_config(tls)
        .build()
        .new_agent();
    let mut answer = agent.get(url).call().map_err(|problem| problem.to_string())?;
    let mut body = answer.body_mut().with_config().limit(max).reader();
    io::copy(&mut body, output).map(drop).map_err(|problem| problem.to_string())
}
