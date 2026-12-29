<script lang="ts" module>
  import { Travels } from "../whereabouts";

  /** Where the player left from, for the line of the jump: kept while the instrument is not on screen. */
  const travels = new Travels();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import type { CardData, InstrumentName } from "../cards";
  import type { CockpitButton } from "../cockpit";
  import { percent } from "../dashboard";
  import { USUAL_NUMBERS, type NumberName } from "../dashboards";
  import { balanceText, headingText, headingTicks, modeLabel, num, speedScale } from "../instruments";
  import { locationView } from "../location";
  import { durationText, sessionMs } from "../logbook";
  import MapPanel from "../MapPanel.svelte";
  import Mfd from "../mfd/Mfd.svelte";
  import { missionFocus, missionTitle, timeLeft } from "../missions";
  import { clockText, jumpLeft, shieldSides } from "../now";
  import { distanceText, quantumView } from "../quantum";
  import { roleLine, specsFor } from "../shipSpecs";
  import { textScale } from "../textSize";
  import { levelTone, shieldPercent } from "../visuals";
  import { nameOfShip } from "./shipName";
  import BodyFigure from "../visuals/BodyFigure.svelte";
  import { clock } from "./clock.svelte";
  import Energy from "./Energy.svelte";
  import GTrace from "./GTrace.svelte";
  import Planet from "./Planet.svelte";
  import Rack from "./Rack.svelte";
  import Shell from "./Shell.svelte";
  import SystemsStrip from "./SystemsStrip.svelte";
  import Tactical from "./Tactical.svelte";
  import Warnings from "./Warnings.svelte";
  import { groupWeapons, recordsAt } from "../weapons";
  import { worldAt } from "./worldAt";

  /** One instrument of a dashboard (INSTRUMENTS in cards.ts), filling its place. It only shows. */
  let { button, card, values, data }: { button: CockpitButton; card: InstrumentName; values: Record<string, unknown>; data: CardData } = $props();

  const what = $derived(card.slice("dash-".length));
  const glass = $derived(button.piece?.glass !== false);

  // --- its size ---
  /** The room each needs to read well, in pixels: with less, the whole instrument shrinks. */
  const NEEDS: Readonly<Record<string, readonly [number, number]>> = {
    tactical: [600, 600],
    ring: [420, 440],
    numbers: [900, 100],
    strip: [1100, 62],
    guns: [320, 330],
    g: [300, 200],
    energy: [300, 210],
    mission: [300, 170],
    sides: [280, 160],
    warnings: [320, 190],
    vitals: [270, 130],
    air: [320, 190],
    route: [310, 240],
    money: [270, 90],
    title: [460, 200],
    place: [380, 150],
    heading: [380, 70],
    speed: [260, 150],
    ground: [240, 150],
    vsi: [170, 260],
    clock: [330, 130],
    body: [160, 330]
  };
  const TEXT = { small: 0.82, normal: 1, large: 1.2, huge: 1.45 } as const;
  let width = $state(0);
  let height = $state(0);
  /** The rows of numbers and of systems go on several lines in a box that is not a long strip: how many in each. */
  const across = $derived.by(() => {
    const shape = height ? width / height : 99;
    if (what === "numbers") return shape >= 5 ? 0 : shape >= 1.2 ? 3 : 2;
    return what !== "strip" || shape >= 8 ? 0 : shape >= 2 ? 5 : 2;
  });
  const zoom = $derived.by(() => {
    const lines = Math.ceil((what === "strip" ? 10 : numbers.length) / (across || 1));
    const need = across ? [across * (what === "strip" ? 104 : 112), lines * 70] : what === "clock" ? NEEDS.clock.map((side) => side * $textScale) : NEEDS[what];
    const fits = width && height && need ? Math.max(0.12, Math.min(1, width / need[0], height / need[1])) : 1;
    return TEXT[button.style.textSize] * fits;
  });
  /** What a long mission, many guns or large letters (TEXT SIZE) take back: the instrument shrinks until all of it holds in its place. */
  let held = $state(1);
  let inner = $state<HTMLElement>();
  let lettersReady = $state(false);
  void document.fonts.ready.then(() => (lettersReady = true));
  /** Drawings hold by themselves; in the others, the lines may be too many, and in some the figures too long. */
  const HOLDS: Readonly<Record<string, "lines" | "both">> = {
    mission: "lines", guns: "lines", energy: "lines", warnings: "lines", sides: "lines", g: "lines", route: "lines",
    speed: "both", vitals: "both", air: "both", money: "both", ground: "both", numbers: "both", strip: "both"
  };
  /** What changes the room it takes, and nothing else: it is measured only then. */
  const filled = $derived.by(() => {
    if (what === "mission") return [mission?.id, mission?.title, others.length, ...steps.map((step) => step.text)].join();
    if (what === "guns") return groupWeapons(recordsAt("weapons.weapons.", values), data.itemNames).map((group) => group.label).join();
    if (what === "ground") return whole(read("radar_altitude")).length;
    if (what === "money") return session.map(([, text]) => text.length).join();
    if (what === "numbers") return numbers.map((one) => one.text.length).join();
    return what === "energy" ? data.fuelEstimate.hydrogenMinutes === null : 0;
  });
  $effect(() => {
    void [filled, lettersReady, $textScale, across];
    const [node, base, how] = [inner, zoom, HOLDS[what]];
    if (!node || !width || !height) return;
    let share = 1;
    if (how) {
      const boxes = [node, ...node.querySelectorAll<HTMLElement>(":scope > *, :scope > .shell > div, .nums > div, .sysband > * > *")];
      const room = () => Math.min(...boxes.map((box) => Math.min(box.clientHeight / (box.scrollHeight - 1), how === "both" ? box.clientWidth / (box.scrollWidth - 1) : 1)));
      for (let tries = 0; tries < 14 && share > 0.5; tries++) {
        node.style.setProperty("zoom", String(base * share));
        const fits = room();
        if (fits >= 1) break;
        // Smaller letters need fewer lines: a step at a time.
        share *= Math.max(0.93, Math.min(0.98, fits));
      }
    }
    untrack(() => (held = share));
  });
  /** A long name gets smaller rather than cut. */
  const nameSize = (name: string, rem: number) => `font-size:${width ? `min(${rem}rem, ${(width / zoom / (Math.max(4, name.length) * 0.56)).toFixed(1)}px)` : `${rem}rem`}`;
  /** The colours the player gave it (STYLE). */
  const colours = $derived.by(() => {
    const { accent, backlight } = button.style;
    const own = accent ? `--accent:${accent};--accent-bright:color-mix(in srgb, ${accent} 80%, #fff);` : "";
    return `${own}${backlight ? `--signal:${backlight};` : ""}`;
  });

  // --- what the game says; "—" for what it does not ---
  const read = (name: string) => num(values[`vehicle.state.flight.instruments.${name}`]);
  const share = (name: string) => percent(values[`vehicle.state.flight.instruments.${name}`]);
  const whole = (value: number | null) => (value === null ? "—" : Math.round(value).toLocaleString("en-US"));
  const fixed = (value: number | null, digits: number) => (value === null ? "—" : value.toFixed(digits));
  const speed = $derived(read("speed"));
  const mode = $derived(values["vehicle.state.master_mode.mode"]);
  const specs = $derived(specsFor(data.shipSpecs, values["vehicle.state.class_name"]));
  const top = $derived(speedScale(mode, speed, specs));
  const vertical = $derived(read("vertical_speed_indicator"));
  const heading = $derived(read("heading"));
  const coupled = $derived(values["vehicle.state.flight.settings.ifcs_coupled.enabled"]);
  const place = $derived(locationView(values));
  const hull = $derived(percent(values["vehicle.state.health"]));
  const heart = $derived(num(values["actor.vitals.heart_rate"]));
  const temperature = $derived(num(values["actor.environment.external_temperature"]));
  const air = $derived(values["actor.environment.breathable_atmosphere"]);
  const ship = $derived(nameOfShip(data.itemNames, values) ?? "NO SHIP");

  const vital = (name: string) => {
    const [current, most] = [num(values[`actor.vitals.${name}.current`]), num(values[`actor.vitals.${name}.max`])];
    return current === null || !most ? null : (100 * current) / most;
  };
  const vitals = $derived([
    { name: "HEALTH", level: vital("health") },
    { name: "OXYGEN", level: vital("oxygen") },
    { name: "FOOD", level: vital("hunger") },
    { name: "WATER", level: vital("thirst") }
  ]);
  const outside = $derived([
    ["RADIATION", fixed(num(values["actor.environment.ambient_radiation_rate"]), 2)],
    ["PRESSURE", fixed(num(values["actor.vitals.pressure"]), 2)],
    ["GRAVITY", fixed(num(values["actor.vitals.gravity"]), 2)],
    ["SUIT", `${fixed(num(values["actor.vitals.body_temperature.current"]), 1)}°`]
  ]);

  const { focus: mission, others } = $derived(missionFocus(data.missions));
  /** Its steps; the older missions say only one. */
  const steps = $derived(mission?.objectives.length ? mission.objectives : mission?.objective ? [{ text: mission.objective, state: "active" }] : []);

  // --- the row of numbers ---
  type Reading = { text: string; unit: string; part: number | null; tone?: "good" | "bad" | "" };
  const NUMBER: Readonly<Record<NumberName, () => Reading>> = {
    SPEED: () => ({ text: whole(speed), unit: "m/s", part: speed === null ? null : (speed / top) * 100 }),
    GROUND: () => ({ text: whole(read("radar_altitude")), unit: "m", part: (read("radar_altitude") ?? 0) / 5 }),
    "G-FORCE": () => {
      const g = read("g_meter.current");
      const part = g === null ? null : (g / (read("g_meter.max") || 12)) * 100;
      return { text: fixed(g, 1), unit: "g", part, tone: (part ?? 0) > 80 ? "bad" : "" };
    },
    BOOST: () => ({ text: whole(share("boost.reserves")), unit: "%", part: share("boost.reserves") }),
    HYDROGEN: () => ({ text: whole(share("hydrogen_fuel")), unit: "%", part: share("hydrogen_fuel") }),
    QUANTUM: () => ({ text: whole(share("quantum_fuel")), unit: "%", part: share("quantum_fuel"), tone: "good" }),
    SHIELDS: () => {
      const level = shieldPercent(values["vehicle.state.shields.level"]);
      return { text: whole(level), unit: "%", part: level, tone: "good" };
    },
    HULL: () => ({ text: whole(hull), unit: "%", part: hull, tone: (hull ?? 100) < 30 ? "bad" : "" }),
    HEART: () => ({ text: whole(heart), unit: "bpm", part: (heart ?? 0) / 1.8 })
  };
  const numbers = $derived((button.piece?.numbers ?? USUAL_NUMBERS).map((name) => ({ name, ...NUMBER[name]() })));

  // --- the jump: from here to there, and how far along ---
  const travel = $derived(quantumView(values));
  const left = $derived(jumpLeft(values));
  const route = $derived.by(() => {
    if (what !== "route") return null;
    const now = clock.now;
    const me = { id: "me", card: { ...data.here, name: "You" }, seen: now };
    const known = data.sample ? new Travels() : travels;
    known.follow([me]);
    const { from, to, done } = known.traveller(me, now, "");
    const goal = travel?.destination ?? to ?? null;
    return { from: worldAt(from), start: from.at(-1) ?? "—", to: goal ? worldAt([goal]) : null, goal: goal ?? "NO JUMP", done: Math.max(3, Math.min(97, (done ?? 0) * 100)) };
  });

  const session = $derived([
    ["aUEC", balanceText(values["actor.state.uec_balance"]) ?? "—"],
    ["PLAYED", data.session ? durationText(sessionMs(data.session)) : "—"],
    ["JUMPS", data.session ? String(data.session.quantum) : "—"]
  ]);
