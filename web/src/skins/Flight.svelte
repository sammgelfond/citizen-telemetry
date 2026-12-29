<script lang="ts">
  import { clock } from "../dashboards/clock.svelte";
  import { level, type Model } from "../mfd/model";
  import { widthAtOne } from "../mfd/size";
  import { cut, type Skin } from "./skin";
  /** FLIGHT, drawn as the screens draw it: the heading, the speed on its scale, and what a landing or a fight needs. */
  let { m, skin }: { m: Model; skin: Skin } = $props();
  let bw = $state(0),
    bh = $state(0);
  const k = $derived(bw && bh ? Math.min(bw / 500, bh / 216) : 1),
    W = $derived(bw / k || 500),
    H = $derived(bh / k || 216);
  const id = $props.id();
  const jet = $derived(skin === "jet");
  /** The game sends no reading: nothing is low, nothing is well. */
  const none = $derived(m.speedText === "--");
  // The heading at the top, the speed on the left, four readings on the right, the boost along the bottom.
  const tapeH = 54;
  const mid = $derived(W / 2),
    reach = $derived(Math.max(60, W / 2 - 146));
  const top = tapeH + 8,
    foot = $derived(H - 38);
  const split = $derived(W * 0.44);
  const part = $derived(Math.min(1, Math.abs(m.speed) / m.top));
  const mark = $derived(m.mode === "SCM" && m.scm ? m.scm / m.top : null);
  const gState = $derived(none ? "off" : level(100 - (100 * m.g) / m.gMax, 30, 12)),
    boostState = $derived(none ? "off" : level(m.boost, 25, 8));
  const cells = $derived([
    ["GROUND", m.ground === null ? "-" : m.ground > 99999 ? "99999" : m.whole(m.ground), "M", "ok"],
    ["VERTICAL", none ? "-" : m.vertical.toFixed(1), "M/S", m.landed || m.vertical > -12 ? "ok" : "warn"],
    ["G-FORCE", none ? "-" : m.g.toFixed(1), `MAX ${m.gMax.toFixed(0)}`, gState],
    [
      "ALTITUDE",
      m.altitude === null ? "-" : m.altitude >= 100000 ? String(Math.round(m.altitude / 1000)) : m.whole(m.altitude),
      (m.altitude ?? 0) >= 100000 ? "KM" : "M",
      "ok"
    ]
  ] as const);
  const compass = (label: string) => /[NESW]/.test(label);
  const paint = (s: string) => (s === "ok" ? "var(--v)" : s === "off" ? "var(--l)" : `var(--${s})`);
  const cw = $derived((W - split - 14) / 2),
    ch = $derived((foot - top - 6) / 2);
  const Lw = $derived(split - 28);
  const big = $derived(Math.min((ch - 22) * (jet ? 0.82 : 0.66), cw * (jet ? 0.36 : 0.27))),
    huge = $derived(Math.min((foot - top - 52) * (jet ? 1.25 : 0.95), (split - 24) / 1.95));
  /** A figure's width at size 1, and that figure no wider than its place: 12,345 m or 1,134 m/s are longer than usual. */
  const wideAt = (figure: string) => (jet ? [...figure].reduce((all, one) => all + (one === "." ? 0.13 : 0.5), 0) : widthAtOne(figure) + figure.length * 0.03);
  const within = (size: number, figure: string, room: number) => Math.min(size, Math.max(8, room) / wideAt(figure));
  const beside = (unit: string) => (jet ? (unit.length > 5 ? 54 : unit.length > 3 ? 45 : 30) + 10 : 24 + 13 * (widthAtOne(unit) + unit.length * 0.03));
</script>

