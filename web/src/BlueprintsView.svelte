<script lang="ts">
  import { onDestroy } from "svelte";
  import { blueprintView, ownedOn, parseGameBlueprints, type GameBlueprints } from "./blueprints";
  import type { LogbookSession } from "./logbook";

  /** LOGBOOK → BLUEPRINTS: those received, from the logbook, and those the missions can still give, from the game. */
  let { sessions }: { sessions: readonly LogbookSession[] } = $props();

  const READING_RETRY_MS = 2500;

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

  void load(null);
  onDestroy(() => {
    if (retry) clearTimeout(retry);
  });

  const owned = $derived(ownedOn(sessions, branch));
  const view = $derived(blueprintView(owned, game?.blueprints ?? [], words));
  const searching = $derived(words.trim().length > 0);
  const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
</script>

<section class="blueprints" aria-label="Blueprints">
  <div class="blueprint-tools">
    {#if game && game.branches.length > 1}
      <div class="branch-switch" role="radiogroup" aria-label="Game branch">
        {#each game.branches as name (name)}
          <button role="radio" aria-checked={branch === name} class:active={branch === name} onclick={() => void load(name)}>{name}</button>
        {/each}
      </div>
    {/if}
    <p class="score">
      {#if game?.blueprints.length}
        <b>{view.ownedFromMissions}</b> OF <b>{view.fromMissions}</b> THAT MISSIONS GIVE{game.version ? ` · ${game.branch} ${game.version}` : ""}
      {:else}
        <b>{owned.length}</b> RECEIVED
      {/if}
    </p>
    <input
      class="find"
      type="search"
      aria-label="Find a blueprint or a kind of item"
      placeholder="FIND A BLUEPRINT…"
      bind:value={words}
    />
  </div>
  {#if loadError}<p class="note error" role="alert">{loadError}</p>{/if}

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
    </section>

    <section class="column" aria-label="Still to get">
      <h3>STILL TO GET <small>{view.missingCount}</small></h3>
      {#if game?.reading}
        <p class="note">READING THE GAME'S FILES…</p>
      {:else if game && !game.blueprints.length}
        <p class="note">{game.branch ? "The game's files hold no blueprint this app can read." : "Star Citizen was not found on this PC."}</p>
      {:else if view.missing.length}
        {#each view.missing as group (group.kind)}
          <details class="group" open={searching || view.missing.length === 1}>
            <summary><span>{group.kind.toUpperCase()}</span><small>{group.names.length}</small></summary>
            <ul>
              {#each group.names as name (name)}<li>{name}</li>{/each}
            </ul>
          </details>
        {/each}
      {:else if game}
        <p class="note">{searching ? "None matches." : "You have every blueprint the missions give."}</p>
      {/if}
    </section>
  </div>
  <p class="footnote">
    Still to get: the blueprints the game's missions can give, read from its files. Some come in other ways and are not
    listed. Received: read from the game's logs, with the game in English.
  </p>
</section>

<style>
  .blueprints {
    display: grid;
    gap: 12px;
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
    margin-left: auto;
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
  summary small {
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

  summary {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 0;
    color: var(--text);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .group ul {
    padding: 0 0 8px 12px;
    color: var(--text);
    font-size: 0.8rem;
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
