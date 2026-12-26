/**
 * The gallery itself (one Durable Object, SQLite): the panels, what waits for the owner, and today's counts.
 *
 * Nothing says who sent a panel: only a hash of the secret their app keeps, to take it back. An address is kept only as a
 * hash salted with a random number: for the day's counts, deleted the next day, and for a panel's reports, deleted with the
 * owner's answer.
 */
import { LANGUAGES, WHYS, address, question } from "./messages.mjs";
import { risksOf, look, print } from "./robot.mjs";

/** A day: panels for one address, for everyone, and everything else for one address. */
export const DAILY_EACH = 6;
export const DAILY_ALL = 200;
export const DAILY_OTHER = 300;
/** Reports from this many different people hide a panel until the owner answers. */
export const HIDING = 3;
const MOST = 2000;
/** On the owner's page, for each of its two lists. */
const SHOWN = 500;
const RETRY_MS = 10 * 60_000;
const DAY_MS = 24 * 3600_000;

/** Reasons kept before the pages had two languages are in French only. */
const reasonsOf = (why) => JSON.parse(why).map((one) => (typeof one === "string" ? { en: one, fr: one } : one));
const answer = (status, data = {}) => ({ status, data });
const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const hash = async (text) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const random = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const day = () => new Date().toISOString().slice(0, 10);

export class Store {
  /** `ours`: the panels that come with the server (`ours.json`). */
  constructor(state, env, ours) {
    this.state = state;
    this.env = env;
    this.ours = ours;
    this.sql = (query, ...values) => state.storage.sql.exec(query, ...values).toArray();
    this.sql(`CREATE TABLE IF NOT EXISTS panels (id TEXT PRIMARY KEY, status TEXT, title TEXT, by TEXT, kind TEXT, about TEXT, panel TEXT,
      print TEXT, risks TEXT, at INTEGER, owner TEXT, secret TEXT)`);
    this.sql("CREATE TABLE IF NOT EXISTS added (id TEXT PRIMARY KEY, times INTEGER)");
    this.sql("CREATE TABLE IF NOT EXISTS reports (id TEXT, who TEXT, why TEXT, PRIMARY KEY (id, who))");
    // What waits for the owner's answer. `told`: Discord has it.
    this.sql("CREATE TABLE IF NOT EXISTS asked (id TEXT PRIMARY KEY, reported INTEGER, why TEXT, told INTEGER)");
    this.sql("CREATE TABLE IF NOT EXISTS counts (day TEXT, what TEXT, times INTEGER, PRIMARY KEY (day, what))");
    this.sql("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT)");
  }

  setting(name, value) {
    if (value !== undefined) this.sql("INSERT OR REPLACE INTO settings VALUES (?, ?)", name, value);
    return this.sql("SELECT value FROM settings WHERE name = ?", name)[0]?.value ?? null;
  }

  /** The owner's language, chosen on their page. */
  get lang() {
    return this.setting("lang") ?? LANGUAGES[0];
  }

  get flags() {
    return { open: this.setting("gallery") !== "off", sends: this.setting("sends") !== "off" };
  }

  /** How many times today, this one included; the days before are deleted. */
  count(what) {
    this.sql("DELETE FROM counts WHERE day <> ?", day());
    this.sql("INSERT INTO counts VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET times = times + 1", day(), what);
    return this.sql("SELECT times FROM counts WHERE day = ? AND what = ?", day(), what)[0].times;
  }

  async person(address, forever = false) {
    const name = forever ? "salt" : `salt ${day()}`;
    if (!forever) this.sql("DELETE FROM settings WHERE name LIKE 'salt %' AND name <> ?", name);
    const salt = this.setting(name) ?? this.setting(name, random(16));
    return (await hash(`${salt} ${address}`)).slice(0, 24);
  }

  /** Every request that writes counts, so that nobody fills the server. */
  async tooMany(address) {
    return this.count(`other ${await this.person(address)}`) > DAILY_OTHER;
  }

