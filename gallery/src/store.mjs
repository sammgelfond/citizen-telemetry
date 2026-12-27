/**
 * The gallery itself (one Durable Object, SQLite): the panels, what waits for the owner, and today's counts.
 *
 * Nothing says who sent a panel: only a hash of the secret their app keeps, to take it back, and the account it is in when they chose
 * to have one (`accounts.mjs`: a scrambled number). An address is kept only as a
 * hash salted with a random number: for the day's counts, deleted at midnight (UTC), and for a panel's reports, deleted with the
 * owner's answer (at midnight, since they can undo it). Of a panel that was not accepted, a hash of what it is stays, so that the
 * very same never comes back. The owner's history keeps the titles of what was sent, for 30 days.
 */
import { Accounts } from "./accounts.mjs";
import { AGAIN, LANGUAGES, REASONS, REFUSED, WHYS, address, question } from "./messages.mjs";
import { keyText, presses, whatOf } from "./panel.mjs";
import { look, print, risk, risksOf } from "./robot.mjs";
import { answer, hash, random } from "./tools.mjs";

/** A day: panels for one address (and as many HUDs, and widgets), all of them for everyone, and everything else for one address. */
export const DAILY_EACH = 6;
export const DAILY_ALL = 200;
export const DAILY_OTHER = 300;
/** Reports from this many different people hide a panel until the owner answers. */
export const HIDING = 3;
const MOST = 2000;
/** On the owner's page: how many of the players', and of its history's lines. */
const SHOWN = 1000;
const LINES = 400;
const HISTORY_DAYS = 30;
/** What the owner's answer clears, and UNDO brings back. */
const TIED = ["reasons", "asked", "reports", "befores"];
const RETRY_MS = 10 * 60_000;
const DAY_MS = 24 * 3600_000;

/** Reasons kept before the pages had two languages are in French only. */
const reasonsOf = (why) => JSON.parse(why).map((one) => (typeof one === "string" ? { en: one, fr: one } : one));
const day = () => new Date().toISOString().slice(0, 10);

