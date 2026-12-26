//! The game's telemetry stream (gRPC): one task per connection, its news sent to the server's state.

use std::{future::Future, pin::pin, time::Duration};

use http::uri::PathAndQuery;
use prost::Message;
use prost_reflect::{DynamicMessage, MessageDescriptor};
use tokio::time::timeout;
use tonic::{
    Code, Request, Status,
    client::Grpc,
    codec::{Codec, DecodeBuf, Decoder, EncodeBuf, Encoder},
    metadata::AsciiMetadataValue,
    transport::{Channel, Endpoint, Uri},
};

use crate::{
    frame::{Values, frame_values, player_name},
    schema::StreamSchema,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const CONNECT_RETRY: Duration = Duration::from_millis(250);
/// The game sends about 20 frames a second, whether anything changes or not: this long without one, it is stuck.
const QUIET_AFTER: Duration = Duration::from_secs(5);

pub enum News {
    Connected,
    Schema { source: &'static str, new_fields: Vec<String> },
    /// The player's name in the game, when it is another one.
    Player(Option<String>),
    Frame(Values),
    /// No frame for a while, the connection still open: the values shown are old.
    Quiet,
    Finished(End),
}

/// Why a connection is over.
#[derive(Debug, Default)]
pub struct End {
    /// What the status line says.
    pub status: String,
    pub refusal: Option<Refusal>,
    pub passphrase_sent: bool,
    /// Frames had come: if it then stops, the game may have made a new passphrase.
    pub streamed: bool,
}

/// What the game has against the passphrase.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Refusal {
    Missing,
    Wrong,
    NotYet,
    TooMany,
    Changed,
}

impl Refusal {
    /// From the game's own messages.
    fn read(status: &Status, passphrase_sent: bool) -> Option<Self> {
        let text = status.message().to_lowercase();
        let has = |part: &str| text.contains(part);
        let found = if has("passphrase changed") {
            Self::Changed
        } else if has("too many wrong") {
            Self::TooMany
        } else if has("no passphrase yet") {
            Self::NotYet
        } else if has("passphrase") || has("authorization") || has("bearer") || status.code() == Code::Unauthenticated {
            Self::Wrong
        } else {
            return None;
        };
        Some(if found == Self::Wrong && !passphrase_sent { Self::Missing } else { found })
    }

    fn status(self) -> &'static str {
        match self {
            Self::Missing => {
                "THE GAME ASKS FOR A PASSPHRASE · TURN ON GAME TELEMETRY IN THE GAME'S OPTIONS, OR TYPE IT IN SETTINGS → TELEMETRY"
            }
            Self::Wrong => "THE GAME REFUSED THE PASSPHRASE · CHECK SETTINGS → TELEMETRY",
            Self::NotYet => "THE GAME HAS NO PASSPHRASE YET · RETRYING…",
            Self::TooMany => "TOO MANY WRONG PASSPHRASES · RETRYING…",
            Self::Changed => "THE GAME MADE A NEW PASSPHRASE · RECONNECTING…",
        }
    }

    /// The game is about to accept it: worth trying again without being asked.
    pub fn passes(self) -> bool {
        matches!(self, Self::NotYet | Self::TooMany | Self::Changed)
    }
}

/// What a connection needs from the game's files, read once the game answers.
pub struct Prepared {
    pub schema: StreamSchema,
    pub new_fields: Vec<String>,
    /// A secret: only ever sent to the game.
    pub passphrase: Option<String>,
}

/// Decodes with a schema known only at run time. The request is always empty.
struct DynamicCodec(MessageDescriptor);
struct EmptyEncoder;
struct DynamicDecoder(MessageDescriptor);

impl Codec for DynamicCodec {
    type Encode = ();
    type Decode = DynamicMessage;
    type Encoder = EmptyEncoder;
    type Decoder = DynamicDecoder;

    fn encoder(&mut self) -> EmptyEncoder {
        EmptyEncoder
    }

