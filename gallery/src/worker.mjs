/**
 * The gallery's server (Cloudflare Workers, free plan): cockpit panels, HUDs and widgets players share, without an account.
 * An optional one, with Discord (`accounts.mjs`), finds them on any PC, and keeps the player's settings (`vault.mjs`).
 *
 * A robot (`robot.mjs`) accepts, refuses, or asks the owner, who answers on a page (`page.mjs`) whose secret address goes to
 * a private Discord channel. Without its secret, DISCORD_WEBHOOK, the gallery still works, and what is in doubt waits.
 */
import { scrambled, whoIs } from "./discord.mjs";
import { insert } from "./insert.mjs";
import { ours } from "./ours.mjs";
import { WHATS } from "./panel.mjs";
import { headers, latePage, nothingPage, ownerPage } from "./page.mjs";
import { sender } from "./sender.mjs";
import { Store } from "./store.mjs";
import { tell } from "./tools.mjs";
import { askSaves, MAX_LOGBOOK, MAX_SETTINGS, Saves } from "./vault.mjs";

// Cloudflare refuses a main file that exports anything but its handler and its classes.

const MAX_BODY = 128 * 1024;
const MAX_SAVE = MAX_SETTINGS + MAX_LOGBOOK + 1024;
const MAX_AT_ONCE = 12;
const LIST_SECONDS = 60;
const ID = /^[a-z0-9-]{3,40}$/;
const SECRET = /^[0-9a-f]{16,64}$/;

