//! MY RUNS (TRADE): the goods the player bought and sold; the interface puts them together (`web/src/runs.ts`).
//!
//! Game.log writes what is asked of a shop, never its answer, and names no place. While the app runs, each request gets
//! the place the telemetry gives at that moment, and whether the balance then moved by its amount: a shop's counter often
//! refuses, and the player presses again. Both are kept in `logbook.json`, beside the sessions the requests are read from.

use std::{
    collections::BTreeMap,
    sync::LazyLock,
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use regex_lite::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::server::{Body, Failure, Shared};

/// The balance answers a request within this long.
const ANSWER: Duration = Duration::from_secs(60);
/// Game.log is read once a second: the balance may move first.
const MOVE_KEPT: Duration = Duration::from_secs(10);
const MAX_GONE: usize = 200;

/// What `name[…]` holds in a line of the log.
fn field<'a>(line: &'a str, name: &str) -> Option<&'a str> {
    let start = line.find(&format!(" {name}["))? + name.len() + 2;
    line[start..].split(']').next()
}

fn number(text: &str) -> Option<f64> {
    text.split_whitespace().next()?.parse().ok().filter(|number: &f64| number.is_finite() && *number >= 0.0)
}

/// The SCU of the boxes a line lists: "boxSize[16] | unitAmount[2]", as many times as there are sizes.
fn boxes(line: &str) -> Option<f64> {
    static BOXES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"boxSize\[([\d.]+)[^\]]*\]\W+unitAmount\[([\d.]+)").expect("a valid pattern"));
    let scu: f64 = BOXES.captures_iter(line.split_once("Cargo Box Data:")?.1).filter_map(|found| Some(number(&found[1])? * number(&found[2])?)).sum();
    (scu > 0.0).then_some(scu)
}

/// Goods asked to be bought or sold. `scu`: null when the line does not say it for sure; `count` is then its number, of
/// `pieces` or of an unknown unit.
pub fn read(line: &str, at: &str) -> Option<Value> {
    let buy = line.contains("::SendCommodityBuyRequest>");
    if !buy && !line.contains("::SendCommoditySellRequest>") {
        return None;
    }
    let good = field(line, "resourceGUID").filter(|good| !good.is_empty() && good.len() <= 64)?.to_lowercase();
    let quantity = field(line, "quantity").and_then(number);
    let entry = |scu: Option<f64>, amount: f64| json!({"at": at, "kind": if buy { "buy" } else { "sell" }, "good": good, "scu": scu, "amount": amount.round() as i64});
    if !buy {
        let (scu, amount) = (boxes(line), field(line, "amount").and_then(number).filter(|amount| *amount > 0.0)?);
        let mut entry = entry(scu, amount);
        if scu.is_none() {
            entry["count"] = json!(quantity);
            entry["pieces"] = (field(line, "transactionMode") == Some("Entities")).into();
        }
        return Some(entry);
    }
    let price = field(line, "price").and_then(number)?;
    let each = field(line, "shopPricePerCentiSCU").and_then(number).unwrap_or(0.0) * 100.0;
    let known = [boxes(line), quantity.map(|centi| centi / 100.0).filter(|scu| *scu > 0.0)];
    let agrees = |scu: &f64| each > 0.0 && (each * scu - price).abs() <= price * 0.02;
    let scu = known.into_iter().flatten().find(agrees).or(known[0]).or(known[1])?;
    // The price of one box or of one SCU, should the game write that: far under what the whole costs.
    let whole = each * scu;
    let amount = if price < whole / 2.0 { whole } else { price };
    (amount > 0.0).then(|| entry(Some(scu), amount))
}

/// What the app knows of a request besides its line.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Mark {
    /// Outermost first, as in the state's `here`. Empty: the game did not say.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub place: Vec<String>,
    /// The balance moved by its amount, or not; None when the app could not see it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paid: Option<bool>,
    /// The player says they no longer have what they bought.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub gone: bool,
}

/// By session, then by the time of the request.
pub type Marks = BTreeMap<String, BTreeMap<String, Mark>>;

/// A request the balance has not answered yet. `amount`: what it should move by.
#[derive(Clone, Debug, PartialEq)]
struct Asked {
    session: String,
    at: String,
    amount: i64,
    since: Instant,
}

/// Which requests the moves of the balance pay.
#[derive(Default)]
pub struct Watch {
    asked: Vec<Asked>,
    moves: Vec<(i64, Instant)>,
}

impl Watch {
    pub fn ask(&mut self, session: &str, trade: &Value, now: Instant) {
        let (Some(at), Some(amount)) = (trade["at"].as_str(), trade["amount"].as_i64()) else { return };
        let amount = if trade["kind"] == "buy" { -amount } else { amount };
        self.asked.push(Asked { session: session.into(), at: at.into(), amount, since: now });
    }

