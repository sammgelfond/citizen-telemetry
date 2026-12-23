import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/worker.mjs";

const ask = (env) => worker.fetch(new Request("https://party.example/v1/party/K7QM4RXW2P?mode=create&me=" + "0".repeat(32)), env);

test("paused, nobody gets into a party", async () => {
  const answer = await ask({ PAUSED: true });
  assert.equal(answer.status, 503);
  assert.equal(answer.headers.get("Party-Refusal"), "paused");
});

test("open again, the request goes on", async () => {
  assert.equal((await ask({ PAUSED: false })).headers.get("Party-Refusal"), "websocket");
});
