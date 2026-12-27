<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { blueprintKey, type BlueprintIndex, type GameBlueprints } from "./blueprints";
  import { amountText, bagOf, hasChoice, HOW_TEXTS, ownedRecipes, parseCraftList, parseCrafting, recipeGroups, tripFor, type Crafting, type CraftRecipe } from "./crafting";
  import type { ScmdbSync } from "./scmdb";
  import RecipeCard from "./RecipeCard.svelte";
  import ScmdbImport from "./ScmdbImport.svelte";

  /**
   * LOGBOOK → BLUEPRINTS → TO CRAFT: the blueprints the player wants to craft, everything they take with where to mine it,
   * and what each recipe gives for the quality of its materials.
   */
  let {
    game,
    index,
    branch,
    received,
    where,
    canEdit,
    clientId,
    revision,
    sync,
    pages,
    places,
    onimported
  }: {
    game: GameBlueprints | null;
    index: BlueprintIndex;
    branch: string | null;
    /** The names the logbook knows. */
    received: readonly string[];
    /** Only this system's places; null for everywhere. */
    where: string | null;
    /** The PC keeps the list; the phone only shows it. */
    canEdit: boolean;
    clientId: string;
    /** Changed in another window. */
    revision: number;
    sync: ScmdbSync | null;
    /** The switches of the page above, drawn in the same line. */
    pages: Snippet;
    places: Snippet;
    onimported: () => Promise<void>;
  } = $props();

  const READING_RETRY_MS = 2500;
  /** With more results than this, the kinds stay folded. */
  const MOST_OPEN = 150;

  let data = $state.raw<Crafting | null>(null);
  let loadError = $state("");
  let saveError = $state("");
  let importing = $state(false);
  let words = $state("");
  let mineOnly = $state(true);
  let selected = $state<string | null>(null);
  let card = $state<HTMLElement | null>(null);
  const open = new SvelteSet<string>();
  let retry: ReturnType<typeof setTimeout> | null = null;
  let asked = 0;

  async function load() {
    const turn = ++asked;
    if (retry) clearTimeout(retry);
    retry = null;
    try {
      const response = await fetch(branch ? `/api/crafting?branch=${encodeURIComponent(branch)}` : "/api/crafting");
      if (!response.ok) throw new Error(`Request failed (${response.status}).`);
      const read = parseCrafting(await response.json());
      if (turn !== asked) return;
      data = read;
      loadError = "";
      if (read.reading) retry = setTimeout(() => void load(), READING_RETRY_MS);
    } catch (problem) {
      if (turn === asked) loadError = problem instanceof Error ? problem.message : String(problem);
    }
  }

  /** The branch is known with the blueprints. */
  const ready = $derived(game !== null);
  $effect(() => {
    void [branch, revision];
    if (ready) untrack(() => void load());
  });
  onDestroy(() => {
    asked += 1;
    if (retry) clearTimeout(retry);
  });

  const recipes = $derived(data?.recipes ?? new Map<string, CraftRecipe>());
  const owned = $derived(ownedRecipes({ recipes }, [...received, ...(game?.imported ?? [])]));
  /** For the import: those the logbook knows and no recipe names count too. */
  const have = $derived(new Set([...owned, ...[...received, ...(game?.imported ?? [])].map(blueprintKey)]));
  const gameNames = $derived([...new Set([...recipes.values()].map((recipe) => recipe.name).concat((game?.blueprints ?? []).map((blueprint) => blueprint.name)))]);

  // --- the list, and the trip ---
  const listed = $derived((data?.list.craft ?? []).map((name) => ({ name, recipe: recipes.get(blueprintKey(name)) ?? null })));
  const chosen = $derived(new Set(listed.map(({ name }) => blueprintKey(name))));
  const found = $derived(listed.flatMap(({ recipe }) => recipe ?? []));
  const bag = $derived(bagOf(found));
  const got = $derived(new Set((data?.list.have ?? []).map(blueprintKey)));
  const missing = $derived([...new Set(bag.map((line) => line.name))].filter((name) => !got.has(blueprintKey(name))));
  const trip = $derived(tripFor(data?.places ?? [], data?.lagrange ?? new Set(), missing, where));
  const choices = $derived(found.filter(hasChoice));
  const tripTitle = $derived.by(() => {
    if (!missing.length) return "YOU HAVE IT ALL: GO TO A FABRICATOR";
    const stops = `${trip.stops.length} ${trip.stops.length === 1 ? "STOP" : "STOPS"}`;
    return `WHERE TO MINE THE ${missing.length} LEFT · ${stops}${trip.stops.length && !trip.lagrange.length && !trip.left.length ? " FOR EVERYTHING" : ""}`;
  });

  async function save(body: { name: string; on: boolean } | { material: string; on: boolean }) {
    saveError = "";
    try {
      const response = await fetch("/api/blueprints/craft", { method: "POST", headers: { "Content-Type": "application/json", "X-Client-Id": clientId }, body: JSON.stringify(body) });
      const reply = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof reply.error === "string" ? reply.error : `Request failed (${response.status}).`);
      if (data) data = { ...data, list: parseCraftList(reply) };
    } catch (problem) {
      saveError = problem instanceof Error ? problem.message : String(problem);
      // The box ticked by the click goes back to what is kept.
      if (data) data = { ...data, list: { ...data.list, have: [...data.list.have] } };
    }
  }
  const pick = (name: string) => void save({ name, on: !chosen.has(blueprintKey(name)) });

  // --- the blueprints ---
  const shown = $derived(mineOnly ? [...recipes.values()].filter((recipe) => owned.has(recipe.key)) : [...recipes.values()]);
  const groups = $derived(recipeGroups(shown, index, words));
  const matches = $derived(groups.reduce((sum, group) => sum + group.recipes.length, 0));
  const unfolded = $derived(words.trim() !== "" && matches <= MOST_OPEN);
  const current = $derived((selected && recipes.get(selected)) || found[0] || null);
  const flip = (kind: string) => (open.has(kind) ? open.delete(kind) : open.add(kind));

  async function select(recipe: CraftRecipe) {
    selected = recipe.key;
    await tick();
    // Under the list in a narrow window: brought into view.
    if (card && card.getBoundingClientRect().top > window.innerHeight * 0.75) card.scrollIntoView({ block: "start" });
  }

