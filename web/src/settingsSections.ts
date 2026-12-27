/** SETTINGS categories (data only): the list on the left of the SETTINGS window, one category shown at a time. */

export type SettingsSectionId = "appearance" | "game" | "telemetry" | "ship-images" | "stream-deck" | "cloud-save" | "updates" | "help";

export type SettingsSection = { id: SettingsSectionId; label: string; hint: string };

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: "appearance", label: "APPEARANCE", hint: "Theme, text size, map and animations" },
  { id: "game", label: "GAME", hint: "Game folder, game data, session summary, start with Windows, prices" },
  { id: "telemetry", label: "TELEMETRY", hint: "Connection and passphrase" },
  { id: "ship-images", label: "SHIP IMAGES", hint: "FleetYards pictures and cache" },
  { id: "stream-deck", label: "STREAM DECK", hint: "Cockpit buttons on an Elgato Stream Deck" },
  { id: "cloud-save", label: "CLOUD SAVE", hint: "Your settings on any PC (optional)" },
  { id: "updates", label: "UPDATES", hint: "Version and new releases" },
  { id: "help", label: "HELP", hint: "Backup, tour, tips, feedback, support" }
];

/** Those of this app: CLOUD SAVE needs the gallery's server, not yet in the builds for players (gallery.rs). */
export const sectionsWith = (gallery: boolean): readonly SettingsSection[] => SETTINGS_SECTIONS.filter((section) => gallery || section.id !== "cloud-save");

/** The category before or after `current` (↑ / ↓ in the list), wrapping at both ends. */
export function stepSection(current: SettingsSectionId, step: 1 | -1, sections: readonly SettingsSection[] = SETTINGS_SECTIONS): SettingsSectionId {
  const index = sections.findIndex((section) => section.id === current);
  const count = sections.length;
  return sections[(Math.max(index, 0) + step + count) % count].id;
}

/** The mark beside a category in the list: a dot on UPDATES when a new version is ready, REC on HELP while recording telemetry. */
export function sectionBadge(id: SettingsSectionId, state: { updateReady: boolean; recording: boolean }): "dot" | "rec" | null {
  if (id === "updates" && state.updateReady) return "dot";
  if (id === "help" && state.recording) return "rec";
  return null;
}
