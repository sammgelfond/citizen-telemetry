import assert from "node:assert/strict";
import test from "node:test";

import { gameStatus, performanceParts, shipReadout, SHOWN_PATHS } from "../src/gameState.ts";

test("LIVE (no game frame) shows nothing, nor does the default the app's own schema prints", () => {
  assert.equal(gameStatus({}), null);
  assert.equal(gameStatus({ "game.state": "GAME_STATE_UNSPECIFIED", "game.menu_open": false }), null);
  assert.deepEqual(performanceParts({ "vehicle.state.flight.instruments.speed": 10 }), []);
});

test("the header says when the game is in a menu or loading, not while playing", () => {
  assert.equal(gameStatus({ "game.state": "GAME_STATE_FRONT_END" }), "MAIN MENU");
  assert.equal(gameStatus({ "game.state": "GAME_STATE_LOADING" }), "LOADING");
  assert.equal(gameStatus({ "game.state": "GAME_STATE_IN_GAME", "game.menu_open": true }), "MENU OPEN");
  assert.equal(gameStatus({ "game.state": "GAME_STATE_IN_GAME", "game.menu_open": false }), null);
});

test("the footer reads the performance figures and flags the bad ones", () => {
  assert.deepEqual(
    performanceParts({
      "game.debug.fps": 58.4,
      "game.debug.network.ping_ms": 38,
      "game.debug.network.packet_loss_percent": 0,
      "game.debug.server.fps": 24,
      "game.debug.vram.used_mb": 7340,
      "game.debug.vram.budget_mb": 11264
    }),
    [
      { text: "58 FPS", warn: false },
      { text: "PING 38 MS", warn: false },
      { text: "SERVER 24 FPS", warn: false },
      { text: "VRAM 7.2 / 11.0 GB", warn: false }
    ]
  );
  assert.deepEqual(
    performanceParts({ "game.debug.fps": 21, "game.debug.network.ping_ms": 220, "game.debug.network.packet_loss_percent": 2.34, "game.debug.server.fps": 6 }),
    [
      { text: "21 FPS", warn: true },
      { text: "PING 220 MS", warn: true },
      { text: "LOSS 2.3%", warn: true },
      { text: "SERVER 6 FPS", warn: true }
    ]
  );
});

test("the footer shows CPU and GPU frame times and marks the one holding the frame rate back", () => {
  const base = { "game.debug.fps": 43.7, "game.debug.frame_time_ms": 22.9 };
  assert.deepEqual(
    performanceParts({ ...base, "game.debug.main_thread_ms": 22.1, "game.debug.render_thread_ms": 6.98, "game.debug.gpu_ms": 22.7 }),
    [
      { text: "44 FPS", warn: false },
      { text: "CPU 22.1 MS", warn: false, limit: false },
      { text: "GPU 22.7 MS", warn: false, limit: false }
    ]
  );
  const gpuBound = performanceParts({ ...base, "game.debug.main_thread_ms": 9.8, "game.debug.render_thread_ms": 11.2, "game.debug.gpu_ms": 22.7 });
  assert.deepEqual(gpuBound.slice(1).map((part) => part.limit), [false, true]);
  const cpuBound = performanceParts({ ...base, "game.debug.main_thread_ms": 22.1, "game.debug.gpu_ms": 12 });
  assert.deepEqual(cpuBound.slice(1).map((part) => part.limit), [true, false]);
  // No GPU time measured: the CPU figure alone, never called the limit.
  assert.deepEqual(performanceParts({ ...base, "game.debug.main_thread_ms": 22.1 }).slice(1), [{ text: "CPU 22.1 MS", warn: false, limit: false }]);
});

test("the footer ends with the shard, its name first, else its id", () => {
  assert.deepEqual(performanceParts({ "game.debug.fps": 60, "game.debug.shard_id": "local_shard" }).at(-1), { text: "SHARD local_shard", warn: false });
  assert.deepEqual(
    performanceParts({ "game.debug.fps": 60, "game.debug.shard_id": "x", "game.debug.shard_name": "made-up-shard-001" }).at(-1),
    { text: "SHARD made-up-shard-001", warn: false }
  );
  assert.deepEqual(performanceParts({ "game.debug.shard_id": "local_shard" }), [{ text: "SHARD local_shard", warn: false }]);
  assert.deepEqual(performanceParts({ "game.debug.fps": 60, "game.debug.shard_id": "  " }), [{ text: "60 FPS", warn: false }]);
});

test("OTHER DATA leaves out what the header and footer draw, not the rest of the game frame", () => {
  assert.ok(SHOWN_PATHS.includes("game.debug.gpu_ms"));
  assert.ok(SHOWN_PATHS.includes("game.debug.shard_id"));
  assert.ok(!SHOWN_PATHS.includes("game.game_mode"));
});

test("out of a ship is not a lost signal", () => {
  const on = (state) => ({ "actor.state.locomotion": `ACTOR_LOCOMOTION_STATE_${state}` });
  const ship = { "vehicle.state.class_name": "DRAK_Marauder_200000304238" };
  assert.deepEqual(shipReadout({ ...ship, ...on("SEATED") }, true), { title: "SHIP", text: "Marauder" });
  assert.deepEqual(shipReadout(on("ON_FOOT"), true), { title: "YOU", text: "ON FOOT" });
  assert.deepEqual(shipReadout(on("EVA"), true), { title: "YOU", text: "EVA" });
  assert.deepEqual(shipReadout(on("SEATED"), true), { title: "SHIP", text: "NO SHIP" });
  assert.deepEqual(shipReadout({}, true), { title: "SHIP", text: "NO SHIP" });
  assert.deepEqual(shipReadout(on("ON_FOOT"), false), { title: "SHIP", text: "NO SIGNAL" });
  assert.deepEqual(shipReadout({}, false), { title: "SHIP", text: "NO SIGNAL" });
});
