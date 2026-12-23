// WELCOME (first start, PC only): what each step of the screen says. Data only, for the tests.

export type StepState = "ok" | "wait" | "todo" | "optional";
export type Step = { state: StepState; text: string };
export type GameInstall = { folder: string; branches: string[] };

/** Where the game's telemetry setup is explained (the README's section). */
export const TELEMETRY_HELP_URL = "https://github.com/sammgelfond/citizen-telemetry#turn-on-the-games-telemetry";

/** GAME: Star Citizen found on this PC (null: still looking). */
export function gameStep(installs: GameInstall[] | null): Step {
  if (installs === null) return { state: "wait", text: "LOOKING FOR STAR CITIZEN…" };
  const branches = [...new Set(installs.flatMap((install) => install.branches))];
  if (!branches.length) return { state: "todo", text: "NOT FOUND" };
  return { state: "ok", text: `FOUND · ${branches.join(" · ")}` };
}

/** TELEMETRY: the game answers and sends values. `trying`: connected, or waiting for the game. */
export function telemetryStep(statusTone: string, statusText: string, frameCount: number, trying: boolean): Step {
  if (statusTone === "good" && frameCount > 0) return { state: "ok", text: "RECEIVING DATA" };
  if (trying) return { state: "wait", text: statusText };
  return { state: "todo", text: statusText };
}

/** PHONE: optional, done once one is paired. */
export function phoneStep(paired: number): Step {
  if (paired > 0) return { state: "ok", text: paired === 1 ? "1 PHONE PAIRED" : `${paired} PHONES PAIRED` };
  return { state: "optional", text: "OPTIONAL" };
}