const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** The body's text, or null past `max`: its announced length is not trusted. */
async function readBody(request, max = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

/** The owner's page: a GET only shows, a button's POST does. */
async function owner(request, pathname, ask) {
  const { origin } = new URL(request.url);
  const show = (html, status = 200) => new Response(html, { status, headers: headers(origin) });
  const [, secret, part, id] = /^\/owner\/([0-9a-f]{32})(?:\/(all|one\/([a-z0-9-]{3,40})))?$/.exec(pathname) ?? [];
  if (!secret) return show(nothingPage(), 404);
  if (part) {
    if (request.method !== "GET") return reply(405, { error: "method" });
    const { status, data } = await (id ? ask("one", { secret, id }) : ask("desk", { secret }));
    // The page asks for one of them with its version in the address.
    return id && status === 200 ? Response.json(data, { headers: { "Cache-Control": "private, max-age=86400" } }) : reply(status, status === 200 ? data : { error: "not-found" });
  }
  if (request.method === "GET") {
    const { status, data } = await ask("desk", { secret });
    return status === 200 ? show(ownerPage(data)) : show(nothingPage(), 404);
  }
  if (request.method !== "POST") return reply(405, { error: "method" });
  // Only the page's own buttons.
  if (request.headers.get("Origin") !== origin) return reply(403, { error: "origin" });
  const body = (await readBody(request)) ?? "";
  const plain = !request.headers.get("Content-Type")?.startsWith("application/json");
  let button = null;
  try {
    button = plain ? { do: new URLSearchParams(body).get("do") } : JSON.parse(body);
  } catch {
    // Not JSON.
  }
  if (typeof button?.do !== "string" || (button.id !== undefined && !ID.test(button.id))) return reply(400, { error: "request" });
  const { status, data } = await ask("turn", { secret, what: button.do, id: button.id ?? "", why: button.why });
  listed = { at: 0, text: "" };
  // Shown again by a GET: reloading the page never answers twice.
  if (plain && status === 200) return new Response(null, { status: 303, headers: { Location: pathname, "Cache-Control": "no-store" } });
  return reply(status, status === 404 && !data.error ? { error: "address" } : data);
}

const owned = (one) => ID.test(one?.id) && SECRET.test(one?.key);
const SESSION = /^[0-9a-f]{64}$/;
/** Theirs by its key, or by their account. */
const theirs = (one) => owned(one) || (ID.test(one?.id) && one.key === undefined && SESSION.test(one.session));
/** A panel may be sent without an account; a wrong one is not a way in. */
const maybe = ({ session }) => session === undefined || SESSION.test(session);
const list = (panels) => Array.isArray(panels) && panels.length <= 100 && panels.every(owned);
const keys = (panels) => panels.map(({ id, key }) => ({ id, key }));
/** What each request may hold, or null. */
const READ = {
  "/v1/panels": (data) => (WHATS.includes(data.what ?? "panel") && maybe(data) ? ["send", { session: data.session, what: data.what ?? "panel", panel: data.panel, by: data.by, kind: data.kind, about: data.about }] : null),
  "/v1/update": (data) => (theirs(data) ? ["update", { id: data.id, key: data.key, session: data.session, panel: data.panel, by: data.by, kind: data.kind, about: data.about }] : null),
  "/v1/mine": (data) => (list(data.panels) && maybe(data) ? ["mine", { panels: keys(data.panels), session: data.session }] : null),
  "/v1/take-back": (data) => (theirs(data) ? ["takeBack", { id: data.id, key: data.key, session: data.session }] : null),
  "/v1/added": (data) => (ID.test(data.id) ? ["added", data.id] : null),
  "/v1/report": (data) => (ID.test(data.id) && typeof data.why === "string" ? ["report", { id: data.id, why: data.why }] : null),
  "/v1/login": ({ challenge, port }) => (SESSION.test(challenge) && Number.isInteger(port) && port >= 1024 && port <= 65535 ? ["start", { challenge, port }] : null),
  "/v1/login/finish": ({ state, ticket, proof }) => ([state, ticket, proof].every((one) => SECRET.test(one)) ? ["finish", { state, ticket, proof }] : null),
  "/v1/account/leave": ({ session }) => (SESSION.test(session) ? ["leave", { session }] : null),
  "/v1/account/attach": ({ session, panels }) => (SESSION.test(session) && list(panels) ? ["attach", { session, panels: keys(panels) }] : null),
  "/v1/account/drawings": ({ session, ids }) => (SESSION.test(session) && Array.isArray(ids) && ids.length <= MAX_AT_ONCE && ids.every((id) => ID.test(id)) ? ["ownDrawings", { session, ids }] : null)
};

/** `account` asks for the account, `ask` tells the gallery, `vault` the saves of that account. */
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const packed = (text, max) => typeof text === "string" && text.length <= max && BASE64.test(text);
const SAVES = {
  "/v1/account/saves": () => ({ what: "list" }),
  "/v1/account/save": ({ settings, logbook }) => (packed(settings, MAX_SETTINGS) && (logbook === null || packed(logbook, MAX_LOGBOOK)) ? { what: "save", settings, logbook } : null),
  "/v1/account/get": ({ id }) => (ID.test(id) ? { what: "get", id } : null),
  "/v1/account/drop": ({ id }) => (ID.test(id) ? { what: "drop", id } : null),
  "/v1/account/no-logbook": () => ({ what: "no-logbook" }),
  "/v1/account/delete": ({ shares }) => (["all", "keep"].includes(shares) ? { what: "wipe", shares } : null)
};

/** The saves are in an object of their own for each account; the gallery's only knows how much they weigh. */
async function saves(data, asked, env, ask, from) {
  const { session } = data;
  const { shares, ...work } = asked;
  const found = await ask("account", { session, saving: work.what === "save" }, from);
  if (found.status !== 200) return found;
  const { account } = found.data;
  const said = await askSaves(env, account, work);
  if (said.status !== 200) return said;
  // The saves first: an account that is still there can be deleted again.
  if (work.what === "wipe") return ask("remove", { session, shares });
  if (work.what !== "get" && work.what !== "list") await ask("weighed", { account, bytes: said.data.bytes });
  const { bytes: _, ...shown } = said.data;
  return { status: 200, data: shown };
}

/** The browser, back from Discord: sent on to the app, on the PC it runs on. */
async function signedIn(request, env, ask) {
  const { origin, searchParams } = new URL(request.url);
  const [state, code] = [searchParams.get("state") ?? "", searchParams.get("code") ?? ""];
  const late = () => new Response(latePage(), { status: 404, headers: headers(origin) });
  const login = SECRET.test(state) ? await ask("take", { state }) : null;
  if (login?.status !== 200) return late();
  const { port, verifier } = login.data;
  const go = (what) => new Response(null, {
    status: 303, headers: { Location: `http://127.0.0.1:${port}/account/back?${new URLSearchParams({ state, ...what })}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
  });
  if (!code) return go({ problem: searchParams.get("error") === "access_denied" ? "no" : "down" });
  try {
    const who = await scrambled(env, await whoIs(env, code, verifier));
    const { status, data } = await ask("done", { state, who });
    return status === 200 ? go({ ticket: data.ticket }) : late();
  } catch (problem) {
    // Never who it is.
    console.error(`Not connected: ${problem instanceof Error ? problem.message : problem}`);
    return go({ problem: "down" });
  }
}

/** The list, for a minute: most requests never reach the gallery itself. */
let listed = { at: 0, text: "" };

async function handle(request, env) {
  const { pathname, searchParams } = new URL(request.url);
  const ask = (what, data, from) => tell(env.GALLERY, "all", { what, data, from });
  if (pathname.startsWith("/owner/")) return owner(request, pathname, ask);
  if (pathname === "/login/back" && request.method === "GET") return signedIn(request, env, ask);
  // A web page sends its Origin; the app has none.
  if (request.headers.has("Origin")) return reply(403, { error: "origin" });

  if (request.method === "GET") {
    if (pathname === "/v1/panels") {
      if (Date.now() - listed.at > LIST_SECONDS * 1000 || listed.env !== env) listed = { at: Date.now(), env, text: JSON.stringify((await ask("list")).data) };
      return new Response(listed.text, { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${LIST_SECONDS}` } });
    }
    if (pathname === "/v1/drawings") {
      const ids = (searchParams.get("ids") ?? "").split(",");
      if (ids.length > MAX_AT_ONCE || !ids.every((id) => ID.test(id))) return reply(400, { error: "ids" });
      const { status, data } = await ask("drawings", ids);
      return reply(status, data);
    }
    return reply(404, { error: "not-found" });
  }

  if (request.method !== "POST") return reply(405, { error: "method" });
  const saving = Object.hasOwn(SAVES, pathname);
  if (!saving && !Object.hasOwn(READ, pathname)) return reply(404, { error: "not-found" });
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) return reply(415, { error: "type" });
  const body = await readBody(request, pathname === "/v1/account/save" ? MAX_SAVE : MAX_BODY);
  if (body === null) return reply(413, { error: "size" });
  let data = null;
  try {
    data = JSON.parse(body);
  } catch {
    // Not JSON.
  }
  if (!data || typeof data !== "object") return reply(400, { error: "request" });

  const from = sender(request.headers.get("CF-Connecting-IP") ?? "unknown");
  const read = saving ? SESSION.test(data.session) && SAVES[pathname](data) : READ[pathname](data);
  if (!read) return reply(400, { error: "request" });
  const said = await (saving ? saves(data, read, env, ask, from) : ask(...read, from));
  if (["/v1/panels", "/v1/update", "/v1/take-back", "/v1/account/delete"].includes(pathname)) listed = { at: 0, text: "" };
  return reply(said.status, said.data);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (problem) {
      // Never what was sent, nor who sent it.
      console.error(`Not done: ${problem instanceof Error ? problem.message : problem}`);
      return reply(502, { error: "server" });
    }
  }
};

