<script lang="ts">
  import { injuryTime, PART_NAMES, type BodyPart, type Injury } from "./injuries";
  import { balanceText, bodyTemperatureTone, crewLine, gaugePercent, num, vitalTone, zeroG, type Tone } from "./instruments";
  import { locationView } from "./location";
  import BodyFigure from "./visuals/BodyFigure.svelte";

  /**
   * ON FOOT STATUS: the player at a glance, out of a seat. The body is a flat, abstract one
   * (figure.ts), coloured where it is hurt. It shows only what the game sends: no armour, gear or ammunition.
   */
  let {
    values,
    injuries = [],
    onclear
  }: {
    values: Record<string, unknown>;
    /** The last injury the game announced for each part: it never says when one is treated. */
    injuries?: Injury[];
    /** Draws a ✕ on each injury (the DASHBOARD on the PC). */
    onclear?: (part: BodyPart) => void;
  } = $props();

  const V = "actor.vitals.";
  const health = $derived(gaugePercent(values[`${V}health.current`], values[`${V}health.max`]));
  const healthTone = $derived(vitalTone(health));
  // The game's hunger and thirst are full at 100 % (fed, not thirsty): named for what is left.
  const meters = $derived(
    ([["oxygen", "OXYGEN"], ["hunger", "FOOD"], ["thirst", "WATER"]] as const).map(([id, label]) => {
      const percent = gaugePercent(values[`${V}${id}.current`], values[`${V}${id}.max`]);
      return { id, label, percent, tone: vitalTone(percent) };
    })
  );
  const bodyTemp = $derived(num(values[`${V}body_temperature.current`]));
  const heartRate = $derived(num(values[`${V}heart_rate`]));
  const heartTone: Tone = $derived(heartRate === null ? "muted" : heartRate > 160 || heartRate < 40 ? "warn" : "good");
  const beat = $derived(heartRate && heartRate > 20 && heartRate < 250 ? 60 / heartRate : 0);
  const gravity = $derived(num(values[`${V}gravity`]));
  const pressure = $derived(num(values[`${V}pressure`]));
  const intoxication = $derived(num(values[`${V}intoxication_level`]));
  const crew = $derived(crewLine(values["actor.state.locomotion"], values["actor.state.crew_role"], values["actor.state.seat_name"]));
  const balance = $derived(balanceText(values["actor.state.uec_balance"]));
  // Only from game versions that send the player's location (not LIVE today).
  const location = $derived(locationView(values));

  const FIGURE_TONES = { good: "good", warn: "caution", bad: "danger", muted: "none" } as const;

  const percentText = (percent: number | null) => (percent === null ? "—" : `${Math.round(percent)}%`);
</script>