export class Store {
  /** `ours`: what comes with the server (`ours.mjs`). `insert`: the widgets and HUDs every player has already (`insert.mjs`). */
  constructor(state, env, ours, insert = []) {
    this.state = state;
    this.env = env;
    this.ours = ours;
    this.insert = insert;
    this.sql = (query, ...values) => state.storage.sql.exec(query, ...values).toArray();
    this.sql(`CREATE TABLE IF NOT EXISTS panels (id TEXT PRIMARY KEY, status TEXT, title TEXT, by TEXT, kind TEXT, about TEXT, panel TEXT,
      print TEXT, risks TEXT, at INTEGER, owner TEXT, secret TEXT)`);
    this.sql("CREATE TABLE IF NOT EXISTS added (id TEXT PRIMARY KEY, times INTEGER)");
    this.sql("CREATE TABLE IF NOT EXISTS reports (id TEXT, who TEXT, why TEXT, PRIMARY KEY (id, who))");
    // What waits for the owner's answer. `told`: Discord has it.
    this.sql("CREATE TABLE IF NOT EXISTS asked (id TEXT PRIMARY KEY, reported INTEGER, why TEXT, told INTEGER)");
    // How many times its maker changed it; why the owner did not accept it ("": they did not say); what never comes back.
    this.sql("CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, number INTEGER)");
    // "hud" or "widget": a panel has no line here.
    this.sql("CREATE TABLE IF NOT EXISTS whats (id TEXT PRIMARY KEY, what TEXT)");
    this.sql("CREATE TABLE IF NOT EXISTS reasons (id TEXT PRIMARY KEY, why TEXT)");
    // What the owner refused, once its maker changed it: they see both.
    this.sql("CREATE TABLE IF NOT EXISTS befores (id TEXT PRIMARY KEY, panel TEXT)");
    this.sql("CREATE TABLE IF NOT EXISTS log (at INTEGER, who TEXT, did TEXT, id TEXT, title TEXT, why TEXT)");
    this.sql("CREATE TABLE IF NOT EXISTS banned (print TEXT PRIMARY KEY)");
    this.sql("CREATE TABLE IF NOT EXISTS counts (day TEXT, what TEXT, times INTEGER, PRIMARY KEY (day, what))");
    this.sql("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT)");
    this.accounts = new Accounts(this);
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

  /** Yesterday's counts, their salt and the last answer: nothing is left of who came. And the history's old lines. */
  clean() {
    this.sql("DELETE FROM counts WHERE day <> ?", day());
    for (const name of ["salt", "undo"]) this.sql("DELETE FROM settings WHERE name LIKE ? AND name <> ?", `${name} %`, `${name} ${day()}`);
    this.sql("DELETE FROM log WHERE at < ?", Date.now() - HISTORY_DAYS * DAY_MS);
  }

  /** The alarm rings at `at`, or before: there is only one, for Discord and for the night's cleaning. */
  async wake(at) {
    const set = await this.state.storage.getAlarm();
    if (set === null || set > at) await this.state.storage.setAlarm(at);
  }

  /** Midnight, when there is something to clean. */
  async wakeAtNight() {
    if (this.sql("SELECT 1 AS x FROM counts UNION ALL SELECT 1 FROM log UNION ALL SELECT 1 FROM settings WHERE name LIKE 'undo %' LIMIT 1").length) await this.wake(Date.parse(`${day()}T00:00:00Z`) + DAY_MS);
  }

  /** How many times today, this one included. */
  count(what) {
    this.clean();
    this.sql("INSERT INTO counts VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET times = times + 1", day(), what);
    return this.sql("SELECT times FROM counts WHERE day = ? AND what = ?", day(), what)[0].times;
  }

  async person(address, forever = false) {
    const name = forever ? "salt" : `salt ${day()}`;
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
    const versions = this.versions();
    const whats = this.whats();
    const facts = (one, panel, risks) => ({
      version: versions[one.id] ?? 0, what: panel ? whatOf(panel) : (whats[one.id] ?? "panel"),
      id: one.id, title: panel?.title ?? one.title, by: one.by, kind: one.kind, about: one.about, at: one.at, added: times[one.id] ?? 0, risks
    });
    const gone = this.sql("SELECT id FROM panels WHERE status IN ('gone', 'deleted')").map((one) => one.id);
    return answer(200, {
      ...this.flags,
      panels: [
        ...this.ours.filter((one) => !gone.includes(one.id)).map((one) => ({ ...facts(one, one.panel, risksOf(one.panel)), ours: true })),
        ...this.sql("SELECT * FROM panels WHERE status = 'online' ORDER BY at DESC LIMIT ?", MOST).map((one) => facts(one, null, JSON.parse(one.risks)))
      ]
    });
  }

  versions = () => Object.fromEntries(this.sql("SELECT id, number FROM versions").map((one) => [one.id, one.number]));

  whats = () => Object.fromEntries(this.sql("SELECT id, what FROM whats").map((one) => [one.id, one.what]));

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

  /** What a new one is compared with: everything every player has or can have already, but `id` itself. */
  others = (id = "") => [
    ...this.insert.map((one) => ({ ...one, insert: true })),
    ...this.ours.filter((one) => one.id !== id).map((one) => ({ title: one.panel.title, print: print(one.panel) })),
    ...this.sql("SELECT title, print FROM panels WHERE status IN ('online', 'waiting') AND id <> ?", id).map((one) => ({ title: one.title, print: JSON.parse(one.print) }))
  ];

  /** What the robot says, for a new panel or a new version of `row`; `stop`: the answer when it goes no further. */
  async look(data, address, row = null) {
    const { open, sends } = this.flags;
    if (!open || !sends) return { stop: answer(503, { error: "paused" }) };
    const what = row ? whatOf(JSON.parse(row.panel)) : data.what;
    // Each sort has its own count: a few widgets do not keep a panel out.
    const sent = this.count(`send${what === "panel" ? "" : ` ${what}`} ${await this.person(address)}`);
    if (sent > DAILY_EACH || this.count("send") > DAILY_ALL) return { stop: answer(429, { error: "limit" }) };
    const others = this.others(row?.id);
    // A change to what is in the gallery is not one panel more.
    const seen = look({ ...data, what }, others, row?.status === "online" ? 0 : sent - 1);
    // The words around a refused panel may change without the panel: the owner sees it again.
    if (seen.answer !== "refused" && JSON.stringify(seen.print) !== row?.print && (await this.banned(seen.print))) {
      seen.answer = "refused";
      seen.checks = seen.checks.map((one) => (one.id === "new" ? { id: "new", state: "bad", note: "The very same was taken out of the gallery" } : one));
    }
    if (seen.answer === "refused") {
      const { id, note } = seen.checks.find((one) => one.state === "bad");
      this.note("robot", "refused", { title: data.panel?.title }, [{ en: note, fr: `${REFUSED[id]} : ${note}` }]);
    }
    if (seen.answer === "refused") return { stop: answer(200, { answer: "refused", checks: seen.checks }) };
    return { seen, others };
  }

  banned = async (made) => this.sql("SELECT 1 AS x FROM banned WHERE print = ?", await hash(made.join())).length > 0;

  /** The very same panel cannot be sent again, or can once more. */
  async ban(row, yes) {
    if (!row?.print) return;
    this.sql(yes ? "INSERT OR IGNORE INTO banned VALUES (?)" : "DELETE FROM banned WHERE print = ?", await hash(JSON.parse(row.print).join()));
  }

  /** Sent by the app that has this key. */
  async isTheirs({ id, key }) {
    const owner = key && this.sql("SELECT owner FROM panels WHERE id = ?", id)[0]?.owner;
    return Boolean(owner) && owner === (await hash(key));
  }

  /** Null when the key or the account may change it, or why not. */
  async refusal({ id, key, session }) {
    if (await this.isTheirs({ id, key })) return null;
    if (!session) return answer(404, { error: "not-found" });
    const account = await this.accounts.of(session);
    if (!account) return answer(401, { error: "session" });
    return this.accounts.owns(account, id) ? null : answer(404, { error: "not-found" });
  }

  /** A new version, by who sent the panel: it keeps its place, its page and how many times it was added. */
  async update({ id, key, session, ...data }, address) {
    const no = await this.refusal({ id, key, session });
    if (no) return no;
    const row = this.sql("SELECT * FROM panels WHERE id = ?", id)[0];
    const { stop, seen } = await this.look(data, address, row);
    if (stop) return stop;
    const asked = this.sql("SELECT reported, why FROM asked WHERE id = ?", id)[0];
    const refused = this.reason(id) !== null;
    // What the owner refused, or players had hidden, is never back without the owner.
    const status = refused || row.status === "hidden" ? "waiting" : seen.answer;
    this.sql("UPDATE panels SET status = ?, title = ?, by = ?, kind = ?, about = ?, panel = ?, print = ?, risks = ? WHERE id = ?", status, seen.panel.title, seen.by, seen.kind,
      seen.about, JSON.stringify(seen.panel), JSON.stringify(seen.print), JSON.stringify(risksOf(seen.panel)), id);
    this.sql("INSERT INTO versions VALUES (?, 1) ON CONFLICT DO UPDATE SET number = number + 1", id);
    if (refused) this.sql("INSERT OR IGNORE INTO befores VALUES (?, ?)", id, row.panel);
    const why = [...(refused ? [AGAIN] : []), ...seen.doubts, ...(asked?.reported ? reasonsOf(asked.why) : [])];
    this.note("robot", status === "waiting" ? "waiting" : "update", { id, title: seen.panel.title }, status === "waiting" ? why : []);
    if (status === "waiting") await this.ask(id, false, why);
    else if (asked && !asked.reported) this.sql("DELETE FROM asked WHERE id = ?", id);
    return answer(200, { answer: status, checks: seen.checks, id, version: this.versions()[id] });
  }

  /** Why the owner did not accept it, "" when they did not say, null when they never refused it. */
  reason = (id) => this.sql("SELECT why FROM reasons WHERE id = ?", id)[0]?.why ?? null;

  /** `session`: it goes into that account too. Ended, the panel is sent all the same, and the app is told. */
  async send({ session, ...data }, address) {
    const { stop, seen, others } = await this.look(data, address);
    if (stop) return stop;
    if (others.length >= MOST) return answer(503, { error: "full" });
    const [id, key] = [random(8), random(24)];
    this.sql("INSERT INTO panels VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, seen.answer, seen.panel.title, seen.by, seen.kind, seen.about,
      JSON.stringify(seen.panel), JSON.stringify(seen.print), JSON.stringify(risksOf(seen.panel)), Date.now(), await hash(key), null);
    if (seen.what !== "panel") this.sql("INSERT INTO whats VALUES (?, ?)", id, seen.what);
    this.note("robot", seen.answer, { id, title: seen.panel.title }, seen.doubts);
    if (seen.answer === "waiting") await this.ask(id, false, seen.doubts);
    const account = await this.accounts.of(session);
    if (account) this.accounts.give(id, account);
    return answer(201, { answer: seen.answer, checks: seen.checks, id, key, ...(session ? { session: account !== null } : {}) });
  }

  /** How one of theirs stands. */
  stands(id) {
    const row = this.sql("SELECT status, title, kind, about, by, at FROM panels WHERE id = ?", id)[0];
    return row && {
      id, ...row, what: this.sql("SELECT what FROM whats WHERE id = ?", id)[0]?.what ?? "panel", version: this.sql("SELECT number FROM versions WHERE id = ?", id)[0]?.number ?? 0,
      added: this.sql("SELECT times FROM added WHERE id = ?", id)[0]?.times ?? 0, reason: row.status === "refused" ? this.reason(id) || null : null
    };
  }

  /** The panels an app sent, by their ids and keys, and those of its account when it is connected. */
  async mine({ panels: list, session }) {
    const panels = [];
    for (const one of list) panels.push((await this.isTheirs(one)) ? this.stands(one.id) : { id: one.id, status: "gone" });
    if (!session) return answer(200, { panels });
    const account = await this.accounts.of(session);
    return answer(200, { panels, session: account !== null, account: account ? this.accounts.owned(account).map((id) => this.stands(id)).filter(Boolean) : [] });
  }

  async takeBack(given) {
    const no = await this.refusal(given);
    if (no) return no;
    await this.withdraw(given.id);
    return answer(200);
  }

  /** Out of the gallery, by its maker. */
  async withdraw(id) {
    const row = this.sql("SELECT status, print FROM panels WHERE id = ?", id)[0];
    if (!row) return;
    // Taken back while it is hidden or refused, it does not come back as a new one.
    if (row.status === "hidden" || this.reason(id) !== null) await this.ban(row, true);
    this.drop(id);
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
    this.note("players", "reported", { id, title: this.known(id).panel.title }, [WHYS[why]]);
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

  /** Nothing is left of it. */
  drop(id) {
    this.forget(id);
    if (this.undoing()?.id === id) this.sql("DELETE FROM settings WHERE name LIKE 'undo %'");
    for (const table of ["added", "versions", "reasons", "whats", "befores", "log", "owners", "panels"]) this.sql(`DELETE FROM ${table} WHERE id = ?`, id);
  }

  // --- the owner ----------------------------------------------------------------------------------------------------

  /** Told from the alarm: Discord being down never keeps a player waiting, and it is tried again. */
  async ask(id, reported, why) {
    this.sql("INSERT OR REPLACE INTO asked VALUES (?, ?, ?, 0)", id, reported ? 1 : 0, JSON.stringify(why));
    await this.wake(Date.now() + 1000);
  }

  /** The first time, the address of the owner's page goes to Discord too. */
  async greet() {
    if (!this.env.DISCORD_WEBHOOK || this.setting("owner")) return;
    // One that rings soon is a new try already.
    const set = await this.state.storage.getAlarm();
    if (set === null || set > Date.now() + RETRY_MS) await this.state.storage.setAlarm(Date.now() + 1000);
  }

  async alarm() {
    this.clean();
    this.accounts.clean();
    await this.accounts.forget().catch((problem) => console.error(`Old accounts were not erased: ${problem instanceof Error ? problem.message : problem}`));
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
    if (left) await this.wake(Date.now() + RETRY_MS);
    await this.wakeAtNight();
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
    if (!this.setting("owner")) throw new Error("the owner has no page yet");
    await this.discord(question({ what: whatOf(one.panel), title: one.panel.title, why: reasonsOf(why), reported: reported === 1, url: `${this.url(this.setting("owner"))}#${id}` }, this.lang));
    this.sql("UPDATE asked SET told = 1 WHERE id = ?", id);
  }

  /** A new address for the owner's page: the old one works until Discord has the new one. */
  async move() {
    const next = random(16);
    await this.discord(address(this.url(next), this.lang));
    this.setting("owner", next);
  }

  /** One of them, ours or a player's, whatever its status. Null once it is deleted. */
  known(id) {
    const ours = this.ours.find((one) => one.id === id);
    const row = this.sql("SELECT * FROM panels WHERE id = ?", id)[0];
    if (row?.status === "deleted") return null;
    if (ours) return { ...ours, status: row?.status ?? "online", ours: true };
    return row ? { ...row, panel: JSON.parse(row.panel), ours: false } : null;
  }

  /** A line of the page's HISTORY, for 30 days. `who`: "robot", "players" or "you". Never who sent or reported it. */
  note(who, did, { id = null, title = "" } = {}, why = []) {
    this.sql("INSERT INTO log VALUES (?, ?, ?, ?, ?, ?)", Date.now(), who, did, id, typeof title === "string" ? title.slice(0, 40) : "", JSON.stringify(why));
  }

  isOwner = (secret) => Boolean(secret) && secret === this.setting("owner");

  /** Everything the owner's page shows but the pictures (`one`). */
  desk({ secret }) {
    if (!this.isOwner(secret)) return answer(404);
    const all = (query) => Object.fromEntries(this.sql(query).map((one) => [one.id, one]));
    const asked = all("SELECT * FROM asked");
    const [times, reasons, befores, whats, versions] = [all("SELECT * FROM added"), all("SELECT * FROM reasons"), all("SELECT id FROM befores"), this.whats(), this.versions()];
    const since = all("SELECT id, MAX(at) AS at FROM log WHERE id IN (SELECT id FROM asked) GROUP BY id");
    const reports = all("SELECT id, COUNT(*) AS times FROM reports GROUP BY id");
    const line = ({ id, title, by, kind, about, status, at, risks, ours = false, what = whats[id] ?? "panel" }) => ({
      id, title, by, kind, about, status, ours, what, risks, at: (asked[id] && since[id]?.at) || at, added: times[id]?.times ?? 0, version: versions[id] ?? 0,
      reason: status === "refused" ? reasons[id]?.why || null : null, before: id in befores,
      why: asked[id] ? reasonsOf(asked[id].why) : null, reported: asked[id]?.reported === 1, reports: reports[id]?.times ?? 0
    });
    return answer(200, {
      ...this.flags, lang: this.lang, undo: this.undoing()?.id ?? null,
      items: [
        ...this.sql(`SELECT id, status, title, by, kind, about, risks, at FROM panels WHERE title IS NOT NULL
          ORDER BY id IN (SELECT id FROM asked) DESC, at DESC LIMIT ?`, SHOWN).map((one) => line({ ...one, risks: JSON.parse(one.risks) })),
        ...this.ours.map((one) => this.known(one.id)).filter(Boolean).map((one) => line({ ...one, title: one.panel.title, what: whatOf(one.panel), risks: risksOf(one.panel) }))
      ],
      log: this.sql("SELECT at, who, did, id, title, why FROM log ORDER BY at DESC, rowid DESC LIMIT ?", LINES).map((one) => ({ ...one, why: JSON.parse(one.why) }))
    });
  }

  /** One of them whole: its picture, what it presses, what the robot checked, and what the owner had refused before. */
  one({ secret, id }) {
    const one = this.isOwner(secret) ? this.known(id) : null;
    if (!one) return answer(404);
    const { panel, by, about, kind } = one;
    const before = this.sql("SELECT panel FROM befores WHERE id = ?", id)[0];
    return answer(200, {
      panel, before: before ? JSON.parse(before.panel) : null,
      keys: presses(panel).map((press) => {
        const danger = risk(press);
        return { name: press.name, key: press.key ? keyText(press.key) : null, action: press.action ?? null, risk: danger ? { en: danger.en, fr: danger.fr } : null };
      }),
      checks: look({ what: whatOf(panel), panel, by: by ?? "", about: about ?? "", kind }, this.others(id)).checks.map(({ id: check, state }) => ({ id: check, state }))
    });
  }

  /** The owner's buttons. */
  async turn({ secret, what, id, why }) {
    if (!this.isOwner(secret)) return answer(404);
    if (what === "move") {
      try {
        await this.move();
        return answer(200, { moved: true });
      } catch (problem) {
        console.error(`The address was not changed: ${problem instanceof Error ? problem.message : problem}`);
        return answer(502, { error: "discord" });
      }
    }
    const [, name, state] = /^(sends|gallery)-(on|off)$/.exec(what) ?? [];
    const lang = LANGUAGES.find((one) => what === `lang:${one}`);
    let failed = null;
    if (lang) this.setting("lang", lang);
    else if (name) {
      if ((this.setting(name) ?? "on") !== state) this.note("you", what);
      this.setting(name, state);
    } else if (what === "yes" || what === "no") failed = await this.settle(id, what === "yes", why);
    else if (what === "delete") failed = await this.erase(id);
    else if (what === "undo") failed = await this.undo(id);
    else return answer(400, { error: "request" });
    return failed ?? this.desk({ secret });
  }

  /** In the gallery, or out of it: what is taken out is kept, to be put back. `why`: one of REASONS, for its maker. Null, or what is wrong. */
  async settle(id, yes, why = "") {
    const one = this.known(id);
    if (!one) return answer(404, { error: "not-found" });
    if (typeof why !== "string" || (why && (yes || one.ours || !Object.hasOwn(REASONS, why)))) return answer(400, { error: "request" });
    const table = (name) => this.sql(`SELECT * FROM ${name} WHERE id = ?`, id);
    this.setting(`undo ${day()}`, JSON.stringify({
      id, version: this.versions()[id] ?? 0, status: one.status, at: one.at, banned: one.print ? await this.banned(JSON.parse(one.print)) : false,
      tables: Object.fromEntries(TIED.map((name) => [name, table(name)]))
    }));
    if (one.ours) {
      if (yes) this.sql("DELETE FROM panels WHERE id = ?", id);
      else this.sql("INSERT OR REPLACE INTO panels (id, status) VALUES (?, 'gone')", id);
    } else {
      this.sql("UPDATE panels SET status = ?, at = ? WHERE id = ?", yes ? "online" : "refused", yes && one.status === "waiting" && !this.versions()[id] ? Date.now() : one.at, id);
      this.sql("DELETE FROM reasons WHERE id = ?", id);
      if (!yes) this.sql("INSERT INTO reasons VALUES (?, ?)", id, why);
      await this.ban(one, !yes);
    }
    const did = yes ? (one.status === "waiting" ? "yes" : one.status === "online" || one.status === "hidden" ? "keep" : "back") : one.status === "waiting" ? "no" : "gone";
    this.note("you", did, { id, title: one.panel.title }, why ? [REASONS[why]] : []);
    this.sql("DELETE FROM befores WHERE id = ?", id);
    this.forget(id);
    return null;
  }

  undoing = () => JSON.parse(this.setting(`undo ${day()}`) ?? "null");

  /** The last answer taken back, the same day, unless its maker changed it since. */
  async undo(id) {
    const was = this.undoing();
    const one = this.known(id);
    if (!one || was?.id !== id || was.version !== (this.versions()[id] ?? 0)) return answer(404, { error: "not-found" });
    if (one.ours) {
      this.sql("DELETE FROM panels WHERE id = ?", id);
      if (was.status !== "online") this.sql("INSERT INTO panels (id, status) VALUES (?, ?)", id, was.status);
    } else {
      this.sql("UPDATE panels SET status = ?, at = ? WHERE id = ?", was.status, was.at, id);
      await this.ban(one, was.banned);
    }
    for (const [name, rows] of Object.entries(was.tables)) {
      this.sql(`DELETE FROM ${name} WHERE id = ?`, id);
      for (const row of rows) this.sql(`INSERT INTO ${name} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => "?").join()})`, ...Object.values(row));
    }
    this.sql("DELETE FROM log WHERE rowid = (SELECT MAX(rowid) FROM log WHERE id = ? AND who = 'you')", id);
    this.sql("DELETE FROM settings WHERE name LIKE 'undo %'");
    return null;
  }

  /** For good: of a player's, only what keeps the very same from coming back, and a line of the history. Ours come with the server: a line says so. */
  async erase(id) {
    const one = this.known(id);
    if (!one) return answer(404, { error: "not-found" });
    await this.ban(one, true);
    this.drop(id);
    if (one.ours) this.sql("INSERT INTO panels (id, status) VALUES (?, 'deleted')", id);
    this.note("you", "delete", { title: one.panel.title });
    return null;
  }
}
