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
  // Without our dashboards: DOGFIGHT is a panel of ours too.
  const titles = async () => (await ask("/v1/panels")).data.panels.filter((one) => one.what !== "dashboard").map((one) => one.title);
  /** The address in the last message on Discord that says `word`. */
  const link = (word) => new RegExp(`<${HOME}(/owner/[^>]+)>`).exec(calls.findLast((one) => one.body.content.includes(word)).body.content)[1];
  /** A button of the owner's page. */
  const click = (path, what, id, why, origin = HOME) => ask(path, { do: what, id, why }, { headers: origin ? { Origin: origin } : {} });
  /** What the owner's page shows, and one of its items. */
  const desk = async (path) => (await ask(`${path}/all`)).data;
  const item = async (path, id) => (await desk(path)).items.find((one) => one.id === id);
  /** Discord has the address of the owner's page. */
  const greeted = async () => {
    await ask("/v1/panels");
    await gallery.ring();
    return link("own page");
  };
  return { env, gallery, ask, titles, link, click, desk, item, greeted, calls, errors };
}

test("the main file exports only what Cloudflare accepts", () => {
  assert.deepEqual(Object.keys(main).sort(), ["Gallery", "Vault", "default"]);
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

test("a doubt: the owner is told on Discord, and answers on their page", async (t) => {
  const { ask, titles, link, click, item, greeted, calls, gallery } = setUp(t);
  const stop = await greeted();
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
  assert.equal(link("waits for your answer"), `${stop}#${data.id}`, "the page opens on it");

  const page = await ask(stop);
  assert.equal(page.status, 200);
  assert.ok(!/https?:\/\//.test(page.data) && !page.data.includes(sent.panel.title), "nothing from elsewhere, nothing of a player's");
  assert.deepEqual(page.data.match(/<script[^>]*>/g), ['<script type="module" src="/look/panel.js">'], "no script but ours");
  assert.match(page.data, /<link rel="icon" [^>]*href="\/look\/icon\.png">/, "the icon a shortcut on the desktop takes");
  assert.match(page.headers.get("Content-Security-Policy"), /default-src 'none'; script-src 'self';/);

  const waits = await item(stop, data.id);
  assert.deepEqual([waits.status, waits.what, waits.by, waits.about, waits.reported, waits.risks], ["waiting", "panel", "Marlow", sent.about, false, ["eject"]]);
  assert.match(waits.why[0].en, /ejects the pilot/);
  const one = (await ask(`${stop}/one/${data.id}?v=0`)).data;
  assert.equal(one.panel.buttons[0].label, "LIGHTS", "the whole panel, for its real look");
  assert.deepEqual([one.keys[0].name, one.keys[0].key, one.keys[0].risk.en, one.before], ["LIGHTS", "R ALT + Y", "ejects the pilot", null]);
  assert.deepEqual(one.checks.map((check) => check.state), ["ok", "ok", "ok", "ok", "doubt", "ok"]);
  assert.equal((await mine(ask, data)).status, "waiting", "looking changes nothing");

  const said = await click(stop, "yes", data.id);
  assert.deepEqual([said.status, said.data.items.find((other) => other.id === data.id).status], [200, "online"], "the page has the new state at once");
  assert.equal((await mine(ask, data)).status, "online");
  assert.ok((await titles()).includes(sent.panel.title));
  assert.equal(gallery.base.prepare("SELECT * FROM asked").all().length, 0);
  // They can change their mind.
  await click(stop, "no", data.id);
  assert.equal((await mine(ask, data)).status, "refused");
  assert.ok(!(await titles()).includes(sent.panel.title));
});

test("only the owner's own page answers for them", async (t) => {
  const { ask, click, gallery, greeted } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", lying());
  await gallery.ring();
  const wrong = `/owner/${"0".repeat(32)}`;
  for (const path of [wrong, `${wrong}/all`, `${wrong}/one/${data.id}`, "/owner/", "/owner/undefined", "/owner/null", `${stop}/one/nobody`, `${stop}/else`]) assert.equal((await ask(path)).status, 404, path);
  for (const what of ["yes", "delete", "undo", "gallery-off", "move"]) assert.equal((await click(wrong, what, data.id)).status, 404, what);
  for (const origin of [null, "null", "https://evil.example"]) assert.equal((await click(stop, "yes", data.id, "", origin)).status, 403, String(origin));
  for (const [what, id] of [["maybe", data.id], ["yes", "../x"], [5, data.id], ["lang:xx"]]) assert.equal((await click(stop, what, id)).status, 400, String(what));
  assert.equal((await ask(stop, "{", { headers: { Origin: HOME } })).status, 400);
  assert.equal((await ask(`${stop}/all`, {}, { headers: { Origin: HOME } })).status, 405);
  assert.equal((await click(stop, "yes")).status, 404, "nobody");
  assert.equal((await mine(ask, data)).status, "waiting");
  // What the players get says nothing of this address.
  assert.ok(!JSON.stringify([(await ask("/v1/panels")).data, data]).includes(stop.slice(-32)));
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
  assert.equal(calls.filter((one) => one.body.content.includes("waits for your answer")).length, 1, "only once the page has its address");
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
  const { ask, titles, link, click, item, greeted, calls, gallery } = setUp(t);
  const stop = await greeted();
  const sent = panel();
  const { data } = await ask("/v1/panels", sent);
  const report = (ip, why = "words") => ask("/v1/report", { id: data.id, why }, { ip });
  for (let i = 0; i < 5; i += 1) await report("198.51.100.1");
  assert.ok((await titles()).includes(sent.panel.title), "one person counts once");
  await gallery.ring();
  await report("198.51.100.1");
  assert.ok(quiet(gallery), "the same person again: no other message");
  assert.equal(link("is reported"), `${stop}#${data.id}`);
  await report("198.51.100.2", "honest");
  const seen = await item(stop, data.id);
  assert.deepEqual([seen.status, seen.reported, seen.reports], ["online", true, 2]);
  assert.ok(seen.why.some((one) => /does not do what it says, 1 time$/.test(one.en)), "the page has them all");
  await report("198.51.100.3");
  assert.equal(HIDING, 3);
  await gallery.ring();
  assert.ok(!(await gallery.object.answer("list")).data.panels.some((one) => one.title === sent.panel.title));
  assert.equal((await item(stop, data.id)).status, "hidden");
  const told = calls.filter((one) => one.body.content.includes("is reported"));
  assert.equal(told.length, 2);
  assert.match(told[1].body.content, /insulting or shocking, 2 times/);
  await click(stop, "yes", data.id);
  assert.ok((await titles()).includes(sent.panel.title));
  assert.equal(gallery.base.prepare("SELECT * FROM reports").all().length, 0);
  assert.equal((await report("198.51.100.1", "toString")).status, 404);
  assert.equal((await ask("/v1/report", { id: "nobody", why: "words" })).status, 404);
});

test("one of our own panels can be reported, taken away and put back too", async (t) => {
  const { ask, titles, click, item, greeted } = setUp(t);
  const stop = await greeted();
  for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) await ask("/v1/report", { id: "ours-dogfight", why: "honest" }, { ip });
  assert.ok((await titles()).includes("DOGFIGHT") && (await item(stop, "ours-dogfight")).why.length === 1, "ours are never hidden by reports");
  assert.equal((await click(stop, "no", "ours-dogfight", "honest")).status, 400, "ours have no maker to tell");
  await click(stop, "no", "ours-dogfight");
  assert.equal((await ask("/v1/report", { id: "ours-dogfight", why: "honest" })).status, 404);
  assert.ok(!(await titles()).includes("DOGFIGHT"));
  assert.equal((await item(stop, "ours-dogfight")).status, "gone");
  await click(stop, "undo", "ours-dogfight");
  assert.equal((await item(stop, "ours-dogfight")).reports, 3, "as it was");
  await click(stop, "no", "ours-dogfight");
  await click(stop, "yes", "ours-dogfight");
  assert.ok((await titles()).includes("DOGFIGHT"));
});

test("the stop switches: the sends, then everything", async (t) => {
  const { ask, click, desk, greeted } = setUp(t);
  const stop = await greeted();
  await click(stop, "sends-off");
  assert.equal((await ask("/v1/panels", panel())).status, 503);
  let { data } = await ask("/v1/panels");
  assert.ok(data.open && !data.sends && data.panels.length === ours.length);
  await click(stop, "gallery-off");
  ({ data } = await ask("/v1/panels"));
  assert.ok(!data.open && data.panels.length === 0);
  assert.deepEqual((await ask("/v1/drawings?ids=ours-dogfight")).data.panels, {});
  const page = await desk(stop);
  assert.deepEqual([page.open, page.sends, page.items.length], [false, false, ours.length], "the owner still sees everything");
  assert.deepEqual(page.log.map((one) => one.did), ["gallery-off", "sends-off"]);
  // The page's plain buttons, when its script does not start.
  assert.ok((await ask(stop)).data.includes('value="gallery-on"'));
  const said = await ask(stop, "do=gallery-on", { headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: HOME } });
  assert.deepEqual([said.status, said.headers.get("Location")], [303, stop]);
  await click(stop, "sends-on");
  assert.equal((await ask("/v1/panels", panel())).status, 201);
});

test("the owner's lists: any panel taken out and put back when they want", async (t) => {
  const { ask, titles, click, desk, item, greeted } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", panel((one) => (one.title = "<b>MINE")));
  assert.equal(data.answer, "online", JSON.stringify(data));
  await ask("/v1/added", { id: data.id });
  const count = async (status) => (await desk(stop)).items.filter((one) => one.status === status).length;
  assert.equal(await count("online"), ours.length + 1);
  const seen = await item(stop, data.id);
  assert.deepEqual([seen.title, seen.by, seen.added, seen.ours, seen.why], ["<b>MINE", "Marlow", 1, false, null]);
  await click(stop, "no", data.id);
  await click(stop, "no", "ours-dogfight");
  assert.ok(!(await titles()).some((title) => ["<b>MINE", "DOGFIGHT"].includes(title)));
  assert.deepEqual([await count("online"), await count("refused"), await count("gone")], [ours.length - 1, 1, 1]);
  // Its picture, there too when players do not see it any more.
  assert.equal((await ask(`${stop}/one/${data.id}`)).data.panel.title, "<b>MINE");
  await click(stop, "yes", data.id);
  await click(stop, "yes", "ours-dogfight");
  assert.equal((await ask("/v1/panels")).data.panels.length, ours.length + 1);
  assert.equal((await click(stop, "no", "nobody")).status, 404);
  await ask("/v1/take-back", { id: data.id, key: data.key });
  assert.ok(!JSON.stringify(await desk(stop)).includes("MINE"), "a player's own TAKE BACK leaves nothing, in the history either");
});

test("a panel deleted for good: a player's leaves nothing, one of ours never comes back", async (t) => {
  const { ask, titles, click, desk, greeted, gallery } = setUp(t);
  const stop = await greeted();
  const sent = panel();
  const { data } = await ask("/v1/panels", sent);
  await ask("/v1/added", { id: data.id });
  await ask("/v1/report", { id: data.id, why: "words" });
  await click(stop, "yes", data.id);
  await ask("/v1/report", { id: data.id, why: "words" }, { ip: "198.51.100.7" });
  assert.equal((await click(stop, "delete", data.id)).status, 200);
  assert.ok(!(await titles()).includes(sent.panel.title));
  for (const table of ["panels", "added", "reports", "asked", "versions", "reasons", "befores"]) assert.equal(gallery.base.prepare(`SELECT * FROM ${table}`).all().length, 0, table);
  assert.ok(!gallery.base.prepare("SELECT name FROM settings").all().some((one) => one.name.startsWith("undo")));
  assert.deepEqual((await desk(stop)).log.map((one) => [one.did, one.id, one.title]), [["delete", null, sent.panel.title]], "one line of the history says so");
  assert.equal((await mine(ask, data)).status, "gone", "its maker is told");
  for (const what of ["delete", "undo", "yes"]) assert.equal((await click(stop, what, data.id)).status, 404, what);

  await click(stop, "no", "ours-dogfight");
  await click(stop, "delete", "ours-dogfight");
  assert.ok(!(await titles()).includes("DOGFIGHT"));
  assert.ok(!(await desk(stop)).items.some((one) => one.id === "ours-dogfight"));
  for (const what of ["yes", "undo"]) assert.equal((await click(stop, what, "ours-dogfight")).status, 404, what);
  assert.equal((await ask("/v1/added", { id: "ours-dogfight" })).status, 404);
});

test("the last answer can be undone, the same day", async (t) => {
  const { ask, titles, click, desk, item, greeted, gallery } = setUp(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-05T10:00:00Z") });
  const stop = await greeted();
  const sent = lying();
  const { data } = await ask("/v1/panels", sent);
  await gallery.ring();
  const before = await desk(stop);
  t.mock.timers.setTime(Date.parse("2027-01-05T11:00:00Z"));
  for (const [what, why] of [["yes"], ["no", "honest"], ["no"]]) {
    const said = (await click(stop, what, data.id, why)).data;
    assert.equal(said.undo, data.id);
    assert.deepEqual((await click(stop, "undo", data.id)).data, before, `${what} ${why}`);
    assert.equal(gallery.base.prepare("SELECT * FROM banned").all().length, 0);
  }
  assert.ok(quiet(gallery), "Discord is not told again");
  assert.equal((await click(stop, "undo", data.id)).status, 404, "once");
  // What was refused, put back, and refused again as it was.
  await click(stop, "no", data.id, "broken");
  await click(stop, "yes", data.id);
  assert.ok((await titles()).includes(sent.panel.title));
  await click(stop, "undo", data.id);
  const back = await item(stop, data.id);
  assert.deepEqual([back.status, back.reason], ["refused", "broken"]);
  assert.equal((await ask("/v1/panels", sent, { ip: "198.51.100.8" })).data.answer, "refused");
  // Not once its maker changed it, nor the day after.
  await click(stop, "yes", data.id);
  await ask("/v1/update", { ...panel(), id: data.id, key: data.key });
  assert.equal((await click(stop, "undo", data.id)).status, 404, "another version");
  await click(stop, "no", data.id);
  t.mock.timers.setTime(Date.parse("2027-01-06T00:00:00Z"));
  await gallery.ring();
  assert.equal((await click(stop, "undo", data.id)).status, 404, "the day after");
});

test("the history: who did what, for 30 days, never who sent it", async (t) => {
  const { ask, click, desk, greeted, gallery } = setUp(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-05T10:00:00Z") });
  const stop = await greeted();
  const { data } = await ask("/v1/panels", panel());
  await ask("/v1/panels", { ...panel((one) => (one.title = "FREE")), about: "see https://x.example" });
  await ask("/v1/panels", { panel: { title: { a: 1 } } });
  await ask("/v1/report", { id: data.id, why: "broken" });
  await click(stop, "no", data.id, "broken");
  await click(stop, "yes", data.id);
  const { log } = await desk(stop);
  assert.deepEqual(log.map((one) => [one.who, one.did]), [["you", "back"], ["you", "gone"], ["players", "reported"], ["robot", "refused"], ["robot", "refused"], ["robot", "online"]]);
  assert.deepEqual([log[4].title, log[4].id, log[4].why[0].en], ["FREE", null, "There is a link in it"]);
  assert.match(log[4].why[0].fr, /^il n'est pas correct : /);
  assert.equal(log[3].title, "", "a title that is not text");
  assert.equal(log[1].why[0].en, "It is empty, broken or hard to read");
  assert.ok(!JSON.stringify(log).includes("203.0.113"));
  t.mock.timers.setTime(Date.parse("2027-02-04T09:00:00Z"));
  await gallery.ring();
  assert.equal((await desk(stop)).log.length, 6);
  t.mock.timers.setTime(Date.parse("2027-02-05T00:00:00Z"));
  await gallery.ring();
  assert.equal((await desk(stop)).log.length, 0);
});

/** What the app that sent a panel is told of it. */
const mine = async (ask, { id, key }) => (await ask("/v1/mine", { panels: [{ id, key }] })).data.panels[0];

test("the very same panel never comes back once it is deleted or refused", async (t) => {
  const { ask, click, greeted, gallery } = setUp(t);
  const stop = await greeted();
  const again = async (sent, ip) => (await ask("/v1/panels", sent, { ip })).data;
  const first = panel();
  await click(stop, "delete", (await again(first, "198.51.100.1")).id);
  const said = await again({ ...first, about: "Other words" }, "198.51.100.2");
  assert.deepEqual([said.answer, said.id], ["refused", undefined]);
  assert.match(said.checks.find((one) => one.id === "new").note, /taken out/);
  assert.equal((await again(panel(), "198.51.100.2")).answer, "online", "another one is welcome");

  const second = panel();
  const { id, key } = await again(second, "198.51.100.3");
  await click(stop, "no", id);
  assert.equal((await again(second, "198.51.100.3")).answer, "refused");
  await click(stop, "yes", id);
  assert.equal(gallery.base.prepare("SELECT * FROM banned").all().length, 1, "put back: not refused any more");
  await ask("/v1/take-back", { id, key });
  assert.equal((await again(second, "198.51.100.3")).answer, "online", "their own TAKE BACK forbids nothing");

  const third = panel();
  const refused = await again(third, "198.51.100.4");
  await click(stop, "no", refused.id);
  await ask("/v1/take-back", refused);
  assert.equal((await again(third, "198.51.100.4")).answer, "refused", "nor by taking a refused one back");
});

test("its maker is told why a panel is not accepted", async (t) => {
  const { ask, click, item, greeted } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", lying());
  for (const [what, why] of [["no", "toString"], ["yes", "honest"], ["no", 5]]) assert.equal((await click(stop, what, data.id, why)).status, 400, String(why));
  assert.equal((await mine(ask, data)).status, "waiting");
  await click(stop, "no", data.id, "honest");
  const { at, title, ...said } = await mine(ask, data);
  assert.deepEqual(said, { id: data.id, status: "refused", what: "panel", kind: "HAULING", about: "Up and down.", by: "Marlow", added: 0, version: 0, reason: "honest" });
  assert.ok(at > 0 && title.startsWith("RUN "));
  assert.equal((await item(stop, data.id)).reason, "honest");
  await click(stop, "no", data.id, "broken");
  assert.equal((await mine(ask, data)).reason, "broken", "another reason");
  await click(stop, "yes", data.id);
  assert.deepEqual([(await mine(ask, data)).status, (await mine(ask, data)).reason], ["online", null]);
  await click(stop, "no", data.id);
  assert.equal((await mine(ask, data)).reason, null, "without a reason");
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
  const { ask, titles, click, item, greeted, gallery, calls } = setUp(t);
  const stop = await greeted();
  const { data } = await ask("/v1/panels", panel());
  const update = async (sent) => (await ask("/v1/update", { ...sent, id: data.id, key: data.key })).data.answer;
  const one = async () => (await ask(`${stop}/one/${data.id}`)).data;
  const doubt = lying();
  assert.equal(await update(doubt), "waiting");
  assert.ok(!(await titles()).includes(doubt.panel.title));
  assert.equal(await update(panel()), "online", "put right before the owner looked");
  assert.equal(gallery.base.prepare("SELECT * FROM asked").all().length, 0);
  const bad = lying();
  await update(bad);
  await gallery.ring();
  assert.equal((await one()).before, null, "nothing was refused yet");
  await click(stop, "no", data.id, "honest");
  const fixed = panel();
  assert.equal(await update(fixed), "waiting", "clean, but the owner had refused it");
  assert.equal(await update(fixed), "waiting", "however many times");
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /did not accept it before/);
  const seen = await one();
  assert.deepEqual([(await item(stop, data.id)).before, seen.before.title, seen.panel.title], [true, bad.panel.title, fixed.panel.title], "both are there, to compare");
  await click(stop, "yes", data.id);
  assert.ok((await titles()).includes(fixed.panel.title));
  assert.equal((await one()).before, null);
  await click(stop, "undo", data.id);
  assert.equal((await one()).before.title, bad.panel.title);
});

test("a new version does not wipe what players reported", async (t) => {
  const { ask, titles, click, item, greeted, gallery } = setUp(t);
  const stop = await greeted();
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
  assert.match((await item(stop, data.id)).why.at(-2).en, /insulting or shocking, 3 times/);
  await click(stop, "yes", data.id);
  assert.ok((await titles()).includes(next.panel.title));
});

test("a new address for the owner's page, when someone else has it", async (t) => {
  let down = false;
  const { ask, link, click, greeted } = setUp(t, { answer: () => (down ? new Response("{}", { status: 500 }) : null) });
  const stop = await greeted();
  down = true;
  assert.deepEqual([(await click(stop, "move")).status, (await ask(stop)).status], [502, 200], "never lost");
  down = false;
  const moved = await click(stop, "move");
  const next = link("own page");
  assert.deepEqual(moved.data, { moved: true }, "the page does not say the new one");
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
  assert.equal(gallery.state.alarm, Date.parse("2027-01-07T00:00:00Z"), "the history stays, and is cleaned each night");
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
  assert.ok((await ask(stop)).data.includes('lang="en"'));
  assert.equal((await click(stop, "lang:fr")).data.lang, "fr");
  assert.ok((await ask(stop)).data.includes('lang="fr"'));
  await ask("/v1/panels", lying());
  await gallery.ring();
  assert.ok(link("attend ta réponse").startsWith(stop));
  assert.match(calls.at(-1).body.content, /éjecte le pilote/);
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
  for (const what of ["panel", "hud", "dashboard", "widget", "theme"]) assert.ok(list.some((one) => one.ours && one.what === what), `some of ours: ${what}`);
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
  const { ask, titles, click, item, calls, gallery, greeted } = setUp(t);
  const stop = await greeted();
  const sent = widget();
  Object.assign(sent.panel.buttons[0], { label: "LIGHTS", key: { code: "KeyY", alt: true, rightAlt: true } });
  const { data: first } = await ask("/v1/panels", sent);
  assert.equal(first.answer, "waiting");
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /A widget waits for your answer/);
  const seen = await item(stop, first.id);
  assert.deepEqual([seen.what, seen.kind, seen.risks], ["widget", "SWITCHES", ["eject"]]);
  await click(stop, "yes", first.id);
  assert.ok((await titles()).includes(sent.panel.title));
  const { data } = await ask("/v1/panels", hud());
  await ask("/v1/report", { id: data.id, why: "broken" });
  await gallery.ring();
  assert.match(calls.at(-1).body.content, /A HUD is reported/);
  assert.equal((await item(stop, data.id)).what, "hud");
  const one = (await ask(`${stop}/one/${data.id}`)).data;
  assert.deepEqual([one.keys, one.panel.hud.width], [[], 400]);
  assert.ok(one.checks.every((check) => check.state === "ok"));
});

test("a theme goes in the same gallery, can change, and has its own count for the day", async (t) => {
  const { ask } = setUp(t);
  const read = async () => (await ask("/v1/panels")).data.panels;
  const look = structuredClone(ours.find((one) => one.id === "ours-theme-ice-field").panel.look);
  const theme = (edge) => ({ what: "theme", panel: { title: "MY ICE", look: { ...look, colors: { ...look.colors, edge } } }, about: "", by: "Marlow" });
  const sent = await ask("/v1/panels", theme("#112233"));
  assert.equal(sent.data.answer, "online");
  const found = (await read()).find((one) => one.id === sent.data.id);
  assert.deepEqual([found.what, found.kind, found.risks, found.version], ["theme", "DARK", [], 0]);
  const again = await ask("/v1/update", { ...theme("#223344"), id: sent.data.id, key: sent.data.key });
  assert.equal(again.data.answer, "online");
  assert.equal((await ask("/v1/panels", theme("#223344"))).data.answer, "refused", "the very same");
  assert.equal((await read()).find((one) => one.id === sent.data.id).version, 1);
});
