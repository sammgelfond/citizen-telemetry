import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { RECAPS, unseenRecaps } from "../src/whatsNew.ts";

test("each big version since 2.1.0 has its recap, the newest first, as in CHANGELOG.md", () => {
  const changelog = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
  const versions = [...changelog.matchAll(/^## (\d+\.\d+\.0)\b/gm)].map((found) => found[1]);
  assert.deepEqual(RECAPS.map((recap) => recap.version), versions.slice(0, versions.indexOf("2.0.0")));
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
});
