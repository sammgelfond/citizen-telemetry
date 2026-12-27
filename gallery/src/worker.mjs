/**
 * The gallery's server (Cloudflare Workers, free plan): cockpit panels, HUDs and widgets players share, without an account.
 *
 * A robot (`robot.mjs`) accepts, refuses, or asks the owner, who answers on a page (`page.mjs`) whose secret address goes to
 * a private Discord channel. Without its secret, DISCORD_WEBHOOK, the gallery still works, and what is in doubt waits.
 */
import { insert } from "./insert.mjs";
import { ours } from "./ours.mjs";
import { WHATS } from "./panel.mjs";
import { deletedPage, headers, movedPage, nothingPage, panelPage, stopPage } from "./page.mjs";
import { Store } from "./store.mjs";
import { sender } from "./sender.mjs";

// Cloudflare refuses a main file that exports anything but its handler and its classes.

const MAX_BODY = 128 * 1024;
const MAX_AT_ONCE = 12;
const LIST_SECONDS = 60;
const ID = /^[a-z0-9-]{3,40}$/;
const SECRET = /^[0-9a-f]{16,64}$/;

const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** The body's text, or null past MAX_BODY: its announced length is not trusted. */
async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

/** The owner's pages: a GET only shows, a button's POST does. */
async function owner(request, pathname, ask) {
  const show = (html, status = 200) => new Response(html, { status, headers: headers(new URL(request.url).origin) });
  const [, stop, id, own, alone] = /^\/owner\/(?:([0-9a-f]{32})|([a-z0-9-]{3,40})-([0-9a-f]{32})(\/panel)?)$/.exec(pathname) ?? [];
  if (!stop && !id) return show(nothingPage(), 404);
  // A panel alone, for the pictures of the list, whose address says which version of it.
  if (alone) {
    const { status, data } = request.method === "GET" ? await ask("question", { id, secret: own }) : { status: 405 };
    return status === 200 ? Response.json(data.panel, { headers: { "Cache-Control": "private, max-age=86400" } }) : reply(status, { error: "not-found" });
  }
  const page = async (moved) => {
    const { status, data } = await (stop ? ask("stop", { secret: stop }) : ask("question", { id, secret: own }));
    if (status !== 200) return show(nothingPage(), 404);
    return show(stop ? stopPage(data, moved) : panelPage(data));
  };
  if (request.method === "GET") return page();
  if (request.method !== "POST") return show(nothingPage(), 405);
  // Only the page's own buttons.
  if (request.headers.get("Origin") !== new URL(request.url).origin) return show(nothingPage(), 403);
  const what = new URLSearchParams((await readBody(request)) ?? "").get("do") ?? "";
  const { status, data } = await (stop ? ask("turn", { secret: stop, what }) : ask("decide", { id, secret: own, what }));
  listed = { at: 0, text: "" };
  if (data.moved) return show(movedPage(data.moved));
  if (status === 502) return page("failed");
  if (status !== 200) return show(nothingPage(), status);
  if (data.deleted && !stop) return show(deletedPage(data.deleted));
  // Shown again by a GET: reloading the page never answers twice.
  const list = /^(add|remove|delete):/.test(what) ? (what.startsWith("add:") || (data.deleted && data.was !== "online") ? "#out" : "#panels") : "";
  return new Response(null, { status: 303, headers: { Location: `${pathname}${list}`, "Cache-Control": "no-store" } });
}

const owned = (one) => ID.test(one?.id) && SECRET.test(one?.key);
/** What each request may hold, or null. */
const READ = {
  "/v1/panels": (data) => (WHATS.includes(data.what ?? "panel") ? ["send", { what: data.what ?? "panel", panel: data.panel, by: data.by, kind: data.kind, about: data.about }] : null),
  "/v1/update": (data) => (owned(data) ? ["update", { id: data.id, key: data.key, panel: data.panel, by: data.by, kind: data.kind, about: data.about }] : null),
  "/v1/mine": (data) => (Array.isArray(data.panels) && data.panels.length <= 100 && data.panels.every(owned) ? ["mine", data.panels.map(({ id, key }) => ({ id, key }))] : null),
  "/v1/take-back": (data) => (owned(data) ? ["takeBack", { id: data.id, key: data.key }] : null),
  "/v1/added": (data) => (ID.test(data.id) ? ["added", data.id] : null),
  "/v1/report": (data) => (ID.test(data.id) && typeof data.why === "string" ? ["report", { id: data.id, why: data.why }] : null)
};

/** The list, for a minute: most requests never reach the gallery itself. */
let listed = { at: 0, text: "" };

async function handle(request, env) {
  const { pathname, searchParams } = new URL(request.url);
  const gallery = env.GALLERY.get(env.GALLERY.idFromName("all"));
  const ask = async (what, data, from) => {
    const said = await gallery.fetch("https://gallery/", { method: "POST", body: JSON.stringify({ what, data, from }) });
    if (!said.ok) throw new Error(`The gallery answered ${said.status}`);
    return said.json();
  };
  if (pathname.startsWith("/owner/")) return owner(request, pathname, ask);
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
  if (!Object.hasOwn(READ, pathname)) return reply(404, { error: "not-found" });
  if (!request.headers.get("Content-Type")?.startsWith("application/json")) return reply(415, { error: "type" });
  const body = await readBody(request);
  if (body === null) return reply(413, { error: "size" });
  let data = null;
  try {
    data = JSON.parse(body);
  } catch {
    // Not JSON.
  }
  if (!data || typeof data !== "object") return reply(400, { error: "request" });

  const read = READ[pathname](data);
  if (!read) return reply(400, { error: "request" });
  const said = await ask(...read, sender(request.headers.get("CF-Connecting-IP") ?? "unknown"));
  if (["/v1/panels", "/v1/update", "/v1/take-back"].includes(pathname)) listed = { at: 0, text: "" };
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
    if (what === "question") return store.question(data);
    if (what === "decide") return store.decide(data);
    if (what === "stop") return store.stop(data);
    if (what === "turn") return store.turn(data);
    if (what === "mine") return store.mine(data);
    if (what === "update") return store.update(data, from);
    if (what === "takeBack") return store.takeBack(data);
    if (what === "added") return store.added(data, from);
    if (what === "report") return store.report(data, from);
    return store.send(data, from);
  }

  alarm() {
    return this.store.alarm();
  }
}
