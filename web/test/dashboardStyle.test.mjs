import assert from "node:assert/strict";
import test from "node:test";

import { cardProblem } from "../src/cardProblems.ts";
import { cardStatus } from "../src/cardStatus.ts";
import { presetLayout, presetsFor, presetShown } from "../src/dashboardCards.ts";
import { DASHBOARD_STYLES, dashboardStyleOf } from "../src/dashboardStyle.ts";
import { NO_MISSIONS } from "../src/missions.ts";
import { clockText, faults, jumpLeft, momentLabel, nowMoment, nowProblem, shieldSides, threat, weakestSide } from "../src/now.ts";
import { shipLight } from "../src/visuals.ts";
import { pilotMeters } from "../src/pilot.ts";
import * as server from "./server.mjs";

const I = "vehicle.state.flight.instruments.";
const LIGHT = "vehicle.state.annunciators.";
const FACES = "vehicle.state.shields.faces.";
const STATE = "vehicle.state.flight.state.";
const ship = { "vehicle.state.class_name": "DRAK_Marauder_1", "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED" };
const major = "ANNUNCIATOR_STATE_MAJOR_ON";

test("the styles are the server's, ORIGINAL without a choice", () => {
  assert.deepEqual(DASHBOARD_STYLES.map((style) => style.id), server.list("preferences", "DASHBOARD_STYLES"));
  assert.ok(server.source("server").includes('"dashboardStyle": self.preferences.dashboard_style'));
  assert.equal(dashboardStyleOf("bridge"), "bridge");
  assert.equal(dashboardStyleOf(undefined), "original");
  assert.equal(dashboardStyleOf("made-up"), "original");
});

test("each style has its own ready-made layouts, and ORIGINAL's did not change", () => {
  assert.deepEqual(Object.keys(presetsFor("original").ship), ["STANDARD", "COMBAT", "MINIMAL", "CLASSIC"]);
  assert.equal(presetsFor("original").ship.STANDARD.grid.some(({ id }) => ["flight_band", "now", "systems_power", "pilot_air"].includes(id)), false);
  const bridge = presetLayout("ship", "STANDARD", "bridge");
  assert.equal(presetShown("ship", bridge, null, "bridge"), "STANDARD");
  assert.equal(presetShown("ship", bridge, null), null);
});

