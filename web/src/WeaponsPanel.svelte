<script lang="ts">
  import {
    HUD_SETTINGS,
    countermeasureAmount,
    groupWeapons,
    nextPeak,
    recordsAt,
    summarizeWeapons,
    type ItemNames
  } from "./weapons";

  /**
   * Without `zones` (the DASHBOARD) the card only shows. In a cockpit card (opt-in), a counter
   * named in `zones` ("decoy", "noise") gets a clear button over it that presses that zone's key.
   */
  type Zone = { title: string; disabled: boolean };
  let {
    values,
    ship,
    names = {},
    zones = null,
    onzone = () => {},
    look = null,
    problem = $bindable(null)
  }: {
    values: Record<string, unknown>;
    ship: string | null;
    /** The game's own weapon names, when the PC app has read them. */
    names?: ItemNames;
    zones?: Record<string, Zone> | null;
    onzone?: (id: string) => void;
    /** "compact": lower rows, and the HUD settings on one line. */
    look?: string | null;
    /** Few decoys or noise left: the frame of the DASHBOARD's card. */
    problem?: "warn" | "bad" | null;
  } = $props();

  const weapons = $derived(recordsAt("weapons.weapons.", values));
  const groups = $derived(groupWeapons(weapons, names));
  const summary = $derived(summarizeWeapons(weapons));
  const counters = $derived(recordsAt("weapons.countermeasures.", values));
  const decoys = $derived(countermeasureAmount(counters, "COUNTERMEASURE_TYPE_DECOY"));
  const noise = $derived(countermeasureAmount(counters, "COUNTERMEASURE_TYPE_NOISE"));
  const gimbals = $derived(values["weapons.settings.gimbals_locked"]);
  const presetName = $derived(values["weapons.preset_name"]);
  const presetIndex = $derived(values["weapons.preset_index"]);
  const hud = $derived(HUD_SETTINGS.filter((setting) => typeof values[setting.path] === "boolean"));
  const hudShown = $derived(look === "compact" ? hud.toSorted((a, b) => Number(values[b.path] === true) - Number(values[a.path] === true)) : hud);
  const readyTone = $derived(
    summary.active === 0 ? "muted" : summary.ready === summary.active ? "good" : summary.ready > 0 ? "warn" : "muted"
  );

  // The game sends no maximum: the most seen since boarding this ship stands in for a full load.
  let peaks = $state<{ ship: string | null; decoys: number | null; noise: number | null }>({ ship: null, decoys: null, noise: null });
  $effect(() => {
    const current = peaks.ship === ship ? peaks : { ship, decoys: null, noise: null };
    const next = { ship, decoys: nextPeak(current.decoys, decoys), noise: nextPeak(current.noise, noise) };
    if (next.ship !== peaks.ship || next.decoys !== peaks.decoys || next.noise !== peaks.noise) peaks = next;
  });

  const low = (amount: number | null, peak: number | null) => amount !== null && peak !== null && peak > 0 && amount <= peak * 0.25;
  $effect(() => {
    problem = low(decoys, peaks.decoys) || low(noise, peaks.noise) ? "warn" : null;
  });

  let open = $state<Record<string, boolean>>({});

  function fill(amount: number | null, peak: number | null): number {
    if (amount === null || !peak) return 0;
    return Math.max(0, Math.min(100, (amount / peak) * 100));
  }
</script>

