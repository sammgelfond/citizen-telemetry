/**
 * The optional accounts, in the gallery's own object: what a player shared is theirs on any PC, and so are their saves (vault.mjs).
 *
 * An account is a scrambled number (discord.mjs), when it was last used and which panels are its own. Never a name, an e-mail or an address.
 * An app is connected by a secret of its own, of which only the hash is here.
 *
 * Connecting: the app asks for an address (`start`) with the hash of a secret it just made, and opens it in the browser. Discord sends the
 * browser here (`take`, then `done`), and we send it on to the app, on the PC that browser is on, with a ticket. Only the app that started
 * has the secret that goes with it (`finish`): an address sent to somebody else gives nothing to who sent it.
 */
import { offered, signInUrl } from "./discord.mjs";
import { answer, hash, random } from "./tools.mjs";
import { askSaves } from "./vault.mjs";

export const LOGIN_MS = 10 * 60_000;
const DAY_MS = 24 * 3600_000;
export const DAILY_LOGINS = 20;
export const DAILY_ACCOUNTS = 300;
export const DAILY_SAVES = 40;
/** A connection nobody used for this long ends; an account with nothing in it is deleted. */
const SESSION_DAYS = 180;
const EMPTY_DAYS = 365;
/** Nobody used it for this long: all of it is erased, its saves too. What was shared stays, with the keys of the PCs that sent it. */
const OLD_DAYS = 730;
/** Each night: the others wait for the next one. */
const MOST_ERASED = 50;
const MOST_SESSIONS = 20;
/** All the saves together: the free plan stops at 5 GB. */
const MOST_BYTES = 4 * 1024 ** 3;

export class Accounts {
  constructor(store) {
    this.store = store;
    this.sql = store.sql;
    this.sql("CREATE TABLE IF NOT EXISTS logins (state TEXT PRIMARY KEY, challenge TEXT, port INTEGER, verifier TEXT, at INTEGER, who TEXT, ticket TEXT)");
    this.sql("CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, who TEXT UNIQUE, at INTEGER, bytes INTEGER)");
    this.sql("CREATE TABLE IF NOT EXISTS sessions (secret TEXT PRIMARY KEY, account TEXT, at INTEGER)");
    this.sql("CREATE TABLE IF NOT EXISTS owners (id TEXT PRIMARY KEY, account TEXT)");
    this.sql("CREATE INDEX IF NOT EXISTS owned ON owners (account)");
  }

  /** The night's cleaning (and before each connection). */
  clean() {
    const now = Date.now();
    this.sql("DELETE FROM logins WHERE at < ?", now - LOGIN_MS);
    this.sql("DELETE FROM sessions WHERE at < ?", now - SESSION_DAYS * DAY_MS);
    this.sql("DELETE FROM accounts WHERE at < ? AND bytes = 0 AND id NOT IN (SELECT account FROM owners)", now - EMPTY_DAYS * DAY_MS);
    this.sql("DELETE FROM sessions WHERE account NOT IN (SELECT id FROM accounts)");
  }

  /** The night's too: those forgotten for years. */
  async forget() {
    for (const { id } of this.sql("SELECT id FROM accounts WHERE at < ? ORDER BY at LIMIT ?", Date.now() - OLD_DAYS * DAY_MS, MOST_ERASED)) {
      if ((await askSaves(this.store.env, id, { what: "wipe" })).status !== 200) continue;
      this.erase(id);
    }
  }

  erase(account) {
    this.weigh(account, 0);
    for (const [table, column] of [["owners", "account"], ["sessions", "account"], ["accounts", "id"]]) this.sql(`DELETE FROM ${table} WHERE ${column} = ?`, account);
  }

  // --- connecting ---------------------------------------------------------------------------------------------------

  async start({ challenge, port }, address) {
    if (!offered(this.store.env)) return answer(503, { error: "closed" });
    if (this.store.count(`login ${await this.store.person(address)}`) > DAILY_LOGINS) return answer(429, { error: "limit" });
    this.clean();
    const [state, verifier] = [random(24), random(32)];
    this.sql("INSERT INTO logins VALUES (?, ?, ?, ?, ?, NULL, NULL)", state, challenge, port, verifier, Date.now());
    return answer(200, { url: await signInUrl(this.store.env, state, verifier), state });
  }

  login = (state) => this.sql("SELECT * FROM logins WHERE state = ? AND at > ?", state, Date.now() - LOGIN_MS)[0];

  /** The browser is back from Discord: once only. */
  take({ state }) {
    const row = this.login(state);
    if (!row?.verifier) return answer(404, { error: "not-found" });
    this.sql("UPDATE logins SET verifier = NULL WHERE state = ?", state);
    return answer(200, { port: row.port, verifier: row.verifier });
  }

