<script lang="ts">
  import { onMount } from "svelte";
  import { blueprintKey } from "./blueprints";
  import { copyText } from "./clipboard";
  import { planImport, readScmdbFile, type ImportPlan } from "./crafting";
  import { newsTime, SCMDB_URL, type ScmdbSync } from "./scmdb";

  /**
   * IMPORT FROM SCMDB: the blueprints of a file the player exported there, read on this PC and added to theirs; or KEEP IN
   * STEP, a link given to the site once, which then tells the app what is ticked there.
   */
  let {
    names,
    have,
    imported,
    sync,
    clientId,
    onclose,
    onchanged
  }: {
    /** Every blueprint of the game. */
    names: readonly string[];
    /** The keys of those the app knows the player has. */
    have: ReadonlySet<string>;
    /** Those that came from there. */
    imported: readonly string[];
    sync: ScmdbSync | null;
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
  /** KEEP IN STEP is shown first once it is on: only read when the window opens. */
  // svelte-ignore state_referenced_locally
  let page = $state<"file" | "sync">(sync?.enabled ? "sync" : "file");
  let copied = $state("");
  let renewing = $state(false);

  const strangers = $derived.by(() => {
    const known = new Set(names.map(blueprintKey));
    return imported.filter((name) => !known.has(blueprintKey(name)));
  });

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

  async function ask(path: string, body: object): Promise<Record<string, unknown>> {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-Client-Id": clientId }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function act(work: () => Promise<void>) {
    working = true;
    failed = "";
    try {
      await work();
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  const keep = (enabled: boolean) => act(async () => {
    copied = "";
    renewing = false;
    await ask("/api/scmdb/sync", { enabled });
  });
  /** The link itself is never shown: it would be seen in a stream. */
  const copyLink = (another: boolean) => act(async () => {
    const { link } = await ask("/api/scmdb/sync/link", { new: another });
    renewing = false;
    copied = (await copyText(String(link))) ? "COPIED" : "COULD NOT COPY";
  });

  async function send(body: { names: string[] } | { clear: true }) {
    working = true;
    failed = "";
    try {
      await ask("/api/blueprints/imported", body);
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
    {#if sync}
      <div class="ways" role="radiogroup" aria-label="How">
        <button role="radio" aria-checked={page === "file"} class:active={page === "file"} onclick={() => { page = "file"; failed = ""; }}>FROM A FILE</button>
        <button role="radio" aria-checked={page === "sync"} class:active={page === "sync"} onclick={() => { page = "sync"; failed = ""; forgetting = false; }}>KEEP IN STEP{#if sync.enabled}<i class="dot" class:good={sync.status === "synced"}></i>{/if}</button>
      </div>
    {/if}
    {#if page === "sync" && sync}
      {#if !sync.enabled}
        <p>Tick a blueprint on <a href={SCMDB_URL} target="_blank" rel="noreferrer">scmdb.net</a> and it shows up here by itself. Your browser gives the list straight to the app, on this PC.</p>
        <p class="quiet">Only your blueprints are kept: never your SCMDB name or account. The app sends nothing to the site this way.</p>
      {:else if sync.status === "synced"}
        <div class="state good">
          <i class="dot good"></i>
          <div><b>In step with SCMDB</b><small>Last news: {newsTime(sync.at ?? 0)}</small></div>
          <span class="big" title="Blueprints you own on SCMDB">{imported.length}</span>
        </div>
        <ul>
          {#each sync.news as one, index (index)}
            <li><span>{#if "count" in one}Whole list: {count(one.count).toLowerCase()}{:else}<b class:plus={one.has}>{one.has ? "+" : "−"}</b> {one.name}{/if}</span><small>{newsTime(one.at)}</small></li>
          {/each}
        </ul>
        {#if strangers.length}<p class="quiet" title={strangers.slice(0, 20).join(", ")}>{strangers.length} of them {strangers.length === 1 ? "is" : "are"} not in this version of the game's files.</p>{/if}
        <p class="quiet">Unticked on SCMDB, a blueprint leaves the app too, unless your game's logs know it. What you tick while the app is closed does not arrive: re-sync the link on SCMDB, in Profile → Sync Sinks.</p>
      {:else}
        <ol>
          <li><div>Copy your link. It is yours alone: do not share it.<div class="link"><code>http://127.0.0.1:{sync.port}/scmdb/••••••••••••</code><button class="button accent-button" disabled={working} onclick={() => void copyLink(false)}>{copied || "COPY LINK"}</button></div></div></li>
          <li><div>On <a href={SCMDB_URL} target="_blank" rel="noreferrer">scmdb.net</a>, open <b>Profile → Sync Sinks</b>, paste it, and tick <b>Blueprints</b> only. Your link is there already? Re-sync it.</div></li>
          <li><div>If your browser asks whether scmdb.net may reach the apps on this device, or your local network, allow it: without it, nothing arrives.</div></li>
        </ol>
        <div class="state" role="status">
          <i class="dot"></i>
          {#if sync.status === "port"}<div><b>Port {sync.port} is already used</b><small>Another program, or another copy of this app, has it. Close it: this app tries again by itself.</small></div>
          {:else if sync.status === "unknown"}<div><b>SCMDB speaks a newer language</b><small>This version of the app cannot read what it sends: look for an update.</small></div>
          {:else}<div><b>Waiting for SCMDB…</b><small>Your whole list comes as soon as the link is saved there. It replaces what you imported from a file.</small></div>{/if}
        </div>
      {/if}
      {#if renewing}<p>The link you gave to SCMDB will no longer work. The new one is copied: paste it there instead.</p>{/if}
      {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
      <footer>
        {#if renewing}
          <span class="grow"></span>
          <button class="button" disabled={working} onclick={() => (renewing = false)}>CANCEL</button>
          <button class="button danger" disabled={working} onclick={() => void copyLink(true)}>MAKE A NEW LINK</button>
        {:else}
          {#if sync.enabled}<button class="button" disabled={working} title="Your blueprints stay in the app" onclick={() => void keep(false)}>TURN OFF</button>
            <button class="button" disabled={working} onclick={() => { renewing = true; copied = ""; }}>NEW LINK…</button>{/if}
          {#if sync.status === "synced"}<button class="button" disabled={working} onclick={() => void copyLink(false)}>{copied || "COPY LINK"}</button>{/if}
          <span class="grow"></span>
          <button class="button" disabled={working} onclick={onclose}>CLOSE</button>
          {#if !sync.enabled}<button class="button accent-button" disabled={working} onclick={() => void keep(true)}>TURN ON</button>{/if}
        {/if}
      </footer>
    {:else}
      <p>On <a href={SCMDB_URL} target="_blank" rel="noreferrer">scmdb.net</a>, export your blueprints: the CSV of its Fabricator, or EXPORT JSON in your profile. The file is read on this PC only: nothing is sent.{#if sync?.enabled}{" "}KEEP IN STEP is on: the site's next whole list replaces what you add here.{/if}</p>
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
      {#if forgetting}<p>The {count(imported.length).toLowerCase()} you imported will no longer count as yours. Those your game's logs know stay.</p>{/if}
      <footer>
        {#if imported.length && !forgetting}<button class="button" disabled={working} onclick={() => (forgetting = true)}>FORGET THE {imported.length} IMPORTED…</button>{/if}
        <span class="grow"></span>
        <button class="button" disabled={working} onclick={() => (forgetting ? (forgetting = false) : onclose())}>CANCEL</button>
        {#if forgetting}<button class="button danger" disabled={working} onclick={() => void send({ clear: true })}>FORGET THEM</button>
        {:else}<button class="button accent-button" disabled={working || !plan?.added.length} onclick={() => plan && void send({ names: plan.added })}>{working ? "ADDING…" : plan?.added.length ? `ADD ${count(plan.added.length)}` : plan ? "NOTHING NEW" : "ADD"}</button>{/if}
      </footer>
    {/if}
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

  .ways {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .ways button {
    flex: 1;
    padding: 10px;
    border: 0;
    background: none;
    color: var(--muted);
    font: 600 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
    cursor: pointer;
  }

  .ways button + button {
    border-left: 1px solid var(--edge-soft);
  }

  .ways button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  .dot {
    display: inline-block;
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--warning);
  }

  .dot.good {
    background: var(--signal);
  }

  .ways .dot {
    margin-left: 8px;
  }

  ol,
  ul {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
    font: 0.92rem/1.5 var(--font-ui);
  }

  ol {
    gap: 12px;
    counter-reset: step;
  }

  ol li {
    display: grid;
    grid-template-columns: 26px minmax(0, 1fr);
    gap: 12px;
    counter-increment: step;
  }

  ol li::before {
    content: counter(step);
    display: grid;
    width: 24px;
    height: 24px;
    place-items: center;
    border: 1px solid var(--accent);
    border-radius: 50%;
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
  }

  .link {
    display: flex;
    gap: 8px;
    margin-top: 6px;
  }

  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    padding: 8px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    font: 600 0.74rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .link .button {
    min-width: 104px;
  }

  .state {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 13px 15px;
    border: 1px solid var(--edge);
    border-left: 3px solid var(--warning);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
  }

  .state.good {
    border-left-color: var(--signal);
  }

  .state b {
    display: block;
    font: 600 1rem var(--font-ui);
  }

  .state small,
  .quiet {
    color: var(--muted);
    font: 0.84rem/1.45 var(--font-ui);
  }

  .big {
    margin-left: auto;
    color: var(--accent-bright);
    font: var(--display-weight) 1.6rem var(--font-display);
  }

  ul li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 2px;
    border-bottom: 1px dotted var(--edge-soft);
    font-size: 0.88rem;
  }

  ul b {
    color: var(--muted);
  }

  ul b.plus {
    color: var(--signal);
  }

  ul small {
    color: var(--muted);
    font: 600 0.64rem/2.1 var(--font-mono);
    white-space: nowrap;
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