    fn decoder(&mut self) -> DynamicDecoder {
        DynamicDecoder(self.0.clone())
    }
}

impl Encoder for EmptyEncoder {
    type Item = ();
    type Error = Status;

    fn encode(&mut self, (): (), _: &mut EncodeBuf<'_>) -> Result<(), Status> {
        Ok(())
    }
}

impl Decoder for DynamicDecoder {
    type Item = DynamicMessage;
    type Error = Status;

    fn decode(&mut self, bytes: &mut DecodeBuf<'_>) -> Result<Option<DynamicMessage>, Status> {
        let mut message = DynamicMessage::new(self.0.clone());
        message.merge(bytes).map_err(|error| Status::internal(format!("unreadable frame: {error}")))?;
        Ok(Some(message))
    }
}

pub fn is_address(address: &str) -> bool {
    format!("http://{address}").parse::<Uri>().is_ok_and(|uri| uri.port().is_some())
}

/// Whether something listens there: one light try, nothing sent.
pub async fn answers(address: &str) -> bool {
    let connected = timeout(CONNECT_TIMEOUT, tokio::net::TcpStream::connect(address)).await;
    connected.is_ok_and(|stream| stream.is_ok())
}

async fn open(address: &str) -> Result<Channel, String> {
    let endpoint = Endpoint::from_shared(format!("http://{address}")).map_err(|_| format!("Not a host:port address: {address}"))?;
    // The game may be about to open its port: try for a while, not once.
    let attempts = async {
        loop {
            if let Ok(channel) = endpoint.connect().await {
                return channel;
            }
            tokio::time::sleep(CONNECT_RETRY).await;
        }
    };
    timeout(CONNECT_TIMEOUT, attempts)
        .await
        .map_err(|_| format!("No gRPC server responded at {address} (connection timed out)."))
}

/// gRPC's own names: "UNAVAILABLE", "DEADLINE_EXCEEDED"…
fn code_name(code: Code) -> String {
    let mut name = String::new();
    for letter in format!("{code:?}").chars() {
        if letter.is_uppercase() && !name.is_empty() {
            name.push('_');
        }
        name.extend(letter.to_uppercase());
    }
    name
}

fn grpc_error(status: &Status) -> String {
    let detail = if status.message().is_empty() { "gRPC error without details" } else { status.message() };
    format!("gRPC error {}: {detail}", code_name(status.code()))
}

/// Runs until the stream ends; dropping the task closes the connection.
pub async fn run<P, F, S>(address: String, prepare: P, send: F)
where
    P: FnOnce() -> Prepared + Send + 'static,
    F: Fn(News) -> S,
    S: Future<Output = ()>,
{
    let mut end = End::default();
    match open(&address).await {
        Err(problem) => end.status = problem,
        Ok(channel) => {
            send(News::Connected).await;
            let Ok(Prepared { schema, new_fields, passphrase }) = tokio::task::spawn_blocking(prepare).await else {
                end.status = "The game's files could not be read.".into();
                return send(News::Finished(end)).await;
            };
            end.passphrase_sent = passphrase.is_some();
            send(News::Schema { source: schema.source, new_fields }).await;
            let result = stream(channel, schema, passphrase, &mut end.streamed, &send).await;
            end.refusal = result.as_ref().err().and_then(|status| Refusal::read(status, end.passphrase_sent));
            end.status = match (&result, end.refusal) {
                (Ok(()), _) => "The game closed the telemetry stream.".into(),
                (Err(_), Some(refusal)) => refusal.status().into(),
                (Err(status), None) => grpc_error(status),
            };
        }
    }
    send(News::Finished(end)).await;
}

/// The next frame. One that is late is said once, and waited for all the same: after a long loading, the game goes on
/// with the same stream.
async fn watched<T, F, S>(next: impl Future<Output = T>, late: Duration, send: &F) -> T
where
    F: Fn(News) -> S,
    S: Future<Output = ()>,
{
    let mut next = pin!(next);
    if let Ok(frame) = timeout(late, &mut next).await {
        return frame;
    }
    send(News::Quiet).await;
    next.await
}

