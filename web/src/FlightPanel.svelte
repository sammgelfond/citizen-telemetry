<script lang="ts">
  import { centeredBar, gaugePercent, headingText, headingTicks, inSpace, isUnsetFloat, modeLabel, num, speedScale } from "./instruments";

  import { quantumView } from "./quantum";

  import type { ShipSpecs } from "./shipSpecs";

  let {
    values,
    specs = null,
    look = null
  }: {
    values: Record<string, unknown>;
    /** The flown ship's own specs (speeds), when the PC app has read them. */
    specs?: ShipSpecs | null;
    /** "number": the speed in big instead of the dial. */
    look?: string | null;
  } = $props();

  const I = "vehicle.state.flight.instruments.";
  const speed = $derived(num(values[`${I}speed`]));
  const mode = $derived(values["vehicle.state.master_mode.mode"]);
  const scale = $derived(speedScale(mode, speed, specs));
  const speedFill = $derived(speed === null ? 0 : Math.min(100, (Math.abs(speed) / scale) * 100));
  const vertical = $derived(num(values[`${I}vertical_speed_indicator`]));
  const verticalBar = $derived(centeredBar(vertical, 50));
  const g = $derived(num(values[`${I}g_meter.current`]));
  const gMax = $derived(num(values[`${I}g_meter.max`]));
  const gFill = $derived(g === null ? 0 : Math.min(100, (Math.abs(g) / (gMax && gMax > 0 ? gMax : 12)) * 100));
  const altitude = $derived(num(values[`${I}altitude`]));
  const ground = $derived(num(values[`${I}radar_altitude`]));
  const density = $derived(num(values[`${I}atmospheric_density`]));
  // In space the game reports "no value" for air density: that is space, not a missing reading.
  const noAir = $derived(isUnsetFloat(values[`${I}atmospheric_density`]));
  const heading = $derived(num(values[`${I}heading`]));
  const ticks = $derived(headingTicks(heading, 60));
  const boostEngaged = $derived(values[`${I}boost.engaged`] === true);
  const boostCritical = $derived(values[`${I}boost.critical`] === true);
  const boostReserves = $derived(gaugePercent(values[`${I}boost.reserves`]));
  // Only during a jump, and only from game versions that send quantum travel (not LIVE today).
  const quantum = $derived(quantumView(values));

  const metric = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  function show(value: number | null, format = metric): string {
    return value === null ? "—" : format.format(Math.abs(value) < 0.05 ? 0 : value);
  }
</script>