  list() {
    if (!this.flags.open) return answer(200, { ...this.flags, panels: [] });
    const times = Object.fromEntries(this.sql("SELECT id, times FROM added").map((one) => [one.id, one.times]));
    const facts = (one, panel, risks) => ({
      id: one.id, title: panel?.title ?? one.title, by: one.by, kind: one.kind, about: one.about, at: one.at, added: times[one.id] ?? 0, risks
    });
    const gone = this.sql("SELECT id FROM panels WHERE status = 'gone'").map((one) => one.id);
    return answer(200, {
      ...this.flags,
      panels: [
        ...this.ours.filter((one) => !gone.includes(one.id)).map((one) => ({ ...facts(one, one.panel, risksOf(one.panel)), ours: true })),
        ...this.sql("SELECT * FROM panels WHERE status = 'online' ORDER BY at DESC LIMIT ?", MOST).map((one) => facts(one, null, JSON.parse(one.risks)))
      ]
    });
  }

  /** The panels themselves, a few at a time. */
  drawings(ids) {
    if (!this.flags.open) return answer(200, { panels: {} });
    const found = {};
    for (const id of ids) {
      const ours = this.ours.find((one) => one.id === id)?.panel;
      const row = ours ? null : this.sql("SELECT panel FROM panels WHERE id = ? AND status = 'online'", id)[0];
      if (ours || row) found[id] = ours ?? JSON.parse(row.panel);
    }
    return answer(200, { panels: found });
  }

  async send(data, address) {
    const { open, sends } = this.flags;
    if (!open || !sends) return answer(503, { error: "paused" });
    const who = await this.person(address);
    const sent = this.count(`send ${who}`);
    if (sent > DAILY_EACH || this.count("send") > DAILY_ALL) return answer(429, { error: "limit" });
    const others = [
      ...this.ours.map((one) => ({ title: one.panel.title, print: print(one.panel) })),
      ...this.sql("SELECT title, print FROM panels WHERE status IN ('online', 'waiting')").map((one) => ({ title: one.title, print: JSON.parse(one.print) }))
    ];
    const seen = look(data, others, sent - 1);
    if (seen.answer === "refused") return answer(200, { answer: "refused", checks: seen.checks });
    if (others.length >= MOST) return answer(503, { error: "full" });
    const [id, key] = [random(8), random(24)];
    this.sql("INSERT INTO panels VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, seen.answer, seen.panel.title, seen.by, seen.kind, seen.about,
      JSON.stringify(seen.panel), JSON.stringify(seen.print), JSON.stringify(risksOf(seen.panel)), Date.now(), await hash(key), random(16));
    if (seen.answer === "waiting") await this.ask(id, false, seen.doubts);
    return answer(201, { answer: seen.answer, checks: seen.checks, id, key });
  }

  /** The panels an app sent, by their ids and keys. */
  async mine(list) {
    const panels = [];
    for (const { id, key } of list) {
      const row = this.sql("SELECT status, owner FROM panels WHERE id = ?", id)[0];
      panels.push({ id, status: row && row.owner === (await hash(key)) ? row.status : "gone" });
    }
    return answer(200, { panels });
  }

  async takeBack({ id, key }) {
    const row = this.sql("SELECT owner FROM panels WHERE id = ?", id)[0];
    if (!row || row.owner !== (await hash(key))) return answer(404, { error: "not-found" });
    this.forget(id);
    this.sql("DELETE FROM panels WHERE id = ?", id);
    return answer(200);
  }

  async added(id, address) {
    if (!this.has(id)) return answer(404, { error: "not-found" });
    // Once a day for each person.
    if (this.count(`added ${id} ${await this.person(address)}`) === 1) this.sql("INSERT INTO added VALUES (?, 1) ON CONFLICT DO UPDATE SET times = times + 1", id);
    return answer(200);
  }

  has = (id) => this.known(id)?.status === "online";

