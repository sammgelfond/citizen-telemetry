/** What the owner receives on Discord, in the language they chose on their page. */

/** What a player can say is wrong with a panel, a HUD or a widget. */
export const WHYS = {
  words: { en: "insulting or shocking", fr: "insultant ou choquant" },
  honest: { en: "it does not do what it says", fr: "il ne fait pas ce qu'il dit" },
  broken: { en: "empty or broken", fr: "vide ou cassé" }
};
/** Why the owner does not accept a panel, for its maker: the app has its own words for each (`web/src/gallery.ts`). */
export const REASONS = {
  words: { en: "A word is insulting or shocking", fr: "Un mot est insultant ou choquant" },
  honest: { en: "It does not do what it says", fr: "Il ne fait pas ce qu'il dit" },
  broken: { en: "It is empty, broken or hard to read", fr: "Il est vide, cassé ou illisible" },
  personal: { en: "It shows someone's name or address", fr: "Il montre le nom ou l'adresse de quelqu'un" },
  other: { en: "It does not fit the gallery", fr: "Il n'a pas sa place dans la galerie" }
};
/** In the owner's history, before the robot's own words (English, as the player reads them). */
export const REFUSED = {
  panel: "il n'est pas correct", keys: "une touche ne va pas", full: "il est vide ou presque", words: "un mot est insultant", honest: "il ne dit pas ce qu'il fait", new: "il existe déjà",
  read: "il est difficile à lire", danger: "un danger s'y voit mal"
};
/** In the question to the owner, when a panel they refused comes back changed. */
export const AGAIN = { en: "You did not accept it before: this is its new version", fr: "Tu ne l'avais pas accepté : voici sa nouvelle version" };
export const LANGUAGES = ["en", "fr"];

const TEXTS = {
  en: {
    names: { panel: "A panel", hud: "A HUD", dashboard: "A dashboard", widget: "A widget", theme: "A theme" }, reported: "is reported", waiting: "waits for your answer", answer: "Answer",
    page: ["The gallery's own page, for you", "Pin this message: the page stops the sends or the whole gallery, shows what waits for you, and removes, puts back or deletes any other.", "Keep this link to yourself: whoever has it can use it. The page can be in French too."]
  },
  fr: {
    names: { panel: "Un panneau", hud: "Un HUD", dashboard: "Un dashboard", widget: "Un widget", theme: "Un thème" }, reported: "est signalé", waiting: "attend ta réponse", answer: "Répondre",
    page: ["La page pour gérer la galerie", "Épingle ce message : la page coupe les envois ou toute la galerie, montre ce qui t'attend, et retire, réactive ou supprime les autres.", "Garde ce lien pour toi : qui l'a peut s'en servir."]
  }
};

/** The player's words: no mention, link or style of theirs works on Discord. */
const quiet = (text) => text.replace(/[\\`*_~|<>@#[\]():/]/g, "");
// In < >, Discord does not open the link to show a preview of it.
const said = (content) => ({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } });

/** `why`: [{en, fr}] */
export const question = ({ what = "panel", title, why, url, reported }, lang) => said([
  `🧩 **${TEXTS[lang].names[what]} ${TEXTS[lang][reported ? "reported" : "waiting"]}: ${quiet(title)}**`, ...why.map((one) => `• ${quiet(one[lang])}`).slice(0, 12), `${TEXTS[lang].answer}: <${url}>`
].join("\n"));

export const address = (url, lang) => {
  const [title, what, secret] = TEXTS[lang].page;
  return said([`🛑 **${title}**`, what, secret, `<${url}>`].join("\n"));
};
