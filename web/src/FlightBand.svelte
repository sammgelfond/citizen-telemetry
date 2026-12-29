<script lang="ts">
  import { centeredBar, gaugePercent, headingText, headingTicks, inSpace, isUnsetFloat, modeLabel, num, speedScale } from "./instruments";
  import type { ShipSpecs } from "./shipSpecs";

  /** FLIGHT, in a band: the speed in big with its dial, then every instrument in one line. */
  let { values, specs = null }: { values: Record<string, unknown>; specs?: ShipSpecs | null } = $props();

  const I = "vehicle.state.flight.instruments.";
  const read = (name: string) => num(values[`${I}${name}`]);
  const mode = $derived(values["vehicle.state.master_mode.mode"]);
  // The two switches that change how the ship answers the stick; not sent: nothing shown.
  const SETTING = "vehicle.state.flight.settings.";
  const coupled = $derived(values[`${SETTING}ifcs_coupled.enabled`]);
  const cruise = $derived(values[`${SETTING}ifcs_cruise_mode.enabled`]);
  const speed = $derived(read("speed"));
  const scale = $derived(speedScale(mode, speed, specs));
  const speedFill = $derived(speed === null ? 0 : Math.min(100, (Math.abs(speed) / scale) * 100));
  const vertical = $derived(read("vertical_speed_indicator"));
  const verticalBar = $derived(centeredBar(vertical, 50));
  const g = $derived(read("g_meter.current"));
  const gMax = $derived(read("g_meter.max"));
  const gFill = $derived(g === null ? 0 : Math.min(100, (Math.abs(g) / (gMax && gMax > 0 ? gMax : 12)) * 100));
  const altitude = $derived(read("altitude"));
  const ground = $derived(read("radar_altitude"));
  const density = $derived(read("atmospheric_density"));
  // In space the game reports "no value" for air density: that is space, not a missing reading.
  const space = $derived(isUnsetFloat(values[`${I}atmospheric_density`]) || inSpace(density));
  const heading = $derived(read("heading"));
  const ticks = $derived(headingTicks(heading, 60));
  const boost = $derived(gaugePercent(values[`${I}boost.reserves`]));
  const boostState = $derived(values[`${I}boost.critical`] === true ? "critical" : values[`${I}boost.engaged`] === true ? "engaged" : "ready");

  const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const tenths = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const show = (value: number | null, format = whole) => (value === null ? "—" : format.format(Math.abs(value) < 0.05 ? 0 : value));
</script>

