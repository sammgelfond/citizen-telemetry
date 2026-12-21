import assert from "node:assert/strict";
import test from "node:test";

import { fakeCounter } from "../local.mjs";
import { DAILY_ALL, DAILY_EACH, MAX_TEXT, checked, issue, sender } from "../src/message.mjs";
import * as main from "../src/worker.mjs";

const { default: worker, Counter } = main;

const MESSAGE = { kind: "bug", text: "The gear light stays on.", app: "2.1.1", windows: "10.0.26300" };

/** Never the real GitHub: every request the Worker makes lands here. */
function setUp(t, answer = () => Response.json({ number: 12, html_url: "https://github.com/x/y/issues/12", more: 1 }, { status: 201 })) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, ...options });
    return answer();
  });
  t.mock.method(console, "error", () => {});
  const env = { GITHUB_TOKEN: "made-up", COUNTER: fakeCounter(Counter) };
  const send = (body, { method = "POST", path = "/v1/feedback", headers = {}, ip = "203.0.113.5" } = {}) =>
    worker.fetch(new Request(`https://feedback.example${path}`, {
      method,
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip, ...headers },
      body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined
    }), env);
  return { calls, env, send };
}

test("the main file exports only what Cloudflare accepts", () => {
  assert.deepEqual(Object.keys(main).sort(), ["Counter", "default"]);
});

test("a message becomes an issue", async (t) => {
  const { calls, send } = setUp(t);
  const answer = await send({ ...MESSAGE, extra: "dropped" });
  assert.equal(answer.status, 201);
  assert.deepEqual(await answer.json(), { number: 12, url: "https://github.com/x/y/issues/12" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/sammgelfond/citizen-telemetry/issues");
  assert.equal(calls[0].headers.Authorization, "Bearer made-up");
  const sent = JSON.parse(calls[0].body);
  assert.equal(sent.title, "[Bug] The gear light stays on.");
  assert.deepEqual(sent.labels, ["bug"]);
  assert.ok(sent.body.includes("App 2.1.1 · Windows 10.0.26300"));
  assert.ok(!calls[0].body.includes("dropped") && !calls[0].body.includes("203.0.113"));
});

test("what is not a message from the app is refused, and never reaches GitHub", async (t) => {
  const { calls, send, env } = setUp(t);
  const status = async (...given) => (await send(...given)).status;
  assert.equal(await status(MESSAGE, { path: "/" }), 404);
  assert.equal(await status(null, { method: "GET" }), 405);
  assert.equal(await status(MESSAGE, { headers: { Origin: "https://evil.example" } }), 403);
  assert.equal(await status(MESSAGE, { headers: { "Content-Type": "text/plain" } }), 415);
  assert.equal(await status("x".repeat(40_000)), 413);
  for (const body of ["{", "null", "[]", { ...MESSAGE, kind: "toString" }, { ...MESSAGE, text: "short" }, { ...MESSAGE, text: 5 },
    { ...MESSAGE, text: "é".repeat(MAX_TEXT + 1) }, { ...MESSAGE, app: "2.1\n@someone" }, { ...MESSAGE, windows: "eleven" }]) {
    assert.equal(await status(body), 400, JSON.stringify(body).slice(0, 60));
  }
  delete env.GITHUB_TOKEN;
  assert.equal(await status(MESSAGE), 503);
  assert.equal(calls.length, 0);
});

test("a longest message passes, in any alphabet", () => {
  assert.equal(checked({ ...MESSAGE, text: "🚀".repeat(MAX_TEXT) }).text.length, 2 * MAX_TEXT);
  assert.equal(checked({ ...MESSAGE, text: "one\r\ntwo\u0000 \u202ethree" }).text, "one\ntwo three");
});

test("the player's text stays in its code block", () => {
  const text = "Hello @someone, see #1\n```\n<img src=x> ````\n![](https://evil.example/a.png)";
  const { body } = issue({ ...MESSAGE, text });
  assert.ok(body.startsWith("`````text\n" + text + "\n`````\n"), body);
});

test("long lines are cut between words and nothing is lost", () => {
  const text = "a word ".repeat(60).trim();
  const lines = issue({ ...MESSAGE, text }).body.split("\n```")[0].split("\n").slice(1);
  assert.ok(lines.length > 3 && lines.every((line) => line.length <= 100));
  assert.equal(lines.join(" "), text);
  const solid = issue({ ...MESSAGE, text: "x".repeat(250) });
  assert.ok(solid.body.includes("x".repeat(100) + "\n") && solid.title.endsWith("…"));
  assert.ok([...solid.title].length <= 87);
});

test("each address, then everyone, has a number of messages a day", async (t) => {
  const { calls, send } = setUp(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-21T22:00:00Z") });
  const from = async (ip) => (await send(MESSAGE, { ip })).status;
  const together = await Promise.all(Array.from({ length: DAILY_EACH + 2 }, () => from("203.0.113.5")));
  assert.deepEqual(together.sort(), [...Array(DAILY_EACH).fill(201), 429, 429]);
  for (let n = DAILY_EACH; n < DAILY_ALL; n += 1) assert.equal(await from(`198.51.100.${n}`), 201);
  assert.equal(await from("192.0.2.1"), 429);
  assert.equal(calls.length, DAILY_ALL);
  t.mock.timers.setTime(Date.parse("2026-12-22T00:00:01Z"));
  assert.equal(await from("203.0.113.5"), 201, "a new day");
});

test("no address is kept, and the counts go the next day", async (t) => {
  const { env, send } = setUp(t);
  await send(MESSAGE);
  const { storage, object } = env.COUNTER;
  assert.ok(!JSON.stringify([...storage]).includes("203.0.113"));
  await object.alarm();
  assert.equal(storage.size, 0);
});

test("an IPv6 home counts as one address", () => {
  assert.equal(sender("203.0.113.5"), "203.0.113.5");
  assert.equal(sender("2001:db8:1:2:aaaa::1"), "2001:db8:1:2");
  assert.equal(sender("2001:0db8:0001:0002:1:2:3:4"), "2001:db8:1:2");
  assert.equal(sender("2001:db8::1"), "2001:db8:0:0");
  assert.equal(sender("::1"), "0:0:0:0");
});

test("GitHub's refusal is not shown, nor the token", async (t) => {
  const { send } = setUp(t, () => Response.json({ message: "Bad credentials" }, { status: 401 }));
  const answer = await send(MESSAGE);
  assert.equal(answer.status, 502);
  assert.deepEqual(await answer.json(), { error: "github" });
  assert.deepEqual(console.error.mock.calls.map((call) => call.arguments), [["Not sent: GitHub answered 401"]]);
});
