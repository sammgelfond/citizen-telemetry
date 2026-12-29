<script lang="ts">
  import { FUEL_METERS, HYDROGEN_PATH, QUANTUM_PATH, percent } from "../dashboard";
  import { formatMinutes, gmText, hydrogenText, type FuelEstimate } from "../fuel";

  /** The three tanks in one line each: what is left, and what it is worth. */
  let { values, estimate }: { values: Record<string, unknown>; estimate: FuelEstimate } = $props();

  function worth(path: string, level: number | null): string {
    if (path === HYDROGEN_PATH) {
      if (estimate.hydrogenMinutes !== null) return formatMinutes(estimate.hydrogenMinutes);
      return estimate.hydrogen ? hydrogenText(estimate.hydrogen) : "";
    }
    if (path === QUANTUM_PATH) return estimate.range ? gmText(estimate.range.now) : "";
    if (level === null) return "";
    if (values["vehicle.state.flight.instruments.boost.engaged"] === true) return "BOOSTING";
    return level >= 99 ? "READY" : "";
  }
</script>

<div class="e">
  {#each FUEL_METERS as meter (meter.path)}
    {@const level = percent(values[meter.path])}
    <div style={`--c:var(--${meter.path === QUANTUM_PATH ? "signal" : "accent"})`}>
      <span>{meter.label}</span><em>{worth(meter.path, level)}</em><strong>{level === null ? "—" : Math.round(level)}<small>%</small></strong>
      <svg viewBox="0 0 300 13" preserveAspectRatio="none" aria-hidden="true">
        {#each Array(60) as _, i (i)}
          <rect
            x={i * 5}
            width="3.2"
            y={i % 15 === 0 ? 0 : 3}
            height={i % 15 === 0 ? 13 : 7}
            class:on={(i + 0.5) / 60 <= (level ?? 0) / 100}
            class:low={i < 9}
          />
        {/each}
      </svg>
    </div>
  {/each}
</div>

<style>
  .e {
    display: grid;
    height: 100%;
    align-content: space-evenly;
    gap: 6px;
  }
  .e > div {
    display: grid;
    grid-template-columns: 1fr auto 3.125rem;
    align-items: baseline;
    gap: 3px 10px;
  }
  span {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }
  em {
    color: var(--c);
    font: 700 0.9rem var(--font-ui);
    font-style: normal;
  }
  strong {
    color: var(--text);
    font: 700 1.25rem/1 var(--font-ui);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  small {
    color: var(--muted);
    font-size: 0.7em;
  }
  svg {
    width: 100%;
    height: 12px;
    grid-column: 1 / -1;
  }
  rect {
    fill: color-mix(in srgb, var(--c) 20%, transparent);
  }
  rect.on {
    fill: var(--c);
  }
  rect.low:not(.on) {
    fill: color-mix(in srgb, var(--error) 45%, transparent);
  }
</style>
