<script lang="ts">
  import { clock } from "../dashboards/clock.svelte";
  import type { Model, State } from "./model";
  import { level } from "./model";
  import { textScale } from "../textSize";
  import { fitted, grown } from "./size";
  import { GHOST, segments, stroke, widthOf } from "./stroke";
  /** Around the screens of the jet: its caution lights, its up-front display, its small advisory lights, its row of figures. */
  let { m, kind }: { m: Model; kind: "lamps" | "ufc" | "advisory" | "ifei" } = $props();
  let bw = $state(0),
    bh = $state(0);
  const BASE = { lamps: [470, 112], ufc: [470, 112], advisory: [470, 112], ifei: [1410, 140] } as const;
  const k = $derived(bw && bh ? Math.min(bw / BASE[kind][0], bh / BASE[kind][1]) : 1),
    W = $derived(bw / k || BASE[kind][0]),
    H = $derived(bh / k || BASE[kind][1]);
  // TEXT SIZE: the letters grow in the same drawing. `more`: 0 at NORMAL, 0.25 at LARGER.
  const more = $derived($textScale - 1),
    z = (size: number) => grown(size, $textScale),
    /** The size, before it grows, at which a text holds in `room`; never smaller than NORMAL draws it. */
    fit = (text: string, size: number, room: number) => (size * Math.max(size, fitted(z(size), widthOf(text, 1), room))) / z(size);
  const gear = $derived(m.gear),
    id = `b${Math.random().toString(36).slice(2, 8)}`;
  const notes = $derived([
    ["GEAR", gear === "deployed" ? "ok" : gear === "deploying" || gear === "retracting" ? "warn" : "off"],
    ["CPLD", m.aids[0][2] ? "ok" : "warn"],
    ["GSAF", m.aids[3][2] ? "ok" : "warn"],
    ["ESP", m.aids[4][2] ? "ok" : "off"],
    ["LTS", m.lights ? "ok" : "off"],
    ["VTOL", m.vtol === "deployed" ? "ok" : "off"],
    ["CRUZ", m.aids[1][2] ? "ok" : "off"],
    ["LIM", m.aids[2][2] ? "ok" : "off"],
    ["DOOR", m.open ? "warn" : "off"],
    ["LOCK", m.locked ? "ok" : "off"]
  ] as [string, State][]);
  const figures = $derived([
    ["SPEED", m.speedText, "M/S", (m.speed / m.top) * 100, "ok"],
    ["GROUND", m.ground === null ? "-" : m.ground > 99999 ? "99999" : m.whole(m.ground), "M", null, "ok"],
    ["G", m.g.toFixed(1), "G", (m.g / m.gMax) * 100, level(100 - (100 * m.g) / m.gMax, 30, 12)],
    ["BOOST", m.whole(m.boost), "%", m.boost, level(m.boost, 25, 8)],
    ["HYDROGEN", m.whole(m.hyd), "%", m.hyd, level(m.hyd, 30, 15)],
    ["QUANTUM", m.whole(m.qt), "%", m.qt, level(m.qt, 30, 15)],
    ["SHIELD", m.whole(m.shield), "%", m.shield, level(m.shield)],
    ["HULL", m.whole(m.hull), "%", m.hull, level(m.hull)]
  ] as [string, string, string, number | null, State][]);
</script>

