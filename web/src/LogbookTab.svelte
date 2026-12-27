<script lang="ts">
  import { onDestroy, tick } from "svelte";
  import BlueprintsView from "./BlueprintsView.svelte";
  import LogbookStats from "./LogbookStats.svelte";
  import { copyText } from "./clipboard";
  import {
    amountText,
    blueprintsOf,
    branchTone,
    DEFAULT_LOGBOOK_FILTER,
    durationText,
    endText,
    filterSessions,
    gainText,
    isEmpty,
    LOGBOOK_PAGE,
    logbookBranches,
    logbookTotals,
    LOG_END_NAMES,
    MISSION_END_NAMES,
    missionCounts,
    monthGroups,
    noteChanges,
    parseLogbook,
    placeName,
    playingNow,
    sessionText,
    type Logbook,
    type LogbookFilter,
    type LogbookSession,
    type LogbookStatus,
    type TextStyle
  } from "./logbook";
  import type { ScmdbState } from "./scmdb";
  import ScmdbPanel from "./ScmdbPanel.svelte";
  import { shipDisplayName } from "./visuals";

  /** LOGBOOK: every game session read from the game's logs, newest first; notes on the PC only. */
  let {
    status,
    canEdit,
    scmdb,
    wanted,
    wantedSound,
    onwantedsound,
    page = $bindable("sessions"),
    system,
    craftRevision,
    clientId
  }: {
    /** The state's `logbook`: its revision says when to fetch it again. */
    status: LogbookStatus | null;
    /** The PC writes notes; the phone only reads. */
    canEdit: boolean;
    /** The connection to scmdb.net; null on the phone. */
    scmdb: ScmdbState | null;
    /** The names of the blueprints the player wants. */
    wanted: readonly string[];
    /** A chime when an accepted mission can give one of them. */
    wantedSound: boolean;
    onwantedsound: (enabled: boolean) => void;
    page?: "sessions" | "stats" | "blueprints";
    /** The star system the player is in, when the game says it. */
    system: string | null;
    /** The list to craft, or the imported blueprints, changed: read them again. */
    craftRevision: number;
    clientId: string;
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

  // PLAYING NOW turns off on its own once the game stops writing its log.
  let now = $state(Date.now());
  const clock = setInterval(() => (now = Date.now()), 30_000);

  onDestroy(() => {
    if (timer) clearTimeout(timer);
    clearInterval(clock);
  });

  let filter = $state<LogbookFilter>({ ...DEFAULT_LOGBOOK_FILTER });

  const all = $derived(logbook?.sessions ?? []);
  const branches = $derived(logbookBranches(all));
  const empty = $derived(all.filter((session) => isEmpty(session) && (filter.branch === null || session.branch === filter.branch)).length);
  const sessions = $derived(filterSessions(all, filter, shipName));
  const totals = $derived(logbookTotals(sessions));
  const blueprints = $derived(blueprintsOf(sessions));
  const visible = $derived(sessions.slice(0, shown));
  const months = $derived(monthGroups(visible));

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

  /** A click on a ship shows its sessions, another one shows them all again. */
  function findShip(ship: string) {
    const name = shipName(ship);
    setFilter({ words: filter.words === name ? "" : name });
  }

  /** STATS: a ship's sessions, or one of them open. */
  function showShip(ship: string) {
    setFilter({ words: shipName(ship) });
    page = "sessions";
  }

  function showSession(session: LogbookSession) {
    shown = Math.max(shown, sessions.indexOf(session) + 1);
    if (openId !== session.id) toggle(session);
    page = "sessions";
    void tick().then(() => document.querySelector(".logbook-sessions > li.open")?.scrollIntoView({ block: "center" }));
  }

  let copied = $state<{ id: string; text: string; failed: boolean } | null>(null);

  async function copySession(session: LogbookSession, style: TextStyle) {
    const done = await copyText(sessionText(session, style, shipName));
    copied = { id: session.id, text: done ? "COPIED: PASTE IT WITH CTRL+V" : "COULD NOT COPY", failed: !done };
  }

  const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric" });
  const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

  function monthLabel(key: string): string {
    const [year, month] = key.split("-").map(Number);
    return monthFormat.format(new Date(year, month - 1, 1)).toUpperCase();
  }

  function monthHours(list: readonly LogbookSession[]): string {
    return durationText(list.reduce((sum, session) => sum + session.playedMs, 0));
  }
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
    copied = null;
  }

  async function saveNote(session: LogbookSession) {
    noteBusy = true;
    noteMessage = "";
    try {
      // In order: a note leaves the other starts only once it is saved on the first.
      for (const change of noteChanges(session, draft)) {
        const response = await fetch("/api/logbook/note", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      }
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

  /** Under the ships: the mission titles, else what kind of session it was. */
  function missionTitles(session: LogbookSession): string {
    const titles = [...new Set(session.missions.map((mission) => mission.title ?? "Untitled contract"))];
    if (!titles.length) return "No mission";
    return titles.length > 2 ? `${titles.slice(0, 2).join(" · ")} +${titles.length - 2}` : titles.join(" · ");
  }
</script>

<div id="logbook-panel" class="logbook" role="tabpanel" aria-labelledby="logbook-tab" tabindex="0">
  <header class="logbook-heading">
    <div>
      <p>EVERY SESSION · READ FROM THE GAME'S LOGS</p>
      <h2>LOGBOOK</h2>
    </div>
    <div class="heading-end">
      {#if page !== "blueprints" && totals.first && totals.last}
        <span>{shortDate.format(new Date(totals.first))} → {shortDate.format(new Date(totals.last))}</span>
      {/if}
      <div class="branch-switch page-switch" role="tablist" aria-label="Logbook page">
        <button role="tab" aria-selected={page === "sessions"} class:active={page === "sessions"} onclick={() => (page = "sessions")}>SESSIONS</button>
        <button role="tab" aria-selected={page === "stats"} class:active={page === "stats"} onclick={() => (page = "stats")}>STATS</button>
        <button role="tab" aria-selected={page === "blueprints"} class:active={page === "blueprints"} onclick={() => (page = "blueprints")}>BLUEPRINTS</button>
      </div>
    </div>
  </header>

  {#if scmdb}<ScmdbPanel state={scmdb} />{/if}
  {#if status?.importing}
    <p class="logbook-progress" role="status">
      READING PAST SESSIONS… {status.importing.done} / {status.importing.total}
      <span class="bar" aria-hidden="true"><i style:width={`${Math.round((status.importing.done / Math.max(1, status.importing.total)) * 100)}%`}></i></span>
    </p>
  {/if}
  {#if loadError}<p class="logbook-error" role="alert">{loadError}</p>{/if}

  {#if page === "blueprints"}
    <BlueprintsView sessions={all} {wanted} {wantedSound} {onwantedsound} {system} {canEdit} {clientId} revision={craftRevision} sync={scmdb?.sync ?? null} />
  {:else}
  {#if all.length > 0}
    <div class="logbook-filters" role="group" aria-label="Sessions shown">
      {#if branches.length > 1}
        <div class="branch-switch" role="radiogroup" aria-label="Game branch">
          {#each [null, ...branches] as branch (branch ?? "all")}
            <button
              role="radio"
              aria-checked={filter.branch === branch}
              class:active={filter.branch === branch}
              onclick={() => setFilter({ branch })}
            >{#if branch}<i class={`dot branch-${branchTone(branch)}`} aria-hidden="true"></i>{/if}{branch ?? "ALL"}</button>
          {/each}
        </div>
      {/if}
      {#if empty > 0}
        <label class="empty-toggle" title="On foot, with no mission, jump, purchase or sale">
          <input type="checkbox" checked={filter.empty} onchange={(event) => setFilter({ empty: event.currentTarget.checked })} />
          <span>SHOW {empty} EMPTY {empty === 1 ? "SESSION" : "SESSIONS"}</span>
        </label>
      {/if}
      <input
        class="find"
        type="search"
        aria-label="Find a ship, a mission, a blueprint, an item or a note"
        placeholder="FIND A SHIP, A MISSION…"
        value={filter.words}
        oninput={(event) => setFilter({ words: event.currentTarget.value })}
      />
    </div>
  {/if}

  {#if logbook && all.length === 0 && !status?.importing}
    <div class="empty-state">NO SESSION YET · PLAY STAR CITIZEN ON THIS PC: EACH SESSION SHOWS UP HERE</div>
  {:else if logbook && all.length > 0 && sessions.length === 0}
    <div class="empty-state">NO SESSION FOR THIS FILTER</div>
  {:else if sessions.length > 0 && page === "stats"}
    <LogbookStats {sessions} {now} {shipName} onship={showShip} onsession={showSession} />
    <p class="logbook-footnote">From the sessions above: the filters apply here too. The game's logs do not say how long each ship was flown.</p>
  {:else if sessions.length > 0}
    <section class="logbook-totals" aria-label="Totals">
      <div><b>{totals.sessions}</b><span>SESSIONS</span></div>
      <div><b>{totals.ms >= 36_000_000 ? `${Math.round(totals.ms / 3_600_000)} h` : durationText(totals.ms)}</b><span>PLAYED</span></div>
      <div><b>{totals.missions.completed}</b><span>MISSIONS DONE</span></div>
      <div><b>{totals.missions.failed} · {totals.missions.abandoned}</b><span>FAILED · ABANDONED</span></div>
      <button
        class="blueprints-tile"
        title="Received in these sessions, each counted once. Click for those received and those still to get"
        onclick={() => (page = "blueprints")}
      ><b>{blueprints.length}</b><span>BLUEPRINTS ›</span></button>
      <div><b>{totals.quantum}</b><span>QUANTUM JUMPS</span></div>
      <div><b>{totals.lost}</b><span>SHIPS LOST</span></div>
      <div class="wide" title="Purchases and sales asked at the terminals: one the game refused still counts"><b>{amountText(totals.spent)} · {amountText(totals.sold)}</b><span>aUEC SPENT · SOLD</span></div>
      {#if totals.ships.length}
        <div class="favourites">
            <b>
              {#each totals.ships.slice(0, 3) as entry, index (entry.ship)}
                {index ? " · " : ""}<button title={`${shipName(entry.ship)}: ${entry.sessions} ${entry.sessions === 1 ? "session" : "sessions"}`} aria-pressed={filter.words === shipName(entry.ship)} onclick={() => findShip(entry.ship)}>{shipName(entry.ship)}</button>
              {/each}
            </b>
            <span>MOST FLOWN</span>
          </div>
      {/if}
    </section>

    {#each months as month (month.key)}
      <section class="logbook-month" aria-label={monthLabel(month.key)}>
        <h3 class="month-heading"><span>{monthLabel(month.key)}</span><small>{month.sessions.length} {month.sessions.length === 1 ? "SESSION" : "SESSIONS"} · {monthHours(month.sessions)}</small></h3>
        <ol class="logbook-sessions">
          {#each month.sessions as session (session.id)}
            {@const open = openId === session.id}
            {@const playing = playingNow(session, now)}
            {@const counts = missionCounts(session.missions)}
            <li class={`branch-${branchTone(session.branch)}`} class:open class:playing>
              <button class="session-row" aria-expanded={open} onclick={() => toggle(session)}>
                <span class="when">
                  <b>{dayFormat.format(new Date(session.started))}</b>
                  <small>{timeFormat.format(new Date(session.started))}</small>
                </span>
                <span class="length">{durationText(session.playedMs)}</span>
                <span class="what">
                  <b>{#if playing}<em class="playing-tag"><i aria-hidden="true"></i>PLAYING NOW</em>{/if}{session.ships.length ? session.ships.map(shipName).join(" · ") : session.universe ? "On foot" : "Menus only"}</b>
                  <small>{missionTitles(session)}</small>
                </span>
                <span class="counters">
                  <i class="count done" title="Missions completed">{counts.completed ? `✓ ${counts.completed}` : ""}</i>
                  <i class="count failed" title="Missions failed">{counts.failed ? `✕ ${counts.failed}` : ""}</i>
                  <i class="count dropped" title="Missions abandoned or cut short">{counts.abandoned + counts.interrupted ? `⊘ ${counts.abandoned + counts.interrupted}` : ""}</i>
                  <i class="count" title="Blueprints received">{session.blueprints.length ? `BP ${session.blueprints.length}` : ""}</i>
                  <i class="count" title="Quantum jumps">{session.quantum ? `QT ${session.quantum}` : ""}</i>
                  <i class="count lost" title="Ships lost">{session.lost.length ? `LOST ${session.lost.length}` : ""}</i>
                </span>
                <span class="tags">
                  {#if session.starts.length > 1}
                    <small class="restart-mark" title={`The game was started ${session.starts.length} times`}>↻ {session.starts.length - 1}</small>
                  {/if}
                  {#if session.note}<small class="note-mark" title="Has a note">✎</small>{/if}
                  <span class="branch-chip" title={`${session.branch || "Unknown branch"}${session.version ? ` · version ${session.version}` : ""}`}>
                    <b>{session.branch || "?"}</b>
                    {#if session.version}<small>{session.version}</small>{/if}
                  </span>
                </span>
              </button>

              {#if open}
                <div class="session-detail">
                  <div class="detail-top">
                    <p class="end">{endText(session)}{session.universe ? "" : " · NEVER JOINED THE UNIVERSE"}{#if session.gain !== null}<span title="Your balance at the end of the session, less the one at its start">{` · ${gainText(session.gain)} aUEC`}</span>{/if}</p>
                    {#if copied?.id === session.id}<span class={`note-message tone-${copied.failed ? "error" : "good"}`} role="status">{copied.text}</span>{/if}
                    <button class="button" title="With Discord's bold, lists and emoji" onclick={() => copySession(session, "discord")}>COPY FOR DISCORD</button>
                    <button class="button" title="Plain text, for anywhere else" onclick={() => copySession(session, "plain")}>COPY AS TEXT</button>
                  </div>

                  {#if session.starts.length > 1}
                    <h3>GAME STARTED {session.starts.length} TIMES</h3>
                    <ul>
                      {#each session.starts as start, index (start.id)}
                        <li>
                          <span>{timeFormat.format(new Date(start.started))} → {timeFormat.format(new Date(start.ended))}</span>
                          <small>{durationText(start.playedMs)} · {index < session.starts.length - 1 ? LOG_END_NAMES[start.end] : endText(session)}</small>
                        </li>
                      {/each}
                    </ul>
                  {/if}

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

                  {#if session.blueprints.length}
                    <h3>BLUEPRINTS</h3>
                    <ul>
                      {#each session.blueprints as blueprint, index (index)}
                        <li><span>{blueprint.name}</span><small class="from">{blueprint.mission ? `${blueprint.mission} · ` : ""}{timeFormat.format(new Date(blueprint.at))}</small></li>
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
      </section>
    {/each}

    {#if shown < sessions.length}
      <button class="button more" onclick={() => (shown += LOGBOOK_PAGE)}>SHOW {Math.min(LOGBOOK_PAGE, sessions.length - shown)} OLDER SESSIONS</button>
    {/if}
    <p class="logbook-footnote">Ships, missions, jumps and shop requests as the game logs them; blueprints with the game in English only. aUEC won or spent: from the game's telemetry, for the sessions played with this app open. {scmdb?.enabled ? "Only SCMDB is told of your missions and blueprints." : "Nothing leaves this PC."}</p>
  {:else if !loadError}
    <p class="logbook-progress">LOADING…</p>
  {/if}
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

  .logbook-heading > div:first-child {
    display: grid;
    gap: 5px;
  }

  .heading-end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: end;
    gap: 8px 14px;
  }

  .logbook-heading p,
  .logbook-heading h2 {
    margin: 0;
  }

  .logbook-heading p {
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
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

  .empty-toggle {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .empty-toggle input {
    accent-color: var(--accent);
  }

  .find {
    flex: 0 1 260px;
    min-width: 0;
    margin-left: auto;
    padding: 5px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.68rem var(--font-mono);
  }

  .logbook-totals {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 8px;
  }

  .logbook-totals div,
  .blueprints-tile {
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
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .blueprints-tile {
    color: inherit;
    text-align: left;
  }

  .blueprints-tile {
    cursor: pointer;
  }

  .blueprints-tile:hover {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--edge));
  }

  .favourites button {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .favourites button:hover,
  .favourites button[aria-pressed="true"] {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* Each branch's colour: LIVE green, PTU blue, the others warm. Fixed inks, so they stay apart in
     every app theme (their light variants in the light ones). */
  .branch-live { --branch: var(--ink-good); }
  .branch-ptu { --branch: var(--ink-night); }
  .branch-other { --branch: var(--ink-hot); }

  .branch-switch .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--branch);
    vertical-align: 1px;
  }

  .logbook-month {
    display: grid;
    gap: 6px;
  }

  .month-heading {
    position: sticky;
    top: var(--bar, 0px);
    z-index: 1;
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin: 8px 0 0;
    padding: 6px 2px;
    border-bottom: 1px solid var(--edge-soft);
    background: color-mix(in srgb, var(--background) 92%, transparent);
  }

  .month-heading span {
    color: var(--accent);
    font: var(--display-weight) 0.78rem var(--font-display);
    letter-spacing: 0.14em;
  }

  .month-heading small {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .logbook-sessions {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .logbook-sessions > li {
    overflow: hidden;
    border: 1px solid var(--edge-soft);
    border-left: 3px solid var(--branch);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--branch) 4%, color-mix(in srgb, var(--background) 45%, var(--panel)));
  }

  .logbook-sessions > li.open {
    border-color: color-mix(in srgb, var(--accent) 40%, var(--edge));
    border-left-color: var(--branch);
  }

  .logbook-sessions > li.playing {
    border-color: color-mix(in srgb, var(--accent) 55%, var(--edge));
    border-left-color: var(--branch);
  }

  .session-row {
    display: grid;
    /* The last two have their own width: the counters stay in line whatever the marks beside the branch. */
    grid-template-columns: 64px 64px minmax(0, 1fr) auto 164px;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 7px 12px;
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
    gap: 2px;
    min-width: 0;
  }

  .session-row b {
    overflow: hidden;
    font: 600 0.84rem var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .session-row small {
    overflow: hidden;
    color: var(--muted);
    font: 0.68rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .length {
    color: color-mix(in srgb, var(--muted) 50%, var(--text));
    font: 600 0.74rem var(--font-mono);
  }

  /* Missions, jumps and losses in columns, so they line up from row to row. */
  .session-row > .counters {
    display: grid;
    grid-template-columns: repeat(3, 36px) 44px 48px 58px;
    gap: 6px;
  }

  .count {
    color: var(--muted);
    font: normal 600 0.7rem var(--font-mono);
    white-space: nowrap;
  }

  .count.done { color: var(--ink-good); }
  .count.failed,
  .count.lost { color: var(--ink-error); }
  .count.dropped { color: var(--warning); }

  .session-row > .tags {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
  }

  .branch-chip {
    display: grid;
    justify-items: center;
    gap: 1px;
    min-width: 76px;
    padding: 3px 8px;
    border: 1px solid color-mix(in srgb, var(--branch) 60%, transparent);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--branch) 14%, transparent);
  }

  .session-row .branch-chip b {
    color: var(--branch);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.12em;
  }

  .session-row .branch-chip small {
    color: color-mix(in srgb, var(--branch) 55%, var(--muted));
    font-size: 0.6rem;
  }

  .note-mark {
    font-size: 0.8rem;
  }

  .session-row .restart-mark {
    font-weight: 600;
  }

  .playing-tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-right: 9px;
    padding: 2px 8px;
    border: 1px solid color-mix(in srgb, var(--accent) 60%, transparent);
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font: normal 700 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
    white-space: nowrap;
  }

  /* Information, not decoration: it pulses whatever the ANIMATIONS switch says. */
  .playing-tag i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    animation: playing-pulse 1.6s ease-in-out infinite;
  }

  @keyframes playing-pulse {
    50% { opacity: 0.25; }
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

  .detail-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-top: 6px;
  }

  .session-detail .end {
    flex: 1;
    margin: 0;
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

  /* A mission's name may be long: it wraps on a phone. */
  .session-detail li .from {
    flex: 0 1 auto;
    min-width: 0;
    text-align: right;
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

  @media (max-width: 900px) {
    .session-row {
      grid-template-columns: 56px 56px minmax(0, 1fr) auto;
    }

    .session-row > .counters {
      display: none;
    }
  }

  @media (max-width: 720px) {
    .session-row {
      grid-template-columns: auto auto 1fr;
      gap: 4px 12px;
    }

    .session-row .when {
      grid-auto-flow: column;
      justify-content: start;
      gap: 8px;
    }

    .session-row > .tags {
      grid-column: 3;
      grid-row: 1;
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