</script>

{#snippet globe(name: string | null, label: string)}
  <figure>
    <div class="globe">{#if name}<Planet {name} size={150} />{/if}</div>
    <figcaption>{label.toUpperCase()}</figcaption>
  </figure>
{/snippet}

{#if what.startsWith("jet-") || what.startsWith("sc-")}
  <Mfd {button} {card} {values} {data} />
{:else}
  <div class="instrument" bind:clientWidth={width} bind:clientHeight={height}>
    <div class="in" bind:this={inner} style={`${colours}${zoom * held === 1 ? "" : `zoom:${zoom * held}`}`}>
      {#if what === "tactical"}
        <Tactical {values} shipImages={data.shipImages} cleared={data.shipImagesCleared} names={data.itemNames} {specs} />
      {:else if what === "ring"}
        <Tactical {values} shipImages={data.shipImages} cleared={data.shipImagesCleared} names={data.itemNames} {specs} bare />
      {:else if what === "place"}
        <div class="place">
          <small>{place?.around.join("  ›  ") ?? ""}</small>
          <h1 style={nameSize(place?.place ?? "—", 3.6)}>{place?.place ?? "—"}</h1>
          <p>
            {#if typeof air === "boolean"}<span class:good={air} class:bad={!air}>{air ? "BREATHABLE" : "NO AIR"}</span>{/if}
            {#if temperature !== null}<span>{temperature.toFixed(0)} °C</span>{/if}
            {#if place && place.crimeStat !== null}<span>CRIMESTAT {place.crimeStat}</span>{/if}
            {#if place?.armistice}<span class="good">ARMISTICE</span>{/if}
          </p>
        </div>
      {:else if what === "title"}
        <div class="title">
          <small>{String(values["vehicle.state.manufacturer"] ?? "")}</small>
          <h1 style={nameSize(ship ?? "", 4.6)}>{ship}</h1>
          <p>{roleLine(specs) ?? ""}</p>
          {#if specs}
            <dl>
              <div><dt>LENGTH</dt><dd>{specs.size ? `${Math.round(specs.size[0])} m` : "—"}</dd></div>
              <div><dt>CREW</dt><dd>{specs.crew ?? "—"}</dd></div>
              <div><dt>SCM</dt><dd>{specs.scm ?? "—"} m/s</dd></div>
              <div><dt>TOP SPEED</dt><dd>{specs.max ?? "—"} m/s</dd></div>
            </dl>
          {/if}
        </div>
      {:else if what === "heading"}
        <div class="tape">
          <b>{heading === null ? "—" : headingText(heading)}<u>°</u></b>
          <div>
            {#each headingTicks(heading, 75) as tick (tick.bearing)}
              <i class:major={tick.major} style={`left:${50 + (tick.offset / 75) * 50}%`}>
                {#if tick.label}<em class:card={/^[NESW]+$/.test(tick.label)}>{tick.label}</em>{/if}
              </i>
            {/each}
            <s></s>
          </div>
        </div>
      {:else if what === "speed"}
        <div class="big">
          <header>
            SPEED <span class="chip">{modeLabel(mode)}</span>
            {#if typeof coupled === "boolean"}<span class={coupled ? "chip good" : "chip warn"}>{coupled ? "COUPLED" : "DECOUPLED"}</span>{/if}
          </header>
          <strong>{whole(speed)}<small>m/s</small></strong>
          <div class="line">
            <b style={`width:${Math.min(100, ((speed ?? 0) / top) * 100)}%`}></b>
            {#each [0, 25, 50, 75, 100] as part (part)}<i style={`left:${part}%`}><em>{Math.round((top * part) / 100)}</em></i>{/each}
          </div>
        </div>
      {:else if what === "ground"}
        <div class="big">
          <header>ABOVE THE GROUND</header>
          <strong>{whole(read("radar_altitude"))}<small>m</small></strong>
          <footer>
            {#if vertical !== null}
              <span class={vertical < -10 ? "bad" : vertical < 0 ? "good" : ""}>{vertical < 0 ? "▼" : "▲"} {Math.abs(vertical).toFixed(1)} m/s</span>
            {/if}
            <span>ALTITUDE <b>{whole(read("altitude"))} m</b></span>
          </footer>
        </div>
      {:else if what === "mission"}
        <Shell title="MISSION" {glass} note={mission ? (timeLeft(mission.endsAt, clock.now) ?? "") : ""} tone="warn">
          {#if mission}
            <div class="mis">
              <h3>{missionTitle(mission)}</h3>
              <ol>
                {#each steps as step, i (i)}<li class={step.state}><i></i>{step.text}</li>{/each}
              </ol>
              {#if others.length}<small>+ {others.length} OTHER{others.length > 1 ? "S" : ""}</small>{/if}
            </div>
          {:else}
            <p class="none">No active mission</p>
          {/if}
        </Shell>
      {:else if what === "energy"}
        <Shell title="FUEL" {glass}><Energy {values} estimate={data.fuelEstimate} /></Shell>
      {:else if what === "g"}
        <Shell title="G-FORCE" {glass}><GTrace {values} /></Shell>
      {:else if what === "guns"}
        <Shell title="WEAPONS" {glass}><Rack {values} names={data.itemNames} /></Shell>
      {:else if what === "warnings"}
        <Shell {glass}><Warnings {values} /></Shell>
      {:else if what === "strip"}
        <div class="sysband" class:glass><SystemsStrip {values} {across} /></div>
      {:else if what === "vitals"}
        <Shell title="PILOT" {glass} note={heart === null ? "" : `${Math.round(heart)} BPM`}>
          <div class="vit">
            {#each vitals as { name, level } (name)}
              <div class:low={level !== null && level < 30}>
                <span>{name}</span><strong>{whole(level)}<small>%</small></strong><i><b style={`width:${level ?? 0}%`}></b></i>
              </div>
            {/each}
          </div>
        </Shell>
      {:else if what === "body"}
        <div class="body"><BodyFigure tone="good" floor={false} /><i></i></div>
      {:else if what === "air"}
        <Shell title="OUTSIDE" {glass} note={typeof air !== "boolean" ? "" : air ? "BREATHABLE" : "NO AIR: KEEP YOUR HELMET"} tone={air ? "good" : "bad"}>
          <div class="air">
            <div class="temp">
              <strong>{whole(temperature)}<small>°C</small></strong>
              <i>{#if temperature !== null}<s style={`left:${Math.max(1, Math.min(99, ((temperature + 150) / 300) * 100))}%`}></s>{/if}</i>
            </div>
            <dl>
              {#each outside as [name, text] (name)}<div><dt>{name}</dt><dd>{text}</dd></div>{/each}
            </dl>
          </div>
        </Shell>
      {:else if what === "route" && route}
        <Shell title={travel?.phase === "traveling" ? "IN QUANTUM" : "ROUTE"} {glass} note={left.eta === null ? "" : "ARRIVAL IN"}>
          <div class="route">
            <strong class="eta">{left.eta === null ? "—" : clockText(left.eta)}</strong>
            <div class="way">
              {@render globe(route.from, route.start)}
              <div>
                <i>{#if travel?.phase === "traveling"}<b style={`width:${route.done}%`}></b><s style={`left:${route.done}%`}></s>{/if}</i>
                <span>{distanceText(left.metres) ? `${distanceText(left.metres)} LEFT` : ""}</span>
              </div>
              {@render globe(route.to, route.goal)}
            </div>
          </div>
        </Shell>
      {:else if what === "money"}
        <Shell title="THIS SESSION" {glass}>
          <dl class="money">
            {#each session as [name, text] (name)}<div><dt>{name}</dt><dd>{text}</dd></div>{/each}
          </dl>
        </Shell>
      {:else if what === "numbers"}
        <div class="nums" class:glass class:lines={across > 0} style={across ? `--across:${across}` : ""}>
          {#each numbers as one (one.name)}
            <div class={one.tone}>
              <span>{one.name}</span><strong>{one.text}<small>{one.unit}</small></strong>
              <i><b style={`width:${Math.max(0, Math.min(100, one.part ?? 0))}%`}></b></i>
            </div>
          {/each}
        </div>
      {:else if what === "sides"}
        <Shell title="SHIELDS" {glass} note={`HULL ${whole(hull)}%`}>
          <div class="sides">
            {#each shieldSides(values) as side (side.name)}
              {@const tone = levelTone(side.level)}
              <span>{side.name}</span>
              <i class={tone}>{#each Array(32) as _, k (k)}<b class:on={(k + 0.5) / 32 <= (side.level ?? 0) / 100}></b>{/each}</i>
              <strong class={tone}>{whole(side.level)}</strong>
            {/each}
          </div>
        </Shell>
      {:else if what === "vsi"}
        <div class="vsi">
          <header>VERTICAL</header>
          <div>
            <i></i>
            <b class:bad={(vertical ?? 0) < -10} style={`top:${50 - Math.max(-48, Math.min(48, (vertical ?? 0) * 4))}%`}>
              <strong>{(vertical ?? 0) > 0 ? "+" : ""}{fixed(vertical, 1)}</strong><small>m/s</small>
            </b>
            {#each [10, 5, 0, -5, -10] as mark (mark)}<em style={`top:${50 - mark * 4}%`}>{mark}</em>{/each}
          </div>
        </div>
      {:else if what === "clock"}
        <div class="clock"><strong>{clock.text}</strong></div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .instrument {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding: 5px;
    text-align: left;
  }
  .in {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
  }
  .in > :global(*) {
    box-sizing: border-box;
  }
  .vsi {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: 8px;
  }
  .vsi header {
    color: var(--accent-bright);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.12em;
  }
  .vsi > div {
    position: relative;
    flex: 1;
    margin-left: 2.125rem;
  }
  .vsi i {
    position: absolute;
    inset: 0 auto 0 0;
    width: 10px;
    border-left: 1px solid var(--text);
    background: repeating-linear-gradient(180deg, color-mix(in srgb, var(--text) 60%, transparent) 0 1px, transparent 1px 4%);
  }
  .vsi em {
    position: absolute;
    left: -2.125rem;
    width: 1.625rem;
    color: var(--muted);
    font: 600 0.72rem/1 var(--font-mono);
    font-style: normal;
    text-align: right;
    transform: translateY(-50%);
  }
  .vsi b {
    position: absolute;
    left: 12px;
    display: flex;
    align-items: baseline;
    gap: 5px;
    padding: 4px 9px 4px 16px;
    background: var(--accent-bright);
    clip-path: polygon(0 50%, 10px 0, 100% 0, 100% 100%, 10px 100%);
    color: var(--panel-deep);
    transform: translateY(-50%);
  }
  .vsi strong {
    font: 700 1.5rem/1 var(--font-ui);
  }
  .vsi b.bad {
    background: var(--error);
    color: #fff !important;
  }
  .vsi b small {
    font: 700 0.7rem var(--font-ui);
  }
  .clock strong {
    font-size: 7rem;
    color: var(--text);
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    letter-spacing: -0.03em;
    line-height: 0.85;
    text-shadow: 0 3px 30px #000a;
  }
  h1,
  h3,
  p,
  dl,
  ol,
  figure {
    margin: 0;
    padding: 0;
  }
  small {
    font-size: 0.5em;
  }
  .good {
    color: var(--signal) !important;
  }
  .warn {
    color: var(--warning) !important;
  }
  .bad {
    color: var(--error) !important;
  }
  .fullmap {
    width: 100%;
    height: 100%;
  }
  .place,
  .title {
    text-shadow: 0 2px 18px #000c;
  }
  .place > small,
  .title > small {
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
  h1 {
    color: var(--text);
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    letter-spacing: -0.005em;
    line-height: 1.02;
    white-space: nowrap;
  }
  .place p {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
  }
  .place p span {
    padding: 3px 9px;
    border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
    border-radius: 2px;
    background: #0006;
    color: var(--text);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
  }
  .title p {
    margin: 6px 0 16px;
    color: var(--text);
    font: 600 1rem var(--font-ui);
    opacity: 0.85;
  }
  .title dl {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 0;
  }
  .title dl div {
    padding: 0 20px;
    border-left: 1px solid color-mix(in srgb, var(--accent-bright) 45%, transparent);
  }
  .title dl div:first-child {
    padding-left: 0;
    border: 0;
  }
  dt {
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.09em;
  }
  dd {
    margin: 3px 0 0;
    color: var(--text);
    font: 700 1.15rem/1 var(--font-ui);
    white-space: nowrap;
  }
  .tape {
    display: grid;
    justify-items: center;
    gap: 5px;
  }
  .tape > b {
    color: var(--text);
    font: 700 1.5rem/1 var(--font-ui);
  }
  .tape u {
    color: var(--accent);
    text-decoration: none;
  }
  .tape > div {
    position: relative;
    width: 100%;
    height: 38px;
    border-top: 1px solid color-mix(in srgb, var(--text) 40%, transparent);
    mask: linear-gradient(90deg, transparent, #000 22%, #000 78%, transparent);
  }
  .tape i {
    position: absolute;
    top: 0;
    width: 1px;
    height: 7px;
    background: color-mix(in srgb, var(--text) 55%, transparent);
  }
  .tape i.major {
    height: 12px;
    background: var(--text);
  }
  .tape em {
    position: absolute;
    top: 17px;
    color: var(--muted);
    font: 600 0.78rem/1 var(--font-ui);
    font-style: normal;
    transform: translateX(-50%);
  }
  .tape .card {
    color: var(--accent-bright);
    font-weight: 700;
    font-size: 0.95rem;
  }
  .tape s {
    position: absolute;
    top: 0;
    left: 50%;
    border: 6px solid transparent;
    border-top-color: var(--accent-bright);
    transform: translateX(-50%);
  }
  .big {
    display: flex;
    height: 100%;
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    text-shadow: 0 2px 14px #000b;
  }
  .big header {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--accent-bright);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.12em;
  }
  .chip {
    padding: 1px 6px;
    border: 1px solid currentColor;
    border-radius: 2px;
    color: var(--text);
    font-size: 0.58rem;
    letter-spacing: 0.05em;
  }
  .big strong {
    font-size: 5.4rem;
    color: var(--text);
    font-family: var(--font-ui);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 0.86;
  }
  .big strong small {
    margin-left: 8px;
    color: var(--muted);
    font-size: 1.1rem;
  }
  .line {
    position: relative;
    height: 4px;
    margin: 6px 0 1.125rem;
    background: color-mix(in srgb, var(--text) 20%, transparent);
  }
  .line b {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 40%, transparent), var(--accent-bright));
    box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .line i {
    position: absolute;
    top: 0;
    width: 1px;
    height: 9px;
    background: color-mix(in srgb, var(--text) 45%, transparent);
  }
  .line em {
    position: absolute;
    top: 12px;
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    font-style: normal;
    transform: translateX(-50%);
  }
  /** The last one stays inside: past the end, a list cuts it. */
  .line i:last-child em {
    transform: translateX(-100%);
  }
  .big footer {
    display: flex;
    gap: 18px;
    margin-top: 4px;
    color: var(--muted);
    font: 600 0.8rem var(--font-ui);
  }
  .big footer b {
    color: var(--text);
  }
  .mis {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: 9px;
  }
  .mis h3 {
    color: var(--text);
    font: 700 1.16rem/1.15 var(--font-ui);
  }
  .mis ol {
    display: grid;
    gap: 0;
    list-style: none;
  }
  .mis li {
    position: relative;
    padding: 4px 0 4px 20px;
    color: var(--text);
    font: 600 0.92rem/1.25 var(--font-ui);
  }
  .mis li i {
    position: absolute;
    top: 8px;
    left: 2px;
    width: 9px;
    height: 9px;
    border: 1.5px solid var(--accent-bright);
    transform: rotate(45deg);
  }
  .mis li:not(:last-child)::after {
    content: "";
    position: absolute;
    top: 21px;
    bottom: -6px;
    left: 7px;
    width: 1px;
    background: var(--edge);
  }
  .mis .completed {
    color: var(--muted);
  }
  .mis .completed i {
    border-color: var(--signal);
    background: var(--signal);
  }
  .none {
    color: var(--muted);
    font: 600 0.92rem var(--font-ui);
  }
  .mis > small {
    margin-top: auto;
    color: var(--muted);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }
  .sysband {
    width: 100%;
    height: 100%;
  }
  .sysband.glass,
  .nums.lines {
    grid-auto-flow: row;
    grid-template-columns: repeat(var(--across), minmax(0, 1fr));
  }
  .nums.glass {
    border: 1px solid color-mix(in srgb, var(--accent-bright) 20%, transparent);
    border-radius: calc(5px * var(--round));
    background: linear-gradient(color-mix(in srgb, var(--panel) 80%, transparent), color-mix(in srgb, var(--panel-deep) 86%, transparent));
  }
  .vit {
    display: grid;
    height: 100%;
    grid-template-columns: 1fr 1fr;
    align-content: space-evenly;
    gap: 10px 18px;
  }
  .vit > div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 5px;
  }
  .vit span,
  .nums span,
  .sides span {
    color: var(--muted);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }
  .vit strong {
    color: var(--text);
    font: 700 1.25rem/1 var(--font-ui);
  }
  .vit small,
  .nums small {
    margin-left: 2px;
    color: var(--muted);
  }
  .vit i,
  .nums i {
    height: 3px;
    grid-column: 1 / -1;
    background: color-mix(in srgb, var(--text) 16%, transparent);
  }
  .vit b,
  .nums b {
    display: block;
    height: 100%;
    background: var(--signal);
  }
  .low strong {
    color: var(--warning);
  }
  .low b {
    background: var(--warning);
  }
  .body {
    position: relative;
    display: grid;
    height: 100%;
    place-items: center;
  }
  .body > i {
    position: absolute;
    bottom: 1%;
    width: 70%;
    height: 8%;
    border: 1px solid color-mix(in srgb, var(--accent-bright) 45%, transparent);
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 40%, transparent), transparent);
  }
  .body :global(svg) {
    position: relative;
    z-index: 1;
  }
  .body :global(g g) {
    fill: var(--accent-bright);
    stroke: var(--accent-bright);
  }
  .body :global(polygon) {
    fill-opacity: 0.13;
    stroke-width: 1.1;
  }
  .air {
    display: grid;
    height: 100%;
    align-content: space-evenly;
    gap: 10px;
  }
  .temp {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 16px;
  }
  .temp strong {
    color: var(--text);
    font: 700 2.3rem/1 var(--font-ui);
  }
  .temp small {
    margin-left: 3px;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .temp i {
    position: relative;
    height: 5px;
    background: linear-gradient(90deg, #4c8fe0, #54606b 38%, #6fa07c 50%, #6b6054 64%, #dd7a45);
  }
  .temp s {
    position: absolute;
    top: -5px;
    width: 3px;
    height: 15px;
    background: var(--text);
  }
  .air dl {
    display: grid;
    grid-template-columns: repeat(4, auto);
    justify-content: space-between;
  }
  .air dd {
    font-size: 1.05rem;
  }
  .route {
    display: grid;
    height: 100%;
    align-content: space-evenly;
    gap: 8px;
  }
  .eta {
    color: var(--text);
    font: 700 3.6rem/0.9 var(--font-ui);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .way {
    display: grid;
    grid-template-columns: 74px 1fr 74px;
    align-items: center;
    gap: 10px;
  }
  figure {
    display: grid;
    justify-items: center;
    gap: 2px;
  }
  .globe {
    width: 74px;
    height: 74px;
  }
  figcaption {
    color: var(--text);
    font: 700 0.66rem var(--font-mono);
  }
  .way > div {
    display: grid;
    gap: 10px;
    justify-items: center;
    margin-bottom: 14px;
  }
  .way i {
    position: relative;
    width: 100%;
    height: 2px;
    background: repeating-linear-gradient(90deg, var(--muted) 0 4px, transparent 4px 9px);
  }
  .way b {
    display: block;
    height: 100%;
    background: var(--signal);
    box-shadow: 0 0 10px var(--signal);
  }
  .way s {
    position: absolute;
    top: -5px;
    border: 6px solid transparent;
    border-left: 11px solid var(--signal);
  }
  .way span {
    color: var(--signal);
    font: 700 0.8rem var(--font-ui);
  }
  .money {
    display: flex;
    justify-content: space-between;
    align-items: end;
    height: 100%;
  }
  .money dd {
    font-size: 1.35rem;
  }
  .nums {
    display: grid;
    width: 100%;
    height: 100%;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    align-items: center;
  }
  .nums > div {
    display: grid;
    gap: 8px;
    padding: 0 20px;
    border-right: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
  }
  .nums > div:last-child {
    border: 0;
  }
  .nums strong {
    color: var(--text);
    font: 700 2.1rem/0.9 var(--font-ui);
    font-variant-numeric: tabular-nums;
  }
  .nums b {
    background: var(--accent-bright);
  }
  .nums .good b {
    background: var(--signal);
  }
  .nums .good,
  .nums .bad {
    color: inherit !important;
  }
  .nums .bad strong {
    color: var(--error);
  }
  .nums .bad b {
    background: var(--error);
  }
  .sides {
    display: grid;
    height: 100%;
    grid-template-columns: auto 1fr auto;
    align-content: space-evenly;
    align-items: center;
    gap: 6px 12px;
  }
  .sides i {
    --c: var(--signal);
    display: grid;
    height: 11px;
    grid-template-columns: repeat(32, 1fr);
    gap: 2px;
  }
  .sides i b {
    background: color-mix(in srgb, var(--c) 20%, transparent);
  }
  .sides i .on {
    background: var(--c);
  }
  .sides .caution {
    --c: var(--warning);
  }
  .sides .danger {
    --c: var(--error);
  }
  .sides strong {
    min-width: 2ch;
    color: var(--text);
    font: 700 1.2rem/1 var(--font-ui);
    text-align: right;
  }
  .sides strong.caution,
  .sides strong.danger {
    color: var(--c);
  }
</style>
