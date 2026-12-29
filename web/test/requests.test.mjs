import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const SOURCES = new URL("../src/", import.meta.url);

// The app refuses a POST that does not say what it holds (`foreign()` in server.rs), and a page may not notice.
test("every POST of the pages says what it holds", () => {
  let posts = 0;
  for (const name of readdirSync(SOURCES, { recursive: true }).filter((name) => /\.(ts|svelte)$/.test(name))) {
    const text = readFileSync(new URL(name.replaceAll("\\", "/"), SOURCES), "utf8");
    for (const { index } of text.matchAll(/method: ?"POST"/g)) {
      posts += 1;
      const around = text.slice(Math.max(0, index - 200), index + 200);
      assert.match(around, /"Content-Type"/, `${name}: ${text.slice(index, index + 80)}`);
    }
  }
  assert.ok(posts > 30, `${posts} found`);
});
