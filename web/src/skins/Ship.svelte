<script lang="ts">
  import { shipLines } from "../mfd/lines";
  import { level, type Model } from "../mfd/model";
  import { worn } from "../mfd/worn.svelte";
  import Holo from "../ships3d/Holo.svelte";
  import { cut, type Skin } from "./skin";
  /** SHIP & SHIELDS: on a jet, the ship in lines inside its four shields in strokes; in a Star Citizen ship, its hologram behind them. */
  let { m, skin, flat = false }: { m: Model; skin: Skin; /** Never in 3D. */ flat?: boolean } = $props();
  let bw = $state(0),
    bh = $state(0);
  const jet = $derived(skin === "jet");
  const wide = $derived(bw > bh * 1.25);
  const k = $derived(bw && bh ? (wide ? Math.min(bw / 460, bh / 250) : Math.min(bw / 280, bh / 320)) : 1);
  const W = $derived(bw / k || 280),
    H = $derived(bh / k || 320);
  const id = $props.id();
  const f = (v: number) => v.toFixed(1);
  const footH = $derived(wide ? 0 : 62);
  const cx = $derived(wide ? (W - 146) / 2 : W / 2),
    cy = $derived((H - footH) / 2 + (jet ? 0 : -2));
  const r = $derived(Math.min((wide ? W - 146 : W) / 2 - (jet ? 46 : 38), (H - footH) / 2 - (jet ? 39 : 28)));
  let got = $state<boolean | null>(null);
  /** The ship in 3D: only with SHIP IMAGES on, as its picture. */
  const solid = $derived(!jet && !flat && m.top_view !== null);
  /** Flat until the 3D is there: the first time, it takes some seconds to make. */
  const picture = $derived(m.top_view),
    drawn = $derived(jet || !solid || !got);
  let art = $state<string | null>(null);
  $effect(() => {
    if (!drawn) return;
    let on = true;
    void shipLines(picture, jet ? "lines" : "holo", worn.look.ship).then((made) => on && (art = made));
    return () => (on = false);
  });
  const pol = (R: number, deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)] as const;
  };
  const rings = $derived(
    m.sides.map((s, q) => {
      const mid = q * 90,
        span = 76,
        on = ((s.level ?? 0) / 100) * span;
      let lit = "",
        rest = "";
      for (let i = 0; i <= 30; i++) {
        const a = mid - span / 2 + (i * span) / 30,
          [x1, y1] = pol(r - 6, a),
          [x2, y2] = pol(r + 6, a),
          d = `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
        if (on > 0 && Math.abs(a - mid) <= on / 2 + 0.1) lit += d;
        else rest += d;
      }
      const [x, y] = pol(r + (q % 2 ? 27 : 17), mid);
      return { lit, rest, x, y, state: level(s.level), text: m.whole(s.level) };
    })
  );
  const paint = (s: string) => (s === "ok" ? "var(--v)" : s === "off" ? "var(--l)" : `var(--${s})`);
  const hue = $derived(
    Object.fromEntries(worn.look.vars.split(";").map((v) => v.split(":").map((x) => x.trim().replace(/^--/, "")))) as Record<string, string>
  );
  const walls = $derived(
    m.sides.map((s) => {
      const l = level(s.level);
      return s.level === null ? null : `${l === "ok" ? hue.sel : l === "off" ? hue.n : hue[l]}:${(s.level / 100).toFixed(2)}`;
    })
  );
  const levels = $derived([
    ["SHIELD", m.shield],
    ["HULL", m.hull]
  ] as [string, number | null][]);
  const box = $derived(wide ? { x: W - 142, y: 14, w: 132, step: 62 } : { x: 10, y: H - 58, w: (W - 26) / 2, step: 0 });
</script>

<div class={`drawn ${skin}`} bind:clientWidth={bw} bind:clientHeight={bh}>
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${m.ship}, shields ${m.whole(m.shield)} %, hull ${m.whole(m.hull)} %`}>
    <defs
      ><linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:var(--bar);stop-opacity:.42" /><stop offset="1" style="stop-color:var(--bar);stop-opacity:.1" /></linearGradient
      ></defs
    >
    {#if jet}
      {#if art}<image href={art} x={cx - r * 0.84} y={cy - r * 0.84} width={r * 1.68} height={r * 1.68} />{/if}
      <circle {cx} {cy} r={r - 12} class="thin" />
      {#each [45, 135, 225, 315] as a (a)}{@const [x1, y1] = pol(r - 12, a)}{@const [x2, y2] = pol(r + 8, a)}<path
          d={`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`}
          class="thin"
        />{/each}
      {#each rings as s, q (q)}<path d={s.rest} stroke="var(--n)" stroke-width="2.4" /><path d={s.lit} stroke={paint(s.state)} stroke-width="3" /><text
          class="n"
          x={s.x}
          y={s.y + (q === 0 ? 2 : q === 2 ? 12 : 7)}
          text-anchor="middle"
          style={`fill:${paint(s.state)}`}>{s.text}</text
        >{/each}
    {:else}
      <ellipse
        {cx}
        cy={cy + r * 0.3}
        rx={r * 1.08}
        ry={r * 0.6}
        fill="var(--sel)"
        fill-opacity=".05"
        stroke="var(--sel)"
        stroke-opacity=".3"
        stroke-dasharray="2 5"
      />
      {#if drawn && art}<image href={art} x={cx - r * 0.84} y={cy - r * 0.84} width={r * 1.68} height={r * 1.68} />{/if}
    {/if}
    {#each levels as [name, value], i (name)}
      {@const x = wide ? box.x : box.x + i * (box.w + 6)}{@const y = wide ? box.y + i * box.step : box.y}{@const s = level(value)}
      {#if jet}
        <rect {x} {y} width={box.w} height="48" class="box" style={s === "ok" || s === "off" ? "" : `stroke:${paint(s)}`} />
      {:else}<path d={cut(x, y, box.w, 48, 9, "br")} fill={`url(#${id}p)`} stroke={s === "ok" || s === "off" ? "var(--n)" : paint(s)} />{/if}
      <text class="s" x={x + 9} y={y + 17}>{name}</text>
      <text class="big" x={x + box.w - 9} y={y + (jet ? 25 : 26)} text-anchor="end" style={`fill:${paint(s)}`}>{m.whole(value)}%</text>
      <path d={`M${x + 9} ${y + 38}h${box.w - 18}`} stroke="var(--n)" stroke-width="4" /><path
        d={`M${x + 9} ${y + 38}h${Math.max(0.1, ((box.w - 18) * (value ?? 0)) / 100)}`}
        stroke={s === "ok" ? "var(--sel)" : paint(s)}
        stroke-width="4"
      />
    {/each}
    <text class="s" x={wide ? W - 10 : 10} y={wide ? H - 12 : 17} text-anchor={wide ? "end" : "start"}>{m.ship.slice(0, 16)}</text>
    {#if picture && !flat}<text class="credit" x={wide ? W - 10 : 10} y={wide ? H - 28 : 29} text-anchor={wide ? "end" : "start"}>FLEETYARDS.NET</text>{/if}
  </svg>
  {#if !jet}
    <div
      class="ship3d"
      style={`left:${((cx - r * 1.32) / W) * 100}%;top:${((cy - r * 1.12) / H) * 100}%;width:${((r * 2.64) / W) * 100}%;height:${((r * 2.24) / H) * 100}%`}
    >
      {#if solid}<Holo name={m.cls} tint={worn.look.ship} skin={worn.look.sel} yaw={0} pitch={34} zoom={0.86} sides={walls} bind:got />{/if}
    </div>
    <svg class="over" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {#each [[cx, cy - r * 0.86, "middle"], [cx + r * 1.3, cy + r * 0.62, "end"], [cx, cy + r * 1.1, "middle"], [cx - r * 1.3, cy + r * 0.62, "start"]] as [x, y, as], q (q)}
        <text class="n halo" {x} {y} text-anchor={as as "end"} style={`fill:${paint(rings[q].state)}`}>{rings[q].text}%</text>
      {/each}
    </svg>
  {/if}
</div>

<style>
  .drawn {
    position: relative;
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .over {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .ship3d {
    position: absolute;
  }
  /* "LOADING…": the flat ship is there meanwhile. */
  .ship3d :global(p) {
    display: none;
  }
  text {
    fill: var(--v);
  }
  .jet text {
    font-family: "CT Strokes", monospace;
  }
  .sc text {
    font-family: Electrolize, sans-serif;
    letter-spacing: 0.03em;
  }
  .s {
    font-size: 13px;
    fill: var(--l);
  }
  .credit {
    font-size: 8px;
    fill: var(--l);
    opacity: 0.8;
  }
  .n {
    font-size: 18px;
  }
  .big {
    font-size: 22px;
  }
  .jet .n {
    font-size: 19px;
  }
  .jet .big {
    font-size: 22px;
  }
  .thin {
    fill: none;
    stroke: var(--n);
    stroke-width: 1.2;
  }
  .box {
    fill: none;
    stroke: var(--n);
    stroke-width: 1.3;
  }
  .halo {
    paint-order: stroke;
    stroke: var(--deep);
    stroke-width: 4px;
    stroke-linejoin: round;
  }
</style>
