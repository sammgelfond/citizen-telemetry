import assert from "node:assert/strict";
import test from "node:test";

import { fakeGallery } from "../local.mjs";
import { ours } from "../src/ours.mjs";
import { DAILY_EACH, DAILY_OTHER, HIDING } from "../src/store.mjs";
import * as main from "../src/worker.mjs";

const { default: worker, Gallery } = main;
const copy = (value) => structuredClone(value);
const CARGO = ours.find((one) => one.id === "ours-cargo-run");
let made = 0;
/** A panel like no other. */
function panel(change = () => {}) {
  const data = copy(CARGO.panel);
  made += 1;
  data.title = `RUN ${made}`;
  data.buttons.splice(0, 4);
  for (const one of data.buttons.slice(0, 3)) one.key = { code: `F${1 + (made % 3)}`, ctrl: made % 2 === 0, shift: made % 5 === 0 };
  data.buttons[4].state = { field: `made.up.${made}`, activeValue: null };
  data.buttons[5].state = { field: `made.up.too.${made}`, activeValue: null };
  change(data);
  return { panel: data, kind: "HAULING", about: "Up and down.", by: "Marlow" };
}
const lying = () => panel((data) => Object.assign(data.buttons[0], { label: "LIGHTS", key: { code: "KeyY", alt: true, rightAlt: true } }));

/** Nothing to tell Discord: only the night's cleaning, at midnight. */
const quiet = ({ state }) => state.alarm === null || state.alarm % 86_400_000 === 0;

const HOME = "https://gallery.example";

/** Never the real Discord: every request the server makes lands here. */
function setUp(t, { secrets = true, answer = null } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    calls.push({ url, body: JSON.parse(body) });
    return answer?.() ?? new Response(null, { status: 204 });
  });
  const errors = t.mock.method(console, "error", () => {}).mock;
  const env = { ADDRESS: HOME, ...(secrets ? { DISCORD_WEBHOOK: "https://discord.example/hook" } : {}) };
  const gallery = fakeGallery(Gallery, env);
  env.GALLERY = gallery;
  const ask = async (path, body, { ip = "203.0.113.5", headers = {}, method = body === undefined ? "GET" : "POST" } = {}) => {
    const said = await worker.fetch(new Request(`${HOME}${path}`, {
      method, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), "CF-Connecting-IP": ip, ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
    }), env);
    const type = said.headers.get("Content-Type");
    return { status: said.status, headers: said.headers, data: type?.includes("json") ? await said.json() : await said.text() };
  };
  const titles = async () => (await ask("/v1/panels")).data.panels.map((one) => one.title);
  /** The page in the last message on Discord that says `word`. */
  const link = (word) => new RegExp(`<${HOME}(/owner/[^>]+)>`).exec(calls.findLast((one) => one.body.content.includes(word)).body.content)[1];
  /** A button of one of the owner's pages. */
  const click = (path, what, origin = HOME) => ask(path, `do=${what}`, { headers: { "Content-Type": "application/x-www-form-urlencoded", ...(origin ? { Origin: origin } : {}) } });
  /** Discord has the address of the stop switches. */
  const greeted = async () => {
    await ask("/v1/panels");
    await gallery.ring();
    return link("own page");
  };
  return { env, gallery, ask, titles, link, click, greeted, calls, errors };
}

test("the main file exports only what Cloudflare accepts", () => {
  assert.deepEqual(Object.keys(main).sort(), ["Gallery", "default"]);
});

test("the gallery opens with our own panels", async (t) => {
  const { ask } = setUp(t, { secrets: false });
  const { status, data } = await ask("/v1/panels");
  assert.equal(status, 200);
  assert.ok(data.open && data.sends && data.panels.length === ours.length && data.panels.every((one) => one.ours));
  assert.deepEqual(data.panels.find((one) => one.id === "ours-dogfight").risks, ["eject"]);
  const drawings = (await ask("/v1/drawings?ids=ours-dogfight,nobody")).data.panels;
  assert.deepEqual(Object.keys(drawings), ["ours-dogfight"]);
  assert.equal((await ask(`/v1/drawings?ids=${Array(13).fill("abc").join(",")}`)).status, 400);
});

