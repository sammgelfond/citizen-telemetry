/** Sort telemetry fields into readable categories for the Cockpit and Automations pickers. */

type Category = { label: string; match: (path: string) => boolean; first?: string[] };

const CATEGORIES: Category[] = [
  {
    label: "Warnings & indicators",
    match: (path) => path.startsWith("vehicle.state.annunciators."),
    first: ["misl", "hit", "prox", "shld", "pwr", "cool", "thr", "wpn", "qdrv", "radr"].map(
      (code) => `vehicle.state.annunciators.${code}`
    )
  },
  {
    label: "Landing gear & VTOL",
    match: (path) => path.startsWith("vehicle.state.flight.state."),
    first: [
      "vehicle.state.flight.state.gear",
      "vehicle.state.flight.state.vtol",
      "vehicle.state.flight.state.is_landed",
      "vehicle.state.flight.state.transformation"
    ]
  },
  {
    label: "Shields",
    match: (path) => path.startsWith("vehicle.state.shields"),
    first: ["vehicle.state.shields.level"]
  },
  {
    label: "Ship, power & doors",
    match: (path) => path.startsWith("vehicle.state.") && !path.startsWith("vehicle.state.flight."),
    first: [
      "vehicle.state.health",
      "vehicle.state.lights_enabled",
      "vehicle.state.doors.open_state",
      "vehicle.state.doors.lock_state",
      "vehicle.state.master_mode.mode"
    ]
  },
  { label: "Flight instruments", match: (path) => path.startsWith("vehicle.state.flight.instruments.") },
  { label: "Flight settings", match: (path) => path.startsWith("vehicle.state.flight.") },
  { label: "Countermeasures", match: (path) => path.startsWith("weapons.countermeasures.") },
  { label: "Weapons", match: (path) => path.startsWith("weapons.") },
  { label: "Pilot", match: (path) => path.startsWith("actor.vitals.") || path.startsWith("actor.state.") },
  { label: "Environment", match: (path) => path.startsWith("actor.") },
  { label: "Events", match: (path) => path.startsWith("events.") },
  { label: "Turret", match: (path) => path.startsWith("turret.") },
  { label: "Force feedback", match: (path) => path.startsWith("force_feedback.") }
];

export type FieldGroup<T> = { label: string; fields: T[] };

export function fieldCategory(path: string): string {
  return CATEGORIES.find((category) => category.match(path))?.label ?? "Other";
}

/** Groups in a fixed order; inside a group the most useful fields come first, then A→Z. */
export function groupFields<T extends { path: string; label: string }>(
  fields: readonly T[],
  keep: (field: T) => boolean = () => true
): FieldGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const field of fields) {
    if (!keep(field)) continue;
    const label = fieldCategory(field.path);
    groups.set(label, [...(groups.get(label) ?? []), field]);
  }
  const order = [...CATEGORIES.map((category) => category.label), "Other"];
  return order
    .filter((label) => groups.has(label))
    .map((label) => {
      const first = CATEGORIES.find((category) => category.label === label)?.first ?? [];
      const rank = (path: string) => (first.includes(path) ? first.indexOf(path) : first.length);
      const sorted = [...(groups.get(label) ?? [])].sort(
        (left, right) => rank(left.path) - rank(right.path) || left.label.localeCompare(right.label)
      );
      return { label, fields: sorted };
    });
}