<div class="flight">
  <div class="dial">
    <div class="dial-head">
      <span class="mode">{modeLabel(mode)}</span>
    </div>
    {#if look === "number"}
      <div class="big"><strong style={`--length:${Math.max(3, whole.format(Math.abs(speed ?? 0)).length)}`}>{show(speed, whole)}</strong><small>M/S</small></div>
      <div class="track"><b style={`width:${speedFill}%`}></b></div>
    {:else}
    <svg viewBox="0 8 180 104" role="img" aria-label={`Speed ${show(speed)} metres per second`}>
      <path d="M18 98 A72 72 0 0 1 162 98" class="track" />
      <path d="M18 98 A72 72 0 0 1 162 98" pathLength="100" class="fill" style={`stroke-dasharray:${speedFill} 100`} />
      <g transform={`rotate(${-90 + speedFill * 1.8} 90 98)`}><line x1="90" y1="38" x2="90" y2="16" class="needle" /></g>
      <text x="90" y="77" class="number">{show(speed)}</text>
      <text x="90" y="91" class="unit">M/S</text>
    </svg>
    {/if}
    <div class="scale"><span>0</span><span>{whole.format(scale / 2)}</span><span>{whole.format(scale)}</span></div>
  </div>

  <div class="readouts">
    <div class="readout">
      <span>VERTICAL SPEED</span>
      <strong>{vertical !== null && vertical > 0.05 ? "▲ " : vertical !== null && vertical < -0.05 ? "▼ " : ""}{show(vertical)} <small>m/s</small></strong>
      <div class="track centered"><i class="zero"></i><b class:down={vertical !== null && vertical < 0} style={`left:${verticalBar.left}%;width:${verticalBar.width}%`}></b></div>
    </div>
    <div class="readout">
      <span>G-FORCE{#if gMax && gMax > 0} <em>MAX {show(gMax)}</em>{/if}</span>
      <strong>{show(g)} <small>g</small></strong>
      <div class="track"><b class:hot={gFill > 80} style={`width:${gFill}%`}></b></div>
    </div>
    <div class="readout">
      <span>ALTITUDE</span>
      <strong>{show(altitude, whole)} <small>m</small></strong>
      <span class="sub">GROUND <b>{ground === null ? "—" : `${show(ground, whole)} m`}</b></span>
    </div>
    <div class="readout">
      <span>ATMOSPHERE</span>
      <strong>{noAir || inSpace(density) ? "SPACE" : density === null ? "—" : metric.format(density)}</strong>
      <div class="track"><b style={`width:${density === null ? 0 : Math.min(100, (density / 1.3) * 100)}%`}></b></div>
    </div>
  </div>

  <div class="heading" aria-label={`Heading ${show(heading, whole)} degrees`}>
    <div class="tape">
      {#each ticks as tick (tick.bearing)}
        <span class="tick" class:major={tick.major} style={`left:${50 + (tick.offset / 60) * 50}%`}>
          {#if tick.label}<em class:cardinal={/^[NESW]+$/.test(tick.label)}>{tick.label}</em>{/if}
        </span>
      {/each}
      <i class="pointer"></i>
    </div>
    <strong>{heading === null ? "—" : `${headingText(heading)}°`}</strong>
  </div>

  <div class="boost" class:engaged={boostEngaged} class:critical={boostCritical}>
    <span>BOOST</span>
    <div class="track"><b style={`width:${boostReserves ?? 0}%`}></b></div>
    <strong>{boostReserves === null ? "—" : `${Math.round(boostReserves)}%`}</strong>
    <em>{boostCritical ? "CRITICAL" : boostEngaged ? "ENGAGED" : "READY"}</em>
  </div>

  {#if quantum}
    <div class="quantum {quantum.phase}">
      <span>QUANTUM</span>
      <strong class="destination">{quantum.destination ? `→ ${quantum.destination}` : "—"}</strong>
      {#if quantum.phase === "aligning"}
        <span class="part">SPOOL <b>{quantum.spool === null ? "—" : `${quantum.spool}%`}</b></span>
        <span class="part">CALIBRATION <b>{quantum.calibration === null ? "—" : `${quantum.calibration}%`}</b></span>
      {:else if quantum.phase === "traveling"}
        <span class="part">ETA <b>{quantum.eta ?? "—"}</b></span>
        <span class="part">LEFT <b>{quantum.distance ?? "—"}</b></span>
      {/if}
      <em>{quantum.label}</em>
    </div>
  {/if}
</div>

<style>
  .flight {
    display: grid;
    grid-template-columns: minmax(150px, 0.9fr) minmax(0, 1.4fr);
    grid-template-rows: auto auto auto;
    gap: 8px 12px;
    font-family: var(--font-mono);
  }

  span,
  small,
  em {
    color: var(--muted);
    font-size: 0.58rem;
    font-style: normal;
    letter-spacing: 0.08em;
  }

  /* Speed dial */
  .dial {
    display: grid;
    align-content: start;
    gap: 2px;
    padding-right: 10px;
    border-right: 1px solid var(--edge);
  }

  .dial-head {
    display: flex;
    justify-content: center;
    gap: 6px;
  }

  .mode {
    padding: 1px 8px;
    border: 1px solid var(--accent);
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font-weight: 700;
  }

  svg {
    width: 100%;
    max-height: 130px;
  }

  .track,
  .fill {
    fill: none;
    stroke-linecap: round;
    stroke-width: 9;
  }

  path.track {
    stroke: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  /* No transitions on the dials: values arrive up to 20 times a second. */
  .fill {
    stroke: var(--accent);
  }

  .needle {
    stroke: var(--text);
    stroke-linecap: round;
    stroke-width: 3;
  }

  .number {
    fill: var(--text);
    font: 700 21px var(--font-ui);
    text-anchor: middle;
  }

  .unit {
    fill: var(--muted);
    font-size: 8px;
    letter-spacing: 0.1em;
    text-anchor: middle;
  }

  .scale {
    display: flex;
    justify-content: space-between;
    padding: 0 6px;
    color: var(--muted);
    font-size: 0.56rem;
  }

  .big {
    display: grid;
    padding: 12px 0 10px;
    justify-items: center;
    container-type: inline-size;
  }

  .big strong {
    color: var(--text);
    font: 700 1rem/1 var(--font-ui);
    font-size: min(3.6rem, calc(150cqw / var(--length)));
    font-variant-numeric: tabular-nums;
  }

  /* Readouts */
  .readouts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    align-content: start;
  }

  .readout {
    display: grid;
    align-content: start;
    gap: 4px;
    min-width: 0;
    padding: 7px 8px;
    border: 1px solid color-mix(in srgb, var(--text) 6%, transparent);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .readout strong {
    overflow: hidden;
    color: var(--text);
    font: 700 1.05rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .readout strong small {
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 400;
    letter-spacing: 0;
  }

  .readout em {
    margin-left: 4px;
    color: color-mix(in srgb, var(--panel) 12%, color-mix(in srgb, var(--accent) 12%, var(--muted)));
  }

  .sub b {
    color: var(--text);
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0;
  }

  div.track {
    position: relative;
    height: 5px;
    overflow: hidden;
    border-radius: calc(3px * var(--round));
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  div.track b {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    border-radius: calc(3px * var(--round));
    background: var(--accent);
  }

  div.track b.down {
    background: var(--warning);
  }

  div.track b.hot {
    background: var(--warning);
  }

  .centered .zero {
    position: absolute;
    top: -1px;
    bottom: -1px;
    left: calc(50% - 1px);
    width: 2px;
    background: var(--muted);
  }

  /* Heading tape */
  .heading {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    gap: 10px;
  }

  .tape {
    position: relative;
    flex: 1 1 auto;
    height: 30px;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--text) 6%, transparent);
    border-radius: calc(6px * var(--round));
    background: linear-gradient(90deg, var(--background), transparent 18%, transparent 82%, var(--background)), color-mix(in srgb, var(--text) 2%, transparent);
  }

  .tick {
    position: absolute;
    bottom: 0;
    width: 1px;
    height: 6px;
    background: color-mix(in srgb, var(--background) 65%, color-mix(in srgb, var(--accent) 22%, var(--text)));
  }

  .tick.major {
    height: 10px;
    background: color-mix(in srgb, var(--panel) 12%, color-mix(in srgb, var(--accent) 12%, var(--muted)));
  }

  .tick em {
    position: absolute;
    bottom: 12px;
    left: 0;
    transform: translateX(-50%);
    color: color-mix(in srgb, var(--panel) 12%, color-mix(in srgb, var(--accent) 12%, var(--muted)));
    font-size: 0.56rem;
  }

  .tick em.cardinal {
    color: var(--accent-bright);
    font-weight: 700;
  }

  .pointer {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(50% - 1px);
    width: 2px;
    background: var(--signal);
    box-shadow: 0 0 6px color-mix(in srgb, var(--signal) 47%, transparent);
  }

  .heading strong {
    min-width: 46px;
    color: var(--text);
    font: 700 1.05rem var(--font-ui);
    text-align: right;
  }

  /* Boost */
  .boost {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: auto minmax(0, 1fr) 40px auto;
    align-items: center;
    gap: 10px;
  }

  .boost strong {
    color: var(--text);
    font-size: 0.72rem;
    text-align: right;
  }

  .boost em {
    min-width: 62px;
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
    border-radius: calc(3px * var(--round));
    font-weight: 700;
    text-align: center;
  }

  .boost.engaged em {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  .boost.engaged .track b {
    background: var(--accent-bright);
    box-shadow: 0 0 8px var(--accent);
  }

  .boost.critical em,
  .boost.critical strong {
    border-color: var(--error);
    color: var(--error);
  }

  .boost.critical .track b {
    background: var(--error);
  }

  .quantum {
    display: flex;
    grid-column: 1 / -1;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding-top: 7px;
    border-top: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
  }

  .quantum .destination {
    flex: 1 1 8em;
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    font-size: 0.72rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .quantum .part b {
    color: var(--text);
    font-weight: 600;
  }

  .quantum em {
    min-width: 62px;
    padding: 1px 6px;
    border: 1px solid var(--accent);
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font-weight: 700;
    text-align: center;
  }

  .quantum.cooldown em {
    border-color: color-mix(in srgb, var(--text) 7%, transparent);
    color: var(--muted);
  }

  @media (max-width: 520px) {
    .flight {
      grid-template-columns: 1fr;
    }

    .dial {
      padding-right: 0;
      border-right: 0;
    }
  }
</style>
