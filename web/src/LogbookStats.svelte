<script lang="ts">
  import { durationText, gainText, type LogbookSession } from "./logbook";
  import { logbookStats, STATS_WEEKS, type StatsRecord } from "./logbookStats";

  /** LOGBOOK → STATS: hours a week, the ships and missions that come back most, and the best sessions. */
  let {
    sessions,
    now,
    shipName,
    onship,
    onsession
  }: {
    /** Those the filters let through, newest first. */
    sessions: readonly LogbookSession[];
    now: number;
    shipName: (ship: string) => string;
    /** Show the sessions of a ship. */
    onship: (ship: string) => void;
    onsession: (session: LogbookSession) => void;
  } = $props();

  const stats = $derived(logbookStats(sessions, now));
  const longest = $derived(Math.max(1, ...stats.weeks.map((week) => week.ms)));
  const mostShip = $derived(Math.max(1, ...stats.ships.map((entry) => entry.sessions)));
  const mostMission = $derived(Math.max(1, ...stats.missions.map((entry) => entry.times)));
  const known = $derived(stats.results.done + stats.results.failed + stats.results.dropped);

  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
  const fullDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

  const RECORDS: Record<StatsRecord["id"], { name: string; text: (value: number) => string }> = {
    time: { name: "LONGEST SESSION", text: durationText },
    missions: { name: "MOST MISSIONS DONE", text: String },
    jumps: { name: "MOST QUANTUM JUMPS", text: String },
    gain: { name: "MOST aUEC WON", text: gainText }
  };
  const times = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;
</script>

