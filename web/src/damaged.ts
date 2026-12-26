/**
 * The settings files the app could not read at its start (`settings.rs`, a power cut for one): what became of them, said
 * once, in the PC app's main window. Data and text only.
 */

/** "back": its copy took its place; "lost": there was none; "part": only what could be read in it is there. */
const ENDS = ["back", "lost", "part"] as const;

export interface DamagedSettings {
  /** As the app names it: "COCKPIT". */
  what: string;
  how: (typeof ENDS)[number];
}

export interface DamagedNotice {
  title: string;
  detail: string;
}

const KEPT = "The file as it was is kept in the settings folder.";
const TEXTS: Record<DamagedSettings["how"], [end: string, detail: string]> = {
  back: ["A COPY IS BACK", "The file was damaged, as a power cut can do. You see it as it was the last time the app started."],
  lost: ["STARTED AGAIN FROM NOTHING", `The file was damaged, as a power cut can do, and the app had no copy yet. ${KEPT}`],
  part: ["SOME COULD NOT BE READ", `The others are here. ${KEPT}`]
};

export function parseDamaged(value: unknown): DamagedSettings[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is DamagedSettings => typeof item === "object" && item !== null && typeof item.what === "string" && ENDS.includes(item.how)
  );
}

/** One line for each way it ended, with every name once (the DASHBOARD has several files). */
export function damagedNotices(damaged: readonly DamagedSettings[]): DamagedNotice[] {
  return ENDS.flatMap((end) => {
    const names = [...new Set(damaged.filter(({ how }) => how === end).map(({ what }) => what))];
    const [text, detail] = TEXTS[end];
    return names.length ? [{ title: `${names.join(", ")} · ${text}`, detail }] : [];
  });
}