test("a clean panel is in the gallery at once, and nobody is bothered", async (t) => {
  const { ask, titles, calls, gallery, greeted } = setUp(t);
  await greeted();
  const sent = panel();
  const { status, data } = await ask("/v1/panels", sent);
  assert.equal(status, 201, JSON.stringify(data));
  assert.equal(data.answer, "online");
  assert.ok((await titles()).includes(sent.panel.title));
  assert.equal((await ask(`/v1/drawings?ids=${data.id}`)).data.panels[data.id].title, sent.panel.title);
  assert.ok(quiet(gallery));
  assert.equal(calls.length, 1, "only the first message, with the stop switches");
  // Nothing that says who sent it, nor the key that takes it back.
  const kept = JSON.stringify(["panels", "counts", "settings"].map((table) => gallery.base.prepare(`SELECT * FROM ${table}`).all()));
  assert.ok(!kept.includes("203.0.113") && !kept.includes(data.key));
  assert.equal((await ask("/v1/panels", sent)).data.answer, "refused", "the same again");
});

test("a doubt: the owner is told on Discord, and answers on the panel's page", async (t) => {
  const { ask, titles, link, click, calls, gallery } = setUp(t);
  const sent = lying();
  sent.about = "Fly <b>it</b> & win";
  const { data } = await ask("/v1/panels", sent);
  assert.equal(data.answer, "waiting");
  assert.ok(!(await titles()).includes(sent.panel.title));
  assert.deepEqual((await ask(`/v1/drawings?ids=${data.id}`)).data.panels, {}, "what waits is not shown");
  await gallery.ring();
  const told = calls.find((one) => one.body.content.includes("waits for your answer"));
  assert.equal(told.url, "https://discord.example/hook");
  assert.match(told.body.content, /ejects the pilot/);
  assert.deepEqual(told.body.allowed_mentions, { parse: [] });

  const status = async () => (await ask("/v1/mine", { panels: [{ id: data.id, key: data.key }] })).data.panels[0].status;
  const path = link("waits for your answer");
  assert.ok(path.startsWith(`/owner/${data.id}-`));
  const page = await ask(path);
  assert.equal(page.status, 200);
  for (const part of ["ACCEPT", "REFUSE", "ejects the pilot", "R ALT + Y", "<svg", "Marlow", "&#60;b&#62;it"]) assert.ok(page.data.includes(part), part);
  assert.ok(!page.data.includes("<b>it") && !/https?:\/\/(?!www\.w3\.org)/.test(page.data), "nothing from elsewhere");
  assert.deepEqual(page.data.match(/<script[^>]*>/g), ['<script type="module" src="/look/panel.js">', '<script type="application/json" id="panel">'], "no script but ours");
  const held = JSON.parse(/id="panel">([^<]*)<\/script>/.exec(page.data)[1]);
  assert.equal(held.buttons[0].label, "LIGHTS", "the whole panel, for its real look");
  assert.match(page.headers.get("Content-Security-Policy"), /script-src 'self';/);
  assert.match(page.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.equal(await status(), "waiting", "opening it, as Discord may, changes nothing");

  const said = await click(path, "yes");
  assert.deepEqual([said.status, said.headers.get("Location")], [303, path]);
  assert.equal(await status(), "online");
  assert.ok((await titles()).includes(sent.panel.title));
  assert.equal(gallery.base.prepare("SELECT * FROM asked").all().length, 0);
  // They can change their mind.
  assert.ok((await ask(path)).data.includes("REMOVE"));
  await click(path, "no");
  assert.equal(await status(), "refused");
  assert.ok((await ask(path)).data.includes("PUT BACK") && !(await titles()).includes(sent.panel.title));
});

test("only the owner's own page answers for them", async (t) => {
  const { ask, link, click, gallery, greeted } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", lying());
  await gallery.ring();
  const path = link("waits for your answer");
  const status = async () => (await ask("/v1/mine", { panels: [{ id: data.id, key: data.key }] })).data.panels[0].status;
  const wrong = `/owner/${data.id}-${"0".repeat(32)}`;
  assert.equal((await ask(wrong)).status, 404);
  assert.equal((await click(wrong, "yes")).status, 404);
  for (const origin of [null, "null", "https://evil.example"]) assert.equal((await click(path, "yes", origin)).status, 403, String(origin));
  assert.equal((await click(path, "maybe")).status, 400);
  assert.equal((await click(stop, "yes")).status, 400);
  assert.equal(await status(), "waiting");
  for (const other of ["/owner/", `/owner/${"0".repeat(32)}`, "/owner/undefined", "/owner/null", `/owner/ours-mining-${"0".repeat(32)}`]) assert.equal((await ask(other)).status, 404, other);
  assert.equal((await click(`/owner/${"0".repeat(32)}`, "gallery-off")).status, 404);
  // The list the players get says nothing of these addresses.
  const secrets = [stop, path].map((one) => one.slice(-32));
  const seen = JSON.stringify([(await ask("/v1/panels")).data, data]);
  assert.ok(secrets.every((one) => !seen.includes(one)));
});

test("Discord down: the owner is told later, once", async (t) => {
  let down = true;
  const { ask, calls, gallery, errors } = setUp(t, { answer: () => (down ? new Response("{}", { status: 500 }) : null) });
  assert.equal((await ask("/v1/panels", lying())).data.answer, "waiting");
  await gallery.ring();
  assert.ok(gallery.state.alarm > Date.now() && !(await gallery.state.storage.getAlarm() < Date.now() + 5000), "not at once");
  assert.equal(errors.callCount(), 2, "the stop switches, and the panel");
  down = false;
  await gallery.ring();
  await gallery.ring();
  assert.equal(calls.filter((one) => one.body.content.includes("waits for your answer")).length, 2, "one that failed, one told");
  assert.ok(quiet(gallery));
});

test("without its secret the gallery works, and what is in doubt waits", async (t) => {
  const { ask, gallery, calls } = setUp(t, { secrets: false });
  await ask("/v1/panels");
  assert.ok(quiet(gallery));
  assert.equal((await ask("/v1/panels", lying())).data.answer, "waiting");
  await gallery.ring();
  assert.equal(calls.length, 0);
  assert.equal(gallery.base.prepare("SELECT told FROM asked").all()[0].told, 0);
});

test("reports: told at the first, hidden at the third, back with the owner's answer", async (t) => {
  const { ask, titles, link, click, calls, gallery } = setUp(t);
  const sent = panel();
  const { data } = await ask("/v1/panels", sent);
  const report = (ip, why = "words") => ask("/v1/report", { id: data.id, why }, { ip });
  for (let i = 0; i < 5; i += 1) await report("198.51.100.1");
  assert.ok((await titles()).includes(sent.panel.title), "one person counts once");
  await gallery.ring();
  await report("198.51.100.1");
  assert.ok(quiet(gallery), "the same person again: no other message");
  const path = link("is reported");
  assert.ok((await ask(path)).data.includes("KEEP"));
  await report("198.51.100.2", "honest");
  assert.match((await ask(path)).data, /does not do what it says, 1 time</, "the page has them all");
  await report("198.51.100.3");
  assert.equal(HIDING, 3);
  await gallery.ring();
  const list = (await gallery.object.answer("list")).data.panels.map((one) => one.title);
  assert.ok(!list.includes(sent.panel.title));
  const told = calls.filter((one) => one.body.content.includes("is reported"));
  assert.equal(told.length, 2);
  assert.match(told[1].body.content, /insulting or shocking, 2 times/);
  assert.equal(link("is reported"), path, "one page for one panel");
  await click(path, "yes");
  assert.ok((await titles()).includes(sent.panel.title));
  assert.equal(gallery.base.prepare("SELECT * FROM reports").all().length, 0, "nothing is kept of who reported");
  assert.equal((await report("198.51.100.1", "toString")).status, 404);
  assert.equal((await ask("/v1/report", { id: "nobody", why: "words" })).status, 404);
});

test("one of our own panels can be reported, taken away and put back too", async (t) => {
  const { ask, titles, link, click, gallery } = setUp(t);
  await ask("/v1/report", { id: "ours-dogfight", why: "honest" });
  await gallery.ring();
  const path = link("is reported");
  for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) await ask("/v1/report", { id: "ours-dogfight", why: "honest" }, { ip });
  assert.ok((await titles()).includes("DOGFIGHT") && !(await ask(path)).data.includes("It is hidden"), "ours are never hidden by reports");
  await click(path, "no");
  assert.equal((await ask("/v1/report", { id: "ours-dogfight", why: "honest" })).status, 404);
  assert.ok(!(await titles()).includes("DOGFIGHT"));
  assert.ok((await ask(path)).data.includes("Taken out of the gallery"));
  await click(path, "yes");
  assert.ok((await titles()).includes("DOGFIGHT"));
});

