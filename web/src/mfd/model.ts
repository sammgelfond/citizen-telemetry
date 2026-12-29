import { headingText, headingTicks, modeLabel, num, speedScale, balanceText } from "../instruments";
import { percent } from "../dashboard";
import { hydrogenLeft, hydrogenText, quantumRange, gmText, formatMinutes } from "../fuel";
import { shieldSides, weakestSide, nowMoment, momentLabel, jumpLeft, clockText } from "../now";
import { annunciatorTone, annunciatorFlashing, deploymentPhase, shieldPercent, shipImageUrl, shipLight } from "../visuals";
import { nameOfShip } from "../dashboards/shipName";
import { SYSTEM_INDICATORS, type CardData } from "../cards";
import { countermeasureAmount, groupWeapons, recordsAt, HUD_SETTINGS } from "../weapons";
import { quantumView, distanceText } from "../quantum";
import { locationView } from "../location";
import { missionFocus, missionTitle, timeLeft } from "../missions";
import { specsFor } from "../shipSpecs";
export type State = "ok" | "warn" | "bad" | "off";
const I = "vehicle.state.flight.instruments.",
  F = "vehicle.state.flight.settings.",
  P = "vehicle.state.power.",
  whole = (v: number | null) => (v === null ? "--" : String(Math.round(v)));
