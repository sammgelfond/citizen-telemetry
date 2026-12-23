/**
 * The party relay (Cloudflare Workers, free plan): each party is one Durable Object, which passes the cards its
 * members send to the others. Nothing is written: a card lives with its member's connection, a party with its members.
 * The teams (teams.mjs) are kept beside every connection, so they last as long as anyone is there.
 *
 * GET /v1/party/CODE?mode=create|join|back&me=SECRET, a WebSocket. Then:
 *   the app sends its card (card.mjs), when it changed and every 30 s;
 *   or what it changes in the teams, {type: "team", do: ...};
 *   it gets {type: "hello", id, members: [{id, card, age}]}, {type: "card", id, card}, {type: "left", id}, and
 *   {type: "teams", id, teams, leader, reborn} after the hello and each change of them (id: its own).
 *
 * Cloudflare refuses a main file that exports anything but its handler and its classes: the rest is in card.mjs.
 */

import { MAX_MESSAGE, checked } from "./card.mjs";
import { arrived, changed, departed, leaderOf, noTeams } from "./teams.mjs";

// The characters of a code: none looks like another. Keep in step with party.rs.
const PATH = /^\/v1\/party\/([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10})$/;
const MODES = ["create", "join", "back"];
const MAX_MEMBERS = 16;
/** The app sends every 30 s at least: past this, its PC or its network is gone. */
const SILENT = 100_000;
/** Messages: one a second on average, some at once. The app sends one every 2 s at most. */
const BURST = 20;

/** The reason is in a header too: the app's WebSocket client does not always read a refusal's body. */
const refuse = (status, error) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store", "Party-Refusal": error } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const code = PATH.exec(url.pathname)?.[1];
    if (!code) return refuse(404, "not-found");
    // Before anything else is read or passed on. An app older than this answer says the server does not answer.
    if (env.PAUSED) return refuse(503, "paused");
    // A web page sends its Origin; the app has none.
    if (request.headers.has("Origin")) return refuse(403, "origin");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refuse(426, "websocket");
    if (!MODES.includes(url.searchParams.get("mode")) || !/^[0-9a-f]{32}$/.test(url.searchParams.get("me") ?? "")) return refuse(400, "request");
    // Trying codes one after the other is hopeless anyway; this keeps the day's free requests for the players.
    const { success } = await env.JOINS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return refuse(429, "limit");
    return env.PARTY.get(env.PARTY.idFromName(code)).fetch(request);
  }
};

export class Party {
  constructor(state) {
    this.state = state;
  }

  /** The members still connected, with what is kept for each: {id, at, card, left, since, teams}. */
  members() {
    return this.state
      .getWebSockets()
      .map((socket) => ({ socket, info: socket.deserializeAttachment() }))
      .filter(({ socket, info }) => socket.readyState === WebSocket.OPEN && info && !info.gone);
  }

  tell(message, except) {
    const text = JSON.stringify(message);
    for (const { socket } of this.members()) {
      if (socket !== except) {
        try {
          socket.send(text);
        } catch {
          // It is closing: its own close event tells the others.
        }
      }
    }
  }

  /** The teams, kept beside every connection and told to all. */
  setTeams(teams) {
    const members = this.members();
    const leader = leaderOf(teams, members.map(({ info }) => info.id));
    const { reborn = false, ...rest } = teams;
    for (const { socket, info } of members) {
      socket.serializeAttachment({ ...info, teams });
      try {
        socket.send(JSON.stringify({ type: "teams", id: info.id, teams: rest, leader, reborn }));
      } catch {
        // It is closing: its own close event tells the others.
      }
    }
  }

  /** The others are told, and who leads now. `forgotten`: they will not be back. */
  left(id, forgotten = false) {
    this.tell({ type: "left", id });
    const teams = this.members()[0]?.info.teams;
    if (teams) this.setTeams(forgotten ? departed(teams, id) : teams);
  }

  /** Out of the party at once, without waiting for its close event. */
  remove({ socket, info }, code, reason) {
    socket.serializeAttachment({ ...info, card: null, gone: true });
    try {
      socket.close(code, reason);
    } catch {
      // Closed already.
    }
  }

  async fetch(request) {
    const { searchParams } = new URL(request.url);
    // What the others see of the secret: enough to know the same player again after a cut.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(searchParams.get("me")));
    const id = [...new Uint8Array(digest).slice(0, 6)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const now = Date.now();
    const members = this.members();
    const before = members.filter(({ info }) => info.id === id);
    const others = members.filter(({ info }) => info.id !== id);
    const mode = searchParams.get("mode");
    if (mode === "create" && members.length > 0) return refuse(409, "taken");
    if (mode === "join" && members.length === 0) return refuse(404, "no-party");
    if (others.length >= MAX_MEMBERS) return refuse(403, "full");
    const known = members[0]?.info.teams ?? { ...noTeams(), ...(mode === "back" && { reborn: true }) };
    for (const member of before) this.remove(member, 4001, "replaced");
    const [client, socket] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(socket);
    const teams = arrived(known, id, [id, ...others.map(({ info }) => info.id)]);
    socket.serializeAttachment({ id, at: now, card: null, left: BURST, since: now, teams });
    const cards = others.filter(({ info }) => info.card).map(({ info }) => ({ id: info.id, card: info.card, age: now - info.at }));
    socket.send(JSON.stringify({ type: "hello", id, members: cards }));
    this.setTeams(teams);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, message) {
    const info = socket.deserializeAttachment();
    if (!info || info.gone) return;
    const now = Date.now();
    const left = Math.min(BURST, info.left + (now - info.since) / 1000) - 1;
    let data = null;
    if (typeof message === "string" && message.length <= MAX_MESSAGE) {
      try {
        data = JSON.parse(message);
      } catch {
        // Not JSON.
      }
    }
    if (left >= 0 && data?.type === "team") {
      socket.serializeAttachment({ ...info, left, since: now });
      const teams = changed(info.teams, data, info.id, this.members().map((member) => member.info.id));
      if (teams) this.setTeams(teams);
      return;
    }
    const card = checked(data);
    if (left < 0 || !card) {
      this.remove({ socket, info }, 1008, left < 0 ? "too many messages" : "not a card");
      return this.left(info.id);
    }
    socket.serializeAttachment({ ...info, at: now, card, left, since: now });
    this.tell({ type: "card", id: info.id, card }, socket);
    for (const member of this.members()) {
      if (now - member.info.at > SILENT) {
        this.remove(member, 1001, "silent");
        this.left(member.info.id);
      }
    }
  }

  webSocketClose(socket, code) {
    const info = socket.deserializeAttachment();
    if (!info || info.gone) return;
    this.remove({ socket, info }, 1000, "");
    // 1006, or none: a cut, and they may be back.
    this.left(info.id, code !== undefined && code !== 1006);
  }

  webSocketError(socket) {
    this.webSocketClose(socket);
  }
}
