<script lang="ts" module>
  /** The HUD being edited when the tab closed: it opens again in the editor, changes kept. */
  let reopen: Hud | null = null;
</script>

<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { captureKey, fromTemplate, gridOf, isModifierCode, keyText, pageLayout, type CockpitPanel } from "./cockpit";
  import {
    duplicateHud,
    HUD_PRESETS,
    hudFromPage,
    hudFromPreset,
    hudIds,
    MAX_HUD_FILE_BYTES,
    MAX_HUDS,
    parseHuds,
    readHudPack,
    showsOnly,
    hudVisible,
    showText,
    withEditedHud,
    type Hud,
    type HudPreset,
    type HudWindowsState
  } from "./huds";
  import HudFace from "./HudFace.svelte";
  import HudEditor from "./HudEditor.svelte";
  import StreamCardPanel from "./StreamCardPanel.svelte";
  import type { StreamCardState } from "./streamCard";
  import { TEMPLATES } from "./templates";

  /**
   * The HUDS tab (PC only): the player's HUDs drawn as they show over the game, each shown or not,
   * duplicated, exported or deleted; + NEW HUD from a ready-made one, a cockpit page or a file;
   * MOVE HUDS to place their windows.
   */
  let {
    hudWindows,
    values,
    live,
    revision,
    fields,
    enumLabels,
    ondirty = () => {},
    cardData,
    streamCard
  }: {
    hudWindows: HudWindowsState;
    values: Record<string, unknown>;
    /** Values are arriving from the game. */
    live: boolean;
    /** Bumped when another window saved the HUDs: read them again. */
    revision: number;
    /** The telemetry fields seen so far, for VALUE SHOWN. */
    fields: { path: string; label: string; kind: "number" | "boolean" | "string" }[];
    enumLabels: Record<string, string>;
    /** The HUD editor holds unsaved changes. */
    ondirty?: (dirty: boolean) => void;
    /** What dashboard cards need besides the values (ship picture, missions, fuel estimate…). */
    cardData: CardData;
    /** The card for OBS; null until the app says. */
    streamCard: StreamCardState | null;
  } = $props();

  // Every card in this tab (previews and the editor) reads it through CardFace.
  setContext(CARD_DATA, {
    get data(): CardData {
      return cardData;
    }
  });

  let huds = $state.raw<Hud[]>([]);
  let busy = $state(false);
  let message = $state("");
  let tone = $state<"good" | "error">("good");
  let exported = $state(false);
  let menuFor = $state<string | null>(null);
  let deleting = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | undefined>();
  // FROM A PANEL: the cockpit's panels in use, the one and the page picked.
  let panels = $state.raw<CockpitPanel[] | null>(null);
  let picking = $state(false);
  let panelId = $state("");
  let pageIndex = $state(0);
  /** The HUD open in the editor, as it was when opened (the editor keeps its own copy). */
  let editing = $state.raw<Hud | null>(reopen);
  reopen = null;
  // Width of each preview's room, to scale the HUD drawn inside.
  let previewWidths = $state<Record<string, number>>({});

  const full = $derived(huds.length >= MAX_HUDS);
  const pickedPanel = $derived(panels?.find((panel) => panel.id === panelId) ?? null);
  // Each page's widgets a HUD can show, and the pages that have any.
  const pickedPages = $derived(
    pickedPanel ? pageLayout(pickedPanel.buttons, gridOf(pickedPanel)).map((page) => page.filter(({ button }) => showsOnly(button))) : []
  );
  const usablePages = $derived(pickedPages.map((page, index) => ({ index, count: page.length })).filter((page) => page.count > 0));

  function say(text: string, kind: "good" | "error" = "good") {
    message = text;
    tone = kind;
    exported = false;
  }

  async function call(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(
      path,
      body === undefined ? undefined : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function run(work: () => Promise<void>) {
    busy = true;
    try {
      await work();
    } catch (problem) {
      say(problem instanceof Error ? problem.message : String(problem), "error");
      huds = parseHuds(await call("/api/huds").catch(() => ({ huds })));
    } finally {
      busy = false;
    }
  }

  const save = (next: Hud[], done: string) =>
    run(async () => {
      huds = parseHuds(await call("/api/huds", { huds: next }));
      say(done);
    });

  function edit(hud: Hud) {
    menuFor = null;
    message = "";
    // The editor and MOVE HUDS do not mix: the windows let the mouse through again.
    if (hudWindows.moving) move(false);
    editing = hud;
  }

  /** DONE: the edited HUD into the list as the server has it now (another window may have changed it). */
  function saveEdit(hud: Hud) {
    void run(async () => {
      const current = parseHuds(await call("/api/huds"));
      huds = parseHuds(await call("/api/huds", { huds: withEditedHud(current, hud) }));
      editing = null;
      ondirty(false);
      say(`${hud.name} SAVED`);
    });
  }

  /** Add a HUD, then open it in the editor. */
  function addAndEdit(hud: Hud, done: string) {
    void save([...huds, hud], done).then(() => {
      const added = huds.find((item) => item.id === hud.id);
      if (added) edit(added);
    });
  }

  function show(hud: Hud, shown: boolean) {
    void run(async () => {
      huds = parseHuds(await call("/api/huds/shown", { id: hud.id, shown }));
      message = "";
    });
  }

  function addPreset(preset: HudPreset) {
    const taken = hudIds(huds);
    const make = (id: string) => {
      const template = TEMPLATES.find((item) => item.id === id);
      return template ? fromTemplate(template.widget, taken) : null;
    };
    const hud = hudFromPreset(preset, make, taken);
    addAndEdit(hud, `${hud.name} ADDED · DONE saves it, then tick it to show it over the game`);
  }

  function duplicate(hud: Hud) {
    menuFor = null;
    const copy = duplicateHud(hud, hudIds(huds));
    void save([...huds, copy], `${copy.name} ADDED`);
  }

  function remove(hud: Hud) {
    menuFor = null;
    deleting = null;
    void save(huds.filter((item) => item.id !== hud.id), `${hud.name} DELETED`);
  }

  function exportHud(hud: Hud) {
    menuFor = null;
    void run(async () => {
      const data = await call("/api/huds/export", { id: hud.id });
      say(`EXPORTED TO ${String(data.file)}`);
      exported = true;
    });
  }

  function showFile() {
    void run(async () => {
      await call("/api/huds/show", {});
    });
  }

  async function importFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_HUD_FILE_BYTES) {
      say("This file is too big to be a HUD.", "error");
      return;
    }
    const read = readHudPack(await file.text());
    if ("error" in read) {
      say(read.error, "error");
      return;
    }
    void run(async () => {
      const before = new Set(huds.map((hud) => hud.id));
      huds = parseHuds(await call("/api/huds/import", { pack: read.pack }));
      const added = huds.find((hud) => !before.has(hud.id));
      say(`${added?.name ?? "HUD"} IMPORTED · tick it to show it over the game`);
    });
  }

  async function startPicking() {
    picking = true;
    if (panels) return;
    await run(async () => {
      const data = await call("/api/controls");
      const list = (data.controls as { panels?: unknown } | undefined)?.panels;
      panels = Array.isArray(list) ? (list as CockpitPanel[]) : [];
      panelId = panels.find((panel) => panel.buttons.some(showsOnly))?.id ?? panels[0]?.id ?? "";
    });
  }

  // The first page with readings of the panel picked.
  $effect(() => {
    if (pickedPanel && !usablePages.some((page) => page.index === pageIndex)) pageIndex = usablePages[0]?.index ?? 0;
  });

  function addFromPage() {
    const panel = pickedPanel;
    const placed = pickedPages[pageIndex] ?? [];
    if (!panel || !placed.length) return;
    const name = usablePages.length > 1 ? `${panel.title} ${pageIndex + 1}` : panel.title;
    const hud = hudFromPage(name, placed, gridOf(panel), panel.theme, hudIds(huds));
    picking = false;
    addAndEdit(hud, `${hud.name} ADDED · ${hud.buttons.length} widgets from the cockpit`);
  }

  // --- The HUD key: hides and shows every HUD, even in game ---
  let capturing = $state(false);
  let keyHint = $state("");
  const heldModifiers = new Set<string>();

  function setOff(off: boolean) {
    void run(async () => {
      await call("/api/huds/off", { off });
    });
  }

  function setToggleKey(key: unknown) {
    capturing = false;
    void run(async () => {
      const data = await call("/api/huds/toggle-key", { key });
      if (typeof data.problem === "string") say(data.problem, "error");
      else say(key ? `HUD KEY SET · press ${keyText(data.key as never)} in game to hide or show the HUDs` : "HUD KEY REMOVED");
    });
  }

  function onKeydown(event: KeyboardEvent) {
    if (isModifierCode(event.code)) heldModifiers.add(event.code);
    if (!capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code === "Escape") {
      capturing = false;
      return;
    }
    const result = captureKey(event, heldModifiers);
    if (result.kind === "waiting") return;
    if (result.kind === "unsupported") {
      keyHint = `${event.code || "This key"} cannot be used. Try another key.`;
      return;
    }
    setToggleKey(result.key);
  }

  function move(on: boolean) {
    void run(async () => {
      await call("/api/huds/move", { on });
      message = "";
    });
  }

  // Saved in another window (the HUDS tab detached, or this one): read the list again.
  let seenRevision = -1;
  $effect(() => {
    if (revision === seenRevision) return;
    const first = seenRevision === -1;
    seenRevision = revision;
    if (!first) void call("/api/huds").then((data) => (huds = parseHuds(data))).catch(() => {});
  });

  /** A HUD drawn at its own size, scaled down to fit its card. */
  function previewScale(hud: Hud, width: number): number {
    return width > 0 ? Math.min(1, width / hud.width, 220 / hud.height) : 0;
  }

  /** The HUD's show condition in words, with the game's names for fields and values. */
  const conditionText = (hud: Hud) =>
    showText(hud.show, (field) => fields.find((item) => item.path === field)?.label ?? field.split(".").pop() ?? field, (value) => enumLabels[value] ?? value);

  const presetLabel = (preset: HudPreset) => (preset.id === "empty" ? "EMPTY" : preset.name.replace(/ HUD$/, ""));

  onMount(() => {
    void run(async () => {
      huds = parseHuds(await call("/api/huds"));
    });
    // Leaving the tab ends MOVE HUDS: the HUDs let the mouse through to the game again.
    return () => {
      reopen = editing;
      if (hudWindows.moving) void call("/api/huds/move", { on: false }).catch(() => {});
    };
  });
