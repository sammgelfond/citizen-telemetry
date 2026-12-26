import assert from "node:assert/strict";
import test from "node:test";

import { existsSync, statSync } from "node:fs";

import {
  createSoundProfileData,
  createSoundProfileBlob,
  detectSoundAlerts,
  hasSound,
  isSoundAlertConditionActive,
  isMyVoiceLines,
  isVoiceChoice,
  myVoiceName,
  parseSoundProfileData,
  parseSoundProfileFile,
  refusedText,
  soundName,
  VOICE_LINES,
  VOICE_SPEAKERS,
  voiceUrl
} from "../src/soundAlerts.ts";

test("detects landing gear state changes without repeating unchanged states", () => {
  const previous = {
    "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED"
  };
  const deployed = {
    "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"
  };

  assert.deepEqual(detectSoundAlerts({}, deployed), []);
  assert.deepEqual(detectSoundAlerts(previous, deployed), ["gear_deployed"]);
  assert.deepEqual(detectSoundAlerts(deployed, deployed), []);
  assert.deepEqual(detectSoundAlerts(deployed, previous), ["gear_retracted"]);
});

test("detects health alerts only when values cross below 25 percent", () => {
  const previous = {
    "vehicle.state.shields.level": 40,
    "vehicle.state.health": 30,
    "actor.vitals.health.current": 80,
    "actor.vitals.health.max": 100
  };
  const critical = {
    "vehicle.state.shields.level": 0.2,
    "vehicle.state.health": 25,
    "actor.vitals.health.current": 20,
    "actor.vitals.health.max": 100
  };

  assert.deepEqual(detectSoundAlerts(previous, critical), ["shields_low", "hull_low", "pilot_health_low"]);
  assert.deepEqual(detectSoundAlerts(critical, critical), []);
});

test("uses saved built-in thresholds instead of the default 25 percent", () => {
  const previous = { "vehicle.state.shields.level": 40 };
  const current = { "vehicle.state.shields.level": 30 };
  const savedRules = [{ id: "shields_low", enabled: false, threshold: 35 }];

  assert.deepEqual(detectSoundAlerts(previous, current), []);
  assert.deepEqual(detectSoundAlerts(previous, current, savedRules), ["shields_low"]);
  assert.deepEqual(detectSoundAlerts(current, current, savedRules), []);
});

test("detects custom rules crossing G-force and altitude thresholds", () => {
  const previous = {
    "vehicle.state.flight.instruments.g_meter.current": 0.8,
    "vehicle.state.flight.instruments.altitude": 150
  };
  const current = {
    "vehicle.state.flight.instruments.g_meter.current": 1.2,
    "vehicle.state.flight.instruments.altitude": 90
  };
  const savedRules = [
    {
      id: "custom-high-g",
      custom: true,
      label: "High G",
      fieldPath: "vehicle.state.flight.instruments.g_meter.current",
      operator: "above",
      threshold: 1,
      enabled: false
    },
    {
      id: "custom-low-altitude",
      custom: true,
      label: "Low altitude",
      fieldPath: "vehicle.state.flight.instruments.altitude",
      operator: "below",
      threshold: 100,
      enabled: false
    }
  ];

  assert.deepEqual(detectSoundAlerts(previous, current, savedRules), ["custom-high-g", "custom-low-altitude"]);
  assert.deepEqual(detectSoundAlerts(current, current, savedRules), []);
});

test("keeps repeatable alerts active while their configured field condition holds", () => {
  const altitudeRule = {
    id: "custom-terrain-warning",
    custom: true,
    label: "Terrain pull up",
    sourceType: "field",
    fieldPath: "vehicle.state.flight.instruments.altitude",
    valueKind: "number",
    operator: "below",
    threshold: 100,
    repeat: true,
    repeatIntervalSeconds: 3,
    enabled: true
  };

  assert.equal(isSoundAlertConditionActive({ "vehicle.state.flight.instruments.altitude": 90 }, altitudeRule), true);
  assert.equal(isSoundAlertConditionActive({ "vehicle.state.flight.instruments.altitude": 100 }, altitudeRule), true);
  assert.equal(isSoundAlertConditionActive({ "vehicle.state.flight.instruments.altitude": 120 }, altitudeRule), false);
  assert.equal(isSoundAlertConditionActive({ "vehicle.state.flight.instruments.altitude": null }, altitudeRule), false);
  assert.equal(
    isSoundAlertConditionActive(
      { "vehicle.state.flight.instruments.altitude": 90 },
      { ...altitudeRule, operator: "changes" }
    ),
    false
  );
});

