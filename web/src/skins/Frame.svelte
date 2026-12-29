<script lang="ts">
  import { cut, pill, type Skin } from "./skin";

  /**
   * What is behind a widget, a card or a HUD in the look of the screens. `part`: a key to press, a glass that shows, a HUD.
   * `light`: the state of a key. It is drawn again only when its size or its state changes, never with the values.
   */
  let {
    skin,
    part,
    light = "none",
    hue = "var(--sel)",
    guard = false,
    shape = "rounded",
    solid = false
  }: {
    skin: Skin;
    part: "key" | "glass" | "plate" | "hud";
    light?: string;
    /** Its own colour, when it has one. */
    hue?: string;
    guard?: boolean;
    /** The shape the player chose for this widget. */
    shape?: "rounded" | "square" | "round";
    /** A HUD the game does not show through. */
    solid?: boolean;
  } = $props();
  let w = $state(0),
    h = $state(0);
  const id = $props.id();
  const round = $derived(shape === "round");
  const small = $derived(Math.min(w, h));
  const c = $derived(shape === "square" ? 2 : Math.max(6, Math.min(16, small * 0.13)));
  const edge = (gap: number, corner: number, where = "tlbr") =>
    round ? pill(gap, gap, w - 2 * gap, h - 2 * gap) : cut(gap, gap, w - 2 * gap, h - 2 * gap, corner, where);
  /** The corners of what is inside a jet's metal frame. */
  const inner = (gap: number, corner: number) => (round ? Math.max(0, small / 2 - gap) : corner);
  const inset = $derived(small < 60 ? 3.5 : small < 100 ? 5 : 7);
  const on = $derived(light === "on"),
    moving = $derived(light === "moving"),
    off = $derived(light === "off");
  const e = 0.75;
</script>