<div class={`drawn ${skin}`} bind:clientWidth={bw} bind:clientHeight={bh}>
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Flight">
    <defs>
      <pattern id={`${id}x`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"
        ><path d="M0 0V5" stroke="#000" stroke-width="2" stroke-opacity=".42" /></pattern
      >
      <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:var(--bar);stop-opacity:.42" /><stop offset="1" style="stop-color:var(--bar);stop-opacity:.1" /></linearGradient
      >
      <clipPath id={`${id}c`}><rect x={mid - reach} y="0" width={reach * 2} height={tapeH} /></clipPath>
    </defs>
    <!-- heading -->
    <g clip-path={`url(#${id}c)`}>
      {#each m.ticks(36) as one (one.bearing)}
        {@const x = mid + (one.offset / 36) * reach}
        <path d={jet ? `M${x} 40v${one.major ? -12 : -6}` : `M${x} 34v${one.major ? -9 : -5}`} class={one.major ? "tick major" : "tick"} />
        {#if one.label && Math.abs(one.offset) < 32}<text
            class="s"
            class:cardinal={compass(one.label)}
            {x}
            y={jet ? 23 : 20}
            text-anchor="middle"
            opacity={jet ? 1 : 1 - Math.abs(one.offset) / 50}>{compass(one.label) ? one.label : one.label.replace(/^0+(?=\d)/, "")}</text
          >{/if}
      {/each}
    </g>
    {#if jet}<path d={`M${mid} 41l-5 8h10Z`} fill="var(--sel)" />{:else}<path d={`M${mid - 7} 44L${mid} 37l7 7`} class="chev" /><path
        d={`M${mid - reach} 51Q${mid} 44 ${mid + reach} 51`}
        class="bow"
      />{/if}
    {#if jet}<rect x="9" y="9" width={m.mode.length * 11 + 13} height="23" class="box sel" />{:else}<path d={cut(8, 8, 62, 25, 7)} class="chip" />{/if}
    <text class="m" x={jet ? 16 : 39} y="26" text-anchor={jet ? "start" : "middle"} style={jet ? "fill:var(--sel)" : ""}>{m.mode}</text>
    <text class="s" x="9" y="49">{clock.text}</text>
    <text class="m" x={W - 10} y="26" text-anchor="end">{m.headingText}{jet ? "" : "°"}</text>
    <text class="s" x={W - 10} y="49" text-anchor="end" style={m.danger ? "fill:var(--bad)" : jet ? "fill:var(--sel)" : ""}>{m.moment.slice(0, 15)}</text>
    {#if jet}<path d={`M8 ${top - 3}H${W - 8}`} class="rule" />{/if}
    <!-- speed -->
    <text class="s" x="10" y={top + 13}>SPEED</text>
    <text class="s" x={split - 18} y={top + 13} text-anchor="end">M/S</text>
    {#if jet}<text class="ghost huge" font-size={huge} x={split - 18} y={foot - (jet ? 37 : 41)} text-anchor="end">888</text>{/if}
    <text class="huge num" font-size={within(huge, m.speedText, split - 26)} x={split - 18} y={foot - (jet ? 37 : 41)} text-anchor="end">{m.speedText}</text>
    {#if jet}
      {#each { length: 41 } as _, i (i)}{@const at = i / 40}<path
          d={`M${10 + at * Lw} ${foot - 12}v${i % 10 === 0 ? -16 : -10}`}
          stroke={at <= part ? "var(--v)" : "var(--n)"}
          stroke-width="2.2"
        />{/each}
      {#if mark !== null}<path d={`M${10 + mark * Lw} ${foot - 9}l-4.5 8h9Z`} fill="var(--sel)" />{/if}
    {:else}
      <rect x="10" y={foot - 27} width={Lw} height="15" fill="var(--n)" opacity=".55" /><rect
        x="10"
        y={foot - 27}
        width={Lw * part}
        height="15"
        fill="var(--sel)"
      /><rect x="10" y={foot - 27} width={Lw} height="15" fill={`url(#${id}x)`} />
      <path d={`M${10 + Lw * part} ${foot - 31}v23`} stroke="var(--v)" stroke-width="2.4" />
      {#if mark !== null}<path d={`M${10 + mark * Lw} ${foot - 11}l-5 8h10Z`} fill="var(--warn)" />{/if}
    {/if}
    <!-- the four readings -->
    {#each cells as [name, value, unit, state], i (name)}
      {@const x = split + (i % 2) * (cw + 6)}{@const y = top + Math.floor(i / 2) * (ch + 6)}
      {#if jet}
        <path d={`M${x} ${y + 4}V${y + ch - 2}`} class="rule" />
        <text class="s" x={x + 10} y={y + 13}>{name}</text>
        <text class="s xs" x={x + cw - 2} y={y + ch - 5} text-anchor="end">{unit}</text>
        <text class="big num" font-size={within(big, value, cw - beside(unit))} x={x + cw - (unit.length > 5 ? 54 : unit.length > 3 ? 45 : 30)} y={y + ch - 5} text-anchor="end" style={`fill:${paint(state)}`}
          >{value}</text
        >
        {#if state === "warn" || state === "bad"}<rect
            x={x + 7}
            y={y + ch - big * 0.7 - 12}
            width={cw - 5}
            height={big * 0.7 + 14}
            class="box"
            style={`stroke:${paint(state)}`}
          />{/if}
      {:else}
        <path d={cut(x, y, cw, ch, 9, "br")} fill={`url(#${id}p)`} stroke={state === "ok" || state === "off" ? "var(--n)" : paint(state)} />
        <text class="s" x={x + 9} y={y + 16}>{name}</text>
        <text class="big num" font-size={within(big, value, cw - beside(unit))} x={x + 9} y={y + ch - 9} style={`fill:${paint(state)}`}>{value}<tspan class="s" dx="5">{unit}</tspan></text>
      {/if}
    {/each}
    <!-- boost -->
    {#if jet}<path d={`M8 ${foot + 2}H${W - 8}`} class="rule" />{/if}
    <text class="s" x="10" y={H - 13}>BOOST</text>
    {#if jet}
      {#each { length: 60 } as _, i (i)}{@const at = (i + 0.5) / 60}<path
          d={`M${82 + at * (W - 142)} ${H - 24}v13`}
          stroke={at * 100 <= m.boost ? paint(boostState) : "var(--n)"}
          stroke-width="2.6"
        />{/each}
    {:else}
      <rect x="72" y={H - 24} width={W - 138} height="12" fill="var(--n)" opacity=".55" /><rect
        x="72"
        y={H - 24}
        width={((W - 138) * m.boost) / 100}
        height="12"
        fill={boostState === "ok" ? "var(--sel)" : paint(boostState)}
      /><rect x="72" y={H - 24} width={W - 138} height="12" fill={`url(#${id}x)`} />
      <path d={`M${72 + ((W - 138) * m.boost) / 100} ${H - 27}v18`} stroke="var(--v)" stroke-width="2.4" />
    {/if}
    <text class="m" x={W - 10} y={H - 12} text-anchor="end" style={`fill:${paint(boostState)}`}>{none ? "--" : `${Math.round(m.boost)}%`}</text>
  </svg>
</div>

<style>
  .drawn,
  svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  text {
    fill: var(--v);
  }
  .jet text {
    font-family: "CT Strokes", monospace;
    font-weight: 400;
  }
  .sc text {
    font-family: Electrolize, sans-serif;
    letter-spacing: 0.03em;
  }
  .s {
    font-size: 13px;
    fill: var(--l);
  }
  .m {
    font-size: 17px;
  }
  .jet .s {
    font-size: 13.5px;
  }
  .jet .xs {
    font-size: 11.5px;
  }
  .jet .m {
    font-size: 18px;
  }
  .jet .num,
  .jet .ghost {
    font-family: "CT Seven", monospace;
  }
  .ghost {
    fill: var(--n);
    opacity: 0.3;
  }
  .cardinal {
    fill: var(--v);
  }
  .tick {
    stroke: var(--l);
    stroke-width: 1.3;
  }
  .tick.major {
    stroke-width: 1.8;
  }
  .sc .tick.major {
    stroke: var(--v);
  }
  .rule {
    stroke: var(--n);
    stroke-width: 1.2;
  }
  .box {
    fill: none;
    stroke-width: 1.6;
  }
  .box.sel {
    stroke: var(--sel);
  }
  .chip {
    fill: color-mix(in srgb, var(--sel) 26%, transparent);
    stroke: var(--sel);
    stroke-width: 1.3;
  }
  .chev {
    fill: none;
    stroke: var(--v);
    stroke-width: 2;
  }
  .bow {
    fill: none;
    stroke: var(--sel);
    stroke-width: 1.8;
  }
</style>