  async report({ id, why }, address) {
    if (!this.has(id) || !Object.hasOwn(WHYS, why)) return answer(404, { error: "not-found" });
    const who = await this.person(`${id} ${address}`, true);
    // One person counts once, and is told to the owner once.
    if (this.sql("SELECT 1 AS x FROM reports WHERE id = ? AND who = ?", id, who).length) return answer(200);
    this.sql("INSERT INTO reports VALUES (?, ?, ?)", id, who, why);
    const reports = this.sql("SELECT why FROM reports WHERE id = ?", id);
    if (reports.length >= HIDING) this.sql("UPDATE panels SET status = 'hidden' WHERE id = ? AND status = 'online'", id);
    const reasons = Object.entries(WHYS).map(([name, text]) => [text, reports.filter((one) => one.why === name).length]).filter(([, times]) => times)
      .map(([text, times]) => ({ en: `${text.en}, ${times} ${times === 1 ? "time" : "times"}`, fr: `${text.fr}, ${times} fois` }));
    if (!this.has(id)) reasons.push({ en: "It is hidden until you answer", fr: "Il est caché en attendant ta réponse" });
    // Told at the first and when it is hidden; the owner's page always has them all.
    if (reports.length === 1 || reports.length === HIDING) await this.ask(id, true, reasons);
    else this.sql("UPDATE asked SET why = ? WHERE id = ?", JSON.stringify(reasons), id);
    return answer(200);
  }

  forget(id) {
    this.sql("DELETE FROM reports WHERE id = ?", id);
    this.sql("DELETE FROM asked WHERE id = ?", id);
  }

  // --- the owner ----------------------------------------------------------------------------------------------------

  /** Told from the alarm: Discord being down never keeps a player waiting, and it is tried again. */
  async ask(id, reported, why) {
    this.sql("INSERT OR REPLACE INTO asked VALUES (?, ?, ?, 0)", id, reported ? 1 : 0, JSON.stringify(why));
    await this.state.storage.setAlarm(Date.now() + 1000);
  }

  /** The first time, the address of the stop switches goes to Discord too. */
  async greet() {
    if (this.env.DISCORD_WEBHOOK && !this.setting("owner") && (await this.state.storage.getAlarm()) === null) await this.state.storage.setAlarm(Date.now() + 1000);
  }

  async alarm() {
    let left = false;
    const tries = this.sql("SELECT * FROM asked WHERE told = 0").map((row) => () => this.tell(row));
    if (!this.setting("owner")) tries.unshift(() => this.move());
    for (const one of tries) {
      try {
        await one();
      } catch (problem) {
        left = true;
        // Never the panel, nor who sent it.
        console.error(`The owner was not told: ${problem instanceof Error ? problem.message : problem}`);
      }
    }
    if (left) await this.state.storage.setAlarm(Date.now() + RETRY_MS);
  }