<div class="foot-status">
  <div class="main">
    <div class="readings">
      {#if crew}<div class="crew">{crew}</div>{/if}

      <div class="meters">
        {#each meters as meter (meter.id)}
          <div class="meter {meter.tone}">
            <small>{meter.label}</small>
            <div class="bar"><i style={`width:${meter.percent ?? 0}%`}></i></div>
            <strong>{percentText(meter.percent)}</strong>
          </div>
        {/each}
      </div>

      <div class="facts">
        <div class={bodyTemperatureTone(bodyTemp)}>
          <small>BODY TEMP</small>
          <strong>{bodyTemp === null ? "—" : `${bodyTemp.toFixed(1)} °C`}</strong>
        </div>
        <div class={heartTone}>
          <small><span class="heart" class:beating={beat > 0} style={beat ? `animation-duration:${beat}s` : ""} aria-hidden="true">♥</span> HEART RATE</small>
          <strong>{heartRate === null ? "—" : `${Math.round(heartRate)} bpm`}</strong>
        </div>
        <div>
          <small>GRAVITY</small>
          <strong>{gravity === null ? "—" : zeroG(gravity) ? "ZERO-G" : `${gravity.toFixed(2)} G`}</strong>
        </div>
        <div>
          <small>PRESSURE</small>
          <strong>{pressure === null ? "—" : pressure.toFixed(2)}</strong>
        </div>
        {#if intoxication !== null && intoxication > 0}
          <div class="warn">
            <small>INTOXICATION</small>
            <strong>{intoxication}</strong>
          </div>
        {/if}
      </div>
    </div>

    <div class="body {healthTone}" role="img" aria-label={`Health ${health === null ? "unknown" : `${Math.round(health)} percent`}`}>
      <div class="figure"><BodyFigure hurt={injuries} tone={FIGURE_TONES[healthTone]} floor={values["actor.state.locomotion"] !== "ACTOR_LOCOMOTION_STATE_EVA"} /></div>
      <small>HEALTH</small>
      <strong>{percentText(health)}</strong>
    </div>

    {#if injuries.length}
      <div class="injuries">
        <small title="The game says when an injury starts, not when it is treated">LAST INJURIES REPORTED</small>
        {#each injuries as injury (injury.part)}
          <span class="chip tier-{injury.tier}" title={`${injury.severity} injury: needs a Tier ${injury.tier} medical bed`}>
            <b>{PART_NAMES[injury.part]}</b> TIER {injury.tier}{#if injuryTime(injury.at)}<i>{injuryTime(injury.at)}</i>{/if}
            {#if onclear}
              <button type="button" title="Treated: remove it" aria-label={`${PART_NAMES[injury.part]} injury treated`} onclick={() => onclear(injury.part)}>✕</button>
            {/if}
          </span>
        {/each}
      </div>
    {/if}
  </div>

  {#if location || balance !== null}
    <div class="place">
      <div class="where">
        {#if location}
          {#if location.around.length}<small>{location.around.join(" › ")} ›</small>{/if}
          <strong>{location.place ?? "LOCATION —"}</strong>
        {/if}
      </div>
      <div class="flags">
        {#if location?.armistice}<em class="armistice">ARMISTICE ZONE</em>{/if}
        {#if location && location.crimeStat !== null}
          <em class:wanted={location.crimeStat > 0}>CRIMESTAT {location.crimeStat}</em>
        {/if}
        {#if balance !== null}<em class="balance">{balance} aUEC</em>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .foot-status {
    container-type: inline-size;
    display: grid;
    align-content: start;
    gap: 8px;
    font-family: var(--font-mono);
  }

  .main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "readings body" "injuries injuries";
    align-items: center;
    gap: 8px 14px;
  }

  /* Room beside the body: the injuries go under the readings, and the card grows no taller. */
  @container (min-width: 480px) {
    .main {
      grid-template-areas: "readings body" "injuries body";
    }
  }

  .readings {
    grid-area: readings;
    container-type: inline-size;
    display: grid;
    gap: 9px;
    min-width: 0;
  }

  small {
    color: var(--muted);
    font-size: 0.56rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  strong {
    color: var(--text);
    font-size: 0.76rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .crew {
    justify-self: start;
    max-width: 100%;
    overflow: hidden;
    padding: 2px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font-size: 0.6rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .good {
    --tone: var(--signal);
  }

  .warn {
    --tone: var(--warning);
  }

  .bad {
    --tone: var(--error);
  }

  .muted {
    --tone: var(--muted);
  }

  .meters {
    display: grid;
    gap: 7px;
  }

  .meter {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) 38px;
    align-items: center;
    gap: 8px;
  }

  .meter strong {
    text-align: right;
  }

  .bar {
    overflow: hidden;
    height: 8px;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  /* No transition: the value can move at every frame. */
  .bar i {
    display: block;
    height: 100%;
    background: var(--tone);
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }

  /* Two by two, or all on one line: never three and one. */
  @container (min-width: 400px) {
    .facts {
      grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
    }
  }

  .facts > div {
    display: grid;
    gap: 2px;
    padding: 5px 7px;
    border: 1px solid color-mix(in srgb, var(--text) 6%, transparent);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .facts .warn strong,
  .facts .bad strong,
  .meter.warn strong,
  .meter.bad strong,
  .body.warn strong,
  .body.bad strong {
    color: var(--tone);
  }

  .heart {
    display: inline-block;
    color: var(--error);
  }

  .muted .heart {
    color: var(--muted);
  }

  .body {
    grid-area: body;
    display: grid;
    justify-items: center;
    gap: 1px;
    min-width: 72px;
  }

  /* The picture has room above the head and under the feet. */
  .figure {
    height: 176px;
    margin: -16px 0 -2px;
  }

  .body strong {
    font-size: 0.92rem;
  }

  .tier-3 {
    --injury: var(--warning);
  }

  .tier-2 {
    --injury: color-mix(in srgb, var(--warning) 45%, var(--error));
  }

  .tier-1 {
    --injury: var(--error);
  }

  .injuries {
    grid-area: injuries;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 6px;
  }

  .injuries > small {
    flex-basis: 100%;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 6px;
    border: 1px solid var(--injury);
    border-radius: calc(3px * var(--round));
    background: color-mix(in srgb, var(--injury) 12%, transparent);
    color: var(--text);
    font-size: 0.6rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .chip b {
    color: var(--injury);
  }

  .chip i {
    color: var(--muted);
    font-style: normal;
    font-variant-numeric: tabular-nums;
  }

  .chip button {
    margin: -2px -5px -2px 0;
    padding: 2px 6px;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }

  .chip button:hover,
  .chip button:focus-visible {
    color: var(--text);
  }

  /* A warning, not decoration: it flashes whatever ANIMATIONS says. */
  .body.bad .figure {
    animation: alarm 1s steps(2, jump-none) infinite;
  }

  .place {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding-top: 7px;
    border-top: 1px solid var(--edge);
  }

  .where {
    display: flex;
    flex: 1 1 10em;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .where small,
  .where strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .where small {
    min-width: 0;
  }

  .where strong {
    flex-shrink: 0;
    max-width: 100%;
  }

  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
  }

  .flags em {
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font-size: 0.56rem;
    font-style: normal;
    font-weight: 700;
    letter-spacing: 0.08em;
    white-space: nowrap;
  }

  .flags .armistice {
    border-color: var(--signal);
    color: var(--signal);
  }

  .flags .wanted {
    border-color: var(--error);
    color: var(--error);
  }

  .flags .balance {
    color: var(--accent-bright);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.04em;
  }

  /* Decoration: a transform on its own layer, only with ANIMATIONS on. */
  :global(:root[data-motion="full"]) .heart.beating {
    will-change: transform;
    animation: beat 1s ease-in-out infinite;
  }

  @keyframes beat {
    0%, 60%, 100% { transform: scale(1); }
    15% { transform: scale(1.3); }
    30% { transform: scale(1.05); }
    45% { transform: scale(1.2); }
  }

  @keyframes alarm {
    to { opacity: 0.55; }
  }
</style>
