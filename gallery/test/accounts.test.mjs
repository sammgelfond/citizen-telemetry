import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { fakeDiscord, fakeGallery, fakeObjects } from "../local.mjs";
import { DAILY_LOGINS, DAILY_SAVES, LOGIN_MS } from "../src/accounts.mjs";
import { ours } from "../src/ours.mjs";
import { KEPT, MAX_LOGBOOK, MAX_SETTINGS } from "../src/vault.mjs";
import worker, { Gallery, Vault } from "../src/worker.mjs";

const HOME = "https://gallery.example";
const DISCORD = "https://discord.example";
const PORT = 51234;
const sha = (text) => createHash("sha256").update(text).digest("hex");
const DAY_MS = 24 * 3600_000;

let made = 0;
/** A panel like no other. */
function panel() {
  const data = structuredClone(ours.find((one) => one.id === "ours-cargo-run").panel);
  made += 1;
  data.title = `RUN ${made}`;
  data.buttons.splice(0, 4);
  data.buttons[4].state = { field: `made.up.${made}`, activeValue: null };
  return { panel: data, kind: "HAULING", about: "Up.", by: "Marlow" };
}

/** Never the real Discord: `asked` is what our server asks of the made-up one. */
function setUp(t, { env: more = {}, discord = null } = {}) {
  const asked = [];
  const signIn = fakeDiscord();
  t.mock.method(globalThis, "fetch", async (url, { body, headers }) => {
    assert.ok(url.startsWith(DISCORD), url);
    asked.push({ url, body, headers });
    return discord?.(url) ?? signIn(url, body, headers.Authorization);
  });
  const errors = t.mock.method(console, "error", () => {}).mock;
  const env = { ADDRESS: HOME, DISCORD_SITE: DISCORD, DISCORD_ID: "77", DISCORD_SECRET: "our-secret", ACCOUNT_KEY: "k".repeat(40), ...more };
  env.GALLERY = fakeGallery(Gallery, env);
  env.VAULT = fakeObjects(Vault, env);
  const ask = async (path, body, { ip = "203.0.113.5" } = {}) => {
    const said = await worker.fetch(new Request(`${HOME}${path}`, {
      method: body === undefined ? "GET" : "POST", headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), "CF-Connecting-IP": ip }, body: body && JSON.stringify(body), redirect: "manual"
    }), env);
    return { status: said.status, headers: said.headers, data: said.headers.get("Content-Type")?.includes("json") ? await said.json() : await said.text() };
  };
  /** The app asks for an address, and the browser opens it: the links of Discord's page. */
  const open = async (proof) => {
    const { data } = await ask("/v1/login", { challenge: sha(proof), port: PORT });
    const page = await signIn(data.url).text();
    return { ...data, links: [...page.matchAll(/href="([^"]+)"/g)].map(([, link]) => new URL(link.replaceAll("&amp;", "&"))) };
  };
  /** What the browser is sent on to, after the link number `which` of that page. */
  const press = async (links, which) => {
    const said = await ask(`${links[which].pathname}${links[which].search}`);
    return { status: said.status, headers: said.headers, page: said.data, to: said.headers.get("Location") && new URL(said.headers.get("Location")) };
  };
  /** A connected app, for player 0 or 1. */
  const connect = async (which = 0) => {
    const proof = sha(`proof ${(made += 1)}`);
    const { state, links } = await open(proof);
    const { to } = await press(links, which);
    return (await ask("/v1/login/finish", { state, ticket: to.searchParams.get("ticket"), proof })).data.session;
  };
  const rows = (table) => env.GALLERY.base.prepare(`SELECT * FROM ${table}`).all();
  return { env, ask, open, press, connect, rows, asked, errors };
}