export const level = (v: number | null, warn = 50, bad = 25): State => (v === null ? "off" : v <= bad ? "bad" : v <= warn ? "warn" : "ok");
const POWER: [string, string, string][] = [
  ["powerplants", "PWR PLT", "POWER PLANT"],
  ["engines", "ENGINES", "ENGINES"],
  ["shield_generators", "SHD GEN", "SHIELD GEN."],
  ["shield_emitters", "SHD EMT", "EMITTERS"],
  ["weapons", "WEAPONS", "WEAPONS"],
  ["coolers", "COOLERS", "COOLERS"],
  ["sensors", "SENSORS", "SENSORS"],
  ["life_support", "LIFE SPT", "LIFE SUPPORT"],
  ["gravity_generators", "GRAV GEN", "GRAVITY"]
];
type Read = ReturnType<typeof readAll>;
const reads = new WeakMap<object, { data: CardData; model: Read }>();
/** What the instruments show of a message, read once for all of them: a dashboard has ten or more. Never changed by them. */
export function read(values: Record<string, any>, data: CardData): Read {
  const had = reads.get(values);
  if (had?.data === data) return had.model;
  const model = readAll(values, data);
  reads.set(values, { data, model });
  return model;
}
function readAll(values: Record<string, any>, data: CardData) {
  const n = (k: string) => num(values[I + k]),
    on = (k: string) => values[F + k] === true,
    share = (k: string) => {
      const c = num(values[`actor.vitals.${k}.current`]),
        m = num(values[`actor.vitals.${k}.max`]);
      return c === null || !m ? null : (100 * c) / m;
    };
  const speed = n("speed") ?? 0,
    mode = values["vehicle.state.master_mode.mode"],
    heading = n("heading"),
    specs = specsFor(data.shipSpecs, values["vehicle.state.class_name"]) as any,
    hyd = percent(values[I + "hydrogen_fuel"]),
    qt = percent(values[I + "quantum_fuel"]);
  const left = data.fuelEstimate.hydrogenMinutes,
    usual = data.fuelEstimate.hydrogen ?? hydrogenLeft(values, data.shipSpecs, null),
    range = data.fuelEstimate.range ?? quantumRange(values, data.shipSpecs, null);
  const records = recordsAt("weapons.weapons.", values),
    groups = groupWeapons(records, data.itemNames) as any[],
    guns = groups
      .flatMap((g) =>
        g.weapons.map((w: any) => ({
          index: w.index,
          label: String(g.name?.model ?? g.label),
          size: g.name?.size ?? /S(\d+)/.exec(w.raw)?.[0] ?? "",
          used: records[w.index]?.contained_in_preset !== false,
          power: records[w.index]?.is_powered !== false,
          ready: records[w.index]?.ready_to_fire === true
        }))
      )
      .sort((a, b) => a.index - b.index)
      .map((g, i) => ({
        ...g,
        n: i + 1,
        short: g.label.replace(/^\S+-\d+\w*\s/, "").split(" ")[0],
        word: !g.power ? "NO PWR" : !g.used ? "OFF" : g.ready ? "RDY" : "WAIT",
        state: (!g.power ? "bad" : !g.used ? "off" : g.ready ? "ok" : "warn") as State
      }));
  const cm = recordsAt("weapons.countermeasures.", values),
    place = locationView(values as never),
    travel = quantumView(values),
    togo = jumpLeft(values as never),
    focus = missionFocus(data.missions),
    m = focus.focus,
    gear = deploymentPhase(values["vehicle.state.flight.state.gear"]),
    vtol = deploymentPhase(values["vehicle.state.flight.state.vtol"]),
    moment = nowMoment(values as never);
  const lamps = SYSTEM_INDICATORS.map(({ code, label, path }) => {
    const raw = shipLight(values, path),
      t = annunciatorTone(raw as never);
    return {
      code: code as string,
      label: label as string,
      state: (t === "critical" ? "bad" : t === "warning" ? "warn" : t === "nominal" ? "ok" : "off") as State,
      flash: annunciatorFlashing(raw as never)
    };
  });
  return {
    speed,
    speedText: whole(n("speed")),
    top: speedScale(mode, speed, specs ? { boost: specs.boost ?? null, max: specs.max ?? null } : null),
    mode: modeLabel(mode),
    heading,
    headingText: heading === null ? "---" : headingText(heading),
    ticks: (span: number) => headingTicks(heading, span),
    ground: n("radar_altitude"),
    altitude: n("altitude"),
    vertical: n("vertical_speed_indicator") ?? 0,
    g: n("g_meter.current") ?? 0,
    gMax: n("g_meter.max") ?? 9,
    boost: percent(values[I + "boost.reserves"]) ?? 0,
    boosting: values[I + "boost.engaged"] === true,
    air: n("atmospheric_density"),
    hyd,
    qt,
    hydText: left !== null ? formatMinutes(left) : usual ? hydrogenText(usual) : "--",
    range: range ? gmText(range.now) : "--",
    rangeFull: range ? gmText(range.full) : null,
    hull: percent(values["vehicle.state.health"]),
    shield: shieldPercent(values["vehicle.state.shields.level"]),
    sides: shieldSides(values as never),
    weak: weakestSide(values as never),
    lamps,
    lamp: (code: string) => lamps.find((l) => l.code === code)!,
    power: POWER.map(([k, short, label]) => ({ short, label, on: values[P + k] === undefined ? null : values[P + k] === true })),
    aids: [
      ["CPLD", "COUPLED", on("ifcs_coupled.enabled")],
      ["CRUZ", "CRUISE", on("ifcs_cruise_mode.enabled")],
      ["LIM", "SPEED LIMIT", on("ifcs_speed_limiter.enabled")],
      ["GSAF", "G-SAFE", on("ifcs_g_safe.enabled")],
      ["ESP", "AIM HELP", on("ifcs_esp.enabled")],
      ["PROX", "PROXIMITY", on("ifcs_proximity_assist.enabled")],
      ["GRAV", "GRAVITY COMP.", on("ifcs_gravity_compensation.enabled")]
    ] as [string, string, boolean][],
    guns,
    group: String(values["weapons.preset_name"] ?? "").toUpperCase() || "NO GROUP",
    ready: guns.filter((g) => g.used && g.ready).length,
    used: guns.filter((g) => g.used).length,
    decoy: countermeasureAmount(cm, "COUNTERMEASURE_TYPE_DECOY"),
    noise: countermeasureAmount(cm, "COUNTERMEASURE_TYPE_NOISE"),
    gimbal: values["weapons.settings.gimbals_locked"] !== true,
    sights: HUD_SETTINGS.map((s) => ({ short: s.short, on: values[s.path] === true })),
    gear,
    vtol,
    landed: values["vehicle.state.flight.state.is_landed"] === true,
    open: values["vehicle.state.doors.open_state"] === "DOOR_OPEN_STATE_OPEN",
    locked: values["vehicle.state.doors.lock_state"] === "DOOR_LOCK_STATE_LOCKED",
    lights: values["vehicle.state.lights_enabled"] === true,
    moment: momentLabel(moment, values as never),
    danger: moment === "combat" || moment === "fault",
    place: place?.place ?? null,
    around: place?.around ?? [],
    crime: place?.crimeStat ?? null,
    armistice: place?.armistice ?? false,
    travel,
    to: travel?.destination ?? null,
    eta: togo.eta === null ? null : clockText(togo.eta),
    far: distanceText(togo.metres),
    trail: data.here?.place ?? [],
    goal: data.here?.jump?.to ?? null,
    mission: m
      ? {
          title: missionTitle(m),
          steps: m.objectives.length ? m.objectives : m.objective ? [{ text: m.objective, state: "active" }] : [],
          left: timeLeft(m.endsAt, Date.now()),
          others: focus.others.length,
          also: focus.others.map((o) => missionTitle(o))
        }
      : null,
    heart: num(values["actor.vitals.heart_rate"]),
    body: num(values["actor.vitals.body_temperature.current"]),
    vitals: [
      ["HEALTH", share("health")],
      ["OXYGEN", share("oxygen")],
      ["FOOD", share("hunger")],
      ["WATER", share("thirst")]
    ] as [string, number | null][],
    out: num(values["actor.environment.external_temperature"]),
    press: num(values["actor.vitals.pressure"]),
    grav: num(values["actor.vitals.gravity"]),
    rad: num(values["actor.environment.ambient_radiation_rate"]),
    breathe: values["actor.environment.breathable_atmosphere"] as boolean | undefined,
    money: balanceText(values["actor.state.uec_balance"]),
    cls: typeof values["vehicle.state.class_name"] === "string" ? (values["vehicle.state.class_name"] as string) : null,
    down: gear === "deployed",
    ship: (nameOfShip(data.itemNames, values) ?? "SHIP").toUpperCase(),
    top_view: shipImageUrl(values["vehicle.state.class_name"], data.shipImages, data.shipImagesCleared),
    scm: specs?.scm ?? null,
    max: specs?.max ?? null,
    whole
  };
}
export type Model = ReturnType<typeof read>;
