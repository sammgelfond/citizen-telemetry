<script lang="ts">
  import { num, zeroG } from "./instruments";
  import { locationView } from "./location";

  let {
    values,
    place = true
  }: {
    values: Record<string, unknown>;
    /** False: without where the player is (PILOT & AIR: NOW says it). */
    place?: boolean;
  } = $props();

  const breathable = $derived(values["actor.environment.breathable_atmosphere"]);
  const temperature = $derived(num(values["actor.environment.external_temperature"]));
  const radiation = $derived(num(values["actor.environment.ambient_radiation_rate"]));
  const gravity = $derived(num(values["actor.vitals.gravity"]));
  const pressure = $derived(num(values["actor.vitals.pressure"]));
  // Only from game versions that send the player's location (not LIVE today).
  const location = $derived(place ? locationView(values) : null);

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

<div class="environment" class:whole={place}>
  {#if location}
    <div class="location">
      <div class="where">
        {#if location.around.length}<small>{location.around.join(" › ")} ›</small>{/if}
        <strong>{location.place ?? "LOCATION —"}</strong>
        {#if location.jurisdiction}<span>· {location.jurisdiction}</span>{/if}
      </div>
      <div class="flags">
        {#if location.armistice}<em class="armistice">ARMISTICE ZONE</em>{/if}
        {#if location.crimeStat !== null}
          <em class="crime" class:wanted={location.crimeStat > 0}>CRIMESTAT {location.crimeStat}</em>
        {/if}
      </div>
    </div>
  {/if}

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
  .location {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding-bottom: 6px;
    border-bottom: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
  }

  .where {
    display: flex;
    flex: 1 1 12em;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .where strong {
    flex-shrink: 0;
    max-width: 100%;
  }

  .where small,
  .where span {
    min-width: 0;
  }

  .where small,
  .where span,
  .where strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flags {
    display: flex;
    gap: 6px;
  }

  .flags em {
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font-size: 0.62rem;
    font-style: normal;
    font-weight: 700;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  .flags .armistice {
    border-color: var(--signal);
    color: var(--signal);
  }

  .flags .crime.wanted {
    border-color: var(--error);
    color: var(--error);
  }

  .environment {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 10px;
    font-family: var(--font-mono);
  }

  small,
  span {
    color: var(--muted);
    font-size: 0.62rem;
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
    text-align: center;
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

  .head small {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .head strong {
    white-space: nowrap;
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

  /* A low card on the DASHBOARD (`card`, app.css). Wide: the air and the temperature side by side. */
  @container card (max-height: 14.75rem) and (min-width: 24rem) {
    .whole {
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: 8px 14px;
    }

    .whole > :is(.location, .grid) {
      grid-column: 1 / -1;
    }

    .whole > .air {
      align-content: center;
      padding-block: 4px;
    }
  }

  /* Narrow: a line for each value, without its box. */
  @container card ((max-height: 16.2rem) and (max-width: 24rem)) or ((max-height: 19rem) and (max-width: 15.5rem)) {
    .whole {
      gap: 7px;
    }

    .whole > .air {
      padding-block: 5px;
    }

    .whole .ends {
      display: none;
    }

    .whole > .grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 3px;
    }

    .whole > .grid > div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      padding: 0;
      border: 0;
      background: none;
    }
  }
</style>
