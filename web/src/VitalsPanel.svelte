<script lang="ts">
  import { bodyTemperatureTone, crewLine, gaugePercent, num, vitalTone, type Tone } from "./instruments";

  let {
    values,
    look = null
  }: {
    values: Record<string, unknown>;
    /** "bars": lying bars instead of the rings. */
    look?: string | null;
  } = $props();

  const V = "actor.vitals.";
  const meters = $derived(
    (["health", "oxygen", "hunger", "thirst"] as const).map((id) => {
      const percent = gaugePercent(values[`${V}${id}.current`], values[`${V}${id}.max`]);
      return { id, label: id.toUpperCase(), percent, text: percent === null ? "—" : `${Math.round(percent)}%`, tone: vitalTone(percent) };
    })
  );
  const bodyTemp = $derived(num(values[`${V}body_temperature.current`]));
  const bodyTempMax = $derived(num(values[`${V}body_temperature.max`]));
  const bodyTone = $derived(bodyTemperatureTone(bodyTemp));
  const bodyFill = $derived(
    bodyTemp === null ? 0 : bodyTempMax && bodyTempMax > 0 ? Math.min(100, (bodyTemp / bodyTempMax) * 100) : bodyTone === "muted" ? 0 : 100
  );
  const heartRate = $derived(num(values[`${V}heart_rate`]));
  const intoxication = $derived(num(values[`${V}intoxication_level`]));
  const crew = $derived(crewLine(values["actor.state.locomotion"], values["actor.state.crew_role"], values["actor.state.seat_name"]));
  const beat = $derived(heartRate && heartRate > 20 && heartRate < 250 ? 60 / heartRate : 0);
  const heartTone: Tone = $derived(heartRate === null ? "muted" : heartRate > 160 || heartRate < 40 ? "warn" : "good");
</script>

<div class="vitals">
  {#if crew}<div class="crew">{crew}</div>{/if}

  {#if look === "bars"}
  <div class="level-bars">
    {#each meters as meter (meter.id)}
      <div class="level-bar"><span>{meter.label}</span><strong>{meter.text}</strong><i class={meter.tone}><b style={`width:${meter.percent ?? 0}%`}></b></i></div>
    {/each}
    <div class="level-bar"><span>BODY TEMP</span><strong>{bodyTemp === null ? "—" : `${bodyTemp.toFixed(1)}°`}</strong><i class={bodyTone}><b style={`width:${bodyFill}%`}></b></i></div>
  </div>
  {:else}
  <div class="rings">
    {#each meters as meter (meter.id)}
      <div class="meter {meter.tone}">
        <div class="ring" style={`--fill:${meter.percent ?? 0}%`}><strong>{meter.text}</strong></div>
        <small>{meter.label}</small>
      </div>
    {/each}
    <div class="meter {bodyTone}">
      <div class="ring" style={`--fill:${bodyFill}%`}><strong>{bodyTemp === null ? "—" : `${bodyTemp.toFixed(1)}°`}</strong></div>
      <small>BODY TEMP</small>
    </div>
  </div>
  {/if}

  <div class="lines">
    <div class="line {heartTone}">
      <span class="heart" class:beating={beat > 0} style={beat ? `animation-duration:${beat}s` : ""} aria-hidden="true">♥</span>
      <small>HEART RATE</small>
      <strong>{heartRate === null ? "—" : `${Math.round(heartRate)} bpm`}</strong>
    </div>
    <div class="line" class:warn={intoxication !== null && intoxication > 0}>
      <span class="glass" aria-hidden="true">◆</span>
      <small>INTOXICATION</small>
      <strong>{intoxication === null ? "—" : intoxication === 0 ? "NONE" : intoxication}</strong>
    </div>
  </div>
</div>

<style>
  .vitals {
    display: grid;
    align-content: start;
    gap: 10px;
    font-family: var(--font-mono);
  }

  small {
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 600;
    letter-spacing: 0.08em;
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

  .rings {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(3.375rem, 1fr));
    gap: 8px 4px;
  }

  .meter {
    display: grid;
    justify-items: center;
    gap: 5px;
    --tone: var(--muted);
  }

  .meter.good {
    --tone: var(--signal);
  }

  .meter.warn {
    --tone: var(--warning);
  }

  .meter.bad {
    --tone: var(--error);
  }

  .ring {
    display: grid;
    width: 3.25rem;
    height: 3.25rem;
    place-items: center;
    border-radius: 50%;
    background:
      radial-gradient(closest-side, var(--panel) 78%, transparent 80% 100%),
      conic-gradient(var(--tone) var(--fill), color-mix(in srgb, var(--background) 16%, var(--edge)) 0);
    transition: background 0.3s ease;
  }

  .ring strong {
    color: var(--text);
    font-size: 0.68rem;
  }

  .meter.bad .ring {
    animation: alarm 1s steps(2, jump-none) infinite;
  }

  .lines {
    display: grid;
    gap: 4px;
    padding-top: 8px;
    border-top: 1px solid var(--edge);
  }

  .line {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px;
  }

  .line strong {
    color: var(--text);
    font-size: 0.72rem;
  }

  .line.warn strong {
    color: var(--warning);
  }

  /* A low card on the DASHBOARD (`card`, app.css). */
  @container card (max-height: 18rem) {
    .vitals {
      gap: 6px;
    }

    .rings {
      row-gap: 5px;
    }

    .meter {
      gap: 3px;
    }

    .lines {
      gap: 2px;
      padding-top: 5px;
    }
  }

  .heart,
  .glass {
    color: var(--muted);
    font-size: 0.8rem;
    text-align: center;
  }

  .good .heart {
    color: var(--error);
  }

  .warn .heart,
  .warn .glass {
    color: var(--warning);
  }

  /* A transform on its own layer: the beat runs without redrawing the card. */
  .heart.beating {
    display: inline-block;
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

  @media (prefers-reduced-motion: reduce) {
    .heart.beating,
    .meter.bad .ring {
      animation: none;
    }
  }
</style>
