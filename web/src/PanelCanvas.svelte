<script module lang="ts">
  /** LAYERS is a long list: folded until asked for, then as the player left it while the app runs. */
  let layersOpen = $state(false);
</script>

<script lang="ts">
  import CockpitWidget from "./CockpitWidget.svelte";
  import type { Back } from "./dashboards";
  import Backdrop from "./dashboards/Backdrop.svelte";
  import { worn } from "./mfd/worn.svelte";
  import Frame from "./skins/Frame.svelte";
  import { skinOf } from "./skins/skin";
  import {
    canPlace,
    cellsOn,
    draggedPos,
    dropPlace,
    findFreePlace,
    frozenPlaces,
    gridOf,
    GRIDS,
    MAX_PAGES,
    PANEL_SHOW,
    PANEL_SHOW_NAMES,
    PANEL_SHOW_TAGS,
    pageRule,
    withPageRule,
    type PanelShow,
    smallestSize,
    layerRows,
    moveLayer,
    snapPos,
    type SnapGuides,
    isDecor,
    pageLayout,
    regrid,
    type CockpitButton,
    type CockpitPanel,
    type GridName,
    type WidgetPos
  } from "./cockpit";

  /**
   * A panel's phone pages, to arrange by hand: drag a widget to move it, drag its corner to
   * resize it. Arrow keys move the focused widget; Shift + arrows resize it.
   */
  let {
    panel,
    values,
    format,
    selectedId,
    keyLabel,
    onselect,
    onmessage,
    onpage = () => {},
    incoming = null,
    ondrop = () => {},
    ontrash = () => {},
    ondelete = () => {},
    hud = null,
    smallest = null,
    placeDrop = null
  }: {
    panel: CockpitPanel;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    selectedId: string | null;
    keyLabel: (button: CockpitButton) => string;
    onselect: (buttonId: string) => void;
    /** Explains a change that could not be made. */
    onmessage: (text: string) => void;
    /** The page shown changed: the INSERT gallery adds to it. */
    onpage?: (page: number) => void;
    /** A template being dragged from the INSERT gallery: its name, size in 8×5 cells and widget. */
    incoming?: { name: string; size: { w: number; h: number }; button: CockpitButton } | null;
    /** The dragged template was dropped here, at this place. */
    ondrop?: (pos: WidgetPos) => void;
    /**
     * A widget is being dragged ("ready": the INSERT gallery, marked `data-trash`, may take it) or is
     * over the gallery ("over"); "off" when the drag ends.
     */
    ontrash?: (state: "off" | "ready" | "over") => void;
    /** A widget was dropped on the gallery: delete it. */
    ondelete?: (buttonId: string) => void;
    /**
     * A HUD (one page, 48×27, every widget placed): its window's shape and background, drawn over
     * a dark backdrop like the game; no pages, no grid choice, no automatic layout. `back`: a dashboard, and what is
     * behind its instruments.
     */
    hud?: { width: number; height: number; background: string; back?: Back } | null;
    /** The smallest a widget may be made by hand (default: the cockpit's, big enough to tap). */
    smallest?: ((button: CockpitButton) => { w: number; h: number }) | null;
    /**
     * Where a dragged template lands, for a pointer at `at` (in cells) and a wished size in cells of
     * this grid (default: dropPlace, centred, moved or shrunk a little).
     */
    placeDrop?: ((at: { x: number; y: number }, size: { w: number; h: number }, button: CockpitButton) => { pos: WidgetPos; valid: boolean }) | null;
  } = $props();

  const smallestOf = (button: CockpitButton) => (smallest ? smallest(button) : smallestSize(button, grid));

  type Drag = {
    id: string;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    origin: WidgetPos;
    pos: WidgetPos;
    valid: boolean;
    moved: boolean;
    /** Lines the drag snapped to (fine grid only). */
    guides: SnapGuides;
    /** Over the INSERT gallery: let go to delete it. */
    trash: boolean;
  };
  const NO_GUIDES: SnapGuides = { x: [], y: [] };

  const grid = $derived(gridOf(panel));
  /**
   * A HUD is laid out at its window's own size in CSS pixels (cards and text fit as they will over
   * the game), then zoomed to fill the room, at most 420 px tall (a dashboard, the window's size, 640).
   */
  let roomWidth = $state(0);
  const skin = $derived(skinOf(panel.theme));
  const hudZoom = $derived(hud && roomWidth > 30 ? Math.min((roomWidth - 28) / hud.width, (hud.back ? 640 : 420) / hud.height) : 1);
  /** 48×27: no gap between cells (it would eat the page), each widget keeps a thin margin instead. */
  const fine = $derived(grid.columns > 16);
  const pages = $derived(pageLayout(panel.buttons, grid));
  const placed = $derived(pages.flat());
  /** Pages opened with + PAGE that hold nothing yet. */
  let blankPages = $state(0);
  const pageCount = $derived(Math.min(MAX_PAGES, pages.length + blankPages));
  let page = $state(0);
  const shown = $derived(pages[page] ?? []);
  const anyPlaced = $derived(panel.buttons.some((button) => button.pos !== null && !isDecor(button) && !button.locked));
  /** The layers of the page shown, top first. */
  const layers = $derived(layerRows(shown));

  function shiftLayer(id: string, up: boolean) {
    panel.buttons = moveLayer(panel.buttons, id, up, shown);
  }

  function layerName(button: CockpitButton): string {
    return button.label || (button.decor ? button.decor.toUpperCase() : button.type.toUpperCase());
  }
  const selectedPlace = $derived(placed.find((item) => item.button.id === selectedId) ?? null);

  let canvas: HTMLDivElement | undefined = $state();
  let drag = $state<Drag | null>(null);

  // Stay on a page that exists (after AUTO LAYOUT, an undo, or a widget moved away).
  $effect(() => {
    if (page >= pageCount) page = Math.max(0, pageCount - 1);
  });

  $effect(() => onpage(page));

  // Show the page of a newly picked widget, once: the page tabs stay free afterwards.
  let followed: string | null = null;
  $effect(() => {
    const target = selectedPlace;
    if (!target || target.button.id === followed) return;
    followed = target.button.id;
    page = target.pos.page;
  });

  /** Smallest size of one widget here: a card keeps room for its zones. */
  function minOf(id: string) {
    const button = panel.buttons.find((item) => item.id === id);
    return button ? smallestOf(button) : undefined;
  }

  function area(pos: WidgetPos): string {
    return `grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`;
  }

  /** Give every widget its current place, so moving one leaves the others where they are. */
  function freeze() {
    const places = frozenPlaces(panel.buttons, grid);
    for (const button of panel.buttons) {
      const pos = places.get(button.id);
      if (pos) button.pos = pos;
    }
  }

  function place(id: string, pos: WidgetPos): boolean {
    if (!canPlace(placed, id, pos, grid)) return false;
    freeze();
    const button = panel.buttons.find((item) => item.id === id);
    if (button) button.pos = { ...pos };
    return true;
  }

  function start(event: PointerEvent, id: string, origin: WidgetPos, mode: "move" | "resize") {
    if (event.button !== 0) return;
    // A locked widget can be picked, never moved or resized.
    if (panel.buttons.find((item) => item.id === id)?.locked) {
      onselect(id);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    drag = { id, mode, startX: event.clientX, startY: event.clientY, origin, pos: origin, valid: true, moved: false, guides: NO_GUIDES, trash: false };
  }

  function move(event: PointerEvent) {
    if (!drag || !canvas) return;
    const dxPx = event.clientX - drag.startX;
    const dyPx = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 5) return;
    // Over the gallery on the left: drop it there to delete it.
    if (drag.mode === "move" && document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-trash]")) {
      drag = { ...drag, moved: true, trash: true, guides: NO_GUIDES };
      ontrash("over");
      return;
    }
    if (drag.mode === "move") ontrash("ready");
    const rect = canvas.getBoundingClientRect();
    const dx = Math.round(dxPx / (rect.width / grid.columns));
    const dy = Math.round(dyPx / (rect.height / grid.rows));
    const min = minOf(drag.id);
    const pos = draggedPos(drag.origin, dx, dy, drag.mode, grid, min);
    // On the fine grid, edges snap to the page and to other widgets; Alt turns snapping off.
    // A snap that would cover a widget or go below the smallest size is dropped.
    const snapped = event.altKey ? null : snapPos(pos, drag.mode, placed, drag.id, grid);
    const fits = (place: WidgetPos) =>
      canPlace(placed, drag!.id, place, grid) && place.w >= (min?.w ?? 1) && place.h >= (min?.h ?? 1);
    if (snapped && snapped.guides.x.length + snapped.guides.y.length > 0 && fits(snapped.pos)) {
      drag = { ...drag, moved: true, pos: snapped.pos, valid: true, guides: snapped.guides, trash: false };
    } else {
      drag = { ...drag, moved: true, pos, valid: canPlace(placed, drag.id, pos, grid), guides: NO_GUIDES, trash: false };
    }
  }

  function end() {
    if (!drag) return;
    const { id, moved, valid, pos, trash } = drag;
    drag = null;
    ontrash("off");
    if (trash) {
      ondelete(id);
      return;
    }
    onselect(id);
    if (moved && valid) place(id, pos);
  }

  function cancel() {
    drag = null;
    ontrash("off");
  }

  /** Where the template dragged from the gallery would land. */
  let dropping = $state<{ pos: WidgetPos; valid: boolean } | null>(null);
  $effect(() => {
    if (!incoming) dropping = null;
  });

  function dragOver(event: DragEvent) {
    if (!incoming || !canvas) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const at = {
      x: (event.clientX - rect.left) / (rect.width / grid.columns),
      y: (event.clientY - rect.top) / (rect.height / grid.rows)
    };
    const size = cellsOn(incoming.size, grid);
    const result = placeDrop
      ? placeDrop(at, size, incoming.button)
      : dropPlace(placed, at, size, smallestOf(incoming.button), grid, page, isDecor(incoming.button));
    if (event.dataTransfer) event.dataTransfer.dropEffect = result.valid ? "copy" : "none";
    dropping = result;
  }

  function dragLeave(event: DragEvent) {
    if (!canvas?.contains(event.relatedTarget as Node | null)) dropping = null;
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    const result = dropping;
    dropping = null;
    if (!incoming || !result) return;
    if (!result.valid) {
      onmessage(`No room for ${incoming.name} there: drop it on free cells.`);
      return;
    }
    // Read before placing: once placed, the page is no longer blank.
    if (result.pos.page >= pages.length) blankPages = Math.max(0, blankPages - 1);
    ondrop(result.pos);
  }

  function onKey(event: KeyboardEvent, id: string, origin: WidgetPos) {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    if (panel.buttons.find((item) => item.id === id)?.locked) {
      onmessage("This widget is locked: unlock it in LAYERS to move it.");
      return;
    }
    place(id, draggedPos(origin, step[0], step[1], event.shiftKey ? "resize" : "move", grid, minOf(id)));
  }

  /** Move the selected widget to another page, keeping its size when there is room. */
  function moveToPage(target: number) {
    if (!selectedPlace) return;
    const { button, pos } = selectedPlace;
    if (button.locked) {
      onmessage(`${button.label || "This widget"} is locked: unlock it in LAYERS to move it.`);
      return;
    }
    const free = findFreePlace(placed, button.id, target, pos.w, pos.h, grid, smallestOf(button), isDecor(button));
    if (!free) {
      onmessage(`Page ${target + 1} is full: make room there first.`);
      return;
    }
    // Read before placing: once placed, the page is no longer blank.
    const wasBlank = target >= pages.length;
    place(button.id, free);
    if (wasBlank) blankPages = Math.max(0, blankPages - 1);
    page = target;
  }

  function addPage() {
    if (pageCount >= MAX_PAGES) return;
    const next = pageCount; // the new page is the next index
    blankPages += 1;
    page = next;
  }

  function setGrid(to: GridName) {
    if (to === panel.grid) return;
    const places = regrid(panel.buttons, panel.grid, to);
    if (!places) {
      if (!window.confirm("Some buttons sit between the cells of the coarse grid. Place every button automatically and switch?")) return;
      for (const button of panel.buttons) button.pos = null;
    } else {
      for (const button of panel.buttons) button.pos = places.get(button.id) ?? null;
    }
    panel.grid = to;
  }

  function resetLayout() {
    // Decorations keep their place: placed automatically, a frame would take a widget's room.
    // Locked widgets keep their place too.
    for (const button of panel.buttons) if (!isDecor(button) && !button.locked) button.pos = null;
    blankPages = 0;
  }
