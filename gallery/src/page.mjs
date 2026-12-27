/**
 * The owner's two pages, in English or French: a panel, a HUD or a widget to accept or refuse, and the whole gallery with its stop switches. Their addresses are secret and only
 * go to the private Discord channel. Nothing from elsewhere; opening one changes nothing, only its buttons do. The only script
 * is ours, `public/look/panel.js` (`npm run build:owner` in `web/`): it draws the panel as the app does. Without it, the page
 * keeps its simple drawing, and works the same.
 */
import { keyText, presses, whatOf } from "./panel.mjs";
import { REASONS } from "./messages.mjs";
import { draw } from "./picture.mjs";
import { risk } from "./robot.mjs";

const safe = (text) => String(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** All inside `.o`, but not in its pictures: a real panel keeps the app's own styles (`web/src/owner.ts`). */
const STYLE = `
:root{color-scheme:dark}html body{margin:0;min-width:0;min-height:0;background:#0c0f13}main{display:block;max-width:920px;margin:0 auto;padding:20px 16px 40px}main.wide{max-width:1240px}[hidden]{display:none!important}
.real{margin:0 0 12px;border:1px solid #3a3429;border-radius:10px;overflow:hidden}
.thumb{overflow:hidden;color:var(--text);font:400 16px/normal var(--font-ui);overflow-wrap:normal;aspect-ratio:1180/580;border-radius:6px;background:#0c0f13}.thumb .real{margin:0;border:0;border-radius:0}
@scope (.o) to (.thumb){
:scope{color:#e9e4d8;font:16px/1.5 "Segoe UI",system-ui,sans-serif;letter-spacing:normal;overflow-wrap:anywhere}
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
.parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:0 12px}
.list{display:block;margin:8px 0}.list ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:12px;list-style:none;margin:0;padding:0}
.list li{display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px;border:1px solid #3a3429;border-radius:10px;background:#14181e}.list li>span{flex:1}
.list .do{display:flex;flex-wrap:wrap;gap:8px;align-items:start}.list .do>*{flex:1 1 130px}.list button{min-height:44px;font-size:14px}
.sure{flex:0 1 auto}.sure summary{display:grid;place-items:center;min-height:44px;padding:0 16px;border:1px solid #a32a22;border-radius:10px;color:#ff8b80;font-weight:700;font-size:14px;cursor:pointer;list-style:none}.sure summary::-webkit-details-marker{display:none}
.sure .full{background:#a32a22;color:#fff}.sure .full:hover{background:#b8372e}.sure .why{margin:0 0 6px;background:#2b3139;font-weight:600}.sure[open]{flex-basis:100%}.sure p{margin:8px 0 4px}.sure button{width:100%;min-height:44px;font-size:14px}summary:hover{background:#a32a2233}summary:focus-visible{outline:3px solid #ffc861;outline-offset:2px}
.answer{flex:1 1 130px;display:grid;place-items:center;min-height:44px;border-radius:10px;background:#e0b368;color:#0c0f13;font-weight:700;font-size:14px;text-decoration:none}
.top{display:flex;align-items:center;gap:8px}.top p{flex:1}.top form{margin:0;gap:4px;flex-wrap:nowrap}.top button{flex:none;min-height:36px;min-width:44px;padding:0 10px;font-size:13px;background:#2b3139;color:#a79f8f}.top button.on{color:#0c0f13;background:#e0b368}
}`;

/** `origin`: the server's own. Only the lists' panels are asked for, never what a card of the app would. */
export const headers = (origin) => ({
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
  // The address is a secret. With no-referrer, the form would come without its Origin.
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; "
    + `connect-src ${origin}/owner/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
});

const TEXTS = {
  en: {
    whats: { panel: "Cockpit panel", hud: "HUD", widget: "Widget" }, nothing: "It presses nothing.", gallery: "Gallery", why: "Why the robot is not sure", reported: "Why players report it", accept: "ACCEPT", keep: "KEEP", back: "PUT BACK", refuse: "REFUSE", remove: "REMOVE",
    erase: "DELETE…", sure: "DELETE FOR GOOD", sureWhat: "It can never be put back.", erased: "Deleted", tell: "Its maker sees why, in SHARE MINE, and can change it.", noReason: "WITHOUT A REASON", told: "What you told its maker", another: "CHANGE THE REASON…", erasedWhat: "It is out of the gallery, and the very same cannot be sent again. Players who had already added it keep it. You can close this page.",
    look: "What players see", keys: "What it presses", button: "Button", key: "Key", game: "game", wrote: "What the player wrote", text: "Text", name: "Name shown", kind: "Kind", none: "none", nobody: "anonymous",
    states: { waiting: "Hidden, it waits for your answer", hidden: "Hidden after several reports", online: "In the gallery", refused: "Refused, players do not see it", gone: "Taken out of the gallery" },
    manage: "Manage the gallery", on: "Running", off: "STOP", start: "START AGAIN", sends: "Sends", sendsOff: "Stopped", sendsWhat: "If you stop them: nobody can send anything, but the gallery can still be seen.",
    all: "The whole gallery", allOff: "Stopped", allWhat: "If you stop it: nobody sees or sends anything.", minutes: "Sends stop at once. In the players' app, the list may take a minute or two to change.",
    waits: "What waits for you", answer: "ANSWER", flagged: "reported", empty: "None.", online: "In the gallery", out: "Removed or refused", outWhat: "Players do not see them. Those who had already added one keep it.", added: (times) => `added ${times} ${times === 1 ? "time" : "times"}`,
    other: "If someone else has this address", otherWhat: "A new one comes on Discord, and this one stops working.", move: "Change the address", failed: "Discord does not answer: the address did not change.",
    moved: "Address changed", movedWhat: "The new one is on Discord. You can close this page."
  },
  fr: {
    whats: { panel: "Panneau de cockpit", hud: "HUD", widget: "Widget" }, nothing: "Il n'appuie sur rien.", gallery: "Galerie", why: "Pourquoi le robot doute", reported: "Pourquoi des joueurs le signalent", accept: "ACCEPTER", keep: "GARDER", back: "RÉACTIVER", refuse: "REFUSER", remove: "RETIRER",
    erase: "SUPPRIMER…", sure: "SUPPRIMER POUR TOUJOURS", sureWhat: "Impossible de le remettre ensuite.", erased: "Supprimé", tell: "Son auteur voit pourquoi, dans SHARE MINE, et peut le corriger.", noReason: "SANS RAISON", told: "Ce que tu as dit à son auteur", another: "CHANGER LA RAISON…", erasedWhat: "Il n'est plus dans la galerie, et le même ne peut pas être renvoyé. Ceux qui l'avaient déjà ajouté le gardent. Tu peux fermer cette page.",
    look: "Ce que les joueurs voient", keys: "Sur quoi il appuie", button: "Bouton", key: "Touche", game: "jeu", wrote: "Ce que le joueur a écrit", text: "Texte", name: "Nom affiché", kind: "Sorte", none: "aucun", nobody: "anonyme",
    states: { waiting: "Caché, il attend ta réponse", hidden: "Caché après plusieurs signalements", online: "Dans la galerie", refused: "Refusé, les joueurs ne le voient pas", gone: "Enlevé de la galerie" },
    manage: "Gérer la galerie", on: "En marche", off: "COUPER", start: "REMETTRE EN MARCHE", sends: "Les envois", sendsOff: "Coupés", sendsWhat: "Si tu coupes : plus personne ne peut rien envoyer, mais on voit encore la galerie.",
    all: "Toute la galerie", allOff: "Coupée", allWhat: "Si tu coupes : plus personne ne voit ni n'envoie rien.", minutes: "Les envois s'arrêtent tout de suite. Dans l'app des joueurs, la liste peut mettre une ou deux minutes à changer.",
    waits: "Ce qui t'attend", answer: "RÉPONDRE", flagged: "signalé", empty: "Aucun.", online: "Dans la galerie", out: "Retirés ou refusés", outWhat: "Les joueurs ne les voient pas. Ceux qui en avaient déjà ajouté un le gardent.", added: (times) => `ajouté ${times} fois`,
    other: "Si quelqu'un d'autre a cette adresse", otherWhat: "Une nouvelle arrive sur Discord, et celle-ci ne marche plus.", move: "Changer l'adresse", failed: "Discord ne répond pas : l'adresse n'a pas changé.",
    moved: "Adresse changée", movedWhat: "La nouvelle est sur Discord. Tu peux fermer cette page."
  }
};
/** The app's own look, for `web/src/owner.ts`. */
const APP = '<link rel="stylesheet" href="/look/panel.css"><script type="module" src="/look/panel.js"></script>';
const LOOKS = { waiting: "wait", hidden: "wait", online: "good", refused: "bad", gone: "bad" };

const page = (title, body, lang = "en", head = "", look = "") => `<!doctype html><html lang="${lang}" translate="no"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title>${head}<style>${STYLE}</style><main${look && ` class="${look}"`}><div class="o">${body}</div></main></html>`;
const button = (value, look, text, name = "") => `<button class="${look}" name="do" value="${value}"${name && ` aria-label="${safe(name)}"`}>${text}</button>`;
const form = (...buttons) => `<form method="post">${buttons.filter(Boolean).join("")}</form>`;
/** Two presses, without a script: what is deleted never comes back. */
const erase = (t, value, name = "") => `<details class="sure"><summary${name && ` aria-label="${safe(`${t.erase} ${name}`)}"`}>${t.erase}</summary><p class="small">${t.sureWhat}</p>${button(value, "no", t.sure, name && `${t.sure}: ${name}`)}</details>`;
/** Not accepted, or taken out: a reason is the second press. Ours have no maker to tell. */
const refuse = (t, lang, value, text, ours, name = "") => (ours ? button(value, "no", text, name && `${text} ${name}`)
  : `<details class="sure"><summary class="full"${name && ` aria-label="${safe(`${text}… ${name}`)}"`}>${text.replace(/…$/, "")}…</summary><p class="small">${t.tell}</p>`
    + `${Object.entries(REASONS).map(([id, one]) => button(`${value}:${id}`, "why", safe(one[lang]))).join("")}${button(value, "no", t.noReason)}</details>`);
const top = (lang) => `<div class="top"><p class="small">${TEXTS[lang].gallery}</p>${form(...[["en", "English"], ["fr", "Français"]].map(([one, name]) => button(`lang:${one}`, one === lang ? "on" : "", one.toUpperCase(), name)))}</div>`;

/** One panel, HUD or widget. `why`: null when it waits for no answer. */
export function panelPage({ title, by, about, kind, panel, status, why, reported, reason, ours, lang }) {
  const t = TEXTS[lang];
  const shown = status === "online";
  const rows = presses(panel).map((one) => {
    const danger = risk(one);
    return `<tr${danger ? ' class="risk"' : ""}><td>${safe(one.name)}</td><td>${one.key ? safe(keyText(one.key)) : ""}${one.action ? safe(` ${t.game}: ${one.action}`) : ""}${danger ? `<br>⚠ ${safe(danger[lang])}` : ""}</td></tr>`;
  });
  const first = status === "waiting";
  const answers = form(
    (!shown || why) && button("yes", "yes", first ? t.accept : shown ? t.keep : t.back),
    status !== "gone" && refuse(t, lang, "no", status === "refused" ? t.another : first ? t.refuse : t.remove, ours),
    erase(t, "delete")
  );
  return page(title, `${top(lang)}<h1>${safe(title)}</h1><p class="small">${t.whats[whatOf(panel)]}</p><span class="state ${LOOKS[status]}">${t.states[status]}</span>`
    + (why ? `<div class="box"><b>${reported ? t.reported : t.why}</b><ul>${why.map((one) => `<li>${safe(one[lang])}</li>`).join("")}</ul></div>` : "")
    + (reason ? `<div class="box"><b>${t.told}</b><br>${safe(REASONS[reason][lang])}</div>` : "")
    + answers
    + `<h2>${t.look}</h2><div id="simple" class="drawing">${draw(panel)}</div></div><div id="real"></div><div class="o">`
    // Data, never run: "<" cannot close it.
    + `<script type="application/json" id="panel">${JSON.stringify(panel).replaceAll("<", "\\u003c")}</script>`
    + `<h2>${t.keys}</h2>${rows.length ? `<table><tr><th>${t.button}</th><th>${t.key}</th></tr>${rows.join("")}</table>` : `<p class="small">${t.nothing}</p>`}`
    + `<h2>${t.wrote}</h2><div class="box">${t.text}: ${about ? safe(about) : t.none}<br>${t.name}: ${by ? safe(by) : t.nobody}<br>${t.kind}: ${safe(kind)}</div>`
    + (rows.length > 8 ? answers : ""), lang, APP);
}

export function stopPage({ open, sends, asked, online, off, lang }, moved) {
  const t = TEXTS[lang];
  const none = `<p class="small">${t.empty}</p>`;
  const url = (one) => `/owner/${one.id}-${one.secret}`;
  const line = (one, small, end = "") => `<li><a class="picture-link" href="${url(one)}" tabindex="-1" aria-hidden="true"><div class="thumb" data-panel="${url(one)}/panel?v=${one.version}"></div></a>`
    + `<span><a href="${url(one)}">${safe(one.title)}</a><br><small class="small">${[t.whats[one.what], small].filter(Boolean).join(" · ")}</small></span><div class="do">${end}</div></li>`;
  const list = (panels, value, look, text) => (panels.length ? `<form method="post" class="list"><ul>${panels.map((one) =>
    line(one, `${one.by ? safe(one.by) : t.nobody}${one.added ? ` · ${t.added(one.added)}` : ""}${one.reason ? `<br>${safe(REASONS[one.reason][lang])}` : ""}`,
    (value === "remove" ? refuse(t, lang, `${value}:${one.id}`, text, one.ours, one.title) : button(`${value}:${one.id}`, look, text, `${text} ${one.title}`)) + erase(t, `delete:${one.id}`, one.title))).join("")}</ul></form>` : none);
  const part = (name, on, stopped, what, text) => `<div class="box row"><div><b>${name}</b> <span class="state ${on ? "good" : "bad"}">${on ? t.on : stopped}</span><p class="small">${text}</p></div>`
    + `${form(on ? button(`${what}-off`, "no", t.off) : button(`${what}-on`, "yes", t.start))}</div>`;
  return page(t.manage, `${top(lang)}<h1>${t.manage}</h1>`
    + `<div class="parts">${part(t.sends, sends, t.sendsOff, "sends", t.sendsWhat)}${part(t.all, open, t.allOff, "gallery", t.allWhat)}</div>`
    + `<p class="small">${t.minutes}</p>`
    + `<h2>${t.waits}</h2>${asked.length ? `<div class="list"><ul>${asked.map((one) => line(one, one.reported ? t.flagged : "", `<a class="answer" href="${url(one)}">${t.answer}</a>`)).join("")}</ul></div>` : none}`
    + `<h2 id="panels">${t.online} (${online.length})</h2>${list(online, "remove", "no", t.remove)}`
    + `<h2 id="out">${t.out} (${off.length})</h2><p class="small">${t.outWhat}</p>${list(off, "add", "yes", t.back)}`
    + `<h2>${t.other}</h2><p class="small">${moved === "failed" ? `<b class="bad">${t.failed}</b>` : t.otherWhat}</p>${form(button("move", "plain", t.move))}`, lang, APP, "wide");
}

export const movedPage = (lang) => page(TEXTS[lang].moved, `<h1>${TEXTS[lang].moved}</h1><p>${TEXTS[lang].movedWhat}</p>`, lang);
export const deletedPage = (lang) => page(TEXTS[lang].erased, `<h1>${TEXTS[lang].erased}</h1><p>${TEXTS[lang].erasedWhat}</p>`, lang);
export const nothingPage = () => page("Nothing here", `<h1>Nothing here</h1><p>The player took it back, or this address is not the right one any more.</p><p lang="fr">Le joueur l'a retiré, ou l'adresse n'est plus la bonne.</p>`);