  async discord(message) {
    if (!this.env.DISCORD_WEBHOOK) throw new Error("no Discord webhook");
    const said = await fetch(this.env.DISCORD_WEBHOOK, {
      method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "CitizenTelemetry" }, body: JSON.stringify(message), signal: AbortSignal.timeout(15_000)
    });
    if (!said.ok) throw new Error(`Discord answered ${said.status}`);
  }

  url = (name) => `${this.env.ADDRESS ?? "https://gallery.citizen-telemetry.workers.dev"}/owner/${name}`;

  async tell({ id, reported, why }) {
    const one = this.known(id);
    if (!one) return this.forget(id);
    await this.discord(question({ title: one.panel.title, why: reasonsOf(why), reported: reported === 1, url: this.url(`${id}-${one.secret}`) }, this.lang));
    this.sql("UPDATE asked SET told = 1 WHERE id = ?", id);
  }

  /** A new address for the stop switches: the old one works until Discord has the new one. */
  async move() {
    const next = random(16);
    await this.discord(address(this.url(next), this.lang));
    this.setting("owner", next);
  }

  /** A panel, ours or a player's, whatever its status, with the secret of its page. */
  known(id) {
    const ours = this.ours.find((one) => one.id === id);
    const row = this.sql("SELECT * FROM panels WHERE id = ?", id)[0];
    if (ours) return { ...ours, status: row?.status ?? "online", secret: this.setting(`secret ${id}`) ?? this.setting(`secret ${id}`, random(16)) };
    return row ? { ...row, panel: JSON.parse(row.panel) } : null;
  }

  question({ id, secret }) {
    const one = this.known(id);
    if (one?.secret !== secret) return answer(404);
    const asked = this.sql("SELECT reported, why FROM asked WHERE id = ?", id)[0];
    const { panel, by, about, kind, status } = one;
    return answer(200, { title: panel.title, panel, by, about, kind, status, why: asked ? reasonsOf(asked.why) : null, reported: asked?.reported === 1, lang: this.lang });
  }

  /** The owner's answer, which they can change later on the same page. */
  decide({ id, secret, what }) {
    if (this.known(id)?.secret !== secret) return answer(404);
    if (what === "yes" || what === "no") return this.settle(id, what === "yes");
    return this.speak(what) ? answer(200) : answer(400);
  }

  speak(what) {
    const lang = LANGUAGES.find((one) => what === `lang:${one}`);
    if (lang) this.setting("lang", lang);
    return lang !== undefined;
  }

  /** In the gallery, or out of it: a panel taken out is kept, to be put back. */
  settle(id, yes) {
    const one = this.known(id);
    if (!one) return answer(404);
    if (this.ours.some((other) => other.id === id)) {
      if (yes) this.sql("DELETE FROM panels WHERE id = ?", id);
      else this.sql("INSERT OR REPLACE INTO panels (id, status) VALUES (?, 'gone')", id);
    } else {
      this.sql("UPDATE panels SET status = ?, at = ? WHERE id = ?", yes ? "online" : "refused", yes && one.status === "waiting" ? Date.now() : one.at, id);
    }
    this.forget(id);
    return answer(200);
  }

  stop({ secret }) {
    if (!secret || secret !== this.setting("owner")) return answer(404);
    const asked = this.sql("SELECT id, reported FROM asked").flatMap(({ id, reported }) => {
      const one = this.known(id);
      return one ? [{ id, secret: one.secret, title: one.panel.title, reported: reported === 1 }] : [];
    });
    const times = Object.fromEntries(this.sql("SELECT id, times FROM added").map((one) => [one.id, one.times]));
    const line = ({ id, secret, title, by }) => ({ id, secret, title, by, added: times[id] ?? 0 });
    const ours = this.ours.map((one) => this.known(one.id));
    const list = (...states) => [
      ...this.sql(`SELECT id, secret, title, by FROM panels WHERE status IN (${states.map(() => "?").join()}) AND title IS NOT NULL ORDER BY at DESC LIMIT ?`, ...states, SHOWN).map(line),
      ...ours.filter((one) => states.includes(one.status)).map((one) => line({ ...one, title: one.panel.title }))
    ];
    return answer(200, { ...this.flags, asked, online: list("online"), off: list("refused", "gone"), lang: this.lang });
  }

  async turn({ secret, what }) {
    if (!secret || secret !== this.setting("owner")) return answer(404);
    if (what === "move") {
      try {
        await this.move();
        return answer(200, { moved: this.lang });
      } catch (problem) {
        console.error(`The address was not changed: ${problem instanceof Error ? problem.message : problem}`);
        return answer(502);
      }
    }
    if (this.speak(what)) return answer(200);
    const [, change, id] = /^(add|remove):([a-z0-9-]{3,40})$/.exec(what) ?? [];
    if (id) return this.settle(id, change === "add");
    const [, name, state] = /^(sends|gallery)-(on|off)$/.exec(what) ?? [];
    if (!name) return answer(400);
    this.setting(name, state);
    return answer(200);
  }
}