</script>

{#snippet hammer()}
  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h9l4 3h-4v3H7V8L3 7ZM8.5 11v7M11 11v7M8.5 18H11" /></svg>
{/snippet}

<div class="tools">
  {@render pages()}
  <p class="score">
    {#if recipes.size}<b>{owned.size.toLocaleString("en-US")}</b> YOU HAVE · OF <b>{recipes.size.toLocaleString("en-US")}</b> THE GAME CAN CRAFT{game?.version ? ` · ${game.branch} ${game.version}` : ""}{/if}
  </p>
  <div class="end">
    {@render places()}
    {#if canEdit && recipes.size && branch === "LIVE"}<button class="button" onclick={() => (importing = true)}>IMPORT FROM SCMDB{#if sync?.enabled}<i class={`mark ${sync.status}`} title={sync.status === "synced" ? "In step with SCMDB" : "Not in step with SCMDB yet"}></i>{/if}</button>{/if}
  </div>
</div>
{#if loadError || saveError}<p class="note error" role="alert">{loadError || saveError}</p>{/if}

{#if data?.reading || (!data && !loadError)}
  <p class="note" role="status">READING THE GAME'S FILES…</p>
{:else if data && !recipes.size}
  <p class="note">{data.branch ? "The game's files hold no recipe this app can read." : "Star Citizen was not found on this PC."}</p>
{:else if data}
  <section class="trip" aria-label="To craft">
    <header>
      <h3>TO CRAFT <small>{listed.length}</small></h3>
      <div class="chosen">
        {#each listed as { name, recipe } (name)}
          <span class="chip" class:sel={recipe !== null && recipe === current}>
            {#if recipe}<button class="name" title="See its recipe" onclick={() => void select(recipe)}>{name}</button>{:else}<span class="name gone" title="Not in this version of the game">{name}</span>{/if}
            {#if canEdit}<button class="off" aria-label={`Take ${name} off the list`} title="Take it off the list" onclick={() => pick(name)}>✕</button>{/if}
          </span>
        {/each}
      </div>
    </header>
    {#if bag.length}
      <div class="trip-body">
        <div>
          <p class="sub">EVERYTHING IT TAKES{canEdit ? " · TICK WHAT YOU HAVE" : ""}</p>
          <ul class="bag">
            {#each bag as line (`${line.name} ${line.scu}`)}
              {@const has = got.has(blueprintKey(line.name))}
              <li><label class:got={has}><input type="checkbox" checked={has} disabled={!canEdit} onchange={(event) => void save({ material: line.name, on: event.currentTarget.checked })} /><span>{line.name}</span><b>{amountText(line)}</b></label></li>
            {/each}
          </ul>
          {#if choices.length}<p class="note choice">{choices.map((recipe) => recipe.name).join(", ")}: something else can be used, see the recipe.</p>{/if}
        </div>
        <div>
          <p class="sub">{tripTitle}</p>
          <div class="stops">
            {#each trip.stops as stop, at (stop.place)}
              <section class="stop">
                <header><i>{at + 1}</i><div><strong>{stop.place}</strong><small>{stop.system.toUpperCase()}</small></div></header>
                {#each stop.rocks as rock (`${rock.material} ${rock.how}`)}
                  <div class="rock"><span>{rock.material}</span><small>{HOW_TEXTS[rock.how]} · {rock.share} %</small><div class="bar"><i style:width={`${Math.max(3, Math.min(100, rock.share))}%`}></i></div></div>
                {/each}
              </section>
            {/each}
          </div>
          {#if trip.lagrange.length}<p class="lack">AT SOME LAGRANGE POINTS, THE GAME DOES NOT SAY WHICH: {trip.lagrange.join(", ")}</p>{/if}
          {#if trip.left.length}<p class="lack">{where ? `NOT MINED IN ${where.toUpperCase()}` : "NOT IN THE GAME'S MINING LISTS"}: {trip.left.join(", ")}</p>{/if}
        </div>
      </div>
    {:else}
      <p class="note">{listed.length ? "This version of the game has none of them." : canEdit ? "Click the hammer of a blueprint below: its materials and the places to mine them show up here." : "The blueprints you pick on the PC show up here."}</p>
    {/if}
  </section>

  <div class="two">
    <section class="column" aria-label="Blueprints">
      <div class="column-head">
        <h3>{mineOnly ? "MY BLUEPRINTS" : "ALL BLUEPRINTS"} <small>{matches === shown.length ? matches : `${matches} OF ${shown.length}`}</small></h3>
        <div class="switch" role="radiogroup" aria-label="Blueprints shown">
          <button role="radio" aria-checked={mineOnly} class:active={mineOnly} onclick={() => (mineOnly = true)}>MINE</button>
          <button role="radio" aria-checked={!mineOnly} class:active={!mineOnly} onclick={() => (mineOnly = false)}>ALL</button>
        </div>
      </div>
      <input class="find" type="search" aria-label="Find a blueprint or a material" placeholder="FIND A BLUEPRINT, A MATERIAL…" bind:value={words} />
      <div class="list">
        {#each groups as group (group.kind)}
          {@const on = unfolded || open.has(group.kind) || groups.length === 1}
          <div class="group">
            <button class="group-title" aria-expanded={on} onclick={() => flip(group.kind)}><span>{group.kind.toUpperCase()}</span><small>{group.recipes.length}</small></button>
            {#if on}
              <ul>
                {#each group.recipes as recipe (recipe.key)}
                  {@const picked = chosen.has(recipe.key)}
                  <li class="line" class:sel={recipe === current}>
                    {#if canEdit}<button class="hammer" class:on={picked} aria-pressed={picked} aria-label={`I want to craft ${recipe.name}`} title={picked ? "Take it off the list" : "I want to craft it"} onclick={() => pick(recipe.name)}>{@render hammer()}</button>{/if}
                    <button class="open" aria-current={recipe === current} onclick={() => void select(recipe)}><strong>{recipe.name}</strong>{#if !mineOnly && owned.has(recipe.key)}<small class="own">YOURS</small>{:else if recipe.detail}<small>{recipe.detail}</small>{/if}</button>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {:else}
          <p class="note">None matches.</p>
        {/each}
      </div>
      {#if mineOnly && !words && branch === "LIVE" && canEdit && !game?.imported.length}<p class="note">Known from your game's logs. More of them on scmdb.net? IMPORT FROM SCMDB adds them.</p>{/if}
    </section>
    <div bind:this={card} class="card">
      {#if current}
        <RecipeCard recipe={current} {data} kind={index.get(current.key)?.kind ?? "Other"} {where} chosen={chosen.has(current.key)} onpick={canEdit ? () => pick(current.name) : null} />
      {:else}
        <p class="note empty">Click a blueprint to see what it takes, where to mine it, and what the quality of each material changes.</p>
      {/if}
    </div>
  </div>
  <p class="footnote">
    Recipes, places and qualities are read from the game's files. % is the share of the rocks of that kind there: not a
    promise to find one. Amounts are refined materials.
  </p>
{/if}

{#if importing}
  <ScmdbImport names={gameNames} {have} imported={game?.imported ?? []} {sync} {clientId} onclose={() => (importing = false)} onchanged={onimported} />
{/if}

<style>
  .tools,
  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 18px;
  }

  .end {
    margin-left: auto;
  }

  .mark {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 8px;
    border-radius: 50%;
    background: var(--warning);
  }

  .mark.synced {
    background: var(--signal);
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

  .trip {
    display: grid;
    gap: 12px;
    min-width: 0;
    padding: 14px 16px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-left: 3px solid var(--accent);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .trip > header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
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

  .trip h3 {
    color: var(--accent-bright);
    font-size: 0.76rem;
  }

  h3 small,
  .group-title small {
    color: var(--muted);
  }

  .chosen {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chip {
    display: inline-flex;
    align-items: stretch;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
  }

  .chip.sel {
    border-color: var(--accent);
  }

  .chip .name,
  .chip .off {
    padding: 4px 9px;
    border: 0;
    background: none;
    color: var(--text);
    font: 400 0.8rem var(--font-ui);
    text-align: left;
  }

  .chip button {
    cursor: pointer;
  }

  .chip button.name:hover {
    color: var(--accent-bright);
  }

  .chip .gone {
    color: var(--muted);
    text-decoration: line-through;
  }

  .chip .off {
    padding-left: 2px;
    color: var(--muted);
  }

  .chip .off:hover {
    color: var(--error);
  }

  .trip-body {
    display: grid;
    grid-template-columns: minmax(250px, 330px) minmax(0, 1fr);
    align-items: start;
    gap: 16px;
  }

  .sub {
    margin: 0 0 6px;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .bag label {
    display: grid;
    grid-template-columns: 18px 1fr auto;
    align-items: center;
    gap: 8px;
    padding: 5px 2px;
    border-bottom: 1px dotted var(--edge-soft);
    font: 400 0.86rem var(--font-ui);
  }

  .bag label:has(:enabled) {
    cursor: pointer;
  }

  .bag input {
    width: 14px;
    height: 14px;
    margin: 0;
    accent-color: var(--signal);
  }

  .bag b {
    font: 600 0.72rem var(--font-mono);
  }

  .bag .got :is(span, b) {
    color: var(--muted);
    text-decoration: line-through;
  }

  .choice {
    margin-top: 8px;
  }

  .stops {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
    gap: 10px;
  }

  .stop {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
    padding: 11px 13px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
  }

  .stop header {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .stop header i {
    display: grid;
    flex: none;
    width: 26px;
    height: 26px;
    border: 1px solid var(--accent);
    border-radius: 50%;
    place-items: center;
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
  }

  .stop strong {
    display: block;
    font: 600 1rem var(--font-ui);
  }

  .stop small {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .rock {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 8px;
    font: 400 0.84rem var(--font-ui);
  }

  .rock small {
    align-self: center;
  }

  .bar {
    grid-column: 1 / -1;
    height: 3px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--edge-soft);
  }

  .bar i {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .lack {
    margin: 10px 0 0;
    padding: 7px 10px;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--warning) 12%, transparent);
    color: var(--warning);
    font: 600 0.66rem/1.5 var(--font-mono);
  }

  .two {
    display: grid;
    grid-template-columns: minmax(290px, 370px) minmax(0, 1fr);
    align-items: start;
    gap: 12px;
  }

  .column {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .column-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .switch {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .switch button {
    padding: 4px 10px;
    border: 0;
    background: none;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .switch button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  .find {
    box-sizing: border-box;
    width: 100%;
    padding: 6px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.68rem var(--font-mono);
  }

  .list {
    max-height: 620px;
    overflow: auto;
  }

  .group {
    border-top: 1px solid var(--edge-soft);
  }

  .group-title {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 7px 4px 7px 0;
    border: 0;
    background: none;
    color: var(--text);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .group-title:hover {
    color: var(--accent-bright);
  }

  .line {
    display: flex;
    align-items: center;
    min-width: 0;
    border-radius: calc(4px * var(--round));
  }

  .line.sel {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }

  .hammer {
    flex: none;
    width: 30px;
    height: 30px;
    padding: 6px;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }

  .hammer svg {
    display: block;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.7;
  }

  .hammer:hover,
  .hammer.on {
    color: var(--accent-bright);
  }

  .hammer.on svg {
    fill: color-mix(in srgb, var(--accent) 45%, transparent);
  }

  .open {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    padding: 6px 8px 6px 4px;
    border: 0;
    background: none;
    color: var(--text);
    font: 400 0.84rem var(--font-ui);
    text-align: left;
    cursor: pointer;
  }

  .open strong {
    min-width: 0;
    overflow: hidden;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .open:hover strong {
    color: var(--accent-bright);
  }

  .open small {
    margin-left: auto;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .open small.own {
    color: var(--signal);
  }

  .card {
    min-width: 0;
    scroll-margin-top: 60px;
  }

  .note,
  .footnote {
    margin: 0;
    color: var(--muted);
    font: 600 0.64rem/1.5 var(--font-mono);
    letter-spacing: 0.04em;
  }

  .note.error {
    color: var(--error);
  }

  .empty {
    padding: 22px;
    border: 1px dashed var(--edge-soft);
    border-radius: calc(5px * var(--round));
    text-align: center;
  }

  @media (max-width: 900px) {
    .trip-body,
    .two {
      grid-template-columns: minmax(0, 1fr);
    }

    .list {
      max-height: 340px;
    }

    .end {
      margin-left: 0;
    }
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
