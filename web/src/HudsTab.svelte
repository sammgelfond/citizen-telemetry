<script lang="ts" module>
  /** The HUD being edited when the tab closed: it opens again in the editor, changes kept. */
  let reopen: Hud | null = null;
</script>

<script lang="ts">
  import { onMount, setContext, untrack } from "svelte";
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
    hudSpot,
    hudVisible,
    newHudPlace,
    parseScreens,
    showText,
    withEditedHud,
    type Hud,
    type HudPreset,
    type Screen,
    type HudWindowsState
  } from "./huds";
  import HudFace from "./HudFace.svelte";
  import HudEditor from "./HudEditor.svelte";
  import HudPicture from "./HudPicture.svelte";
  import type { PanelShelf, What } from "./gallery";
  import type { AccountStatus } from "./account";
  import GalleryView from "./GalleryView.svelte";
  import StreamCardPanel from "./StreamCardPanel.svelte";
  import TitleFace from "./TitleFace.svelte";
  import { titlePicture } from "./titlePicture";
  import { placeSort, placeTitle, shipTitle, type Title, type TitleChoices } from "./titles";
  import TitlesPanel from "./TitlesPanel.svelte";
  import type { StreamCardState } from "./streamCard";
  import { TEMPLATES } from "./templates";

  /**
   * The HUDS tab (PC only): the player's screen with its HUDs where they are, their list (shown or
   * not, edited, duplicated, exported, deleted), and ADD A HUD: a ready-made one from its picture,
   * a cockpit page or a file. MOVE HUDS places their windows.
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
    streamCard,
    titles,
    ontitles,
    soundsOn,
    see = null,
    format,
    cockpit = null,
    account = null,
    oncloudsave = null,
    cansee = () => true,
    ongallery = null,
    onsee = () => {}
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
    titles: TitleChoices;
    ontitles: (next: TitleChoices) => void;
    /** ALERTS & SOUNDS → SOUNDS ON. */
    soundsOn: boolean;
    /** The HUD to show at first: just added from the GALLERY. */
    see?: string | null;
    format: (value: unknown) => string;
    /** The cockpit's panels for the GALLERY; null: this app does not have it. */
    cockpit?: PanelShelf | null;
    /** For the GALLERY: the state's `account`, and how SETTINGS → CLOUD SAVE opens. */
    account?: AccountStatus | null;
    oncloudsave?: (() => void) | null;
    /** GALLERY: whether this window can show what was just added, and does it for what is in another tab. */
    cansee?: (what: What) => boolean;
    /** Opens the GALLERY's own tab; null, in a window without it: in place of the HUDs. */
    ongallery?: ((what: What, back: string) => void) | null;
    onsee?: (what: What, id: string) => void;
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
  /** The HUD picked, in the list and on the screen's picture. */
  let pickedId = $state<string | null>(untrack(() => see));
  /** The GALLERY, in place of the tab. */
  let gallery = $state(false);
  let screens = $state.raw<Screen[]>(parseScreens(null));
  /** The screen the player asked to see; null: the one with the HUD picked, or with the first one shown. */
  let screenAsked = $state<number | null>(null);
  let stageWidth = $state(0);

  const spots = $derived(new Map(huds.map((hud) => [hud.id, hudSpot(hud, screens)])));
  const picked = $derived(huds.find((hud) => hud.id === pickedId) ?? null);
  const screenShown = $derived.by(() => {
    const first = picked ?? huds.find((hud) => hud.shown);
    const wanted = screenAsked ?? (first ? spots.get(first.id)?.screen : 0) ?? 0;
    return wanted < screens.length ? wanted : 0;
  });
  const screen = $derived(screens[screenShown]);
  /** What the picture draws: the HUDs over the game now, and the one picked even when it is not. */
  const onStage = $derived(
    huds.filter((hud) => spots.get(hud.id)?.screen === screenShown && (hud.id === pickedId || (hud.shown && (hudWindows.moving || hudVisible(hud.show, values)))))
  );
  const over = (hud: Hud) => hud.shown && !hudWindows.off && hudVisible(hud.show, values);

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
      // Never placed yet: it opens where no other one is.
      const place = shown && hud.x === null && hud.y === null ? newHudPlace(hud, huds.filter((item) => item.shown && item.id !== hud.id), screens) : null;
      huds = parseHuds(await call("/api/huds/shown", { id: hud.id, shown, ...(place ?? {}) }));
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
    if (!hud.buttons.length) {
      addAndEdit(hud, `${hud.name} ADDED · add widgets, then DONE`);
      return;
    }
    // Ready-made: over the game at once, where no other one is.
    const place = newHudPlace(hud, huds.filter((item) => item.shown), screens);
    const placed = { ...hud, shown: hudWindows.available, ...(place ?? {}) };
    void save([...huds, placed], `${hud.name} ADDED · MOVE HUDS puts it where you want`).then(() => pick(hud.id));
  }

  function pick(id: string) {
    pickedId = id;
    screenAsked = null;
  }

  function openGallery() {
    // As for the editor: the windows let the mouse through again.
    if (hudWindows.moving) move(false);
    if (ongallery) return ongallery("hud", "MY HUDS");
    message = "";
    gallery = true;
  }

  function closeGallery() {
    gallery = false;
    void run(async () => {
      huds = parseHuds(await call("/api/huds"));
    });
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

  // --- TITLES: where the player is and what they fly are the examples ---
  const exampleTrail = $derived(!cardData.here.jump && (cardData.here.place?.length ?? 0) > 1 ? cardData.here.place!.map((step) => step.replace(/^Near /, "")) : ["Stanton", "Crusader", "Orison"]);
  const examplePlace = $derived.by((): Title => {
    const title = placeTitle(exampleTrail, placeSort(exampleTrail[exampleTrail.length - 1], exampleTrail[0]), values);
    return { ...title, law: title.law ?? "Crusader Industries" };
  });
  const exampleShip = $derived.by((): Title => {
    const flown = shipTitle({ values, names: cardData.itemNames, specs: cardData.shipSpecs });
    const title = flown ?? { kind: "ship", name: "Cutlass Black", around: ["Drake", "Medium Freight"], low: [], law: null, picture: "DRAK_Cutlass_Black" };
    return title.low.length ? title : { ...title, low: ["Hydrogen 22 %"] };
  });
  const exampleReward: Title = { kind: "mission", name: "+45,000 aUEC", around: ["Clear the Board"], low: ["4 MG Scrip"], law: null, picture: null };
  let placePicture = $state<string | null>(null);
  $effect(() => {
    const { picture } = examplePlace;
    if (!titles.enabled) return;
    let gone = false;
    void titlePicture({ kind: "place", picture }, true, 0).then((url) => gone || (placePicture = url), () => undefined);
    return () => (gone = true);
  });
  /** The title on the picture of the screen, for as long as it would be over the game. */
  let seen = $state.raw<{ title: Title; choices: TitleChoices; picture: string | null; number: number } | null>(null);
  let seenOver: ReturnType<typeof setTimeout> | undefined;

  async function seeTitle(title: Title, choices: TitleChoices) {
    clearTimeout(seenOver);
    const number = (seen?.number ?? 0) + 1;
    const picture = title.kind === "place" ? placePicture : choices.style === "picture" ? await titlePicture(title, cardData.shipImages, cardData.shipImagesCleared).catch(() => null) : null;
    seen = { title, choices, picture, number };
    clearTimeout(seenOver);
    seenOver = setTimeout(() => (seen = null), choices.stay * 1000 + 1000);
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

  async function readScreens() {
    screens = parseScreens(await call("/api/huds/screens").catch(() => null));
  }

  // MOVE HUDS ended, here or in another window: read where they were left.
  let wasMoving = false;
  $effect(() => {
    const ended = wasMoving && !hudWindows.moving;
    wasMoving = hudWindows.moving;
    if (!ended) return;
    void readScreens();
    void call("/api/huds").then((data) => (huds = parseHuds(data))).catch(() => {});
  });

  /** The HUD's show condition in words, with the game's names for fields and values. */
  const conditionText = (hud: Hud) =>
    showText(hud.show, (field) => fields.find((item) => item.path === field)?.label ?? field.split(".").pop() ?? field, (value) => enumLabels[value] ?? value);

  const presetLabel = (preset: HudPreset) => preset.name.replace(/ HUD$/, "");
  const [EMPTY] = HUD_PRESETS.filter((preset) => preset.kind === "shape");
  const READY = HUD_PRESETS.filter((preset) => preset.kind === "activity");
  const SHOWS: Record<string, string> = { quantum: "Shows during a jump", landing: "Shows when the gear is down" };
  /** On the empty screen: a first HUD in one click, without looking for the gallery. */
  const STARTERS = ["flight", "combat", "landing"];
  const starters = $derived(READY.filter((preset) => STARTERS.includes(preset.id) && !huds.some((hud) => hud.name === preset.name)));
  const presetShows = (preset: HudPreset) => SHOWS[preset.id] ?? (preset.show ? `Shows ${showText(preset.show)}` : "Always shows");
  /** The hint without its last sentence, which says when it shows. */
  const presetText = (preset: HudPreset) => (preset.hint ?? "").replace(/ [^.]*shown?s?\b[^.]*\.$/i, "");

  onMount(() => {
    void readScreens();
    void run(async () => {
      huds = parseHuds(await call("/api/huds"));
    });
    // Leaving the tab ends MOVE HUDS: the HUDs let the mouse through to the game again.
    return () => {
      clearTimeout(seenOver);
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

{#snippet settings()}
  <div class="settings">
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
        {:else}Hides or shows every HUD, even in game. Star Citizen no longer gets this key: pick one it does not use, such as Ctrl + Shift + H.{/if}
      </small>
    </div>
    <p class="note">
      HUDs stay over the game only when Star Citizen's <b>Window Mode</b> is <b>Borderless</b>: in full screen, the game
      covers them. You can also put them on another screen.
    </p>
  </div>
{/snippet}

<div id="huds-panel" class="huds" role="tabpanel" aria-labelledby="huds-tab" tabindex="0">
  {#if gallery && cockpit}
  <GalleryView
    first="hud"
    {cockpit}
    {account}
    {oncloudsave}
    hudsAvailable={hudWindows.available}
    here={cardData.here}
    {format}
    {fields}
    {enumLabels}
    back="MY HUDS"
    {cansee}
    onsee={(what, id) => {
      if (what !== "theme") closeGallery();
      if (what === "hud") pick(id);
      else onsee(what, id);
    }}
    onclose={closeGallery}
  />
  {:else}
  <header class="huds-heading">
    <div>
      <p>SMALL WINDOWS OVER THE GAME · THE MOUSE GOES THROUGH</p>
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
  <div class="top">
    <section class="card" aria-label="Your screen">
      <header class="strip">
        <h3>YOUR SCREEN</h3>
        {#if screens.length > 1}
          <div class="screens" role="group" aria-label="Screen">
            {#each screens as one, index (index)}
              <button class:active={index === screenShown} aria-pressed={index === screenShown} title={`${one.width} × ${one.height}`} onclick={() => (screenAsked = index)}>{one.primary ? "MAIN" : `SCREEN ${index + 1}`}</button>
            {/each}
          </div>
        {/if}
        <small>{hudWindows.moving ? "follows when you are done moving" : "click a HUD to pick it"}</small>
      </header>
      <div class="scene hud-scene stage" class:all-off={hudWindows.off} style={`aspect-ratio:${screen.width} / ${screen.height};max-width:calc(560px * ${screen.width / screen.height})`} bind:clientWidth={stageWidth}>
        {#each onStage as hud (hud.id)}
          {@const spot = spots.get(hud.id)}
          {#if spot && stageWidth}
            {@const scale = stageWidth / screen.width}
            <button
              class="placed"
              class:picked={hud.id === pickedId}
              class:not-now={!over(hud)}
              aria-label={`Pick ${hud.name}`}
              aria-pressed={hud.id === pickedId}
              style={`left:${spot.x * scale}px;top:${spot.y * scale}px;width:${spot.width * scale}px;height:${spot.height * scale}px`}
              onclick={() => pick(hud.id)}
            >
              <span class="drawing" style={`width:${hud.width}px;height:${hud.height}px;transform:scale(${scale * screen.scale})`} inert>
                {#if hud.buttons.length}<HudFace {hud} {values} {live} tags={false} />{:else}<span class="empty-hud">EMPTY</span>{/if}
              </span>
            </button>
          {/if}
        {:else}
          {#if seen}
            <!-- The title being looked at has the screen to itself. -->
          {:else if huds.some((hud) => hud.shown) || full || !starters.length}
            <p>{huds.some((hud) => hud.shown) ? "No HUD here right now." : "Every HUD is hidden: switch one on in the list."}</p>
          {:else}
            <div class="starters">
              <p>{huds.length ? "Every HUD is hidden: switch one on in the list, or add one." : "No HUD yet: add one."}</p>
              {#each starters as preset (preset.id)}
                <button disabled={busy} aria-label={`Add the ${preset.name}`} onclick={() => addPreset(preset)}>
                  <HudPicture {preset} here={cardData.here} />
                  <strong>+ {presetLabel(preset)}</strong>
                </button>
              {/each}
            </div>
          {/if}
        {/each}
        {#if seen}{#key seen.number}<div class="over"><TitleFace title={seen.title} choices={seen.choices} picture={seen.picture} /></div>{/key}{/if}
      </div>
    </section>

    <div class="side">
    <section class="card" aria-label="My HUDs">
      <header class="strip"><h3>MY HUDS</h3><small>{huds.length} of {MAX_HUDS}</small></header>
      <ul>
        {#each huds as hud (hud.id)}
          <li class:picked={hud.id === pickedId} class:hidden-hud={!hud.shown}>
            <input
              class="switch"
              type="checkbox"
              role="switch"
              checked={hud.shown}
              disabled={busy || !hudWindows.available}
              aria-label={`Show ${hud.name} over the game`}
              onchange={(event) => show(hud, event.currentTarget.checked)}
            />
            <button class="who" title={`${hud.buttons.length} ${hud.buttons.length === 1 ? "widget" : "widgets"} · ${hud.width} × ${hud.height} px`} onclick={() => pick(hud.id)}>
              <strong>{hud.name}</strong>
              <span>{conditionText(hud) ? conditionText(hud) : "always"}{#if hud.shown}{" · "}<i class:now={over(hud) && hudWindows.open.includes(hud.id)}>{hudWindows.off ? "HUDS OFF" : !hudWindows.open.includes(hud.id) ? "SHOWN" : over(hud) ? "OVER THE GAME" : "NOT NOW"}</i>{/if}</span>
            </button>
            <button class="button edit-button" disabled={busy} onclick={() => edit(hud)}>EDIT</button>
            <div class="hud-menu">
              <button
                class="icon-button dots"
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
          </li>
        {/each}
      </ul>
      {#if hudWindows.available}{@render settings()}{:else}<p class="note settings">HUD windows open only in the desktop app.</p>{/if}
    </section>
    <TitlesPanel choices={titles} available={hudWindows.available} place={examplePlace} ship={exampleShip} reward={exampleReward} picture={placePicture} {soundsOn} onchange={ontitles} onsee={(title, choices) => void seeTitle(title, choices)} />
    </div>
  </div>

  <section class="new-section" aria-label="Add a HUD">
    <div class="row new-heading">
      <h3>ADD A HUD</h3>
      <small>{full ? `${MAX_HUDS} at most: delete one first.` : "Pictures with made-up values. Everything can be changed afterwards."}</small>
      <button class="button" disabled={busy || full} onclick={() => addPreset(EMPTY)}>EMPTY</button>
      <button class="button" disabled={busy || full} aria-expanded={picking} onclick={() => void startPicking()}>FROM A COCKPIT PAGE…</button>
      <button class="button" disabled={busy || full} onclick={() => fileInput?.click()}>IMPORT FILE…</button>
      {#if cockpit}<button class="button accent-button" disabled={busy} title="HUDs made by other players, and where to share yours" onclick={openGallery}>GALLERY · MADE BY PLAYERS</button>{/if}
      <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importFile} />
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

    <ul class="gallery">
      {#each READY as preset (preset.id)}
        <li class="card">
          <div class="scene hud-scene"><HudPicture {preset} here={cardData.here} /></div>
          <div class="about">
            <strong>{presetLabel(preset)}</strong>
            <button class="button add" aria-label={`Add the ${preset.name}`} disabled={busy || full} onclick={() => addPreset(preset)}>+ ADD</button>
            <p>{presetText(preset)}</p>
            <em>{presetShows(preset)}</em>
          </div>
        </li>
      {/each}
    </ul>
  </section>

  {#if streamCard}<StreamCardPanel state={streamCard} {values} data={cardData} />{/if}
  {/if}
  {/if}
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
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .huds-heading h2 {
    color: var(--text);
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  h3 {
    color: var(--accent);
    font: var(--display-weight) 0.82rem var(--font-display);
    letter-spacing: 0.1em;
  }

  /* The screen beside the list; under it on a narrow window. */
  .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(340px, 27rem);
    align-items: start;
    gap: 14px;
  }

  @media (max-width: 1050px) {
    .top {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .side {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .over {
    position: absolute;
    z-index: 2;
    inset: 0;
    container-type: size;
    pointer-events: none;
  }

  .card {
    min-width: 0;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
  }

  .strip {
    display: flex;
    align-items: center;
    gap: 6px 12px;
    min-height: 34px;
    padding: 4px 12px;
    border-bottom: 1px solid var(--edge);
    border-radius: calc(5px * var(--round)) calc(5px * var(--round)) 0 0;
    background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 5%, var(--panel-raised)), var(--panel));
  }

  .strip small,
  .new-heading small {
    color: var(--muted);
    font: 0.7rem var(--font-ui);
  }

  .strip small {
    margin-left: auto;
  }

  .screens {
    display: flex;
    gap: 4px;
  }

  .screens button {
    padding: 4px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.62rem var(--font-mono);
  }

  .screens button.active {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  /* A stand-in for the game behind, the same in every theme: the HUDs read as they will in play. */
  .stage {
    position: relative;
    width: 100%;
    margin: 0 auto;
    overflow: hidden;
  }

  /* In sight while a title is chosen further down. */
  .top > .card:first-child {
    position: sticky;
    top: calc(var(--bar, 0px) + 8px);
  }

  @media (max-width: 1050px) {
    .top > .card:first-child {
      position: static;
    }
  }

  .top > .card:first-child .stage {
    border-radius: 0 0 calc(5px * var(--round)) calc(5px * var(--round));
  }

  .stage > p {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    color: #d9d5ca;
    font-size: 0.9rem;
  }

  .starters {
    position: absolute;
    inset: 0;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    justify-content: center;
    gap: 12px;
    padding: 14px;
  }

  .starters p {
    flex: 1 0 100%;
    margin: 0;
    color: #d9d5ca;
    font-size: 0.9rem;
    text-align: center;
  }

  .starters button {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    flex: 0 1 260px;
    padding: 0 0 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: calc(6px * var(--round));
    background: #0008;
    color: var(--accent-bright);
    font: 700 0.8rem var(--font-ui);
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .starters button:hover:not(:disabled) {
    border-color: var(--accent-bright);
  }

  .placed {
    position: absolute;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    text-align: left;
  }

  .placed:is(:hover, :focus-visible) {
    outline: 1px solid var(--accent);
    outline-offset: 3px;
  }

  .placed.picked {
    z-index: 1;
    outline: 2px dashed var(--accent);
    outline-offset: 4px;
  }

  .placed.not-now,
  .all-off .placed {
    opacity: 0.45;
  }

  .drawing {
    display: block;
    transform-origin: top left;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .top li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .top li.picked {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    box-shadow: inset 3px 0 var(--accent);
  }

  .switch {
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: 10px;
    appearance: none;
    background: var(--panel-deep);
    cursor: pointer;
  }

  .switch::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--muted);
    content: "";
  }

  .switch:checked {
    border-color: var(--ink-good-edge);
    background: color-mix(in srgb, var(--signal) 20%, transparent);
  }

  .switch:checked::after {
    left: 19px;
    background: var(--signal);
  }

  .switch:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .who {
    display: grid;
    gap: 3px;
    min-width: 0;
    padding: 2px 0;
    border: 0;
    background: none;
    cursor: pointer;
    text-align: left;
  }

  .who strong {
    overflow: hidden;
    font: 700 0.9rem var(--font-ui);
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .who span {
    color: var(--muted);
    font: 0.74rem var(--font-ui);
  }

  .who span::first-letter {
    text-transform: uppercase;
  }

  .who i {
    font-style: normal;
    white-space: nowrap;
  }

  .who i.now {
    color: var(--signal);
  }

  .hidden-hud .who strong {
    color: var(--muted);
  }

  .dots {
    min-height: 28px;
    padding: 0 8px;
    font-size: 0.8rem;
  }

  .settings {
    display: grid;
    gap: 10px;
    padding: 12px;
  }

  .new-heading h3 {
    font-size: 0.9rem;
  }

  .new-heading small {
    margin-right: auto;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
    gap: 12px;
  }

  .gallery .scene {
    border-radius: calc(5px * var(--round)) calc(5px * var(--round)) 0 0;
  }

  .about {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 8px;
    padding: 9px 12px 12px;
    border-top: 1px solid var(--edge);
  }

  .about strong {
    font: 700 0.92rem var(--font-ui);
    letter-spacing: 0.05em;
  }

  .about p,
  .about em {
    grid-column: 1 / -1;
    margin: 0;
  }

  .about p {
    min-height: 2.5em;
    color: color-mix(in srgb, var(--text) 78%, var(--muted));
    font-size: 0.79rem;
    line-height: 1.25;
  }

  .about em {
    color: var(--signal);
    font: 0.7rem var(--font-mono);
  }

  .add:not(:disabled) {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--edge));
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    color: var(--accent-bright);
  }

  .row,
  .pick {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  .key-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
  }

  .key-label {
    flex: 1 1 auto;
    color: var(--muted);
    font: 700 0.66rem var(--font-mono);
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
    flex: 1 1 100%;
    padding: 0;
    overflow: visible;
    color: var(--muted);
    font: 0.8rem/1.4 var(--font-ui);
    letter-spacing: 0;
    text-overflow: clip;
    white-space: normal;
  }

  .key-row .problem {
    color: var(--ink-error, var(--error));
  }

  .row kbd {
    margin-left: 0.6em;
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
    font-size: 0.8rem;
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
