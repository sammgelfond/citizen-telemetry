<script lang="ts">
  import { onMount, setContext, untrack } from "svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { gridOf, pageLayout, type CockpitButton, type CockpitPanel } from "./cockpit";
  import {
    ANSWERS, changesOf, CHECKS, checkText, countText, forGallery, KINDS, makerText, MAX_ABOUT, MAX_AT_ONCE, MAX_BY, newerPanels, parseAnswer, pressesOf, REASONS, REPORTS,
    RISK_TAGS, RISK_TITLES, riskText, SENT_STATUS, shownPanels, newsText, UPDATED, type Answer, type GalleryList, type Kind, type Maker, type Mark, type Press, type Sent, type SharedPanel, type Sort
  } from "./gallery";
  import GalleryPicture from "./GalleryPicture.svelte";
  import { sampleCardData } from "./hudSample";
  import { MAX_TEMPLATE_NAME, type UserTemplate } from "./templates";

  /** COCKPIT → GALLERY (PC only): panels made by players, to add to one's own, and one's own to share. */
  let { panels, editing, busy, here, format, onadd, onreplace, onput, onremove, onsee, onkeep, ondrop, onclose }: {
    /** The cockpit's own. */
    panels: CockpitPanel[];
    /** Opened from the editor: what is added there is kept by DONE. */
    editing: boolean;
    busy: boolean;
    here: CardData["here"];
    format: (value: unknown) => string;
    /** The new panel's identifier in the cockpit, or why it was not added. */
    onadd: (panel: CockpitPanel) => Promise<{ id: string } | { error: string }>;
    /** The new version in the place of theirs, which was saved in `file` first; `old` goes back with `onput`. */
    onreplace: (id: string, panel: CockpitPanel) => Promise<{ old: CockpitPanel; file: string } | { error: string }>;
    onput: (panel: CockpitPanel) => Promise<boolean>;
    onremove: (id: string) => Promise<boolean>;
    onsee: (id: string) => void;
    /** One widget of a panel in the player's templates; `ondrop` takes it out again, or says why it could not. */
    onkeep: (panel: CockpitPanel, button: CockpitButton, name: string) => Promise<{ template: UserTemplate } | { error: string }>;
    ondrop: (template: string) => Promise<string>;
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

  /** Only the favourites, only what the player hid, or only what has a new version. */
  let only = $state<Mark | "newer" | null>(null);

  /** Only this maker's panels. */
  let maker = $state.raw<Maker | null>(null);

  const marks = $derived(list?.marks ?? {});
  const marked = (mark: Mark) => list?.panels.filter((panel) => marks[panel.id] === mark).length ?? 0;
  const inCockpit = $derived(new Set(Object.entries(list?.added ?? {}).filter(([, id]) => panels.some((panel) => panel.id === id)).map(([id]) => id)));
  const newer = $derived(list ? newerPanels(list, inCockpit) : new Set<string>());
  const shown = $derived(list ? shownPanels(list.panels, { kind, find, sort, marks, only, newer, maker }) : []);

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
      const before = new Map(list?.panels.map((panel) => [panel.id, panel.version]));
      list = (await ask("")) as GalleryList;
      drawAgain(list.panels.filter((panel) => before.has(panel.id) && before.get(panel.id) !== panel.version).map((panel) => panel.id));
    } catch (error) {
      if (!list) problem = said(error);
    }
  }
  onMount(() => void load());

  // --- the player's favourites, and what they hid ------------------------------------------------------------------------

  /** The last one hidden from the list, to bring it back at once, still a favourite if it was one. */
  let justHidden = $state.raw<{ panel: SharedPanel; before: Mark | null } | null>(null);

  async function setMark(panel: SharedPanel, mark: Mark | null) {
    if (working) return;
    working = true;
    failed = "";
    const before = marks[panel.id] ?? null;
    try {
      await ask("/mark", { id: panel.id, mark });
      if (list) {
        const { [panel.id]: _, ...others } = list.marks;
        list = { ...list, marks: mark ? { ...others, [panel.id]: mark } : others };
      }
      justHidden = mark === "hidden" ? { panel, before } : null;
      if (only === "newer" ? newer.size === 0 : only && marked(only) === 0) only = null;
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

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
  /** Panels their maker changed since. */
  function drawAgain(ids: string[]) {
    if (ids.length === 0) return;
    drawings = Object.fromEntries(Object.entries(drawings).filter(([id]) => !ids.includes(id)));
    missing = new Set([...missing].filter((id) => !ids.includes(id)));
    ids.forEach((id) => asked.delete(id));
    ids.filter((id) => near.has(id)).forEach(want);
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
  let toast = $state.raw<
    | { kind: "added"; id: string; before: Had | null }
    | { kind: "replaced"; old: CockpitPanel; file: string; before: Had }
    | { kind: "widget"; template: UserTemplate; from: string }
    | { kind: "kept" } | { kind: "reported" } | null
  >(null);
  /** The player's own before a new version came: its identifier in the cockpit, and which version it was. */
  type Had = { panel: string; version: number };
  /** The player's beside the gallery's; `side`: the one in the picture. */
  let comparing = $state(false);
  let side = $state<"new" | "mine">("new");
  let failed = $state("");
  let reporting = $state(false);
  let why = $state(REPORTS[0].id);

  const drawing = $derived(one ? drawings[one.id] : undefined);
  const mine = $derived(one && list ? (panels.find((panel) => panel.id === list!.added[one!.id]) ?? null) : null);
  const changes = $derived(comparing && mine && drawing ? changesOf(mine, drawing) : []);
  const pictured = $derived(comparing && side === "mine" ? mine : drawing);
  const pages = $derived(pictured ? pageLayout(pictured.buttons, gridOf(pictured)).length : 0);
  const presses = $derived(drawing ? pressesOf(drawing) : []);
  const dangers = $derived(presses.filter((press) => press.risk));
  const added = $derived(one !== null && inCockpit.has(one.id));

  /** The widget picked in the picture of the gallery's panel, to keep it alone. */
  let pickedId = $state<string | null>(null);
  let keepName = $state("");
  /** Those kept since the gallery opened. */
  let keptWidgets = $state.raw<Set<string>>(new Set());
  const picked = $derived(drawing && pictured === drawing ? (drawing.buttons.find((button) => button.id === pickedId) ?? null) : null);
  const pickedPresses = $derived(picked ? pressesOf({ buttons: [picked] }) : []);
  const keptAs = (button: CockpitButton) => `${one?.id} ${one?.version} ${button.id}`;

  function pick(id: string | null) {
    pickedId = id;
    keepName = "";
  }

  async function keepOne() {
    if (!drawing || !picked || working) return;
    working = true;
    failed = "";
    const from = keptAs(picked);
    const done = await onkeep(drawing, picked, keepName);
    if ("error" in done) failed = done.error;
    else {
      toast = { kind: "widget", template: done.template, from };
      keptWidgets = new Set([...keptWidgets, from]);
    }
    working = false;
  }

  async function dropOne(template: string, from: string) {
    if (working) return;
    working = true;
    failed = await ondrop(template);
    if (!failed) {
      toast = null;
      keptWidgets = new Set([...keptWidgets].filter((widget) => widget !== from));
    }
    working = false;
  }

  function go(next: typeof view) {
    view = next;
    failed = "";
    toast = null;
    justHidden = null;
    reporting = false;
    pick(null);
    if (next === "list") void load();
    window.scrollTo(0, 0);
  }

  function seeMaker(panel: SharedPanel) {
    [maker, kind, find, only] = [{ by: panel.by, ours: panel.ours }, "ALL", "", null];
    go("list");
  }

  function open(panel: SharedPanel) {
    one = panel;
    page = 0;
    want(panel.id);
    comparing = newer.has(panel.id);
    side = "new";
    go("panel");
  }

  /** Which one is in the cockpit now, here and in the app's file. */
  async function has(id: string, had: Had) {
    if (list) list = { ...list, added: { ...list.added, [id]: had.panel }, versions: { ...list.versions, [id]: had.version } };
    // The panel is there whatever the app says.
    await ask("/added", { id, ...had }).catch(() => {});
  }
  const had = (id: string): Had | null => (inCockpit.has(id) && list ? { panel: list.added[id], version: list.versions[id] ?? 0 } : null);

  async function replace() {
    if (!one || !drawing || !mine || working) return;
    working = true;
    failed = "";
    try {
      const before = had(one.id)!;
      const done = await onreplace(mine.id, drawing);
      if ("error" in done) throw new Error(done.error);
      await has(one.id, { panel: before.panel, version: one.version });
      toast = { kind: "replaced", ...done, before };
      comparing = false;
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  async function keepMine() {
    if (!one || working) return;
    working = true;
    failed = "";
    const { id, version } = one;
    try {
      await ask("/keep", { id, version });
      if (list) list = { ...list, versions: { ...list.versions, [id]: version } };
      toast = { kind: "kept" };
      comparing = false;
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  async function add() {
    if (!one || !drawing || working) return;
    working = true;
    failed = "";
    try {
      const done = await onadd(drawing);
      if ("error" in done) throw new Error(done.error);
      const before = had(one.id);
      toast = { kind: "added", id: done.id, before };
      comparing = false;
      await has(one.id, { panel: done.id, version: one.version });
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }

  async function undo() {
    if (!one || !toast || working) return;
    working = true;
    const done = toast.kind === "added" ? await onremove(toast.id) : toast.kind === "replaced" && (await onput(toast.old));
    if (done && "before" in toast && toast.before) await has(one.id, toast.before);
    if (done) {
      toast = null;
      comparing = newer.has(one.id);
      side = "new";
    }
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
      if (list) list = { ...list, marks: { ...list.marks, [id]: "hidden" } };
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
  /** The one already sent that this is a new version of. */
  let updating = $state.raw<Sent | null>(null);
  const isThere = (sent: Sent) => sent.status !== null && sent.status !== "gone";
  /** The panel chosen was sent already: a new version is most often what is wanted. */
  const already = $derived(updating ? null : (list?.mine.find((sent) => sent.panel === mineId && isThere(sent)) ?? null));

  function share() {
    page = 0;
    updating = null;
    go("share");
  }

  function update(sent: Sent) {
    updating = sent;
    page = 0;
    if (panels.some((panel) => panel.id === sent.panel)) mineId = sent.panel!;
    [about, by, mineKind] = [sent.about ?? "", sent.by ?? "", sent.kind ?? "FLYING"];
    failed = "";
    window.scrollTo(0, 0);
  }
  const sharing = $derived(panels.find((panel) => panel.id === mineId) ?? null);
  const ready = $derived(sharing && forGallery(sharing));
  const readyPages = $derived(ready ? pageLayout(ready.panel.buttons, gridOf(ready.panel)).length : 0);

  async function send() {
    if (!ready || working) return;
    working = true;
    failed = "";
    try {
      answer = parseAnswer(await ask("/share", { panel: ready.panel, kind: mineKind, about, by, update: updating?.id ?? null }));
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
      if (updating?.id === id) updating = null;
      await load();
    } catch (error) {
      failed = said(error);
    } finally {
      working = false;
    }
  }
</script>

<!-- Back from another window: what the gallery removed or accepted meanwhile. -->
<svelte:window onfocus={() => { if (view === "list") void load(); }}
  onkeydown={(event) => { if (event.key === "Escape" && reporting) { event.preventDefault(); reporting = false; } }} />

{#snippet makerName(panel: SharedPanel)}
  {#if panel.by}<button class="maker" class:ours={panel.ours} title={`Every panel by ${panel.by}`} onclick={() => seeMaker(panel)}>{panel.ours ? "★ " : ""}{panel.by}</button>{:else}<span>{makerText(panel)}</span>{/if}
{/snippet}

{#snippet warnings(dangers: Press[], what: "panel" | "button")}
  {#each [...new Set(dangers.map((press) => press.risk))] as risk (risk)}
    {#if risk}
      <div class="warn"><b>⚠ This {what} {RISK_TITLES[risk]}</b>{#each dangers.filter((press) => press.risk === risk) as press, index (index)}<span>{riskText(press)}</span>{/each}</div>
    {/if}
  {/each}
{/snippet}

{#snippet markButtons(panel: SharedPanel)}
  {@const mark = marks[panel.id]}
  <button class="button mark star" class:on={mark === "favourite"} disabled={working} aria-pressed={mark === "favourite"} aria-label={`Favourite: ${panel.title}`}
    title={mark === "favourite" ? "Take it out of your favourites" : "Add it to your favourites"} onclick={() => setMark(panel, mark === "favourite" ? null : "favourite")}>{mark === "favourite" ? "★" : "☆"}</button>
  <button class="button mark" disabled={working} aria-label={`${mark === "hidden" ? "Show" : "Hide"} ${panel.title}`}
    title={mark === "hidden" ? "Show it in the gallery again" : "Hide it, on this PC only"} onclick={() => setMark(panel, mark === "hidden" ? null : "hidden")}>{mark === "hidden" ? "SHOW" : "HIDE"}</button>
{/snippet}

{#snippet pagePicker(count: number)}
  {#if count > 1}
    <div class="pick" role="group" aria-label="Pages">
      {#each { length: count }, index}<button class:on={page === index} aria-pressed={page === index} onclick={() => { page = index; pick(null); }}>PAGE {index + 1}</button>{/each}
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
        <button class="button accent-button" title="Share a panel, or see how yours stand" onclick={share}>SHARE MINE</button>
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
        {#if newer.size > 0}
          <button class="button" class:accent-button={only !== "newer"} aria-pressed={only === "newer"} title="Panels of your cockpit their maker changed" onclick={() => (only = only === "newer" ? null : "newer")}>NEW VERSION · {newer.size}</button>
        {/if}
        {#if marked("favourite") || marked("hidden")}
          <div class="pick" role="group" aria-label="My choices">
            {#each [["favourite", "★ FAVOURITES"], ["hidden", "HIDDEN"]] as const as [mark, name] (mark)}
              {@const count = marked(mark)}
              {#if count}<button class:on={only === mark} aria-pressed={only === mark} onclick={() => (only = only === mark ? null : mark)}>{name} · {count}</button>{/if}
            {/each}
          </div>
        {/if}
        <span class="grow"></span>
        <div class="pick" role="group" aria-label="Order">
          {#each ["MOST ADDED", "NEWEST"] as const as name (name)}<button class:on={sort === name} aria-pressed={sort === name} onclick={() => (sort = name)}>{name}</button>{/each}
        </div>
      </div>
      {#if maker}
        <div class="row"><span class="tag gold">BY {maker.by.toUpperCase()} · {countText(shown.length, "PANEL")}</span><button class="button" onclick={() => (maker = null)}>✕ EVERY MAKER</button></div>
      {/if}
      {#if justHidden}
        {@const { panel, before } = justHidden}
        <div class="toast" role="status">
          <span>{panel.title} is hidden, for you only. HIDDEN shows it again.</span><span class="grow"></span>
          <button class="button" disabled={working} onclick={() => setMark(panel, before)}>UNDO</button>
        </div>
      {/if}
      {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
      <div class="cards">
        {#each shown as panel (panel.id)}
          {@const drawn = drawings[panel.id]}
          <div class="card" use:seen={panel.id}>
            <button class="open" onclick={() => open(panel)}>
              <span class="shot">
                {#if drawn && near.has(panel.id)}<GalleryPicture panel={drawn} {format} />{:else if missing.has(panel.id)}<small>NO PICTURE</small>{/if}
              </span>
              <span class="text">
                <span class="line"><b>{panel.title}</b></span>
                <span class="about">{panel.about}</span>
                <span class="tags">
                  {#if newer.has(panel.id)}<span class="tag new">NEW VERSION</span>{:else if inCockpit.has(panel.id)}<span class="tag good">✓ IN YOUR COCKPIT</span>{/if}
                  <span class="tag gold">{panel.kind}</span>
                  {#if drawn}{@const count = pageLayout(drawn.buttons, gridOf(drawn)).length}<span class="tag">{countText(drawn.buttons.length, "WIDGET")} · {countText(count, "PAGE")}</span>{/if}
                  {#each panel.risks as risk (risk)}<span class="tag red">{RISK_TAGS[risk]}</span>{/each}
                </span>
              </span>
            </button>
            <div class="foot"><span class="by who">{@render makerName(panel)}<span>{newsText(panel, Date.now())}</span></span><span class="grow"></span>{@render markButtons(panel)}</div>
          </div>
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
        <button class="button" disabled={working || busy} onclick={undo}>UNDO</button>
      </div>
    {:else if toast?.kind === "replaced"}
      <div class="toast" role="status">
        <span>{one.title} is the new version now. {toast.file ? `Yours is saved in ${toast.file}: + PANEL → IMPORT FROM FILE brings it back.` : ""} {editing ? "Press DONE in the editor to keep the new one." : ""}</span><span class="grow"></span>
        <button class="button" disabled={working || busy} onclick={undo}>UNDO</button>
      </div>
    {:else if toast?.kind === "widget"}
      {@const { template, from } = toast}
      <div class="toast" role="status">
        <span>{template.name} is in your templates: {editing ? "" : "EDIT PANELS → "}INSERT → MINE puts it on any of your panels.</span><span class="grow"></span>
        <button class="button" disabled={working} onclick={() => dropOne(template.id, from)}>UNDO</button>
      </div>
    {:else if toast?.kind === "kept"}
      <div class="toast" role="status"><span>Yours stays as it is. The gallery tells you when there is another version.</span></div>
    {:else if toast}
      <div class="toast" role="status"><span>Thank you. This panel is hidden for you, and we will look at it. HIDDEN, above the list, shows it again.</span></div>
    {/if}
    {#if failed}<p class="problem" role="alert">{failed}</p>{/if}
    <div class="detail">
      <div class="box">
        <div class="row">
          {#if comparing && mine}
            <div class="pick" role="group" aria-label="Compare">
              {#each [["new", "THE GALLERY'S"], ["mine", "YOURS"]] as const as [name, text] (name)}<button class:on={side === name} aria-pressed={side === name} onclick={() => { side = name; page = 0; pick(null); }}>{text}</button>{/each}
            </div>
          {/if}
          {@render pagePicker(pages)}
        </div>
        {#if pictured}<div class="big"><GalleryPicture panel={pictured} {page} {format} picked={pickedId} onpick={pictured === drawing ? pick : null} /></div>
        {:else}<div class="blank">{missing.has(one.id) ? "This panel cannot be read." : "Reading the panel…"}</div>{/if}
        {#if picked}
          {@const kept = keptWidgets.has(keptAs(picked))}
          <div class="keep" role="group" aria-label="Keep one widget">
            <div class="row"><b>ONLY THIS ONE: {picked.label.trim() || "WIDGET WITHOUT A NAME"}</b><span class="grow"></span><button class="button" onclick={() => pick(null)}>CLOSE</button></div>
            {@render warnings(pickedPresses.filter((press) => press.risk), "button")}
            {#if pickedPresses.length}<ul class="keys">{#each pickedPresses as press, index (index)}<li class:red={press.risk !== null}><span>{press.name}</span><kbd>{press.does}</kbd></li>{/each}</ul>
            {:else}<span class="note">It presses nothing: it only shows something.</span>{/if}
            <div class="row">
              <input maxlength={MAX_TEMPLATE_NAME} bind:value={keepName} placeholder={picked.label.trim() || "My widget"} aria-label="Name in your templates" autocomplete="off" disabled={kept}
                onkeydown={(event) => { if (event.key === "Enter" && !kept) void keepOne(); }} />
              <button class="button accent-button" disabled={kept || working} onclick={keepOne}>{kept ? "✓ IN YOUR TEMPLATES" : "SAVE AS TEMPLATE"}</button>
            </div>
            <span class="note">It keeps its keys, look and size, and takes the theme of the panel you put it on.</span>
          </div>
        {:else if pictured && pictured === drawing}<p class="note"><b>Only want one widget of it?</b> Click it in the picture.</p>{/if}
        <p class="note">Drawn by your own app, with made-up values: no picture is downloaded.</p>
      </div>
      <div class="side">
        <div class="box">
          <div><p class="eye">{one.kind}</p><h2>{one.title}</h2><span class="by">by {@render makerName(one)} · {newsText(one, Date.now())}</span></div>
          {#if one.about}<p>{one.about}</p>{/if}
          {@render warnings(dangers, "panel")}
          {#if comparing && mine}
            <div class="changes">
              <b>{newer.has(one.id) ? "Its maker made a new version" : "The gallery's and yours"}</b>
              {#if drawing}
                {#if changes.length}<ul class="keys">{#each changes as change (change.name)}
                  <li><span>{change.name}</span><kbd>{change.was === null ? `NEW: ${change.now}` : change.now === null ? "NOT IN IT" : `${change.was} → ${change.now}`}</kbd></li>
                {/each}</ul>{:else}<span class="note">Its buttons press the same keys as yours. The rest is in the pictures.</span>{/if}
              {/if}
            </div>
            <button class="button accent-button go" disabled={!drawing || working || busy} onclick={replace}>REPLACE MINE</button>
            <button class="button" disabled={!drawing || working || busy} onclick={add}>ADD IT NEXT TO MINE</button>
            {#if newer.has(one.id)}<button class="button" disabled={working} onclick={keepMine}>KEEP MINE</button>{/if}
            <p class="note">REPLACE MINE saves yours in a file first, with the changes you made to it.</p>
          {:else}
            <button class="button accent-button go" disabled={added || !drawing || working || busy} onclick={add}>{added ? "✓ IN YOUR COCKPIT" : "ADD TO MY COCKPIT"}</button>
            {#if added && !toast}<button class="button" disabled={!drawing} onclick={() => { comparing = true; side = "new"; }}>COMPARE WITH MINE</button>{/if}
          {/if}
          <div class="row">
            {@render markButtons(one)}<span class="grow"></span>
            <button class="button" disabled={toast?.kind === "reported"} onclick={() => (reporting = true)}>REPORT…</button>
          </div>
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
      <div><p class="eye">COCKPIT · PANEL GALLERY</p><h2>{updating ? `NEW VERSION OF ${updating.title}` : "SHARE A PANEL"}</h2></div><span class="grow"></span>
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
          {#if updating}
            {#if updating.reason}<div class="warn"><b>Why it was not accepted</b><span>{REASONS[updating.reason]}</span></div>{/if}
            <p class="note">It takes the place of the one in the gallery, and keeps how many times it was added.</p>
          {:else if already}
            {@const sent = already}
            <div class="row"><span class="note">You already sent this panel.</span><button class="button" onclick={() => update(sent)}>UPDATE IT</button></div>
          {/if}
          <label>MY PANEL<select bind:value={mineId} onchange={() => (page = 0)}>{#each panels as panel (panel.id)}<option value={panel.id}>{panel.title || "PANEL"}</option>{/each}</select></label>
          <label>WHAT IT IS FOR<textarea maxlength={MAX_ABOUT} rows="2" bind:value={about} placeholder="In a few words, for the other players"></textarea></label>
          <label>KIND<select bind:value={mineKind}>{#each KINDS as name (name)}<option>{name}</option>{/each}</select></label>
          <label>A NAME TO SHOW (OPTIONAL)<input maxlength={MAX_BY} bind:value={by} placeholder="ANONYMOUS" autocomplete="off" /></label>
          <button class="button accent-button go" disabled={working || !list?.sends || !ready?.panel.buttons.length} onclick={send}>{list && !list.sends ? "SHARING IS PAUSED FOR NOW" : working ? "SENDING…" : updating ? "SEND THE NEW VERSION" : "SEND TO THE GALLERY"}</button>
          {#if updating}<button class="button" disabled={working} onclick={() => (updating = null)}>SEND A NEW PANEL INSTEAD</button>{/if}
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
                  <span><b>{sent.title}</b><small class={status ? status.tone : "quiet"}>{status ? status.text : "NO NEWS: THE GALLERY DOES NOT ANSWER"}</small>{#if sent.reason}<span class="note">{REASONS[sent.reason]}</span>{/if}</span>
                  <span class="grow"></span>
                  {#if isThere(sent)}<button class="button" disabled={working || !list.sends} title="Send a new version of it: it keeps how many times it was added" onclick={() => update(sent)}>UPDATE</button>{/if}
                  <button class="button" disabled={working} title={sent.status === "gone" || sent.status === "refused" ? "Take it off this list" : "Take it out of the gallery; players who added it keep it"} onclick={() => takeBack(sent.id)}>{sent.status === "gone" || sent.status === "refused" ? "CLEAR" : "TAKE BACK"}</button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </div>
  {:else if view === "answer" && answer}
    {@const told = { ...ANSWERS[answer.answer], ...(updating ? UPDATED[answer.answer] : {}) }}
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
    grid-template-rows: 1fr auto;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .card:hover,
  .card:has(.open:focus-visible) {
    border-color: var(--accent);
  }

  .open {
    display: grid;
    grid-template-rows: auto 1fr;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .open:focus-visible {
    outline: none;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px 10px;
  }

  .mark {
    min-width: 34px;
    min-height: 30px;
    padding: 4px 9px;
  }

  .star {
    padding: 0 8px;
    font-size: 1.15rem;
    line-height: 1;
  }

  .mark.on {
    color: var(--accent-bright);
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
    padding: 10px 12px 8px;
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

  .about {
    font: 0.86rem/1.35 var(--font-ui);
    overflow-wrap: anywhere;
  }

  .by {
    color: var(--muted);
    font: 600 0.74rem var(--font-ui);
  }

  .who {
    display: grid;
    justify-items: start;
    gap: 2px;
    min-width: 0;
  }

  .maker {
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .maker.ours {
    color: var(--accent);
  }

  .maker:hover,
  .maker:focus-visible {
    outline: none;
    text-decoration: underline;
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

  .tag.new {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--accent-bright);
  }

  .changes {
    display: grid;
    gap: 6px;
    padding: 10px 12px;
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
  }

  .keep {
    display: grid;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--accent);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
  }

  .keep .keys {
    max-height: 130px;
  }

  .note b {
    color: var(--text);
  }

  .changes .keys {
    max-height: 200px;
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
