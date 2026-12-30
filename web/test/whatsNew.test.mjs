import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { RECAPS, unseenRecaps } from "../src/whatsNew.ts";

test("each big version since 2.1.0 has its recap, the newest first, as in CHANGELOG.md", () => {
  const changelog = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
  const versions = [...changelog.matchAll(/^## (\d+\.\d+\.\d+)\b/gm)].map((found) => found[1]);
  const since = versions.slice(0, versions.indexOf("2.0.0"));
  const recapped = RECAPS.map((recap) => recap.version);
  assert.deepEqual(recapped, since.filter((version) => recapped.includes(version)), "headings of CHANGELOG.md, in its order");
  for (const big of since.filter((version) => version.endsWith(".0"))) assert.ok(recapped.includes(big), big);
  for (const { version, items } of RECAPS) {
    assert.ok(items.length > 0 && items.length <= 8, `${version}: a recap, not the changelog`);
    for (const { name, text } of items) assert.ok(name.length <= 40 && text.length <= 180, `${version}: ${name}`);
  }
});

test("only the recaps of newer versions show", () => {
  const shown = (seen) => unseenRecaps(seen).map((recap) => recap.version);
  assert.ok(shown(null).includes("2.1.0"), "from a version without WHAT'S NEW");
  assert.ok(shown("2.0.0").includes("2.1.0"));
  assert.ok(shown("1.10.3").includes("2.1.0"));
  for (const seen of ["2.1.0", "2.1.0-rc.1", "2.1.4", "2.10.0", "3.0.0"]) assert.ok(!shown(seen).includes("2.1.0"), seen);
  assert.deepEqual(shown("2.1.0"), ["2.12.0", "2.11.0", "2.10.0", "2.9.0", "2.8.0", "2.7.0", "2.6.2", "2.6.1", "2.6.0", "2.5.1", "2.5.0", "2.4.1", "2.4.0", "2.3.0", "2.2.0", "2.1.1"], "a fix version shows its own recap too");
  assert.deepEqual(shown("2.1.1"), ["2.12.0", "2.11.0", "2.10.0", "2.9.0", "2.8.0", "2.7.0", "2.6.2", "2.6.1", "2.6.0", "2.5.1", "2.5.0", "2.4.1", "2.4.0", "2.3.0", "2.2.0"]);
  assert.deepEqual(shown("2.2.0"), ["2.12.0", "2.11.0", "2.10.0", "2.9.0", "2.8.0", "2.7.0", "2.6.2", "2.6.1", "2.6.0", "2.5.1", "2.5.0", "2.4.1", "2.4.0", "2.3.0"]);
  assert.ok(!shown("2.1.1").includes("2.1.1"));
});
