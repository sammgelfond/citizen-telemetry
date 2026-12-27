/** What the gallery, the accounts and their saves share. */
export const answer = (status, data = {}) => ({ status, data });
const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
export const hash = async (text) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
export const random = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

/** Asks an object, by its name. */
export async function tell(objects, name, message) {
  const said = await objects.get(objects.idFromName(name)).fetch("https://gallery/", { method: "POST", body: JSON.stringify(message) });
  if (!said.ok) throw new Error(`An object answered ${said.status}`);
  return said.json();
}
