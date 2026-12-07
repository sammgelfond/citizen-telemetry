import assert from "node:assert/strict";
import test from "node:test";

import { NOTICE_NAMES, newTelemetryNotice, parseTelemetrySchema, telemetrySchemaText } from "../src/telemetrySchema.ts";

test("the state is read only when it makes sense", () => {
  assert.equal(parseTelemetrySchema(null), null);
  assert.equal(parseTelemetrySchema({ source: "elsewhere" }), null);
  assert.deepEqual(parseTelemetrySchema({ source: "game", newFields: ["a", 3], unseen: "b" }), {
    source: "game",
    newFields: ["a"],
    unseen: []
  });
});

test("the notice shows only values not seen yet, a few by name", () => {
  const game = (unseen) => ({ source: "game", newFields: unseen, unseen });
  assert.equal(newTelemetryNotice(null), null);
  assert.equal(newTelemetryNotice(game([])), null);
  assert.deepEqual(newTelemetryNotice(game(["vehicle.state.ammo"])), {
    title: "NEW TELEMETRY · THE GAME SENDS 1 NEW VALUE",
    names: "vehicle.state.ammo"
  });
  const many = ["a", "b", "c", "d", "e"];
  assert.equal(NOTICE_NAMES, 3);
  assert.deepEqual(newTelemetryNotice(game(many)), {
    title: "NEW TELEMETRY · THE GAME SENDS 5 NEW VALUES",
    names: "a, b, c +2 MORE"
  });
});

test("SETTINGS says which schema decodes the stream", () => {
  assert.equal(telemetrySchemaText(null), "Not connected to the game yet");
  assert.match(telemetrySchemaText({ source: "app", newFields: [], unseen: [] }), /app's own/);
  assert.equal(telemetrySchemaText({ source: "game", newFields: [], unseen: [] }), "Read from StarCitizen.exe · nothing new");
  assert.equal(
    telemetrySchemaText({ source: "game", newFields: ["a", "b"], unseen: [] }),
    "Read from StarCitizen.exe · 2 new values the app does not show yet"
  );
});
