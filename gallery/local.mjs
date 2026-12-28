/**
 * The gallery on this PC, with a made-up Discord: `node gallery/local.mjs`, then start the app with
 * CT_GALLERY_API=http://127.0.0.1:8788. Nothing leaves the PC: what the owner would receive is printed here, with the
 * addresses of their pages, which work in a browser. So does CONNECT WITH DISCORD: the made-up Discord asks which player you are.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/** An object for each name, made when it is asked for. */
export function fakeObjects(Class, env) {
  const all = new Map();
  const within = (where) => ({
    all,
    idFromName: (name) => `${where}${name}`,
    get: (id) => (all.has(id) ? all : all.set(id, fakeGallery(Class, env))).get(id).get(),
    jurisdiction: (place) => within(`${place} `)
  });
  return within("");
}

/** The gallery's object, in memory: SQLite is the real one. */
export function fakeGallery(Gallery, env) {
  let base = new DatabaseSync(":memory:");
  let last = Promise.resolve();
  const state = {
    storage: {
      sql: { exec: (query, ...values) => ({ toArray: () => base.prepare(query).all(...values).map((row) => ({ ...row })) }) },
      setAlarm: async (at) => void (state.alarm = at),
      getAlarm: async () => state.alarm,
      deleteAll: async () => void (base = new DatabaseSync(":memory:"))
    },
    alarm: null,
    blockConcurrencyWhile: (work) => (last = last.then(work))
  };
  // Cloudflare runs a query when it is asked; here, when it is read.
  const exec = state.storage.sql.exec;
  state.storage.sql.exec = (...given) => {
    const rows = exec(...given).toArray();
    return { toArray: () => rows };
  };
  const object = new Gallery(state, env);
  return {
    state, object,
    get base() {
      return base;
    },
    ring: async () => {
      state.alarm = null;
      await object.alarm();
    },
    idFromName: (name) => name,
    get: () => ({ fetch: (url, options) => object.fetch(new Request(url, options)) })
  };
}

/** Discord's sign-in, for one player a number: what our server asks of it, and a page with its two buttons. `codes`: what was given. */
export function fakeDiscord(codes = new Map()) {
  let made = 0;
  return (path, body, authorization) => {
    const { pathname, searchParams } = new URL(path, "http://discord.example");
    if (pathname === "/oauth2/authorize") {
      const to = (fields) => `${searchParams.get("redirect_uri")}?${new URLSearchParams({ state: searchParams.get("state"), ...fields })}`.replaceAll("&", "&amp;");
      const players = ["100001", "100002"].map((id) => {
        const code = `code${(made += 1)}`;
        codes.set(code, { id, challenge: searchParams.get("code_challenge") });
        return `<p><a href="${to({ code })}">Authorize, as player ${id}</a></p>`;
      });
      return new Response(`<!doctype html><meta charset="utf-8"><h1>Made-up Discord</h1><p>It would say who you are (${searchParams.get("scope")}).</p>${players.join("")}<p><a href="${to({ error: "access_denied" })}">Cancel</a></p>`, { headers: { "Content-Type": "text/html" } });
    }
    const form = new URLSearchParams(body);
    if (pathname === "/api/oauth2/token") {
      const given = codes.get(form.get("code"));
      codes.delete(form.get("code"));
      const verifier = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
      return given && given.challenge === verifier && form.get("client_secret") ? Response.json({ access_token: `token-${given.id}`, token_type: "Bearer" }) : Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    if (pathname === "/api/users/@me") return Response.json({ id: authorization.replace("Bearer token-", ""), username: "Kestrel", avatar: "face" });
    if (pathname === "/api/oauth2/token/revoke") return Response.json({});
    return new Response(null, { status: 404 });
  };
}

async function main() {
  const { default: worker, Gallery, Vault } = await import("./src/worker.mjs");
  const listen = (port, answer) =>
    new Promise((ready) => {
      const server = createServer(async (request, response) => {
        const reply = await answer(request, Buffer.concat(await Array.fromAsync(request)));
        response.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
      });
      server.listen(port, "127.0.0.1", () => ready(server.address().port));
    });
  const chosen = Number(process.argv[2] ?? 8788);
  const signIn = fakeDiscord();
  const outside = await listen(0, (request, body) => {
    if (request.url !== "/discord") return signIn(request.url, String(body), request.headers.authorization);
    console.log(`\n--- made-up Discord\n${JSON.parse(body).content}`);
    return new Response(null, { status: 204 });
  });
  const env = { DISCORD_WEBHOOK: `http://127.0.0.1:${outside}/discord`, ADDRESS: `http://127.0.0.1:${chosen}`,
    DISCORD_SITE: `http://127.0.0.1:${outside}`, DISCORD_ID: "1", DISCORD_SECRET: "made-up", ACCOUNT_KEY: "made-up ".repeat(5) };
  env.GALLERY = fakeGallery(Gallery, env);
  env.VAULT = fakeObjects(Vault, env);
  setInterval(() => env.GALLERY.state.alarm && env.GALLERY.state.alarm <= Date.now() && env.GALLERY.ring(), 500);
  const types = { js: "text/javascript", css: "text/css", woff2: "font/woff2", png: "image/png" };
  const port = await listen(chosen, async (request, body) => {
    // Cloudflare serves `public` by itself.
    const [, file, type] = /^\/look\/((?:assets\/)?[\w-]+\.(js|css|woff2|png))$/.exec(request.url) ?? [];
    const found = file && (await readFile(new URL(`public/look/${file}`, import.meta.url)).catch(() => null));
    if (found) return new Response(found, { headers: { "Content-Type": types[type] } });
    return worker.fetch(new Request(`http://127.0.0.1:${chosen}${request.url}`, { method: request.method, headers: request.headers, body: body.length ? body : undefined }), env);
  });
  console.log(`The gallery on this PC: CT_GALLERY_API=http://127.0.0.1:${port}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
