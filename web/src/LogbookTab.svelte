<script lang="ts">
  import { onDestroy } from "svelte";
  import {
    amountText,
    DEFAULT_LOGBOOK_FILTER,
    durationText,
    endText,
    filterSessions,
    LOGBOOK_PAGE,
    logbookBranches,
    logbookTotals,
    MISSION_END_NAMES,
    missionCounts,
    parseLogbook,
    placeName,
    sessionMs,
    type Logbook,
    type LogbookFilter,
    type LogbookSession,
    type LogbookStatus
  } from "./logbook";
  import { shipDisplayName } from "./visuals";

  /** LOGBOOK: every game session read from the game's logs, newest first; notes on the PC only. */
  let {
    status,
    canEdit
  }: {
    /** The state's `logbook`: its revision says when to fetch it again. */
    status: LogbookStatus | null;
    /** The PC writes notes; the phone only reads. */
    canEdit: boolean;
  } = $props();

  // Fetched again when the revision changes, at most this often (the live session changes a lot).
  const REFETCH_MS = 5000;

  let logbook = $state.raw<Logbook | null>(null);
  let loadError = $state("");
  let shown = $state(LOGBOOK_PAGE);
  let openId = $state<string | null>(null);
  let draft = $state("");
  let noteBusy = $state(false);
  let noteMessage = $state("");
  let noteTone = $state<"muted" | "good" | "error">("muted");

  // A state, so the effect below runs again after each fetch and catches a change made meanwhile.
  let fetchedRevision = $state(-1);
  let lastFetch = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let loading = false;

  async function load() {
    if (loading) return;
    loading = true;
    lastFetch = Date.now();
    const revision = status?.revision ?? 0;
    try {
      const response = await fetch("/api/logbook");
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      logbook = parseLogbook(data);
      fetchedRevision = revision;
      loadError = "";
    } catch (problem) {
      loadError = problem instanceof Error ? problem.message : String(problem);
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    const revision = status?.revision ?? 0;
    if (revision === fetchedRevision) return;
    if (timer) return;
    const wait = Math.max(0, lastFetch + REFETCH_MS - Date.now());
    timer = setTimeout(() => {
      timer = null;
      void load();
    }, fetchedRevision < 0 ? 0 : wait);
  });

  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });

  let filter = $state<LogbookFilter>({ ...DEFAULT_LOGBOOK_FILTER });

  const all = $derived(logbook?.sessions ?? []);
  const branches = $derived(logbookBranches(all));
  const menusOnly = $derived(
    all.filter((session) => !session.universe && !session.live && (filter.branch === null || session.branch === filter.branch)).length
  );
  const sessions = $derived(filterSessions(all, filter));
  const totals = $derived(logbookTotals(sessions));
  const visible = $derived(sessions.slice(0, shown));

  function setFilter(next: Partial<LogbookFilter>) {
    filter = { ...filter, ...next };
    shown = LOGBOOK_PAGE;
  }

  function shipName(ship: string): string {
    return logbook?.names[ship] ?? shipDisplayName(ship) ?? ship;
  }

  function itemName(item: string): string {
    return logbook?.names[item] ?? item;
  }

  const dateFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
  const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

  function toggle(session: LogbookSession) {
    if (openId === session.id) {
      openId = null;
      return;
    }
    openId = session.id;
    draft = session.note;
    noteMessage = "";
  }

  async function saveNote(session: LogbookSession) {
    noteBusy = true;
    noteMessage = "";
    try {
      const response = await fetch("/api/logbook/note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: session.id, text: draft })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      noteMessage = draft.trim() ? "NOTE SAVED" : "NOTE REMOVED";
      noteTone = "good";
      await load();
    } catch (problem) {
      noteMessage = problem instanceof Error ? problem.message : String(problem);
      noteTone = "error";
    } finally {
      noteBusy = false;
    }
  }

  function missionLine(session: LogbookSession): string {
    const counts = missionCounts(session.missions);
    return [
      counts.completed ? `${counts.completed} ✓` : "",
      counts.failed ? `${counts.failed} ✕` : "",
      counts.abandoned ? `${counts.abandoned} abandoned` : "",
      counts.interrupted ? `${counts.interrupted} interrupted` : "",
      counts.active ? `${counts.active} in progress` : ""
    ].filter(Boolean).join(" · ");
  }
</script>

<div id="logbook-panel" class="logbook" role="tabpanel" aria-labelledby="logbook-tab" tabindex="0">
  <header class="logbook-heading">
    <div>
      <p>EVERY SESSION · READ FROM THE GAME'S LOGS</p>
      <h2>LOGBOOK</h2>
    </div>
    {#if totals.first && totals.last}
      <span>{shortDate.format(new Date(totals.first))} → {shortDate.format(new Date(totals.last))}</span>
    {/if}
  </header>

  {#if status?.importing}
    <p class="logbook-progress" role="status">
      READING PAST SESSIONS… {status.importing.done} / {status.importing.total}
      <span class="bar" aria-hidden="true"><i style:width={`${Math.round((status.importing.done / Math.max(1, status.importing.total)) * 100)}%`}></i></span>
    </p>
  {/if}
  {#if loadError}<p class="logbook-error" role="alert">{loadError}</p>{/if}

  {#if all.length > 0 && (branches.length > 1 || menusOnly > 0)}
    <div class="logbook-filters" role="group" aria-label="Sessions shown">
      {#if branches.length > 1}
        <div class="branch-switch" role="radiogroup" aria-label="Game branch">
          {#each [null, ...branches] as branch (branch ?? "all")}
            <button
              role="radio"
              aria-checked={filter.branch === branch}
              class:active={filter.branch === branch}
              onclick={() => setFilter({ branch })}
            >{branch ?? "ALL"}</button>
          {/each}
        </div>
      {/if}
      {#if menusOnly > 0}
        <label class="menus-toggle" title="Sessions that never joined the universe: menus only, Arena Commander, a quick restart">
          <input type="checkbox" checked={filter.menus} onchange={(event) => setFilter({ menus: event.currentTarget.checked })} />
          <span>SHOW {menusOnly} {menusOnly === 1 ? "SESSION" : "SESSIONS"} WITHOUT THE UNIVERSE</span>
        </label>
      {/if}
    </div>
  {/if}

  {#if logbook && all.length === 0 && !status?.importing}
    <div class="empty-state">NO SESSION YET · PLAY STAR CITIZEN ON THIS PC: EACH SESSION SHOWS UP HERE</div>
  {:else if logbook && all.length > 0 && sessions.length === 0}
    <div class="empty-state">NO SESSION FOR THIS FILTER</div>
  {:else if sessions.length > 0}
    <section class="logbook-totals" aria-label="Totals">
      <div><b>{totals.sessions}</b><span>SESSIONS</span></div>
      <div><b>{totals.ms >= 36_000_000 ? `${Math.round(totals.ms / 3_600_000)} h` : durationText(totals.ms)}</b><span>PLAYED</span></div>
      <div><b>{totals.missions.completed}</b><span>MISSIONS DONE</span></div>
      <div><b>{totals.missions.failed} · {totals.missions.abandoned}</b><span>FAILED · ABANDONED</span></div>
      <div><b>{totals.quantum}</b><span>QUANTUM JUMPS</span></div>
      <div><b>{totals.lost}</b><span>SHIPS LOST</span></div>
      <div class="wide" title="Purchases and sales asked at the terminals: one the game refused still counts"><b>{amountText(totals.spent)} · {amountText(totals.sold)}</b><span>aUEC SPENT · SOLD</span></div>
      {#if totals.ships.length}
        <div class="favourites"><b>{totals.ships.slice(0, 3).map((entry) => shipName(entry.ship)).join(" · ")}</b><span>MOST FLOWN</span></div>
      {/if}
    </section>

    <ol class="logbook-sessions">
      {#each visible as session (session.id)}
        {@const open = openId === session.id}
        <li class:open class:live={session.live}>
          <button class="session-row" aria-expanded={open} onclick={() => toggle(session)}>
            <span class="when">
              <b>{dateFormat.format(new Date(session.started))}</b>
              <small>{timeFormat.format(new Date(session.started))} · {durationText(sessionMs(session))}</small>
            </span>
            <span class="what">
              <b>{session.ships.length ? session.ships.map(shipName).join(" · ") : session.universe ? "On foot" : "Menus only"}</b>
              <small>
                {missionLine(session) || (session.missions.length ? "" : "No mission")}
                {#if session.quantum} · {session.quantum} QT{/if}
                {#if session.lost.length} · {session.lost.length} lost{/if}
              </small>
            </span>
            <span class="tags">
              {#if session.live}<em class="live-tag">LIVE</em>{/if}
              <small>{session.branch}{session.version ? ` ${session.version}` : ""}</small>
              {#if session.note}<small title="Has a note">✎</small>{/if}
            </span>
          </button>

          {#if open}
            <div class="session-detail">
              <p class="end">{endText(session)}{session.universe ? "" : " · NEVER JOINED THE UNIVERSE"}</p>

              {#if session.missions.length}
                <h3>MISSIONS</h3>
                <ul>
                  {#each session.missions as mission, index (index)}
                    <li class={`mission ${mission.state}`}>
                      <span>{mission.title ?? "Untitled contract"}</span>
                      <small>{MISSION_END_NAMES[mission.state]}</small>
                    </li>
                  {/each}
                </ul>
              {/if}

              {#if session.lost.length}
                <h3>SHIPS LOST</h3>
                <ul>
                  {#each session.lost as lost, index (index)}
                    <li><span>{shipName(lost.ship)}</span><small>{lost.reason.toUpperCase()}</small></li>
                  {/each}
                </ul>
              {/if}

              {#if session.purchases.length}
                <h3>BOUGHT · {amountText(session.purchases.reduce((sum, buy) => sum + buy.price, 0))} aUEC</h3>
                <ul>
                  {#each session.purchases as buy, index (index)}
                    <li><span>{buy.quantity} × {itemName(buy.item)}</span><small>{amountText(buy.price)} · {placeName(buy.shop)}</small></li>
                  {/each}
                </ul>
              {/if}

              {#if session.sales.length}
                <h3>SOLD · {amountText(session.sales.reduce((sum, sale) => sum + sale.amount, 0))} aUEC</h3>
                <ul>
                  {#each session.sales as sale, index (index)}
                    <li><span>{sale.quantity} units</span><small>{amountText(sale.amount)} · {placeName(sale.shop)}</small></li>
                  {/each}
                </ul>
              {/if}

              <h3>NOTE</h3>
              {#if canEdit}
                <textarea bind:value={draft} maxlength="2000" rows="3" placeholder="What happened in this session?"></textarea>
                <div class="note-row">
                  <button class="button" disabled={noteBusy || draft.trim() === session.note.trim()} onclick={() => saveNote(session)}>SAVE NOTE</button>
                  {#if noteMessage}<span class={`note-message tone-${noteTone}`} role="status">{noteMessage}</span>{/if}
                </div>
              {:else}
                <p class="note">{session.note || "No note. Write one on the PC."}</p>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ol>

    {#if shown < sessions.length}
      <button class="button more" onclick={() => (shown += LOGBOOK_PAGE)}>SHOW {Math.min(LOGBOOK_PAGE, sessions.length - shown)} OLDER SESSIONS</button>
    {/if}
    <p class="logbook-footnote">Ships, missions, jumps and shop requests as the game logs them. Mission rewards in aUEC are not in the logs. Nothing leaves this PC.</p>
  {:else if !loadError}
    <p class="logbook-progress">LOADING…</p>
  {/if}
</div>

<style>
  .logbook {
    display: grid;
    align-content: start;
    gap: 12px;
    padding: 14px;
  }

  .logbook-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 16px;
    padding: 3px 1px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .logbook-heading div {
    display: grid;
    gap: 5px;
  }

  .logbook-heading p,
  .logbook-heading h2 {
    margin: 0;
  }

  .logbook-heading p {
    color: var(--accent);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .logbook-heading h2 {
    color: var(--text);
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  .logbook-heading span,
  .logbook-progress,
  .logbook-footnote {
    color: var(--muted);
    font: 600 0.66rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .logbook-progress {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
  }

  .bar {
    flex: 1;
    max-width: 260px;
    height: 4px;
    overflow: hidden;
    border-radius: calc(2px * var(--round));
    background: var(--edge-soft);
  }

  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .logbook-error {
    margin: 0;
    color: var(--error);
    font: 600 0.72rem var(--font-mono);
  }

  .logbook-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 18px;
  }

  .branch-switch {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .branch-switch button {
    padding: 5px 11px;
    border: 0;
    border-right: 1px solid var(--edge-soft);
    background: none;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .branch-switch button:last-child {
    border-right: 0;
  }

  .branch-switch button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  .menus-toggle {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .menus-toggle input {
    accent-color: var(--accent);
  }

  .logbook-totals {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    gap: 8px;
  }

  .logbook-totals div {
    display: grid;
    gap: 3px;
    padding: 10px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .logbook-totals .favourites,
  .logbook-totals .wide {
    grid-column: span 2;
  }

  .logbook-totals b {
    overflow: hidden;
    color: var(--accent-bright);
    font: var(--display-weight) 1.05rem var(--font-display);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .logbook-totals span {
    color: var(--muted);
    font: 600 0.56rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .logbook-sessions {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .logbook-sessions > li {
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 45%, var(--panel));
  }

  .logbook-sessions > li.open {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--edge));
  }

  .logbook-sessions > li.live {
    border-left: 3px solid var(--signal);
  }

  .session-row {
    display: grid;
    grid-template-columns: minmax(150px, 0.8fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 9px 12px;
    border: 0;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .session-row:hover {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }

  .session-row > span {
    display: grid;
    gap: 3px;
    min-width: 0;
  }

  .session-row b {
    overflow: hidden;
    font: 600 0.86rem var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .session-row small {
    overflow: hidden;
    color: var(--muted);
    font: 0.7rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tags {
    justify-items: end;
  }

  .live-tag {
    padding: 1px 6px;
    border: 1px solid var(--ink-good-edge);
    border-radius: calc(3px * var(--round));
    color: var(--ink-good);
    font: normal 700 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .session-detail {
    display: grid;
    gap: 6px;
    padding: 4px 12px 12px;
    border-top: 1px solid var(--edge-soft);
  }

  .session-detail h3 {
    margin: 8px 0 0;
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .session-detail .end {
    margin: 6px 0 0;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .session-detail ul {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .session-detail li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 0.82rem;
  }

  .session-detail li small {
    flex: none;
    color: var(--muted);
    font: 0.7rem var(--font-mono);
  }

  .mission.completed small { color: var(--signal); }
  .mission.failed small { color: var(--error); }
  .mission.abandoned small,
  .mission.interrupted small { color: var(--warning); }

  textarea {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 0.85rem var(--font-ui);
    resize: vertical;
  }

  .note {
    margin: 0;
    color: var(--text);
    font-size: 0.85rem;
    white-space: pre-line;
  }

  .note-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .note-message {
    font: 600 0.7rem var(--font-mono);
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }

  .more {
    justify-self: center;
  }

  .logbook-footnote {
    margin: 0;
    font-weight: 400;
  }

  @media (max-width: 720px) {
    .session-row {
      grid-template-columns: 1fr auto;
    }

    .session-row .what {
      grid-column: 1 / -1;
      grid-row: 2;
    }

    .logbook-totals .favourites {
      grid-column: 1 / -1;
    }
  }
</style>
