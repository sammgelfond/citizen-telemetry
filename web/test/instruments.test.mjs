import assert from "node:assert/strict";
import test from "node:test";

import {
  balanceText,
  bodyTemperatureTone,
  centeredBar,
  crewLine,
  seatName,
  gaugePercent,
  headingTicks,
  inSpace,
  modeLabel,
  speedScale,
  vitalTone,
  zeroG
} from "../src/instruments.ts";

test("gauges and vital tones: full is good, low is the danger", () => {
  assert.equal(gaugePercent(80, 100), 80);
  assert.equal(gaugePercent(0.64), 64);
  assert.equal(gaugePercent(150, 100), 100);
  assert.equal(gaugePercent("x"), null);
  assert.equal(vitalTone(64), "good");
  assert.equal(vitalTone(25), "warn");
  assert.equal(vitalTone(10), "bad");
  assert.equal(vitalTone(null), "muted");
  assert.equal(bodyTemperatureTone(37), "good");
  assert.equal(bodyTemperatureTone(39), "warn");
  assert.equal(bodyTemperatureTone(31), "bad");
  assert.equal(bodyTemperatureTone(310), "muted"); // not °C: no guess
});

test("the speed dial fits the mode and grows past it", () => {
  assert.equal(speedScale("VEHICLE_MASTER_MODE_SCM", 212), 400);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_SCM", 420), 500);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_NAVIGATION", 900), 1500);
  assert.equal(speedScale(undefined, 60000), 60000);
  assert.equal(modeLabel("VEHICLE_MASTER_MODE_NAVIGATION"), "NAV");
  assert.equal(modeLabel(null), "—");
});

test("vertical speed bar starts from the middle", () => {
  assert.deepEqual(centeredBar(25, 50), { left: 50, width: 25 });
  assert.deepEqual(centeredBar(-25, 50), { left: 25, width: 25 });
  assert.deepEqual(centeredBar(-500, 50), { left: 0, width: 50 });
  assert.deepEqual(centeredBar(null, 50), { left: 50, width: 0 });
});

test("heading tape wraps around north", () => {
  const ticks = headingTicks(350, 30);
  assert.equal(ticks.find((tick) => tick.label === "N")?.offset, 10);
  assert.equal(ticks.find((tick) => tick.label === "330")?.offset, -20);
  assert.ok(ticks.every((tick) => Math.abs(tick.offset) <= 30));
  assert.deepEqual(headingTicks(null), []);
});

test("space, zero-g and crew line", () => {
  assert.equal(inSpace(0), true);
  assert.equal(inSpace(0.6), false);
  assert.equal(inSpace(null), false);
  assert.equal(zeroG(0.01), true);
  assert.equal(zeroG(1), false);
  assert.equal(crewLine("ACTOR_LOCOMOTION_STATE_SEATED", "ACTOR_CREW_ROLE_PILOT", "DRAK_Marauder_Seat_Pilot_200000303037"), "SEATED · PILOT");
  assert.equal(crewLine("ACTOR_LOCOMOTION_STATE_SEATED", "ACTOR_CREW_ROLE_GUNNER", "ANVL_Carrack_Seat_Turret_Top_1234"), "SEATED · GUNNER · TURRET TOP");
  assert.equal(seatName("RSI_Constellation_Seat_CoPilot_99"), "COPILOT");
  assert.equal(seatName("MISC_Freelancer_Turret_Remote_12"), "FREELANCER TURRET REMOTE");
  assert.equal(seatName(" Pilot seat "), "PILOT");
  assert.equal(crewLine(undefined, undefined, ""), "");
});

test("the game's no-value float (in space) counts as unset", async () => {
  const { num, isUnsetFloat } = await import("../src/instruments.ts");
  const FLT_MAX = 3.4028234663852886e38;
  assert.equal(num(FLT_MAX), null);
  assert.equal(num(-FLT_MAX), null);
  assert.equal(num(12345.6), 12345.6);
  assert.deepEqual([isUnsetFloat(FLT_MAX), isUnsetFloat(0), isUnsetFloat("x")], [true, false, false]);
  const { displayReading, newButton, withType } = await import("../src/cockpit.ts");
  const altitude = { ...withType(newButton([]), "display"), state: { field: "alt", activeValue: null } };
  assert.deepEqual([displayReading(altitude, { alt: FLT_MAX }).text, displayReading(altitude, { alt: FLT_MAX }).missing], ["—", true]);
});

test("the speed dial uses the ship's own speeds when known", () => {
  const limits = { boost: 465, max: 1150 };
  assert.equal(speedScale("VEHICLE_MASTER_MODE_SCM", 100, limits), 500);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_NAVIGATION", 100, limits), 1500);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_NAVIGATION", 100, { boost: 300, max: 760 }), 1000);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_SCM", 100, { boost: null, max: null }), 400);
  assert.equal(speedScale("VEHICLE_MASTER_MODE_SCM", 600, limits), 750);
});

test("the aUEC balance reads the game's 64-bit number, which arrives as text", () => {
  assert.equal(balanceText("125000"), "125,000");
  assert.equal(balanceText("0"), "0");
  assert.equal(balanceText(4200), "4,200");
  for (const missing of [undefined, null, "", "x", "1.5", Number.NaN, true]) assert.equal(balanceText(missing), null);
});

test("the one-number cards: short texts, a dash when the game does not say", async () => {
  const { bigNumber, headingText } = await import("../src/instruments.ts");
  const I = "vehicle.state.flight.instruments.";
  const values = { [`${I}speed`]: 1234.4, [`${I}radar_altitude`]: 3.4e38, [`${I}g_meter.current`]: -0.04, [`${I}heading`]: 359.7 };
  const shown = (card) => bigNumber(card, values).text;
  assert.deepEqual(["speed", "ground", "g_force", "heading"].map(shown), ["1,234", "—", "0.0", "000"]);
  assert.equal(bigNumber("heading", {}).text, "—");
  assert.equal(headingText(-90), "270");
});