</script>

<div class="layout-editor" class:hud-mode={hud}>
  {#if !hud}
  <div class="page-bar">
    <div class="pages" role="tablist" aria-label="Pages">
      {#each Array(pageCount) as _, index (index)}
        <button role="tab" aria-selected={index === page} class:active={index === page} onclick={() => (page = index)}>
          PAGE {index + 1}
          {#if (pages[index]?.length ?? 0) > 0}<small>{pages[index].length}</small>{/if}
          {#if pageRule(panel, index)}<em class="rule">{PANEL_SHOW_TAGS[pageRule(panel, index) as PanelShow]}</em>{/if}
        </button>
      {/each}
      <button class="add-page" disabled={pageCount >= MAX_PAGES} onclick={addPage} title={`Up to ${MAX_PAGES} pages`}>+ PAGE</button>
      <select
        class="show-select"
        value={pageRule(panel, page) ?? ""}
        onchange={(event) => (panel.pageShow = withPageRule(panel.pageShow, page, (event.currentTarget.value || null) as PanelShow | null))}
        aria-label={`Show page ${page + 1} when`}
        title="In play (AUTO on), the cockpit turns to this page by itself when this happens"
      >
        <option value="">PAGE {page + 1}: MANUAL</option>
        {#each PANEL_SHOW as rule (rule)}<option value={rule}>PAGE {page + 1}: {PANEL_SHOW_NAMES[rule]}</option>{/each}
      </select>
    </div>
    <div class="grid-choice" role="group" aria-label="Grid">
      <span>GRID</span>
      {#each Object.keys(GRIDS) as name (name)}
        <button class:active={panel.grid === name} onclick={() => setGrid(name as GridName)}>{name.replace("x", "×")}</button>
      {/each}
    </div>
  </div>
  {/if}

  <div class="phone" bind:clientWidth={roomWidth}>
    <div
      class={hud ? `screen hud-screen hud-background-${hud.background}` : "screen"}
      class:skinned={skin !== null}
      style={hud ? `${skin ? `${worn.look.vars};` : ""}width:${hud.width}px;height:${hud.height}px;zoom:${hudZoom}` : undefined}
    >
    {#if hud && skin && hud.background !== "none"}<Frame {skin} part="hud" solid={hud.background === "solid"} />{/if}
    {#if hud?.back}<Backdrop back={hud.back} {values} />{/if}
    <div
      class={`canvas theme-${panel.theme ?? "standard"}`}
      class:fine
      bind:this={canvas}
      role="group"
      ondragover={dragOver}
      ondragleave={dragLeave}
      ondrop={drop}
      style={`--columns:${grid.columns};--rows:${grid.rows}`}
      aria-label={`${panel.title}: page ${page + 1} layout`}
    >
      <!-- One slot per cell; the fine grid draws its lines as a background instead (1296 cells). -->
      {#if !fine}
        {#each Array(grid.columns * grid.rows) as _, index (index)}
          <i class="slot" style={`grid-area:${Math.floor(index / grid.columns) + 1} / ${(index % grid.columns) + 1}`}></i>
        {/each}
      {/if}

      {#each shown as { button, pos } (button.id)}
        <div
          class="cell"
          class:dragging={drag?.id === button.id}
          class:trashing={drag?.id === button.id && drag.trash}
          class:auto={button.pos === null}
          class:hidden-layer={button.hidden}
          class:locked={button.locked}
          style={area(pos)}
        >
          <CockpitWidget
            {button}
            theme={panel.theme}
            onHud={!!hud}
            {values}
            {format}
            editing={true}
            whole={panel.theme === "clear" || (!!hud && skin !== null)}
            selected={selectedId === button.id}
            keyLabel={keyLabel(button)}
            onpress={() => {}}
            onselect={() => {}}
          />
          <button
            class="grip"
            aria-label={`Move ${button.label}. Arrow keys move it, Shift + arrows resize it.`}
            onpointerdown={(event) => start(event, button.id, pos, "move")}
            onpointermove={move}
            onpointerup={end}
            onpointercancel={cancel}
            onkeydown={(event) => onKey(event, button.id, pos)}
            onfocus={() => onselect(button.id)}
          ></button>
          {#if button.locked}
            <svg class="lock-badge" viewBox="0 0 12 14" aria-hidden="true"><rect x="1" y="6" width="10" height="7" rx="1.5" /><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2" /></svg>
          {:else}
            <span
              class="corner"
              aria-hidden="true"
              onpointerdown={(event) => start(event, button.id, pos, "resize")}
              onpointermove={move}
              onpointerup={end}
              onpointercancel={cancel}
            ></span>
          {/if}
        </div>
      {/each}

      {#if drag?.moved && !drag.trash}
        <div class="ghost" class:invalid={!drag.valid} style={area(drag.pos)}></div>
        {#each drag.guides.x as line (`x${line}`)}
          <span class="guide across" style={`left:${(line / grid.columns) * 100}%`}></span>
        {/each}
        {#each drag.guides.y as line (`y${line}`)}
          <span class="guide down" style={`top:${(line / grid.rows) * 100}%`}></span>
        {/each}
      {/if}
      {#if dropping && incoming}
        <div class="drop-preview" class:invalid={!dropping.valid} style={area(dropping.pos)}>
          <span>{dropping.valid ? "DROP HERE" : "NO ROOM"}</span>
          <small>{incoming.name} · {dropping.pos.w}×{dropping.pos.h}</small>
        </div>
      {/if}
      {#if shown.length === 0 && !dropping}
        <p class="empty">{hud ? `${hud.back ? "Empty dashboard" : "Empty HUD"}. Click a widget in INSERT, or drag it here.` : `Empty page. Pick a button, then MOVE TO PAGE ${page + 1}.`}</p>
      {/if}
    </div>
    </div>
  </div>

  <div class="layout-tools">
    <small>
      {#if hud}
      Drag a widget to move it, drag its corner to resize it, drag it onto INSERT to delete it.
      {:else}
      Drag a button to move it, drag its corner to resize it, drag it onto INSERT to delete it. Dashed outlines are placed automatically.
      {/if}
      {#if fine}On this fine grid, edges snap to the page and to other widgets: hold Alt to place freely.{/if}
    </small>
    <div class="tool-buttons">
      {#if selectedPlace && pageCount > 1 && !hud}
        <label class="move-page">
          <span>MOVE TO</span>
          <select
            value={selectedPlace.pos.page}
            onchange={(event) => moveToPage(Number(event.currentTarget.value))}
            aria-label={`Move ${selectedPlace.button.label} to another page`}
          >
            {#each Array(pageCount) as _, index (index)}<option value={index}>PAGE {index + 1}</option>{/each}
          </select>
        </label>
      {/if}
      {#if !hud}
      <button class="button" disabled={!anyPlaced} onclick={resetLayout} title="Let every button be placed automatically again (locked ones stay)">AUTO LAYOUT</button>
      {/if}
    </div>
  </div>

  {#if shown.length > 0}
    <section class="layers" aria-label={`Layers of page ${page + 1}`}>
      <h4>
        <button aria-expanded={layersOpen} onclick={() => (layersOpen = !layersOpen)}>
          <span aria-hidden="true">{layersOpen ? "▾" : "▸"}</span>{hud ? "LAYERS" : `LAYERS · PAGE ${page + 1}`}<small>{shown.length} {shown.length === 1 ? "WIDGET" : "WIDGETS"} · ORDER, HIDE, LOCK</small>
        </button>
      </h4>
      {#if layersOpen}
      {#each [{ title: "WIDGETS", rows: layers.widgets }, { title: "DECORATIONS · UNDER THE WIDGETS", rows: layers.decorations }] as group (group.title)}
        {#if group.rows.length > 0}
          <span class="layer-group">{group.title}</span>
          <ol>
            {#each group.rows as button, index (button.id)}
              <li class:selected={selectedId === button.id} class:hidden-layer={button.hidden}>
                <button class="layer-name" onclick={() => onselect(button.id)} title="Pick this widget">
                  <small>{button.decor ?? button.type}</small>{layerName(button)}
                </button>
                <button class="layer-tool" aria-label={`Bring ${layerName(button)} forward`} title="Up a layer" disabled={index === 0}
                  onclick={() => shiftLayer(button.id, true)}>↑</button>
                <button class="layer-tool" aria-label={`Send ${layerName(button)} back`} title="Down a layer" disabled={index === group.rows.length - 1}
                  onclick={() => shiftLayer(button.id, false)}>↓</button>
                <button class="layer-tool toggle" class:on={button.hidden} aria-pressed={button.hidden}
                  title={button.hidden ? "Hidden: drawn only while editing. Click to show it." : "Hide it outside the editor"}
                  onclick={() => (button.hidden = !button.hidden)}>{button.hidden ? "HIDDEN" : "HIDE"}</button>
                <button class="layer-tool toggle" class:on={button.locked} aria-pressed={button.locked}
                  title={button.locked ? "Locked: it cannot be moved or resized. Click to unlock it." : "Lock its place and size"}
                  onclick={() => (button.locked = !button.locked)}>{button.locked ? "LOCKED" : "LOCK"}</button>
              </li>
            {/each}
          </ol>
        {/if}
      {/each}
      <small class="layers-hint">Widgets never overlap; order matters for decorations, where the upper one is drawn over the lower one.</small>
      {/if}
    </section>
  {/if}
</div>

<style>
  .layout-editor {
    display: grid;
    gap: 8px;
  }

  /* A phone held sideways. */
  .phone {
    padding: 10px 14px;
    border: 2px solid color-mix(in srgb, var(--panel-deep) 71%, var(--muted));
    border-radius: 18px;
    background: var(--background);
    box-shadow: inset 0 0 0 1px #000;
  }

  /* The height follows the width, like a phone screen. */
  .screen {
    position: relative;
    padding-top: calc(100% / var(--aspect, 2.2));
  }

  /* A HUD: its own shape, centred over a dark backdrop that stands for the game. */
  .hud-mode .phone {
    min-width: 0;
    overflow: hidden;
    border-radius: 8px;
    background:
      radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 60%),
      linear-gradient(160deg, color-mix(in srgb, var(--panel-deep) 55%, black), color-mix(in srgb, var(--panel-deep) 12%, black));
  }

  /* Same frame as HudFace: a 1 px border and 4 px of padding around the grid. */
  .hud-screen {
    box-sizing: border-box;
    margin: 0 auto;
    padding-top: 0;
    border: 1px solid transparent;
    border-radius: calc(6px * var(--round, 1));
  }

  .hud-screen .canvas {
    inset: 4px;
  }

  .hud-background-glass {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: color-mix(in srgb, var(--panel) 72%, transparent);
  }

  .hud-background-solid {
    border-color: var(--edge);
    background: var(--panel);
  }

  /* STARFIGHTER and FAST JET: Frame.svelte draws the glass, as in HudFace. */
  .hud-screen.skinned {
    border-color: transparent;
    background: none;
  }

  /* No background over the game: the window's edge is drawn only here. */
  .hud-background-none {
    outline: 1px dashed color-mix(in srgb, var(--muted) 45%, transparent);
  }

  .canvas {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    gap: 4px;
    /* Without this the content can stretch the rows past the phone shape. */
    overflow: hidden;
    touch-action: none;
  }

  .canvas.fine {
    gap: 0;
    background-image:
      linear-gradient(90deg, color-mix(in srgb, var(--text) 5%, transparent) 1px, transparent 1px),
      linear-gradient(180deg, color-mix(in srgb, var(--text) 5%, transparent) 1px, transparent 1px);
    background-size: calc(100% / var(--columns)) calc(100% / var(--rows));
  }

  .canvas.fine .cell,
  .canvas.fine .ghost {
    margin: 1px;
  }

  /* Hidden layers show faintly while editing; locked ones keep a lock and lose their resize corner. */
  .cell.hidden-layer > :global(.widget) {
    opacity: 0.3;
  }

  .lock-badge {
    position: absolute;
    top: 3px;
    right: 3px;
    z-index: 2;
    width: 11px;
    fill: var(--accent);
    stroke: var(--accent);
    stroke-width: 1.5;
    pointer-events: none;
  }

  .lock-badge path {
    fill: none;
  }

  .cell.locked .grip {
    cursor: pointer;
  }

  .layers {
    display: grid;
    gap: 5px;
    padding: 8px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--shade) 15%, transparent);
  }

  .layers-hint {
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.4;
  }

  .layers h4 {
    margin: 0;
    color: var(--accent);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .layers h4 button {
    display: flex;
    width: 100%;
    align-items: baseline;
    gap: 8px;
    padding: 2px 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-align: left;
    cursor: pointer;
  }

  .layers h4 small {
    margin-left: auto;
    color: var(--muted);
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .layer-group {
    color: var(--muted);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .layers ol {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .layers li {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(4px * var(--round));
  }

  .layers li.selected {
    border-color: var(--accent-bright);
  }

  .layers li.hidden-layer .layer-name {
    opacity: 0.5;
  }

  .layer-name {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    overflow: hidden;
    padding: 3px 4px;
    border: 0;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    font: 600 0.74rem var(--font-ui);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .layer-name small {
    min-width: 54px;
    color: var(--muted);
    font: 700 0.58rem var(--font-mono);
    text-transform: uppercase;
  }

  .layer-tool {
    min-width: 26px;
    min-height: 24px;
    padding: 0 6px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    cursor: pointer;
    font: 700 0.6rem var(--font-mono);
  }

  .layer-tool:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .layer-tool.toggle {
    min-width: 58px;
  }

  .layer-tool.on {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  /* Snap lines while dragging on the fine grid. */
  .guide {
    position: absolute;
    z-index: 3;
    background: var(--signal);
    box-shadow: 0 0 4px var(--signal);
    pointer-events: none;
  }

  .guide.across {
    top: 0;
    bottom: 0;
    width: 1px;
  }

  .guide.down {
    left: 0;
    right: 0;
    height: 1px;
  }

  .slot {
    border: 1px dashed color-mix(in srgb, var(--text) 5%, transparent);
    border-radius: calc(4px * var(--round));
  }

  .cell {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .cell > :global(.widget) {
    pointer-events: none;
  }

  .cell.auto > :global(.widget) {
    opacity: 0.8;
  }

  .cell:not(.auto) > :global(.widget) {
    border-style: solid;
  }

  .cell.dragging > :global(.widget) {
    opacity: 0.45;
  }

  .grip {
    position: absolute;
    inset: 0;
    border: 0;
    background: transparent;
    cursor: grab;
    touch-action: none;
  }

  .grip:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: calc(8px * var(--round));
  }

  .cell.dragging .grip {
    cursor: grabbing;
  }

  .corner {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 18px;
    height: 18px;
    border-right: 3px solid var(--accent);
    border-bottom: 3px solid var(--accent);
    border-bottom-right-radius: 8px;
    cursor: nwse-resize;
    touch-action: none;
  }

  .ghost {
    z-index: 2;
    border: 2px solid var(--signal);
    border-radius: calc(8px * var(--round));
    background: color-mix(in srgb, var(--signal) 13%, transparent);
    pointer-events: none;
  }

  /* Where a template dragged from the gallery would land. */
  .drop-preview {
    z-index: 3;
    display: grid;
    place-content: center;
    gap: 2px;
    min-width: 0;
    overflow: hidden;
    border: 2px dashed var(--accent);
    border-radius: calc(8px * var(--round));
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    color: var(--accent);
    font-weight: 700;
    font-size: 0.78rem;
    text-align: center;
    pointer-events: none;
  }

  .drop-preview small {
    font-size: 0.68rem;
    opacity: 0.85;
    white-space: nowrap;
  }

  .drop-preview.invalid {
    border-color: var(--error);
    background: color-mix(in srgb, var(--error) 13%, transparent);
    color: var(--error);
  }

  /* Over the gallery: about to be deleted. */
  .cell.trashing {
    opacity: 0.3;
  }

  .ghost.invalid {
    border-color: var(--error);
    background: color-mix(in srgb, var(--error) 13%, transparent);
  }

  .layout-tools {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 10px;
  }

  .layout-tools small {
    color: var(--muted);
    font-size: 0.78rem;
  }

  .tool-buttons {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 8px;
  }

  .move-page {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .move-page span,
  .grid-choice span {
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .page-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .pages,
  .grid-choice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }

  .pages button,
  .grid-choice button {
    min-height: 26px;
    padding: 0 9px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .pages button.active,
  .grid-choice button.active {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
    color: var(--accent-bright);
  }

  .pages small {
    margin-left: 4px;
    color: var(--muted);
  }

  .pages .rule {
    margin-left: 5px;
    color: var(--accent);
    font-style: normal;
  }

  .show-select {
    min-height: 26px;
    margin-left: 6px;
    padding: 0 6px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel-raised));
    color: var(--accent-bright);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .pages .add-page {
    border-style: dashed;
    color: var(--accent);
  }

  .pages button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
    pointer-events: none;
  }
</style>