test("the stop switches: the sends, then everything", async (t) => {
  const { ask, link, click, greeted, gallery } = setUp(t);
  const stop = await greeted();
  assert.ok((await ask(stop)).data.includes("None."));
  const doubt = lying();
  await ask("/v1/panels", doubt);
  await gallery.ring();
  const page = (await ask(stop)).data;
  assert.ok(page.includes(link("waits for your answer")) && page.includes(doubt.panel.title), "what waits is there too");
  await click(stop, "sends-off");
  assert.equal((await ask("/v1/panels", panel())).status, 503);
  let { data } = await ask("/v1/panels");
  assert.ok(data.open && !data.sends && data.panels.length === ours.length);
  await click(stop, "gallery-off");
  ({ data } = await ask("/v1/panels"));
  assert.ok(!data.open && data.panels.length === 0);
  assert.deepEqual((await ask("/v1/drawings?ids=ours-dogfight")).data.panels, {});
  assert.ok((await ask(stop)).data.includes("Stopped</span>"));
  await click(stop, "gallery-on");
  await click(stop, "sends-on");
  assert.equal((await ask("/v1/panels", panel())).status, 201);
});

test("the owner's list: any panel taken out and put back when they want", async (t) => {
  const { ask, titles, click, greeted } = setUp(t);
  const stop = await greeted();
  const sent = panel((data) => (data.title = "<b>MINE"));
  const { data } = await ask("/v1/panels", sent);
  assert.equal(data.answer, "online", JSON.stringify(data));
  await ask("/v1/added", { id: data.id });
  let page = (await ask(stop)).data;
  assert.ok(page.includes(`In the gallery (${ours.length + 1})`) && page.includes("Removed or refused (0)") && page.includes("Marlow · added 1 time"));
  assert.ok(page.includes("&#60;b&#62;MINE") && !page.includes("<b>MINE"));
  const said = await click(stop, `remove:${data.id}`);
  assert.deepEqual([said.status, said.headers.get("Location")], [303, `${stop}#panels`]);
  await click(stop, "remove:ours-dogfight");
  assert.ok(!(await titles()).some((title) => ["<b>MINE", "DOGFIGHT"].includes(title)));
  page = (await ask(stop)).data;
  assert.ok(page.includes(`In the gallery (${ours.length - 1})`) && page.includes("Removed or refused (2)"));
  assert.ok(page.includes(`value="add:${data.id}"`) && page.includes('value="add:ours-dogfight"'));
  // Its picture, there too when players do not see it any more.
  const picture = new RegExp(`data-panel="(/owner/${data.id}-[^"]+)"`).exec(page)[1];
  assert.equal((await ask(picture)).data.title, "<b>MINE");
  assert.equal((await ask(picture.replace(/[0-9a-f]{32}/, "0".repeat(32)))).status, 404);
  assert.equal((await click(picture, "yes")).status, 405);
  await click(stop, `add:${data.id}`);
  assert.equal((await click(stop, "add:ours-dogfight")).headers.get("Location"), `${stop}#out`);
  assert.equal((await titles()).length, ours.length + 1);
  assert.equal((await click(stop, "remove:nobody")).status, 404);
  assert.equal((await click(`/owner/${"0".repeat(32)}`, "remove:ours-dogfight")).status, 404);
  await ask("/v1/take-back", { id: data.id, key: data.key });
  assert.ok(!(await ask(stop)).data.includes("MINE"), "a player's own TAKE BACK leaves nothing");
});

