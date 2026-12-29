<script lang="ts">
  import { zoneIdOf } from "../cards";
  import type { Model } from "../mfd/model";
  import SystemIcon from "../visuals/SystemIcon.svelte";
  import type { Skin } from "./skin";
  /** SHIP SYSTEMS: the caution lights of a jet, or the alert keys of a Star Citizen ship. Those with a key press it. */
  let {
    m,
    skin,
    zones = {},
    onzone
  }: { m: Model; skin: Skin; zones?: Record<string, { title: string; disabled: boolean }>; onzone: (id: string) => void } = $props();
  /** Short names: a tile is small. */
  const NAMES: Record<string, string> = {
    PWR: "POWER",
    WPN: "WEAPONS",
    THR: "THRUST",
    SHLD: "SHIELDS",
    COOL: "COOLING",
    QDRV: "QUANTUM",
    RADR: "RADAR",
    PROX: "PROXIMITY",
    HIT: "HIT",
    MISL: "MISSILE"
  };
  const ALERT = ["PROX", "HIT", "MISL"];
  const word = (code: string, state: string) =>
    state === "bad" ? "ALERT" : state === "warn" ? "CAUTION" : state === "ok" ? "NORMAL" : ALERT.includes(code) ? "CLEAR" : "OFF";
</script>

<div class={`systems ${skin}`}>
  {#each m.lamps as lamp (lamp.code)}
    {@const zone = zones[zoneIdOf(lamp.code)]}
    <svelte:element
      this={zone ? "button" : "div"}
      class={`lamp is-${lamp.state}`}
      class:zone={!!zone}
      class:blink={lamp.flash}
      title={zone?.title ?? lamp.label}
      disabled={zone?.disabled || undefined}
      role={zone ? undefined : "img"}
      aria-label={`${lamp.label}: ${word(lamp.code, lamp.state)}`}
      onclick={() => zone && onzone(zoneIdOf(lamp.code))}
    >
      <span class="top"><b>{lamp.code}</b><span class="icon"><SystemIcon code={lamp.code} /></span></span>
      <small>{NAMES[lamp.code]}</small><i>{word(lamp.code, lamp.state)}</i>
    </svelte:element>
  {/each}
</div>

<style>
  .systems {
    container-type: size;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
    gap: 6px;
    width: 100%;
    height: 100%;
    padding: 2px;
  }
  .lamp {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: clamp(5px, 4cqh, 11px) clamp(6px, 1.4cqw, 12px);
    border: 0;
    color: var(--v);
    text-align: left;
    font: inherit;
  }
  .zone {
    cursor: pointer;
    touch-action: manipulation;
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    width: 100%;
  }
  .icon {
    flex: none;
    width: clamp(18px, 11cqh, 32px);
    height: clamp(18px, 11cqh, 32px);
    color: var(--l);
  }
  .icon :global(svg) {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .icon :global(.dot) {
    fill: currentColor;
    stroke: none;
  }
  b {
    font-weight: 400;
    font-size: clamp(min(14px, 4.6cqw), min(9.5cqh, 3.2cqw), 27px);
    line-height: 1;
  }
  small {
    color: var(--l);
    font-size: clamp(9px, min(4.6cqh, 1.7cqw), 13px);
    white-space: nowrap;
  }
  i {
    font-style: normal;
    color: var(--l);
    font-size: clamp(9px, min(4.8cqh, 1.8cqw), 14px);
    white-space: nowrap;
  }
  .jet {
    font-family: "CT Strokes", monospace;
  }
  .jet .lamp {
    border: 1px solid #363b3e;
    border-radius: 4px;
    background: #0a0b0c;
  }
  .jet .zone {
    border: 1px solid #4d5356;
    box-shadow:
      inset 0 1px #ffffff1a,
      0 2px 0 #000,
      inset 0 0 0 3px #17191b;
  }
  .jet .is-warn {
    background: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 60%, #fff);
  }
  .jet .is-bad {
    background: var(--bad);
    border-color: color-mix(in srgb, var(--bad) 55%, #fff);
  }
  .jet .is-warn,
  .jet .is-warn :is(b, small, i, .icon) {
    color: #1a1000;
  }
  .jet .is-bad,
  .jet .is-bad :is(b, small, i, .icon) {
    color: #fff;
  }
  .jet .is-warn,
  .jet .is-bad {
    font-weight: 700;
  }
  .jet :is(.is-warn, .is-bad) b {
    font-weight: 700;
  }
  .jet .is-ok i {
    color: var(--ok);
  }
  .jet .is-off b {
    color: color-mix(in srgb, var(--l) 80%, #000);
  }
  .sc {
    font-family: Electrolize, sans-serif;
  }
  .sc .lamp {
    border: 1.5px solid color-mix(in srgb, var(--l) 34%, var(--deep));
    border-radius: 8px;
    background: linear-gradient(color-mix(in srgb, var(--bar) 34%, transparent), color-mix(in srgb, var(--bar) 10%, transparent));
  }
  .sc .is-ok {
    border-color: var(--sel);
  }
  .sc .is-ok .icon {
    color: var(--sel);
  }
  .sc .is-ok i {
    color: var(--sel);
  }
  .sc .is-off {
    background: repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, var(--n) 40%, transparent) 5px 7px);
  }
  .sc .is-off b {
    color: var(--l);
  }
  .sc .is-warn {
    border-color: var(--warn);
    background: var(--warn);
  }
  .sc .is-bad {
    border-color: var(--bad);
    background: var(--bad);
  }
  .sc .is-warn :is(b, small, i, .icon),
  .sc .is-bad :is(b, small, i, .icon) {
    color: #120600;
  }
  .sc .zone::after {
    content: "";
    position: absolute;
    right: 6px;
    bottom: 6px;
    border: 4px solid;
    border-color: transparent var(--sel) var(--sel) transparent;
    opacity: 0.8;
  }
  .zone:hover {
    filter: brightness(1.25);
  }
  .blink {
    animation: blink 0.8s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.45;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blink {
      animation: none;
    }
  }
  @container (max-width: 420px) {
    .icon {
      display: none;
    }
  }
  @container (max-height: 190px) {
    small {
      display: none;
    }
  }
  @container (max-height: 100px) {
    i {
      display: none;
    }
    .lamp {
      justify-content: center;
    }
  }
</style>
