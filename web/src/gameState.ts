/**
 * The game's own state and performance, from the `game` frame (PTU 13359551 and later): a chip in
 * the header while the game is in a menu or loading, and the performance readings and shard in the footer.
 * LIVE sends no `game` frame, so neither shows there; `GAME_STATE_UNSPECIFIED` (what the app's own
 * schema prints for a frame without it) counts as nothing. Data only.
 */

import { viewForLocomotion } from "./dashboardViews.ts";
import { shipDisplayName } from "./visuals.ts";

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

/**
 * The ship of the phone's header and of the full-screen bar. Out of a ship the game names none: that is not a lost
 * signal, which is only said when no telemetry comes.
 */
export function shipReadout(values: Record<string, unknown>, live: boolean): { title: string; text: string } {
  const ship = shipDisplayName(values["vehicle.state.class_name"]);
  if (ship) return { title: "SHIP", text: ship };
  if (!live) return { title: "SHIP", text: "NO SIGNAL" };
  const state = values["actor.state.locomotion"];
  if (viewForLocomotion(state) !== "foot") return { title: "SHIP", text: "NO SHIP" };
  return { title: "YOU", text: state === "ACTOR_LOCOMOTION_STATE_EVA" ? "EVA" : "ON FOOT" };
}

export interface PerformancePart {
  text: string;
  /** Worth a look: low frame rate, high ping, packet loss, a slow server, video memory nearly full. */
  warn: boolean;
  /** CPU or GPU: the one clearly slower than the other, so it is what holds the frame rate back. */
  limit?: boolean;
}

/** What the header chip and the footer draw: OTHER DATA leaves these out. */
export const SHOWN_PATHS: readonly string[] = [
  `${G}state`,
  `${G}menu_open`,
  `${D}fps`,
  `${D}frame_time_ms`,
  `${D}main_thread_ms`,
  `${D}render_thread_ms`,
  `${D}gpu_ms`,
  `${D}network.ping_ms`,
  `${D}network.packet_loss_percent`,
  `${D}server.fps`,
  `${D}vram.used_mb`,
  `${D}vram.budget_mb`,
  `${D}shard_id`,
  `${D}shard_name`
];

/** One side counts as the limit only when it takes this much longer than the other. */
const LIMIT_RATIO = 1.15;

function number(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

/** The shard's name, else its id, as the game sends it; null when neither came. */
function shard(values: Record<string, unknown>): string | null {
  for (const key of [`${D}shard_name`, `${D}shard_id`]) {
    const value = values[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return null;
}

/** The footer's readings, or [] when the game sends no performance figures nor a shard. */
export function performanceParts(values: Record<string, unknown>): PerformancePart[] {
  const fps = number(values[`${D}fps`]);
  const name = shard(values);
  if (fps === null) return name === null ? [] : [{ text: `SHARD ${name}`, warn: false }];
  const parts: PerformancePart[] = [{ text: `${Math.round(fps)} FPS`, warn: fps < 30 }];
  // The CPU side is the slower of the game's two threads; the GPU time only comes when the game measures it.
  const threads = [number(values[`${D}main_thread_ms`]), number(values[`${D}render_thread_ms`])].filter(
    (ms): ms is number => ms !== null
  );
  const cpu = threads.length > 0 ? Math.max(...threads) : null;
  const gpu = number(values[`${D}gpu_ms`]);
  const ms = (value: number) => value.toFixed(1);
  if (cpu !== null) parts.push({ text: `CPU ${ms(cpu)} MS`, warn: false, limit: gpu !== null && gpu > 0 && cpu >= gpu * LIMIT_RATIO });
  if (gpu !== null) parts.push({ text: `GPU ${ms(gpu)} MS`, warn: false, limit: cpu !== null && cpu > 0 && gpu >= cpu * LIMIT_RATIO });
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
  if (name !== null) parts.push({ text: `SHARD ${name}`, warn: false });
  return parts;
}