<div class="weapons-panel" class:compact={look === "compact"}>
  <div class="top">
    <div class="ready {readyTone}">
      <strong>{summary.total ? `${summary.ready}/${summary.active}` : "—"}</strong>
      <small>{summary.total ? "READY TO FIRE" : "NO WEAPONS"}</small>
      {#if summary.inPreset !== null && summary.inPreset < summary.total}
        <small class="sub">{summary.inPreset} OF {summary.total} IN PRESET</small>
      {/if}
    </div>

    {#each [{ id: "decoy", label: "DECOYS", amount: decoys, peak: peaks.decoys }, { id: "noise", label: "NOISE", amount: noise, peak: peaks.noise }] as counter (counter.label)}
      {@const zone = zones?.[counter.id]}
      <div class="counter" class:zoned={zone} class:low={low(counter.amount, counter.peak)} class:empty={counter.amount === 0}>
        {#if zone}
          <button type="button" class="zone-cover" aria-label={`Launch ${counter.label.toLowerCase()}`} title={zone.title} disabled={zone.disabled} onclick={() => onzone(counter.id)}></button>
        {/if}
        <small>{counter.label}</small>
        <strong>{counter.amount ?? "—"}</strong>
        <span class="bar" title={counter.peak ? `${counter.amount ?? 0} of ${counter.peak}, the most seen on this ship` : "No amount reported"}>
          <span style={`width:${fill(counter.amount, counter.peak)}%`}></span>
        </span>
      </div>
    {/each}

    <div class="gimbals" class:locked={gimbals === true} class:free={gimbals === false}>
      <small>GIMBALS</small>
      <strong>{gimbals === true ? "LOCKED" : gimbals === false ? "FREE" : "—"}</strong>
    </div>
  </div>

  {#if typeof presetName === "string" && presetName}
    <div class="preset">PRESET {typeof presetIndex === "number" ? presetIndex : "—"} · {presetName}</div>
  {/if}

  <div class="groups" title="The game does not report ammo counts or firing history.">
    {#if groups.length === 0}
      <p class="empty">NO WEAPONS REPORTED</p>
    {:else}
      {#each groups as group (group.key)}
        <div class="group {group.status.tone}">
          <button
            type="button"
            class="row"
            aria-expanded={group.count > 1 ? open[group.key] === true : undefined}
            disabled={group.count === 1}
            onclick={() => (open = { ...open, [group.key]: !open[group.key] })}
            title={group.weapons.map((weapon) => weapon.raw).filter(Boolean).join("\n")}
          >
            <span class="light"></span>
            <span class="count">{group.count}×</span>
            <span class="name">
              <b title={group.label}>{group.name?.model ?? group.label}</b>
              {#if group.name?.size}<i>{group.name.size}</i>{/if}
              {#if group.name?.maker}<em>{group.name.maker}</em>{/if}
            </span>
            {#if group.count > 1}
              <span class="pips" aria-hidden="true">
                {#each group.weapons as weapon (weapon.index)}<span class={weapon.status.tone}></span>{/each}
              </span>
            {/if}
            <strong class="state">{group.status.text}</strong>
            {#if group.count > 1}<span class="chevron" aria-hidden="true">{open[group.key] ? "▾" : "▸"}</span>{/if}
          </button>
          {#if open[group.key] && group.count > 1}
            <ul>
              {#each group.weapons as weapon, position (weapon.index)}
                <li class={weapon.status.tone}><span>#{position + 1}</span><strong>{weapon.status.text}</strong></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}
    {/if}
  </div>

  {#if hud.length}
    <div class="hud" aria-label="Weapon HUD settings">
      <small>HUD</small>
      {#each hudShown as setting (setting.path)}
        <span class:on={values[setting.path] === true} title={`${setting.label}: ${values[setting.path] === true ? "on" : "off"}`}>{setting.short}</span>
      {/each}
    </div>
  {/if}
</div>

<style>
  .weapons-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    height: 100%;
    min-height: 0;
    font-family: var(--font-mono);
  }

  small {
    overflow: hidden;
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A counter that presses a key (cockpit cards only): a clear button over the whole counter. */
  .counter.zoned {
    position: relative;
  }

  .zone-cover {
    position: absolute;
    inset: 0;
    border: 1px solid transparent;
    border-radius: inherit;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .zone-cover:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .zone-cover:active:not(:disabled) {
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .zone-cover:disabled {
    cursor: not-allowed;
  }

  .zone-cover:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  /* Summary: readiness, countermeasures, gimbals. */
  .top {
    display: grid;
    grid-template-columns: minmax(84px, 1.3fr) repeat(2, minmax(58px, 1fr)) minmax(62px, 1fr);
    gap: 6px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--edge);
  }

  .top > div {
    display: grid;
    align-content: start;
    gap: 3px;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--text) 6%, transparent);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .ready strong {
    color: var(--muted);
    font: 700 1.45rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  .ready.good strong {
    color: var(--signal);
  }

  .ready.warn strong {
    color: var(--warning);
  }

  .ready small {
    letter-spacing: 0.02em;
  }

  .ready .sub {
    color: color-mix(in srgb, var(--panel) 12%, color-mix(in srgb, var(--accent) 12%, var(--muted)));
    font-weight: 400;
  }

  .counter strong,
  .gimbals strong {
    color: var(--text);
    font-size: 1.05rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .bar {
    display: block;
    height: 4px;
    overflow: hidden;
    border-radius: calc(2px * var(--round));
    background: var(--edge);
  }

  .bar > span {
    display: block;
    height: 100%;
    border-radius: calc(2px * var(--round));
    background: var(--accent);
  }

  .counter.low strong {
    color: var(--warning);
  }

  .counter.low .bar > span {
    background: var(--warning);
  }

  .counter.empty strong {
    color: var(--error);
  }

  .gimbals strong {
    font-size: 0.9rem;
    letter-spacing: 0.06em;
  }

  .gimbals.locked {
    border-color: color-mix(in srgb, var(--signal) 56%, black);
    background: color-mix(in srgb, var(--signal) 7%, transparent);
  }

  .gimbals.locked strong {
    color: var(--signal);
  }

  .gimbals.free {
    border-color: color-mix(in srgb, var(--warning) 51%, var(--panel-raised));
    background: color-mix(in srgb, var(--warning) 6%, transparent);
  }

  .gimbals.free strong {
    color: var(--warning);
  }

  .preset {
    overflow: hidden;
    color: var(--muted);
    font-size: 0.6rem;
    letter-spacing: 0.06em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Weapon groups. */
  .groups {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 4px;
    /* Shrinks and scrolls when the card is short, but never grows: the HUD row stays under the weapons. */
    flex: 0 1 auto;
    min-height: 0;
    overflow: auto;
    scrollbar-color: color-mix(in srgb, var(--panel-deep) 56%, color-mix(in srgb, var(--accent-bright) 19%, var(--muted))) transparent;
    scrollbar-width: thin;
  }

  .group {
    border: 1px solid color-mix(in srgb, var(--text) 5%, transparent);
    border-left: 3px solid color-mix(in srgb, var(--background) 72%, color-mix(in srgb, var(--accent) 46%, var(--text)));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--text) 2%, transparent);
  }

  .group.good {
    border-left-color: var(--signal);
  }

  .group.warn {
    border-left-color: var(--warning);
  }

  .row {
    display: flex;
    width: 100%;
    min-height: 30px;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .row:disabled {
    cursor: default;
  }

  .row:not(:disabled):hover {
    background: color-mix(in srgb, var(--text) 3%, transparent);
  }

  .light {
    width: 7px;
    height: 7px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--muted);
  }

  .good .light {
    background: var(--signal);
    box-shadow: 0 0 6px color-mix(in srgb, var(--signal) 47%, transparent);
  }

  .warn .light {
    background: var(--warning);
  }

  .count {
    flex: 0 0 auto;
    min-width: 24px;
    color: var(--accent-bright);
    font-size: 0.74rem;
    font-weight: 700;
  }

  .name {
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    align-items: baseline;
    gap: 6px;
    overflow: hidden;
    white-space: nowrap;
  }

  .name b {
    overflow: hidden;
    color: var(--text);
    font-size: 0.74rem;
    text-overflow: ellipsis;
  }

  .name i {
    flex: 0 0 auto;
    padding: 0 4px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--accent);
    font-size: 0.6rem;
    font-style: normal;
    font-weight: 700;
  }

  .name em {
    overflow: hidden;
    color: var(--muted);
    font-size: 0.6rem;
    font-style: normal;
    text-overflow: ellipsis;
  }

  .pips {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    gap: 3px;
    max-width: 96px;
  }

  .pips span {
    width: 8px;
    height: 8px;
    border-radius: calc(2px * var(--round));
    background: color-mix(in srgb, var(--background) 72%, color-mix(in srgb, var(--accent) 46%, var(--text)));
  }

  .pips span.good {
    background: var(--signal);
  }

  .pips span.warn {
    background: var(--warning);
  }

  .state {
    flex: 0 0 auto;
    color: var(--muted);
    font-size: 0.64rem;
  }

  .good > .row .state {
    color: var(--signal);
  }

  .warn > .row .state {
    color: var(--warning);
  }

  .chevron {
    flex: 0 0 auto;
    width: 10px;
    color: var(--muted);
    font-size: 0.7rem;
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: 2px 10px;
    margin: 0;
    padding: 2px 10px 6px 47px;
    list-style: none;
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    color: var(--muted);
    font-size: 0.6rem;
  }

  li strong {
    font-weight: 700;
  }

  li.good strong {
    color: var(--signal);
  }

  li.warn strong {
    color: var(--warning);
  }

  .empty {
    margin: 0;
    padding: 10px 0;
    color: var(--muted);
    font-size: 0.65rem;
  }

  /* HUD settings as small on/off tags. */
  .hud {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    padding-top: 7px;
    border-top: 1px solid var(--edge);
  }

  .hud small {
    margin-right: 2px;
  }

  .hud span {
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--text) 7%, transparent);
    border-radius: calc(3px * var(--round));
    color: color-mix(in srgb, var(--background) 27%, color-mix(in srgb, var(--accent) 11%, var(--muted)));
    font-size: 0.62rem;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .hud span.on {
    border-color: color-mix(in srgb, var(--signal) 56%, black);
    background: color-mix(in srgb, var(--signal) 7%, transparent);
    color: var(--signal);
  }

  /* COMPACT: the weapons keep their room in a low card. The HUD settings take one line, those that are on first. */
  .compact {
    gap: 6px;
  }

  .compact .top {
    padding-bottom: 6px;
  }

  .compact .top > div {
    padding-block: 5px;
  }

  .compact .ready strong {
    font-size: 1.25rem;
  }

  .compact .preset {
    flex: none;
  }

  .compact .row {
    min-height: 26px;
    padding-block: 2px;
  }

  .compact .hud {
    height: calc(1.05rem + 7px);
    flex: none;
    overflow: hidden;
    padding-top: 6px;
  }

  .compact .hud small {
    display: none;
  }

  @media (max-width: 520px) {
    .top {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
