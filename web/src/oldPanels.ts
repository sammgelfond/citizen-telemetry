/**
 * The ready-made panels of 2.0.0 and older, redone in 2.1.0: WHAT'S NEW (WhatsNewScreen.svelte) offers to put the
 * new ones in their place. Data and rules only, for the tests.
 */
import { allButtonIds, MAX_PANELS, pageRule, panelFromPreset, withPageRule, type CockpitControls, type CockpitPanel, type TemplateWidget } from "./cockpit.ts";
import { PRESETS, type PanelPreset } from "./presets.ts";

type Templates = readonly { id: string; widget: TemplateWidget }[];
/** The grid, then the places of each page's widgets: x, y, width and height, one base 36 digit each. */
type Places = readonly [grid: string, ...pages: string[]];

type OldPanel = {
  title: string;
  /** The ready-made panel that replaces it (presets.ts). */
  preset: string;
  /** The page that does what it did: it takes its SHOW WHEN rule. */
  page: number;
  /** As v0.1.9, v1.0.0 and the first builds of 2.1.0 made it. */
  versions: readonly Places[];
};

const OLD_PANELS: readonly OldPanel[] = [
  {
    title: "FLIGHT",
    preset: "complete",
    page: 0,
    versions: [
      ["8x5", "0043 0322 2321 2421 4022 4222 4421 6022 6221 6321 6421", "0043 0321 0441 2321 4022 4222 4441 6012 6221 6321 7011 7111"],
      ["8x5", "0043 0322 2322 4021 4121 4222 4411 5421 6022 6222 7411", "0042 0241 0341 0421 2421 4021 4121 4222 4421 6011 6121 6221 6321 6421 7011"],
      ["16x10", "0045 0545 4032 4232 4484 4832 7032 7232 7832 a032 a232 a832 c444 d032 d232 d832", "0074 0444 0822 2822 4442 4642 4842 7044 8442 8642 8842 b052 b252 c442 c642 c842"]
    ]
  },
  {
    title: "COMBAT",
    preset: "complete",
    page: 1,
    versions: [
      ["8x5", "0043 0341 0441 4022 4222 4421 6021 6121 6222 6411 7411", "0032 0222 0421 2222 2421 3022 4222 4421 5022 6222 7011 7111"],
      ["8x5", "0043 0312 1312 2321 2411 3411 4022 4243 6021 6121", "0032 0222 0441 2222 3012 4012 4222 4421 5012 6021 6122 6322"],
      ["16x10", "0055 0565 5025 6533 6832 7025 9075 9533 9832 c542 c742 c941", "0064 0432 0644 3432 4644 6024 6432 8024 8642 8842 9432 a024 c044 c444 c842"]
    ]
  },
  {
    title: "SYSTEMS",
    preset: "complete",
    page: 0,
    versions: [
      ["8x5", "0042 0222 0421 2222 2421 4032 4222 4421 6222 6421 7011 7111", "0032 0222 0421 2222 2421 3022 4222 4421 5032 6222 6411"],
      ["8x5", "0042 0222 0421 2222 2421 4022 4222 4411 5411 6022 6222 6421", "0032 0223 2223 3022 4223 5032 6221 6322"],
      ["8x5", "0043 0321 0421 2321 2421 4023 4321 4411 5411 6023 6321 6421", "0032 0223 2223 3022 4223 5032 6221 6322"]
    ]
  },
  {
    title: "SALVAGE",
    preset: "salvage",
    page: 0,
    versions: [
      ["8x5", "0022 0222 0421 2022 2221 2321 2441 4022 4221 4321 6022 6222 6421"],
      ["8x5", "0021 0143 0421 2021 2421 4021 4122 4321 4421 6021 6122 6321 6421"]
    ]
  },
  {
    title: "MINING",
    preset: "mining",
    page: 0,
    versions: [
      ["8x5", "0022 0221 0322 2022 2221 2341 2441 4022 4221 6022 6221 6321 6421"],
      ["8x5", "0021 0121 0233 2021 2121 3233 4021 4121 6021 6121 6221 6321 6421"]
    ]
  }
];

const place = (pos: { x: number; y: number; w: number; h: number }) => [pos.x, pos.y, pos.w, pos.h].map((cell) => cell.toString(36)).join("");

/** More than half of the widgets are still where the ready-made panel puts them. */
function isMade(panel: CockpitPanel, [grid, ...pages]: Places): boolean {
  if ((panel.grid ?? "8x5") !== grid) return false;
  const taken = new Set(panel.buttons.flatMap(({ pos }) => (pos ? [`${pos.page}:${place(pos)}`] : [])));
  const places = pages.flatMap((page, index) => page.split(" ").map((item) => `${index}:${item}`));
  return places.filter((item) => taken.has(item)).length * 2 > places.length;
}

/** What an old ready-made panel was, or undefined. One renamed or mostly rearranged is the player's own. */
function oldPanel(panel: CockpitPanel): OldPanel | undefined {
  const title = panel.title.trim().toUpperCase();
  return OLD_PANELS.find((old) => old.title === title && old.versions.some((version) => isMade(panel, version)));
}

/** The old ready-made panels of a profile. */
export function oldPanels(controls: CockpitControls): CockpitPanel[] {
  return controls.panels.filter((panel) => oldPanel(panel));
}

/** The new panels that replace the profile's old ones, without those it already has. */
export function newPresets(controls: CockpitControls): PanelPreset[] {
  const wanted = new Set(controls.panels.map((panel) => oldPanel(panel)?.preset));
  const has = (preset: PanelPreset) =>
    controls.panels.some(
      (panel) =>
        panel.title.trim().toUpperCase() === preset.title &&
        isMade(panel, [preset.grid ?? "8x5", ...preset.pages.map((page) => page.map(place).join(" "))])
    );
  return PRESETS.filter((preset) => wanted.has(preset.id) && !has(preset));
}

/**
 * ADD: the new panels after the player's. REPLACE: each takes the place of the first old panel it stands for, with
 * their SHOW WHEN rules, and the other old ones go. Every other panel stays as it is.
 */
export function withNewPanels(controls: CockpitControls, replace: boolean, templates: Templates): CockpitControls {
  const taken = [...controls.panels.map((panel) => panel.id), ...allButtonIds(controls)];
  const made = newPresets(controls).map((preset) => {
    const panel = panelFromPreset(preset, templates, taken);
    taken.push(panel.id, ...panel.buttons.map((button) => button.id));
    return { id: preset.id, panel };
  });
  if (!replace) return { ...controls, panels: [...controls.panels, ...made.map(({ panel }) => panel)] };

  const placed = new Set<string>();
  const panels = controls.panels.flatMap((panel) => {
    const old = oldPanel(panel);
    if (!old) return [panel];
    const next = made.find(({ id }) => id === old.preset)?.panel;
    if (!next) return [];
    const rule = panel.pageShow?.find((item) => item !== null) ?? null;
    if (rule && !pageRule(next, old.page)) next.pageShow = withPageRule(next.pageShow, old.page, rule);
    if (placed.has(old.preset)) return [];
    placed.add(old.preset);
    return [next];
  });
  return { ...controls, panels };
}

export const roomFor = (controls: CockpitControls): boolean => controls.panels.length + newPresets(controls).length <= MAX_PANELS;
