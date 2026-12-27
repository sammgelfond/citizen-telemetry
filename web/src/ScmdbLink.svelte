<script lang="ts">
  import { onMount } from "svelte";
  import { blueprintKey } from "./blueprints";
  import { copyText } from "./clipboard";
  import type { LogbookSession } from "./logbook";
  import { exportText, lastNews, linkProblem, nextStep, SCMDB_URL, type LinkStep, type ScmdbExport, type ScmdbState } from "./scmdb";
  import ScmdbFile from "./ScmdbFile.svelte";

  /**
   * LINK WITH SCMDB: one thing to do at a time, on the site, and each step goes on by itself once the site answers. Then how
   * the link goes, with one way only, the files and the address under OPTIONS.
   */
  let {
    scmdb,
    step = $bindable(),
    sessions,
    imported,
    clientId,
    onclose,
    onsee,
    onchanged
  }: {
    scmdb: ScmdbState;
    step: LinkStep;
    sessions: readonly LogbookSession[];
    /** Those that came from the site; null while another branch than LIVE is shown. */
    imported: readonly string[] | null;
    clientId: string;
    onclose: () => void;
    /** Closes it and shows the player's blueprints. */
    onsee: () => void;
    onchanged: () => Promise<void>;
  } = $props();

  let dialog = $state<HTMLElement | null>(null);
  let working = $state(false);
  let failed = $state("");
  let copied = $state("");
  let stuck = $state(false);
  let options = $state(false);
  let renewing = $state(false);
  let exported = $state.raw<ScmdbExport | null>(null);
  /** Those of the site the app had when the window opened: the others are new here. */
  // svelte-ignore state_referenced_locally
  const before = new Set((imported ?? []).map(blueprintKey));

  const bringing = $derived(scmdb.sync?.enabled === true);
  const problem = $derived(step === 2 ? linkProblem(scmdb, "send") : step === 3 ? linkProblem(scmdb, "bring") : (linkProblem(scmdb, "send") ?? linkProblem(scmdb, "bring")));
  const known = $derived(new Set(sessions.flatMap((session) => (session.branch === "LIVE" ? session.blueprints.map((blueprint) => blueprintKey(blueprint.name)) : []))));
  const fresh = $derived((imported ?? []).filter((name) => !before.has(blueprintKey(name)) && !known.has(blueprintKey(name))).length);

  onMount(() => dialog?.focus());

  // The site answered: the next thing to do.
  $effect(() => {
    const next = nextStep(step, scmdb);
    if (next !== step) go(next);
  });

  function go(next: LinkStep) {
    step = next;
    failed = "";
    copied = "";
    stuck = false;
    renewing = false;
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
      failed = error instanceof Error ? error.message : String(error);
    } finally {
      working = false;
    }
  }

  const send = (enabled: boolean) => act(async () => {
    await ask("/api/scmdb", { enabled });
    if (enabled) go(2);
    else if (!bringing) leave();
  });
  const noBring = () => act(async () => {
    await ask("/api/scmdb/sync", { enabled: false });
    if (!scmdb.enabled) leave();
  });
  /** Only one of the two ways: the other steps are left out. */
  const skipSend = () => act(async () => {
    await ask("/api/scmdb", { enabled: false });
    go(3);
  });
  const skipBring = () => act(async () => {
    if (bringing) await ask("/api/scmdb/sync", { enabled: false });
    if (scmdb.enabled) go(null);
    else leave();
  });
  /** The link itself is never shown: it would be seen in a stream. */
  const copyLink = (another: boolean) => act(async () => {
    if (!bringing) await ask("/api/scmdb/sync", { enabled: true });
    const { link } = await ask("/api/scmdb/sync/link", { new: another });
    if (another) go(3);
    copied = (await copyText(String(link))) ? "✓ COPIED" : "COULD NOT COPY";
  });
  const unlink = () => act(async () => {
    if (scmdb.enabled) await ask("/api/scmdb", { enabled: false });
    if (bringing) await ask("/api/scmdb/sync", { enabled: false });
    leave();
  });
  const exportPast = () => act(async () => {
    exported = (await ask("/api/scmdb/export", {})) as ScmdbExport;
  });
  const showFile = () => act(async () => void (await ask("/api/scmdb/show", {})));

  function leave() {
    go(null);
    onclose();
  }

  /** Closed in the middle, the guide is found where it was. */
  function close() {
    if (step === 2 || step === 3) onclose();
    else leave();
  }

  const DONE = {
    both: "From now on, what you win in game is ticked on the site, and what you tick on the site shows up here.",
    send: "From now on, what you win in game is ticked on the site.",
    bring: "From now on, what you tick on the site shows up here."
  };
  const doneText = $derived(DONE[scmdb.enabled && bringing ? "both" : bringing ? "bring" : "send"]);
