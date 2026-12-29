<script lang="ts">
  import { untrack } from "svelte";
  import { num } from "../instruments";
  import { gTrail } from "./gTrail.svelte";

  /** The G of the last two minutes, its peak, and where it starts to hurt. */
  let { values }: { values: Record<string, unknown> } = $props();

  const G = "vehicle.state.flight.instruments.g_meter.";
  const g = $derived(num(values[`${G}current`]));
  const top = $derived(num(values[`${G}max`]) || 12);
  $effect(() => {
    const now = g;
    untrack(() => gTrail.see(now));
  });

  const X = (part: number) => 24 + part * 266;
  const Y = (value: number) => 100 - (Math.max(0, Math.min(top, value)) / top) * 92;
  type Step = { x: number; g: number };
  /** A smooth line through the steps. */
  const curve = (run: Step[]) =>
    run
      .map((step, index) => {
        const to = `${X(step.x)} ${Y(step.g)}`;
        if (index === 0) return `M${to}`;
        const before = run[index - 1];
        const middle = (X(before.x) + X(step.x)) / 2;
        return `C${middle} ${Y(before.g)} ${middle} ${Y(step.g)} ${to}`;
      })
      .join("");
  const runs = $derived(gTrail.runs());
  const line = $derived(runs.map(curve).join(""));
  const under = $derived(runs.map((run) => `${curve(run)}L${X(run.at(-1)!.x)} 100L${X(run[0].x)} 100Z`).join(""));
  const peak = $derived(runs.flat().reduce<Step | null>((most, step) => (!most || step.g > most.g ? step : most), null));
</script>

<div class="g">
  <div>
    <strong>{g === null ? "—" : g.toFixed(1)}<small>g</small></strong>
    <dl>
      <dt>PEAK</dt>
      <dd>{peak ? peak.g.toFixed(1) : "—"}</dd>
      <dt>LIMIT</dt>
      <dd>{top}</dd>
    </dl>
  </div>
  <section>
    <svg viewBox="24 6 268 96" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="g-under" x2="0" y2="1">
          <stop offset="0" stop-color="var(--accent)" stop-opacity=".34" />
          <stop offset="1" stop-color="var(--accent)" stop-opacity="0" />
        </linearGradient>
        <pattern id="g-heavy" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.4" height="5" fill="var(--error)" opacity=".55" />
        </pattern>
      </defs>
      <rect x="24" y={Y(top)} width="266" height={Y(top * 0.8) - Y(top)} fill="url(#g-heavy)" />
      {#each [0, 0.25, 0.5, 0.75, 1] as part (part)}<path class="h" d={`M24 ${Y(top * part)}H290`} />{/each}
      <path d={under} fill="url(#g-under)" />
      <path class="l" d={line} />
      {#if peak}
        <path class="p" d={`M${X(peak.x)} ${Y(peak.g)}V100`} />
        <path class="dot" d={`M${X(peak.x)} ${Y(peak.g)}h.01`} />
      {/if}
      {#if g !== null}<path class="dot now" d={`M289 ${Y(g)}h.01`} />{/if}
    </svg>
    <i class="y">{top}</i><i class="y m">{(top / 2).toFixed(1)}</i><i class="y z">0</i><i class="x">2 MIN AGO</i><i class="x n">NOW</i>
  </section>
</div>

<style>
  .g {
    display: grid;
    height: 100%;
    min-height: 0;
    grid-template-columns: 4.625rem minmax(0, 1fr);
    gap: 8px;
  }
  .g > div {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  svg {
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  strong {
    color: var(--text);
    font: 700 2.1rem/1 var(--font-ui);
    font-variant-numeric: tabular-nums;
  }
  small {
    margin-left: 3px;
    color: var(--muted);
    font-size: 0.9rem;
  }
  dl {
    display: grid;
    grid-template-columns: auto auto;
    gap: 3px 8px;
    margin: 0;
    align-items: baseline;
  }
  dt {
    color: var(--muted);
    font: 600 0.56rem var(--font-mono);
    letter-spacing: 0.07em;
  }
  dd {
    margin: 0;
    color: var(--text);
    font: 700 0.9rem var(--font-ui);
    text-align: right;
  }
  .h {
    stroke: var(--edge);
    stroke-width: 0.7;
  }
  .l {
    fill: none;
    stroke: var(--accent-bright);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .p {
    stroke: var(--warning);
    stroke-width: 0.8;
    stroke-dasharray: 2 2;
  }
  path {
    vector-effect: non-scaling-stroke;
  }
  .dot {
    stroke: var(--warning);
    stroke-width: 6;
    stroke-linecap: round;
  }
  .dot.now {
    stroke: var(--accent-bright);
    stroke-width: 7;
  }
  section {
    position: relative;
    min-height: 0;
    padding: 4px 0 0.8125rem 1.25rem;
  }
  section svg {
    display: block;
  }
  i {
    position: absolute;
    color: var(--muted);
    font: 600 0.54rem var(--font-mono);
    font-style: normal;
  }
  .y {
    top: 0;
    right: calc(100% - 0.9375rem);
  }
  .m {
    top: calc(50% - 10px);
  }
  .z {
    top: auto;
    bottom: 0.6875rem;
  }
  .x {
    bottom: 0;
    left: 1.25rem;
  }
  .n {
    right: 0;
    left: auto;
  }
</style>
