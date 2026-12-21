/** The relay in Cloudflare's own runtime: `npx wrangler@4 dev --port 8788` in party/, then `node check-relay.mjs [PORT]`. */
import assert from "node:assert/strict";

const SERVER = `127.0.0.1:${process.argv[2] ?? 8788}`;
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const random = (count, letters) => [...crypto.getRandomValues(new Uint8Array(count))].map((byte) => letters[byte % letters.length]).join("");
const me = () => random(32, "0123456789abcdef");
const soon = (ms) => new Promise((done) => setTimeout(done, ms));

async function enter(code, mode, secret = me()) {
  const socket = new WebSocket(`ws://${SERVER}/v1/party/${code}?mode=${mode}&me=${secret}`);
  // The teams apart: one of their messages comes after each arrival and departure.
  const [got, teams] = [[], []];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    (message.type === "teams" ? teams : got).push(message);
  };
  const closed = new Promise((done) => (socket.onclose = done));
  const open = await new Promise((done) => {
    socket.onopen = () => done(true);
    socket.onerror = () => done(false);
  });
  if (open) await soon(80);
  return { open, socket, got, teams, closed, send: (card) => socket.send(typeof card === "string" ? card : JSON.stringify(card)) };
}

const code = random(10, LETTERS);
assert.ok(!(await enter(code, "join")).open, "no party yet");
const secret = me();
const first = await enter(code, "create", secret);
assert.ok(first.open);
assert.deepEqual(first.got[0].members, []);
first.send({ name: "Kestrel", hull: 98, uec: 5 });
await soon(80);
assert.ok(!(await enter(code, "create")).open, "the code is taken");

const second = await enter(code, "join");
const [hello] = second.got;
assert.equal(hello.type, "hello");
assert.deepEqual(hello.members.map(({ id, card }) => ({ id, card })), [{ id: first.got[0].id, card: { name: "Kestrel", hull: 98 } }]);
assert.ok(hello.members[0].age >= 0 && !JSON.stringify(second.got).includes(secret));
second.send({ name: "Nova_77" });
await soon(80);
assert.deepEqual(first.got.at(-1), { type: "card", id: hello.id, card: { name: "Nova_77" } });
assert.equal(second.got.length, 1, "not told its own card");

// The same player again, after a cut: takes its place, nobody is told it left.
const back = await enter(code, "back", secret);
assert.equal((await first.closed).code, 4001);
assert.equal(back.got[0].id, first.got[0].id);
back.send({ name: "Kestrel", hull: 50 });
await soon(80);
assert.deepEqual(second.got.slice(1).map((one) => one.type), ["card"]);

const third = await enter(code, "join");
third.send("{");
assert.equal((await third.closed).code, 1008);
const flood = await enter(code, "join");
for (let n = 0; n < 30; n += 1) flood.send({ name: "Flood" });
assert.equal((await flood.closed).code, 1008);
await soon(80);
assert.equal(second.got.at(-1).type, "left");

second.socket.close();
await soon(150);
assert.deepEqual(back.got.at(-1), { type: "left", id: hello.id });
back.socket.close();
await soon(150);
assert.ok(!(await enter(code, "join")).open, "gone with its last member");

// Teams: the first one leads, everyone picks theirs.
const party = random(10, LETTERS);
const [chief, mate] = [me(), me()];
const team = (member, change) => {
  member.send({ type: "team", ...change });
  return soon(80);
};
let lead = await enter(party, "create", chief);
let other = await enter(party, "join", mate);
const [leadId, otherId] = [lead.got[0].id, other.got[0].id];
await team(other, { do: "add", name: "Mine" });
assert.deepEqual(other.teams.at(-1).teams.list, [], "only the leader makes one");
await team(lead, { do: "add", name: "Alpha 1" });
await team(other, { do: "pick", team: 0 });
const now = () => lead.teams.at(-1);
assert.deepEqual(now(), { type: "teams", id: leadId, teams: { list: [{ id: 0, name: "Alpha 1" }], places: { [otherId]: 0 }, order: [leadId, otherId] }, leader: leadId, reborn: false });
// A card leaves the teams as they are, and who comes later learns them.
other.send({ name: "Moth" });
const late = await enter(party, "join");
assert.deepEqual(late.teams.at(-1).teams.places, { [otherId]: 0 });
await team(lead, { do: "move", who: late.got[0].id, team: 0 });
assert.equal(now().teams.places[late.got[0].id], 0);
// LEAVE: the next one leads, and the place is given up.
late.socket.close(1000);
await soon(150);
assert.equal(now().teams.order.length, 2);
// Back after a cut that emptied the party: what it was is told again, once.
const memory = now().teams;
lead.socket.close(1000);
await soon(150);
assert.equal(other.teams.at(-1).leader, otherId);
other.socket.close(1000);
await soon(150);
other = await enter(party, "back", mate);
assert.ok(other.teams.at(-1).reborn);
await team(other, { do: "restore", teams: memory });
assert.deepEqual([other.teams.at(-1).teams, other.teams.at(-1).reborn], [memory, false]);
lead = await enter(party, "back", chief);
assert.equal(other.teams.at(-1).leader, leadId, "leads again");
lead.socket.close();
other.socket.close();

const ask = (path, headers) => fetch(`http://${SERVER}${path}`, { headers });
const status = async (path, headers) => (await ask(path, headers)).status;
assert.equal(await status("/"), 404);
assert.equal((await ask("/")).headers.get("Party-Refusal"), "not-found");
assert.equal(await status(`/v1/party/${code.slice(1)}O`), 404);
assert.equal(await status(`/v1/party/${code}`), 426);
assert.equal(await status(`/v1/party/${code}`, { Origin: "https://evil.example" }), 403);
console.log("The relay works.");
process.exit(0);
