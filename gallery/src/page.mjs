/**
 * The owner's page: one page for everything, at a secret address that only goes to the private Discord channel. It is an
 * empty shell: `web/src/OwnerPage.svelte` fills it (`npm.cmd run build:owner` in `web/`, into `public/look`), with the server's
 * data and the app's own drawings. Nothing from elsewhere; opening it changes nothing, only its buttons do. Without its
 * script, the stop switches still work: they are plain forms here.
 */

/** `origin`: the server's own. Only the page's own data are asked for, never what a card of the app would. */
export const headers = (origin) => ({
  "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
  // The address is a secret. With no-referrer, the form would come without its Origin.
  "Referrer-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; "
    + `connect-src ${origin}/owner/; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
});

const STYLE = ":root{color-scheme:dark}html body{min-width:0;margin:0;background-color:#111210;color:#e8e4da;font-family:Bahnschrift,'Segoe UI',system-ui,sans-serif}.plain{max-width:640px;margin:0 auto;padding:40px 18px}.plain button{min-height:48px;margin:6px 8px 6px 0;padding:0 18px;border:1px solid #96958c;border-radius:6px;background:#22231f;color:inherit;font:inherit;cursor:pointer}";
const page = (title, body, lang = "en", head = "") =>
  `<!doctype html><html lang="${lang}" translate="no" data-app-theme="brass"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${head}<style>${STYLE}</style><body>${body}</body></html>`;

const TEXTS = {
  en: { title: "Gallery · Validation", slow: "If this stays, the page did not start: reload it. The stop switches work here all the same.", sends: ["Start the sends again", "Stop the sends"], gallery: ["Start the gallery again", "Stop the whole gallery"] },
  fr: { title: "Galerie · Validation", slow: "Si ce texte reste, la page n'a pas démarré : recharge-la. Tu peux quand même couper d'ici.", sends: ["Remettre les envois en marche", "Couper les envois"], gallery: ["Remettre la galerie en marche", "Couper toute la galerie"] }
};

export function ownerPage({ open, sends, lang }) {
  const t = TEXTS[lang];
  const turn = (what, on) => `<button name="do" value="${what}-${on ? "off" : "on"}">${t[what][on ? 1 : 0]}</button>`;
  return page(t.title, `<div id="owner"><div class="plain"><h1>${t.title}</h1><p>${t.slow}</p><form method="post">${turn("sends", sends)}${turn("gallery", open)}</form></div></div>`,
    lang, '<link rel="icon" type="image/png" sizes="256x256" href="/look/icon.png"><link rel="apple-touch-icon" href="/look/icon.png"><link rel="stylesheet" href="/look/panel.css"><script type="module" src="/look/panel.js"></script>');
}

/** In the player's browser, when it cannot be sent on to the app. */
export const latePage = () => page("Citizen Telemetry", '<div class="plain"><h1>This took too long</h1><p>Go back to Citizen Telemetry and connect again. Nothing was changed.</p></div>');

export const nothingPage = () => page("Nothing here", '<div class="plain"><h1>Nothing here</h1><p>This address is not the right one any more: the last one is on Discord.</p><p lang="fr">Cette adresse n\'est plus la bonne : la dernière est sur Discord.</p></div>');
