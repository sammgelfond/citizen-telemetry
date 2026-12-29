<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import BlueprintSources from "./BlueprintSources.svelte";
  import { blueprintIndex, blueprintView, isIn, missionsText, ownedOn, parseGameBlueprints, systemsOf, type GameBlueprints, type WantedBlueprint } from "./blueprints";
  import CraftView from "./CraftView.svelte";
  import type { LogbookStatus } from "./logbook";
  import { LogbookReader } from "./logbookReader.svelte";
  import { linkButton, linkStart, type LinkStep, type ScmdbState } from "./scmdb";
  import ScmdbLink from "./ScmdbLink.svelte";

  /**
   * BLUEPRINTS: those the player wants, with the missions that give them, those received (from the logbook),
   * and those the missions can still give (from the game's files). TO CRAFT: what those one has take. LINK WITH SCMDB, on the PC.
   */
  let {
    status,
    page = $bindable("get"),
    scmdb,
    linkStep = $bindable(null),
    wanted,
    wantedSound,
    onwantedsound,
    system,
    canEdit,
    clientId,
    revision
  }: {
    /** The state's `logbook`: its revision says when to read the sessions again. */
    status: LogbookStatus | null;
    page?: "get" | "craft";
    /** The link with scmdb.net; null on the phone. */
    scmdb: ScmdbState | null;
    /** Where the guide was left, while the app is open. */
    linkStep?: LinkStep;
    /** The names of those the player wants. */
    wanted: readonly string[];
    /** A chime when an accepted mission can give one of them. */
    wantedSound: boolean;
    onwantedsound: (enabled: boolean) => void;
    /** The star system the player is in, when the game says it. */
    system: string | null;
    /** The PC picks the wanted ones; the phone only shows them. */
    canEdit: boolean;
    clientId: string;
    /** The list to craft, or the imported ones, changed in another window. */
    revision: number;
  } = $props();

  const READING_RETRY_MS = 2500;

  const reader = new LogbookReader(() => status);
  const sessions = $derived(reader.logbook?.sessions ?? []);
  let linking = $state(false);
  const link = $derived(scmdb && linkButton(scmdb, linkStep));
  let game = $state.raw<GameBlueprints | null>(null);
  let branch = $state<string | null>(null);
  let loadError = $state("");
  let words = $state("");
  let retry: ReturnType<typeof setTimeout> | null = null;

  async function load(asked: string | null) {
    if (retry) clearTimeout(retry);
    retry = null;
    try {
      const response = await fetch(asked ? `/api/blueprints?branch=${encodeURIComponent(asked)}` : "/api/blueprints");
      if (!response.ok) throw new Error(`Request failed (${response.status}).`);
      game = parseGameBlueprints(await response.json());
      branch = game.branch;
      loadError = "";
      if (game.reading) retry = setTimeout(() => void load(branch), READING_RETRY_MS);
    } catch (problem) {
      loadError = problem instanceof Error ? problem.message : String(problem);
    }
  }

  $effect(() => {
    void revision;
    untrack(() => void load(branch));
  });
  onDestroy(() => {
    if (retry) clearTimeout(retry);
  });

  const owned = $derived(ownedOn(sessions, branch));
  const NOTHING = { blueprints: [], sources: [] };
  const index = $derived(blueprintIndex(game ?? NOTHING));
  /** WHERE: only what this system's missions give; null for everywhere. */
  let where = $state<string | null>(null);
  const view = $derived(blueprintView(owned, game ?? NOTHING, index, { words, system: where, wanted, imported: game?.imported }));
  const systems = $derived(systemsOf(game?.sources ?? []));
  const isHere = (blueprint: WantedBlueprint) => system !== null && isIn(blueprint.sources, system);
  /** What the player can go for where they are, first. */
  const wantedShown = $derived([...view.wanted].sort((a, b) => Number(isHere(b)) - Number(isHere(a))));
  /** The groups and the blueprints opened: the others are not drawn, there are hundreds. */
  const open = new SvelteSet<string>();
  let saveError = $state("");

  function openLink() {
    if (!scmdb) return;
    linkStep = linkStart(scmdb, linkStep);
    linking = true;
  }

  const flip = (id: string) => (open.has(id) ? open.delete(id) : open.add(id));

  async function want(name: string, on: boolean) {
    saveError = "";
    try {
      const response = await fetch("/api/blueprints/wanted", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, wanted: on }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    } catch (problem) {
      saveError = problem instanceof Error ? problem.message : String(problem);
    }
  }
  /** "96 OF 757" while the search or the place hides some. */
  const count = (shown: number, all: number) => (shown === all ? `${all}` : `${shown} OF ${all}`);
  const missingShown = $derived(view.missing.reduce((sum, { blueprints }) => sum + blueprints.length, 0));
  const searching = $derived(words.trim().length > 0);
  const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
