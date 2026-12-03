/**
 * Dashboard cards the cockpit can show as widgets ("card" type). Data only, shared by the
 * DASHBOARD tab and the cockpit, so both draw the same thing.
 */

/** Same list as CARDS in controls.py (checked by the tests). */
export type CardName = "ship-systems" | "gear-vtol";
export const CARDS: readonly CardName[] = ["ship-systems", "gear-vtol"];

/**
 * The system tiles of the SHIP & SYSTEMS card. In the cockpit, a tile is a zone when the widget
 * has an action whose id is the tile's code in lower case ("pwr").
 */
export const SYSTEM_INDICATORS = [
  { path: "vehicle.state.annunciators.pwr", code: "PWR", label: "POWER" },
  { path: "vehicle.state.annunciators.wpn", code: "WPN", label: "WEAPONS" },
  { path: "vehicle.state.annunciators.thr", code: "THR", label: "THRUST" },
  { path: "vehicle.state.annunciators.shld", code: "SHLD", label: "SHIELDS" },
  { path: "vehicle.state.annunciators.cool", code: "COOL", label: "COOLING" },
  { path: "vehicle.state.annunciators.qdrv", code: "QDRV", label: "QUANTUM" },
  { path: "vehicle.state.annunciators.radr", code: "RADR", label: "RADAR" },
  { path: "vehicle.state.annunciators.prox", code: "PROX", label: "PROX." },
  { path: "vehicle.state.annunciators.hit", code: "HIT", label: "IMPACT" },
  { path: "vehicle.state.annunciators.misl", code: "MISL", label: "MISSILE" }
] as const;

export const zoneIdOf = (code: string) => code.toLowerCase();

/** The parts of the GEAR & VTOL card that can be zones: the gear half and the VTOL half. */
export const GEAR_VTOL_ZONES = [
  { id: "gear", label: "LANDING GEAR" },
  { id: "vtol", label: "VTOL" }
] as const;

/** The parts of each card that can be zones, in the order the editor lists them. */
export const CARD_ZONE_LIST: Record<CardName, readonly { id: string; label: string }[]> = {
  "ship-systems": SYSTEM_INDICATORS.map((indicator) => ({ id: zoneIdOf(indicator.code), label: indicator.label })),
  "gear-vtol": GEAR_VTOL_ZONES
};

/** Zone ids each card can have (an action with another id is never drawn). */
export const CARD_ZONES: Record<CardName, readonly string[]> = {
  "ship-systems": CARD_ZONE_LIST["ship-systems"].map((zone) => zone.id),
  "gear-vtol": CARD_ZONE_LIST["gear-vtol"].map((zone) => zone.id)
};