<div class={`frame ${skin} ${part} is-${light}`} class:guard class:solid style={`--hue:${hue}`} bind:clientWidth={w} bind:clientHeight={h} aria-hidden="true">
  {#if w && h}
    <svg viewBox={`0 0 ${w} ${h}`}>
      <defs>
        <radialGradient id={`${id}g`} cx=".5" cy=".42" r=".8"
          ><stop offset="0" style="stop-color:var(--glass2)" /><stop offset="1" style="stop-color:var(--glass)" /></radialGradient
        >
        {#if skin === "jet"}
          <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#33373a" /><stop offset=".07" stop-color="#1f2224" /><stop offset="1" stop-color="#111314" />
          </linearGradient>
        {:else}
          <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style="stop-color:var(--lit);stop-opacity:.1" /><stop offset="1" style="stop-color:var(--lit);stop-opacity:.42" />
          </linearGradient>
          <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"
            ><stop offset="0" style="stop-color:var(--bar);stop-opacity:.46" /><stop
              offset="1"
              style="stop-color:var(--bar);stop-opacity:.12"
            /></linearGradient
          >
          <linearGradient id={`${id}t`}>
            <stop offset="0" style="stop-color:var(--sel);stop-opacity:.15" /><stop offset=".2" style="stop-color:var(--sel)" /><stop
              offset=".62"
              style="stop-color:var(--sel);stop-opacity:.45"
            />
            <stop offset=".64" style="stop-color:var(--v)" /><stop offset=".84" style="stop-color:var(--v)" /><stop
              offset=".86"
              style="stop-color:var(--sel);stop-opacity:.45"
            /><stop offset="1" style="stop-color:var(--sel);stop-opacity:.15" />
          </linearGradient>
          <pattern id={`${id}h`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"
            ><path d="M0 0V8" style="stroke:var(--n);stroke-width:2.4;opacity:.42" /></pattern
          >
          <pattern id={`${id}w`} width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"
            ><path d="M0 0V18" style="stroke:var(--warn);stroke-width:9;opacity:.2" /></pattern
          >
          <pattern id={`${id}s`} width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 .5H3" stroke="#000" stroke-opacity=".2" /></pattern>
        {/if}
      </defs>
      {#if skin === "jet"}
        {#if part === "hud"}
          <rect x=".75" y=".75" width={w - 1.5} height={h - 1.5} rx="9" class="glass-hud" />
        {:else}
          <!-- A key of a jet: a metal frame, and its cap, a lamp behind the letters. A glass: the same frame around a screen. -->
          <path d={edge(e, Math.min(9, c), "tltrbrbl")} fill={`url(#${id}m)`} stroke="#43484b" />
          {#if small > 120 && !round}
            {#each [[7, 7], [w - 7, 7], [7, h - 7], [w - 7, h - 7]] as [x, y] (`${x} ${y}`)}<circle
                cx={x}
                cy={y}
                r="2.6"
                fill="#0a0b0c"
                stroke="#4d5356"
              /><path d={`M${x - 1.6} ${y - 1.6}L${x + 1.6} ${y + 1.6}`} stroke="#666d71" />{/each}
          {/if}
          {#if part === "key"}
            <rect class="cap" x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} rx={inner(inset, 4)} />
            {#if !round}<path class="shine" d={`M${inset + 4} ${inset + 1.2}H${w - inset - 4}`} />{/if}
          {:else if part === "glass"}
            <rect x={inset - 1} y={inset - 1} width={w - inset * 2 + 2} height={h - inset * 2 + 2} rx={inner(inset - 1, 9)} fill="#050607" stroke="#000" />
            <rect x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} rx={inner(inset, 8)} fill={`url(#${id}g)`} />
          {/if}
        {/if}
      {:else if part === "hud"}
        <path d={cut(e, e, w - 2 * e, h - 2 * e, 13)} class="glass-hud" />
        <path d={cut(e, e, w - 2 * e, h - 2 * e, 13)} fill={`url(#${id}p)`} opacity=".7" />
        <path d={`M${13} 1H${w - 1}`} stroke={`url(#${id}t)`} stroke-width="2.4" />
        <path d={`M1 ${h - 22}V${h - 1}H22M${w - 1} ${h - 34}V${h - 13}`} class="corner" />
      {:else if part === "glass" || part === "plate"}
        <path d={edge(e, c)} fill="var(--deep)" stroke="var(--rim)" />
        <path d={edge(e + 2, c)} fill={`url(#${id}g)`} stroke="var(--n)" />
        {#if !round}<path d={`M${c + 2} 1.6H${w - 2}`} stroke={`url(#${id}t)`} stroke-width="2.2" />{/if}
        <path d={edge(e, c)} fill={`url(#${id}s)`} />
      {:else}
        {@const d = edge(e + 0.5, c)}
        <path {d} fill="var(--deep)" />
        <path {d} class="body" fill={on ? `url(#${id}l)` : moving ? `url(#${id}w)` : off ? `url(#${id}h)` : `url(#${id}p)`} />
        {#if on}<path {d} fill={`url(#${id}s)`} />{/if}
        <path {d} class="edge" />
        {#if small > 62 && !round}
          <path class="corner" d={`M${w - 15} 5.5H${w - 5.5}V15M5.5 ${h - 15}V${h - 5.5}H15`} />
        {/if}
      {/if}
    </svg>
  {/if}
</div>

<style>
  .frame {
    position: absolute;
    inset: 0;
    pointer-events: none;
    --lit: var(--hue);
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  path,
  rect,
  circle {
    vector-effect: non-scaling-stroke;
  }
  /* jet */
  .cap {
    fill: #0a0b0c;
    stroke: #363b3e;
  }
  .shine {
    stroke: #ffffff1c;
  }
  .is-on .cap {
    fill: color-mix(in srgb, var(--ok) 17%, #050706);
    stroke: color-mix(in srgb, var(--ok) 60%, #0a0b0c);
  }
  .is-moving .cap {
    fill: color-mix(in srgb, var(--warn) 22%, #080705);
    stroke: var(--warn);
  }
  .guard .cap {
    fill: color-mix(in srgb, var(--bad) 14%, #070505);
    stroke: color-mix(in srgb, var(--bad) 55%, #0a0b0c);
  }
  .jet .glass-hud {
    fill: color-mix(in srgb, var(--glass) 76%, transparent);
    stroke: color-mix(in srgb, var(--l) 46%, transparent);
  }
  .jet.solid .glass-hud {
    fill: var(--glass);
  }
  /* sc */
  .edge {
    fill: none;
    stroke: color-mix(in srgb, var(--hue) 46%, var(--deep));
    stroke-width: 1.3;
  }
  .is-off .edge {
    stroke: color-mix(in srgb, var(--l) 34%, var(--deep));
  }
  .is-on .edge {
    stroke: var(--hue);
    stroke-width: 1.8;
  }
  .is-moving .edge {
    stroke: var(--warn);
    stroke-width: 1.8;
  }
  .guard .edge {
    stroke: color-mix(in srgb, var(--bad) 75%, var(--deep));
  }
  .corner {
    fill: none;
    stroke: var(--hue);
    stroke-width: 1.5;
    opacity: 0.6;
  }
  .is-on .corner {
    stroke: var(--v);
    opacity: 1;
  }
  .is-off .corner {
    opacity: 0.3;
  }
  .is-moving .corner {
    stroke: var(--warn);
  }
  .frame.guard .corner {
    stroke: var(--bad);
  }
  .sc .glass-hud {
    fill: color-mix(in srgb, var(--deep) 74%, transparent);
    stroke: color-mix(in srgb, var(--sel) 55%, transparent);
    stroke-width: 1.2;
  }
  .sc.solid .glass-hud {
    fill: var(--deep);
  }
  .hud .corner {
    stroke: var(--sel);
    stroke-width: 2.4;
    opacity: 1;
  }
</style>
