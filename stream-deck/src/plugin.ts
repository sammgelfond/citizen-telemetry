/** The Citizen Telemetry plugin for the Stream Deck software, which starts it and speaks to it on a WebSocket. */
import { Keys, type DeckEvent } from "./keys.ts";
import { Link, settingsFolders } from "./link.ts";

const given = (name: string) => process.argv[process.argv.indexOf(name) + 1];

const deck = new WebSocket(`ws://127.0.0.1:${given("-port")}`);
const send = (message: object) => {
  if (deck.readyState === WebSocket.OPEN) deck.send(JSON.stringify(message));
};
const link: Link = new Link(
  settingsFolders(process.env.LOCALAPPDATA),
  (message) => keys.told(message),
  () => keys.linkChanged()
);
const keys: Keys = new Keys(send, link);

deck.onopen = () => send({ event: given("-registerEvent"), uuid: given("-pluginUUID") });
deck.onmessage = ({ data }) => keys.heard(JSON.parse(String(data)) as DeckEvent);
// The Stream Deck software is gone: so is this, once its own connection is closed (an exit at once upsets Node on Windows).
deck.onclose = () => {
  link.want(false);
  setTimeout(() => process.exit(), 300);
};
deck.onerror = () => {};