</script>

{#snippet row(blueprint: WantedBlueprint, on: boolean)}
  {@const id = `blueprint ${blueprint.name}`}
  <li class="row" class:on>
    <div class="line">
      {#if canEdit}
        <button class="star" class:on aria-pressed={on} aria-label={`I want ${blueprint.name}`} title={on ? "No longer wanted" : "I want this one"} onclick={() => void want(blueprint.name, !on)}>{on ? "★" : "☆"}</button>
      {/if}
      <button class="open" aria-expanded={open.has(id)} onclick={() => flip(id)}>
        <strong>{blueprint.name}</strong>
        {#if on && blueprint.kind}<small>{blueprint.kind}</small>{/if}
        <small class="sum">{#if isHere(blueprint)}<b title="A mission of the system you are in gives it">HERE</b>{" · "}{/if}{missionsText(blueprint.sources)}</small>
        <span class="chevron" aria-hidden="true">›</span>
      </button>
    </div>
    {#if open.has(id)}<BlueprintSources sources={blueprint.sources} here={where ?? system} />{/if}
  </li>
{/snippet}

{#snippet group(title: string, blueprints: WantedBlueprint[], always: boolean)}
  {@const id = `group ${title}`}
  {@const shown = always || open.has(id)}
  <div class="group">
    <button class="group-title" aria-expanded={shown} disabled={always} onclick={() => flip(id)}><span>{title}</span><small>{blueprints.length}</small></button>
    {#if shown}
      <ul class="rows">
        {#each blueprints as blueprint (blueprint.name)}{@render row(blueprint, false)}{/each}
      </ul>
    {/if}
  </div>
{/snippet}

{#snippet branches()}
  {#if game && game.branches.length > 1}
    <div class="branch-switch" role="radiogroup" aria-label="Game branch">
      {#each game.branches as name (name)}
        <button role="radio" aria-checked={branch === name} class:active={branch === name} onclick={() => void load(name)}>{name}</button>
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet places()}
  {#if systems.length}
    <div class="where">
      WHERE
      <div class="branch-switch" role="radiogroup" aria-label="Show only">
        <button role="radio" aria-checked={where === null} class:active={where === null} onclick={() => (where = null)}>ALL</button>
        {#each systems as name (name)}
          <button role="radio" aria-checked={where === name} class:active={where === name} title={name === system ? "You are here" : undefined} onclick={() => (where = name)}>{name.toUpperCase()}{#if name === system}<i class="here"></i>{/if}</button>
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

<div id="blueprints-panel" class="blueprints" role="tabpanel" aria-labelledby="blueprints-tab" tabindex="0">
  <header class="heading">
    <div>
      <p>YOURS, THOSE STILL TO GET, AND WHAT THEY TAKE</p>
      <h2>BLUEPRINTS</h2>
    </div>
    <div class="heading-end">
      {#if link}<button class="button link" class:accent-button={link.tone === "off" || link.tone === "wait"} title={link.title} onclick={openLink}>{link.text}{#if link.tone !== "off"}<i class={`link-mark ${link.tone}`}></i>{/if}</button>{/if}
      <div class="page-switch" role="radiogroup" aria-label="Blueprints page">
        <button role="radio" aria-checked={page === "get"} class:active={page === "get"} onclick={() => (page = "get")}>★ TO GET</button>
        <button role="radio" aria-checked={page === "craft"} class:active={page === "craft"} onclick={() => (page = "craft")}>TO CRAFT</button>
      </div>
    </div>
  </header>
  {#if status?.importing}<p class="note" role="status">READING PAST SESSIONS… {status.importing.done} / {status.importing.total}</p>{/if}
  {#if reader.error}<p class="note error" role="alert">{reader.error}</p>{/if}
{#if page === "craft"}
  {#if loadError}<p class="note error" role="alert">{loadError}</p>{/if}
  <CraftView {game} {index} {branch} received={owned.map((blueprint) => blueprint.name)} {where} {canEdit} {clientId} {revision} {branches} {places} onlink={scmdb && link?.tone === "off" ? openLink : null} />
{:else}
  <div class="blueprint-tools">
    {@render branches()}
    <p class="score">
      {#if game?.blueprints.length}
        <b>{view.ownedFromMissions}</b> OF <b>{view.fromMissions}</b> THAT MISSIONS GIVE{game.version ? ` · ${game.branch} ${game.version}` : ""}
      {:else}
        <b>{owned.length}</b> RECEIVED
      {/if}
    </p>
    {@render places()}
    <input
      class="find"
      type="search"
      aria-label="Find a blueprint, a kind of item, a mission, a client or a place"
      placeholder="FIND A BLUEPRINT, A MISSION…"
      bind:value={words}
    />
  </div>
  {#if loadError || saveError}<p class="note error" role="alert">{loadError || saveError}</p>{/if}

  {#if game?.blueprints.length && (canEdit || view.wantedCount)}
    <section class="wanted" aria-label="Wanted">
      <header>
        <h3>★ WANTED <small>{count(wantedShown.length, view.wantedCount)}</small></h3>
        {#if canEdit}
          <button class="sound" aria-pressed={wantedSound} title="A chime when you accept a mission that can give one of them. The strip at the top of the app shows either way." onclick={() => onwantedsound(!wantedSound)}>♪ SOUND {wantedSound ? "ON" : "OFF"}</button>
        {/if}
      </header>
      {#if wantedShown.length}
        <ul class="rows">
          {#each wantedShown as blueprint (blueprint.name)}{@render row(blueprint, true)}{/each}
        </ul>
      {:else}
        <p class="note">{view.wantedCount ? "None of them here." : "Click a ☆ below: the missions that give the blueprint, their place and their rank show up here."}</p>
      {/if}
    </section>
  {/if}

  <div class="columns">
    <section class="column" aria-label="Received">
      <h3>RECEIVED <small>{view.owned.length}</small></h3>
      {#if view.owned.length}
        <ul class="owned">
          {#each view.owned as blueprint (blueprint.name)}
            <li>
              <span class="name">{blueprint.name}</span>
              <small>{[blueprint.kind, blueprint.mission, shortDate.format(new Date(blueprint.at))].filter(Boolean).join(" · ")}</small>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="note">{searching ? "None matches." : "None yet. Each blueprint a mission gives shows up here, with the game in English."}</p>
      {/if}
      {#if view.imported.length}
        {@const shown = searching || open.has("imported")}
        <div class="group">
          <button class="group-title" aria-expanded={shown} disabled={searching} title="Those you have on scmdb.net" onclick={() => flip("imported")}><span>FROM SCMDB</span><small>{view.imported.length}</small></button>
          {#if shown}
            <ul class="owned">
              {#each view.imported as blueprint (blueprint.name)}<li><span class="name">{blueprint.name}</span>{#if blueprint.kind}<small>{blueprint.kind}</small>{/if}</li>{/each}
            </ul>
          {/if}
        </div>
      {/if}
    </section>

    <section class="column" aria-label="Still to get">
      <h3>STILL TO GET <small>{count(missingShown, view.missingCount)}</small></h3>
      {#if game?.reading}
        <p class="note">READING THE GAME'S FILES…</p>
      {:else if game && !game.blueprints.length}
        <p class="note">{game.branch ? "The game's files hold no blueprint this app can read." : "Star Citizen was not found on this PC."}</p>
      {:else if view.missing.length || view.unknown.length}
        {#each view.missing as { kind, blueprints } (kind)}{@render group(kind.toUpperCase(), blueprints, searching || view.missing.length === 1)}{/each}
        {#if view.unknown.length}{@render group("NO KNOWN MISSION NOW", view.unknown, searching)}{/if}
      {:else if game}
        <p class="note">{searching || where ? "None matches." : "You have every blueprint the missions give."}</p>
      {/if}
    </section>
  </div>
  <p class="footnote">
    Missions, places and ranks are read from the game's files: they do not say which missions are offered right now. A
    mission gives one of several blueprints, not always the one you want. Received: read from the game's logs, with the
    game in English.
  </p>
{/if}
</div>

{#if linking && scmdb}
  <ScmdbLink {scmdb} bind:step={linkStep} {sessions} imported={game?.branch === "LIVE" ? game.imported : null} {clientId} onclose={() => (linking = false)} onsee={() => { linking = false; page = "craft"; }} onchanged={() => load(branch)} />
{/if}

<style>
  .blueprints {
    display: grid;
    align-content: start;
    gap: 12px;
    padding: 14px;
  }

  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 8px 16px;
    padding: 3px 1px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .heading > div:first-child {
    display: grid;
    gap: 5px;
  }

  .heading-end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: end;
    gap: 8px 14px;
    margin-left: auto;
  }

  .heading p,
  .heading h2 {
    margin: 0;
  }

  .heading p {
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .heading h2 {
    color: var(--text);
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: 9px;
  }

  .blueprint-tools {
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

  .score {
    margin: 0;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .score b {
    color: var(--accent-bright);
    font: var(--display-weight) 0.95rem var(--font-display);
  }

  .find {
    flex: 0 1 260px;
    min-width: 0;
    padding: 5px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.68rem var(--font-mono);
  }

  .columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    align-items: start;
    gap: 10px;
  }

  .column {
    display: grid;
    gap: 6px;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  h3 small,
  .group-title small {
    color: var(--muted);
  }

  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .owned li {
    display: grid;
    gap: 1px;
    padding: 5px 0;
    border-bottom: 1px solid var(--edge-soft);
  }

  .owned li:last-child {
    border-bottom: 0;
  }

  .name {
    color: var(--text);
    font-size: 0.82rem;
  }

  .owned small {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .group {
    border-top: 1px solid var(--edge-soft);
  }

  .group-title {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 6px 0;
    border: 0;
    background: none;
    color: var(--text);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .group-title:disabled {
    cursor: default;
  }

  .group .rows {
    padding-bottom: 8px;
  }

  .wanted {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 12px 14px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-left: 3px solid var(--accent);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .wanted header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }

  .sound {
    padding: 2px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: none;
    color: var(--muted);
    cursor: pointer;
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .sound[aria-pressed="true"] {
    border-color: color-mix(in srgb, var(--accent) 55%, var(--edge));
    color: var(--accent);
  }

  .wanted h3 {
    color: var(--accent-bright);
    font-size: 0.72rem;
  }

  .wanted .rows {
    gap: 6px;
  }

  .where {
    display: flex;
    margin-left: auto;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .here {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--signal);
    vertical-align: 1px;
  }

  .row {
    min-width: 0;
  }

  .row.on {
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .line {
    display: flex;
    align-items: center;
  }

  .star {
    flex: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: 400 1.05rem/1 "Segoe UI Symbol", sans-serif;
    cursor: pointer;
  }

  .star:hover,
  .star.on {
    color: var(--accent-bright);
  }

  .open {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    padding: 6px 10px 6px 4px;
    border: 0;
    background: none;
    color: var(--text);
    font: 400 0.84rem var(--font-ui);
    text-align: left;
    cursor: pointer;
  }

  .open:hover strong {
    color: var(--accent-bright);
  }

  .open strong {
    min-width: 0;
    font-weight: 400;
  }

  .on .open strong {
    font-size: 0.95rem;
    font-weight: 600;
  }

  .open small {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .open .sum {
    margin-left: auto;
    text-align: right;
  }

  .sum b {
    color: var(--signal);
  }

  .chevron {
    color: var(--muted);
    font: 600 0.7rem var(--font-mono);
  }

  .open[aria-expanded="true"] .chevron {
    transform: rotate(90deg);
  }

  /* On a phone, the name has its own line. */
  @media (max-width: 720px) {
    .open {
      position: relative;
      flex-wrap: wrap;
      gap: 2px 8px;
      padding: 8px 26px 8px 8px;
    }

    .open strong {
      flex: 1 1 100%;
    }

    .open .sum {
      margin-left: 0;
      text-align: left;
    }

    .chevron {
      position: absolute;
      top: 50%;
      right: 10px;
      translate: 0 -50%;
    }
  }

  .star:focus-visible,
  .open:focus-visible,
  .group-title:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .note,
  .footnote {
    margin: 0;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .note.error {
    color: var(--error);
  }
</style>