test("a panel deleted for good: a player's leaves nothing, one of ours never comes back", async (t) => {
  const { ask, titles, click, greeted, gallery } = setUp(t);
  const stop = await greeted();
  const sent = panel();
  const { data } = await ask("/v1/panels", sent);
  await ask("/v1/added", { id: data.id });
  await ask("/v1/report", { id: data.id, why: "words" });
  let page = (await ask(stop)).data;
  assert.ok(page.includes(`value="delete:${data.id}"`) && page.includes("DELETE FOR GOOD"));
  assert.equal((await click(`/owner/${"0".repeat(32)}`, `delete:${data.id}`)).status, 404);
  assert.equal((await click(stop, `delete:${data.id}`)).headers.get("Location"), `${stop}#panels`);
  assert.ok(!(await titles()).includes(sent.panel.title));
  for (const table of ["panels", "added", "reports", "asked", "versions", "reasons"]) assert.equal(gallery.base.prepare(`SELECT * FROM ${table}`).all().length, 0, table);
  assert.equal((await ask("/v1/mine", { panels: [{ id: data.id, key: data.key }] })).data.panels[0].status, "gone", "its maker is told");
  assert.equal((await click(stop, `delete:${data.id}`)).status, 404);

  await click(stop, "remove:ours-dogfight");
  assert.equal((await click(stop, "delete:ours-dogfight")).headers.get("Location"), `${stop}#out`);
  assert.ok(!(await titles()).includes("DOGFIGHT"));
  page = (await ask(stop)).data;
  assert.ok(!page.includes("DOGFIGHT") && page.includes("Removed or refused (0)"));
  assert.equal((await click(stop, "add:ours-dogfight")).status, 404);
  assert.equal((await ask("/v1/added", { id: "ours-dogfight" })).status, 404);
});