test("a player connects: Discord says who they are, and nearly nothing is kept", async (t) => {
  const { ask, open, press, rows, asked, env } = setUp(t);
  const proof = sha("mine");
  const { url, state, links } = await open(proof);
  const wanted = new URL(url);
  assert.equal(`${wanted.origin}${wanted.pathname}`, `${DISCORD}/oauth2/authorize`);
  assert.deepEqual([wanted.searchParams.get("scope"), wanted.searchParams.get("redirect_uri"), wanted.searchParams.get("code_challenge_method")], ["identify", `${HOME}/login/back`, "S256"]);
  const { status, to, headers } = await press(links, 0);
  assert.deepEqual([status, to.origin, to.pathname, to.searchParams.get("state")], [303, `http://127.0.0.1:${PORT}`, "/account/back", state], "only ever to the PC the browser is on");
  assert.equal(headers.get("Referrer-Policy"), "no-referrer");
  assert.deepEqual(asked.map((one) => one.url.replace(`${DISCORD}/api/`, "")), ["oauth2/token", "users/@me", "oauth2/token/revoke"], "the token is given back");
  assert.match(asked[2].body, /token=token-100001/);

  const ticket = to.searchParams.get("ticket");
  assert.equal((await ask("/v1/login/finish", { state, ticket, proof: sha("somebody else") })).status, 404, "only the app that started");
  assert.equal((await ask("/v1/login/finish", { state, ticket: sha("x").slice(0, 48), proof })).status, 404);
  const { data } = await ask("/v1/login/finish", { state, ticket, proof });
  assert.match(data.session, /^[0-9a-f]{64}$/);
  assert.equal((await ask("/v1/login/finish", { state, ticket, proof })).status, 404, "once only");
  assert.deepEqual((await ask("/v1/mine", { panels: [], session: data.session })).data, { panels: [], session: true, account: [] });

  const kept = JSON.stringify(["accounts", "sessions", "logins", "owners", "counts", "settings"].map(rows));
  for (const secret of ["100001", "Kestrel", "face", "203.0.113", "token", data.session, proof, ticket, env.ACCOUNT_KEY]) assert.ok(!kept.includes(secret), secret);
  assert.deepEqual([rows("logins").length, Object.keys(rows("accounts")[0])], [0, ["id", "who", "at", "bytes"]]);
});

test("the same player on another PC has the same account, another player another one", async (t) => {
  const { connect, rows } = setUp(t);
  await connect(0);
  await connect(0);
  assert.deepEqual([rows("accounts").length, rows("sessions").length], [1, 2]);
  await connect(1);
  assert.equal(rows("accounts").length, 2);
});

test("a no, a late one, or Discord that does not answer: nobody is connected", async (t) => {
  let down = false;
  const { ask, open, press, rows, errors } = setUp(t, { discord: () => (down ? new Response("no", { status: 500 }) : null) });
  const no = await open(sha("a"));
  assert.equal((await press(no.links, 2)).to.searchParams.get("problem"), "no");
  const again = await press(no.links, 0);
  assert.deepEqual([again.status, again.to], [404, null], "one answer for each address");
  assert.match(again.page, /took too long/);
  down = true;
  const broken = await open(sha("b"));
  assert.equal((await press(broken.links, 0)).to.searchParams.get("problem"), "down");
  assert.ok(!errors.calls.map((call) => call.arguments.join(" ")).join(" ").includes("100001"));
  down = false;
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const late = await open(sha("c"));
  t.mock.timers.tick(LOGIN_MS + 1);
  assert.equal((await press(late.links, 0)).status, 404);
  assert.equal((await ask("/login/back?state=zz&code=1")).status, 404);
  assert.equal((await ask("/login/back")).status, 404);
  assert.equal(rows("accounts").length, 0);
});

test("without its secrets, there is no account, and the gallery works", async (t) => {
  for (const missing of ["DISCORD_ID", "DISCORD_SECRET", "ACCOUNT_KEY"]) {
    const { ask } = setUp(t, { env: { [missing]: undefined } });
    assert.equal((await ask("/v1/login", { challenge: sha("a"), port: PORT })).status, 503, missing);
    assert.equal((await ask("/v1/panels", panel())).status, 201);
    t.mock.restoreAll();
  }
});

test("what an app asks to connect is checked, and counted", async (t) => {
  const { ask } = setUp(t);
  for (const wrong of [{ port: PORT }, { challenge: sha("a") }, { challenge: sha("a"), port: 80 }, { challenge: sha("a"), port: "51234" }, { challenge: sha("a"), port: 51234.5 }, { challenge: "x", port: PORT }]) {
    assert.equal((await ask("/v1/login", wrong)).status, 400, JSON.stringify(wrong));
  }
  for (let i = 0; i < DAILY_LOGINS; i += 1) assert.equal((await ask("/v1/login", { challenge: sha("a"), port: PORT })).status, 200);
  assert.equal((await ask("/v1/login", { challenge: sha("a"), port: PORT })).status, 429);
  assert.equal((await ask("/v1/login", { challenge: sha("a"), port: PORT }, { ip: "198.51.100.9" })).status, 200);
});

