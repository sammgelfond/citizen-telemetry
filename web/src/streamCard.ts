/** The STREAM CARD (stream_card.rs): the ship and its flight, small, for a browser source of OBS. */
import { percent } from "./dashboard.ts";
import { viewForLocomotion } from "./dashboardViews.ts";
import { durationText, missionCounts, type Logbook } from "./logbook.ts";
import { bodyTemperatureTone, gaugePercent, num, speedScale, vitalTone, type Tone } from "./instruments.ts";
import { specsFor, type ShipSpecs } from "./shipSpecs.ts";
import { shieldFaces, shieldQuadrants, shipDisplayName } from "./visuals.ts";
import { gameName, type ItemNames } from "./weapons.ts";

export const CARD_WIDTH = 480;
export const CARD_HEIGHT = 180;
export const BANNER_HEIGHT = 76;
/** The whole source, banners above the card: what to type in OBS. */
export const SOURCE_HEIGHT = BANNER_HEIGHT + 8 + CARD_HEIGHT;

const STATUSES = ["off", "waiting", "connected", "port"] as const;

export type StreamCardStatus = (typeof STATUSES)[number];

/** What the player may show or not, as stream_card.rs keeps it. */
export const STREAM_OPTIONS = [
  { id: "foot", label: "ON FOOT", hint: "Out of the ship: health, oxygen, food and water" },
  { id: "blueprints", label: "BLUEPRINT BANNER", hint: "When you receive a blueprint" },
  { id: "quantum", label: "QUANTUM BANNER", hint: "When a jump starts. Never where to" },
  { id: "missions", label: "MISSION BANNER", hint: "When you complete a mission, with its title. A title can say where you are" }
] as const;

export type StreamOption = (typeof STREAM_OPTIONS)[number]["id"];

export type StreamCardState = { enabled: boolean; status: StreamCardStatus; port: number; options: Record<StreamOption, boolean> };

export function parseStreamCard(raw: unknown): StreamCardState | null {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const status = STATUSES.find((known) => known === data.status);
  if (!status || typeof data.port !== "number") return null;
  const saved = (data.options ?? {}) as Record<string, unknown>;
  const options = Object.fromEntries(STREAM_OPTIONS.map(({ id }) => [id, saved[id] === true])) as Record<StreamOption, boolean>;
  return { enabled: data.enabled === true, status, port: data.port, options };
}

export const STREAM_CARD_LABELS: Record<StreamCardStatus, string> = {
  off: "OFF",
  waiting: "READY FOR OBS",
  connected: "SHOWN IN OBS",
  port: "PORT ALREADY USED"
};

export const streamCardLink = (state: StreamCardState): string => `http://127.0.0.1:${state.port}/card`;

export const SUMMARY_WIDTH = 820;
export const SUMMARY_HEIGHT = 190;
export const summaryLink = (state: StreamCardState): string => `http://127.0.0.1:${state.port}/summary`;

/** What it does, or what to do next. */
export function streamCardHint(state: StreamCardState): string {
  switch (state.status) {
    case "off":
      return "Your ship, its shields, speed and fuel in a corner of your stream. Never your name, nor where you are.";
    case "waiting":
      return `In OBS: Sources, +, Browser. Paste the link in URL, set Width ${CARD_WIDTH} and Height ${SOURCE_HEIGHT}, and tick "Refresh browser when scene becomes active".`;
    case "connected":
      return "It shows by itself in a ship, and hides at the game's menu: TEST shows an example there. Never your name, nor where you are.";
    case "port":
      return `Another program uses port ${state.port}. Close it: the card comes back by itself.`;
  }
}

type Values = Readonly<Record<string, unknown>>;

/** Out of any ship, in the game. */
export const onFoot = (values: Values): boolean => viewForLocomotion(values["actor.state.locomotion"]) === "foot";

/** In a ship: the game keeps some ship values for a while after the player leaves it. */
export function inShip(values: Values): boolean {
  const ship = values["vehicle.state.class_name"];
  return typeof ship === "string" && ship.trim() !== "" && !onFoot(values);
}

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "850 m", "2.4 km", "120 km" */
export function altitudeText(metres: number | null): string {
  if (metres === null) return "—";
  const size = Math.abs(metres);
  if (size < 999.5) return `${whole.format(metres)} m`;
  return `${(size < 99_950 ? tenths : whole).format(metres / 1000)} km`;
}

const I = "vehicle.state.flight.instruments.";
const share = (value: number | null) => (value === null ? "—" : `${Math.round(value)}%`);

export type StreamCardFace = {
  name: string;
  speed: string;
  /** 0–100, of the ship's top speed in this mode. */
  speedFill: number;
  g: string;
  altitude: string;
  hydrogen: number | null;
  quantum: number | null;
  hydrogenText: string;
  quantumText: string;
  shields: (number | null)[];
  hull: number | null;
};

export function streamCardFace(values: Values, names: ItemNames, specs: ShipSpecs | null): StreamCardFace {
  const ship = values["vehicle.state.class_name"];
  const speed = num(values[`${I}speed`]);
  const scale = speedScale(values["vehicle.state.master_mode.mode"], speed, specsFor(specs, ship));
  const g = num(values[`${I}g_meter.current`]);
  const hydrogen = percent(values[`${I}hydrogen_fuel`]);
  const quantum = percent(values[`${I}quantum_fuel`]);
  const hull = num(values["vehicle.state.health"]);
  return {
    // Not vehicle.state.name: the player may have written anything there.
    name: gameName(names, ship)?.name ?? shipDisplayName(ship) ?? "NO SHIP",
    speed: speed === null ? "—" : whole.format(Math.abs(speed)),
    speedFill: speed === null ? 0 : Math.min(100, (Math.abs(speed) / scale) * 100),
    g: g === null ? "—" : tenths.format(Math.abs(g) < 0.05 ? 0 : g),
    altitude: altitudeText(num(values[`${I}altitude`])),
    hydrogen,
    quantum,
    hydrogenText: share(hydrogen),
    quantumText: share(quantum),
    shields: shieldQuadrants(shieldFaces(values)),
    // The game sends 0 when it does not say.
    hull: hull !== null && hull > 0 ? percent(hull) : null
  };
}