test("saves and restores alert settings, interval, volume, and embedded audio in a profile", async () => {
  const soundBytes = new Uint8Array([0, 1, 2, 255]);
  const alerts = [
    {
      id: "custom-terrain-warning",
      custom: true,
      label: "Terrain pull up",
      sourceType: "field",
      fieldPath: "vehicle.state.flight.instruments.altitude",
      valueKind: "number",
      operator: "below",
      threshold: 100,
      repeat: true,
      repeatIntervalSeconds: 3,
      volume: 42,
      enabled: true,
      fileName: "terrain.wav",
      audio: new Blob([soundBytes], { type: "audio/wav" })
    }
  ];

  const profileData = await createSoundProfileData("Low altitude", alerts);
  const apiRestored = parseSoundProfileData(profileData);
  assert.equal(apiRestored.alerts[0].volume, 42);
  assert.equal(await apiRestored.alerts[0].audio.text(), await alerts[0].audio.text());

  const profileBlob = await createSoundProfileBlob("Low altitude", alerts);
  const profileFile = new File([profileBlob], "low-altitude.json", { type: "application/json" });
  const restored = await parseSoundProfileFile(profileFile);

  assert.equal(restored.name, "Low altitude");
  assert.equal(restored.alerts[0].repeatIntervalSeconds, 3);
  assert.equal(restored.alerts[0].volume, 42);
  assert.equal(restored.alerts[0].fileName, "terrain.wav");
  assert.deepEqual(new Uint8Array(await restored.alerts[0].audio.arrayBuffer()), soundBytes);
});

test("supports custom boolean state, exact value, and preset event rules", () => {
  const previous = {
    "vehicle.state.power.engines": false,
    "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
    "vehicle.state.flight.state.is_landed": false,
    "vehicle.state.type": "VEHICLE_TYPE_SPACESHIP"
  };
  const current = {
    "vehicle.state.power.engines": true,
    "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED",
    "vehicle.state.flight.state.is_landed": true,
    "vehicle.state.type": "VEHICLE_TYPE_GROUND"
  };
  const savedRules = [
    {
      id: "custom-engine-online",
      custom: true,
      label: "Engine online",
      sourceType: "field",
      fieldPath: "vehicle.state.power.engines",
      valueKind: "boolean",
      operator: "equals",
      matchValue: true,
      enabled: false
    },
    {
      id: "custom-landing-state",
      custom: true,
      label: "Landed",
      sourceType: "field",
      fieldPath: "vehicle.state.flight.state.is_landed",
      valueKind: "boolean",
      operator: "changes",
      enabled: false
    },
    {
      id: "custom-vehicle-type",
      custom: true,
      label: "Ground vehicle",
      sourceType: "field",
      fieldPath: "vehicle.state.type",
      valueKind: "string",
      operator: "equals",
      matchValue: "VEHICLE_TYPE_GROUND",
      enabled: false
    },
    {
      id: "custom-gear-down",
      custom: true,
      label: "Gear down",
      sourceType: "gear_deployed",
      enabled: false
    }
  ];

  assert.deepEqual(
    detectSoundAlerts(previous, current, savedRules),
    [
      "gear_deployed",
      "custom-engine-online",
      "custom-landing-state",
      "custom-vehicle-type",
      "custom-gear-down"
    ]
  );
  assert.deepEqual(detectSoundAlerts(current, current, savedRules), []);
});

