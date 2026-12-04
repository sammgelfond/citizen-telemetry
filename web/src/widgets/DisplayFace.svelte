<script lang="ts">
  import { barSegments, displayKind, displayReading, fullDisplay, safeColor, thresholdRanges, type CockpitButton } from "../cockpit";

  /**
   * Display: shows one telemetry value on a small instrument screen, as a number, a status name,
   * a bar, a row of coloured blocks, a graduated gauge with a needle, or a lamp. Its colour
   * thresholds tint the reading (and may make it blink). It never presses a key.
   */
  let {
    button,
    label,
    values,
    format
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
  } = $props();

  const display = $derived(fullDisplay(button.display));
  const kind = $derived(displayKind(display));
  const reading = $derived(displayReading(button, values, format));
  const percent = $derived(reading.percent ?? 0);
  // The threshold's colour replaces the accent on the reading, the fill and the lamp.
  const color = $derived(safeColor(reading.threshold?.color));
  const tint = $derived(color ? `--reading:${color}` : "");
  const statusName = $derived(kind === "status" ? reading.threshold?.label ?? "" : "");
  const ranges = $derived(display.style === "gauge" ? thresholdRanges(display) : []);
  const blocks = $derived(kind === "segments" ? barSegments(display, reading.percent) : []);

  // Gauge geometry: a half circle centred on (60, 58).
  const CX = 60;
  const CY = 58;
  const R = 46;
  function point(fraction: number, radius: number): [number, number] {
    const angle = Math.PI * (1 - fraction);
    return [CX + radius * Math.cos(angle), CY - radius * Math.sin(angle)];
  }
  const ticks = Array.from({ length: 21 }, (_, index) => {
    const fraction = index / 20;
    const major = index % 2 === 0;
    const [x1, y1] = point(fraction, major ? R - 9 : R - 5);
    const [x2, y2] = point(fraction, R);
    return { x1, y1, x2, y2, major };
  });
  const endLabel = (value: number | null, fallback: string) =>
    value === null ? fallback : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, notation: "compact" }).format(value);
</script>

