import assert from "node:assert/strict";
import test from "node:test";
import { createLandingWatch, LANDING_HEIGHTS, NO_LANDING_CALLS, parseLandingCalls } from "../src/landingCalls.ts";
import { VOICE_LINES, VOICE_SPEAKERS, VOICE_STYLES } from "../src/soundAlerts.ts";
import { list, source } from "./server.mjs";

const I = "vehicle.state.flight.instruments.";
const DOWN = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED";
const UP = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED";
const flying = (ground, more = {}) => ({
  "vehicle.state.class_name": "DRAK_Cutlass_Black",
  "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
  "vehicle.state.flight.state.is_landed": false,
  "vehicle.state.flight.state.gear": DOWN,
  [`${I}radar_altitude`]: ground,
  [`${I}vertical_speed_indicator`]: -5,
  [`${I}speed`]: 12,
  ...more
});
const landed = flying(2, { "vehicle.state.flight.state.is_landed": true, [`${I}vertical_speed_indicator`]: 0, [`${I}speed`]: 0 });
/** What is said along these frames. */
const said = (frames, heights = NO_LANDING_CALLS.heights, watch = createLandingWatch()) => frames.map((values) => watch.update(values, heights)?.line).filter(Boolean);
/** From one height to another, a quarter of a metre at a time. */
const descent = (from, to, more) => Array.from({ length: (from - to) * 4 + 1 }, (_, index) => flying(from - index / 4, more));
const COUNT = ["height-100", "height-50", "height-30", "height-20", "height-10", "height-5"];

test("a landing is counted down to the touchdown", () => {
  assert.deepEqual(said([...descent(180, 1), landed, landed]), [...COUNT, "touchdown"]);
  assert.deepEqual(said(descent(260, 1), [200, 20]), ["height-200", "height-20"]);
  // A ship so fast that no frame is at 5 metres.
  assert.deepEqual(said([flying(14), flying(9), flying(3.4), landed]), ["height-10", "height-5", "touchdown"]);
});

test("the gear is asked for once, and the count goes on", () => {
  assert.deepEqual(said(descent(180, 1, { "vehicle.state.flight.state.gear": UP })), ["height-100", "check-gear", ...COUNT.slice(1)]);
  // A ship without a landing gear.
  assert.deepEqual(said(descent(180, 1, { "vehicle.state.flight.state.gear": undefined })), COUNT);
});

test("a fall is a warning, not a count", () => {
  const fall = descent(290, 40, { [`${I}vertical_speed_indicator`]: -34, [`${I}speed`]: 40 });
  assert.deepEqual(said(fall), ["too-fast", "height-100", "pull-up"]);
  const watch = createLandingWatch();
  said(fall, undefined, watch);
  assert.deepEqual(said(descent(40, 25), undefined, watch), [], "still the same fall, slower");
  assert.deepEqual(said([flying(170, { [`${I}vertical_speed_indicator`]: 6 }), ...descent(170, 1)], undefined, watch), COUNT, "another approach");
});

test("nothing is said when it is not a landing", () => {
  assert.deepEqual(said(descent(180, 10, { [`${I}speed`]: 185, "vehicle.state.flight.state.gear": UP })), [], "a fast pass");
  assert.deepEqual(said(descent(180, 10, { [`${I}vertical_speed_indicator`]: 0 })), [], "the ground rises");
  assert.deepEqual(said(descent(180, 10, { "actor.state.operator_mode": "ACTOR_OPERATOR_MODE_MINING" })), []);
  assert.deepEqual(said(descent(180, 10, { "actor.state.crew_role": "ACTOR_CREW_ROLE_GUNNER" })), []);
  assert.deepEqual(said(descent(180, 10, { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT" })), []);
});

test("no false number, no touchdown for a parked ship", () => {
  assert.deepEqual(said([{}, landed, landed]), [], "boarding");
  // In space the radar has no reading; then a roof comes under the ship.
  assert.deepEqual(said([flying(3.4e38), flying(0), flying(35)]), []);
  assert.deepEqual(said([flying(3.4e38), flying(48)]), ["height-50"]);
  // Taking off, a little down and up near the ground.
  assert.deepEqual(said([landed, flying(4, { [`${I}vertical_speed_indicator`]: 3 }), flying(4.5), flying(3)]), []);
});

test("each line has a voice, and the server knows the same choices", () => {
  const known = new Set(VOICE_LINES.map(({ id }) => id));
  for (const line of [...LANDING_HEIGHTS.map((height) => `height-${height}`), "check-gear", "too-fast", "pull-up", "touchdown"]) assert.ok(known.has(line), line);
  assert.deepEqual(list("preferences", "SPEAKERS"), VOICE_SPEAKERS.map(({ id }) => id));
  assert.deepEqual(list("preferences", "VOICE_STYLES"), VOICE_STYLES.map(({ id }) => id));
  assert.ok(source("preferences").includes(`LANDING_HEIGHTS: [u64; ${LANDING_HEIGHTS.length}] = [${LANDING_HEIGHTS.join(", ")}];`));
});

test("a setting this page cannot read keeps the defaults", () => {
  assert.deepEqual(parseLandingCalls(undefined), NO_LANDING_CALLS);
  const mine = { enabled: true, speaker: "emma", style: "radio", volume: 40, heights: [50, 10] };
  assert.deepEqual(parseLandingCalls(mine), mine);
  assert.deepEqual(parseLandingCalls({ ...mine, speaker: "hal", heights: [7, 10] }), { ...mine, speaker: "heart", heights: [10] });
});