    pub fn moved(&mut self, by: i64, now: Instant) {
        self.moves.push((by, now));
    }

    /// The requests now answered: session, time, paid.
    pub fn settle(&mut self, now: Instant) -> Vec<(String, String, bool)> {
        let same = |asked: i64, by: i64| asked.signum() == by.signum() && (asked - by).abs() <= (asked.abs() / 100).max(1);
        let mut settled = Vec::new();
        let asked = &mut self.asked;
        self.moves.retain(|(by, at)| {
            // The last one first: those before it were refused, or it would not have been asked again.
            let paid = match asked.iter().rposition(|one| same(one.amount, *by)) {
                Some(index) => vec![asked.remove(index)],
                // Several at once, seen as one move.
                None => {
                    let (together, others): (Vec<_>, Vec<_>) = asked.drain(..).partition(|one| one.amount.signum() == by.signum());
                    let matches = together.len() > 1 && same(together.iter().map(|one| one.amount).sum(), *by);
                    asked.extend(others);
                    if matches {
                        together
                    } else {
                        asked.extend(together);
                        asked.sort_by_key(|one| one.since);
                        return now.duration_since(*at) < MOVE_KEPT;
                    }
                }
            };
            settled.extend(paid.into_iter().map(|one| (one.session, one.at, true)));
            false
        });
        asked.retain(|one| {
            let waits = now.duration_since(one.since) < ANSWER;
            if !waits {
                settled.push((one.session.clone(), one.at.clone(), false));
            }
            waits
        });
        settled
    }
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/runs", get(get_runs)).route("/api/runs/gone", post(set_gone))
}

/// What the player bought and sold in the branch they play, oldest first, and the goods' names. `reading` while the names
/// are read in the game's files: ask again a moment later.
pub async fn get_runs(State(app): State<Shared>) -> Json<Value> {
    let trades = app.logbook.trades();
    // The first reading takes a while: only when there is something to name.
    let tables = if trades.is_empty() { None } else { app.branch_tables() };
    let mut names = Map::new();
    for good in trades.iter().filter_map(|trade| trade["good"].as_str()) {
        if let Some(name) = tables.as_ref().and_then(|tables| tables.goods_name(good)) {
            names.insert(good.into(), name.into());
        }
    }
    let reading = !trades.is_empty() && tables.is_none() && app.followed_branch().is_some();
    Json(json!({"trades": trades, "names": names, "reading": reading}))
}

/// I DO NOT HAVE IT ANY MORE, and back.
async fn set_gone(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let (Some(gone), Some(trades)) = (body["gone"].as_bool(), body["trades"].as_array().filter(|trades| trades.len() <= MAX_GONE)) else {
        return Err("Expected {gone, trades}.".into());
    };
    let named: Option<Vec<(&str, &str)>> = trades.iter().map(|trade| Some((trade["session"].as_str()?, trade["at"].as_str()?))).collect();
    let found = app.logbook.set_gone(&named.ok_or("Expected each trade's {session, at}.")?, gone);
    if !found.map_err(|problem| Failure::broken("Could not save it", problem))? {
        return Err(Failure(StatusCode::NOT_FOUND, "No such purchase.".into()));
    }
    Ok(Json(json!({"ok": true})))
}

#[cfg(test)]
mod tests {
    use super::*;

    const GOOD: &str = "0a0a0a0a-1111-2222-3333-444444444444";

    fn buy(price: &str, each: &str, quantity: &str, boxes: &str) -> Option<Value> {
        let start = "<2030-01-01T10:00:00.000Z> [Notice] <CEntityComponentCommodityUIProvider::SendCommodityBuyRequest> Sending SShopCommodityBuyRequest";
        let line = format!(
            "{start} - playerId[1] shopId[2] shopName[Made_Up_Shop] kioskId[3] price[{price}] shopPricePerCentiSCU[{each}] \
             resourceGUID[{GOOD}] autoLoading[0] quantity[{quantity} cSCU] Cargo Box Data: {boxes} [Team_CoreGameplayFeatures][Shops][UI]"
        );
        read(&line, "10:00")
    }

    fn sell(amount: &str, quantity: &str, mode: &str, boxes: &str) -> Option<Value> {
        let start = "<2030-01-01T10:00:00.000Z> [Notice] <CEntityComponentCommodityUIProvider::SendCommoditySellRequest> Sending SShopCommoditySellRequest";
        let line = format!(
            "{start} - playerId[1] shopId[2] shopName[Made_Up_Shop] kioskId[3] amount[{amount}] resourceGUID[{}] autoLoading[0] \
             quantity[{quantity}] transactionMode[{mode}] Cargo Box Data: {boxes} [Team_CoreGameplayFeatures][Shops][UI]",
            GOOD.to_uppercase()
        );
        read(&line, "10:00")
    }

