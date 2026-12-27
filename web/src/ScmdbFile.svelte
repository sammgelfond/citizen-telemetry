<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { blueprintKey, ownedOn, parseGameBlueprints } from "./blueprints";
  import { ownedRecipes, parseCrafting, planImport, readScmdbFile, type ImportPlan } from "./crafting";
  import type { LogbookSession } from "./logbook";
  import { SCMDB_URL } from "./scmdb";

  /** LINK WITH SCMDB → a file instead: the blueprints of one exported on the site, read on this PC and added to the player's. */
  let {
    sessions,
    linked,
    clientId,
    onback,
    onadded
  }: {
    sessions: readonly LogbookSession[];
    /** The link brings them too: its next whole list replaces what is added here. */
    linked: boolean;
    clientId: string;
    onback: () => void;
    /** Added or forgotten: read them again. */
    onadded: () => Promise<void>;
  } = $props();

  const READING_RETRY_MS = 2500;
  const MOST_BYTES = 8 * 1024 * 1024;

  let input = $state<HTMLInputElement | null>(null);
  let file = $state("");
  let plan = $state.raw<ImportPlan | null>(null);
  let failed = $state("");
  let working = $state(false);
  let over = $state(false);
  let forgetting = $state(false);
  /** What the game can craft or give on LIVE, and what of it the player has. */
  let game = $state.raw<{ names: string[]; have: Set<string>; imported: string[] } | null>(null);
  let retry: ReturnType<typeof setTimeout> | null = null;
  let gone = false;

  const said = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const count = (number: number) => `${number} ${number === 1 ? "BLUEPRINT" : "BLUEPRINTS"}`;

  async function get(path: string): Promise<unknown> {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return response.json();
  }

  async function load() {
    try {
      const [blueprints, crafting] = await Promise.all([get("/api/blueprints?branch=LIVE").then(parseGameBlueprints), get("/api/crafting?branch=LIVE").then(parseCrafting)]);
      if (gone) return;
      if (blueprints.reading || crafting.reading) {
        retry = setTimeout(() => void load(), READING_RETRY_MS);
        return;
      }
      if (blueprints.branch !== "LIVE" || !crafting.recipes.size) throw new Error("The game's files on LIVE are needed to know the blueprints: they were not found on this PC.");
      const mine = [...ownedOn(sessions, "LIVE").map((blueprint) => blueprint.name), ...blueprints.imported];
      game = {
        names: [...new Set([...[...crafting.recipes.values()].map((recipe) => recipe.name), ...blueprints.blueprints.map((blueprint) => blueprint.name)])],
        have: new Set([...ownedRecipes(crafting, mine), ...mine.map(blueprintKey)]),
        imported: blueprints.imported
      };
    } catch (error) {
      if (!gone) failed = said(error);
    }
  }
  onMount(() => void load());
  onDestroy(() => {
    gone = true;
    if (retry) clearTimeout(retry);
  });

  async function read(chosen: File | undefined) {
    if (!chosen || !game) return;
    plan = null;
    failed = "";
    forgetting = false;
    file = chosen.name;
    try {
      if (chosen.size > MOST_BYTES) throw new Error("This file is too big to come from scmdb.net.");
      const found = planImport(readScmdbFile(chosen.name, await chosen.text()), game.names, game.have);
      if (!found.owned) throw new Error("No blueprint is marked as owned in this file. Tick yours on scmdb.net, then export it again.");
      plan = found;
    } catch (error) {
      failed = said(error);
    }
  }

  async function send(body: { names: string[] } | { clear: true }) {
    working = true;
    failed = "";
    try {
      const response = await fetch("/api/blueprints/imported", { method: "POST", headers: { "Content-Type": "application/json", "X-Client-Id": clientId }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      await onadded();
    } catch (error) {
      failed = said(error);
      working = false;
    }
  }
</script>

<h2 id="scmdb-title">Blueprints from a file</h2>
<p>On <a href={SCMDB_URL} target="_blank" rel="noreferrer">scmdb.net</a>, export your blueprints: the CSV of its Fabricator, or EXPORT JSON in your profile. The file is read on this PC only: nothing is sent.{#if linked}{" "}The link is on: the site's next whole list replaces what you add here.{/if}</p>
<div class="drop" class:over role="group" aria-label="The file" ondragover={(event) => { event.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={(event) => { event.preventDefault(); over = false; void read(event.dataTransfer?.files[0]); }}>
  <b>{file || (game || failed ? "Drop the file here" : "Reading the game's files…")}</b>
  <button class="button" disabled={working || !game} onclick={() => input?.click()}>{file ? "CHOOSE ANOTHER…" : "CHOOSE THE FILE…"}</button>
  <input bind:this={input} type="file" accept=".csv,.json,text/csv,application/json" hidden onchange={(event) => { void read(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
</div>
{#if plan}
  <div class="numbers">
    <div><b>{plan.owned}</b><small>YOU OWN ON SCMDB</small></div>
    <div><b class="new">{plan.added.length}</b><small>NEW IN THE APP</small></div>
    <div title={plan.unknown.slice(0, 20).join(", ") || undefined}><b>{plan.unknown.length}</b><small>UNKNOWN TO THE GAME</small></div>
  </div>
  <p>{#if plan.known}The {plan.known} the app already knew stay as they are.{" "}{/if}The import only adds: it never takes a blueprint away.</p>
{/if}
{#if failed}<p class="failed" role="alert">{failed}</p>{/if}
{#if forgetting && game}<p>The {count(game.imported.length).toLowerCase()} that came from scmdb.net will no longer count as yours. Those your game's logs know stay.</p>{/if}
<footer>
  {#if game?.imported.length && !forgetting}<button class="button" disabled={working} onclick={() => (forgetting = true)}>FORGET THE {game.imported.length} FROM SCMDB…</button>{/if}
  <span class="grow"></span>
  <button class="button" disabled={working} onclick={() => (forgetting ? (forgetting = false) : onback())}>{forgetting ? "CANCEL" : "BACK"}</button>
  {#if forgetting}<button class="button danger" disabled={working} onclick={() => void send({ clear: true })}>FORGET THEM</button>
  {:else}<button class="button accent-button" disabled={working || !plan?.added.length} onclick={() => plan && void send({ names: plan.added })}>{working ? "ADDING…" : plan?.added.length ? `ADD ${count(plan.added.length)}` : plan ? "NOTHING NEW" : "ADD"}</button>{/if}
</footer>

<style>
  h2 {
    margin: 0 34px 0 0;
    color: var(--text);
    font: 700 1.4rem/1.2 var(--font-ui);
  }

  p {
    margin: 0;
    font: 0.92rem/1.5 var(--font-ui);
  }

  a {
    color: var(--accent-bright);
  }

  .drop {
    display: grid;
    justify-items: center;
    gap: 10px;
    min-width: 0;
    padding: 18px;
    border: 1px dashed var(--accent);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
  }

  .drop.over {
    background: color-mix(in srgb, var(--accent) 14%, var(--panel-deep));
  }

  .drop b {
    max-width: 100%;
    font: 600 0.95rem var(--font-ui);
    overflow-wrap: anywhere;
  }

  .numbers {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .numbers div {
    padding: 10px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
    text-align: center;
  }

  .numbers b {
    display: block;
    color: var(--accent-bright);
    font: var(--display-weight) 1.5rem var(--font-display);
  }

  .numbers b.new {
    color: var(--signal);
  }

  .numbers small {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .failed {
    color: var(--ink-error);
    font-weight: 600;
  }

  .danger {
    border-color: var(--error);
    color: var(--ink-error);
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .grow {
    flex: 1;
  }
</style>
