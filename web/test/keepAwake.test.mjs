import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../src/keepAwake.ts", import.meta.url), "utf8");

test("the video for Safari is never muted nor looped, and starts again before its end", () => {
  const sound = source.slice(source.indexOf("function addSound"), source.indexOf("function onVisibility"));
  assert.match(sound, /soundVideo/);
  assert.doesNotMatch(sound, /muted|loop =/);
  // The length of the film, in its `mvhd` box.
  const film = readFileSync(new URL("../src/keep-awake-sound.mp4", import.meta.url));
  const header = film.indexOf("mvhd") + 4;
  const seconds = film.readUInt32BE(header + 16) / film.readUInt32BE(header + 12);
  const back = Number(/currentTime > (\d+)/.exec(sound)?.[1]);
  assert.ok(back > 0 && back < seconds - 5, `${back} of ${seconds} s`);
  assert.ok(film.includes("soun") && film.includes("vide"));
  assert.ok(film.length < 20_000, `${film.length} bytes, in the page`);
});
