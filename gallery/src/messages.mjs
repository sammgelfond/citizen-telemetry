/** What the owner receives on Discord, in the language they chose on their page. */

/** What a player can say is wrong with a panel. */
export const WHYS = {
  words: { en: "insulting or shocking", fr: "insultant ou choquant" },
  honest: { en: "its buttons do not do what they say", fr: "ses boutons ne font pas ce qu'ils disent" },
  broken: { en: "empty or broken", fr: "vide ou cassé" }
};
export const LANGUAGES = ["en", "fr"];

const TEXTS = {
  en: {
    reported: "A panel is reported", waiting: "A panel waits for your answer", answer: "Answer",
    page: ["The gallery's own page, for you", "Pin this message: the page stops the sends or the whole gallery, shows the panels that wait for you, and removes or puts back any other.", "Keep this link to yourself: whoever has it can use it. The page can be in French too."]
  },
  fr: {
    reported: "Un panneau est signalé", waiting: "Un panneau attend ta réponse", answer: "Répondre",
    page: ["La page pour gérer la galerie", "Épingle ce message : la page coupe les envois ou toute la galerie, montre les panneaux qui t'attendent, et supprime ou réactive les autres.", "Garde ce lien pour toi : qui l'a peut s'en servir."]
  }
};

/** The player's words: no mention, link or style of theirs works on Discord. */
const quiet = (text) => text.replace(/[\\`*_~|<>@#[\]():/]/g, "");
// In < >, Discord does not open the link to show a preview of it.
const said = (content) => ({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } });

/** `why`: [{en, fr}] */
export const question = ({ title, why, url, reported }, lang) => said([
  `🧩 **${TEXTS[lang][reported ? "reported" : "waiting"]}: ${quiet(title)}**`, ...why.map((one) => `• ${quiet(one[lang])}`).slice(0, 12), `${TEXTS[lang].answer}: <${url}>`
].join("\n"));

export const address = (url, lang) => {
  const [title, what, secret] = TEXTS[lang].page;
  return said([`🛑 **${title}**`, what, secret, `<${url}>`].join("\n"));
};