test("NOW: the most urgent first", () => {
  const travel = (state) => ({ "vehicle.state.quantum_travel.state": `QUANTUM_TRAVEL_STATE_${state}` });
  const down = { [`${STATE}gear`]: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" };
  assert.equal(nowMoment({}), "none");
  assert.equal(nowMoment({ ...ship, "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT" }), "away", "the game keeps the ship's values for a while");
  assert.equal(nowMoment(ship), "flying");
  assert.equal(nowMoment({ ...ship, ...down, [`${I}radar_altitude`]: 12 }), "landing");
  assert.equal(nowMoment({ ...ship, ...down, [`${I}radar_altitude`]: 400 }), "flying");
  assert.equal(nowMoment({ ...ship, ...down, [`${I}radar_altitude`]: 3.4e38 }), "flying", "no ground under the ship");
  assert.equal(nowMoment({ ...ship, [`${I}radar_altitude`]: 12 }), "flying", "the gear is up");
  assert.equal(nowMoment({ ...ship, ...down, [`${I}radar_altitude`]: 2, [`${STATE}is_landed`]: true }), "landed");
  assert.equal(nowMoment({ ...ship, ...travel("ALIGNING") }), "aligning");
  assert.equal(nowMoment({ ...ship, ...travel("TRAVELING") }), "jump");
  assert.equal(nowMoment({ ...ship, ...travel("IDLE") }), "flying");
  assert.equal(nowMoment({ ...ship, ...travel("TRAVELING"), [`${LIGHT}cool`]: major }), "fault");
  const jump = { ...ship, ...travel("TRAVELING"), [`${LIGHT}thr`]: major };
  assert.equal(nowMoment(jump), "jump", "the thrusters are off in a jump, not broken");
  assert.deepEqual([cardProblem("systems_power", jump), shipLight(jump, `${LIGHT}thr`)], [null, "ANNUNCIATOR_STATE_OFF"]);
  assert.equal(nowMoment({ ...ship, [`${LIGHT}thr`]: major }), "fault", "out of a jump, they are");
  assert.equal(nowMoment({ ...ship, [`${LIGHT}cool`]: major, [`${LIGHT}misl`]: major }), "combat");
  assert.equal(nowMoment({ ...ship, [`${LIGHT}cool`]: "ANNUNCIATOR_STATE_MINOR_ON" }), "flying", "a caution is no failure");
  assert.equal(nowMoment({ ...ship, [`${LIGHT}prox`]: major }), "flying");
  assert.deepEqual(faults({ [`${LIGHT}cool`]: major, [`${LIGHT}hit`]: major }), ["COOLING"]);
});

test("NOW: a fight, or shields that only look low", () => {
  const low = { ...ship, [`${FACES}0`]: 0.9, [`${FACES}1`]: 0.18, [`${FACES}2`]: 0.64, [`${FACES}3`]: 0.44 };
  assert.equal(threat(low), "SHIELD LOW");
  assert.equal(threat({ ...low, [`${LIGHT}hit`]: major }), "UNDER FIRE");
  assert.equal(threat({ ...low, [`${LIGHT}hit`]: major, [`${LIGHT}misl`]: "ANNUNCIATOR_STATE_MINOR_FLASHING" }), "MISSILE WARNING");
  assert.equal(nowProblem(low), "bad");
  for (const quiet of [{ [`${STATE}is_landed`]: true }, { "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION" }, { "vehicle.state.power.shield_generators": false }]) {
    assert.equal(threat({ ...low, ...quiet }), null, JSON.stringify(quiet));
  }
  assert.deepEqual(weakestSide(low), { name: "RIGHT", level: 18 });
  assert.deepEqual(shieldSides(low).map(({ name, level }) => `${name} ${level}`), ["FRONT 90", "RIGHT 18", "REAR 64", "LEFT 44"]);
  assert.deepEqual(weakestSide({ [`${FACES}0`]: 0.2 }), { name: "ALL", level: 20 }, "one bubble covers every side");
  assert.equal(weakestSide(ship), null);
});

test("NOW: the time left in a jump", () => {
  assert.deepEqual([0, 9, 102.4, 3900, null].map(clockText), ["0:00", "0:09", "1:42", "1:05:00", "—"]);
  const Q = "vehicle.state.quantum_travel.";
  assert.deepEqual(jumpLeft({ [`${Q}eta_seconds`]: 102, [`${Q}remaining_distance_m`]: "18400000000" }), { eta: 102, metres: 18400000000 });
  assert.deepEqual(jumpLeft({ [`${Q}eta_seconds`]: -1 }), { eta: null, metres: null });
});

test("the pilot's levels, named for what is left", () => {
  const meters = pilotMeters({ "actor.vitals.health.current": 90, "actor.vitals.health.max": 100, "actor.vitals.hunger.current": 20, "actor.vitals.hunger.max": 100 });
  assert.deepEqual(meters.map(({ label, text, tone }) => [label, text, tone]), [["HEALTH", "90%", "good"], ["OXYGEN", "—", "muted"], ["FOOD", "20%", "warn"], ["WATER", "—", "muted"]]);
});

test("what BRIDGE says in a card's title", () => {
  const sources = { missions: NO_MISSIONS, injuries: [], fuel: { hydrogenMinutes: 48, range: null }, here: { place: ["Stanton", "Hurston"] }, now: 0 };
  const say = (card, values, more = {}) => cardStatus(card, values, { ...sources, ...more });
  for (const card of ["flight_band", "ship_shields", "weapons", "systems_power", "pilot_air", "body", "missions", "events"]) assert.equal(say(card, {}), null, `${card}: nothing sent, nothing said`);
  assert.deepEqual(say("now", ship), { text: "FLYING", tone: "good" });
  assert.equal(momentLabel("away", { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA" }), "EVA");
  const setting = "vehicle.state.flight.settings.";
  assert.deepEqual(say("flight_band", { [`${setting}ifcs_coupled.enabled`]: false, [`${setting}ifcs_g_safe.enabled`]: true }), { text: "G-SAFE", tone: "muted" });
  assert.deepEqual(say("flight_band", { [`${setting}ifcs_g_safe.enabled`]: false }), { text: "G-SAFE OFF", tone: "warn" });
  assert.equal(say("ship_shields", { "vehicle.state.shields.level": 0.9 }).text, "SHIELDS UP");
  assert.equal(say("ship_shields", { "vehicle.state.shields.level": 0, "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION" }).text, "SHIELDS OFF IN NAV");
  const power = { "vehicle.state.power.engines": true, "vehicle.state.power.coolers": false };
  assert.deepEqual(say("systems_power", power), { text: "1 OF 9 POWERED", tone: "good" });
  assert.deepEqual(say("systems_power", { ...power, [`${LIGHT}cool`]: major }), { text: "1 PROBLEM", tone: "bad" });
  assert.equal(say("body", {}, { injuries: [{ part: "leftArm" }] }).text, "1 INJURY");
  assert.equal(say("fuel", {}).text, "~48 MIN");
  assert.equal(say("map", {}).text, "HURSTON");
});

test("the frames of BRIDGE's cards are those of the cards they join", () => {
  assert.equal(cardProblem("flight_band", { [`${I}boost.critical`]: true }), "bad");
  assert.equal(cardProblem("systems_power", { [`${LIGHT}cool`]: major }), "bad");
  assert.equal(cardProblem("pilot_air", { "actor.vitals.oxygen.current": 20, "actor.vitals.oxygen.max": 100 }), "warn");
});
