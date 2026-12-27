/** SETTINGS → HELP → BACKUP (`backup.rs`): what a backup holds, and what became of a restore. Data and text only. */

/** In the order they are said, with one and several. */
const THINGS = [
  ["panels", "cockpit panel", "cockpit panels"],
  ["templates", "template", "templates"],
  ["dashboards", "dashboard layout", "dashboard layouts"],
  ["huds", "HUD", "HUDs"],
  ["alerts", "alert", "alerts"],
  ["lines", "voice line", "voice lines"],
  ["pictures", "picture", "pictures"],
  ["sessions", "LOGBOOK session", "LOGBOOK sessions"],
  ["shared", "shared panel that stays yours", "shared panels that stay yours"],
  ["wanted", "wanted blueprint", "wanted blueprints"],
  ["crafted", "blueprint to craft", "blueprints to craft"],
  ["imported", "blueprint from SCMDB", "blueprints from SCMDB"],
  ["exports", "exported file", "exported files"]
] as const;

/** "3 cockpit panels, 1 HUD, your theme and small choices": nothing is said of what it has none of. */
export function backupHolds(value: unknown): string {
  const holds = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const found = THINGS.flatMap(([key, one, several]) => {
    const count = holds[key];
    return typeof count === "number" && count > 0 ? [`${count.toLocaleString("en-US")} ${count === 1 ? one : several}`] : [];
  });
  return [...found, "your theme and small choices"].join(", ");
}

/** "26 December 2026, 19:10", at the clock of the PC that made it. */
export function backupDate(value: unknown): string {
  const parts = typeof value === "string" ? /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/.exec(value) : null;
  if (!parts) return "an unknown date";
  const month = new Date(Date.UTC(2000, Number(parts[2]) - 1, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  return `${Number(parts[3])} ${month} ${parts[1]}, ${parts[4]}`;
}

export interface RestoredNotice {
  good: boolean;
  title: string;
  detail: string;
}

/** The state's `restored`: said once, in the main window, after the app started again. */
export function restoredNotice(value: unknown): RestoredNotice | null {
  if (typeof value !== "object" || value === null) return null;
  const { how, created, copy, problem } = value as Record<string, unknown>;
  if (how === "done") {
    const kept = typeof copy === "string" ? ` The settings you had before are in ${copy}: RESTORE that file to go back.` : "";
    return { good: true, title: "YOUR BACKUP IS RESTORED", detail: `You have your settings of ${backupDate(created)}.${kept}` };
  }
  if (how === "failed") {
    return { good: false, title: "THE BACKUP COULD NOT BE RESTORED", detail: typeof problem === "string" ? problem : "Try again, or choose another file." };
  }
  return null;
}