export class Gallery {
  constructor(state, env) {
    this.store = new Store(state, env, ours, insert);
    this.state = state;
  }

  async fetch(request) {
    const { what, data, from } = await request.json();
    // One at a time: two people together cannot both take the last place.
    const said = await this.state.blockConcurrencyWhile(() => this.answer(what, data, from).catch((problem) => {
      // Thrown further, it would start the whole object again.
      console.error(`Not done: ${problem instanceof Error ? problem.message : problem}`);
      return { status: 502, data: { error: "server" } };
    }));
    await this.store.wakeAtNight();
    return Response.json(said);
  }

  async answer(what, data, from) {
    const { store } = this;
    if (from !== undefined && what !== "send" && (await store.tooMany(from))) return { status: 429, data: { error: "limit" } };
    if (what === "list") {
      await store.greet();
      return store.list();
    }
    if (what === "drawings") return store.drawings(data);
    if (what === "desk") return store.desk(data);
    if (what === "one") return store.one(data);
    if (what === "turn") return store.turn(data);
    if (what === "mine") return store.mine(data);
    if (what === "update") return store.update(data, from);
    if (what === "takeBack") return store.takeBack(data);
    if (what === "added") return store.added(data, from);
    if (what === "report") return store.report(data, from);
    if (what === "ownDrawings") return store.accounts.drawings(data);
    if (["start", "take", "done", "finish", "leave", "attach", "remove", "account", "weighed"].includes(what)) return store.accounts[what](data, from);
    return store.send(data, from);
  }

  alarm() {
    return this.store.alarm();
  }
}

/** The saves of one account. */
export class Vault {
  constructor(state) {
    this.saves = new Saves(state);
    this.state = state;
  }

  async fetch(request) {
    const message = await request.json();
    return Response.json(await this.state.blockConcurrencyWhile(() => this.saves.do(message).catch((problem) => {
      console.error(`A save was not done: ${problem instanceof Error ? problem.message : problem}`);
      return { status: 502, data: { error: "server" } };
    })));
  }
}