    #[test]
    fn a_purchase_says_its_scu_and_what_it_costs() {
        let bought = |scu: f64, amount: i64| Some(json!({"at": "10:00", "kind": "buy", "good": GOOD, "scu": scu, "amount": amount}));
        assert_eq!(buy("234080.000000", "73.150002", "3200", "boxSize[16] | unitAmount[2]"), bought(32.0, 234_080));
        assert_eq!(buy("234080.000000", "73.150002", "3200", ""), bought(32.0, 234_080));
        // The boxes and the quantity do not agree: the one the price tells.
        assert_eq!(buy("234080.000000", "73.150002", "3200", "boxSize[16] | unitAmount[32]"), bought(32.0, 234_080));
        assert_eq!(buy("117040.000000", "73.150002", "3200", "boxSize[16] | unitAmount[1]"), bought(16.0, 117_040));
        // The price of one SCU only.
        assert_eq!(buy("7315.000000", "73.150000", "3200", ""), bought(32.0, 234_080));
        assert_eq!(buy("5000.000000", "0", "100", ""), bought(1.0, 5000));
        assert_eq!([buy("0", "0", "100", ""), buy("10", "0", "0", ""), buy("x", "1", "100", "")], [None, None, None]);
        assert_eq!(read("<2030-01-01T10:00:00.000Z> something else", "10:00"), None);
    }

    #[test]
    fn a_sale_says_its_scu_only_with_its_boxes() {
        let sold = sell("381800.000000", "3", "Resources", "boxSize[32] | unitAmount[1] boxSize[8] | unitAmount[1], boxSize[2] | unitAmount[3]").unwrap();
        assert_eq!(sold, json!({"at": "10:00", "kind": "sell", "good": GOOD, "scu": 46.0, "amount": 381_800}));
        let pieces = sell("23760.000000", "1", "Entities", "").unwrap();
        assert_eq!(pieces, json!({"at": "10:00", "kind": "sell", "good": GOOD, "scu": null, "amount": 23_760, "count": 1.0, "pieces": true}));
        assert_eq!(sell("23760.000000", "1600", "Resources", "").unwrap()["pieces"], false);
        assert_eq!(sell("0", "1", "Entities", ""), None);
    }

    #[test]
    fn the_balance_says_which_requests_were_paid() {
        let start = Instant::now();
        let after = |seconds| start + Duration::from_secs(seconds);
        let trade = |at: &str, kind: &str, amount: i64| json!({"at": at, "kind": kind, "amount": amount});
        let answers = |settled: Vec<(String, String, bool)>| settled.into_iter().map(|(_, at, paid)| (at, paid)).collect::<Vec<_>>();
        let said = |list: &[(&str, bool)]| list.iter().map(|(at, paid)| ((*at).to_owned(), *paid)).collect::<Vec<_>>();

        // Refused twice, then paid: only the last one counts.
        let mut watch = Watch::default();
        for (second, at) in [(0, "a"), (5, "b"), (10, "c")] {
            watch.ask("s", &trade(at, "buy", 336_490), after(second));
            assert_eq!(watch.settle(after(second)), []);
        }
        watch.moved(500, after(11)); // something else
        watch.moved(-336_490, after(11));
        assert_eq!(answers(watch.settle(after(11))), said(&[("c", true)]));
        assert_eq!(answers(watch.settle(after(61))), said(&[("a", false)]));
        assert_eq!(answers(watch.settle(after(70))), said(&[("b", false)]));

        // The balance moved before the log was read; then two sales at once, a little under what was asked.
        let mut watch = Watch::default();
        watch.moved(1000, after(0));
        assert_eq!(watch.settle(after(0)), []);
        watch.ask("s", &trade("d", "sell", 1000), after(1));
        assert_eq!(answers(watch.settle(after(1))), said(&[("d", true)]));
        watch.ask("s", &trade("e", "sell", 2000), after(2));
        watch.ask("s", &trade("f", "sell", 3000), after(2));
        watch.ask("s", &trade("g", "buy", 5000), after(2));
        watch.moved(4980, after(3));
        assert_eq!(answers(watch.settle(after(3))), said(&[("e", true), ("f", true)]));
        // A move of long ago pays nothing.
        let mut watch = Watch::default();
        watch.moved(1000, after(0));
        watch.settle(after(20));
        watch.ask("s", &trade("h", "sell", 1000), after(21));
        assert_eq!(watch.settle(after(21)), []);
    }
}
