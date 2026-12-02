/** Per-ship profiles of the cockpit panels and automations (see ship_profiles.py). */

export const DEFAULT_PROFILE = "default";

export type ShipProfileState = {
  /** Profile key of the ship flown last, e.g. "drak_marauder", or null before any ship. */
  ship: string | null;
  /** Profile in use for each kind: the ship's own one, or "default". */
  controls: string;
  automations: string;
};

export type ProfileInfo = {
  /** Profile shown in the editor. */
  profile: string;
  /** Profile in use for the current ship. */
  active: string;
  ship: string | null;
  /** Ships that have their own profile. */
  ships: string[];
};

const KEY_PATTERN = /^[a-z0-9_]{1,80}$/;

function key(value: unknown): string | null {
  return typeof value === "string" && KEY_PATTERN.test(value) ? value : null;
}

export function parseShipProfile(raw: unknown): ShipProfileState {
  const data = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    ship: key(data.ship),
    controls: key(data.controls) ?? DEFAULT_PROFILE,
    automations: key(data.automations) ?? DEFAULT_PROFILE
  };
}

export function parseProfileInfo(body: Record<string, unknown>): ProfileInfo {
  const ships = Array.isArray(body.ships) ? body.ships.map(key).filter((item): item is string => item !== null) : [];
  return {
    profile: key(body.profile) ?? DEFAULT_PROFILE,
    active: key(body.active) ?? DEFAULT_PROFILE,
    ship: key(body.ship),
    ships
  };
}

/** "aegs_vanguard_sentinel" -> "VANGUARD SENTINEL"; "default" -> "ALL SHIPS". */
export function profileLabel(key: string): string {
  if (key === DEFAULT_PROFILE) return "ALL SHIPS";
  const words = key.split("_").filter(Boolean);
  return (words.length > 1 ? words.slice(1) : words).join(" ").toUpperCase();
}