test("a panel that waits can be deleted from its own page", async (t) => {
  const { ask, link, click, gallery } = setUp(t);
  await ask("/v1/panels", lying());
  await gallery.ring();
  const path = link("waits for your answer");
  assert.ok((await ask(path)).data.includes("DELETE FOR GOOD"));
  const said = await click(path, "delete");
  assert.ok(said.status === 200 && said.data.includes("<h1>Deleted"));
  assert.equal((await ask(path)).status, 404);
  assert.equal(gallery.base.prepare("SELECT * FROM panels").all().length, 0);
});

/** What the app that sent a panel is told of it. */
const mine = async (ask, { id, key }) => (await ask("/v1/mine", { panels: [{ id, key }] })).data.panels[0];

test("the very same panel never comes back once it is deleted or refused", async (t) => {
  const { ask, click, greeted, gallery } = setUp(t);
  const stop = await greeted();
  const again = async (sent, ip) => (await ask("/v1/panels", sent, { ip })).data;
  const first = panel();
  await click(stop, `delete:${(await again(first, "198.51.100.1")).id}`);
  const said = await again({ ...first, about: "Other words" }, "198.51.100.2");
  assert.deepEqual([said.answer, said.id], ["refused", undefined]);
  assert.match(said.checks.find((one) => one.id === "new").note, /taken out/);
  assert.equal((await again(panel(), "198.51.100.2")).answer, "online", "another one is welcome");

  const second = panel();
  const { id, key } = await again(second, "198.51.100.3");
  await click(stop, `remove:${id}`);
  assert.equal((await again(second, "198.51.100.3")).answer, "refused");
  await click(stop, `add:${id}`);
  assert.equal(gallery.base.prepare("SELECT * FROM banned").all().length, 1, "put back: not refused any more");
  await ask("/v1/take-back", { id, key });
  assert.equal((await again(second, "198.51.100.3")).answer, "online", "their own TAKE BACK forbids nothing");

  const third = panel();
  const refused = await again(third, "198.51.100.4");
  await click(stop, `remove:${refused.id}`);
  await ask("/v1/take-back", refused);
  assert.equal((await again(third, "198.51.100.4")).answer, "refused", "nor by taking a refused one back");
});

test("its maker is told why a panel is not accepted", async (t) => {
  const { ask, link, click, greeted, gallery } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", lying());
  await gallery.ring();
  const path = link("waits for your answer");
  assert.ok((await ask(path)).data.includes('value="no:honest"'));
  assert.equal((await click(path, "no:toString")).status, 400);
  assert.equal((await click(path, "yes:honest")).status, 400);
  assert.equal((await mine(ask, data)).status, "waiting");
  await click(path, "no:honest");
  assert.deepEqual(await mine(ask, data), { id: data.id, status: "refused", kind: "HAULING", about: "Up and down.", by: "Marlow", reason: "honest" });
  assert.ok((await ask(path)).data.includes("What you told its maker") && (await ask(stop)).data.includes("It does not do what it says"));
  await click(path, "no:broken");
  assert.equal((await mine(ask, data)).reason, "broken", "another reason");
  await click(stop, `add:${data.id}`);
  assert.deepEqual([(await mine(ask, data)).status, (await mine(ask, data)).reason], ["online", null]);
  await click(stop, `remove:${data.id}`);
  assert.equal((await mine(ask, data)).reason, null, "without a reason");
  await click(stop, `remove:${data.id}:other`);
  assert.equal((await mine(ask, data)).reason, "other");
  const page = (await ask(stop)).data;
  assert.ok(page.includes('value="remove:ours-mining"') && !page.includes("remove:ours-mining:"), "ours have no maker");
});

