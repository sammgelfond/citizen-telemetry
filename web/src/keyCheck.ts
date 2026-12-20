/**
 * The cockpit's keys against the player's own in Star Citizen. An INSERT widget comes with the game's default key: when
 * the player changed that key in the game, the button presses one that does nothing, or something else. Only widgets
 * still as INSERT made them (name and key) are looked at: any other key was chosen by the player.
 */
import { keyText, type BoundKey, type CockpitButton, type CockpitControls, type GameBinds, type TemplateWidget } from "./cockpit.ts";

/** The game action each template's default key stands for; by part for a widget with several keys. */
export const TEMPLATE_ACTIONS: Readonly<Record<string, string | Readonly<Record<string, string>>>> = {
  "flight-ready": "v_flightready",
  quantum: "v_master_mode_cycle_long",
  atc: "v_atc_request",
  decoy: "v_weapon_countermeasure_decoy_launch",
  noise: "v_weapon_countermeasure_noise_launch",
  gear: "v_toggle_landing_system",
  vtol: "v_vtol_toggle",
  lights: "v_lights",
  coupled: "v_ifcs_vector_decoupling_toggle",
  "power-hold": "v_power_toggle",
  power: "v_power_toggle",
  "ship-systems": {
    pwr: "v_power_toggle",
    wpn: "v_power_toggle_weapons",
    thr: "v_power_toggle_thrusters",
    shld: "v_power_toggle_shields",
    qdrv: "v_master_mode_cycle_long"
  },
  "gear-vtol": { gear: "v_toggle_landing_system", vtol: "v_vtol_toggle" },
  "card-weapons": { decoy: "v_weapon_countermeasure_decoy_launch", noise: "v_weapon_countermeasure_noise_launch" },
  "card-flight-settings": { coupled: "v_ifcs_vector_decoupling_toggle", cruise: "v_ifcs_throttle_swap_mode" },
  "target-cycle": "v_target_cycle_in_view_fwd",
  "scan-ping": "v_invoke_ping",
  cruise: "v_ifcs_throttle_swap_mode",
  "engines-power": "v_power_toggle_thrusters",
  "shields-power": "v_power_toggle_shields",
  "weapons-power": "v_power_toggle_weapons",
  "mining-mode": "v_cycle_industrial_mode",
  "scan-mode": "v_toggle_scan_mode",
  "salvage-mode": "v_cycle_industrial_mode",
  eject: "v_eject",
  "self-destruct": "v_self_destruct",
  spacebrake: "v_space_brake",
  "star-map": "v_starmap",
  "port-locks": "v_toggle_all_portlocks",
  "visor-wipe": "visor_wipe",
  "cargo-loading": "v_atc_loading_area_request",
  hail: "v_target_hail",
  "aim-mode": "v_weapon_aim_type_cycle",
  "power-reset": "v_engineering_assignment_reset",
  "module-1": "v_mining_use_consumable1",
  "module-2": "v_mining_use_consumable2",
  "module-3": "v_mining_use_consumable3",
  "focus-fracture": "v_salvage_focus_fracture",
  "salvage-gimbal-reset": "v_salvage_reset_gimbal",
  "night-vision": "v_light_amplification_toggle",
  "emergency-exit": "v_emergency_exit",
  "gimbal-lock": "v_weapon_gimbals_state_toggle",
  "mining-beam": "v_mining_use_permanent_modifier",
  "salvage-left": "v_salvage_toggle_fire_left",
  "salvage-right": "v_salvage_toggle_fire_right",
  "salvage-fracture": "v_salvage_toggle_fire_fracture",
  "salvage-disintegrate": "v_salvage_toggle_fire_disintegrate",
  "salvage-gimbal": "v_salvage_toggle_gimbal_mode",
  jettison: "v_jettison_volatile_cargo",
  "target-pad": {
    "key-1": "v_target_cycle_hostile_fwd",
    "key-2": "v_target_cycle_attacker_fwd",
    "key-3": "v_target_cycle_friendly_fwd",
    "key-4": "v_target_cycle_all_fwd",
    "key-5": "v_target_cycle_in_view_fwd",
    "key-6": "v_target_cycle_subitem_fwd",
    "key-7": "v_target_toggle_lock_index_1",
    "key-8": "v_target_toggle_lock_index_2",
    "key-9": "v_target_toggle_lock_index_3",
    "key-10": "v_target_toggle_pin_index_1",
    "key-11": "v_target_unlock",
    "key-12": "v_target_remove_all_pins"
  },
  "missiles-arm": { up: "v_weapon_increase_max_missiles", down: "v_weapon_reset_max_missiles" },
  "decoy-burst": { up: "v_weapon_countermeasure_decoy_burst_increase", down: "v_weapon_countermeasure_decoy_burst_decrease" },
  "weapons-level": { up: "v_engineering_assignment_weapons_increase", down: "v_engineering_assignment_weapons_decrease" },
  "engines-level": { up: "v_engineering_assignment_engine_increase", down: "v_engineering_assignment_engine_decrease" },
  "shields-level": { up: "v_engineering_assignment_shields_increase", down: "v_engineering_assignment_shields_decrease" },
  "head-focus": { left: "v_salvage_focus_left", push: "v_salvage_focus_all_heads", right: "v_salvage_focus_right" }
};