<div class="flight-band">
  <div class="cell speed">
    <svg viewBox="0 0 132 88" role="img" aria-label={`Speed ${show(speed)} metres per second`}>
      <path class="back" d="M10 72A56 56 0 0 1 122 72" />
      {#if speedFill > 0}<path class="level" d="M10 72A56 56 0 0 1 122 72" pathLength="100" stroke-dasharray={`${speedFill} 100`} />{/if}
      <path class="mark" d="M66 25V7" transform={`rotate(${-90 + speedFill * 1.8} 66 72)`} />
      <text x="11" y="87">0</text>
      <text x="66" y="38">{whole.format(scale / 2)}</text>
      <text x="119" y="87">{whole.format(scale)}</text>
    </svg>
    <div>
      <div class="modes">
        <span class="mode">{modeLabel(mode)}</span>
        {#if typeof coupled === "boolean"}<span class="mode {coupled ? "good" : "warn"}" title="Flight mode">{coupled ? "COUPLED" : "DECOUPLED"}</span>{/if}
        {#if typeof cruise === "boolean"}<span class="mode {cruise ? "lit" : "off"}" title={`Cruise control: ${cruise ? "on" : "off"}`}>CRUISE</span>{/if}
      </div>
      <strong>{show(speed)}<small>m/s</small></strong>
    </div>
  </div>
  <div class="cell">
    <span>VERTICAL</span>
    <strong>{vertical !== null && vertical >= 0.05 ? "+" : ""}{show(vertical, tenths)}<small>m/s</small></strong>
    <div class="track centered"><b style={`left:${verticalBar.left}%;width:${verticalBar.width}%`}></b></div>
  </div>
  <div class="cell g" class:hot={gFill > 80}>
    <span>G-FORCE{#if gMax && gMax > 0}<em>MAX {whole.format(gMax)}</em>{/if}</span>
    <strong>{show(g, tenths)}<small>g</small></strong>
    <div class="track"><b style={`width:${gFill}%`}></b></div>
  </div>
  <div class="cell">
    <span>ABOVE THE GROUND</span>
    <strong>{show(ground)}<small>m</small></strong>
    <span class="under">ALTITUDE <b>{show(altitude)}{altitude === null ? "" : " m"}</b></span>
  </div>
  <div class="cell air">
    <span>ATMOSPHERE</span>
    <strong>{space ? "SPACE" : show(density, tenths)}</strong>
    <div class="track"><b style={`width:${density === null ? 0 : Math.min(100, (density / 1.3) * 100)}%`}></b></div>
  </div>
  <div class="cell heading">
    <span>HEADING<em class="degrees">{heading === null ? "—" : `${headingText(heading)}°`}</em></span>
    <div class="tape" aria-hidden="true">
      {#each ticks as tick (tick.bearing)}
        <i class:major={tick.major} style={`left:${50 + (tick.offset / 60) * 50}%`}>
          {#if tick.label && Math.abs(tick.offset) < 54}<em class:cardinal={/^[NESW]+$/.test(tick.label)}>{tick.label}</em>{/if}
        </i>
      {/each}
      <b></b>
    </div>
  </div>
  <div class="cell boost {boostState}">
    <span>BOOST<em>{boostState.toUpperCase()}</em></span>
    <strong>{boost === null ? "—" : Math.round(boost)}<small>%</small></strong>
    <div class="track"><b style={`width:${boost ?? 0}%`}></b></div>
  </div>
</div>

<style>
  .flight-band {
    display: grid;
    min-height: 100%;
    flex: 1 0 auto;
    grid-template-columns: 1.85fr 0.95fr 0.95fr 1.1fr 0.95fr 1.7fr 1.05fr;
  }

  .cell {
    display: grid;
    min-width: 0;
    align-content: center;
    gap: 7px;
    padding: 6px 12px;
    border-right: 1px solid var(--edge);
  }

  .cell:last-child {
    border-right: 0;
  }

  span {
    display: flex;
    overflow: hidden;
    justify-content: space-between;
    gap: 8px;
    color: var(--muted);
    font: 600 0.64rem var(--font-ui);
    letter-spacing: 0.07em;
    white-space: nowrap;
  }

  em {
    font-style: normal;
  }

  strong {
    color: var(--text);
    font: 700 1.7rem/1 var(--font-ui);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  strong small {
    margin-left: 4px;
    color: var(--muted);
    font-size: 0.5em;
    font-weight: 600;
  }

  .speed {
    grid-template-columns: minmax(70px, 126px) minmax(0, 1fr);
    align-items: center;
    gap: 12px;
  }

  .speed > div {
    display: grid;
    min-width: 0;
    gap: 7px;
  }

  .speed strong {
    font-size: 2.5rem;
  }

  .speed strong small {
    font-size: 0.36em;
  }

  .modes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .mode {
    padding: 2px 8px;
    border: 1px solid var(--accent);
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.02em;
  }

  .mode.good {
    border-color: var(--signal);
    color: var(--signal);
  }

  .mode.warn {
    border-color: var(--warning);
    color: var(--warning);
  }

  .mode.lit {
    border-color: var(--signal);
    background: var(--signal);
    color: var(--panel);
  }

  .mode.off {
    border-color: var(--edge);
    color: var(--muted);
  }

  svg {
    display: block;
    width: 100%;
    max-height: 5.5rem;
  }

  @container card (max-height: 7.6rem) {
    svg {
      max-height: 4.8rem;
    }
  }

  path {
    fill: none;
    stroke-linecap: round;
    stroke-width: 10;
  }

  .back {
    stroke: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  .level {
    stroke: var(--accent);
  }

  .mark {
    stroke: var(--text);
    stroke-width: 3;
  }

  text {
    fill: var(--muted);
    font: 600 9px var(--font-mono);
    text-anchor: middle;
  }

  .track {
    position: relative;
    height: 5px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  .track b {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: inherit;
    background: var(--accent);
  }

  .centered::after {
    content: "";
    position: absolute;
    inset: 0 auto 0 50%;
    width: 1px;
    background: var(--text);
  }

  .under b {
    margin-right: auto;
    color: var(--text);
    letter-spacing: 0;
  }

  .degrees {
    color: var(--text);
    font: 700 1.1rem/1 var(--font-ui);
    letter-spacing: 0;
  }

  .tape {
    position: relative;
    height: 30px;
    overflow: hidden;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 56%, var(--panel));
  }

  .tape i {
    position: absolute;
    bottom: 0;
    width: 1px;
    height: 6px;
    background: var(--muted);
    opacity: 0.7;
  }

  .tape i.major {
    height: 9px;
    opacity: 1;
  }

  .tape em {
    position: absolute;
    bottom: 10px;
    left: 0;
    color: var(--muted);
    font: 600 0.68rem/1 var(--font-ui);
    transform: translateX(-50%);
  }

  .tape em.cardinal {
    color: var(--accent-bright);
    font-weight: 700;
  }

  .tape b {
    position: absolute;
    inset: 0 auto 0 50%;
    width: 2px;
    margin-left: -1px;
    background: var(--signal);
  }

  .ready em {
    color: var(--signal);
  }

  .hot strong,
  .engaged strong,
  .engaged em {
    color: var(--warning);
  }

  .hot .track b,
  .engaged .track b {
    background: var(--warning);
  }

  .critical strong,
  .critical em {
    color: var(--error);
  }

  .critical .track b {
    background: var(--error);
  }

  /* Less wide: what matters least in a hurry goes first. Very narrow: two columns, everything again. */
  @container (max-width: 1600px) {
    .speed {
      grid-template-columns: 96px minmax(0, 1fr);
      gap: 8px;
    }

    .speed strong {
      font-size: 2rem;
    }

    .mode {
      padding: 1px 5px;
      font-size: 0.58rem;
    }
  }

  @container (max-width: 1080px) {
    .flight-band {
      grid-template-columns: 1.7fr 0.95fr 0.95fr 1.1fr 1.6fr 1fr;
    }

    .air {
      display: none;
    }

    .speed {
      grid-template-columns: 84px minmax(0, 1fr);
      gap: 8px;
    }

    .speed strong {
      font-size: 1.9rem;
    }
  }

  @container (max-width: 900px) {
    .flight-band {
      grid-template-columns: 2.1fr 1fr 1.1fr 1.4fr 1fr;
    }

    /* Room for the flight mode beside SCM: a third line would push the speed out. */
    .speed {
      grid-template-columns: 64px minmax(0, 1fr);
    }

    .g {
      display: none;
    }
  }

  @container (max-width: 640px) {
    .flight-band {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .cell {
      padding-block: 9px;
      border-bottom: 1px solid var(--edge);
    }

    .air,
    .g {
      display: grid;
    }

    .speed,
    .heading {
      grid-column: 1 / -1;
    }
  }
</style>
