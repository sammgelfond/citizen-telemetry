/**
 * Who a player is, from Discord (`identify` only: no e-mail, no servers). Of its answer, only the number is read, and its token is given back
 * at once. Closed without its three secrets: DISCORD_ID and DISCORD_SECRET (our application there), ACCOUNT_KEY (accounts.mjs).
 */
const TIMEOUT = 15_000;

export const offered = (env) => Boolean(env.DISCORD_ID && env.DISCORD_SECRET && env.ACCOUNT_KEY?.length >= 32);
const home = (env) => env.ADDRESS ?? "https://gallery.citizen-telemetry.workers.dev";
const site = (env) => env.DISCORD_SITE ?? "https://discord.com";
/** The only address our application has at Discord. */
const back = (env) => `${home(env)}/login/back`;

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export async function signInUrl(env, state, verifier) {
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  return `${site(env)}/oauth2/authorize?${new URLSearchParams({
    response_type: "code", client_id: env.DISCORD_ID, scope: "identify", state, redirect_uri: back(env), code_challenge: challenge, code_challenge_method: "S256"
  })}`;
}

/** Their number at Discord, or an error that never says it. */
export async function whoIs(env, code, verifier) {
  const ask = (path, options) => fetch(`${site(env)}/api/${path}`, { ...options, signal: AbortSignal.timeout(TIMEOUT) });
  const ours = { client_id: env.DISCORD_ID, client_secret: env.DISCORD_SECRET };
  const form = (path, fields) => ask(path, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "CitizenTelemetry" }, body: String(new URLSearchParams({ ...ours, ...fields }))
  });
  const given = await form("oauth2/token", { grant_type: "authorization_code", code, redirect_uri: back(env), code_verifier: verifier });
  const token = given.ok ? (await given.json()).access_token : null;
  if (typeof token !== "string") throw new Error(`Discord answered ${given.status} to the code`);
  try {
    const said = await ask("users/@me", { headers: { Authorization: `Bearer ${token}`, "User-Agent": "CitizenTelemetry" } });
    const id = said.ok ? (await said.json()).id : null;
    if (typeof id !== "string" || !/^\d{5,25}$/.test(id)) throw new Error(`Discord answered ${said.status} to who it is`);
    return id;
  } finally {
    // It ends by itself some days later when this does not work.
    const gone = await form("oauth2/token/revoke", { token, token_type_hint: "access_token" }).catch(() => null);
    if (!gone?.ok) console.error("A Discord token was not given back");
  }
}

/** What we keep of that number: without our key, nobody can find it again. */
export async function scrambled(env, id) {
  const bytes = (text) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", bytes(env.ACCOUNT_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes(`discord ${id}`)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