{#snippet t(x: number, y: number, size: number, text: string, as: "s" | "m" | "e" = "s", cls = "v")}<path
    class={`x ${cls}`}
    style={`stroke-width:${size > 18 ? 2 : 1.5 + more}`}
    d={stroke(text, x, y, z(size), as)}
  />{/snippet}
<div class="bits" bind:clientWidth={bw} bind:clientHeight={bh}>
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={kind}>
    <defs
      ><linearGradient {id} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" stop-color="#26292b" /><stop offset=".1" stop-color="#1a1c1e" /><stop offset="1" stop-color="#111314" /></linearGradient
      ></defs
    >
    <path d={`M14 .5H${W - 14}L${W - 0.5} 14V${H - 14}L${W - 14} ${H - 0.5}H14L.5 ${H - 14}V14Z`} fill={`url(#${id})`} stroke="#3a3e41" />
    {#if kind === "lamps" || kind === "advisory"}
      {@const list = kind === "lamps" ? m.lamps.map((l) => [l.code, l.state, l.flash] as const) : notes.map(([a, b]) => [a, b, false] as const)}{@const w =
        (W - 28) / 5}{@const h = (H - 26) / 2}
      {#each list as [code, state, flash], i (code)}{@const x = 14 + (i % 5) * w}{@const y = 13 + Math.floor(i / 5) * h}
        <g class={`lamp ${kind} ${state}`} class:blink={flash}
          ><rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx="3" />{@render t(x + w / 2, y + h / 2 + z(13) / 2, 13, code, "m", "ltr")}</g
        >{/each}
    {:else if kind === "ufc"}
      <rect class="lcd" x="12" y="12" width={W - 24} height={H - 24} rx="4" />
      {@const mid = W / 2}{@const half = W / 2 - 96}
      <clipPath id={`${id}c`}><rect x={mid - half} y="12" width={half * 2} height="60" /></clipPath><g clip-path={`url(#${id}c)`}
        >{#each m.ticks(60) as one (one.bearing)}{@const x = mid + (one.offset / 60) * half}<path
            class="x l"
            d={`M${x} 66v${one.major ? -13 : -7}`}
          />{#if one.label && Math.abs(one.offset) < 53}{@const label = /[NESW]/.test(one.label) ? one.label : one.label.replace(/^0+(?=\d)/, "")}{@render t(
              x,
              45,
              fit(label, 12, 30),
              label,
              "m",
              /[NESW]/.test(one.label) ? "sel" : "l"
            )}{/if}{/each}</g
      >
      <path class="fill" d={`M${mid} 67l-6 10h12Z`} /><rect class="x v" x={mid - 27} y={H - 34} width="54" height="0" style="opacity:0" />{@render t(
        mid,
        H - 17,
        13,
        m.headingText,
        "m"
      )}
      {@render t(22, 37, 17, m.mode)}{@render t(22, H - 18, 11, clock.text, "s", "l")}{@render t(W - 22, 37, fit("ON GND", 15, W - 26 - mid - half), m.landed ? "ON GND" : "", "e", "l")}{@render t(
        W - 22,
        H - 18,
        fit(m.moment.slice(0, 15), 11.5, W / 2 - 22 - 34),
        m.moment.slice(0, 15),
        "e",
        m.danger ? "bad" : "sel"
      )}
    {:else}
      <rect class="lcd" x="14" y="14" width={W - 28} height={H - 28} rx="4" />{@const w = (W - 48) / figures.length}
      {#each figures as [name, value, unit, part, state], i (name)}{@const x = 24 + i * w}{@const s = segments(value)}{@const z = 2.25}{@const right =
          x + w - 44}
        {#if i}<path class="x n" d={`M${x} 28V${H - 28}`} />{/if}{@render t(x + 14, 36, 11, name, "s", "l")}{@render t(right + 6, H - 41, 9.5, unit, "s", "l")}
        {#if state === "warn" || state === "bad"}<rect
            class={`x ${state}`}
            class:blink={state === "bad"}
            x={right - s.width * z - 12}
            y={H - 41 - 18 * z - 9}
            width={s.width * z + 15}
            height={18 * z + 17}
          />{/if}
        <g class={`seg ${state}`} transform={`translate(${right - s.width * z} ${H - 41 - 18 * z}) scale(${z}) skewX(-4)`}
          >{#each s.digits as d, n (n)}<g transform={`translate(${d.x} 0)`}
              ><path class="ghost" d={GHOST} /><path d={d.on} />{#if d.dot}<rect x="10.2" y="16" width="2" height="2" />{/if}</g
            >{/each}</g
        >
        {#if part !== null}<path class="x n" style="stroke-width:3" d={`M${x + 14} ${H - 27}H${x + w - 14}`} /><path
            class={`x ${state === "ok" ? "l" : state}`}
            style="stroke-width:3"
            d={`M${x + 14} ${H - 27}h${Math.max(0.1, ((w - 28) * Math.min(100, Math.max(0, part))) / 100)}`}
          />{/if}{/each}
    {/if}
  </svg>
</div>

<style>
  .bits {
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .x {
    fill: none;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .v {
    stroke: var(--v);
  }
  .l {
    stroke: var(--l);
  }
  .n {
    stroke: var(--n);
  }
  .sel {
    stroke: var(--sel);
  }
  .x.warn {
    stroke: var(--warn);
  }
  .x.bad {
    stroke: var(--bad);
  }
  .fill {
    fill: var(--sel);
  }
  .lcd {
    fill: var(--glass);
    stroke: #000;
  }
  .lamp rect {
    fill: #0b0c0d;
    stroke: #33383b;
  }
  .lamp :global(.ltr) {
    stroke: #565e62;
  }
  .lamps.ok :global(.ltr) {
    stroke: #7e888d;
  }
  .advisory.ok rect {
    fill: #0c2415;
    stroke: #2b6a41;
  }
  .advisory.ok :global(.ltr) {
    stroke: #69f09a;
  }
  .lamp.warn rect {
    fill: #ffb52e;
    stroke: #ffd98a;
  }
  .lamp.warn :global(.ltr) {
    stroke: #1c1200;
  }
  .lamp.bad rect {
    fill: #f0342c;
    stroke: #ff9b94;
  }
  .lamp.bad :global(.ltr) {
    stroke: #fff;
  }
  .seg path,
  .seg rect {
    fill: var(--v);
  }
  .seg.warn path,
  .seg.warn rect {
    fill: var(--warn);
  }
  .seg.bad path,
  .seg.bad rect {
    fill: var(--bad);
  }
  .seg .ghost {
    fill: var(--n);
    opacity: 0.34;
  }
  .blink {
    animation: blink 0.8s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.35;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blink {
      animation: none;
    }
  }
</style>