test("a new version keeps the panel's place and how many times it was added", async (t) => {
  const { ask, calls, gallery, greeted } = setUp(t);
  await greeted();
  const { data } = await ask("/v1/panels", panel());
  await ask("/v1/added", { id: data.id });
  const before = (await ask("/v1/panels")).data.panels.find((one) => one.id === data.id);
  const next = { ...panel(), about: "Better.", id: data.id, key: data.key };
  assert.equal((await ask("/v1/update", { ...next, key: "0".repeat(48) })).status, 404, "only by the app that sent it");
  assert.equal((await ask("/v1/update", { ...next, id: "ours-mining" })).status, 404);
  assert.equal((await ask("/v1/update", { ...next, key: "x" })).status, 400);
  const said = await ask("/v1/update", next);
  assert.deepEqual([said.status, said.data.answer, said.data.key], [200, "online", undefined]);
  const after = (await ask("/v1/panels")).data.panels.find((one) => one.id === data.id);
  assert.deepEqual(after, { ...before, title: next.panel.title, about: "Better.", version: 1 });
  assert.equal(after.added, 1);
  assert.equal((await ask(`/v1/drawings?ids=${data.id}`)).data.panels[data.id].title, next.panel.title);
  assert.equal((await ask("/v1/update", { ...next, about: "Words only." })).data.answer, "online", "the same panel, other words");
  assert.equal((await ask("/v1/update", { ...next, panel: copy(CARGO.panel) })).data.answer, "refused");
  assert.equal((await ask(`/v1/drawings?ids=${data.id}`)).data.panels[data.id].title, next.panel.title, "refused: the last good one stays");
  await gallery.ring();
  assert.equal(calls.length, 1, "nobody is bothered");
});

test("a new version in doubt, or of a refused panel, waits for the owner", async (t) => {
  const { ask, titles, link, click, gallery, calls } = setUp(t);
  const { data } = await ask("/v1/panels", panel());
  const update = async (sent) => (await ask("/v1/update", { ...sent, id: data.id, key: data.key })).data.answer;
  const doubt = lying();
  assert.equal(await update(doubt), "waiting");
  assert.ok(!(await titles()).includes(doubt.panel.title));
  assert.equal(await update(panel()), "online", "put right before the owner looked");
  assert.equal(gallery.base.prepare("SELECT * FROM asked").all().length, 0);
  await update(lying());
  await gallery.ring();
  const path = link("waits for your answer");
  await click(path, "no:honest");
  const fixed = panel();
  assert.equal(await update(fixed), "waiting", "clean, but the owner had refused it");
  assert.equal(await update(fixed), "waiting", "however many times");
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /did not accept it before/);
  assert.equal(link("waits for your answer"), path, "the same page");
  await click(path, "yes");
  assert.ok((await titles()).includes(fixed.panel.title));
});

test("a new version does not wipe what players reported", async (t) => {
  const { ask, titles, click, link, gallery } = setUp(t);
  const { data } = await ask("/v1/panels", panel());
  const report = (n) => ask("/v1/report", { id: data.id, why: "words" }, { ip: `198.51.100.${n}` });
  const update = async (sent) => (await ask("/v1/update", { ...sent, id: data.id, key: data.key })).data.answer;
  await report(1);
  assert.equal(await update(panel()), "online");
  assert.equal(gallery.base.prepare("SELECT reported FROM asked").all()[0].reported, 1, "the owner still sees it");
  await report(2);
  await report(3);
  const next = panel();
  assert.equal(await update(next), "waiting", "hidden: never back without the owner");
  await gallery.ring();
  const path = link("waits for your answer");
  assert.match((await ask(path)).data, /insulting or shocking, 3 times/);
  await click(path, "yes");
  assert.ok((await titles()).includes(next.panel.title));
});

test("a new address for the stop switches, when someone else has it", async (t) => {
  let down = false;
  const { ask, link, click, greeted } = setUp(t, { answer: () => (down ? new Response("{}", { status: 500 }) : null) });
  const stop = await greeted();
  down = true;
  assert.ok((await click(stop, "move")).data.includes("Discord does not answer"));
  assert.equal((await ask(stop)).status, 200, "never lost");
  down = false;
  const moved = await click(stop, "move");
  const next = link("own page");
  assert.ok(moved.data.includes("Address changed") && !moved.data.includes(next));
  assert.notEqual(next, stop);
  assert.deepEqual([(await ask(stop)).status, (await ask(next)).status], [404, 200]);
});

test("only the app that sent a panel can take it back", async (t) => {
  const { ask, titles, gallery } = setUp(t);
  const sent = panel();
  const { data } = await ask("/v1/panels", sent);
  assert.equal((await ask("/v1/take-back", { id: data.id, key: "0".repeat(48) })).status, 404);
  assert.equal((await ask("/v1/mine", { panels: [{ id: data.id, key: "0".repeat(48) }] })).data.panels[0].status, "gone");
  assert.equal((await ask("/v1/take-back", { id: data.id, key: data.key })).status, 200);
  assert.ok(!(await titles()).includes(sent.panel.title));
  assert.equal(gallery.base.prepare("SELECT * FROM panels").all().length, 0);
});

