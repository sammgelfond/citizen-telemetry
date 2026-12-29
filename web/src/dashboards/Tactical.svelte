<script lang="ts">
  import { num, headingText, modeLabel, speedScale } from "../instruments";
  import { shieldSides } from "../now";
  import { levelTone, shieldPercent, shipImageUrl } from "../visuals";
  import { PLAIN_SHIP } from "../mfd/lines";
  import { nameOfShip } from "./shipName";
  import { percent } from "../dashboard";
  import type { ItemNames } from "../weapons";
  import ShipHolo from "../visuals/ShipHolo.svelte";
  import type { ShipSpecs } from "../shipSpecs";
  import { textScale } from "../textSize";
  import { grown } from "../mfd/size";

  /** The ship in its compass, its shields in fine ticks, the speed and the height on two moving scales. */
  let {
    values,
    shipImages,
    cleared = 0,
    names = {},
    specs = null,
    bare = false
  }: {
    values: Record<string, unknown>;
    shipImages: boolean;
    /** When the ship pictures were last cleared. */
    cleared?: number;
    names?: ItemNames;
    specs?: ShipSpecs | null;
    /** The ship and its shields only. */
    bare?: boolean;
  } = $props();

  // The drawing's own size, and its middle.
  const W = 720;
  const H = 634;
  const CX = 360;
  const CY = 322;
  const read = (name: string) => num(values[`vehicle.state.flight.instruments.${name}`]);
  const heading = $derived(read("heading") ?? 0);
  const speed = $derived(read("speed") ?? 0);
  const ground = $derived(read("radar_altitude") ?? 0);
  const vertical = $derived(read("vertical_speed_indicator") ?? 0);
  const altitude = $derived(read("altitude"));
  const mode = $derived(values["vehicle.state.master_mode.mode"]);
  const limit = $derived(speedScale(mode, speed, specs));
  const coupled = $derived(values["vehicle.state.flight.settings.ifcs_coupled.enabled"] !== false);
  const sides = $derived(shieldSides(values));
  const shields = $derived(shieldPercent(values["vehicle.state.shields.level"]));
  const hull = $derived(percent(values["vehicle.state.health"]));
  const src = $derived(shipImageUrl(values["vehicle.state.class_name"], shipImages, cleared));
  /** The picture that could not be had: the plain outline takes its place. */
  let missing = $state<string | null>(null);
  const name = $derived(nameOfShip(names, values) ?? "NO SHIP");
  const at = (r: number, deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  };
  const ray = (r1: number, r2: number, deg: number) => {
    const [a, b] = at(r1, deg),
      [c, d] = at(r2, deg);
    return `M${a.toFixed(1)} ${b.toFixed(1)}L${c.toFixed(1)} ${d.toFixed(1)}`;
  };
  const every = (step: number, skip = 0) => Array.from({ length: 360 / step }, (_, i) => i * step).filter((d) => !skip || d % skip);
  const small = every(2, 10)
      .map((d) => ray(274.6, 279.1, d))
      .join(""),
    big = every(10, 30)
      .map((d) => ray(272.3, 281.4, d))
      .join(""),
    main = every(30)
      .map((d) => ray(268.9, 283.6, d))
      .join("");
  const POINTS: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
  const N = 31,
    SPAN = 74;
  // A side fills from its middle: what is left is what still covers the ship.
  const arcs = $derived(
    sides.map((s, q) => {
      const level = s.level ?? 0,
        on: string[] = [],
        off: string[] = [];
      for (let i = 0; i < N; i++) {
        const deg = q * 90 - SPAN / 2 + (i * SPAN) / (N - 1);
        (Math.abs(i - (N - 1) / 2) <= (level / 100) * (N / 2) ? on : off).push(ray(229.4, 247.5, deg));
      }
      return {
        ...s,
        on: on.join(""),
        off: off.join(""),
        tone: levelTone(s.level),
        edge: `M${at(252, q * 90 - SPAN / 2).join(" ")}A252 252 0 0 1 ${at(252, q * 90 + SPAN / 2).join(" ")}`
      };
    })
  );
  const spots = [
    [CX, CY - 202],
    [CX + 186, CY - 4],
    [CX, CY + 199],
    [CX - 186, CY - 4]
  ];
  const tape = (value: number, step: number, px: number) => {
    const out = [];
    for (let v = Math.ceil((value - 175 / px) / step) * step; v <= value + 175 / px; v += step)
      if (v >= 0) out.push({ v, y: CY - (v - value) * px, big: Math.round(v / step) % 5 === 0 });
    return out;
  };
  const speeds = $derived(tape(speed, 10, 1.75)),
    heights = $derived(tape(ground, 2, 6.6));
  const whole = (v: number) => Math.round(v).toLocaleString("en-US");
  /** TEXT SIZE: the letters of the drawing are not in rem. `more`: 0 at NORMAL, 0.25 at LARGER. */
  const more = $derived($textScale - 1);
  /** The figure on a moving scale, as large as its small box lets it. */
  const figure = (text: string) => Math.min(grown(23, $textScale), 46 / (text.replace(/,/g, "").length * 0.53 + (text.includes(",") ? 0.25 : 0)));
