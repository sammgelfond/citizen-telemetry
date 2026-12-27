/** A simple drawing of a panel's page, a HUD or a widget, for the owner's page: where each part is, its name and its key. */
import { GRIDS, keyText, whatOf } from "./panel.mjs";
import { risksOf } from "./robot.mjs";

const COLORS = { button: "#2b3a4a", toggle: "#2b4a3f", guarded: "#5a3a1f", display: "#1d2a33", card: "#1a2230", decor: "#141a21" };
const safe = (text) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const short = (text, room) => ([...text].length > room ? `${[...text].slice(0, Math.max(1, room - 1)).join("")}…` : text);

/** A HUD and a widget have a shape of their own; a widget is drawn as wide as it is on a page of 1180 × 580. */
function sides({ hud, size }) {
  const [width, height] = hud ? [hud.width, hud.height] : [(size.w / 8) * 1180, (size.h / 5) * 580];
  const scale = Math.min(880 / width, 460 / height, 3);
  return [Math.max(40, Math.round(width * scale)), Math.max(40, Math.round(height * scale))];
}

export function draw(panel) {
  const [columns, rows] = GRIDS[panel.grid];
  const [width, height] = whatOf(panel) === "panel" ? [880, 460] : sides(panel);
  const pages = [...new Set(panel.buttons.map((one) => one.pos.page))].sort((a, b) => a - b);
  const cell = (one, page) => {
    const [x, y] = [(one.pos.x / columns) * width + 3, page * (height + 16) + (one.pos.y / rows) * height + 3];
    const [w, h] = [(one.pos.w / columns) * width - 6, (one.pos.h / rows) * height - 6].map((side) => Math.max(1, side));
    const risky = risksOf({ buttons: [one] }).length > 0;
    const keys = [one.key && keyText(one.key), one.gameAction, ...one.steps.map((step) => keyText(step.key)), ...one.actions.map((zone) => zone.key && keyText(zone.key))].filter(Boolean).join(", ");
    const room = Math.floor(w / 8.4);
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${risky ? "#7a1f1f" : COLORS[one.type]}" stroke="#55657a"/>`
      + `<text x="${x + 8}" y="${y + 19}" fill="#fff" font-size="14" font-weight="600">${safe(short(one.label || one.decor || "", room))}</text>`
      + (keys && h > 34 ? `<text x="${x + 8}" y="${y + 36}" fill="#ffd27a" font-size="12">${safe(short(keys, Math.floor(w / 7.2)))}</text>` : "");
  };
  const body = pages.map((page, i) => panel.buttons.filter((one) => one.pos.page === page).sort((a, b) => (b.type === "decor") - (a.type === "decor")).map((one) => cell(one, i)).join("")).join("");
  const all = pages.length * (height + 16) - 16;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${all}" width="${width}" height="${all}" font-family="Segoe UI, sans-serif"><rect width="100%" height="100%" fill="#0c1016"/>${body}</svg>`;
}
