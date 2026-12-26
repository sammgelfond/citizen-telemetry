<script lang="ts">
  import { onMount, setContext, untrack } from "svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { gridOf, pageLayout, type CockpitPanel } from "./cockpit";
  import {
    ANSWERS, CHECKS, checkText, countText, forGallery, KINDS, makerText, MAX_ABOUT, MAX_AT_ONCE, MAX_BY, parseAnswer, pressesOf, REPORTS,
    RISK_TAGS, RISK_TITLES, riskText, SENT_STATUS, shownPanels, newsText, type Answer, type GalleryList, type Kind, type SharedPanel, type Sort
  } from "./gallery";
  import GalleryPicture from "./GalleryPicture.svelte";
  import { sampleCardData } from "./hudSample";

  /** COCKPIT → GALLERY (PC only): panels made by players, to add to one's own, and one's own to share. */
  let { panels, editing, busy, here, format, onadd, onremove, onsee, onclose }: {
    /** The cockpit's own. */
    panels: CockpitPanel[];
    /** Opened from the editor: what is added there is kept by DONE. */
    editing: boolean;
    busy: boolean;
    here: CardData["here"];
    format: (value: unknown) => string;
    /** The new panel's identifier in the cockpit, or why it was not added. */
    onadd: (panel: CockpitPanel) => Promise<{ id: string } | { error: string }>;
    onremove: (id: string) => Promise<boolean>;
    onsee: (id: string) => void;
    onclose: () => void;
  } = $props();

  const sample = $derived(sampleCardData(here));
  setContext(CARD_DATA, {
    get data(): CardData {
      return sample;
    }
  });

  let view = $state<"list" | "panel" | "share" | "answer">("list");
  let list = $state.raw<GalleryList | null>(null);
  let problem = $state("");
  let kind = $state<Kind | "ALL">("ALL");
  let sort = $state<Sort>("MOST ADDED");
  let find = $state("");
  let working = $state(false);

  const shown = $derived(list ? shownPanels(list.panels, kind, find, sort) : []);
  const inCockpit = $derived(new Set(Object.entries(list?.added ?? {}).filter(([, id]) => panels.some((panel) => panel.id === id)).map(([id]) => id)));

  const said = (error: unknown) => (error instanceof Error ? error.message : String(error));
  async function ask(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(`/api/gallery${path}`, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function load() {
    problem = "";
    try {
      list = (await ask("")) as GalleryList;
    } catch (error) {
      if (!list) problem = said(error);
    }
  }
  onMount(() => void load());

  // --- the panels themselves, read when their card comes near the screen -------------------------------------------------

  let drawings = $state.raw<Record<string, CockpitPanel>>({});
  /** Asked for already; a panel the app did not take stays without a picture. */
  let missing = $state.raw<Set<string>>(new Set());
  const asked = new Set<string>();
  let waiting: string[] = [];

  async function readDrawings() {
    const ids = waiting.splice(0, MAX_AT_ONCE);
    if (ids.length === 0) return;
    let found: Record<string, CockpitPanel> = {};
    try {
      found = (await ask(`/panels?ids=${ids.join(",")}`)).panels as Record<string, CockpitPanel>;
    } catch {
      // Asked again when the card is seen again.
      ids.forEach((id) => asked.delete(id));
    }
    drawings = { ...drawings, ...found };
    missing = new Set([...missing, ...ids].filter((id) => !drawings[id]));
    void readDrawings();
  }
  function want(id: string) {
    if (asked.has(id)) return;
    asked.add(id);
    waiting.push(id);
    if (waiting.length === 1) window.setTimeout(readDrawings, 60);
  }
  /** Draws a card only near the screen: a page of widgets each. */
  let near = $state.raw<Set<string>>(new Set());
  function seen(node: HTMLElement, id: string) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        const next = new Set(near);
        if (entry.isIntersecting) next.add(id);
        else next.delete(id);
        near = next;
        if (entry.isIntersecting) want(id);
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }

  // --- one panel ----------------------------------------------------------------------------------------------------------

  let one = $state.raw<SharedPanel | null>(null);
  let page = $state(0);
  let toast = $state<{ kind: "added"; id: string } | { kind: "reported" } | null>(null);
  let failed = $state("");
  let reporting = $state(false);
  let why = $state(REPORTS[0].id);

  const drawing = $derived(one ? drawings[one.id] : undefined);
  const pages = $derived(drawing ? pageLayout(drawing.buttons, gridOf(drawing)).length : 0);
  const presses = $derived(drawing ? pressesOf(drawing) : []);
  const dangers = $derived(presses.filter((press) => press.risk));
  const added = $derived(one !== null && inCockpit.has(one.id));

  function go(next: typeof view) {
    view = next;
    failed = "";
    toast = null;
    reporting = false;
    if (next === "list") void load();
    window.scrollTo(0, 0);
  }

  function open(panel: SharedPanel) {
    one = panel;
    page = 0;
    want(panel.id);
    go("panel");
  }

  async function add() {
    if (!one || !drawing || working) return;
    working = true;
    failed = "";
    try {
      const done = await onadd(drawing);
      if ("error" in done) throw new Error(done.error);
      toast = { kind: "added", id: done.id };
      if (list) list = { ...list, added: { ...list.added, [one.id]: done.id } };
      // The gallery's own count: the panel is there whatever it says.
      await ask("/added", { id: one.id, panel: done.id }).catch(() => {});
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  async function undo(id: string) {
    working = true;
    if (await onremove(id)) toast = null;
    working = false;
  }

  async function report() {
    if (!one || working) return;
    working = true;
    failed = "";
    const id = one.id;
    try {
      await ask("/report", { id, why });
      toast = { kind: "reported" };
      if (list) list = { ...list, panels: list.panels.filter((panel) => panel.id !== id) };
    } catch (error) {
      failed = said(error);
    } finally {
      reporting = false;
      working = false;
    }
  }

  // --- share ----------------------------------------------------------------------------------------------------------------

  let mineId = $state(untrack(() => panels.find((panel) => panel.buttons.length > 0)?.id ?? ""));
  let about = $state("");
  let mineKind = $state<Kind>("FLYING");
  let by = $state("");
  let answer = $state.raw<Answer | null>(null);
  const sharing = $derived(panels.find((panel) => panel.id === mineId) ?? null);
  const ready = $derived(sharing && forGallery(sharing));
  const readyPages = $derived(ready ? pageLayout(ready.panel.buttons, gridOf(ready.panel)).length : 0);

  async function send() {
    if (!ready || working) return;
    working = true;
    failed = "";
    try {
      answer = parseAnswer(await ask("/share", { panel: ready.panel, kind: mineKind, about, by }));
      if (!answer) throw new Error("The gallery's answer could not be read.");
      go("answer");
      void load();
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  async function takeBack(id: string) {
    working = true;
    failed = "";
    try {
      await ask("/take-back", { id });
      await load();
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && reporting) { event.preventDefault(); reporting = false; } }} />

{#snippet maker(panel: SharedPanel)}{#if panel.ours}<i>★ {panel.by}</i>{:else}{makerText(panel)}{/if}{/snippet}

{#snippet pagePicker(count: number)}
  {#if count > 1}
    <div class="pick" role="group" aria-label="Pages">
      {#each { length: count }, index}<button class:on={page === index} aria-pressed={page === index} onclick={() => (page = index)}>PAGE {index + 1}</button>{/each}
    </div>
  {/if}
{/snippet}

<div class="gallery">
  {#if view === "list"}
    <header>
      <div><p class="eye">COCKPIT · MADE BY PLAYERS</p><h2>PANEL GALLERY</h2></div>
      <span class="grow"></span>
      <button class="button" onclick={onclose}>← {editing ? "MY PANELS" : "MY COCKPIT"}</button>
      {#if list?.open}
        <button class="button accent-button" title="Share a panel, or see how yours stand" onclick={() => { page = 0; go("share"); }}>SHARE MINE</button>
      {/if}
    </header>
    {#if problem}
      <div class="blank" role="alert"><b>THE GALLERY CANNOT BE READ</b><span>{problem}</span><button class="button" onclick={load}>TRY AGAIN</button></div>
    {:else if !list}
      <div class="blank" role="status"><span>Reading the gallery…</span></div>
    {:else if !list.open}
      <div class="blank"><b>THE GALLERY IS PAUSED</b><span>The panels you already added stay in your cockpit and keep working.</span></div>
    {:else}
      <div class="row">
        <input type="search" placeholder="Find a panel or a player" aria-label="Find a panel or a player" bind:value={find} />
        <div class="pick" role="group" aria-label="Kind">
          {#each ["ALL", ...KINDS] as const as name (name)}<button class:on={kind === name} aria-pressed={kind === name} onclick={() => (kind = name)}>{name}</button>{/each}
        </div>
        <span class="grow"></span>
        <div class="pick" role="group" aria-label="Order">
          {#each ["MOST ADDED", "NEWEST"] as const as name (name)}<button class:on={sort === name} aria-pressed={sort === name} onclick={() => (sort = name)}>{name}</button>{/each}
        </div>
      </div>
      <div class="cards">
        {#each shown as panel (panel.id)}
          {@const drawn = drawings[panel.id]}
          <button class="card" use:seen={panel.id} onclick={() => open(panel)}>
            <span class="shot">
              {#if drawn && near.has(panel.id)}<GalleryPicture panel={drawn} {format} />{:else if missing.has(panel.id)}<small>NO PICTURE</small>{/if}
            </span>
            <span class="text">
              <span class="line"><b>{panel.title}</b><span class="by">{@render maker(panel)}</span></span>
              <span class="about">{panel.about}</span>
              <span class="tags">
                {#if inCockpit.has(panel.id)}<span class="tag good">✓ IN YOUR COCKPIT</span>{/if}
                <span class="tag gold">{panel.kind}</span>
                {#if drawn}{@const count = pageLayout(drawn.buttons, gridOf(drawn)).length}<span class="tag">{countText(drawn.buttons.length, "WIDGET")} · {countText(count, "PAGE")}</span>{/if}
                {#each panel.risks as risk (risk)}<span class="tag red">{RISK_TAGS[risk]}</span>{/each}
              </span>
              <span class="by">{newsText(panel, Date.now())}</span>
            </span>
          </button>
        {:else}
          <p class="note">No panel like that yet.</p>
        {/each}
      </div>
    {/if}
  {:else if view === "panel" && one}
    <header><button class="button" onclick={() => go("list")}>← GALLERY</button></header>
    {#if toast?.kind === "added"}
      {@const id = toast.id}
      <div class="toast" role="status">
        <span>{one.title} is in your cockpit. {editing ? "Press DONE in the editor to keep it." : "Your other panels did not change."}</span><span class="grow"></span>
        <button class="button accent-button" onclick={() => onsee(id)}>SEE IT</button>
        <button class="button" disabled={working || busy} onclick={() => undo(id)}>UNDO</button>
      </div>
    {:else if toast}
      <div class="toast" role="status"><span>Thank you. This panel is hidden for you, and we will look at it.</span></div>
    {/if}
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    <div class="detail">
      <div class="box">
        {@render pagePicker(pages)}
        {#if drawing}<div class="big"><GalleryPicture panel={drawing} {page} {format} /></div>
        {:else}<div class="blank">{missing.has(one.id) ? "This panel cannot be read." : "Reading the panel…"}</div>{/if}
        <p class="note">Drawn by your own app, with made-up values: no picture is downloaded.</p>
      </div>
      <div class="side">
        <div class="box">
          <div><p class="eye">{one.kind}</p><h2>{one.title}</h2><span class="by">by {@render maker(one)} · {newsText(one, Date.now())}</span></div>
          {#if one.about}<p>{one.about}</p>{/if}
          {#each [...new Set(dangers.map((press) => press.risk))] as risk (risk)}
            {#if risk}
              <div class="warn"><b>⚠ {RISK_TITLES[risk]}</b>{#each dangers.filter((press) => press.risk === risk) as press, index (index)}<span>{riskText(press)}</span>{/each}</div>
            {/if}
          {/each}
          <button class="button accent-button go" disabled={added || !drawing || working || busy} onclick={add}>{added ? "✓ IN YOUR COCKPIT" : "ADD TO MY COCKPIT"}</button>
          <button class="button" disabled={toast?.kind === "reported"} onclick={() => (reporting = true)}>REPORT…</button>
        </div>
        <div class="box">
          <h3>WHAT ITS BUTTONS PRESS · {presses.length}</h3>
          <ul class="keys">
            {#each presses as press, index (index)}<li class:red={press.risk !== null}><span>{press.name}</span><kbd>{press.does}</kbd></li>{/each}
          </ul>
          <p class="note">These are the keys its maker has, most often the game's default ones. Once the panel is added, the app says if yours are different.</p>
        </div>
      </div>
    </div>
    {#if reporting}
      <div class="veil" role="presentation">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="report-title">
          <h3 id="report-title">What is wrong with {one.title}?</h3>
          {#each REPORTS as reason (reason.id)}<label><input type="radio" name="gallery-report" value={reason.id} bind:group={why} />{reason.text}</label>{/each}
          <footer><button class="button" onclick={() => (reporting = false)}>CANCEL</button><button class="button accent-button" disabled={working} onclick={report}>SEND</button></footer>
        </div>
      </div>
    {/if}
  {:else if view === "share"}
    <header>
      <div><p class="eye">COCKPIT · PANEL GALLERY</p><h2>SHARE A PANEL</h2></div><span class="grow"></span>
      <button class="button" onclick={() => go("list")}>← GALLERY</button>
    </header>
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    <div class="detail">
      <div class="box">
        {#if ready && ready.panel.buttons.length > 0}
          {@render pagePicker(readyPages)}
          <div class="big"><GalleryPicture panel={ready.panel} page={Math.min(page, readyPages - 1)} {format} /></div>
          <p class="note">This is what the others will see, with made-up values.{#if ready.left.length} Left out: {ready.left.join(" and ")}.{/if}</p>
        {:else}<div class="blank">{panels.length ? "This panel is empty." : "You have no panel yet."}</div>{/if}
      </div>
      <div class="side">
        <div class="box form">
          <label>MY PANEL<select bind:value={mineId} onchange={() => (page = 0)}>{#each panels as panel (panel.id)}<option value={panel.id}>{panel.title || "PANEL"}</option>{/each}</select></label>
          <label>WHAT IT IS FOR<textarea maxlength={MAX_ABOUT} rows="2" bind:value={about} placeholder="In a few words, for the other players"></textarea></label>
          <label>KIND<select bind:value={mineKind}>{#each KINDS as name (name)}<option>{name}</option>{/each}</select></label>
          <label>A NAME TO SHOW (OPTIONAL)<input maxlength={MAX_BY} bind:value={by} placeholder="ANONYMOUS" autocomplete="off" /></label>
          <button class="button accent-button go" disabled={working || !list?.sends || !ready?.panel.buttons.length} onclick={send}>{list && !list.sends ? "SHARING IS PAUSED FOR NOW" : working ? "SENDING…" : "SEND TO THE GALLERY"}</button>
        </div>
        <div class="box">
          <h3>WHAT IS SENT</h3>
          <ul class="sent">
            <li class="yes">The buttons, their names, keys and colours</li><li class="yes">What you wrote above</li>
            <li>Your player name, your ship, your settings</li><li>Your own pictures: a panel is shared without them</li>
          </ul>
        </div>
        {#if list && list.mine.length > 0}
          <div class="box">
            <h3>SENT FROM THIS PC · {list.mine.length}</h3>
            <ul class="mine">
              {#each list.mine as sent (sent.id)}
                {@const status = sent.status && SENT_STATUS[sent.status]}
                <li>
                  <span><b>{sent.title}</b><small class={status ? status.tone : "quiet"}>{status ? status.text : "NO NEWS: THE GALLERY DOES NOT ANSWER"}</small></span>
                  <button class="button" disabled={working} title={sent.status === "gone" || sent.status === "refused" ? "Take it off this list" : "Take it out of the gallery; players who added it keep it"} onclick={() => takeBack(sent.id)}>{sent.status === "gone" || sent.status === "refused" ? "CLEAR" : "TAKE BACK"}</button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </div>
  {:else if view === "answer" && answer}
    {@const told = ANSWERS[answer.answer]}
    <header>
      <div><p class="eye">SHARE A PANEL</p><h2>{ready?.panel.title}</h2></div><span class="grow"></span>
      {#if answer.answer === "refused"}<button class="button" onclick={() => go("share")}>← CHANGE IT</button>{/if}
      <button class="button accent-button" onclick={() => go("list")}>GALLERY</button>
    </header>
    <div class="detail">
      <div class="side">
        <div class="answer" style={`--tone:var(--${told.tone})`} role="status"><b>{told.title}</b><p>{told.text}</p></div>
        {#if ready}<div class="box"><div class="big"><GalleryPicture panel={ready.panel} {format} /></div></div>{/if}
      </div>
      <div class="box">
        <h3>WHAT WAS CHECKED</h3>
        <ul class="checks">{#each answer.checks as check (check.id)}<li><span>{CHECKS.find((entry) => entry.id === check.id)?.text}</span><em class={check.state}>{checkText(check)}</em></li>{/each}</ul>
      </div>
    </div>
  {/if}
</div>

<style>
  .gallery {
    display: grid;
    gap: 14px;
    min-width: 0;
  }

  header,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 10px;
  }

  .row {
    align-items: center;
  }

  .grow {
    flex: 1;
  }

  h2 {
    margin: 2px 0 0;
    font: 700 1.5rem var(--font-ui);
    letter-spacing: 0.03em;
  }

  .eye {
    margin: 0;
    color: var(--accent);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .pick {
    display: flex;
    flex-wrap: wrap;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .pick button {
    padding: 8px 12px;
    border: 0;
    border-right: 1px solid var(--edge);
    background: none;
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.05em;
    cursor: pointer;
  }

  .pick button:last-child {
    border-right: 0;
  }

  .pick button.on {
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent-bright);
  }

  .pick button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  input:not([type="radio"]),
  textarea,
  select {
    box-sizing: border-box;
    min-width: 0;
    padding: 9px 11px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.86rem var(--font-ui);
  }

  textarea {
    resize: vertical;
  }

  .row input {
    width: 250px;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr));
    gap: 14px;
  }

  .card {
    display: grid;
    grid-template-rows: auto 1fr;
    overflow: hidden;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .card:hover,
  .card:focus-visible {
    border-color: var(--accent);
    outline: none;
  }

  .shot {
    display: grid;
    place-items: center;
    aspect-ratio: 1180 / 580;
    overflow: hidden;
    border-bottom: 1px solid var(--edge);
    background: var(--background);
    color: var(--muted);
  }

  .text {
    display: grid;
    align-content: start;
    gap: 6px;
    padding: 10px 12px 12px;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .line b {
    font: 700 1.06rem var(--font-ui);
    letter-spacing: 0.03em;
  }

  .line .by {
    margin-left: auto;
    text-align: right;
  }

  .about {
    font: 0.86rem/1.35 var(--font-ui);
    overflow-wrap: anywhere;
  }

  .by {
    color: var(--muted);
    font: 600 0.74rem var(--font-ui);
  }

  .by i {
    color: var(--accent);
    font-style: normal;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .tag {
    padding: 3px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .tag.gold {
    color: var(--accent);
  }

  .tag.good {
    color: var(--signal);
  }

  .tag.red {
    border-color: var(--error);
    color: var(--ink-error);
  }

  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1.75fr) minmax(300px, 1fr);
    align-items: start;
    gap: 14px;
  }

  .side,
  .box {
    display: grid;
    gap: 12px;
    min-width: 0;
  }

  .box {
    padding: 14px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .box p {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .box .pick {
    justify-self: start;
  }

  .big {
    overflow: hidden;
    border: 1px solid var(--edge-soft);
    border-radius: calc(6px * var(--round));
  }

  h3 {
    margin: 0;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .note,
  .box .note {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.45 var(--font-ui);
  }

  .problem {
    margin: 0;
    color: var(--ink-error);
    font: 600 0.88rem var(--font-ui);
  }

  .go {
    padding: 12px 18px;
  }

  .warn {
    display: grid;
    gap: 3px;
    padding: 10px 12px;
    border: 1px solid var(--error);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--error) 9%, transparent);
    font: 0.84rem/1.4 var(--font-ui);
  }

  .warn b {
    color: var(--ink-error);
    font-size: 0.92rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .keys {
    max-height: 340px;
    overflow: auto;
  }

  .keys li,
  .checks li,
  .mine li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 30px;
    border-top: 1px solid var(--edge-soft);
    font: 600 0.84rem var(--font-ui);
  }

  .keys li:first-child,
  .checks li:first-child,
  .mine li:first-child {
    border-top: 0;
  }

  kbd {
    padding: 2px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: var(--panel-deep);
    color: var(--accent-bright);
    font: 700 0.68rem var(--font-mono);
    text-align: right;
  }

  .keys .red,
  .keys .red kbd {
    color: var(--ink-error);
  }

  .keys .red kbd {
    border-color: var(--error);
  }

  .form label {
    display: grid;
    gap: 5px;
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .sent {
    font: 0.86rem/1.7 var(--font-ui);
  }

  .sent li::before {
    content: "✕ ";
    color: var(--error);
    font-weight: 700;
  }

  .sent li.yes::before {
    content: "✓ ";
    color: var(--signal);
  }

  .mine li {
    padding: 6px 0;
  }

  .mine span {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .mine small,
  .checks em {
    font: 700 0.68rem var(--font-mono);
  }

  .checks li {
    min-height: 36px;
  }

  .checks em {
    max-width: 55%;
    text-align: right;
  }

  .ok {
    color: var(--ink-ok);
  }

  .maybe,
  .doubt {
    color: var(--warning);
  }

  .bad {
    color: var(--ink-error);
  }

  .quiet,
  .skipped {
    color: var(--muted);
  }

  .answer {
    display: grid;
    gap: 6px;
    padding: 14px;
    border: 1px solid var(--tone);
    border-left-width: 5px;
    border-radius: calc(7px * var(--round));
    background: color-mix(in srgb, var(--tone) 8%, var(--panel));
  }

  .answer b {
    color: var(--tone);
    font: 700 1.2rem var(--font-ui);
  }

  .answer p {
    margin: 0;
    font: 0.92rem/1.45 var(--font-ui);
  }

  .toast {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 10px 14px;
    border: 1px solid var(--signal);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--signal) 9%, var(--panel));
    font: 600 0.92rem var(--font-ui);
  }

  .blank {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding: 60px 20px;
    border: 1px dashed var(--edge);
    border-radius: calc(8px * var(--round));
    color: var(--muted);
    text-align: center;
  }

  .blank b {
    color: var(--text);
    font: 700 1.3rem var(--font-ui);
  }

  .veil {
    position: fixed;
    z-index: 50;
    inset: 0;
    display: grid;
    place-items: center;
    background: #000a;
  }

  .modal {
    width: min(460px, 92vw);
    padding: 18px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
  }

  .modal h3 {
    margin-bottom: 8px;
    color: var(--text);
    font: 700 1.15rem var(--font-ui);
    letter-spacing: 0;
  }

  .modal label {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 9px 0;
    border-top: 1px solid var(--edge-soft);
    font: 600 0.9rem var(--font-ui);
  }

  .modal input {
    accent-color: var(--accent);
  }

  .modal footer {
    display: flex;
    justify-content: end;
    gap: 8px;
    margin-top: 12px;
  }

  @media (max-width: 1000px) {
    .detail {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