</script>

{#snippet head(at: 1 | 2 | 3, title: string)}
  <p class="eyebrow">LINK WITH SCMDB · {at} OF 3</p>
  <div class="bar" aria-hidden="true">{#each [1, 2, 3] as one (one)}<i class:past={one < at} class:now={one === at}></i>{/each}</div>
  <h2 id="scmdb-title">{title}</h2>
{/snippet}

{#snippet waiting(text: string)}
  <span class="wait" role="status"><i class="dot wait"></i>{text}</span>
  {#if !stuck}<button class="text" onclick={() => (stuck = true)}>IT DOES NOT MOVE ON?</button>{/if}
{/snippet}

{#snippet pastMissions()}
  <div>
    <p><b>My past missions</b><small>{exported ? exportText(exported) : "A file for the site, from the logs the game still keeps."}</small></p>
    {#if exported}<button class="button" disabled={working} title={exported.file} onclick={showFile}>SHOW FILE</button>
    {:else}<button class="button" disabled={working} onclick={exportPast}>MAKE THE FILE</button>{/if}
  </div>
{/snippet}

<svelte:window onkeydowncapture={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); if (!working) close(); } }} />

<div class="veil" role="presentation" ondragover={(event) => event.preventDefault()} ondrop={(event) => event.preventDefault()}>
  <div class="dialog" class:end={step === "done"} role="dialog" aria-modal="true" aria-labelledby="scmdb-title" tabindex="-1" bind:this={dialog}>
    <button class="button icon-only close" aria-label="Close" disabled={working} onclick={close}>✕</button>

    {#if step === 1}
      {@render head(1, "Open scmdb.net and sign in")}
      <p>The community's mission and blueprint site, by Krovax. Once linked, your blueprints are the same there and here.</p>
      <a class="button accent-button big" href={SCMDB_URL} target="_blank" rel="noreferrer" onclick={() => void send(true)}>OPEN SCMDB.NET ↗</a>
      {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
      <footer>
        <button class="text" onclick={() => go("file")}>WITH A FILE INSTEAD</button>
        <button class="text" disabled={working} onclick={() => void send(true)}>IT IS OPEN ALREADY</button>
      </footer>
    {:else if step === 2}
      {@render head(2, "Turn on “Enable Watcher”")}
      <div class="sketch" aria-hidden="true">
        <small>ON SCMDB.NET</small>
        <div class="line"><b>Enable Watcher</b><span class="toggle"><i></i></span></div>
      </div>
      {#if stuck}
        <div class="stuck">
          <b>If nothing happens</b>
          <ul>
            <li>Your browser asks to reach this device or your local network? Allow it.</li>
            <li>Reload the scmdb.net page. It must be open on this PC.</li>
            <li>Close the SCMDB Log Watcher if you use it: the app does its work.</li>
          </ul>
          <button class="text" disabled={working} onclick={skipSend}>I ONLY WANT MY BLUEPRINTS HERE: SKIP THIS STEP</button>
        </div>
      {/if}
      {#if problem || failed}<p class="failed" role="alert">{failed || problem}</p>{/if}
      <footer>{@render waiting("Waiting for scmdb.net… the next step comes by itself")}</footer>
    {:else if step === 3}
      {@render head(3, "Paste your link in “Sync Sinks”")}
      <button class="button accent-button big" disabled={working} title="It is yours alone: do not share it" onclick={() => void copyLink(false)}>{copied || "COPY MY LINK"}</button>
      <div class="sketch">
        <small>ON SCMDB.NET</small>
        <span class="path">Profile <i>→</i> <b>Sync Sinks</b></span>
        <div class="line"><span class="field">http://127.0.0.1:{scmdb.sync?.port}/scmdb/••••••</span><em>paste here</em></div>
        <div class="line"><b><i class="tick">✓</i>Blueprints</b><em>tick this one only</em></div>
      </div>
      {#if stuck}
        <div class="stuck">
          <b>If nothing happens</b>
          <ul>
            <li>Your link is there already? Re-sync it.</li>
            <li>Your browser asks to reach this device or your local network? Allow it.</li>
          </ul>
          <button class="text" disabled={working} onclick={skipBring}>I ONLY WANT TO SEND WHAT I DO IN GAME: STOP HERE</button>
        </div>
      {/if}
      {#if problem || failed}<p class="failed" role="alert">{failed || problem}</p>{/if}
      <footer>
        {#if bringing}{@render waiting("Waiting for scmdb.net… it ends by itself")}
        {:else}<span class="wait quiet">Only your blueprints are kept, never your SCMDB name.</span>{#if !stuck}<button class="text" onclick={() => (stuck = true)}>HELP</button>{/if}{/if}
      </footer>
    {:else if step === "done"}
      <div class="seal" aria-hidden="true">✓</div>
      <h2 id="scmdb-title">Linked with SCMDB</h2>
      {#if bringing && imported?.length}<p class="count"><b>{imported.length}</b> {imported.length === 1 ? "blueprint" : "blueprints"}{#if fresh}, <b>{fresh}</b> of them new here{/if}</p>{/if}
      <p>{doneText}</p>
      <button class="button accent-button big" onclick={() => { go(null); onsee(); }}>SEE MY BLUEPRINTS</button>
    {:else if step === "file"}
      <ScmdbFile {sessions} linked={bringing} {clientId} onback={() => go(scmdb.enabled || bringing ? null : 1)} onadded={async () => { await onchanged(); go(null); onsee(); }} />
      <div class="list">{@render pastMissions()}</div>
      {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
    {:else}
      <h2 id="scmdb-title"><i class={["dot", problem ? "bad" : scmdb.enabled && scmdb.status !== "connected" ? "" : "good"]}></i>Linked with SCMDB</h2>
      {#if problem}<p class="failed" role="alert">{problem}</p>{/if}
      {#if bringing && scmdb.sync}<p>{#if imported}<b class="lit">{imported.length} {imported.length === 1 ? "blueprint" : "blueprints"}</b>{" · "}{/if}{lastNews(scmdb.sync)}</p>{/if}
      {#if scmdb.enabled && scmdb.status === "connected"}<p>scmdb.net follows what you do in game.</p>
      {:else if scmdb.enabled && scmdb.status === "waiting"}<p>scmdb.net is not open, or its Enable Watcher is off. Open it while you play: what you do in game is ticked there.</p>{/if}
      {#if bringing}<p>What you tick there while the app is closed does not come by itself: re-sync your link there, in Profile → Sync Sinks.</p>
      {:else}<button class="button accent-button big" disabled={working} onclick={() => go(3)}>BRING MY BLUEPRINTS HERE TOO</button>{/if}
      <div class="options">
        <button class="text" aria-expanded={options} onclick={() => (options = !options)}><span class="chevron" class:open={options}>›</span> OPTIONS</button>
        {#if options}
          <div class="list">
            <div>
              <p><b>Send what I do in game</b><small>Missions and blueprints, ticked on the site. Never your player name.</small></p>
              <button class="toggle" class:off={!scmdb.enabled} role="switch" aria-checked={scmdb.enabled} aria-label="Send what I do in game" disabled={working} onclick={() => void send(!scmdb.enabled)}><i></i></button>
            </div>
            <div>
              <p><b>Bring what I tick there</b><small>Into TO GET and TO CRAFT. Unticked there, a blueprint leaves the app too, unless your game's logs know it.</small></p>
              <button class="toggle" class:off={!bringing} role="switch" aria-checked={bringing} aria-label="Bring what I tick there" disabled={working} onclick={() => (bringing ? void noBring() : go(3))}><i></i></button>
            </div>
            {@render pastMissions()}
            <div>
              <p><b>Blueprints from a file</b><small>One exported on scmdb.net, read once.</small></p>
              <button class="button" disabled={working} onclick={() => go("file")}>CHOOSE…</button>
            </div>
            {#if bringing}
              <div>
                <p><b>My link</b><small>{renewing ? "The one you gave to SCMDB will no longer work: paste the new one there instead." : "Yours alone: do not share it. A new one makes the old one worthless."}</small></p>
                {#if renewing}
                  <button class="button" disabled={working} onclick={() => (renewing = false)}>CANCEL</button>
                  <button class="button danger" disabled={working} onclick={() => void copyLink(true)}>MAKE A NEW LINK</button>
                {:else}
                  <button class="button" disabled={working} onclick={() => void copyLink(false)}>{copied || "COPY"}</button>
                  <button class="button" disabled={working} onclick={() => { renewing = true; copied = ""; }}>NEW LINK…</button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>
      {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
      <footer>
        <button class="button" disabled={working} title="Your blueprints stay in the app" onclick={unlink}>UNLINK</button>
        <a class="button" href={SCMDB_URL} target="_blank" rel="noreferrer">OPEN SCMDB.NET ↗</a>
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
    position: relative;
    display: grid;
    gap: 16px;
    width: min(580px, 100%);
    padding: 26px 30px 22px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
    color: var(--text);
  }

  .dialog:focus {
    outline: none;
  }

  .close {
    position: absolute;
    top: 14px;
    right: 14px;
  }

  h2 {
    display: flex;
    align-items: center;
    gap: 11px;
    margin: 2px 34px 0 0;
    color: var(--text);
    font: 700 1.5rem/1.2 var(--font-ui);
  }

  p {
    margin: 0;
    color: var(--muted);
    font: 0.94rem/1.5 var(--font-ui);
  }

  .lit,
  .count {
    color: var(--text);
  }

  .count {
    font-size: 1.05rem;
  }

  .count b {
    color: var(--accent-bright);
  }

  p.failed {
    color: var(--ink-error);
    font-weight: 600;
  }

  .danger {
    border-color: var(--error);
    color: var(--ink-error);
  }

  p.eyebrow {
    color: var(--accent);
    font: 600 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .bar {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .bar i {
    height: 4px;
    border-radius: calc(2px * var(--round));
    background: var(--edge);
  }

  .bar .now {
    background: var(--accent-bright);
  }

  .bar .past {
    background: var(--signal);
  }

  .big {
    min-height: 48px;
    font-size: 0.84rem;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding-top: 14px;
    border-top: 1px solid var(--edge-soft);
  }

  .wait {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--warning);
    font: 0.86rem var(--font-ui);
  }

  .wait.quiet {
    color: var(--muted);
  }

  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--muted);
  }

  .dot.wait {
    background: var(--warning);
  }

  .dot.good {
    background: var(--signal);
  }

  .dot.bad {
    background: var(--error);
  }

  .text {
    justify-self: start;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: 600 0.66rem var(--font-mono);
    letter-spacing: 0.06em;
    text-align: left;
    cursor: pointer;
  }

  .text:hover {
    color: var(--accent-bright);
  }

  .sketch {
    display: grid;
    gap: 10px;
    min-width: 0;
    padding: 14px 16px 16px;
    border: 1px dashed var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
  }

  .sketch small {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .path {
    color: var(--muted);
    font: 1rem var(--font-ui);
  }

  .path i {
    margin: 0 6px;
    font-style: normal;
  }

  .path b {
    color: var(--text);
  }

  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
    min-height: 46px;
    padding: 8px 14px;
    border: 1px solid var(--accent-bright);
    border-radius: calc(5px * var(--round));
  }

  .line b {
    display: flex;
    align-items: center;
    gap: 10px;
    font: 600 1.05rem var(--font-ui);
  }

  .line em {
    color: var(--accent-bright);
    font: 600 0.84rem var(--font-ui);
    white-space: nowrap;
  }

  .field {
    overflow: hidden;
    color: var(--muted);
    font: 0.8rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tick {
    display: grid;
    width: 20px;
    height: 20px;
    place-items: center;
    border-radius: calc(4px * var(--round));
    background: var(--signal);
    color: var(--background);
    font: 700 0.8rem var(--font-ui);
  }

  .toggle {
    position: relative;
    flex: none;
    width: 46px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--accent) 35%, var(--panel));
  }

  .toggle i {
    position: absolute;
    top: 3px;
    left: 25px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--accent-bright);
  }

  .toggle.off {
    border-color: var(--edge);
    background: var(--panel);
  }

  .toggle.off i {
    left: 3px;
    background: var(--muted);
  }

  button.toggle {
    cursor: pointer;
  }

  .stuck {
    display: grid;
    gap: 6px;
    padding: 12px 16px;
    border-left: 3px solid var(--warning);
    background: var(--panel-deep);
    font: 0.9rem/1.5 var(--font-ui);
  }

  .stuck ul {
    margin: 0;
    padding-left: 18px;
    color: var(--muted);
    list-style: disc;
  }

  .end {
    justify-items: center;
    text-align: center;
  }

  .end h2 {
    margin: 0;
  }

  .end .big {
    width: 100%;
  }

  .seal {
    display: grid;
    width: 64px;
    height: 64px;
    place-items: center;
    border: 2px solid var(--signal);
    border-radius: 50%;
    color: var(--signal);
    font: 700 1.8rem var(--font-ui);
  }

  .options {
    display: grid;
    padding-top: 12px;
    border-top: 1px solid var(--edge-soft);
  }

  .chevron {
    display: inline-block;
    margin-right: 4px;
  }

  .chevron.open {
    transform: rotate(90deg);
  }

  .list > :global(div) {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 0;
    border-bottom: 1px solid var(--edge-soft);
  }

  .list > :global(div:last-child) {
    border-bottom: 0;
  }

  .list p {
    display: grid;
    flex: 1;
    gap: 1px;
    min-width: 0;
  }

  .list b {
    color: var(--text);
    font: 600 0.92rem var(--font-ui);
  }

  .list small {
    font: 0.8rem/1.4 var(--font-ui);
  }
</style>