/** The names 2.0.0 gave to a template, when they changed since. */
const OLD_LABELS: Readonly<Record<string, string>> = { "mining-mode": "INDUSTRIAL" };

/** A key as one text: two keys are the same when it is. */
const keyId = (key: BoundKey): string =>
  [
    key.ctrl && (key.rightCtrl ? "rctrl" : "ctrl"),
    key.shift && (key.rightShift ? "rshift" : "shift"),
    key.alt && (key.rightAlt ? "ralt" : "alt"),
    key.code,
    key.doubleTap && "twice"
  ]
    .filter(Boolean)
    .join("+");

const plain = (label: string): string => label.trim().toUpperCase();
const ownKey = (label: string, key: BoundKey): string => `${plain(label)}|${keyId(key)}`;
const partKey = (id: string, label: string, key: BoundKey): string => `${id}|${plain(label)}|${keyId(key)}`;

type Templates = readonly { id: string; widget: TemplateWidget }[];

/** What each widget made by INSERT does in the game, by its name and key (and part). */
function knownKeys(templates: Templates): Map<string, string> {
  const known = new Map<string, string>();
  for (const { id, widget } of templates) {
    const actions = TEMPLATE_ACTIONS[id];
    if (typeof actions === "string" && widget.key) {
      for (const label of [widget.label ?? "", OLD_LABELS[id]]) if (label) known.set(ownKey(label, widget.key), actions);
    } else if (typeof actions === "object") {
      for (const part of widget.actions ?? []) if (part.key && actions[part.id]) known.set(partKey(part.id, part.label, part.key), actions[part.id]);
    }
  }
  return known;
}

export type WrongKey = {
  action: string;
  /** The button's name, or its part's with it: "POWER (SHIP SYSTEMS)". */
  name: string;
  from: BoundKey;
  /** The player's key, or null when the app cannot send it (`problem`). */
  to: BoundKey | null;
  problem: string | null;
};

/** Calls `change` with every wrong key of the cockpit, and how to replace it. */
function eachWrong(controls: CockpitControls, binds: GameBinds, templates: Templates, found: (wrong: WrongKey, replace: (key: BoundKey) => void) => void): void {
  const known = knownKeys(templates);
  const inGame = new Map(binds.actions.map((bind) => [bind.action, bind]));
  const check = (action: string | undefined, name: string, holder: { key: BoundKey | null; gameAction?: string | null }) => {
    const bind = action ? inGame.get(action) : undefined;
    // With a game action, the game does it itself, whatever the key.
    if (!action || !bind || !holder.key || holder.gameAction) return;
    if (bind.key ? keyId(bind.key) === keyId(holder.key) : bind.source !== "yours") return;
    found({ action, name, from: holder.key, to: bind.key, problem: bind.problem }, (key) => (holder.key = { ...key }));
  };
  const buttons: CockpitButton[] = controls.panels.flatMap((panel) => panel.buttons);
  for (const button of buttons) {
    if (button.key && button.press !== "sequence") check(known.get(ownKey(button.label, button.key)), button.label, button);
    for (const part of button.actions ?? []) {
      if (part.key) check(known.get(partKey(part.id, part.label, part.key)), button.label ? `${part.label} (${button.label})` : part.label, part);
    }
  }
}

/** One choice of the player, LEAVE: asked again only when the key changes in the game. */
export const leftId = ({ action, to }: WrongKey): string => `${action}=${to ? keyId(to) : "none"}`;

/** The buttons that do not press the player's key, without those left as they are. */
export function wrongKeys(controls: CockpitControls, binds: GameBinds, templates: Templates, left: readonly string[] = []): WrongKey[] {
  const wrong: WrongKey[] = [];
  eachWrong(controls, binds, templates, (one) => {
    if (!left.includes(leftId(one))) wrong.push(one);
  });
  return wrong;
}

/** A copy of the cockpit with the player's keys, except on the buttons left as they are. */
export function withMyKeys(controls: CockpitControls, binds: GameBinds, templates: Templates, left: readonly string[] = []): CockpitControls {
  const next: CockpitControls = JSON.parse(JSON.stringify(controls));
  eachWrong(next, binds, templates, (one, replace) => {
    if (one.to && !left.includes(leftId(one))) replace(one.to);
  });
  return next;
}

/** "LANDING GEAR N → G", "EJECT: Unbound in the game." */
export function wrongKeyText({ name, from, to, problem }: WrongKey): string {
  return to ? `${name} ${keyText(from)} → ${keyText(to)}` : `${name}: ${problem ?? "Cannot be sent."}`;
}