/// Adds the passphrase to a request to the game.
pub fn authorize<T>(request: &mut Request<T>, passphrase: Option<String>) -> Result<(), Status> {
    if let Some(passphrase) = passphrase {
        // The error is replaced: it must not carry the passphrase.
        let mut value: AsciiMetadataValue =
            format!("Bearer {passphrase}").parse().map_err(|_| Status::invalid_argument("unusable passphrase"))?;
        value.set_sensitive(true);
        request.metadata_mut().insert("authorization", value);
    }
    Ok(())
}

async fn stream<F, S>(
    channel: Channel,
    schema: StreamSchema,
    passphrase: Option<String>,
    streamed: &mut bool,
    send: &F,
) -> Result<(), Status>
where
    F: Fn(News) -> S,
    S: Future<Output = ()>,
{
    let mut client = Grpc::new(channel);
    client.ready().await.map_err(|error| Status::unavailable(error.to_string()))?;
    let path = PathAndQuery::try_from(schema.path).map_err(|error| Status::internal(error.to_string()))?;
    let mut request = Request::new(());
    authorize(&mut request, passphrase)?;
    let mut frames = client.server_streaming(request, path, DynamicCodec(schema.message)).await?.into_inner();
    let mut player = None;
    while let Some(frame) = watched(frames.message(), QUIET_AFTER, send).await? {
        *streamed = true;
        let name = player_name(&frame);
        if name.is_some() && name != player {
            player.clone_from(&name);
            send(News::Player(name)).await;
        }
        let mut values = frame_values(&frame);
        crate::frame::vehicle_from_seat(&mut values);
        crate::frame::no_false_empty_tank(&mut values);
        send(News::Frame(values)).await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_game_refusals_are_told_apart() {
        let read = |text: &str, sent| Refusal::read(&Status::unauthenticated(text), sent);
        let wrong = "Missing or wrong telemetry passphrase. Send 'authorization: Bearer <passphrase>'.";
        assert_eq!(read(wrong, true), Some(Refusal::Wrong));
        assert_eq!(read(wrong, false), Some(Refusal::Missing));
        assert_eq!(read("", true), Some(Refusal::Wrong));
        assert_eq!(read("Game telemetry has no passphrase yet. Retry later.", true), Some(Refusal::NotYet));
        assert_eq!(read("Too many wrong telemetry passphrases. Retry after one second.", true), Some(Refusal::TooMany));
        assert_eq!(read("Client disconnected: the passphrase changed (id=3)", true), Some(Refusal::Changed));
        assert_eq!(Refusal::read(&Status::unavailable("Socket closed"), true), None);
    }

    #[tokio::test]
    async fn a_late_frame_is_said_once_and_still_comes() {
        let said = std::cell::Cell::new(0);
        let send = |news: News| {
            said.set(said.get() + u32::from(matches!(news, News::Quiet)));
            std::future::ready(())
        };
        let frame = async |ms: u64| {
            tokio::time::sleep(Duration::from_millis(ms)).await;
            ms
        };
        let late = Duration::from_millis(60);
        assert_eq!((watched(frame(1), late, &send).await, said.get()), (1, 0));
        assert_eq!((watched(frame(200), late, &send).await, said.get()), (200, 1));
    }

    #[tokio::test]
    async fn an_open_port_answers() {
        let game = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let address = game.local_addr().unwrap().to_string();
        assert!(answers(&address).await);
        drop(game);
        assert!(!answers(&address).await);
        assert!(is_address(&address) && is_address("gaming-pc:2942"));
        assert!(!is_address("gaming-pc") && !is_address("not an address:1") && !is_address(""));
    }

    #[test]
    fn error_codes_have_their_grpc_names() {
        assert_eq!(code_name(Code::DeadlineExceeded), "DEADLINE_EXCEEDED");
        assert_eq!(grpc_error(&Status::unavailable("")), "gRPC error UNAVAILABLE: gRPC error without details");
    }
}
