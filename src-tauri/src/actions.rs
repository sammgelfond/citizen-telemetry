//! In-game actions a cockpit button sends instead of a key (Star Citizen 5.0 and later).
//!
//! With Game Telemetry Actions on, the game lists the actions apps may trigger (never firing) and runs
//! one when asked. One press sends one action, once: nothing here repeats or chains them (RSI's rules on
//! automated inputs).

use std::time::Duration;

use http::uri::PathAndQuery;
use serde_json::{Value, json};
use tonic::{Code, Request, Status, client::Grpc, transport::Endpoint};
use tonic_prost::ProstCodec;

use crate::{controls::valid_action, telemetry::authorize};

const TIMEOUT: Duration = Duration::from_secs(2);
const MAX_ACTIONS: usize = 1000;
const LIST: &str = "/sc.game.telemetry.v1.GameTelemetryService/ListTriggerableActions";
const TRIGGER: &str = "/sc.game.telemetry.v1.GameTelemetryService/TriggerGameAction";

// The messages of proto/sc_telemetry_v1.proto.

#[derive(Clone, PartialEq, prost::Message)]
struct ListRequest {}

#[derive(Clone, PartialEq, prost::Message)]
struct Action {
    #[prost(string, tag = "1")]
    action_name: String,
    #[prost(string, tag = "2")]
    category: String,
    #[prost(bool, tag = "3")]
    holdable: bool,
}

#[derive(Clone, PartialEq, prost::Message)]
struct ListResponse {
    #[prost(message, repeated, tag = "1")]
    actions: Vec<Action>,
}

#[derive(Clone, PartialEq, prost::Message)]
struct TriggerRequest {
    #[prost(string, tag = "1")]
    action_name: String,
    #[prost(uint32, optional, tag = "2")]
    hold_ms: Option<u32>,
}

#[derive(Clone, PartialEq, prost::Message)]
struct TriggerResponse {
    #[prost(int32, tag = "1")]
    status: i32,
    #[prost(string, tag = "2")]
    message: String,
}

/// What became of an action.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Outcome {
    Done,
    UnknownAction,
    MapInactive,
    RateLimited,
    Failed,
    HoldNotAllowed,
    Filtered,
    /// The call certainly did not run: no game, a game without it, passphrase refused.
    Unreachable,
    /// No answer in time, or an error that does not say: the game may have done it.
    NoAnswer,
}

impl Outcome {
    fn read(status: i32) -> Self {
        match status {
            1 => Self::Done,
            2 => Self::UnknownAction,
            3 => Self::MapInactive,
            4 => Self::RateLimited,
            6 => Self::HoldNotAllowed,
            7 => Self::Filtered,
            0 | 5 => Self::Failed,
            // An answer of a newer game: it may have done something.
            _ => Self::NoAnswer,
        }
    }

    /// The action could not run and the button's key may: not when the game said "too fast" (the key
    /// would get round its limit) or "not now", nor when it may have done it (a toggle would flip back).
    pub fn key_may_do(self) -> bool {
        matches!(self, Self::UnknownAction | Self::Failed | Self::HoldNotAllowed | Self::Filtered | Self::Unreachable)
    }

    pub fn text(self) -> &'static str {
        match self {
            Self::Done => "",
            Self::UnknownAction => "The game does not know this action.",
            Self::MapInactive => "Not available right now: take the right seat or mode first.",
            Self::RateLimited => "Too fast: the game takes one action at a time. Press again in a moment.",
            Self::Failed => "The game could not do this action.",
            Self::HoldNotAllowed => "This action cannot be held: set the press to TAP.",
            Self::Filtered => "The game refused this action (Game Telemetry Actions may be off in its options).",
            Self::Unreachable => "The game did not answer.",
            Self::NoAnswer => {
                "The game did not answer in time; nothing else was sent. Check in game before pressing again."
            }
        }
    }
}

enum Problem {
    /// No connection: the request never left.
    NotSent,
    TimedOut,
    Refused(Status),
}

