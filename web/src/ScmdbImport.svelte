<script lang="ts">
  import { onMount } from "svelte";
  import { planImport, readScmdbFile, type ImportPlan } from "./crafting";

  /** IMPORT FROM SCMDB: the blueprints of a file the player exported there, read on this PC and added to theirs. */
  let {
    names,
    have,
    imported,
    clientId,
    onclose,
    onchanged
  }: {
    /** Every blueprint of the game. */
    names: readonly string[];
    /** The keys of those the app knows the player has. */
    have: ReadonlySet<string>;
    /** How many came from there before. */
    imported: number;
    clientId: string;
    onclose: () => void;
    /** Added or forgotten: read them again. */
    onchanged: () => Promise<void>;
  } = $props();

  let input = $state<HTMLInputElement | null>(null);
  let first = $state<HTMLButtonElement | null>(null);
  let file = $state("");
  let plan = $state.raw<ImportPlan | null>(null);
  let failed = $state("");
  let working = $state(false);
  let over = $state(false);
  let forgetting = $state(false);

  const said = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const count = (number: number) => `${number} ${number === 1 ? "BLUEPRINT" : "BLUEPRINTS"}`;
  const MOST_BYTES = 8 * 1024 * 1024;

  onMount(() => first?.focus());

  async function read(chosen: File | undefined) {
    if (!chosen) return;
    plan = null;
    failed = "";
    file = chosen.name;
    try {
      if (chosen.size > MOST_BYTES) throw new Error("This file is too big to come from scmdb.net.");
      const found = planImport(readScmdbFile(chosen.name, await chosen.text()), names, have);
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
      await onchanged();
      onclose();
    } catch (error) {
      failed = said(error);
      working = false;
    }
  }
</script>

<svelte:window onkeydowncapture={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); if (!working) onclose(); } }} />

<div class="veil" role="presentation" ondragover={(event) => event.preventDefault()} ondrop={(event) => event.preventDefault()}>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="scmdb-import-title">
    <h3 id="scmdb-import-title">Import from SCMDB</h3>
    <p>On <a href="https://scmdb.net" target="_blank" rel="noreferrer">scmdb.net</a>, export your blueprints: the CSV of its Fabricator, or EXPORT JSON in your profile. The file is read on this PC only: nothing is sent.</p>
    <div class="drop" class:over role="group" aria-label="The file" ondragover={(event) => { event.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={(event) => { event.preventDefault(); over = false; void read(event.dataTransfer?.files[0]); }}>
      {#if file}<b>{file}</b>{:else}<b>Drop the file here</b>{/if}
      <button class="button" bind:this={first} disabled={working} onclick={() => input?.click()}>{file ? "CHOOSE ANOTHER…" : "CHOOSE THE FILE…"}</button>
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
    {#if forgetting}<p>The {count(imported).toLowerCase()} you imported will no longer count as yours. Those your game's logs know stay.</p>{/if}
    <footer>
      {#if imported && !forgetting}<button class="button" disabled={working} onclick={() => (forgetting = true)}>FORGET THE {imported} IMPORTED…</button>{/if}
      <span class="grow"></span>
      <button class="button" disabled={working} onclick={() => (forgetting ? (forgetting = false) : onclose())}>CANCEL</button>
      {#if forgetting}<button class="button danger" disabled={working} onclick={() => void send({ clear: true })}>FORGET THEM</button>
      {:else}<button class="button accent-button" disabled={working || !plan?.added.length} onclick={() => plan && void send({ names: plan.added })}>{working ? "ADDING…" : plan?.added.length ? `ADD ${count(plan.added.length)}` : plan ? "NOTHING NEW" : "ADD"}</button>{/if}
    </footer>
  </div>
</div>

<style>
  .veil {
    position: fixed;
    z-index: 60;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 16px;
    overflow: auto;
    background: #000a;
  }

  .dialog {
    display: grid;
    gap: 14px;
    width: min(620px, 100%);
    padding: 18px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
    color: var(--text);
  }

  h3 {
    margin: 0;
    font: 700 1.3rem var(--font-ui);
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

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .grow {
    flex: 1;
  }

  footer .button {
    min-height: 34px;
    padding: 0 14px;
  }

  .danger {
    border-color: var(--error);
    color: var(--ink-error);
  }
</style>
