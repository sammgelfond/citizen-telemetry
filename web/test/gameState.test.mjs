import assert from "node:assert/strict";
import test from "node:test";

import { gameStatus, performanceParts } from "../src/gameState.ts";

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
