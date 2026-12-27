/**
 * One account's saves: the last three of its settings, as the app packed them (account.rs). They are never read here. The LOGBOOK is apart:
 * the player can take it out of all of them at once.
 */
import { answer, random, tell } from "./tools.mjs";

export const KEPT = 3;
/** In base64. A row of SQLite takes 2 MB at most, both together. */
export const MAX_SETTINGS = 600_000;
export const MAX_LOGBOOK = 1_300_000;

/** Asks an account's object, kept in the European Union. Never change it: the saves made before would not be found again. */
export const askSaves = (env, account, message) => tell(env.VAULT.jurisdiction("eu"), account, message);

export class Saves {
  constructor(state) {
    this.state = state;
    this.sql = (query, ...values) => state.storage.sql.exec(query, ...values).toArray();
  }

  list() {
    const saves = this.sql("SELECT id, at, LENGTH(settings) AS settings, LENGTH(logbook) AS logbook FROM saves ORDER BY rowid DESC");
    const bytes = saves.reduce((sum, one) => sum + one.settings + (one.logbook ?? 0), 0);
    return answer(200, { bytes, saves: saves.map((one) => ({ id: one.id, at: one.at, bytes: Math.round(((one.settings + (one.logbook ?? 0)) * 3) / 4), logbook: one.logbook !== null })) });
  }

  async do({ what, id, settings, logbook }) {
    // `wipe` takes the table away too.
    this.sql("CREATE TABLE IF NOT EXISTS saves (id TEXT PRIMARY KEY, at INTEGER, settings TEXT, logbook TEXT)");
    if (what === "save") {
      const made = random(8);
      this.sql("INSERT INTO saves VALUES (?, ?, ?, ?)", made, Date.now(), settings, logbook);
      this.sql("DELETE FROM saves WHERE id NOT IN (SELECT id FROM saves ORDER BY rowid DESC LIMIT ?)", KEPT);
      const said = this.list();
      return answer(200, { ...said.data, id: made });
    }
    if (what === "get") {
      const save = this.sql("SELECT settings, logbook FROM saves WHERE id = ?", id)[0];
      return save ? answer(200, save) : answer(404, { error: "not-found" });
    }
    if (what === "drop") this.sql("DELETE FROM saves WHERE id = ?", id);
    if (what === "no-logbook") this.sql("UPDATE saves SET logbook = NULL WHERE logbook IS NOT NULL");
    if (what === "wipe") {
      await this.state.storage.deleteAll();
      return answer(200, { bytes: 0, saves: [] });
    }
    return this.list();
  }
}
