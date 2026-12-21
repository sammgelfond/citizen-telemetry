import assert from "node:assert/strict";
import { test } from "node:test";
import { drawFace, lines } from "../src/face.ts";

test("a name is cut between words, as big as it can be", () => {
  assert.deepEqual(lines("LANDING GEAR", 122, 80, 2, 30).lines, ["LANDING", "GEAR"]);
  assert.deepEqual(lines("VTOL", 122, 80, 2, 30), { lines: ["VTOL"], size: 30 });
  const long = lines("SUPERCALIFRAGILISTICEXPIALIDOCIOUS", 122, 80, 2, 30);
  assert.ok(long.lines[0].endsWith("…") && long.size === 14);
  assert.deepEqual(lines("NAV / SCM", 122, 80, 2, 30).lines, ["NAV\u00a0/", "SCM"]);
  const { lines: two, size } = lines("LANDING GEAR", 122, 46, 2, 42);
  assert.ok(two.length * size * 1.12 <= 46, "two lines stay in their height");
  assert.deepEqual(lines("", 122, 80, 2, 30).lines, [""]);
});

test("a player's text or colour never becomes markup", () => {
  const svg = drawFace({ name: `<b>"&`, tone: "on", color: `red"/><x` });
  assert.ok(!svg.includes("<b>") && !svg.includes("<x"));
});