test("detects new major system warnings and player death events", () => {
  const previous = {
    "vehicle.state.annunciators.pwr": "ANNUNCIATOR_STATE_MINOR_ON",
    "vehicle.state.annunciators.prox": "ANNUNCIATOR_STATE_NOMINAL"
  };
  const current = {
    "vehicle.state.annunciators.pwr": "ANNUNCIATOR_STATE_MAJOR_ON",
    "vehicle.state.annunciators.prox": "ANNUNCIATOR_STATE_MINOR_ON",
    "events.events.0.type": "GAME_EVENT_TYPE_ACTOR_DEAD"
  };

  const savedRules = [
    { id: "custom-proximity", custom: true, label: "Near object", sourceType: "proximity_warning", enabled: false },
    { id: "custom-major", custom: true, label: "Major warning", sourceType: "major_system_alert", enabled: false },
    { id: "custom-death", custom: true, label: "Death", sourceType: "pilot_death", enabled: false }
  ];

  assert.deepEqual(detectSoundAlerts(previous, current), ["proximity_warning", "major_system_alert", "pilot_death"]);
  assert.deepEqual(
    detectSoundAlerts(previous, current, savedRules),
    [
      "proximity_warning",
      "major_system_alert",
      "pilot_death",
      "custom-proximity",
      "custom-major",
      "custom-death"
    ]
  );
  assert.deepEqual(detectSoundAlerts(current, current, savedRules), []);
  assert.deepEqual(
    detectSoundAlerts(current, { ...current, "vehicle.state.annunciators.prox": "ANNUNCIATOR_STATE_MAJOR_ON" }),
    []
  );
});

test("every spoken line has a file for every speaker", () => {
  const ids = new Set();
  for (const line of VOICE_LINES) {
    assert.match(line.id, /^[a-z0-9-]+$/, line.id);
    assert.ok(!ids.has(line.id), line.id);
    ids.add(line.id);
    assert.ok(!/\d/.test(line.text), `${line.id}: a line never says a number`);
    assert.ok(["major", "minor", "info"].includes(line.level), line.id);
    for (const speaker of VOICE_SPEAKERS) {
      const file = new URL(`../public${voiceUrl({ line: line.id, speaker: speaker.id })}`, import.meta.url);
      assert.ok(existsSync(file), `${speaker.id}/${line.id}.ogg is missing: run tools/voices/make_voices.py`);
      assert.ok(statSync(file).size > 1000, `${speaker.id}/${line.id}.ogg is empty`);
    }
  }
});

test("a rule speaks a known line or plays a file, never both", () => {
  const voice = { line: "shields-down", speaker: "heart", style: "chime" };
  assert.ok(isVoiceChoice(voice));
  assert.ok(!isVoiceChoice({ ...voice, line: "launch-missiles" }));
  assert.ok(!isVoiceChoice({ ...voice, speaker: "aria" }));
  assert.ok(!isVoiceChoice({ ...voice, style: "loud" }));
  assert.ok(isVoiceChoice({ ...voice, twice: true }));
  assert.ok(!isVoiceChoice({ ...voice, twice: "yes" }));
  assert.ok(hasSound({ voice }));
  assert.ok(!hasSound({}));
  assert.equal(soundName({ voice }), '"Shields down." · Heart');

  const rule = { id: "custom-shields", custom: true, label: "Shields", sourceType: "pilot_death", enabled: true, voice };
  const parsed = parseSoundProfileData({ format: "citizen-telemetry-sound-profile", version: 1, name: "Voices", alerts: [rule] });
  assert.deepEqual(parsed.alerts[0].voice, voice);
  for (const bad of [{ ...rule, fileName: "a.wav", audio: { type: "audio/wav", base64: "AAAA" } }, { ...rule, voice: { ...voice, speaker: "x" } }]) {
    const { alerts, refused } = parseSoundProfileData({ format: "citizen-telemetry-sound-profile", version: 1, name: "Bad", alerts: [bad] });
    assert.deepEqual([alerts, refused], [[], [bad]]);
  }
});

