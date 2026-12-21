/**
 * The FEEDBACK window's server (Cloudflare Workers, free plan): it turns a player's message into a GitHub issue, so
 * the player needs no GitHub account. It keeps nothing but today's counts.
 *
 * GITHUB_TOKEN is a secret of the Worker, never in the app nor here. Without it every message is refused, and the app
 * then sends the player to GitHub: removing the secret is how to stop everything at once.
 */

import { DAILY_ALL, DAILY_EACH, checked, issue, sender } from "./message.mjs";

// Cloudflare refuses a main file that exports anything but its handler and its classes: the rest is in message.mjs.

const REPOSITORY = "sammgelfond/citizen-telemetry";
const PATH = "/v1/feedback";
const MAX_BODY = 32 * 1024;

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

async function createIssue(env, message) {
  const answer = await fetch(`${env.GITHUB_API ?? "https://api.github.com"}/repos/${REPOSITORY}/issues`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "CitizenTelemetry",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    body: JSON.stringify(issue(message)),
    signal: AbortSignal.timeout(15_000)
  });
  if (answer.status !== 201) throw new Error(`GitHub answered ${answer.status}`);
  const { number, html_url: url } = await answer.json();
  return { number, url };
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== PATH) return reply(404, { error: "not-found" });
    if (request.method !== "POST") return reply(405, { error: "method" });
    // A web page sends its Origin; the app has none.
    if (request.headers.has("Origin")) return reply(403, { error: "origin" });
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return reply(415, { error: "type" });
    const body = await readBody(request);
    if (body === null) return reply(413, { error: "size" });
    let message = null;
    try {
      message = checked(JSON.parse(body));
    } catch {
      // Not JSON.
    }
    if (!message) return reply(400, { error: "message" });
    if (!env.GITHUB_TOKEN) return reply(503, { error: "closed" });
    try {
      const counter = env.COUNTER.get(env.COUNTER.idFromName("all"));
      const from = sender(request.headers.get("CF-Connecting-IP") ?? "unknown");
      const counted = await counter.fetch("https://counter/", { method: "POST", body: from });
      if (counted.status === 429) return reply(429, { error: "limit" });
      if (!counted.ok) throw new Error(`The counter answered ${counted.status}`);
      return reply(201, await createIssue(env, message));
    } catch (problem) {
      // Never the message, nor who sent it.
      console.error(`Not sent: ${problem instanceof Error ? problem.message : problem}`);
      return reply(502, { error: "github" });
    }
  }
};

/**
 * Today's counts (one Durable Object). An address is kept only as a hash salted with the day's own random number, and
 * all of it is deleted the next day.
 */
export class Counter {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    const from = await request.text();
    // One at a time: two messages together cannot both take the last place.
    return this.state.blockConcurrencyWhile(async () => {
      const { storage } = this.state;
      const now = Date.now();
      const day = new Date(now).toISOString().slice(0, 10);
      let today = await storage.get("today");
      if (today?.day !== day) today = { day, salt: crypto.randomUUID(), all: 0, each: {} };
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${today.salt} ${from}`)));
      const key = [...hash.slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const sent = today.each[key] ?? 0;
      if (sent >= DAILY_EACH || today.all >= DAILY_ALL) return new Response(null, { status: 429 });
      today.all += 1;
      today.each[key] = sent + 1;
      await storage.put("today", today);
      await storage.setAlarm(Date.parse(`${day}T00:00:00Z`) + 24 * 3600 * 1000);
      return new Response(null, { status: 204 });
    });
  }

  async alarm() {
    await this.state.storage.deleteAll();
  }
}
