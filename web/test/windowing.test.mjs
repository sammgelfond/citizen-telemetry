import assert from "node:assert/strict";
import test from "node:test";

import { changedElsewhere, fullscreenKey, isWindowFullscreen, mainTabs, newClientId, parseDetachedView, parseRevisions, parseTabs, TAB_NAMES, TABS, windowId } from "../src/windowing.ts";

test("detached view comes from ?window=", () => {
  assert.equal(parseDetachedView("?window=cockpit"), "cockpit");
  assert.equal(parseDetachedView("?window=settings"), null);
  assert.equal(parseDetachedView(""), null);
});

test("only saves from another window after the baseline count as changes", () => {
  const me = "win-a";
  let state = changedElsewhere({}, { controls: { n: 3, by: "win-b" } }, me);
  assert.deepEqual(state.changed, []); // first state: baseline
  state = changedElsewhere(state.known, { controls: { n: 4, by: me } }, me);
  assert.deepEqual(state.changed, []); // my own save
  state = changedElsewhere(state.known, { controls: { n: 5, by: "win-b" }, grid: { n: 0, by: null } }, me);
  assert.deepEqual(state.changed, ["controls"]);
  state = changedElsewhere(state.known, { controls: { n: 5, by: "win-b" } }, me);
  assert.deepEqual(state.changed, []); // same revision again
  state = changedElsewhere(state.known, { grid: { n: 1, by: null } }, me);
  assert.deepEqual(state.changed, ["grid"]); // unknown writer counts as someone else
});

test("parsing helpers", () => {
  assert.deepEqual(parseRevisions({ grid: { n: 2, by: "x" }, sounds: { n: "2" }, junk: 1 }), { grid: { n: 2, by: "x" } });
  assert.deepEqual(parseRevisions(null), {});
  assert.deepEqual(parseTabs(["cockpit", "nope", 3]), ["cockpit"]);
  assert.match(newClientId(), /^win-[A-Za-z0-9-]+$/);
  assert.ok(newClientId().length <= 64);
});

test("each window has its own full screen", () => {
  assert.equal(windowId(null), "main");
  assert.equal(windowId("cockpit"), "cockpit");
  assert.equal(isWindowFullscreen(["main"], null), true);
  assert.equal(isWindowFullscreen(["main"], "cockpit"), false);
  assert.equal(isWindowFullscreen(["cockpit"], "cockpit"), true);
  assert.equal(isWindowFullscreen(undefined, null), false);
});

test("F11 switches the full screen, Esc only leaves it, and only when nothing else used the key", () => {
  assert.equal(fullscreenKey("F11", false, false), true);
  assert.equal(fullscreenKey("F11", false, true), false);
  assert.equal(fullscreenKey("Escape", false, true), false);
  assert.equal(fullscreenKey("Escape", false, false), null);
  assert.equal(fullscreenKey("Escape", true, true), null); // a menu or a picker took it
  assert.equal(fullscreenKey("F11", true, false), null); // the key capture took it
  assert.equal(fullscreenKey("a", false, true), null);
});

test("the GALLERY is a tab of the main window, never a window of its own", () => {
  assert.deepEqual(mainTabs(true).filter((tab) => tab !== "gallery"), [...TABS]);
  assert.equal(mainTabs(true)[mainTabs(true).indexOf("huds") + 1], "gallery");
  assert.deepEqual(mainTabs(false), TABS);
  assert.equal(parseDetachedView("?window=gallery"), null);
  assert.deepEqual(Object.keys(TAB_NAMES).sort(), [...mainTabs(true)].sort());
});