// --- on foot ------------------------------------------------------------------------------------------------------

export type FootGauge = { text: string; percent: number; tone: Tone };
export type FootFace = { name: string; health: FootGauge; oxygen: FootGauge; hunger: FootGauge; thirst: FootGauge; heart: string; body: { text: string; tone: Tone } };

export function footFace(values: Values): FootFace {
  const gauge = (id: string): FootGauge => {
    const level = gaugePercent(values[`actor.vitals.${id}.current`], values[`actor.vitals.${id}.max`]);
    return { text: share(level), percent: level ?? 0, tone: vitalTone(level) };
  };
  const heart = num(values["actor.vitals.heart_rate"]);
  const body = num(values["actor.vitals.body_temperature.current"]);
  return {
    name: values["actor.state.locomotion"] === "ACTOR_LOCOMOTION_STATE_EVA" ? "EVA" : "ON FOOT",
    health: gauge("health"),
    oxygen: gauge("oxygen"),
    hunger: gauge("hunger"),
    thirst: gauge("thirst"),
    heart: heart === null ? "—" : whole.format(heart),
    body: { text: body === null ? "—" : `${tenths.format(body)}°`, tone: bodyTemperatureTone(body) }
  };
}

// --- banners --------------------------------------------------------------------------------------------------------

export type Banner = { id: string; kind: "mission" | "blueprint" | "quantum"; label: string; title: string };

/** Something that happened longer ago is no news: the app has just opened, or a banner was just ticked. */
export const BANNER_NEWS_MS = 60_000;

/** Makes banners of what the app sends: each thing once, and nothing of what was there before the page. */
export class BannerNews {
  private seen = new Set<string>();
  private quantum = false;
  private first = true;

  read(raw: unknown, now: number): Banner[] {
    const news = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const found: Banner[] = [];
    const look = (list: unknown, make: (item: Record<string, unknown>) => Banner) => {
      for (const item of Array.isArray(list) ? (list as Record<string, unknown>[]) : []) {
        const banner = make(item);
        if (this.seen.has(banner.id)) continue;
        this.seen.add(banner.id);
        // A minute of slack on either side; a time that cannot be read is no news.
        if (!this.first && Math.abs(now - Date.parse(String(item.at))) <= BANNER_NEWS_MS) found.push(banner);
      }
    };
    const text = (value: unknown, other: string) => (typeof value === "string" && value ? value : other);
    look(news.missions, (item) => ({ id: `mission ${String(item.id)}`, kind: "mission", label: "MISSION COMPLETE", title: text(item.title, "Contract") }));
    look(news.blueprints, (item) => ({
      id: `blueprint ${String(item.at)} ${String(item.name)}`,
      kind: "blueprint",
      label: "BLUEPRINT RECEIVED",
      title: text(item.name, "Blueprint")
    }));
    const quantum = news.quantum === true;
    if (quantum && !this.quantum && !this.first) found.push({ id: `quantum ${now}`, kind: "quantum", label: "QUANTUM TRAVEL", title: "Jump started" });
    this.quantum = quantum;
    this.first = false;
    return found;
  }
}

// --- the end of the stream --------------------------------------------------------------------------------------------

export type StreamSummary = { tiles: { label: string; value: string }[]; ships: string[] };

/** The session of the log followed now, in numbers; null before the player joined the universe. */
export function streamSummary({ sessions, names }: Logbook): StreamSummary | null {
  const session = sessions.find((one) => one.live && one.universe);
  if (!session) return null;
  const tile = (label: string, value: number | string) => ({ label, value: String(value) });
  return {
    tiles: [
      tile("PLAYED", durationText(session.playedMs)),
      tile("MISSIONS DONE", missionCounts(session.missions).completed),
      tile("QUANTUM JUMPS", session.quantum),
      tile("BLUEPRINTS", session.blueprints.length)
    ],
    ships: [...new Set(session.ships.map((ship) => names[ship] ?? shipDisplayName(ship) ?? ship))]
  };
}

// --- TEST -----------------------------------------------------------------------------------------------------------

/** How long the example stays. */
export const TEST_MS = 20_000;

/** Made up, and it says so: this may be on a stream. */
export const TEST_VALUES: Values = {
  "vehicle.state.class_name": "Example",
  "vehicle.state.type": "VEHICLE_TYPE_SPACESHIP",
  [`${I}speed`]: 214,
  [`${I}g_meter.current`]: 1.8,
  [`${I}altitude`]: 2400,
  [`${I}hydrogen_fuel`]: 0.82,
  [`${I}quantum_fuel`]: 0.64,
  "vehicle.state.shields.faces.0": 1,
  "vehicle.state.shields.faces.1": 0.5,
  "vehicle.state.shields.faces.2": 1,
  "vehicle.state.shields.faces.3": 0.9
};

/** One of each kind, for the `test`th press. */
export function testBanners(test: number): Banner[] {
  return [
    { id: `test ${test} mission`, kind: "mission", label: "MISSION COMPLETE", title: "Example" },
    { id: `test ${test} blueprint`, kind: "blueprint", label: "BLUEPRINT RECEIVED", title: "Example" },
    { id: `test ${test} quantum`, kind: "quantum", label: "QUANTUM TRAVEL", title: "Example" }
  ];
}