test("what was shared before goes in the account by its key, and is found on another PC", async (t) => {
  const { ask, connect, env } = setUp(t);
  const sent = (await ask("/v1/panels", panel())).data;
  const other = (await ask("/v1/panels", panel(), { ip: "198.51.100.9" })).data;
  const session = await connect(0);
  assert.equal((await ask("/v1/account/attach", { session, panels: [{ id: sent.id, key: sent.key }, { id: other.id, key: sent.key }] })).data.tied, 1, "only with its own key");
  const elsewhere = await connect(0);
  const mine = (await ask("/v1/mine", { panels: [], session: elsewhere })).data.account;
  assert.deepEqual(mine.map((one) => [one.id, one.status, one.what, one.version]), [[sent.id, "online", "panel", 0]]);
  // Another player cannot do anything with it, nor take it in their account with its key.
  const stranger = await connect(1);
  const change = { ...panel(), id: sent.id };
  assert.equal((await ask("/v1/update", { ...change, session: stranger })).status, 404);
  assert.equal((await ask("/v1/take-back", { id: sent.id, session: stranger })).status, 404);
  assert.deepEqual((await ask("/v1/account/drawings", { session: stranger, ids: [sent.id] })).data.panels, {});
  await ask("/v1/account/attach", { session: stranger, panels: [{ id: sent.id, key: sent.key }] });
  assert.equal(env.GALLERY.base.prepare("SELECT COUNT(DISTINCT account) AS n FROM owners").get().n, 1);
  // The other PC changes it without its key.
  const { data } = await ask("/v1/update", { ...change, session: elsewhere });
  assert.deepEqual([data.answer, data.version], ["online", 1]);
  assert.equal((await ask("/v1/account/drawings", { session: elsewhere, ids: [sent.id, other.id] })).data.panels[sent.id].title, change.panel.title);
  assert.equal((await ask("/v1/take-back", { id: sent.id, session: elsewhere })).status, 200);
  assert.deepEqual((await ask("/v1/mine", { panels: [{ id: sent.id, key: sent.key }], session })).data, { panels: [{ id: sent.id, status: "gone" }], session: true, account: [] });
});

test("what is shared while connected is in the account at once; a connection that ended does not stop it", async (t) => {
  const { ask, connect } = setUp(t);
  const session = await connect();
  const { data } = await ask("/v1/panels", { ...panel(), session });
  assert.equal(data.session, true);
  assert.deepEqual((await ask("/v1/mine", { panels: [], session })).data.account.map((one) => one.id), [data.id]);
  assert.equal((await ask("/v1/account/leave", { session })).status, 200);
  const after = await ask("/v1/panels", { ...panel(), session });
  assert.deepEqual([after.status, after.data.session], [201, false]);
  assert.equal((await ask("/v1/mine", { panels: [], session })).data.session, false);
  for (const [path, body] of [["update", { ...panel(), id: data.id }], ["take-back", { id: data.id }], ["account/attach", { panels: [] }], ["account/drawings", { ids: [] }], ["account/saves", {}], ["account/save", { settings: "AAAA", logbook: null }], ["account/delete", { shares: "all" }]]) {
    assert.equal((await ask(`/v1/${path}`, { ...body, session })).status, 401, path);
  }
  assert.equal((await ask("/v1/panels", { ...panel(), session: "x" })).status, 400);
  assert.equal((await ask("/v1/take-back", { id: data.id })).status, 400);
});

test("the last saves are kept, the LOGBOOK apart, and only for their player", async (t) => {
  const { ask, connect, env, rows } = setUp(t);
  const session = await connect(0);
  const save = async (settings, logbook = null) => (await ask("/v1/account/save", { session, settings, logbook })).data;
  assert.deepEqual((await ask("/v1/account/saves", { session })).data, { saves: [] });
  const first = await save("AAAA");
  assert.deepEqual([first.saves.length, first.saves[0].id, first.saves[0].bytes, first.saves[0].logbook], [1, first.id, 3, false]);
  assert.ok(!("bytes" in first));
  for (const text of ["BBBB", "CCCC", "DDDDDDDD"]) await save(text, "EEEE");
  const { saves } = (await ask("/v1/account/saves", { session: await connect(0) })).data;
  assert.deepEqual([saves.length, saves[0].bytes, saves[0].logbook], [KEPT, 9, true], "from any PC of theirs");
  assert.deepEqual((await ask("/v1/account/get", { session, id: saves[0].id })).data, { settings: "DDDDDDDD", logbook: "EEEE" });
  assert.equal((await ask("/v1/account/get", { session, id: first.id })).status, 404, "the oldest left");
  assert.equal((await ask("/v1/account/get", { session: await connect(1), id: saves[0].id })).status, 404, "somebody else's");
  assert.deepEqual([rows("accounts")[0].bytes, env.GALLERY.object.store.setting("saved")], [28, "28"]);

  const without = (await ask("/v1/account/no-logbook", { session })).data.saves;
  assert.ok(without.length === KEPT && without.every((one) => !one.logbook));
  assert.equal((await ask("/v1/account/get", { session, id: saves[0].id })).data.logbook, null, "erased, not hidden");
  assert.equal((await ask("/v1/account/drop", { session, id: saves[0].id })).data.saves.length, KEPT - 1);
  assert.equal(env.GALLERY.object.store.setting("saved"), "8");
});

