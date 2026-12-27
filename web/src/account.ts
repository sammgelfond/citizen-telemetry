/**
 * The optional account with Discord (`account.rs`): the player's shares in the GALLERY, and SETTINGS → CLOUD SAVE. Types and texts only.
 * Who the player is on Discord is never known here: nothing shows it.
 */

/** Why the player is not connected. */
export type AccountProblem = "no" | "down" | "late" | "ended";
/** The state's `account`. */
export type AccountStatus = {
  connected: boolean;
  /** Discord is open in the browser. */
  waiting: boolean;
  problem: AccountProblem | null;
  /** Save by itself, and with the LOGBOOK. */
  auto: boolean;
  logbook: boolean;
};

export const PROBLEMS: Record<AccountProblem, { title: string; text: string; again: string }> = {
  no: { title: "You said no on Discord.", text: "Nothing was changed: what you shared can still be changed from this PC.", again: "TRY AGAIN" },
  down: { title: "The connection did not work.", text: "Discord or our server does not answer. The gallery works without it, and what you shared can still be changed from this PC. Try again later.", again: "TRY AGAIN" },
  late: { title: "That took too long.", text: "For your safety, a connection must be finished within 10 minutes.", again: "TRY AGAIN" },
  ended: { title: "You are not connected any more.", text: "Connect again to see what you shared from your other PCs, and your saves. Nothing is lost.", again: "CONNECT AGAIN" }
};

/** Our page on what is kept: at hand wherever the account is. */
export const PRIVACY = "https://sammgelfond.github.io/citizen-telemetry/privacy.html";

/** What is kept of the player with their account: `yes`, or never. */
export const KEPT: readonly { text: string; yes: boolean }[] = [
  { text: "A scrambled form of your Discord number", yes: true },
  { text: "The list of what you shared", yes: true },
  { text: "When you last connected", yes: true },
  { text: "Your cloud saves, if you make some", yes: true },
  { text: "Your Discord name, picture, e-mail, servers", yes: false }
];

export function parseAccount(value: unknown): AccountStatus | null {
  if (typeof value !== "object" || value === null) return null;
  const { connected, waiting, problem, auto, logbook } = value as Record<string, unknown>;
  return {
    connected: connected === true,
    waiting: waiting === true,
    problem: typeof problem === "string" && Object.hasOwn(PROBLEMS, problem) ? (problem as AccountProblem) : null,
    auto: auto === true,
    logbook: logbook === true
  };
}

/** Asks the app; what went wrong is thrown in the player's words. */
export async function askAccount(path: string, body?: unknown): Promise<Record<string, unknown>> {
  const response = await fetch(`/api/account/${path}`, body === undefined
    ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
  return data;
}

// --- the saves ---------------------------------------------------------------------------------

/** How many the server keeps. Same as `KEPT` in gallery/src/vault.mjs. */
export const MAX_SAVES = 3;

/** `here`: made from this PC. */
export type CloudSave = { id: string; at: number; bytes: number; logbook: boolean; here: boolean };

/** The newest first; null when the answer holds no list. */
export function parseSaves(value: unknown): CloudSave[] | null {
  const saves = (value as { saves?: unknown } | null)?.saves;
  if (!Array.isArray(saves)) return null;
  return saves
    .filter((one) => typeof one?.id === "string" && Number.isFinite(one.at) && Number.isFinite(one.bytes))
    .map((one): CloudSave => ({ id: one.id, at: one.at, bytes: one.bytes, logbook: one.logbook === true, here: one.here === true }))
    .sort((a, b) => b.at - a.at);
}

/** "today, 21:14", "yesterday, 23:40", "24 December, 18:02". */
export function saveDate(at: number, now: number): string {
  const [then, today] = [new Date(at), new Date(now)];
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  const days = day(today) - day(then);
  const month = then.toLocaleString("en-GB", { month: "long" });
  const name = days === 0 ? "today" : days === 1 ? "yesterday" : `${then.getDate()} ${month}${then.getFullYear() === today.getFullYear() ? "" : ` ${then.getFullYear()}`}`;
  return `${name}, ${String(then.getHours()).padStart(2, "0")}:${String(then.getMinutes()).padStart(2, "0")}`;
}

/** "THIS PC · 61 KB · WITH THE LOGBOOK". */
export const saveText = (save: CloudSave): string =>
  [save.here ? "THIS PC" : "ANOTHER PC", `${Math.max(1, Math.round(save.bytes / 1024))} KB`, save.logbook ? "WITH THE LOGBOOK" : ""].filter(Boolean).join(" · ");

/** Who can still change what stays in the gallery once the account is gone. `away`: those not sent from this PC. */
export function staysText(count: number, away: number): string {
  if (away === 0) return `This PC can still change ${count === 1 ? "it or take it" : "them or take them"} back.`;
  if (away === count) return `This PC will not be able to change ${count === 1 ? "it" : "them"} any more: only the PC that sent ${count === 1 ? "it" : "them"} can.`;
  return `This PC can still change ${count - away} of them. For the other ${away}, only the PC that sent ${away === 1 ? "it" : "them"} can.`;
}
