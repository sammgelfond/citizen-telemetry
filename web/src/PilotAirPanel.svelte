<script lang="ts">
  import EnvironmentPanel from "./EnvironmentPanel.svelte";
  import { bodyTemperatureTone, num, type Tone } from "./instruments";
  import { heartTone, pilotMeters } from "./pilot";
  import Ring from "./visuals/Ring.svelte";

  /** PILOT & AIR: the pilot in six rings, and the air outside beside them. */
  let { values }: { values: Record<string, unknown> } = $props();

  const V = "actor.vitals.";
  const meters = $derived(pilotMeters(values));
  const body = $derived(num(values[`${V}body_temperature.current`]));
  const bodyTone: Tone = $derived(bodyTemperatureTone(body));
  const heart = $derived(num(values[`${V}heart_rate`]));
  const intoxication = $derived(num(values[`${V}intoxication_level`]));
</script>

<div class="pilot-air">
  <div class="pilot">
    <div class="rings">
      {#each meters as meter (meter.label)}<Ring {...meter} />{/each}
      <Ring label="BODY" level={bodyTone === "muted" ? 0 : 100} text={body === null ? "—" : `${body.toFixed(1)}°`} tone={bodyTone} />
      <Ring label="HEART" level={heart === null ? null : Math.min(100, heart / 1.8)} text={heart === null ? "—" : String(Math.round(heart))} tone={heartTone(heart)} />
    </div>
    <div class="line" class:warn={intoxication !== null && intoxication > 0}>
      <span>INTOXICATION</span><strong>{intoxication === null ? "—" : intoxication === 0 ? "NONE" : intoxication}</strong>
    </div>
  </div>
  <div class="air"><EnvironmentPanel {values} place={false} /></div>
</div>

<style>
  .pilot-air {
    display: grid;
    min-height: 100%;
    flex: 1 0 auto;
    grid-template-columns: 52fr 48fr;
  }

  .pilot,
  .air {
    display: grid;
    min-width: 0;
    align-content: space-evenly;
    gap: 6px;
  }

  .pilot {
    padding-right: 9px;
    border-right: 1px solid var(--edge);
  }

  .air {
    padding-left: 9px;
  }

  .rings {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px 4px;
  }

  .line {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  span {
    color: var(--muted);
    font: 600 0.62rem var(--font-ui);
    letter-spacing: 0.07em;
  }

  strong {
    color: var(--text);
    font: 700 0.86rem var(--font-ui);
  }

  .warn strong {
    color: var(--warning);
  }

  /* Three small boxes in a row, however narrow. */
  .air :global(.environment .grid) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
  }

  .air :global(.environment .grid > div) {
    padding: 5px;
  }

  .air :global(.environment .grid small) {
    overflow: hidden;
    letter-spacing: 0;
    text-overflow: ellipsis;
  }

  @container card (max-height: 13.5rem) {
    .pilot,
    .air {
      gap: 4px;
    }

    .rings {
      row-gap: 2px;
    }
  }

  @container (max-width: 340px) {
    .pilot-air {
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }

    .pilot {
      padding: 0 0 10px;
      border: 0;
      border-bottom: 1px solid var(--edge);
    }

    .air {
      padding: 0;
    }
  }
</style>
