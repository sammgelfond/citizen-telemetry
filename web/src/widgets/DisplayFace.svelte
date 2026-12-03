<script lang="ts">
  import { displayReading, type CockpitButton } from "../cockpit";

  /** Display: shows one telemetry value as a number, a bar, a gauge or a lamp. It never presses a key. */
  let {
    button,
    values,
    format
  }: {
    button: CockpitButton;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
  } = $props();

  const reading = $derived(displayReading(button, values, format));
</script>

<div class="face" title="Shows a value from the game">
  <span class="label">{button.label}</span>
  {#if button.display.style === "gauge"}
    <svg viewBox="0 0 120 70" aria-hidden="true">
      <path d="M12 62 A48 48 0 0 1 108 62" class="track" />
      <path d="M12 62 A48 48 0 0 1 108 62" pathLength="100" class="fill" style={`stroke-dasharray:${reading.percent ?? 0} 100`} />
      <text x="60" y="58" class="value">{reading.text}</text>
    </svg>
  {:else if button.display.style === "lamp"}
    <span class="big-lamp" class:lit={reading.lit} class:missing={reading.missing} aria-hidden="true"></span>
    <strong class="reading small">{reading.text}</strong>
  {:else}
    <strong class="reading" class:missing={reading.missing}>{reading.text}</strong>
    {#if button.display.style === "bar"}
      <span class="bar"><b style={`width:${reading.percent ?? 0}%`}></b></span>
    {/if}
  {/if}
</div>

<style>
  .face {
    grid-template-rows: auto minmax(0, 1fr);
  }

  .reading {
    align-self: center;
    max-width: 100%;
    overflow: hidden;
    color: var(--text);
    font: 700 calc(clamp(12px, 24cqmin, 72px) * var(--text-scale, 1)) / 1 "Bahnschrift", "Segoe UI", sans-serif;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .reading.small {
    justify-self: center;
    font-size: calc(clamp(9px, 10cqmin, 26px) * var(--text-scale, 1));
  }

  .reading.missing {
    color: var(--muted);
  }

  .bar {
    position: relative;
    align-self: end;
    width: 100%;
    height: clamp(4px, 7cqmin, 16px);
    overflow: hidden;
    border-radius: 999px;
    background: #33342e;
  }

  .bar b {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 999px;
    background: var(--widget-accent);
    transition: width 0.3s ease;
  }

  svg {
    justify-self: center;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .track,
  .fill {
    fill: none;
    stroke-linecap: round;
    stroke-width: 9;
  }

  .track {
    stroke: #33342e;
  }

  .fill {
    stroke: var(--widget-accent);
    transition: stroke-dasharray 0.3s ease;
  }

  .value {
    fill: var(--text);
    font: 700 15px "Bahnschrift", "Segoe UI", sans-serif;
    text-anchor: middle;
  }

  .big-lamp {
    justify-self: center;
    align-self: center;
    width: clamp(14px, 30cqmin, 80px);
    aspect-ratio: 1;
    border: 1px solid #00000080;
    border-radius: 50%;
    background: #34352f;
    box-shadow: inset 0 1px 3px #00000080;
  }

  .big-lamp.lit {
    background: var(--widget-light);
    box-shadow: 0 0 14px var(--widget-light), 0 0 3px #fff inset;
  }

  .big-lamp.missing {
    border-style: dashed;
    border-color: var(--muted);
    background: transparent;
  }

  /* Lamp style: the lamp, then the reading below it. */
  .face:has(.big-lamp) {
    grid-template-rows: auto minmax(0, 1fr) auto;
  }
</style>
