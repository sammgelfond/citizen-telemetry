import assert from "node:assert/strict";
import test from "node:test";

import { browserTooOld, pageChanged, clientModeFrom, codeFromSearch, isPcHost, pairingUrl, parsePhoneAccess, parseRemoteInfo, qrPath } from "../src/phone.ts";

test("whoami decides between the PC app, an unpaired phone and a paired phone", () => {
  assert.equal(clientModeFrom({ remote: false, paired: true }), "pc");
  assert.equal(clientModeFrom({ remote: true, paired: false }), "pair");
  assert.equal(clientModeFrom({ remote: true, paired: true }), "phone");
  assert.equal(clientModeFrom(null), "pc");
});

test("the pairing link carries the code and only a 6-digit code is read back", () => {
  const url = pairingUrl("192.168.1.31", 2950, "042917");
  assert.equal(url, "http://192.168.1.31:2950/?pair=042917");
  assert.equal(codeFromSearch(new URL(url).search), "042917");
  assert.equal(codeFromSearch("?pair=12ab56"), null);
  assert.equal(codeFromSearch(""), null);
});

test("remote info is parsed defensively", () => {
  const info = parseRemoteInfo({
    enabled: true,
    listening: true,
    port: 2950,
    addresses: ["192.168.1.31", 5],
    devices: [{ id: "a", name: "Pixel", paired: 1 }, { id: 3 }],
    pairing: { code: "123456", expiresIn: 200 },
    error: null
  });
  assert.deepEqual(info?.addresses, ["192.168.1.31"]);
  assert.deepEqual(info?.devices, [{ id: "a", name: "Pixel", paired: 1 }]);
  assert.equal(info?.pairing?.code, "123456");
  assert.equal(parseRemoteInfo({ error: "x" }), null);
  assert.deepEqual(parsePhoneAccess(undefined), { enabled: false, listening: false, phones: 0, paired: 0, pairing: false, error: null });
  assert.equal(parsePhoneAccess({ enabled: true, paired: 2, pairing: true }).paired, 2);
  assert.equal(isPcHost("127.0.0.1"), true);
  assert.equal(isPcHost("192.168.1.31"), false);
});

test("the QR path draws one square per dark module", () => {
  assert.equal(qrPath(2, (row, col) => row === col), "M0 0h1v1h-1zM1 1h1v1h-1z");
});

test("a browser that cannot draw the page is told apart", () => {
  assert.equal(browserTooOld(() => true), false);
  assert.equal(browserTooOld((property) => property !== "color"), true);
  assert.equal(browserTooOld((property) => property !== "width"), true);
});

test("the page knows that the app was updated", () => {
  const page = (js, css) => `<script src="/assets/${js}"></script><link href="/assets/${css}">`;
  assert.equal(pageChanged(page("a.js", "a.css"), page("a.js", "a.css") + '<link href="/assets/later.js">'), false);
  assert.equal(pageChanged(page("b.js", "a.css"), page("a.js", "a.css")), true);
  assert.equal(pageChanged(page("a.js", "b.css"), page("a.js", "a.css")), true);
  assert.equal(pageChanged("nothing of ours", page("a.js", "a.css")), false);
});
