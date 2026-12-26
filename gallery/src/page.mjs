/**
 * The owner's two pages, in French: a panel to accept or refuse, and the stop switches. Their addresses are secret and only
 * go to the private Discord channel. Nothing from elsewhere; opening one changes nothing, only its buttons do. The only script
 * is ours, `public/look/panel.js` (`npm run build:owner` in `web/`): it draws the panel as the app does. Without it, the page
 * keeps its simple drawing, and works the same.
 */
import { keyText, presses } from "./panel.mjs";
import { draw } from "./picture.mjs";
import { risk } from "./robot.mjs";

const safe = (text) => String(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** All inside `.o`: the real panel, beside it, keeps the app's own styles (`web/src/owner.ts`). */
const STYLE = `
:root{color-scheme:dark}html body{margin:0;min-width:0;min-height:0;background:#0c0f13}main{display:block;max-width:920px;margin:0 auto;padding:20px 16px 40px}[hidden]{display:none!important}
.real{margin:0 0 12px;border:1px solid #3a3429;border-radius:10px;overflow:hidden}
.o{color:#e9e4d8;font:16px/1.5 "Segoe UI",system-ui,sans-serif;letter-spacing:normal;overflow-wrap:anywhere;
*{box-sizing:border-box}
h1{margin:4px 0 12px;font-size:26px;line-height:1.2}h2{margin:28px 0 8px;font-size:17px;color:#e0b368}
.small{color:#a79f8f;font-size:14px;margin:0}.state{display:inline-block;padding:4px 12px;border:1px solid;border-radius:99px;font-weight:600;font-size:14px}
.good{color:#7fd6a0}.bad{color:#ff8b80}.wait{color:#ffc861}
.box{border:1px solid #3a3429;border-radius:10px;background:#14181e;padding:12px 16px;margin:12px 0}.box ul{margin:4px 0;padding-left:20px}
.drawing{overflow-x:auto;border:1px solid #3a3429;border-radius:10px}.drawing svg{display:block;width:100%;min-width:640px;height:auto}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:8px 6px;border-bottom:1px solid #2a2e35;vertical-align:top}th{color:#a79f8f;font-size:13px}
.risk td{color:#ff8b80;font-weight:600}
form{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}button{flex:1 1 220px;min-height:60px;border:0;border-radius:10px;font:700 18px "Segoe UI",system-ui,sans-serif;cursor:pointer;color:#fff}
.yes{background:#1f7a45}.no{background:#a32a22}.plain{flex:0 1 auto;min-height:44px;padding:0 18px;font-size:15px;background:#2b3139}
button:hover{filter:brightness(1.15)}button:focus-visible,a:focus-visible{outline:3px solid #ffc861;outline-offset:2px}a{color:#ffc861}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}.row>div{flex:1 1 260px}.row form{margin:8px 0;flex:1 1 240px}
}`;

export const HEADERS = {
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
  // The address is a secret. With no-referrer, the form would come without its Origin.
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
};

const page = (title, body, head = "") => `<!doctype html><html lang="fr" translate="no"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title>${head}<style>${STYLE}</style><main><div class="o">${body}</div></main></html>`;
const button = (value, look, text) => `<button class="${look}" name="do" value="${value}">${text}</button>`;
const form = (...buttons) => `<form method="post">${buttons.filter(Boolean).join("")}</form>`;

const STATES = {
  waiting: ["wait", "Caché, il attend ta réponse"], hidden: ["wait", "Caché après plusieurs signalements"], online: ["good", "Dans la galerie"],
  refused: ["bad", "Refusé, les joueurs ne le voient pas"], gone: ["bad", "Enlevé de la galerie"]
};

/** One panel. `why`: null when it waits for no answer. */
export function panelPage({ title, by, about, kind, panel, status, why, reported }) {
  const [look, state] = STATES[status];
  const shown = status === "online";
  const rows = presses(panel).map((one) => {
    const danger = risk(one);
    return `<tr${danger ? ' class="risk"' : ""}><td>${safe(one.name)}</td><td>${one.key ? safe(keyText(one.key)) : ""}${one.action ? safe(` jeu : ${one.action}`) : ""}${danger ? `<br>⚠ ${safe(danger.fr)}` : ""}</td></tr>`;
  });
  const first = status === "waiting";
  const answers = form(
    (!shown || why) && button("yes", "yes", first ? "ACCEPTER" : shown ? "GARDER" : "REMETTRE DANS LA GALERIE"),
    status !== "refused" && status !== "gone" && button("no", "no", first ? "REFUSER" : "SUPPRIMER")
  );
  return page(title, `<p class="small">Galerie de panneaux</p><h1>${safe(title)}</h1><span class="state ${look}">${state}</span>`
    + (why ? `<div class="box"><b>${reported ? "Pourquoi des joueurs le signalent" : "Pourquoi le robot doute"}</b><ul>${why.map((one) => `<li>${safe(one)}</li>`).join("")}</ul></div>` : "")
    + answers
    + `<h2>Ce que les joueurs voient</h2><div id="simple" class="drawing">${draw(panel)}</div></div><div id="real"></div><div class="o">`
    // Data, never run: "<" cannot close it.
    + `<script type="application/json" id="panel">${JSON.stringify(panel).replaceAll("<", "\\u003c")}</script>`
    + `<h2>Ce que font ses boutons</h2><table><tr><th>Bouton</th><th>Touche</th></tr>${rows.join("")}</table>`
    + `<h2>Ce que le joueur a écrit</h2><div class="box">Texte : ${about ? safe(about) : "aucun"}<br>Nom affiché : ${by ? safe(by) : "anonyme"}<br>Sorte : ${safe(kind)}</div>`
    + (rows.length > 8 ? answers : ""), '<link rel="stylesheet" href="/look/panel.css"><script type="module" src="/look/panel.js"></script>');
}

export function stopPage({ open, sends, asked }, moved) {
  const part = (name, on, off, what, text) => `<div class="box row"><div><b>${name}</b> <span class="state ${on ? "good" : "bad"}">${on ? "En marche" : off}</span><p class="small">${text}</p></div>`
    + `${form(on ? button(`${what}-off`, "no", "COUPER") : button(`${what}-on`, "yes", "REMETTRE EN MARCHE"))}</div>`;
  return page("Bouton d'arrêt de la galerie", `<p class="small">Galerie de panneaux</p><h1>Bouton d'arrêt</h1>`
    + part("Les envois", sends, "Coupés", "sends", "Si tu coupes : plus personne ne peut envoyer de panneau, mais on voit encore la galerie.")
    + part("Toute la galerie", open, "Coupée", "gallery", "Si tu coupes : plus personne ne voit de panneau, ni n'en envoie.")
    + `<p class="small">Les envois s'arrêtent tout de suite. Dans l'app des joueurs, la liste peut mettre quelques minutes à changer.</p>`
    + `<h2>Panneaux qui t'attendent</h2>${asked.length ? `<div class="box"><ul>${asked.map((one) => `<li><a href="/owner/${one.id}-${one.secret}">${safe(one.title)}</a>${one.reported ? " (signalé)" : ""}</li>`).join("")}</ul></div>` : '<p class="small">Aucun.</p>'}`
    + `<h2>Si quelqu'un d'autre a cette adresse</h2><p class="small">${moved === "failed" ? '<b class="bad">Discord ne répond pas : l\'adresse n\'a pas changé.</b>' : "Une nouvelle arrive sur Discord, et celle-ci ne marche plus."}</p>${form(button("move", "plain", "Changer l'adresse"))}`);
}

export const movedPage = () => page("Adresse changée", `<h1>Adresse changée</h1><p>La nouvelle est sur Discord. Tu peux fermer cette page.</p>`);
export const nothingPage = () => page("Rien ici", `<h1>Rien ici</h1><p>Le joueur a retiré son panneau, ou l'adresse n'est plus la bonne.</p>`);
