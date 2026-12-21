import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStreamDeck, STREAM_DECK_LABELS, streamDeckHint } from "../src/streamDeck.ts";

test("the state is read, or nothing shows", () => {
  assert.deepEqual(parseStreamDeck({ enabled: true, status: "waiting", problem: null, outdated: false }), { enabled: true, status: "waiting", problem: null, outdated: false });
  for (const bad of [undefined, null, 3, {}, { enabled: true, status: "soon" }]) assert.equal(parseStreamDeck(bad), null);
});

test("each status has its words", () => {
  for (const status of Object.keys(STREAM_DECK_LABELS)) {
    assert.ok(streamDeckHint({ enabled: true, status, problem: null }).length > 20, status);
  }
  assert.equal(streamDeckHint({ enabled: true, status: "problem", problem: "No port." }), "No port.");
  assert.match(streamDeckHint({ enabled: true, status: "connected", problem: null, outdated: true }), /update it below/);
});
