import assert from "node:assert/strict";
import test from "node:test";

import { bindOption, parseGameBinds } from "../src/cockpit.ts";

test("game binds from the server are checked before use", () => {
  const binds = parseGameBinds({
    branches: ["LIVE", 3],
    branch: "LIVE",
    defaultsVersion: "4.10",
    actions: [
      { action: "v_lights", label: "Lights", key: { code: "KeyL", label: "L" }, press: "tap", source: "default" },
      { action: "v_eject", label: "Eject", key: null, source: "yours", problem: "Uses Right Alt: only the left one can be sent." },
      { action: "v_bad", label: "Bad", key: { code: "MetaLeft", label: "WIN" }, source: "yours" },
      { label: "no action" }
    ]
  });
  assert.deepEqual(binds.branches, ["LIVE"]);
  assert.equal(binds.actions.length, 3);
  assert.equal(bindOption(binds.actions[0]), "Lights · L");
  assert.equal(bindOption(binds.actions[1]), "Eject · Uses Right Alt: only the left one can be sent.");
  assert.equal(binds.actions[2].key, null); // a key the app cannot send is never offered
  assert.equal(parseGameBinds(null).actions.length, 0);
});