  async done({ state, who }) {
    if (!this.login(state)) return answer(404, { error: "not-found" });
    const ticket = random(24);
    this.sql("UPDATE logins SET who = ?, ticket = ? WHERE state = ?", who, await hash(ticket), state);
    return answer(200, { ticket });
  }

  async finish({ state, ticket, proof }) {
    const row = this.login(state);
    if (!row?.ticket || row.ticket !== (await hash(ticket)) || row.challenge !== (await hash(proof))) return answer(404, { error: "not-found" });
    this.sql("DELETE FROM logins WHERE state = ?", state);
    let id = this.sql("SELECT id FROM accounts WHERE who = ?", row.who)[0]?.id;
    if (!id) {
      if (this.store.count("accounts") > DAILY_ACCOUNTS) return answer(429, { error: "limit" });
      id = random(16);
      this.sql("INSERT INTO accounts VALUES (?, ?, ?, 0)", id, row.who, Date.now());
    }
    const session = random(32);
    this.sql("INSERT INTO sessions VALUES (?, ?, ?)", await hash(session), id, Date.now());
    this.sql("UPDATE accounts SET at = ? WHERE id = ?", Date.now(), id);
    this.sql("DELETE FROM sessions WHERE account = ? AND secret NOT IN (SELECT secret FROM sessions WHERE account = ? ORDER BY at DESC, rowid DESC LIMIT ?)", id, id, MOST_SESSIONS);
    return answer(200, { session });
  }

  /** The account of a connected app, or null. */
  async of(session) {
    if (!session) return null;
    const secret = await hash(session);
    const row = this.sql("SELECT account, at FROM sessions WHERE secret = ?", secret)[0];
    if (!row) return null;
    // Written once a day at most.
    if (row.at < Date.now() - DAY_MS) {
      this.sql("UPDATE sessions SET at = ? WHERE secret = ?", Date.now(), secret);
      this.sql("UPDATE accounts SET at = ? WHERE id = ?", Date.now(), row.account);
    }
    return row.account;
  }

  async leave({ session }) {
    this.sql("DELETE FROM sessions WHERE secret = ?", await hash(session));
    return answer(200);
  }

  // --- what is theirs -------------------------------------------------------------------------------------------------

  owned = (account) => this.sql("SELECT id FROM owners WHERE account = ?", account).map((one) => one.id);
  owns = (account, id) => account !== null && this.sql("SELECT 1 AS x FROM owners WHERE id = ? AND account = ?", id, account).length > 0;
  /** One that has an account already keeps it. */
  give = (id, account) => this.sql("INSERT OR IGNORE INTO owners VALUES (?, ?)", id, account);

  /** Those sent before connecting: their keys say whose they are. */
  async attach({ session, panels }) {
    const account = await this.of(session);
    if (!account) return answer(401, { error: "session" });
    for (const { id, key } of panels) if (await this.store.isTheirs({ id, key })) this.give(id, account);
    return answer(200, { tied: panels.filter(({ id }) => this.owns(account, id)).length });
  }

  /** The panels themselves, whatever became of them: only their maker's. */
  async drawings({ session, ids }) {
    const account = await this.of(session);
    if (!account) return answer(401, { error: "session" });
    const found = ids.filter((id) => this.owns(account, id)).map((id) => [id, this.sql("SELECT panel FROM panels WHERE id = ?", id)[0]]);
    return answer(200, { panels: Object.fromEntries(found.filter(([, row]) => row).map(([id, row]) => [id, JSON.parse(row.panel)])) });
  }

  /** Nothing is left of it. `shares`: "all" takes them out of the gallery, "keep" leaves them to the keys of the PCs that sent them. */
  async remove({ session, shares }) {
    const account = await this.of(session);
    if (!account) return answer(401, { error: "session" });
    if (shares === "all") for (const id of this.owned(account)) await this.store.withdraw(id);
    this.erase(account);
    return answer(200);
  }

  // --- its saves: only their weight is here ------------------------------------------------------------------------------

  async account({ session, saving = false }) {
    const account = await this.of(session);
    if (!account) return answer(401, { error: "session" });
    if (saving && this.store.count(`save ${account}`) > DAILY_SAVES) return answer(429, { error: "limit" });
    if (saving && Number(this.store.setting("saved") ?? 0) > MOST_BYTES) return answer(503, { error: "full" });
    return answer(200, { account });
  }

  weigh(account, bytes) {
    const before = this.sql("SELECT bytes FROM accounts WHERE id = ?", account)[0]?.bytes;
    if (before === undefined || before === bytes) return;
    this.sql("UPDATE accounts SET bytes = ? WHERE id = ?", bytes, account);
    this.store.setting("saved", String(Math.max(0, Number(this.store.setting("saved") ?? 0) + bytes - before)));
  }

  weighed({ account, bytes }) {
    this.weigh(account, bytes);
    return answer(200);
  }
}
