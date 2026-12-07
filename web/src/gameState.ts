/**
 * The game's own state and performance, from the `game` frame (PTU 13359551 and later): a chip in
 * the header while the game is in a menu or loading, and the performance readings in the footer.
 * LIVE sends no `game` frame, so neither shows there; `GAME_STATE_UNSPECIFIED` (what the app's own
 * schema prints for a frame without it) counts as nothing. Data only.
 */

const G = "game.";
const D = "game.debug.";

/** "MAIN MENU", "LOADING", "MENU OPEN" (a menu over the game), else null (playing, or not sent). */
export function gameStatus(values: Record<string, unknown>): string | null {
  const state = values[`${G}state`];
  if (state === "GAME_STATE_FRONT_END") return "MAIN MENU";
  if (state === "GAME_STATE_LOADING") return "LOADING";
  if (state === "GAME_STATE_IN_GAME" && values[`${G}menu_open`] === true) return "MENU OPEN";
  return null;
}

export interface PerformancePart {
  text: string;
  /** Worth a look: low frame rate, high ping, packet loss, a slow server, video memory nearly full. */
  warn: boolean;
}

function number(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

/** The footer's readings, or [] when the game sends no performance figures. */
export function performanceParts(values: Record<string, unknown>): PerformancePart[] {
  const fps = number(values[`${D}fps`]);
  if (fps === null) return [];
  const parts: PerformancePart[] = [{ text: `${Math.round(fps)} FPS`, warn: fps < 30 }];
  const ping = number(values[`${D}network.ping_ms`]);
  if (ping !== null) parts.push({ text: `PING ${Math.round(ping)} MS`, warn: ping > 150 });
  const loss = number(values[`${D}network.packet_loss_percent`]);
  if (loss !== null && loss > 0) parts.push({ text: `LOSS ${Number(loss.toFixed(1))}%`, warn: loss >= 1 });
  const server = number(values[`${D}server.fps`]);
  if (server !== null) parts.push({ text: `SERVER ${Math.round(server)} FPS`, warn: server < 10 });
  const used = number(values[`${D}vram.used_mb`]);
  const budget = number(values[`${D}vram.budget_mb`]);
  if (used !== null && budget !== null && budget > 0) {
    const gb = (mb: number) => (mb / 1024).toFixed(1);
    parts.push({ text: `VRAM ${gb(used)} / ${gb(budget)} GB`, warn: used / budget > 0.9 });
  }
  return parts;
}
