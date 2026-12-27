/**
 * The panels that come with the gallery, made with the app's own templates, and what every player has already in INSERT and
 * in ADD A HUD, so that nobody shares it: `node gallery/make-ours.mjs` writes `src/ours.mjs` and `src/insert.mjs`. A test checks
 * that both are up to date.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fromTemplate, panelFromPreset } from "../web/src/cockpit.ts";
import { HUD_PRESETS, hudFromPreset } from "../web/src/huds.ts";
import { PRESETS } from "../web/src/presets.ts";
import { TEMPLATES } from "../web/src/templates.ts";
import { cleanHud, cleanPanel, cleanWidget } from "./src/panel.mjs";
import { print } from "./src/robot.mjs";

const at = (template, x, y, w, h, accent) => ({ template, x, y, w, h, ...(accent ? { accent } : {}) });
const [ATTACK, DEFENCE] = ["#ff5a4a", "#5dd39e"];
const preset = (id) => PRESETS.find((one) => one.id === id);

/** Each for one moment of play, no command twice on a page. */
const OURS = [
  { preset: preset("complete"), kind: "FLYING", about: "The whole ship in two pages: fly, travel and land, then fight and survive." },
  { preset: preset("salvage"), kind: "MINING & SALVAGE", about: "Aim the heads, space the beams, change module, then fracture and disintegrate." },
  { preset: preset("mining"), kind: "MINING & SALVAGE", about: "Scan, pick the laser, use the modules, then bring the ore home." },
  {
    kind: "HAULING", about: "Everything for a delivery: the map, the fuel, landing, doors and cargo loading.",
    preset: { id: "cargo-run", title: "CARGO RUN", theme: "industrial", grid: "16x10", pages: [[
      at("card-map", 0, 0, 6, 6), at("card-fuel", 0, 6, 6, 4),
      at("atc", 6, 0, 5, 2), at("cargo-loading", 11, 0, 5, 2), at("doors", 6, 2, 5, 2), at("door-locks", 11, 2, 5, 2),
      at("gear", 6, 4, 3, 2), at("vtol", 9, 4, 4, 2), at("lights", 13, 4, 3, 2),
      at("star-map", 6, 6, 5, 2), at("quantum", 11, 6, 5, 2), at("flight-ready", 6, 8, 5, 2), at("cruise", 11, 8, 5, 2)]] }
  },
  {
    kind: "COMBAT", about: "Targets under the left thumb, decoys under the right, power in the middle.",
    preset: { id: "dogfight", title: "DOGFIGHT", theme: "military", grid: "16x10", pages: [[
      at("target-pad", 0, 0, 5, 6, ATTACK), at("missiles-arm", 0, 6, 2, 4, ATTACK), at("gimbal-lock", 2, 6, 3, 2), at("coupled", 2, 8, 3, 2),
      at("card-ship-shields", 5, 0, 6, 6), at("weapons-level", 5, 6, 2, 4), at("engines-level", 7, 6, 2, 4), at("shields-level", 9, 6, 2, 4),
      at("decoy", 11, 0, 5, 3, DEFENCE), at("noise", 11, 3, 5, 3, DEFENCE), at("power-reset", 11, 6, 5, 2), at("eject", 11, 8, 5, 2)]] }
  },
  {
    kind: "FLYING", about: "Land in the dark: lights, night vision, VTOL and what the air outside is like.",
    preset: { id: "night-drop", title: "NIGHT DROP", theme: "holo", grid: "16x10", pages: [[
      at("card-flight", 0, 0, 7, 5), at("card-environment", 0, 5, 7, 5),
      at("lights", 7, 0, 5, 2), at("night-vision", 12, 0, 4, 2), at("vtol", 7, 2, 5, 2), at("gear", 12, 2, 4, 2),
      at("doors", 7, 4, 5, 2), at("door-locks", 12, 4, 4, 2), at("engines-power", 7, 6, 3, 2), at("shields-power", 10, 6, 3, 2), at("weapons-power", 13, 6, 3, 2),
      at("power", 7, 8, 9, 2)]] }
  },
  {
    kind: "FLYING", about: "For long trips: a big map, both tanks and few buttons.",
    preset: { id: "long-way", title: "THE LONG WAY", theme: "luxury", grid: "16x10", pages: [[
      at("card-map", 0, 0, 9, 7), at("hydrogen-bar", 0, 7, 9, 1), at("quantum-bar", 0, 8, 9, 2),
      at("star-map", 9, 0, 7, 2), at("quantum", 9, 2, 4, 2), at("cruise", 13, 2, 3, 2), at("scan-mode", 9, 4, 4, 2), at("scan-ping", 13, 4, 3, 2),
      at("hail", 9, 6, 4, 2), at("atc", 13, 6, 3, 2), at("lights", 9, 8, 4, 2), at("night-vision", 13, 8, 3, 2)]] }
  },
  {
    kind: "PHONE", about: "Eight big buttons and the fuel, easy to press on a phone.",
    preset: { id: "phone-basics", title: "PHONE BASICS", theme: "standard", grid: "8x5", pages: [[
      at("flight-ready", 0, 0, 4, 1), at("atc", 4, 0, 4, 1), at("gear", 0, 1, 4, 1), at("vtol", 4, 1, 4, 1), at("lights", 0, 2, 4, 1),
      at("doors", 4, 2, 4, 1), at("quantum", 0, 3, 4, 1), at("star-map", 4, 3, 4, 1), at("hydrogen-bar", 0, 4, 4, 1), at("quantum-bar", 4, 4, 4, 1)]] }
  }
];
const SINCE = Date.UTC(2026, 11, 26);

export function make() {
  const made = OURS.map(({ preset, kind, about }) => {
    for (const { template } of preset.pages.flat()) if (!TEMPLATES.some((one) => one.id === template)) throw new Error(`${preset.id}: no template ${template}`);
    return { id: `ours-${preset.id}`, by: "Citizen Telemetry", kind, about, at: SINCE, panel: cleanPanel(JSON.parse(JSON.stringify(panelFromPreset(preset, TEMPLATES, [])))) };
  });
  return `// Written by gallery/make-ours.mjs: do not change it by hand.\nexport const ours = ${JSON.stringify(made)};\n`;
}

export function makeInsert() {
  const plain = (value) => JSON.parse(JSON.stringify(value));
  const widget = ({ name, size, widget }) => cleanWidget(plain({ title: name, size, buttons: [{ ...fromTemplate(widget, []), id: "one" }] }));
  const build = (id) => {
    const found = TEMPLATES.find((one) => one.id === id);
    return found ? fromTemplate(found.widget, []) : null;
  };
  const hud = (preset) => {
    const { name, theme, buttons, width, height, background, opacity, show } = hudFromPreset(preset, build, new Set());
    return cleanHud(plain({ title: name, grid: "48x27", theme, buttons, hud: { width, height, background, opacity, show } }));
  };
  // Neither a PICTURE without its picture nor a screen whose value is still to choose is ever shared.
  const made = [...TEMPLATES.filter(({ widget }) => widget.decor !== "image" && (widget.type !== "display" || widget.state?.field)).map(widget), ...HUD_PRESETS.map(hud)];
  return `// Written by gallery/make-ours.mjs: do not change it by hand.\nexport const insert = ${JSON.stringify(made.map((one) => ({ title: one.title, print: print(one) })))};\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const [file, text] of [["ours", make()], ["insert", makeInsert()]]) writeFileSync(fileURLToPath(new URL(`src/${file}.mjs`, import.meta.url)), text);
}