test("an alert this version cannot use leaves the others alone, and stays in the file", async () => {
  const rule = (id, more = {}) => ({ id: `custom-${id}`, custom: true, label: id, sourceType: "pilot_death", enabled: true, ...more });
  const newer = rule("newer", { sourceType: "warp_core_breach", since: "9.0.0" });
  const damaged = rule("damaged", { fileName: "a.wav", audio: { type: "audio/wav", base64: "%" } });
  const file = (alerts) => ({ format: "citizen-telemetry-sound-profile", version: 1, name: "Current alerts", alerts });
  const read = parseSoundProfileData(file([rule("a"), newer, damaged, rule("b"), rule("a", { label: "again" }), null, 3]));
  assert.deepEqual(read.alerts, [rule("a"), rule("b")]);
  assert.deepEqual(read.refused, [newer, damaged]);

  // One more alert is added, then saved: nothing of the file is lost.
  const saved = await createSoundProfileData("Current alerts", [...read.alerts, rule("c")], read.refused);
  assert.deepEqual(saved.alerts, [rule("a"), rule("b"), rule("c"), newer, damaged]);
  assert.deepEqual(parseSoundProfileData(saved).refused, read.refused);
  assert.equal(refusedText(0), "");
  assert.match(refusedText(2), /2 MORE/);
  for (const bad of [null, [], {}, { ...file([]), version: 2 }, { ...file([]), alerts: {} }]) {
    assert.throws(() => parseSoundProfileData(bad));
  }
});

test("a number the game never set is no reading: no altitude alert for reaching space", () => {
  const altitude = "vehicle.state.flight.instruments.altitude";
  const at = (value) => ({ [altitude]: value });
  const space = at(3.4028234663852886e38);
  const rule = (operator, more = {}) => ({ id: `custom-${operator}`, custom: true, label: operator, sourceType: "field", fieldPath: altitude, valueKind: "number", operator, threshold: 5000, enabled: true, repeat: true, ...more });
  const above = rule("above");
  assert.deepEqual(detectSoundAlerts(at(4000), at(6000), [above]), ["custom-above"]);
  assert.deepEqual(detectSoundAlerts(at(4000), space, [above]), []);
  assert.equal(isSoundAlertConditionActive(space, above), false);
  assert.deepEqual(detectSoundAlerts(at(6000), space, [rule("changes")]), []);
  // The ground comes in reach at once, already closer than the level: that one must sound.
  assert.deepEqual(detectSoundAlerts(space, at(300), [rule("below")]), ["custom-below"]);
  assert.deepEqual(detectSoundAlerts(space, at(6000), [above, rule("below")]), []);
});

test("a rule can speak one of the player's own lines", () => {
  const voice = { line: "my:shields-down-heart", speaker: "heart", style: "radio" };
  assert.ok(isVoiceChoice(voice));
  assert.equal(myVoiceName(voice.line), "shields-down-heart");
  assert.equal(voiceUrl(voice), "/api/my-voices/shields-down-heart");
  for (const line of ["my:", "my:../x", "my:Shields", "my:a/b", "shields-down-heart"]) {
    assert.equal(myVoiceName(line), null, line);
  }
  assert.ok(!isVoiceChoice({ ...voice, line: "my:../secret" }));
  assert.equal(soundName({ voice }, [{ id: "shields-down-heart", text: "Shields down!", voice: "Heart" }]), '"Shields down!" · MY LINE');
  assert.equal(soundName({ voice }), '"shields-down-heart" · MY LINE');
  assert.ok(isMyVoiceLines([{ id: "a-1", text: "A", voice: "" }]));
  assert.ok(!isMyVoiceLines([{ id: "../a", text: "A", voice: "" }]));
  assert.ok(!isMyVoiceLines({ lines: [] }));
});

test("the thrusters' light is no alarm in a quantum jump", () => {
  const light = "vehicle.state.annunciators.";
  const [good, major] = ["ANNUNCIATOR_STATE_NOMINAL", "ANNUNCIATOR_STATE_MAJOR_FLASHING"];
  const jump = { "vehicle.state.quantum_travel.state": "QUANTUM_TRAVEL_STATE_TRAVELING" };
  const heard = (code, more) => detectSoundAlerts({ [`${light}${code}`]: good }, { [`${light}${code}`]: major, ...more });
  assert.deepEqual(heard("thr", jump), []);
  assert.deepEqual(heard("thr", {}), ["major_system_alert"]);
  assert.deepEqual(heard("cool", jump), ["major_system_alert"]);
});
