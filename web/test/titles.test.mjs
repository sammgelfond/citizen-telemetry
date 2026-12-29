import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import {
  createTitleWatch, lowIn, MAX_TITLE_SOUND_BYTES, nameScale, NO_TITLES, noteText, parseTitles, placeSort, placeTitle, shipTitle, TITLE_ACROSS, TITLE_AGAIN_MS, TITLE_BAND,
  TITLE_DOWN, TITLE_INKS, TITLE_SIZES, TITLE_SOUNDS, TITLE_STAYS, TITLE_STYLES, TITLE_UNDER, titleSoundUrl, underText
} from "../src/titles.ts";
import { body, list, number, source } from "./server.mjs";

const ON = { ...NO_TITLES, enabled: true, outposts: true };
const FOOT = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT", "vehicle.state.class_name": "TEST_Just_Left" };
const seat = (ship, more = {}) => ({ "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "vehicle.state.class_name": ship, "vehicle.state.name": "Made-up name", ...more });
/** The game says nothing of the ship yet: its class is what its seat says. */
const seatOnly = (ship) => ({ "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "vehicle.state.class_name": ship });
const seatNumber = (number, name = "TEST_Hauler_Seat_Pilot") => ({ "actor.state.seat_name": `${name}_${number}` });
const NAMES = { TEST_Hauler: { name: "Maker Hauler", short: "Hauler" } };
const SPECS = { ship: "TEST_Hauler", role: "Light Freight" };
const CITY = ["Stanton", "Crusader", "Orison"];

/** A game played frame after frame: each step lasts some seconds, at 10 frames a second. */
function game(choices = ON) {
  const watch = createTitleWatch();
  let now = 1_000_000;
  const shown = [];
  const play = (seconds, { place = [], jump, values = FOOT, kind = null, away = false, busy = false } = {}) => {
    const before = shown.length;
    for (let frame = 0; frame < seconds * 10; frame += 1) {
      now += 100;
      const title = watch.update({ values, here: { place, jump }, placeKind: kind, names: NAMES, specs: SPECS, away }, choices, now, busy);
      if (title) shown.push(title);
    }
    return shown.slice(before).map((title) => title.name);
  };
  return { play, shown, reset: () => watch.reset() };
}
const traveling = { phase: "traveling", to: "Crusader", eta: 40 };

test("the server knows the same choices", () => {
  assert.deepEqual(list("titles", "STYLES"), TITLE_STYLES.map((one) => one.id));
  assert.deepEqual(list("titles", "ACROSS"), [...TITLE_ACROSS]);
  assert.deepEqual(list("titles", "DOWN"), [...TITLE_DOWN]);
  assert.deepEqual(list("titles", "SIZES"), Object.keys(TITLE_SIZES));
  assert.deepEqual(JSON.parse(body("titles", "STAYS")), [...TITLE_STAYS]);
  assert.deepEqual(list("titles", "INKS"), TITLE_INKS.map((one) => one.id));
  assert.deepEqual(list("titles", "UNDER"), TITLE_UNDER.map((one) => one.id));
  assert.deepEqual(list("titles", "SOUNDS"), TITLE_SOUNDS.map((one) => one.id));
  assert.equal(number("titles", "MAX_SOUND_BYTES"), MAX_TITLE_SOUND_BYTES);
  assert.equal(number("hud_windows", "TITLE_BAND"), TITLE_BAND);
  assert.match(source("titles"), /"enabled": false/);
  assert.equal(NO_TITLES.enabled, false);
  assert.deepEqual(parseTitles(null), NO_TITLES);
  assert.deepEqual(parseTitles({ enabled: true, volume: "loud", more: 1 }), { ...NO_TITLES, enabled: true });
});

test("every sound has its file for a place and for a ship", () => {
  for (const { id } of TITLE_SOUNDS) {
    for (const kind of ["place", "ship"]) {
      const url = titleSoundUrl(id, kind);
      if (id === "off" || id === "mine") assert.equal(url, null);
      else assert.ok(existsSync(new URL(`../public${url}`, import.meta.url)), url);
    }
  }
});

test("a jump, then the city: one title each", () => {
  const { play, shown } = game();
  assert.deepEqual(play(20, { place: ["Stanton", "Hurston"] }), [], "already there when the app starts");
  assert.deepEqual(play(5, { place: ["Stanton"] }), []);
  assert.deepEqual(play(30, { place: ["Stanton", "Yela"], jump: traveling }), [], "what goes by in a jump does not count");
  assert.deepEqual(play(30, { place: ["Stanton", "Near Crusader"] }), ["Crusader"]);
  assert.deepEqual(play(30, { place: ["Stanton", "Crusader"] }), [], "the game names it at last: the same place");
  assert.deepEqual(play(30, { place: CITY }), ["Orison"]);
  assert.deepEqual(shown.at(-1).around, ["Crusader", "Stanton"]);
  assert.deepEqual(play(60, { place: ["Stanton", "Crusader"] }), [], "leaving a city is no arrival");
  assert.deepEqual(play(30, { place: CITY }), [], "back within 10 minutes");
  assert.deepEqual(play(TITLE_AGAIN_MS / 1000 + 10, { place: ["Stanton", "Crusader"] }), []);
  assert.deepEqual(play(30, { place: CITY }), ["Orison"]);
});

test("straight to a landing pad, the city is what counts", () => {
  const { play } = game({ ...ON, outposts: false });
  play(20, { place: ["Stanton", "ArcCorp"] });
  assert.deepEqual(play(10, { place: ["Stanton", "ArcCorp", "Area18", "Riker Memorial Spaceport"] }), ["Area18"]);
});

test("a name that comes and goes shows nothing", () => {
  const { play } = game();
  play(20, { place: ["Stanton", "Hurston"] });
  assert.deepEqual([...play(1, { place: ["Stanton", "Hurston", "Lorville"] }), ...play(20, { place: ["Stanton", "Hurston"] })], []);
  assert.deepEqual([...play(5), ...play(10, { place: ["Stanton", "Hurston"] })], [], "no name for a moment");
});

test("only the places asked for", () => {
  const quiet = game({ ...ON, worlds: false, cities: false });
  quiet.play(20, { place: ["Stanton"] });
  assert.deepEqual([...quiet.play(20, { place: ["Stanton", "Crusader"] }), ...quiet.play(20, { place: CITY })], []);
  assert.deepEqual(quiet.play(20, { place: ["Stanton", "Crusader", "Made-up Farm"], kind: "ground" }), ["Made-up Farm"]);
  const off = game({ ...ON, enabled: false });
  off.play(20, { place: ["Stanton"] });
  assert.deepEqual(off.play(20, { place: CITY }), []);
});

test("the ship one sits in, once", () => {
  const { play, shown } = game();
  play(20, { place: CITY });
  const low = { "vehicle.state.flight.instruments.hydrogen_fuel": 0.22 };
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Hauler", low) }), ["Hauler"]);
  assert.deepEqual(shown[0], { kind: "ship", name: "Hauler", around: ["Maker", "Light Freight"], low: ["Hydrogen 22 %"], law: null, picture: "TEST_Hauler" });
  assert.deepEqual(play(600, { place: CITY, values: seat("TEST_Hauler", low) }), [], "not again while seated");
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Other_Ship_12") }), ["Other Ship"]);
  const none = game({ ...ON, ships: false });
  none.play(20, { place: CITY });
  assert.deepEqual(none.play(20, { place: CITY, values: seat("TEST_Hauler") }), []);
});

test("back in the same ship: told each time, once", () => {
  const { play } = game();
  assert.deepEqual(play(20, { values: seat("TEST_Hauler", seatNumber(41)) }), [], "in it when the app starts");
  for (const away of [5, 30, 300]) {
    assert.deepEqual(play(away), [], "getting up");
    assert.deepEqual(play(60, { values: seat("TEST_Hauler", seatNumber(41)) }), ["Hauler"], `after ${away} s`);
  }
  play(1);
  assert.deepEqual(play(20, { values: seat("TEST_Hauler", seatNumber(41)) }), [], "a name that comes and goes is no way out");
});

test("dead, then at once in a new ship of the same kind: told, once", () => {
  const nothing = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_UNSPECIFIED" };
  const [first, second] = [41, 97].map((number) => seat("TEST_Hauler", seatNumber(number)));
  // What the game says of a dead player was not seen: each possible one.
  for (const [name, dead] of Object.entries({ "on foot": FOOT, nothing, "still seated": first, "seated, no name": { ...seatOnly("TEST_Hauler"), ...seatNumber(41) } })) {
    const { play } = game();
    play(200, { place: CITY, values: first });
    assert.deepEqual([...play(10, { place: CITY, values: dead }), ...play(60, { place: CITY, values: second })], ["Hauler"], name);
  }
});

test("until the player gets up, the ship has one title, whatever the game names", () => {
  const { play } = game();
  play(20, { place: CITY });
  const mine = seatNumber(41);
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Hauler", mine) }), ["Hauler"]);
  assert.deepEqual([...play(20, { place: CITY, values: seat("TEST_Hauler_Mk5", mine) }), ...play(20, { place: CITY, values: seat("TEST_Hauler", mine) })], [], "another name, the same seat");
  assert.deepEqual([...play(20, { place: CITY, values: seat("TEST_Hauler", seatNumber(52, "TEST_Hauler_Seat_Remote_Turret")) }), ...play(20, { place: CITY, values: seat("TEST_Hauler") })], [], "another seat of it, then none named");
});

test("a ship named by its seat first: one title, with the game's name", () => {
  const { play } = game();
  play(20, { place: CITY });
  assert.deepEqual([...play(5, { place: CITY, values: seatOnly("TEST_Hauler_Mk5") }), ...play(20, { place: CITY, values: seat("TEST_Hauler") })], ["Hauler"]);
  play(5, { place: CITY });
  assert.deepEqual(play(20, { place: CITY, values: seatOnly("TEST_Rover_Six") }), ["Rover Six"], "the game never names it");
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Rover_Six_Blue") }), [], "named late: the same one");
  play(5, { place: CITY });
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Other") }), ["Other"], "another ship");
});

test("getting up from a ship is no arrival in another: the game stops naming it before the player stands", () => {
  const { play } = game();
  play(20, { place: CITY, values: seat("TEST_Hauler_Collector") }); // in it when the app starts
  assert.deepEqual([...play(12, { place: CITY, values: seatOnly("TEST_Hauler") }), ...play(20, { place: CITY })], []);
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Hauler_Collector") }), ["Hauler Collector"], "back in it");
  play(12, { place: CITY, values: seatOnly("TEST_Hauler") });
  play(5, { place: CITY });
  assert.deepEqual(play(20, { place: CITY, values: seatOnly("TEST_Rover_Six") }), ["Rover Six"], "on foot in between: another one, which the game never names");
});

test("a ship's title held back by a voice is dropped once the player gets up", () => {
  const { play } = game();
  play(20, { place: CITY });
  play(5, { place: CITY, values: seat("TEST_Hauler"), busy: true });
  assert.deepEqual([...play(10, { place: CITY, values: seatOnly("TEST_Hauler") }), ...play(20, { place: CITY })], []);
});

test("a station, then the system it is in: one title, the station's", () => {
  const delta = "People's Service Station Delta";
  for (const after of [["Nyx", delta], ["Nyx System", delta], ["Nyx"], ["Nyx System", "Keeger Belt", delta]]) {
    const { play } = game();
    play(20, { place: ["Pyro", "Nyx Gateway"] });
    assert.deepEqual([...play(20, { place: [delta] }), ...play(30, { place: after })], [delta], after.join(" › "));
  }
  const { play } = game();
  play(20, { place: ["Nyx System"] });
  assert.deepEqual([...play(20, { place: ["Nyx System", `Near ${delta}`] }), ...play(20, { place: ["Nyx", delta] })], [delta], "one name for the system, then another");
  const unknown = game();
  unknown.play(20, { place: ["Nyx"] });
  assert.deepEqual([...unknown.play(20, { place: ["Made-up Place"] }), ...unknown.play(20, { place: ["Pyro", "Made-up Moon", "Made-up Place"] })], ["Made-up Place"]);
});

test("another system is still an arrival", () => {
  const { play } = game();
  play(20, { place: ["Stanton", "Nyx Gateway"] });
  assert.deepEqual(play(20, { place: ["Nyx"] }), ["Nyx"]);
  assert.deepEqual(play(20, { place: ["Nyx", "Delamar", "Levski"] }), ["Levski"]);
});

test("one at a time, and never over a voice, nor late", () => {
  const { play } = game();
  play(20, { place: ["Stanton"] });
  const both = { place: CITY, values: seat("TEST_Hauler") };
  assert.deepEqual(play(10, { ...both, busy: true }), []);
  assert.deepEqual(play(3, both), ["Orison"]);
  assert.deepEqual(play(3, both), [], "the first is still there");
  assert.deepEqual(play(3, both), ["Hauler"]);
  assert.deepEqual([...play(40, { place: ["Stanton", "Hurston", "Lorville"], values: seat("TEST_Hauler"), busy: true }), ...play(20, { place: ["Stanton", "Hurston", "Lorville"] })], [], "too late to tell");
});

test("quiet at the menu, while loading and at the start", () => {
  const { play, reset } = game();
  play(20, { place: ["Stanton"] });
  assert.deepEqual([...play(20, { away: true }), ...play(4, { place: ["Pyro"] }), ...play(20, { place: ["Pyro", "Ruin Station"] })], []);
  reset();
  assert.deepEqual(play(20, { place: CITY, values: seat("TEST_Hauler") }), []);
});

test("which places are cities, stations, worlds and outposts", () => {
  const sort = (name, system = "Stanton", known) => placeSort(name, system, known);
  assert.deepEqual(["Lorville", "New Babbage", "area18"].map((name) => sort(name)), ["cities", "cities", "cities"]);
  assert.equal(sort("Levski", "Nyx", "station"), "cities");
  assert.deepEqual([sort("Hurston"), sort("Yela"), sort("Aaron Halo"), sort("Pyro", "Pyro"), sort("Delamar", "Nyx")], Array(5).fill("worlds"));
  assert.deepEqual([sort("Port Tressler"), sort("Grim HEX"), sort("Pyro Gateway"), sort("HUR-L1 Green Glade Station"), sort("Made-up Place", "Stanton", "station"), sort("Checkmate", "Pyro")], Array(6).fill("stations"));
  assert.deepEqual([sort("Made-up Mine", "Stanton", "ground"), sort("Made-up Mine")], ["outposts", "outposts"]);
});

test("the picture of a place is its station, or the world it is on", () => {
  const picture = (...trail) => placeTitle(trail, placeSort(trail.at(-1), trail[0]), {}).picture;
  assert.equal(picture(...CITY), "Crusader");
  assert.equal(picture("Stanton", "Crusader", "Yela", "Grim HEX"), "station_grimhex");
  assert.equal(picture("Stanton", "Crusader", "Yela", "Made-up Mine"), "Yela");
  assert.equal(picture("Nyx", "Delamar", "Levski"), "Delamar");
  assert.equal(picture("Pyro"), null);
  assert.equal(picture("Nyx", "Keeger Belt"), null);
});

test("what is written under a name", () => {
  const title = placeTitle(CITY, "cities", { "actor.state.location.jurisdiction.display_name": "Crusader Industries" });
  assert.equal(underText(title, NO_TITLES), "Crusader  ·  Stanton");
  assert.equal(underText(title, { style: "dateline", under: "planet" }), "Crusader, Stanton");
  assert.equal(underText(title, { style: "cinema", under: "system" }), "Stanton");
  assert.equal(underText(title, { style: "cinema", under: "nothing" }), "");
  assert.equal(noteText(title, NO_TITLES), null);
  assert.deepEqual(noteText(title, { law: true, low: true }), { text: "Law: Crusader Industries", warning: false });
  const ship = shipTitle({ values: seat("TEST_Hauler", { "vehicle.state.health": 0.4 }), names: NAMES, specs: null });
  assert.deepEqual([ship.around, noteText(ship, NO_TITLES)], [["Maker"], { text: "Hull 40 %", warning: true }]);
  assert.equal(underText(ship, { style: "cinema", under: "system" }), "Maker", "a ship has no system");
  assert.equal(noteText(ship, { law: true, low: false }), null);
  assert.equal(shipTitle({ values: {}, names: {}, specs: null }), null);
});

test("what is low is for the pilot, and never a value the game does not send", () => {
  assert.deepEqual(lowIn({ "vehicle.state.health": 0 }), []);
  assert.deepEqual(lowIn({ "vehicle.state.health": 1, "vehicle.state.flight.instruments.quantum_fuel": 0.1 }), ["Quantum fuel 10 %"]);
  assert.deepEqual(lowIn({ "actor.state.crew_role": "ACTOR_CREW_ROLE_GUNNER", "vehicle.state.flight.instruments.hydrogen_fuel": 0 }), []);
});

test("a long name is written smaller, a short one never larger", () => {
  for (const { id } of TITLE_STYLES) {
    for (const size of Object.values(TITLE_SIZES)) {
      assert.ok(nameScale("Orison", id, size) <= 1);
      assert.ok(nameScale("People's Service Station Omicron", id, size) < 0.62, id);
    }
  }
  assert.equal(nameScale("Orison", "cinema", 1), 1);
});
