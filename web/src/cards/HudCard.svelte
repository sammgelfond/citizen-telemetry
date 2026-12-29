<script lang="ts">
  import type { CardData, CardName } from "../cards";
  import type { Skin } from "../skins/skin";
  import { litBlocks, vitalBars } from "../hudParts";
  import { END_LABELS, missionFocus, missionTitle, progressText, recentEnd, timeLeft } from "../missions";
  import { quantumView } from "../quantum";
  import { arcLeft, levelTone, shieldArcs, shieldFaces, shieldPercent, shieldQuadrants, SHIELD_QUADRANTS } from "../visuals";
  import { countermeasureAmount, nextPeak, recordsAt, summarizeWeapons } from "../weapons";

  /** The parts made for the HUDs (cards named hud-…): big digits on glass, filling their widget. They only show. */
  let { card, label, values, data, skin = null }: { card: CardName; label: string; values: Record<string, unknown>; data: CardData; skin?: Skin | null } = $props();

  /** On a jet, a ring is drawn in strokes. */
  const dash = (span: number) => (skin === "jet" ? `${"1.9 1.9 ".repeat(Math.max(1, Math.round(span / 3.8)))}0 360` : `${span} 360`);

  // --- hud-shields: the ring of the dashboard's card, around the hull ---
  const ARCS = shieldArcs(SHIELD_QUADRANTS, 14);
  const faces = $derived(card === "hud-shields" ? shieldQuadrants(shieldFaces(values)) : []);
  const hull = $derived(shieldPercent(values["vehicle.state.health"]));

  // --- hud-weapons ---
  const MAX_BLOCKS = 12;
  const weapons = $derived(card === "hud-weapons" ? summarizeWeapons(recordsAt("weapons.weapons.", values)) : null);
  const counters = $derived(card === "hud-weapons" ? recordsAt("weapons.countermeasures.", values) : []);
  const decoys = $derived(countermeasureAmount(counters, "COUNTERMEASURE_TYPE_DECOY"));
  const noise = $derived(countermeasureAmount(counters, "COUNTERMEASURE_TYPE_NOISE"));
  // The game sends no maximum: the most seen on this ship stands in for a full load.
  let peaks = $state.raw<{ ship: string | null; decoys: number | null; noise: number | null }>({ ship: null, decoys: null, noise: null });
  $effect(() => {
    const known = peaks.ship === data.ship ? peaks : { ship: data.ship, decoys: null, noise: null };
    const next = { ship: data.ship, decoys: nextPeak(known.decoys, decoys), noise: nextPeak(known.noise, noise) };
    if (next.ship !== peaks.ship || next.decoys !== peaks.decoys || next.noise !== peaks.noise) peaks = next;
  });
  const low = (amount: number | null, peak: number | null) => amount !== null && peak !== null && peak > 0 && amount <= peak * 0.25;

  // --- hud-vitals, hud-quantum, hud-mission ---
  const vitals = $derived(card === "hud-vitals" ? vitalBars(values) : []);
  const jump = $derived(card === "hud-quantum" ? quantumView(values) : null);
  const quantumFuel = $derived(shieldPercent(values["vehicle.state.flight.instruments.quantum_fuel"]));
  let now = $state(Date.now());
  $effect(() => {
    if (card !== "hud-mission") return;
    const timer = setInterval(() => (now = Date.now()), 5000);
    return () => clearInterval(timer);
  });
  const ended = $derived(card === "hud-mission" ? recentEnd(data.missions, now) : null);
  const mission = $derived(ended ?? (card === "hud-mission" ? missionFocus(data.missions).focus : null));
  const current = $derived(mission?.objectives.findLast((step) => step.state === "active") ?? null);
  const done = $derived(mission?.objectives.findLast((step) => step.state === "completed") ?? null);

  const percentText = (value: number | null) => (value === null ? "—" : `${Math.round(value)}%`);
</script>