async fn call<Q, R>(address: &str, passphrase: Option<String>, path: &'static str, request: Q, time: Duration) -> Result<R, Problem>
where
    Q: prost::Message + Send + Sync + 'static,
    R: prost::Message + Default + Send + Sync + 'static,
{
    let endpoint = Endpoint::from_shared(format!("http://{address}")).map_err(|_| Problem::NotSent)?;
    let connected = tokio::time::timeout(TIMEOUT, endpoint.connect()).await;
    let mut client = Grpc::new(connected.ok().and_then(Result::ok).ok_or(Problem::NotSent)?);
    client.ready().await.map_err(|_| Problem::NotSent)?;
    let mut request = Request::new(request);
    authorize(&mut request, passphrase).map_err(|_| Problem::NotSent)?;
    let answer = client.unary(request, PathAndQuery::from_static(path), ProstCodec::<Q, R>::default());
    match tokio::time::timeout(time, answer).await {
        Ok(Ok(answer)) => Ok(answer.into_inner()),
        Ok(Err(status)) => Err(Problem::Refused(status)),
        Err(_) => Err(Problem::TimedOut),
    }
}

/// One action, once.
pub async fn trigger(address: &str, passphrase: Option<String>, action: &str, hold_ms: Option<u32>) -> Outcome {
    let request = TriggerRequest { action_name: action.into(), hold_ms };
    // A held action may answer only once let go.
    let time = TIMEOUT + Duration::from_millis(hold_ms.unwrap_or(0).into());
    match call::<_, TriggerResponse>(address, passphrase, TRIGGER, request, time).await {
        Ok(answer) => Outcome::read(answer.status),
        Err(Problem::NotSent) => Outcome::Unreachable,
        Err(Problem::TimedOut) => Outcome::NoAnswer,
        Err(Problem::Refused(status)) => {
            let not_run = [Code::Unavailable, Code::Unimplemented, Code::Unauthenticated, Code::PermissionDenied];
            if not_run.contains(&status.code()) { Outcome::Unreachable } else { Outcome::NoAnswer }
        }
    }
}

pub fn none_listed() -> Value {
    json!({"actions": null, "problem": null})
}

/// {actions: [{action, category, holdable}] or null, problem}: what the game lets apps trigger.
pub async fn list(address: &str, passphrase: Option<String>) -> Value {
    let mut actions = match call::<_, ListResponse>(address, passphrase, LIST, ListRequest {}, TIMEOUT).await {
        Ok(answer) => answer.actions,
        Err(problem) => {
            let off = [Code::PermissionDenied, Code::Unimplemented, Code::FailedPrecondition];
            let text = match problem {
                Problem::Refused(status) if off.contains(&status.code()) => {
                    "Turn on Game Telemetry Actions in the game's options (at the bottom of Comms, FOIP, VR & Head Tracking)."
                }
                _ => "The game did not give its list of actions.",
            };
            return json!({"actions": null, "problem": text});
        }
    };
    actions.truncate(MAX_ACTIONS);
    actions.retain(|action| valid_action(&action.action_name));
    actions.sort_by(|a, b| (&a.category, &a.action_name).cmp(&(&b.category, &b.action_name)));
    let problem = actions.is_empty().then_some("The game allows no action right now.");
    let view = |action: &Action| json!({"action": action.action_name, "category": action.category, "holdable": action.holdable});
    json!({"actions": actions.iter().map(view).collect::<Vec<_>>(), "problem": problem})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_messages_are_the_game_ones() {
        let proto = include_str!("../../proto/sc_telemetry_v1.proto");
        for line in [
            "message TriggerGameActionRequest {\n  string action_name = 1;\n  optional uint32 hold_ms = 2;",
            "message TriggerGameActionResponse {\n  TriggerGameActionStatus status = 1;\n  string message = 2;",
            "message TriggerableAction {\n  string action_name = 1;\n  string category = 2;\n  bool holdable = 3;",
            "message ListTriggerableActionsResponse {\n  repeated TriggerableAction actions = 1;",
        ] {
            assert!(proto.replace("\r\n", "\n").contains(line), "{line}");
        }
        for (name, number, outcome) in [
            ("UNSPECIFIED", 0, Outcome::Failed),
            ("OK", 1, Outcome::Done),
            ("UNKNOWN_ACTION", 2, Outcome::UnknownAction),
            ("MAP_INACTIVE", 3, Outcome::MapInactive),
            ("RATE_LIMITED", 4, Outcome::RateLimited),
            ("FAILED", 5, Outcome::Failed),
            ("HOLD_NOT_ALLOWED", 6, Outcome::HoldNotAllowed),
            ("FILTERED", 7, Outcome::Filtered),
        ] {
            assert!(proto.contains(&format!("TRIGGER_GAME_ACTION_STATUS_{name} = {number};")), "{name}");
            assert_eq!(Outcome::read(number), outcome);
        }
    }

    #[test]
    fn the_key_never_follows_an_action_that_may_have_run() {
        for outcome in [Outcome::Done, Outcome::RateLimited, Outcome::MapInactive, Outcome::NoAnswer, Outcome::read(99)] {
            assert!(!outcome.key_may_do(), "{outcome:?}");
        }
        assert!(Outcome::Filtered.key_may_do() && Outcome::Unreachable.key_may_do());
    }

    #[tokio::test]
    async fn without_a_game_the_action_did_not_run() {
        assert_eq!(trigger("127.0.0.1:1", None, "v_x", None).await, Outcome::Unreachable);
        assert!(list("not an address", None).await["actions"].is_null());
    }
}