</script>

<div class="tac" style={more ? `--more:${$textScale}` : ""}>
  <svg class:bare viewBox={bare ? "68 0 584 612" : `0 0 ${W} ${H}`} role="img" aria-label={name}>
    <defs>
      <radialGradient id="tac-g"
        ><stop offset="0" stop-color="var(--accent)" stop-opacity=".13" /><stop offset=".72" stop-color="var(--accent)" stop-opacity=".03" /><stop
          offset="1"
          stop-color="var(--accent)"
          stop-opacity="0"
        /></radialGradient
      >
      <linearGradient id="tac-f" x2="0" y2="1"
        ><stop offset="0" stop-color="#000" /><stop offset=".22" stop-color="#fff" /><stop offset=".78" stop-color="#fff" /><stop
          offset="1"
          stop-color="#000"
        /></linearGradient
      >
      <mask id="tac-m"><rect y={CY - 178} width={W} height="356" fill="url(#tac-f)" /></mask>
    </defs>
    <circle cx={CX} cy={CY} r="285" fill="url(#tac-g)" />
    <g class="grid"
      >{#each [72, 145, 217] as r (r)}<circle cx={CX} cy={CY} {r} />{/each}{#each [45, 135, 225, 315] as d (d)}<path d={ray(72, 217, d)} />{/each}</g
    >
    <g transform={`rotate(${-heading} ${CX} ${CY})`}>
      <path class="t1" d={small} /><path class="t2" d={big} /><path class="t3" d={main} />
      {#each every(30) as d (d)}{@const [x, y] = at(260.5, d)}<text
            class="rose"
            class:cardinal={d in POINTS}
            transform={`rotate(${d} ${x} ${y})`}
            {x}
            y={y + 3.5 + more * 4}>{POINTS[d] ?? String(d / 10).padStart(2, "0")}</text
          >{/each}
    </g>
    {#if src && src !== missing}<ShipHolo {src} cx={CX} cy={CY} size={318} tone="bright" onfail={() => (missing = src)} />{:else}<path
        class="plain"
        d={PLAIN_SHIP}
        transform={`translate(${CX} ${CY}) scale(2.6)`}
      />{/if}
    {#each arcs as a, q (a.name)}
      <g class={`side tone-${a.tone}`}
        ><path class="edge" d={a.edge} /><path class="off" d={a.off} /><path class="on" d={a.on} />
        <text class="lvl" x={spots[q][0]} y={spots[q][1] + 5} style={`font-size:${grown(25, $textScale)}px`}>{a.level === null ? "—" : Math.round(a.level)}<tspan>%</tspan></text><text
          class="who"
          x={spots[q][0]}
          y={spots[q][1] + 18 + more * 10}>{a.name}</text
        ></g
      >
    {/each}
    <g class="nose"><path d={`M${CX - 32} 6h64v23h-23l-9 8-9-8h-23z`} /><text x={CX} y={23 + more * 4} style={`font-size:${grown(16, $textScale)}px`}>{headingText(heading)}°</text></g>
    <g class="scales" mask="url(#tac-m)">
      <path class="rail" d={`M62 ${CY - 178}V${CY + 178}M658 ${CY - 178}V${CY + 178}`} />
      <path class="lim" d={`M66 ${Math.max(CY - 178, CY - (limit - speed) * 1.75)}V${CY - 178}`} />
      {#each speeds as t (t.v)}<path class={t.big ? "t3" : "t2"} d={`M62 ${t.y}h${t.big ? -13 : -7}`} />{#if t.big && Math.abs(t.y - CY) > 20}<text
            class="num r"
            x="46"
            y={t.y + 4 + more * 5}>{t.v}</text
          >{/if}{/each}
      {#each heights as t (t.v)}<path class={t.big ? "t3" : "t2"} d={`M658 ${t.y}h${t.big ? 13 : 7}`} />{#if t.big && Math.abs(t.y - CY) > 20}<text
            class="num"
            x="674"
            y={t.y + 4 + more * 5}>{t.v}</text
          >{/if}{/each}
      <path class="soil" d={`M658 ${CY + ground * 6.6}h60`} />
    </g>
    <g class="box"><path d={`M2 ${CY - 17}h52l9 17-9 17H2z`} /><text x="49" y={CY + (figure(whole(speed)) * 8) / 23} class="r" style={`font-size:${figure(whole(speed))}px`}>{whole(speed)}</text></g>
    <g class="box"><path d={`M718 ${CY - 17}h-52l-9 17 9 17h52z`} /><text x="671" y={CY + (figure(whole(ground)) * 8) / 23} style={`font-size:${figure(whole(ground))}px`}>{whole(ground)}</text></g>
    <text class="cap" x="4" y="20">SPEED</text><text class="unit" x="4" y={35 + more * 10}>M/S</text><text class="cap r" x="716" y="20">GROUND</text><text
      class="unit r"
      x="716"
      y={35 + more * 10}>METRES</text
    >
    <g class="chip"><rect x="4" y="586" width="44" height="18" rx="2" /><text x="26" y={599 + more * 4}>{modeLabel(mode)}</text></g>
    <g class="chip" class:good={coupled} class:warn={!coupled}
      ><rect x="4" y="610" width={(coupled ? 66 : 82) + more * 40} height="18" rx="2" /><text x={(coupled ? 37 : 45) + more * 20} y={623 + more * 4}>{coupled ? "COUPLED" : "DECOUPLED"}</text></g
    >
    <text class="unit r" x="716" y={593 - more * 16}>VERTICAL</text><text class="v r" x="716" y={610 - more * 4} style={`font-size:${grown(15, $textScale)}px`}>{vertical > 0 ? "+" : ""}{vertical.toFixed(1)} m/s</text><text
      class="unit r"
      x="716"
      y="626">ALT {altitude === null ? "—" : whole(altitude)} m</text
    >
  </svg>
  <div class="foot">
    <strong style={`font-size:min(1.3rem, ${(240 / (Math.max(4, name.length) * 0.56)).toFixed(1)}px)`}>{name}</strong>{#each [{ label: "SHIELDS", level: shields }, { label: "HULL", level: hull }] as { label, level } (label)}<span>{label}</span><i
        class={`tone-${levelTone(level)}`}><b style={`width:${level ?? 0}%`}></b></i
      ><em>{level === null ? "—" : `${Math.round(level)}%`}</em>{/each}
  </div>
</div>

<style>
  .bare :is(.scales, .box, .cap, .unit, .chip, .v) {
    display: none;
  }
  .bare + .foot {
    display: none;
  }
  .tac {
    display: flex;
    height: 100%;
    min-height: 0;
    flex-direction: column;
    gap: 6px;
  }
  svg {
    width: 100%;
    min-height: 0;
    flex: 1;
  }
  .grid :is(circle, path) {
    fill: none;
    stroke: color-mix(in srgb, var(--accent) 24%, transparent);
    stroke-width: 0.8;
    stroke-dasharray: 2 4;
  }
  .t1,
  .t2,
  .t3 {
    fill: none;
    stroke: color-mix(in srgb, var(--muted) 45%, transparent);
    stroke-width: 1;
  }
  .t2 {
    stroke: var(--muted);
  }
  .t3 {
    stroke: var(--text);
    stroke-width: 1.4;
  }
  text {
    fill: var(--muted);
    font: 600 calc(10px * var(--more, 1)) var(--font-mono);
    text-anchor: middle;
    font-variant-numeric: tabular-nums;
  }
  .rose.cardinal {
    fill: var(--accent-bright);
    font-size: calc(13px * var(--more, 1));
    font-weight: 700;
  }
  .side {
    --c: var(--signal);
  }
  .side.tone-caution {
    --c: var(--warning);
  }
  .side.tone-danger {
    --c: var(--error);
  }
  .side.tone-none {
    --c: var(--muted);
  }
  .on {
    stroke: var(--c);
    stroke-width: 4.6;
  }
  .off {
    stroke: color-mix(in srgb, var(--c) 20%, transparent);
    stroke-width: 4.6;
  }
  .edge {
    fill: none;
    stroke: color-mix(in srgb, var(--c) 55%, transparent);
    stroke-width: 1;
  }
  .lvl {
    fill: var(--text);
    stroke: var(--panel);
    stroke-width: 4px;
    paint-order: stroke;
    font: 700 25px var(--font-ui);
  }
  .lvl tspan {
    fill: var(--muted);
    font-size: calc(14px * var(--more, 1));
  }
  .tone-caution .lvl,
  .tone-danger .lvl {
    fill: var(--c);
  }
  .who {
    stroke: var(--panel);
    stroke-width: 3px;
    paint-order: stroke;
    font-size: calc(9px * var(--more, 1));
    letter-spacing: 0.12em;
  }
  .plain {
    fill: color-mix(in srgb, var(--accent-bright) 12%, transparent);
    stroke: var(--accent-bright);
    stroke-width: 0.6;
    stroke-linejoin: round;
  }
  .nose path {
    fill: var(--panel);
    stroke: var(--accent-bright);
    stroke-width: 1.2;
  }
  .nose text {
    fill: var(--text);
    font: 700 16px var(--font-ui);
  }
  .rail {
    stroke: color-mix(in srgb, var(--muted) 55%, transparent);
    stroke-width: 1;
  }
  .lim {
    stroke: var(--warning);
    stroke-width: 3;
  }
  .soil {
    stroke: var(--warning);
    stroke-width: 2;
  }
  .num {
    font: 600 calc(13px * var(--more, 1)) var(--font-ui);
    text-anchor: start;
  }
  .r {
    text-anchor: end !important;
  }
  .box path {
    fill: color-mix(in srgb, var(--accent) 16%, var(--panel));
    stroke: var(--accent-bright);
    stroke-width: 1.3;
  }
  .box text {
    fill: var(--text);
    font: 700 23px var(--font-ui);
    text-anchor: start;
  }
  .cap {
    fill: var(--accent);
    font: 700 calc(11px * var(--more, 1)) var(--font-mono);
    letter-spacing: 0.1em;
    text-anchor: start;
  }
  .unit {
    font-size: calc(9px * var(--more, 1));
    letter-spacing: 0.08em;
    text-anchor: start;
  }
  .v {
    fill: var(--text);
    font: 700 15px var(--font-ui);
  }
  .chip rect {
    fill: none;
    stroke: var(--accent);
  }
  .chip text {
    fill: var(--accent-bright);
    font-weight: 700;
  }
  .chip.good rect {
    stroke: var(--signal);
  }
  .chip.good text {
    fill: var(--signal);
  }
  .chip.warn rect {
    stroke: var(--warning);
  }
  .chip.warn text {
    fill: var(--warning);
  }
  .foot {
    display: grid;
    grid-template-columns: auto auto minmax(60px, 1fr) auto auto minmax(60px, 1fr) auto;
    align-items: center;
    gap: 9px;
    padding-top: 8px;
    border-top: 1px solid var(--edge);
  }
  .foot strong {
    margin-right: 12px;
    color: var(--text);
    font: var(--display-weight) 1.3rem/1 var(--font-display);
    white-space: nowrap;
  }
  .foot span {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }
  .foot span ~ span {
    margin-left: 8px;
  }
  .foot i {
    position: relative;
    height: 7px;
    background:
      repeating-linear-gradient(90deg, transparent 0 calc(10% - 1.5px), var(--panel) calc(10% - 1.5px) 10%), color-mix(in srgb, var(--signal) 18%, transparent);
    --c: var(--signal);
  }
  .foot i.tone-caution {
    --c: var(--warning);
  }
  .foot i.tone-danger {
    --c: var(--error);
  }
  .foot b {
    display: block;
    height: 100%;
    background: repeating-linear-gradient(90deg, var(--c) 0 5px, transparent 5px 6.5px);
  }
  .foot em {
    color: var(--text);
    font: 700 1.05rem var(--font-ui);
    font-style: normal;
    font-variant-numeric: tabular-nums;
  }
</style>