test("how many times a panel was added: once a day for each person", async (t) => {
  const { ask, gallery } = setUp(t);
  for (const ip of ["198.51.100.1", "198.51.100.1", "198.51.100.2"]) assert.equal((await ask("/v1/added", { id: "ours-mining" }, { ip })).status, 200);
  assert.equal((await gallery.object.answer("list")).data.panels.find((one) => one.id === "ours-mining").added, 2);
});

test("who came is forgotten every night, even when nobody comes back", async (t) => {
  const { ask, gallery } = setUp(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-05T21:30:00Z") });
  const all = (table) => gallery.base.prepare(`SELECT * FROM ${table}`).all();
  await ask("/v1/panels");
  await gallery.ring();
  assert.equal(gallery.state.alarm, null, "nobody to forget yet");
  await ask("/v1/panels", panel());
  await ask("/v1/added", { id: "ours-mining" });
  assert.equal(gallery.state.alarm, Date.parse("2027-01-06T00:00:00Z"));
  // Discord first, then the night again.
  await ask("/v1/panels", lying());
  assert.equal(gallery.state.alarm, Date.now() + 1000);
  await gallery.ring();
  assert.equal(gallery.state.alarm, Date.parse("2027-01-06T00:00:00Z"));
  assert.ok(all("counts").length > 0 && all("settings").some((one) => one.name === "salt 2027-01-05"));
  t.mock.timers.setTime(Date.parse("2027-01-06T00:00:00Z"));
  await gallery.ring();
  assert.equal(all("counts").length, 0);
  assert.ok(!all("settings").some((one) => one.name.startsWith("salt 2")));
  assert.equal(gallery.state.alarm, null, "and it sleeps");
  assert.equal(all("added").length, 1, "how many times a panel was added stays");
});

test("nobody fills the server", async (t) => {
  const { ask } = setUp(t);
  const answers = [];
  for (let i = 0; i <= DAILY_EACH; i += 1) answers.push(await ask("/v1/panels", panel()));
  assert.deepEqual(answers.map((one) => one.data.answer ?? one.status), ["online", "online", "online", "waiting", "waiting", "waiting", 429]);
  assert.equal((await ask("/v1/panels", panel(), { ip: "198.51.100.9" })).status, 201, "someone else still can");
  let last;
  for (let i = 0; i <= DAILY_OTHER; i += 1) last = await ask("/v1/added", { id: "ours-mining" });
  assert.equal(last.status, 429);
});

test("what is not a request of the app is refused", async (t) => {
  const { ask } = setUp(t);
  assert.equal((await ask("/")).status, 404);
  assert.equal((await ask("/v1/panels", undefined, { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await ask("/v1/panels", "{}", { method: "PUT" })).status, 405);
  assert.equal((await ask("/v1/panels", "x".repeat(200_000))).status, 413);
  assert.equal((await ask("/v1/panels", "{}", { headers: { "Content-Type": "text/plain" } })).status, 415);
  for (const body of ["{", "null", "5"]) assert.equal((await ask("/v1/panels", body)).status, 400);
  for (const [path, body] of [["/v1/mine", {}], ["/v1/mine", { panels: [{ id: 5 }] }], ["/v1/take-back", { id: "abc" }], ["/v1/added", { id: "../x" }], ["/v1/report", { id: "abc" }]]) assert.equal((await ask(path, body)).status, 400, path);
  assert.equal((await ask("/v1/panels", "[]")).data.answer, "refused");
  assert.equal((await ask("/constructor", {})).status, 404);
});

test("the owner's language: English first, French when they choose it, on Discord too", async (t) => {
  const { ask, link, click, greeted, gallery, calls } = setUp(t);
  const stop = await greeted();
  assert.ok((await ask(stop)).data.includes("Manage the gallery"));
  assert.equal((await click(stop, "lang:fr")).status, 303);
  assert.ok((await ask(stop)).data.includes("Gérer la galerie"));
  await ask("/v1/panels", lying());
  await gallery.ring();
  const path = link("attend ta réponse");
  assert.match(calls.at(-1).body.content, /éjecte le pilote/);
  let page = (await ask(path)).data;
  assert.ok(page.includes("ACCEPTER") && page.includes('lang="fr"'));
  assert.equal((await click(path, "lang:en")).status, 303);
  page = (await ask(path)).data;
  assert.ok(page.includes("ACCEPT<") && page.includes("ejects the pilot"), "what was said before is in both");
  assert.equal((await click(path, "lang:xx")).status, 400);
});

/** A widget and a HUD like no other. */
const widget = (label = "WHEELS") => {
  made += 1;
  const { pos, ...button } = copy(CARGO.panel.buttons.find((one) => one.label === "LANDING GEAR"));
  return { what: "widget", panel: { title: `WIDGET ${made}`, size: { w: 2, h: 1 }, buttons: [{ ...button, label: `${label} ${made}` }] }, about: "", by: "Marlow" };
};
const hud = () => {
  made += 1;
  const button = { ...copy(CARGO.panel.buttons.find((one) => one.type === "card")), label: `FUEL ${made}`, pos: { page: 0, x: 0, y: 0, w: 48, h: 27 } };
  return { what: "hud", panel: { title: `HUD ${made}`, grid: "48x27", theme: "clear", buttons: [button], hud: { width: 400, height: 200, background: "glass", opacity: 90, show: { when: "ship" } } }, kind: "FLYING", about: "", by: "" };
};

test("HUDs and widgets: in the same gallery, each with what it is", async (t) => {
  const { ask, gallery } = setUp(t);
  const [a, b, c] = [await ask("/v1/panels", hud()), await ask("/v1/panels", widget()), await ask("/v1/panels", panel())];
  assert.deepEqual([a, b, c].map((one) => one.data.answer), ["online", "online", "online"], JSON.stringify([a.data, b.data]));
  const list = (await ask("/v1/panels")).data.panels;
  const what = (said) => list.find((one) => one.id === said.data.id);
  assert.deepEqual([a, b, c].map((one) => [what(one).what, what(one).kind]), [["hud", "FLYING"], ["widget", "SWITCHES"], ["panel", "HAULING"]]);
  assert.ok(list.filter((one) => one.ours).every((one) => one.what === "panel"));
  const drawings = (await ask(`/v1/drawings?ids=${a.data.id},${b.data.id}`)).data.panels;
  assert.deepEqual([drawings[a.data.id].hud.width, drawings[b.data.id].size.w], [400, 2]);
  assert.equal((await ask("/v1/panels", { ...hud(), what: "macro" })).status, 400);
  assert.equal((await ask("/v1/panels", { ...hud(), what: "panel" })).data.answer, "refused", "it must be what it says");
  await ask("/v1/take-back", { id: b.data.id, key: b.data.key });
  assert.deepEqual(gallery.base.prepare("SELECT what FROM whats").all().map((one) => one.what), ["hud"], "nothing is left of it");
});

test("a new version stays what it was", async (t) => {
  const { ask } = setUp(t);
  const { data } = await ask("/v1/panels", hud());
  const update = async (sent) => (await ask("/v1/update", { ...sent, id: data.id, key: data.key })).data.answer;
  assert.equal(await update(hud()), "online");
  assert.equal(await update(widget()), "refused");
  assert.equal(await update(panel()), "refused");
  const now = (await ask("/v1/panels")).data.panels.find((one) => one.id === data.id);
  assert.deepEqual([now.what, now.version], ["hud", 1]);
});

test("many widgets do not keep a panel out", async (t) => {
  const { ask } = setUp(t);
  const answers = [];
  for (let i = 0; i <= DAILY_EACH; i += 1) answers.push(await ask("/v1/panels", widget()));
  assert.deepEqual(answers.map((one) => one.data.answer ?? one.status), ["online", "online", "online", "waiting", "waiting", "waiting", 429]);
  assert.equal((await ask("/v1/panels", panel())).data.answer, "online");
});

test("the owner answers for a HUD or a widget as for a panel", async (t) => {
  const { ask, titles, link, click, calls, gallery, greeted } = setUp(t);
  const stop = await greeted();
  const sent = widget();
  Object.assign(sent.panel.buttons[0], { label: "LIGHTS", key: { code: "KeyY", alt: true, rightAlt: true } });
  assert.equal((await ask("/v1/panels", sent)).data.answer, "waiting");
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /A widget waits for your answer/);
  const path = link("waits for your answer");
  const page = (await ask(path)).data;
  assert.ok(page.includes(">Widget</p>") && page.includes("ejects the pilot") && page.includes("<svg"));
  assert.ok((await ask(stop)).data.includes("Widget"));
  await click(path, "yes");
  assert.ok((await titles()).includes(sent.panel.title));
  const { data } = await ask("/v1/panels", hud());
  await ask("/v1/report", { id: data.id, why: "broken" });
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /A HUD is reported/);
  assert.ok((await ask(link("is reported"))).data.includes("It presses nothing."));
});