{#snippet strip(title: string, status: string | null, tone = "good")}
  <header><span>{title}</span>{#if status}<i class={tone}>{status}</i>{/if}</header>
{/snippet}

<div class={`part ${card}`}>
  {#if card === "hud-shields"}
    <svg viewBox="0 0 124 124" role="img" aria-label={`Hull ${percentText(hull)}`}>
      {#each ARCS as arc (arc.index)}
        {@const level = faces[arc.index] ?? null}
        {@const left = arcLeft(arc, level ?? 0)}
        <circle class="track" cx="62" cy="62" r="53" pathLength="360" stroke-dasharray={dash(arc.span)} transform={`rotate(${arc.start - 90} 62 62)`} />
        {#if left.span > 0}
          <circle class={`arc tone-${levelTone(level)}`} cx="62" cy="62" r="53" pathLength="360" stroke-dasharray={dash(left.span)} transform={`rotate(${left.start - 90} 62 62)`} />
        {/if}
      {/each}
      <text class="name" x="62" y="52">HULL</text>
      <text class={`hull tone-${levelTone(hull)}`} x="62" y="79">{percentText(hull)}</text>
    </svg>
  {:else if card === "hud-weapons" && weapons}
    <div class="column">
      <small>WEAPONS READY</small>
      <strong class={weapons.active && weapons.ready === weapons.active ? "good" : weapons.ready ? "warn" : ""}>{weapons.total ? weapons.ready : "—"}{#if weapons.total}<em>/ {weapons.active}</em>{/if}</strong>
      {#if weapons.active > 0}
        <span class="blocks">{#each litBlocks((weapons.ready / weapons.active) * 100, Math.min(MAX_BLOCKS, weapons.active)) as lit, index (index)}<i class:lit></i>{/each}</span>
      {/if}
    </div>
    <div class="column pair">
      <div><small>DECOYS</small><strong class:warn={low(decoys, peaks.decoys)}>{decoys ?? "—"}</strong></div>
      <div><small>NOISE</small><strong class:warn={low(noise, peaks.noise)}>{noise ?? "—"}</strong></div>
    </div>
  {:else if card === "hud-vitals"}
    {#each vitals as vital (vital.label)}
      <div class={`vital ${vital.tone}`}>
        <small>{vital.label}</small>
        <span class="blocks">{#each litBlocks(vital.percent, 14) as lit, index (index)}<i class:lit></i>{/each}</span>
        <b>{percentText(vital.percent)}</b>
      </div>
    {/each}
  {:else if card === "hud-quantum"}
    {@render strip(label, jump?.label ?? "NO JUMP", jump?.phase === "traveling" ? "good" : jump ? "warn" : "muted")}
    <div class="body">
      <div class="route">
        <div><small>TO</small><strong style={`--chars:${jump?.destination?.length ?? 1}`}>{jump?.destination ?? "—"}</strong></div>
        {#if jump?.phase === "aligning"}
          <div class="end"><small>SPOOL</small><strong class="warn">{percentText(jump.spool)}</strong></div>
        {:else}
          <div class="end"><small>ARRIVAL IN</small><strong class="good">{jump?.eta ?? "—"}</strong></div>
        {/if}
      </div>
      <p>
        {#if jump?.phase === "aligning"}<span>CALIBRATION <b>{percentText(jump.calibration)}</b></span>{:else}<span>DISTANCE LEFT <b>{jump?.distance ?? "—"}</b></span>{/if}
        <span>QUANTUM FUEL <b>{percentText(quantumFuel)}</b></span>
      </p>
    </div>
  {:else if card === "hud-mission"}
    {#if ended}
      {@render strip(label, END_LABELS[ended.state === "active" ? "ended" : ended.state], ended.state === "completed" ? "good" : "warn")}
    {:else}
      {@render strip(label, mission ? timeLeft(mission.endsAt, now) : null, "warn")}
    {/if}
    <div class="body">
      {#if mission}
        <h4>{missionTitle(mission)}</h4>
        {#if done}<p class="done">✓ {done.text}</p>{/if}
        {#if !ended && (current || mission.objective)}<p class="current">› {current?.text ?? mission.objective}</p>{/if}
        {#if progressText(mission)}<p class="progress">{progressText(mission)}</p>{/if}
      {:else}
        <p class="progress">{data.missions.available ? "NO MISSION" : "NO GAME LOG"}</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  .part {
    --ink: #fff8e8;
    --label: #b9b5a8;
    --good: #86dcb6;
    --warn: #f0b35f;
    --bad: #ff8574;
    display: grid;
    width: 100%;
    height: 100%;
    min-height: 0;
    color: var(--ink);
    font-family: "Bahnschrift", "Segoe UI", sans-serif;
    font-variant-numeric: tabular-nums;
    text-align: left;
  }

  .good { color: var(--good); }
  .warn { color: var(--warn); }
  .bad { color: var(--bad); }
  .muted { color: var(--label); }

  small {
    overflow: hidden;
    color: var(--label);
    font: 700 clamp(9px, 10cqh, 13px) / 1.15 "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.07em;
    white-space: nowrap;
  }

  strong {
    font-weight: 700;
    line-height: 1.05;
    white-space: nowrap;
  }

  em {
    margin-left: 0.25em;
    color: var(--label);
    font-size: 0.55em;
    font-style: normal;
  }

  .blocks {
    display: flex;
    gap: 2px;
    height: clamp(5px, 7cqh, 12px);
  }

  .blocks i {
    flex: 1;
    border-radius: 1px;
    background: #ffffff24;
  }

  .blocks i.lit {
    background: var(--tone, var(--good));
  }

  /* Shields and hull. */
  .hud-shields {
    place-items: center;
    padding: 3cqmin;
  }

  svg {
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  circle {
    fill: none;
    stroke-width: 8;
  }

  .track { stroke: #ffffff1f; }
  .arc.tone-good { stroke: #73c9a4; }
  .arc.tone-caution { stroke: #e3a94f; }
  .arc.tone-danger { stroke: #ff6b58; }

  text {
    fill: var(--ink);
    font: 700 26px "Bahnschrift", "Segoe UI", sans-serif;
    text-anchor: middle;
  }

  text.name {
    fill: var(--label);
    font-size: 12px;
    letter-spacing: 0.08em;
  }

  .hull.tone-caution { fill: var(--warn); }
  .hull.tone-danger { fill: var(--bad); }

  /* Weapons, decoys and noise. */
  .hud-weapons {
    grid-template-columns: 1fr 1fr;
  }

  .column {
    display: grid;
    align-content: center;
    gap: 3cqh;
    min-width: 0;
    padding: 0 clamp(6px, 4.3cqw, 14px);
  }

  .column strong {
    font-size: clamp(14px, min(23cqh, 11cqw), 56px);
  }

  .pair {
    gap: 6cqh;
    border-left: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);
  }

  .pair div {
    display: grid;
  }

  /* Health, oxygen, food, water. */
  .hud-vitals {
    align-content: space-evenly;
    padding: 2cqh clamp(6px, 4cqw, 16px);
  }

  .vital {
    display: grid;
    grid-template-columns: 23% minmax(0, 1fr) 15%;
    align-items: center;
    gap: 9px;
  }

  .vital small {
    font-size: clamp(9px, min(11.5cqh, 4.4cqw), 20px);
  }

  .vital b {
    font-size: clamp(11px, min(14cqh, 5.2cqw), 24px);
    text-align: right;
  }

  .vital.good { color: var(--ink); }
  .vital.warn { --tone: #e3a94f; color: var(--ink); }
  .vital.bad { --tone: #ff6b58; color: var(--bad); }

  /* The strip with the title, as DisplayFace draws it. */
  .hud-quantum,
  .hud-mission {
    grid-template-rows: clamp(18px, 20cqh, 30px) minmax(0, 1fr);
  }

  .hud-mission {
    grid-template-rows: clamp(18px, 16cqh, 30px) minmax(0, 1fr);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
    padding: 0 11px;
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
    background: color-mix(in srgb, var(--accent) 11%, transparent);
    color: color-mix(in srgb, var(--accent) 60%, #fff);
    font: 700 clamp(10px, 11cqh, 15px) "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.1em;
    white-space: nowrap;
  }

  header i {
    overflow: hidden;
    font-style: normal;
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
  }

  .body {
    display: grid;
    align-content: center;
    gap: 4cqh;
    min-width: 0;
    padding: 0 clamp(8px, 3.2cqw, 16px);
    overflow: hidden;
  }

  .route {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: 12px;
  }

  .route div {
    display: grid;
    min-width: 0;
  }

  .route strong {
    font-size: clamp(13px, min(23cqh, 6cqw), 54px);
  }

  /* A long place name shrinks rather than be cut. */
  .route div:first-child strong {
    font-size: clamp(11px, min(23cqh, 6cqw, 58cqw / (var(--chars) * 0.6)), 54px);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .end {
    justify-items: end;
  }

  p,
  h4 {
    margin: 0;
  }

  p {
    overflow: hidden;
    color: var(--label);
    font-size: clamp(10px, min(12cqh, 3.1cqw), 20px);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  p span + span {
    margin-left: 1.3em;
  }

  p b {
    color: var(--ink);
  }

  h4 {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: clamp(12px, min(12cqh, 5cqw), 28px);
    line-height: 1.15;
  }

  .hud-mission header {
    font-size: clamp(10px, 8.5cqh, 15px);
  }

  .hud-mission p {
    font-size: clamp(10px, min(9.5cqh, 4.2cqw), 22px);
  }

  .hud-mission .done {
    color: #96938a;
    font-weight: 400;
    text-decoration: line-through;
  }

  .hud-mission .current {
    color: color-mix(in srgb, var(--accent) 60%, #fff);
  }

  .hud-mission .progress {
    font-weight: 400;
  }
</style>