<div class="stats">
  <section class="wide" aria-label="Hours a week">
    <header><h3>HOURS A WEEK</h3><small>{durationText(stats.averageMs)} a week on average · last {STATS_WEEKS} weeks</small></header>
    <ol class="weeks">
      {#each stats.weeks as week, index (week.start.getTime())}
        <li class:current={index === stats.weeks.length - 1} title={`Week of ${fullDay.format(week.start)}: ${week.sessions ? `${durationText(week.ms)}, ${times(week.sessions, "session")}` : "not played"}`}>
          <b>{week.sessions ? durationText(week.ms) : ""}</b>
          <span class="column"><i style:height={`${(week.ms / longest) * 100}%`}></i></span>
          <small>{index === stats.weeks.length - 1 ? "THIS WEEK" : day.format(week.start)}</small>
        </li>
      {/each}
    </ol>
  </section>

  <section aria-label="Ships flown most">
    <header><h3>MOST FLOWN</h3><small>sessions with each ship</small></header>
    {#if stats.ships.length}
      <ul class="lines">
        {#each stats.ships as entry (entry.ship)}
          <li>
            <button title={`Show the sessions with ${shipName(entry.ship)}`} onclick={() => onship(entry.ship)}>
              <span>{shipName(entry.ship)}</span><b>{entry.sessions}</b>
              <i class="track"><i style:width={`${(entry.sessions / mostShip) * 100}%`}></i></i>
            </button>
          </li>
        {/each}
      </ul>
    {:else}<p>No ship flown in these sessions.</p>{/if}
  </section>

  <section aria-label="Missions">
    <header><h3>MISSIONS</h3>{#if stats.success !== null}<small title="Of the missions done, failed or abandoned">{Math.round(stats.success * 100)}% done</small>{/if}</header>
    {#if known}
      <div class="results" aria-hidden="true">
        <i class="done" style:flex-grow={stats.results.done}></i><i class="failed" style:flex-grow={stats.results.failed}></i><i class="dropped" style:flex-grow={stats.results.dropped}></i>
      </div>
      <p class="legend">
        <span class="done"><b>{stats.results.done}</b> DONE</span>
        <span class="failed"><b>{stats.results.failed}</b> FAILED</span>
        <span class="dropped" title="Abandoned, or cut short by the end of the game"><b>{stats.results.dropped}</b> ABANDONED OR CUT SHORT</span>
      </p>
    {/if}
    {#if stats.missions.length}
      <ul class="lines">
        {#each stats.missions as entry (entry.title)}
          <li title={`${entry.title}: accepted ${times(entry.times, "time")}, done ${times(entry.done, "time")}`}>
            <span>{entry.title}</span><b>{entry.done}<em>&nbsp;/ {entry.times}</em></b>
            <i class="track"><i class="part" style:width={`${(entry.times / mostMission) * 100}%`}></i><i class="good" style:width={`${(entry.done / mostMission) * 100}%`}></i></i>
          </li>
        {/each}
      </ul>
    {:else}<p>No mission in these sessions.</p>{/if}
  </section>

  {#if stats.records.length}
    <section class="wide" aria-label="Best sessions">
      <header><h3>BEST SESSIONS</h3><small>click one to open it</small></header>
      <div class="records">
        {#each stats.records as { id, value, session } (id)}
          <button onclick={() => onsession(session)}>
            <small>{RECORDS[id].name}</small>
            <b>{RECORDS[id].text(value)}</b>
            <span>{fullDay.format(new Date(session.started))}{session.ships.length ? ` · ${shipName(session.ships[0])}` : ""}</span>
          </button>
        {/each}
      </div>
    </section>
  {/if}
</div>

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 12px;
  }

  section {
    display: grid;
    align-content: start;
    min-width: 0;
    height: 100%;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
  }

  .wide {
    grid-column: 1 / -1;
  }

  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 14px;
    border-bottom: 1px solid var(--edge-soft);
  }

  h3,
  p,
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  h3 {
    color: var(--accent);
    font: var(--display-weight) 0.82rem var(--font-display);
    letter-spacing: 0.1em;
  }

  small {
    color: var(--muted);
    font: 500 0.74rem var(--font-ui);
  }

  p {
    padding: 14px;
    color: var(--muted);
    font-size: 0.82rem;
  }

  .weeks {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 10px;
    padding: 14px;
  }

  .weeks li {
    display: grid;
    align-content: start;
    min-width: 0;
    gap: 5px;
    text-align: center;
  }

  .weeks b {
    height: 1.1rem;
    color: var(--text);
    font: 700 0.82rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .weeks small {
    font-size: 0.68rem;
    white-space: nowrap;
  }

  .column {
    display: flex;
    height: 130px;
    align-items: flex-end;
    border-bottom: 1px solid var(--edge);
    border-radius: calc(3px * var(--round)) calc(3px * var(--round)) 0 0;
    background: color-mix(in srgb, var(--text) 3%, transparent);
  }

  .column i {
    width: 100%;
    border-radius: inherit;
    background: color-mix(in srgb, var(--accent) 62%, var(--panel));
  }

  .current .column i {
    background: var(--accent-bright);
  }

  .weeks .current small {
    color: var(--accent-bright);
    white-space: normal;
  }

  .lines {
    display: grid;
    gap: 11px;
    padding: 14px;
  }

  .lines li:not(:has(button)),
  .lines button {
    display: grid;
    width: 100%;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 5px 12px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    font: 600 0.86rem var(--font-ui);
    text-align: left;
  }

  .lines button {
    cursor: pointer;
  }

  .lines button:hover span {
    color: var(--accent-bright);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .lines span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lines b {
    font-variant-numeric: tabular-nums;
  }

  .lines em {
    color: var(--muted);
    font-style: normal;
    font-weight: 500;
  }

  .track {
    position: relative;
    height: 6px;
    grid-column: 1 / -1;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  .track i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: var(--accent);
  }

  .track .part {
    background: color-mix(in srgb, var(--muted) 55%, var(--panel));
  }

  .track .good {
    background: var(--signal);
  }

  .results {
    display: flex;
    height: 12px;
    gap: 2px;
    margin: 14px 14px 0;
    overflow: hidden;
    border-radius: calc(3px * var(--round));
  }

  .results i {
    flex-basis: 0;
  }

  .results .done { background: var(--signal); }
  .results .failed { background: var(--error); }
  .results .dropped { background: var(--warning); }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    padding: 8px 14px 0;
    font: 600 0.7rem var(--font-ui);
    letter-spacing: 0.04em;
  }

  .legend b { font-size: 0.95rem; }
  .legend .done b { color: var(--ink-good); }
  .legend .failed b { color: var(--ink-error); }
  .legend .dropped b { color: var(--warning); }

  .records {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 10px;
    padding: 14px;
  }

  .records button {
    display: grid;
    min-width: 0;
    gap: 4px;
    padding: 10px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--text) 3%, transparent);
    color: var(--muted);
    font: 500 0.78rem var(--font-ui);
    text-align: left;
    cursor: pointer;
  }

  .records button:hover {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--edge));
  }

  .records b {
    color: var(--accent-bright);
    font: var(--display-weight) 1.25rem var(--font-display);
  }

  .records small {
    font-size: 0.68rem;
    letter-spacing: 0.06em;
  }

  @media (max-width: 820px) {
    .stats {
      grid-template-columns: minmax(0, 1fr);
    }

    .weeks {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 6px;
    }

    .weeks li:nth-child(-n + 6) {
      display: none;
    }
  }
</style>