test("a save that is too big, not packed, or one too many today is refused", async (t) => {
  const { ask, connect, env } = setUp(t);
  const session = await connect();
  const status = async (settings, logbook = null) => (await ask("/v1/account/save", { session, settings, logbook })).status;
  assert.equal(await status("A".repeat(MAX_SETTINGS), "A".repeat(MAX_LOGBOOK)), 200);
  assert.equal(await status("A".repeat(MAX_SETTINGS + 4)), 400);
  assert.equal(await status("A".repeat(MAX_SETTINGS + MAX_LOGBOOK + 5000)), 413);
  for (const wrong of ["", "<script>", 5, null]) assert.equal(await status(wrong), 400, String(wrong));
  assert.equal(await status("AAAA", undefined), 200);
  assert.equal((await ask("/v1/account/save", { session, settings: "AAAA" })).status, 400, "it says there is no LOGBOOK");
  for (let i = 2; i < DAILY_SAVES; i += 1) assert.equal(await status("AAAA"), 200);
  assert.equal(await status("AAAA"), 429);
  env.GALLERY.object.store.setting("saved", String(5 * 1024 ** 3));
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + DAY_MS });
  assert.equal(await status("AAAA"), 503, "the free plan is nearly full");
});

test("a deleted account leaves nothing, and its shares go or stay as the player says", async (t) => {
  for (const shares of ["all", "keep"]) {
    const { ask, connect, rows, env } = setUp(t);
    const session = await connect(0);
    const elsewhere = await connect(0);
    const { data } = await ask("/v1/panels", { ...panel(), session });
    await ask("/v1/account/save", { session, settings: "AAAA", logbook: "AAAA" });
    assert.equal((await ask("/v1/account/delete", { session })).status, 400, "they choose");
    assert.equal((await ask("/v1/account/delete", { session, shares })).status, 200);
    assert.deepEqual(["accounts", "sessions", "owners"].map((table) => rows(table).length), [0, 0, 0]);
    assert.equal(env.GALLERY.object.store.setting("saved"), "0");
    const [[where, vault]] = env.VAULT.all;
    assert.match(where, /^eu /, "kept in Europe");
    assert.equal(vault.base.prepare("SELECT COUNT(*) AS n FROM sqlite_master").get().n, 0, "not even its table");
    assert.equal((await ask("/v1/account/saves", { session: elsewhere })).status, 401, "on every PC");
    const [mine] = (await ask("/v1/mine", { panels: [{ id: data.id, key: data.key }] })).data.panels;
    assert.equal(mine.status, shares === "all" ? "gone" : "online", "and the key still changes it");
    assert.deepEqual((await ask("/v1/account/saves", { session: await connect(0) })).data.saves, [], "a new account starts empty");
    t.mock.restoreAll();
  }
});

test("the night ends what nobody uses", async (t) => {
  const { ask, connect, open, rows, env } = setUp(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  await connect(0);
  const kept = await connect(1);
  await ask("/v1/account/save", { session: kept, settings: "AAAA", logbook: null });
  await open(sha("never finished"));
  assert.equal(rows("logins").length, 1);
  t.mock.timers.tick(DAY_MS);
  await env.GALLERY.ring();
  assert.deepEqual([rows("logins").length, rows("sessions").length, rows("accounts").length], [0, 2, 2]);
  t.mock.timers.tick(181 * DAY_MS);
  await env.GALLERY.ring();
  assert.deepEqual([rows("sessions").length, rows("accounts").length], [0, 2]);
  t.mock.timers.tick(200 * DAY_MS);
  await env.GALLERY.ring();
  assert.deepEqual(rows("accounts").map((one) => one.bytes > 0), [true], "only the empty one goes");
  t.mock.timers.tick(400 * DAY_MS);
  await env.GALLERY.ring();
  assert.equal(env.VAULT.all.size, 1, "the night looks where they were saved");
  const [vault] = env.VAULT.all.values();
  assert.deepEqual([rows("accounts").length, vault.base.prepare("SELECT COUNT(*) AS n FROM sqlite_master").get().n, env.GALLERY.object.store.setting("saved")], [0, 0, "0"], "then what nobody came back to");
});

test("the owner's page never says who has an account", async (t) => {
  const { ask, connect, env, rows } = setUp(t);
  const session = await connect();
  await ask("/v1/panels", { ...panel(), session });
  env.GALLERY.object.store.setting("owner", "a".repeat(32));
  const desk = JSON.stringify((await ask(`/owner/${"a".repeat(32)}/all`)).data);
  assert.ok(desk.includes(`RUN ${made}`) && !desk.includes(rows("accounts")[0].id) && !desk.includes(rows("accounts")[0].who));
});
