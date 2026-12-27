/**
 * The gallery on this PC, with a made-up Discord: `node gallery/local.mjs`, then start the app with
 * CT_GALLERY_API=http://127.0.0.1:8788. Nothing leaves the PC: what the owner would receive is printed here, with the
 * addresses of their pages, which work in a browser.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

/** The gallery's object, in memory: SQLite is the real one. */
export function fakeGallery(Gallery, env) {
  const base = new DatabaseSync(":memory:");
  let last = Promise.resolve();
  const state = {
    storage: {
      sql: { exec: (query, ...values) => ({ toArray: () => base.prepare(query).all(...values).map((row) => ({ ...row })) }) },
      setAlarm: async (at) => void (state.alarm = at),
      getAlarm: async () => state.alarm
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
    state, object, base,
    ring: async () => {
      state.alarm = null;
      await object.alarm();
    },
    idFromName: (name) => name,
    get: () => ({ fetch: (url, options) => object.fetch(new Request(url, options)) })
  };
}

async function main() {
  const { default: worker, Gallery } = await import("./src/worker.mjs");
  const listen = (port, answer) =>
    new Promise((ready) => {
      const server = createServer(async (request, response) => {
        const reply = await answer(request, Buffer.concat(await Array.fromAsync(request)));
        response.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
      });
      server.listen(port, "127.0.0.1", () => ready(server.address().port));
    });
  const chosen = Number(process.argv[2] ?? 8788);
  const outside = await listen(0, (request, body) => {
    console.log(`\n--- made-up Discord\n${JSON.parse(body).content}`);
    return new Response(null, { status: 204 });
  });
  const env = { DISCORD_WEBHOOK: `http://127.0.0.1:${outside}/discord`, ADDRESS: `http://127.0.0.1:${chosen}` };
  env.GALLERY = fakeGallery(Gallery, env);
  setInterval(() => env.GALLERY.state.alarm && env.GALLERY.state.alarm <= Date.now() && env.GALLERY.ring(), 500);
  const types = { js: "text/javascript", css: "text/css", woff2: "font/woff2", png: "image/png" };
  const port = await listen(chosen, async (request, body) => {
    // Cloudflare serves `public` by itself.
    const [, file, type] = /^\/look\/([a-z0-9-]+\.(js|css|woff2|png))$/.exec(request.url) ?? [];
    const found = file && (await readFile(new URL(`public/look/${file}`, import.meta.url)).catch(() => null));
    if (found) return new Response(found, { headers: { "Content-Type": types[type] } });
    return worker.fetch(new Request(`http://127.0.0.1:${chosen}${request.url}`, { method: request.method, headers: request.headers, body: body.length ? body : undefined }), env);
  });
  console.log(`The gallery on this PC: CT_GALLERY_API=http://127.0.0.1:${port}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
