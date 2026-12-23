<script lang="ts">
  import { injuryTime, PART_NAMES, type BodyPart, type Injury } from "./injuries";
  import { balanceText, bodyTemperatureTone, num } from "./instruments";
  import { heartTone, pilotMeters } from "./pilot";
  import BodyFigure from "./visuals/BodyFigure.svelte";
  import Ring from "./visuals/Ring.svelte";

  /** YOU: the body in big, coloured where it is hurt, with four large rings beside it. Only what the game sends. */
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
  const FIGURE_TONES = { good: "good", warn: "caution", bad: "danger", muted: "none" } as const;
  const meters = $derived(pilotMeters(values));
  const body = $derived(num(values[`${V}body_temperature.current`]));
  const heart = $derived(num(values[`${V}heart_rate`]));
  const intoxication = $derived(num(values[`${V}intoxication_level`]));
  const facts = $derived([
    { name: "HEART RATE", text: heart === null ? "—" : `${Math.round(heart)} bpm`, tone: heartTone(heart) },
    { name: "BODY TEMPERATURE", text: body === null ? "—" : `${body.toFixed(1)} °C`, tone: bodyTemperatureTone(body) },
    { name: "INTOXICATION", text: intoxication === null ? "—" : intoxication === 0 ? "NONE" : String(intoxication), tone: intoxication ? "warn" : "muted" },
    { name: "aUEC", text: balanceText(values["actor.state.uec_balance"]) ?? "—", tone: "muted" }
  ]);
</script>

<div class="you">
  <div class="figure"><BodyFigure hurt={injuries} tone={FIGURE_TONES[meters[0].tone]} floor={values["actor.state.locomotion"] !== "ACTOR_LOCOMOTION_STATE_EVA"} /></div>
  <div class="readings">
    <div class="rings">
      {#each meters as meter (meter.label)}<Ring {...meter} size="7.2rem" />{/each}
    </div>
    {#if injuries.length}
      <div class="injuries">
        <small title="The game says when an injury starts, not when it is treated">LAST INJURIES REPORTED</small>
        {#each injuries as injury (injury.part)}
          <div class="injury tier-{injury.tier}" title={`${injury.severity} injury: needs a Tier ${injury.tier} medical bed`}>
            <b>{PART_NAMES[injury.part]}</b>{#if injuryTime(injury.at)}<i>{injuryTime(injury.at)}</i>{/if}<span>TIER {injury.tier}</span>
            {#if onclear}<button type="button" title="Treated: remove it" aria-label={`${PART_NAMES[injury.part]} injury treated`} onclick={() => onclear(injury.part)}>✕</button>{/if}
          </div>
        {/each}
      </div>
    {/if}
    <div class="facts">
      {#each facts as fact (fact.name)}
        <div class={fact.tone}><small>{fact.name}</small><strong>{fact.text}</strong></div>
      {/each}
    </div>
  </div>
</div>

<style>
  .you {
    display: grid;
    min-height: 100%;
    flex: 1 0 auto;
    grid-template-columns: minmax(0, 40fr) minmax(0, 60fr);
  }

  /* The figure takes the height left: it never makes the card taller. */
  .figure {
    position: relative;
    min-height: 200px;
  }

  .figure > :global(svg) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .readings {
    display: grid;
    min-width: 0;
    align-content: space-evenly;
    gap: 10px;
    padding-left: 14px;
    border-left: 1px solid var(--edge);
  }

  .rings {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  small {
    color: var(--muted);
    font: 600 0.6rem var(--font-ui);
    letter-spacing: 0.07em;
    white-space: nowrap;
  }

  .injuries {
    display: grid;
    gap: 5px;
  }

  .injury {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--injury);
    border-left-width: 4px;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--injury) 12%, transparent);
    color: var(--injury);
    font: 700 0.86rem var(--font-ui);
  }

  .injury i {
    color: var(--muted);
    font-size: 0.66rem;
    font-style: normal;
  }

  .injury span {
    margin-left: auto;
  }

  .injury button {
    margin: -4px -6px -4px 0;
    padding: 4px 7px;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: pointer;
  }

  .injury button:hover,
  .injury button:focus-visible {
    color: var(--text);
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

  .facts {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 5px;
  }

  .facts > div {
    display: grid;
    min-width: 0;
    gap: 3px;
    padding: 8px 10px;
    border: 1px solid color-mix(in srgb, var(--text) 8%, transparent);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--text) 3%, transparent);
  }

  .facts small,
  .facts strong {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .facts strong {
    color: var(--text);
    font: 700 1.05rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .facts .warn strong {
    color: var(--warning);
  }

  .facts .bad strong {
    color: var(--error);
  }
</style>
