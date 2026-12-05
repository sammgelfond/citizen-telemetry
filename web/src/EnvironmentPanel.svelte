<script lang="ts">
  import { num, zeroG } from "./instruments";

  let { values }: { values: Record<string, unknown> } = $props();

  const breathable = $derived(values["actor.environment.breathable_atmosphere"]);
  const temperature = $derived(num(values["actor.environment.external_temperature"]));
  const radiation = $derived(num(values["actor.environment.ambient_radiation_rate"]));
  const gravity = $derived(num(values["actor.vitals.gravity"]));
  const pressure = $derived(num(values["actor.vitals.pressure"]));

  // Temperature scale in °C, from very cold to very hot; the band in the middle is comfortable.
  const COLD = -60;
  const HOT = 80;
  const marker = $derived(temperature === null ? null : Math.max(0, Math.min(100, ((temperature - COLD) / (HOT - COLD)) * 100)));
  const temperatureTone = $derived(temperature === null ? "" : temperature < -10 ? "cold" : temperature > 45 ? "hot" : "mild");

  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  function show(value: number | null): string {
    return value === null ? "—" : number.format(value);
  }
</script>

<div class="environment">
  <div class="air" class:ok={breathable === true} class:bad={breathable === false}>
    <small>AIR</small>
    <strong>{breathable === true ? "BREATHABLE" : breathable === false ? "NOT BREATHABLE" : "—"}</strong>
  </div>

  <div class="temperature {temperatureTone}">
    <div class="head">
      <small>OUTSIDE TEMPERATURE</small>
      <strong>{temperature === null ? "—" : `${temperature.toFixed(1)} °C`}</strong>
    </div>
    <div class="scale">
      <i class="comfort" style={`left:${((0 - COLD) / (HOT - COLD)) * 100}%;width:${(30 / (HOT - COLD)) * 100}%`}></i>
      {#if marker !== null}<b style={`left:${marker}%`}></b>{/if}
    </div>
    <div class="ends"><span>COLD</span><span>HOT</span></div>
  </div>

  <div class="grid">
    <div class:warn={radiation !== null && radiation > 0}>
      <small>RADIATION</small>
      <strong>{radiation === null ? "—" : radiation === 0 ? "NONE" : show(radiation)}</strong>
    </div>
    <div>
      <small>GRAVITY</small>
      <strong>{zeroG(gravity) ? "ZERO-G" : show(gravity)}</strong>
    </div>
    <div>
      <small>PRESSURE</small>
      <strong>{show(pressure)}</strong>
    </div>
  </div>
</div>

<style>
  .environment {
    display: grid;
    align-content: start;
    gap: 10px;
    font-family: var(--font-mono);
  }

  small,
  span {
    color: var(--muted);
    font-size: 0.56rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  strong {
    color: var(--text);
    font-size: 0.82rem;
    font-variant-numeric: tabular-nums;
  }

  .air {
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .air strong {
    font-size: 0.95rem;
    letter-spacing: 0.08em;
  }

  .air.ok {
    border-color: color-mix(in srgb, var(--signal) 56%, black);
    background: color-mix(in srgb, var(--signal) 7%, transparent);
  }

  .air.ok strong {
    color: var(--signal);
  }

  .air.bad {
    border-color: color-mix(in srgb, var(--error) 47%, var(--panel));
    background: color-mix(in srgb, var(--error) 8%, transparent);
  }

  .air.bad strong {
    color: var(--error);
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }

  .cold strong {
    color: var(--ink-cold);
  }

  .hot strong {
    color: var(--warning);
  }

  .scale {
    position: relative;
    height: 8px;
    margin-top: 6px;
    border-radius: calc(4px * var(--round));
    background: linear-gradient(90deg, #5a8fc0, color-mix(in srgb, var(--background) 16%, var(--edge)) 35%, color-mix(in srgb, var(--background) 16%, var(--edge)) 65%, #c0784a);
  }

  .comfort {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--signal) 33%, transparent);
  }

  .scale b {
    position: absolute;
    top: -3px;
    width: 4px;
    height: 14px;
    margin-left: -2px;
    border-radius: calc(2px * var(--round));
    background: var(--text);
    box-shadow: 0 0 6px #0008;
    transition: left 0.4s ease;
  }

  .ends {
    display: flex;
    justify-content: space-between;
    margin-top: 3px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
    gap: 6px;
  }

  .grid > div {
    display: grid;
    gap: 3px;
    padding: 7px 8px;
    border: 1px solid color-mix(in srgb, var(--text) 6%, transparent);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .grid > div.warn strong {
    color: var(--warning);
  }
</style>
