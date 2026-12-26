/** What the owner receives on Discord, in French. */
export const WHYS = {
  words: "insultant ou choquant", honest: "ses boutons ne font pas ce qu'ils disent", broken: "vide ou cassé", copy: "copie d'un autre panneau"
};

/** The player's words: no mention, link or style of theirs works on Discord. */
const quiet = (text) => text.replace(/[\\`*_~|<>@#[\]():/]/g, "");
// In < >, Discord does not open the link to show a preview of it.
const said = (content) => ({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } });

export const question = ({ title, why, url, reported }) => said([
  `🧩 **${reported ? "Un panneau est signalé" : "Un panneau attend ta réponse"} : ${quiet(title)}**`, ...why.map((one) => `• ${quiet(one)}`).slice(0, 12), `Répondre : <${url}>`
].join("\n"));

export const address = (url) => said([
  "🛑 **La page du bouton d'arrêt de la galerie**", "Épingle ce message : la page coupe les envois ou toute la galerie, et montre les panneaux qui t'attendent.",
  "Garde ce lien pour toi : qui l'a peut s'en servir.", `<${url}>`
].join("\n"));
