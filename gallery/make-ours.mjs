/**
 * What is ours in the gallery, from the app (web/src/ours.ts), and what every player has in the app only (INSERT, some of our panels and HUDs, the
 * app's own themes), so that nobody shares it: `node gallery/make-ours.mjs` writes `src/ours.mjs` and `src/insert.mjs`. A test checks that both are
 * up to date.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fromTemplate } from "../web/src/cockpit.ts";
import { shapeOfHud, whatOf } from "../web/src/gallery.ts";
import { HUD_PRESETS, hudFromPreset } from "../web/src/huds.ts";
import { APP_ONLY, OURS } from "../web/src/ours.ts";
import { TEMPLATES } from "../web/src/templates.ts";
import { themeBases } from "../web/src/themeMaker.ts";
import { cleaners, cleanHud, cleanTheme, cleanWidget } from "./src/panel.mjs";
import { print } from "./src/robot.mjs";

const plain = (value) => JSON.parse(JSON.stringify(value));
const build = (id) => fromTemplate(TEMPLATES.find((one) => one.id === id).widget, []);
const asHud = (preset) => cleanHud(plain(shapeOfHud(hudFromPreset(preset, build, new Set()))));
const asWidget = ({ title, size, widget }) => cleanWidget(plain({ title, size, buttons: [{ ...fromTemplate(widget, []), id: "one" }] }));
const cleaned = (shape) => cleaners[whatOf(shape)](plain(shape));

export function make() {
  const made = OURS.filter(({ panel }) => !APP_ONLY.has(panel.id)).map(({ panel: { id, by, kind, about, at }, shape }) => ({ id, by, kind, about, at, panel: cleaned(shape) }));
  return `// Written by gallery/make-ours.mjs: do not change it by hand.\nexport const ours = ${JSON.stringify(made)};\n`;
}

export function makeInsert() {
  // Neither a PICTURE without its picture nor a screen whose value is still to choose is ever shared.
  const made = [...TEMPLATES.filter(({ widget }) => widget.decor !== "image" && (widget.type !== "display" || widget.state?.field)).map(({ name, ...one }) => asWidget({ ...one, title: name })), ...HUD_PRESETS.map(asHud), ...OURS.filter(({ panel }) => APP_ONLY.has(panel.id) && !HUD_PRESETS.some(({ id }) => panel.id === `ours-hud-${id}`)).map(({ shape }) => cleaned(shape)), ...themeBases().map(({ label, look }) => cleanTheme({ title: label, look }))];
  return `// Written by gallery/make-ours.mjs: do not change it by hand.\nexport const insert = ${JSON.stringify(made.map((one) => ({ title: one.title, print: print(one) })))};\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const [file, text] of [["ours", make()], ["insert", makeInsert()]]) writeFileSync(fileURLToPath(new URL(`src/${file}.mjs`, import.meta.url)), text);
}