<div class="face" title="Shows a value from the game">
  <span class="label">{label}</span>
  <div class="screen" class:missing={reading.missing} class:blink={reading.threshold?.blink} style={tint}>
    {#if display.style === "gauge"}
      <svg viewBox="0 0 120 84" aria-hidden="true">
        <path class="arc" d={`M${CX - R} ${CY} A${R} ${R} 0 0 1 ${CX + R} ${CY}`} />
        <!-- Each threshold as a coloured band outside the scale, like a red line. -->
        {#each ranges as range (range.threshold.from)}
          <path class="band" pathLength="100"
            style={`stroke:${safeColor(range.threshold.color)};stroke-dasharray:${range.end - range.start} 100;stroke-dashoffset:${-range.start}`}
            d={`M${CX - R - 3} ${CY} A${R + 3} ${R + 3} 0 0 1 ${CX + R + 3} ${CY}`} />
        {/each}
        <path class="arc-fill" pathLength="100" style={`stroke-dasharray:${percent} 100`}
          d={`M${CX - R + 4} ${CY} A${R - 4} ${R - 4} 0 0 1 ${CX + R - 4} ${CY}`} />
        {#each ticks as tick, index (index)}
          <line class="tick" class:major={tick.major} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} />
        {/each}
        <text class="end" x={CX - R} y={CY + 9}>{endLabel(display.min, "0")}</text>
        <text class="end" x={CX + R} y={CY + 9}>{endLabel(display.max, "100%")}</text>
        <g class="needle" style={`transform:rotate(${-90 + percent * 1.8}deg)`}>
          <path d={`M${CX - 2} ${CY} L${CX} ${CY - R + 6} L${CX + 2} ${CY} Z`} />
        </g>
        <circle class="hub" cx={CX} cy={CY} r="4" />
        <text class="value" x={CX} y="80">{reading.text}</text>
      </svg>
    {:else if display.style === "lamp"}
      <span class="big-lamp" class:lit={reading.lit} aria-hidden="true"></span>
      <strong class="reading small" style={`--chars:${reading.text.length}`}>{reading.text}</strong>
    {:else if statusName}
      <!-- A status display: the threshold's name, the number under it. -->
      <strong class="reading status" style={`--chars:${statusName.length}`}>{statusName}</strong>
      <span class="reading small" style={`--chars:${reading.text.length}`}>{reading.text}</span>
    {:else}
      <strong class="reading" style={`--chars:${reading.text.length}`}>{reading.text}</strong>
      {#if kind === "segments"}
        <span class="segments" aria-hidden="true">
          {#each blocks as block, index (index)}
            <i class:lit={block.lit} style={block.color ? `--block:${block.color}` : ""}></i>
          {/each}
        </span>
      {:else if display.style === "bar"}
        <span class="bar"><b style={`width:${percent}%`}></b></span>
      {/if}
    {/if}
  </div>
</div>

<style>
  .face {
    grid-template-rows: auto minmax(0, 1fr);
  }

  /* Short, wide displays: the name on the left, the screen on the right. */
  @container (max-height: 70px) and (min-width: 120px) {
    .face {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      align-items: center;
    }
  }

  /* A recessed instrument screen with faint scan lines. */
  .screen {
    /* cqi inside is the screen's width: readings fit it (see .reading). */
    container-type: inline-size;
    position: relative;
    justify-self: stretch;
    align-self: stretch;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: clamp(2px, 4cqmin, 8px);
    min-height: 0;
    padding: clamp(3px, 5cqmin, 10px);
    overflow: hidden;
    border: 1px solid #000c;
    border-radius: calc(var(--radius) * 0.6);
    background: var(--w-screen, #0d0e0b);
    box-shadow: inset 0 2px 6px #000d, 0 1px 0 #ffffff12;
    --tint: var(--reading, var(--widget-accent));
    --glow: color-mix(in srgb, var(--tint) 75%, #fff);
  }

  .screen::after {
    content: "";
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(0deg, #ffffff07 0 1px, transparent 1px 3px);
    pointer-events: none;
  }

  /* The reading shrinks to the screen's width instead of ending in "…": "212.4 m/s" stays whole.
     A monospace character is about 0.62 em wide. */
  .reading {
    --fit: calc(96cqi / (var(--chars, 1) * 0.62));
    max-width: 100%;
    overflow: hidden;
    color: var(--glow);
    font: 700 min(calc(clamp(12px, 22cqmin, 72px) * var(--text-scale, 1)), var(--fit)) / 1 "Cascadia Code", Consolas, monospace;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
    text-overflow: ellipsis;
    text-shadow: 0 0 8px color-mix(in srgb, var(--tint) 60%, transparent);
    white-space: nowrap;
  }

  .reading.small {
    font-size: min(calc(clamp(9px, 10cqmin, 26px) * var(--text-scale, 1)), var(--fit));
  }

  .reading.status {
    font-family: var(--w-font, inherit);
    letter-spacing: 0.08em;
  }

  /* A row of blocks, lit up to the value, each in the colour of its threshold. */
  .segments {
    display: flex;
    gap: clamp(1px, 1.6cqmin, 4px);
    width: 100%;
    height: clamp(6px, 12cqmin, 22px);
  }

  .segments i {
    flex: 1;
    border-radius: 1px;
    background: color-mix(in srgb, var(--block, var(--widget-accent)) 14%, #000);
  }

  .segments i.lit {
    background: var(--block, var(--widget-accent));
    box-shadow: 0 0 6px color-mix(in srgb, var(--block, var(--widget-accent)) 70%, transparent);
  }

  .band {
    fill: none;
    stroke-width: 2.4;
    opacity: 0.9;
  }

  /* A threshold that asks for attention: the reading pulses. */
  .blink :is(.reading, .bar, .segments, .arc-fill, .needle, .big-lamp) {
    animation: blink 0.9s steps(2, jump-none) infinite;
  }

  @keyframes blink {
    to {
      opacity: 0.25;
    }
  }

  .missing .reading {
    color: var(--w-muted, var(--muted));
    text-shadow: none;
  }

  /* Ten LED segments. */
  .bar {
    position: relative;
    width: 100%;
    height: clamp(5px, 9cqmin, 18px);
    overflow: hidden;
    border-radius: 2px;
    background: color-mix(in srgb, var(--tint) 12%, #000);
  }

  .bar b {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--tint);
    box-shadow: 0 0 8px var(--tint);
    transition: width 0.3s ease;
  }

  .bar::after {
    content: "";
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(90deg, transparent 0 calc(10% - 2px), var(--w-screen, #0d0e0b) calc(10% - 2px) 10%);
  }

  svg {
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .arc,
  .arc-fill {
    fill: none;
    stroke-linecap: butt;
  }

  .arc {
    stroke: #ffffff1f;
    stroke-width: 1.2;
  }

  .arc-fill {
    stroke: var(--tint);
    stroke-width: 4;
    opacity: 0.85;
    transition: stroke-dasharray 0.4s ease;
  }

  .tick {
    stroke: #ffffff55;
    stroke-width: 0.8;
  }

  .tick.major {
    stroke: #ffffffaa;
    stroke-width: 1.4;
  }

  .end {
    fill: var(--w-muted, var(--muted));
    font: 600 6.5px "Cascadia Code", Consolas, monospace;
    text-anchor: middle;
  }

  /* The needle swings past the value and settles. */
  .needle {
    transform-box: view-box;
    transform-origin: 60px 58px;
    transition: transform 0.7s cubic-bezier(0.3, 1.45, 0.5, 1);
  }

  .needle path {
    fill: #ff6b4a;
    filter: drop-shadow(0 0 2px #ff6b4a88);
  }

  .hub {
    fill: #2a2a24;
    stroke: #8d8a7c;
    stroke-width: 1;
  }

  .value {
    fill: var(--glow);
    font: 700 12px "Cascadia Code", Consolas, monospace;
    text-anchor: middle;
  }

  /* A lamp in its chrome bezel. */
  .big-lamp {
    width: clamp(14px, 28cqmin, 80px);
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, #4a4b43, #24251f 70%);
    box-shadow: 0 0 0 3px #3a3a33, 0 0 0 4px #000, inset 0 2px 4px #000a;
  }

  .big-lamp.lit {
    background: radial-gradient(circle at 40% 35%, #fff, var(--reading, var(--widget-light)) 45%, color-mix(in srgb, var(--reading, var(--widget-light)) 60%, #000));
    box-shadow: 0 0 0 3px #3a3a33, 0 0 0 4px #000, 0 0 16px var(--reading, var(--widget-light));
  }

  .missing .big-lamp {
    background: transparent;
    box-shadow: 0 0 0 3px #3a3a33, 0 0 0 4px #000;
  }

  @media (prefers-reduced-motion: reduce) {
    .needle,
    .arc-fill,
    .bar b {
      transition: none;
    }

    /* No pulse: the threshold's colour is enough. */
    .blink :is(.reading, .bar, .segments, .arc-fill, .needle, .big-lamp) {
      animation: none;
    }
  }
</style>
