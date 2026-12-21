/**
 * Made-up teammates, to try the SOCIAL tab alone. The relay runs on this PC, nothing leaves it:
 *   npx wrangler@4 dev --port 8788          (in party/)
 *   node party/bots.mjs                     (in another terminal; Ctrl+C: they leave)
 *   the app with CT_PARTY_API=ws://127.0.0.1:8788, then JOIN with the code TEST TEAM 22
 * With a CODE, they join that party instead: `node party/bots.mjs CODE`. Three of them pick a team once there are some;
 * in TEST TEAM 22, Nova_77 leads and makes two.
 */
const [code = "TEST TEAM 22", server = "ws://127.0.0.1:8788"] = process.argv.slice(2);
if (!server.startsWith("ws://127.0.0.1:")) throw new Error("Made-up teammates only join a relay on this PC.");
const clean = code.toUpperCase().replace(/[^0-9A-Z]/g, "");
const asOutpost = { title: "Outpost Under Siege: Wave Defense", done: 1, total: 3 };
const TEAM = [
  { name: "Nova_77", ship: { class: "ANVL_Asgard", name: "Asgard" }, posture: "seated", role: "pilot", mode: "NAV", shields: 100, faces: [100, 100, 100, 100], hull: 100, health: 94, food: 80, water: 71, place: ["Stanton", "Hurston", "Aberdeen"], mission: asOutpost },
  { name: "Brannigan", ship: { class: "RSI_Constellation_Mk5_Centaurus", name: "Constellation Centaurus" }, posture: "seated", role: "pilot", mode: "NAV", shields: 99, faces: [100, 100, 98, 100], hull: 87, health: 100, food: 55, water: 60, place: ["Stanton", "Hurston", "Everus Harbor"], jump: { phase: "traveling", to: "Seraphim Station", eta: 102 } },
  { name: "Old Tom", ship: { class: "RSI_Meteor", name: "Meteor" }, posture: "seated", role: "pilot", mode: "SCM", shields: 60, faces: [40, 62, 78, 60], hull: 91, health: 71, food: 44, water: 38, place: ["Stanton", "Crusader", "Yela"], mission: { title: "Clear the Asteroid Base", done: 2, total: 4 } },
  { name: "Moth", posture: "foot", health: 72, injuries: [{ part: "torso", tier: 2 }, { part: "left-arm", tier: 1 }], food: 64, water: 23, place: ["Stanton", "Crusader", "Daymar"], mission: { title: "Missing Crew: Search the Wreck", done: 0, total: 2 } }
];
const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
/** The team each one picks, once. */
const PICKS = { Nova_77: 0, Brannigan: 1, "Old Tom": 1 };
for (const card of TEAM) {
  const socket = new WebSocket(`${server}/v1/party/${clean}?mode=${process.argv[2] ? "join" : "back"}&me=${hex()}`);
  socket.onerror = () => console.log(`${card.name} could not join: is the relay running, and the code right?`);
  let [made, picked] = [false, false];
  socket.onmessage = ({ data }) => {
    const { type, id, leader, teams } = JSON.parse(data);
    if (type !== "teams") return;
    const say = (change) => socket.send(JSON.stringify({ type: "team", ...change }));
    if (leader === id && !process.argv[2] && !made && teams.list.length === 0) for (const name of ["Alpha 1", "Bravo 1"]) say({ do: "add", name });
    made = true;
    if (!picked && teams.list.some((team) => team.id === PICKS[card.name])) {
      picked = true;
      say({ do: "pick", team: PICKS[card.name] });
    }
  };
  socket.onopen = () => {
    console.log(`${card.name} joined`);
    let turn = 0;
    const send = () => socket.send(JSON.stringify(card));
    send();
    setInterval(() => {
      turn += 1;
      // Old Tom is in a fight, Brannigan jumps back and forth, Moth walks to a wreck and back, Nova_77 gets on with the mission.
      if (card.name === "Old Tom") {
        card.shields = card.shields > 6 ? card.shields - 6 : 60;
        card.faces = card.faces.map((face, index) => Math.max(0, Math.min(100, card.shields + (index - 1) * 12)));
        card.hull = card.shields > 20 ? card.hull : Math.max(12, card.hull - 7);
      }
      if (card.name === "Brannigan") {
        const to = turn % 40 < 20 ? ["Crusader", "Seraphim Station"] : ["Hurston", "Everus Harbor"];
        const left = 45 - (turn % 20) * 3;
        card.place = left > 0 ? ["Stanton"] : ["Stanton", ...to];
        if (left > 0) card.jump = { phase: "traveling", to: to[1], eta: left };
        else delete card.jump;
      }
      if (card.name === "Moth" && turn % 15 === 0) card.place = turn % 30 ? ["Stanton", "Crusader", "Daymar", "Made-up Wreck"] : ["Stanton", "Crusader", "Daymar"];
      if (card.name === "Nova_77" && turn % 10 === 0) card.mission = { ...asOutpost, done: (turn / 10) % 4 };
      if (socket.readyState === WebSocket.OPEN && (card.name !== "Moth" || turn % 15 === 0)) send();
    }, 3000);
    setInterval(() => socket.readyState === WebSocket.OPEN && send(), 30_000);
  };
  socket.onclose = ({ reason }) => console.log(`${card.name} left${reason ? `: ${reason}` : ""}`);
}
