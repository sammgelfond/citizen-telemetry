import assert from "node:assert/strict";
import test from "node:test";

import { parseUpdate, updateBanner, updateStatusText } from "../src/updates.ts";

const base = { current: "0.1.11-alpha", latest: "0.1.12-alpha", status: "ready", page: "https://github.com/a/b/releases/tag/v0.1.12-alpha", error: "", enabled: true, packaged: true };

test("the update state is read safely", () => {
  assert.equal(parseUpdate(null), null);
  assert.equal(parseUpdate({}), null);
  const parsed = parseUpdate({ ...base, status: "weird", page: "https://evil.example/x" });
  assert.equal(parsed.status, "idle");
  assert.equal(parsed.page, "https://github.com/sammgelfond/citizen-telemetry/releases");
  assert.equal(parseUpdate({ current: "1.0.0" }).enabled, true);
});

test("the banner offers INSTALL only once the build is downloaded, and LATER hides that version", () => {
  assert.deepEqual(updateBanner(parseUpdate(base), null), { text: "VERSION 0.1.12-alpha IS READY", action: "install" });
  assert.equal(updateBanner(parseUpdate(base), "0.1.12-alpha"), null);
  assert.equal(updateBanner(parseUpdate({ ...base, status: "downloading" }), null), null);
  assert.equal(updateBanner(parseUpdate({ ...base, status: "available", packaged: false }), null).action, "link");
  assert.equal(updateBanner(parseUpdate({ ...base, status: "up-to-date", latest: null }), null), null);
  assert.equal(updateBanner(null, null), null);
});

test("the SETTINGS line says where things stand", () => {
  assert.equal(updateStatusText(parseUpdate({ ...base, status: "downloading" })), "DOWNLOADING 0.1.12-alpha…");
  assert.equal(updateStatusText(parseUpdate({ ...base, status: "up-to-date" })), "UP TO DATE");
  assert.equal(updateStatusText(parseUpdate({ ...base, status: "idle", enabled: false })), "AUTOMATIC CHECK OFF");
  assert.equal(updateStatusText(parseUpdate({ ...base, status: "error", error: "Could not check for updates: offline" })), "Could not check for updates: offline");
});
