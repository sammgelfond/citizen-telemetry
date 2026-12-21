import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { FEEDBACK_KINDS, MAX_TEXT, MIN_TEXT, canReview, githubForm, parseMessage, textLength } from "../src/feedback.ts";
import { number } from "./server.mjs";

test("the limits are the server's", () => {
  assert.equal(MIN_TEXT, number("feedback", "MIN_TEXT"));
  assert.equal(MAX_TEXT, number("feedback", "MAX_TEXT"));
});

test("a text is counted as the server counts it", () => {
  assert.equal(textLength("  🚀 ok \n"), 4);
  assert.ok(!canReview(" ".repeat(50)) && !canReview("x".repeat(MIN_TEXT - 1)));
  assert.ok(canReview("x".repeat(MIN_TEXT)) && canReview("🚀".repeat(MAX_TEXT)));
  assert.ok(!canReview("x".repeat(MAX_TEXT + 1)));
});

test("only a whole message is shown", () => {
  const message = { kind: "bug", text: "It broke.", app: "2.1.1", windows: "10.0.26300" };
  assert.deepEqual(parseMessage({ ...message, more: 1 }), message);
  for (const wrong of [null, "x", {}, { ...message, kind: "other" }, { ...message, windows: null }]) assert.equal(parseMessage(wrong), null);
});

test("each kind opens its own form on GitHub", () => {
  for (const { id } of FEEDBACK_KINDS) {
    const file = new URL(githubForm(id)).searchParams.get("template");
    assert.ok(readFileSync(new URL(`../../.github/ISSUE_TEMPLATE/${file}`, import.meta.url), "utf-8").startsWith("name: "));
  }
});