</script>

<!-- A click outside the ⋯ menu closes it. The path is read as it was when clicked: the menu's own
     buttons change as they are clicked (DELETE… becomes CONFIRM DELETE). -->
<svelte:window
  onkeydowncapture={onKeydown}
  onkeyupcapture={(event) => heldModifiers.delete(event.code)}
  onblur={() => heldModifiers.clear()}
  onclick={(event) => { if (menuFor && !event.composedPath().some((node) => node instanceof Element && node.classList.contains("hud-menu"))) { menuFor = null; deleting = null; } }} />

<div id="huds-panel" class="huds" role="tabpanel" aria-labelledby="huds-tab" tabindex="0">
  <header class="huds-heading">
    <div>
      <p>SEE-THROUGH WINDOWS OVER THE GAME · THE MOUSE GOES THROUGH</p>
      <h2>HUDS</h2>
    </div>
    <div class="row">
      {#if message}<span class={`message tone-${tone}`} role="status">{message}</span>{/if}
      {#if exported}<button class="button" disabled={busy} onclick={showFile}>SHOW FILE</button>{/if}
      <button
        class="button"
        class:accent-button={hudWindows.moving}
        aria-pressed={hudWindows.moving}
        disabled={busy || editing !== null || !hudWindows.available || (!hudWindows.moving && hudWindows.open.length === 0)}
        title={hudWindows.open.length ? "Drag the HUDs where you want them over the game" : "Show a HUD first"}
        onclick={() => move(!hudWindows.moving)}
      >{hudWindows.moving ? "✓ DONE MOVING" : "✥ MOVE HUDS"}</button>
      <button
        class="button"
        class:accent-button={hudWindows.off}
        aria-pressed={hudWindows.off}
        disabled={busy || !hudWindows.available}
        title={hudWindows.off ? "Every HUD is hidden for now: show them again" : "Hide every HUD for now (they come back at the next start)"}
        onclick={() => setOff(!hudWindows.off)}
      >{hudWindows.off ? "◌ HUDS OFF" : "◉ HUDS ON"}{#if hudWindows.toggleKey} <kbd>{keyText(hudWindows.toggleKey)}</kbd>{/if}</button>
    </div>
  </header>

  {#if hudWindows.available}
    <div class="key-row">
      <span class="key-label">HUD KEY</span>
      <strong class="keycap" class:listening={capturing}>{capturing ? "PRESS A KEY…" : hudWindows.toggleKey ? keyText(hudWindows.toggleKey) : "NONE"}</strong>
      {#if capturing}
        <button class="button" onclick={() => (capturing = false)}>CANCEL</button>
      {:else}
        <button class="button" disabled={busy} onclick={() => { capturing = true; keyHint = ""; }}>{hudWindows.toggleKey ? "CHANGE KEY" : "SET KEY"}</button>
        {#if hudWindows.toggleKey}<button class="button" disabled={busy} onclick={() => setToggleKey(null)}>CLEAR</button>{/if}
      {/if}
      <small class="hint">
        {#if capturing}{keyHint || "Press the key with Ctrl, Shift or Alt: a key alone would stop working in the game. Esc cancels."}
        {:else if hudWindows.toggleKeyProblem}<span class="problem">{hudWindows.toggleKeyProblem}</span>
        {:else}Hides and shows every HUD, even in game. Windows keeps this key for the app while it runs, so Star Citizen no longer gets it: pick one the game does not use, such as Ctrl + Shift + H.{/if}
      </small>
    </div>
  {/if}

  {#if hudWindows.moving}
    <p class="note moving-note">Drag each HUD where you want it on your screens, drag its corner to resize it, then <b>DONE MOVING</b>.</p>
  {/if}

  {#if editing}
    {#key editing.id}
      <HudEditor
        hud={editing}
        {values}
        {fields}
        {enumLabels}
        saving={busy}
        onsave={saveEdit}
        oncancel={() => {
          editing = null;
          ondirty(false);
        }}
        {ondirty}
      />
    {/key}
  {:else}
  {#if huds.length}
    <ul class="hud-cards">
      {#each huds as hud (hud.id)}
        {@const width = previewWidths[hud.id] ?? 0}
        {@const scale = previewScale(hud, width - 28)}
        <li class="hud-card" class:hidden-hud={!hud.shown}>
          <div class="hud-card-head">
            <label class="hud-shown">
              <input
                type="checkbox"
                checked={hud.shown}
                disabled={busy || !hudWindows.available}
                aria-label={`Show ${hud.name} over the game`}
                onchange={(event) => show(hud, event.currentTarget.checked)}
              />
              <span class="hud-name">{hud.name}</span>
              <small>{hud.shown ? (!hudWindows.open.includes(hud.id) ? "SHOWN" : hudVisible(hud.show, values) ? "OVER THE GAME" : "NOT NOW") : "HIDDEN"}</small>
            </label>
            <button class="button edit-button" disabled={busy} onclick={() => edit(hud)}>EDIT</button>
            <div class="hud-menu">
              <button
                class="icon-button"
                aria-label={`More for ${hud.name}`}
                aria-expanded={menuFor === hud.id}
                disabled={busy}
                onclick={() => { menuFor = menuFor === hud.id ? null : hud.id; deleting = null; }}
              >⋯</button>
              {#if menuFor === hud.id}
                <div class="menu" role="menu">
                  <button role="menuitem" disabled={full} onclick={() => duplicate(hud)}>DUPLICATE</button>
                  <button role="menuitem" disabled={!hud.buttons.length} onclick={() => exportHud(hud)}>EXPORT</button>
                  <button
                    role="menuitem"
                    class:danger={deleting === hud.id}
                    onclick={() => (deleting === hud.id ? remove(hud) : (deleting = hud.id))}
                  >{deleting === hud.id ? "CONFIRM DELETE" : "DELETE…"}</button>
                </div>
              {/if}
            </div>
          </div>
          <div class="preview-room" bind:clientWidth={previewWidths[hud.id]}>
            {#if scale > 0}
              <div class="preview-box" style={`width:${hud.width * scale}px;height:${hud.height * scale}px`}>
                <div class="preview" style={`width:${hud.width}px;height:${hud.height}px;transform:scale(${scale})`}>
                  {#if hud.buttons.length}
                    <HudFace {hud} {values} {live} tags={false} />
                  {:else}
                    <button class="empty-hud" onclick={() => edit(hud)}>EMPTY · EDIT TO ADD WIDGETS</button>
                  {/if}
                </div>
              </div>
            {/if}
          </div>
          <small class="hud-facts">{hud.buttons.length} {hud.buttons.length === 1 ? "widget" : "widgets"} · {hud.width} × {hud.height} px · {hud.background} background · {hud.opacity} %{conditionText(hud) ? ` · shows ${conditionText(hud)}` : ""}</small>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="note">No HUD yet: start one below.</p>
  {/if}

  <section class="new-section" aria-label="New HUD">
    <h3>+ NEW HUD{full ? ` · ${MAX_HUDS} AT MOST` : ""}</h3>
    <div class="row">
      {#each HUD_PRESETS.filter((preset) => preset.kind === "shape") as preset (preset.id)}
        <button class="button" disabled={busy || full} onclick={() => addPreset(preset)}>{presetLabel(preset)}</button>
      {/each}
      <button class="button" disabled={busy || full} aria-expanded={picking} onclick={() => void startPicking()}>FROM A PANEL…</button>
      <button class="button" disabled={busy || full} onclick={() => fileInput?.click()}>IMPORT FILE…</button>
      <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importFile} />
    </div>
    <div class="row">
      <span class="row-label">READY FOR</span>
      {#each HUD_PRESETS.filter((preset) => preset.kind === "activity") as preset (preset.id)}
        <button class="button" disabled={busy || full} title={preset.hint} onclick={() => addPreset(preset)}>{presetLabel(preset)}</button>
      {/each}
    </div>

    {#if picking && panels}
      <div class="pick">
        {#if panels.some((panel) => panel.buttons.some(showsOnly))}
          <label>
            <span>PANEL</span>
            <select bind:value={panelId}>
              {#each panels as panel (panel.id)}
                <option value={panel.id} disabled={!panel.buttons.some(showsOnly)}>{panel.title}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>PAGE</span>
            <select bind:value={pageIndex} disabled={usablePages.length < 2}>
              {#each usablePages as page (page.index)}
                <option value={page.index}>PAGE {page.index + 1} · {page.count} {page.count === 1 ? "reading" : "readings"}</option>
              {/each}
            </select>
          </label>
          <button class="button accent-button" disabled={busy || full || !usablePages.length} onclick={addFromPage}>ADD AS HUD</button>
        {:else}
          <p class="note">No cockpit page holds a screen, a card or a decoration: buttons stay on the cockpit.</p>
        {/if}
        <button class="button" onclick={() => (picking = false)}>CANCEL</button>
      </div>
      {#if panels.some((panel) => panel.buttons.some(showsOnly))}
        <p class="note">Only screens, dashboard cards and decorations come along: a HUD never presses a key.</p>
      {/if}
    {/if}
  </section>

  {#if streamCard}<StreamCardPanel state={streamCard} {values} data={cardData} />{/if}
  {/if}

  <p class="note">
    HUDs stay over the game only when Star Citizen's <b>Window Mode</b> is <b>Borderless</b>; in full
    screen the game covers them: put them on another screen instead.
    {#if !hudWindows.available}HUD windows open only in the desktop app.{/if}
  </p>
</div>

<style>
  .huds {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 14px;
    padding: 14px;
  }

  .huds-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 12px 16px;
    padding: 3px 1px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .huds-heading div:first-child {
    display: grid;
    gap: 5px;
  }

  .huds-heading p,
  .huds-heading h2,
  h3 {
    margin: 0;
  }

  .huds-heading p {
    color: var(--accent);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .huds-heading h2 {
    color: var(--text);
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  h3,
  .row-label {
    color: var(--muted);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.12em;
  }

  .row,
  .pick {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  .hud-cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hud-card {
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
    padding: 10px 12px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
  }

  .hud-card-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .key-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
  }

  .key-label {
    color: var(--muted);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .keycap {
    min-width: 70px;
    padding: 5px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
    text-align: center;
  }

  .keycap.listening {
    border-color: var(--accent);
    color: var(--warning);
  }

  .key-row .hint {
    flex: 1 1 320px;
    overflow: visible;
    color: var(--muted);
    font-size: 0.8rem;
    text-overflow: clip;
    white-space: normal;
  }

  .key-row .problem {
    color: var(--ink-error, var(--error));
  }

  .row kbd {
    padding: 1px 4px;
    border: 1px solid color-mix(in srgb, var(--text) 22%, transparent);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: inherit;
    font-size: 0.6rem;
  }

  .edit-button {
    min-height: 28px;
    padding: 0 12px;
  }

  .hud-shown {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-width: 0;
    cursor: pointer;
  }

  .hud-name {
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  .hud-shown small {
    color: var(--signal);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .hidden-hud .hud-name,
  .hidden-hud .hud-shown small {
    color: var(--muted);
  }

  /* A stand-in for the game behind: glass and see-through HUDs read as they will in play. */
  .preview-room {
    display: grid;
    place-items: center;
    min-height: 90px;
    padding: 14px;
    border-radius: calc(4px * var(--round));
    background:
      radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 55%),
      linear-gradient(160deg, color-mix(in srgb, var(--signal) 10%, var(--shade, #000)), color-mix(in srgb, var(--background) 80%, var(--shade, #000)));
    overflow: hidden;
  }

  .hidden-hud .preview-room {
    opacity: 0.6;
  }

  .preview-box {
    position: relative;
  }

  .preview {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: top left;
  }

  .empty-hud {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    box-sizing: border-box;
    border: 1px dashed var(--edge);
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
    font: 700 11px var(--font-mono);
    letter-spacing: 0.1em;
  }

  .hud-facts {
    color: var(--muted);
    font: 0.72rem var(--font-mono);
  }

  .hud-menu {
    position: relative;
  }

  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 5;
    display: grid;
    min-width: 170px;
    padding: 4px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel);
    box-shadow: 0 8px 24px rgb(0 0 0 / 40%);
  }

  .menu button {
    padding: 7px 10px;
    border: 0;
    border-radius: calc(3px * var(--round));
    background: transparent;
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
    text-align: left;
    cursor: pointer;
  }

  .menu button:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }

  .menu button:disabled {
    color: var(--muted);
    cursor: default;
  }

  .menu .danger {
    color: var(--error);
  }

  .new-section {
    display: grid;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--edge-soft);
  }

  .pick {
    align-items: end;
    padding: 10px;
    border: 1px dashed var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .pick label {
    display: grid;
    gap: 3px;
  }

  .pick label span {
    color: var(--muted);
    font: 700 0.66rem var(--font-mono);
    letter-spacing: 0.12em;
  }

  .pick select {
    min-height: 32px;
    padding: 4px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
  }

  .note {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
    line-height: 1.4;
  }

  .note b {
    color: var(--text);
  }

  .moving-note {
    padding: 8px 10px;
    border: 1px dashed var(--accent);
    border-radius: calc(4px * var(--round));
    color: var(--text);
  }

  .message {
    font: 600 0.72rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }
</style>
