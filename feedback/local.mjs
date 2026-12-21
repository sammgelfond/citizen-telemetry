/**
 * The Worker on this PC, with a made-up GitHub: `node feedback/local.mjs`, then start the app with
 * CT_FEEDBACK_API=http://127.0.0.1:8787/v1/feedback. Nothing leaves the PC: the issues are printed here.
 */
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

/** The counter's binding, in memory. */
export function fakeCounter(Counter) {
  const storage = new Map();
  let last = Promise.resolve();
  const object = new Counter({
    storage: {
      get: async (key) => structuredClone(storage.get(key)),
      put: async (key, value) => void storage.set(key, structuredClone(value)),
      setAlarm: async () => {},
      deleteAll: async () => storage.clear()
    },
    blockConcurrencyWhile: (work) => (last = last.then(work))
  });
  return { storage, object, idFromName: (name) => name, get: () => ({ fetch: (url, options) => object.fetch(new Request(url, options)) }) };
}

async function main() {
  const { default: worker, Counter } = await import("./src/worker.mjs");
  const listen = (port, answer) =>
    new Promise((ready) => {
      const server = createServer(async (request, response) => {
        const chunks = await Array.fromAsync(request);
        const reply = await answer(request, Buffer.concat(chunks));
        response.writeHead(reply.status, { "Content-Type": "application/json" }).end(await reply.text());
      });
      server.listen(port, "127.0.0.1", () => ready(server.address().port));
    });

  let number = 1000;
  const github = await listen(0, (_, body) => {
    const { title, body: text, labels } = JSON.parse(body);
    number += 1;
    console.log(`\n--- made-up issue #${number} [${labels}]\n${title}\n\n${text}`);
    return Response.json({ number, html_url: `https://github.com/sammgelfond/citizen-telemetry/issues/${number}` }, { status: 201 });
  });
  const env = { GITHUB_TOKEN: "made-up", GITHUB_API: `http://127.0.0.1:${github}`, COUNTER: fakeCounter(Counter) };
  const port = await listen(8787, (request, body) =>
    worker.fetch(new Request(`http://127.0.0.1${request.url}`, {
      method: request.method,
      headers: request.headers,
      body: body.length ? body : undefined
    }), env));
  console.log(`FEEDBACK server on this PC: CT_FEEDBACK_API=http://127.0.0.1:${port}/v1/feedback`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
