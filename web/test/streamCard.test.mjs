import assert from "node:assert/strict";
import { test } from "node:test";
import { altitudeText, BannerNews, footFace, inShip, onFoot, STREAM_OPTIONS, parseStreamCard, STREAM_CARD_LABELS, streamSummary, streamCardFace, streamCardHint, streamCardLink } from "../src/streamCard.ts";
import { parseLogbook } from "../src/logbook.ts";

const I = "vehicle.state.flight.instruments.";

test("the state is read, or nothing shows", () => {
  const options = { foot: true, blueprints: true, quantum: false, missions: false };
  assert.deepEqual(STREAM_OPTIONS.map(({ id }) => id).sort(), Object.keys(options).sort());
  const state = { enabled: true, status: "waiting", port: 23470, options };
  assert.deepEqual(parseStreamCard(state), state);
  assert.equal(streamCardLink(state), "http://127.0.0.1:23470/card");
  for (const bad of [undefined, null, 3, {}, { status: "soon", port: 1 }, { status: "off" }]) assert.equal(parseStreamCard(bad), null);
  for (const status of Object.keys(STREAM_CARD_LABELS)) assert.ok(streamCardHint({ ...state, status }).length > 20, status);
});

test("it shows in a ship, not on foot nor without one", () => {
  const ship = { "vehicle.state.class_name": "TEST_Ship" };
  assert.equal(inShip(ship), true);
  assert.equal(inShip({ ...ship, "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED" }), true);
  assert.equal(inShip({ ...ship, "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT" }), false);
  assert.equal(inShip({ "vehicle.state.class_name": "" }), false);
  assert.equal(inShip({}), false);
});

test("altitudes stay short", () => {
  assert.deepEqual([null, 0, 850, 999.7, 2400, 120_400].map(altitudeText), ["—", "0 m", "850 m", "1.0 km", "2.4 km", "120 km"]);
});

test("the card says what the game sends, and a dash for the rest", () => {
  const face = streamCardFace(
    {
      "vehicle.state.class_name": "TEST_Swift_Kite_200000304238",
      "vehicle.state.name": "Written by the player",
      [`${I}speed`]: -214.4,
      [`${I}g_meter.current`]: 1.84,
      [`${I}hydrogen_fuel`]: 0.82,
      "vehicle.state.shields.faces.0": 1,
      "vehicle.state.shields.faces.1": 0.5
    },
    {},
    null
  );
  assert.deepEqual([face.name, face.speed, face.g, face.altitude, face.hydrogenText, face.quantumText], ["Swift Kite", "214", "1.8", "—", "82%", "—"]);
  assert.deepEqual(face.shields, [100, 50, null, null]);
  assert.ok(face.speedFill > 0 && face.speedFill < 100);
  assert.equal(streamCardFace({}, {}, null).name, "NO SHIP");
});

test("on foot, the vitals", () => {
  const values = {
    "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA",
    "actor.vitals.health.current": 20, "actor.vitals.health.max": 100,
    "actor.vitals.oxygen.current": 50, "actor.vitals.oxygen.max": 100,
    "actor.vitals.heart_rate": 71.6
  };
  assert.equal(onFoot(values), true);
  const face = footFace(values);
  assert.deepEqual([face.name, face.health.text, face.health.tone, face.oxygen.text, face.hunger.text, face.heart, face.body.text], ["EVA", "20%", "warn", "50%", "—", "72", "—"]);
});

test("a banner for each new thing, once, and none for the past", () => {
  const now = Date.parse("2026-12-23T10:00:30Z");
  const mission = (id, at) => ({ id, title: "Test Run", at });
  const news = new BannerNews();
  const recent = "2026-12-23T10:00:20Z";
  assert.deepEqual(news.read({ missions: [mission("a", recent)], blueprints: [], quantum: true }, now), [], "there before the page");
  const more = { missions: [mission("a", recent), mission("b", recent), mission("old", "2026-12-23T09:00:00Z"), mission("odd", null)], blueprints: [{ name: "Test Blade", at: recent }], quantum: true };
  assert.deepEqual(news.read(more, now).map(({ kind, title }) => [kind, title]), [["mission", "Test Run"], ["blueprint", "Test Blade"]]);
  assert.deepEqual(news.read(more, now), []);
  assert.deepEqual(news.read({ quantum: false }, now), []);
  assert.deepEqual(news.read({ quantum: true }, now).map(({ kind }) => kind), ["quantum"], "the next jump");
  assert.deepEqual(news.read({ quantum: true }, now), []);
  assert.deepEqual(news.read(null, now), []);
});

test("the summary counts the session, a restart included", () => {
  const start = (id, from, to, more) => ({ id, branch: "LIVE", started: from, ended: to, visits: [[from, to]], universe: true, quantum: 1, ships: ["TEST_Swift_Kite"], missions: [{ state: "completed" }], blueprints: [], ...more });
  const sessions = [
    start("0", "2026-12-23T11:05:00Z", "2026-12-23T12:00:00Z", { live: true, ships: ["TEST_Swift_Kite", "TEST_Owl"], blueprints: [{ name: "Blueprint", at: "2026-12-23T11:30:00Z" }] }),
    start("1", "2026-12-23T10:00:00Z", "2026-12-23T11:00:00Z", { missions: [{ state: "completed" }, { state: "failed" }] }),
    start("2", "2026-12-22T10:00:00Z", "2026-12-22T11:00:00Z")
  ];
  const summary = streamSummary(parseLogbook({ sessions, names: { TEST_Owl: "Night Owl" } }));
  assert.deepEqual(summary.tiles.map(({ value }) => value), ["1 h 55", "2", "2", "1"]);
  assert.deepEqual(summary.ships, ["Swift Kite", "Night Owl"]);
  assert.equal(streamSummary(parseLogbook({ sessions: sessions.slice(1), names: {} })), null, "no log followed");
});
