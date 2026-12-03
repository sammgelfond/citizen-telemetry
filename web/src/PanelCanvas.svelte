<script lang="ts">
  import CockpitWidget from "./CockpitWidget.svelte";
  import {
    canPlace,
    draggedPos,
    findFreePlace,
    frozenPlaces,
    gridOf,
    GRIDS,
    MAX_PAGES,
    smallestSize,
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
    onmessage
  }: {
    panel: CockpitPanel;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    selectedId: string | null;
    keyLabel: (button: CockpitButton) => string;
    onselect: (buttonId: string) => void;
    /** Explains a change that could not be made. */
    onmessage: (text: string) => void;
  } = $props();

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
  };
  const NO_GUIDES: SnapGuides = { x: [], y: [] };

  const grid = $derived(gridOf(panel));
  /** 48×27: no gap between cells (it would eat the page), each widget keeps a thin margin instead. */
  const fine = $derived(grid.columns > 16);
  const pages = $derived(pageLayout(panel.buttons, grid));
  const placed = $derived(pages.flat());
  /** Pages opened with + PAGE that hold nothing yet. */
  let blankPages = $state(0);
  const pageCount = $derived(Math.min(MAX_PAGES, pages.length + blankPages));
  let page = $state(0);
  const shown = $derived(pages[page] ?? []);
  const anyPlaced = $derived(panel.buttons.some((button) => button.pos !== null && !isDecor(button)));
  const selectedPlace = $derived(placed.find((item) => item.button.id === selectedId) ?? null);

  let canvas: HTMLDivElement | undefined = $state();
  let drag = $state<Drag | null>(null);

  // Stay on a page that exists (after AUTO LAYOUT, an undo, or a widget moved away).
  $effect(() => {
    if (page >= pageCount) page = Math.max(0, pageCount - 1);
  });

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
    return button ? smallestSize(button, grid) : undefined;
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
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    drag = { id, mode, startX: event.clientX, startY: event.clientY, origin, pos: origin, valid: true, moved: false, guides: NO_GUIDES };
  }

  function move(event: PointerEvent) {
    if (!drag || !canvas) return;
    const dxPx = event.clientX - drag.startX;
    const dyPx = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 5) return;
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
      drag = { ...drag, moved: true, pos: snapped.pos, valid: true, guides: snapped.guides };
    } else {
      drag = { ...drag, moved: true, pos, valid: canPlace(placed, drag.id, pos, grid), guides: NO_GUIDES };
    }
  }

  function end() {
    if (!drag) return;
    const { id, moved, valid, pos } = drag;
    drag = null;
    onselect(id);
    if (moved && valid) place(id, pos);
  }

  function onKey(event: KeyboardEvent, id: string, origin: WidgetPos) {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    place(id, draggedPos(origin, step[0], step[1], event.shiftKey ? "resize" : "move", grid, minOf(id)));
  }

  /** Move the selected widget to another page, keeping its size when there is room. */
  function moveToPage(target: number) {
    if (!selectedPlace) return;
    const { button, pos } = selectedPlace;
    const free = findFreePlace(placed, button.id, target, pos.w, pos.h, grid, smallestSize(button, grid), isDecor(button));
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
    for (const button of panel.buttons) if (!isDecor(button)) button.pos = null;
    blankPages = 0;
  }
</script>

<div class="layout-editor">
  <div class="page-bar">
    <div class="pages" role="tablist" aria-label="Pages">
      {#each Array(pageCount) as _, index (index)}
        <button role="tab" aria-selected={index === page} class:active={index === page} onclick={() => (page = index)}>
          PAGE {index + 1}
          {#if (pages[index]?.length ?? 0) > 0}<small>{pages[index].length}</small>{/if}
        </button>
      {/each}
      <button class="add-page" disabled={pageCount >= MAX_PAGES} onclick={addPage} title={`Up to ${MAX_PAGES} pages`}>+ PAGE</button>
    </div>
    <div class="grid-choice" role="group" aria-label="Grid">
      <span>GRID</span>
      {#each Object.keys(GRIDS) as name (name)}
        <button class:active={panel.grid === name} onclick={() => setGrid(name as GridName)}>{name.replace("x", "×")}</button>
      {/each}
    </div>
  </div>

  <div class="phone">
    <div class="screen">
    <div
      class={`canvas theme-${panel.theme ?? "standard"}`}
      class:fine
      bind:this={canvas}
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
        <div class="cell" class:dragging={drag?.id === button.id} class:auto={button.pos === null} style={area(pos)}>
          <CockpitWidget
            {button}
            {values}
            {format}
            editing={true}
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
            onpointercancel={() => (drag = null)}
            onkeydown={(event) => onKey(event, button.id, pos)}
            onfocus={() => onselect(button.id)}
          ></button>
          <span
            class="corner"
            aria-hidden="true"
            onpointerdown={(event) => start(event, button.id, pos, "resize")}
            onpointermove={move}
            onpointerup={end}
            onpointercancel={() => (drag = null)}
          ></span>
        </div>
      {/each}

      {#if drag?.moved}
        <div class="ghost" class:invalid={!drag.valid} style={area(drag.pos)}></div>
        {#each drag.guides.x as line (`x${line}`)}
          <span class="guide across" style={`left:${(line / grid.columns) * 100}%`}></span>
        {/each}
        {#each drag.guides.y as line (`y${line}`)}
          <span class="guide down" style={`top:${(line / grid.rows) * 100}%`}></span>
        {/each}
      {/if}
      {#if shown.length === 0}
        <p class="empty">Empty page. Pick a button, then MOVE TO PAGE {page + 1}.</p>
      {/if}
    </div>
    </div>
  </div>

  <div class="layout-tools">
    <small>
      Drag a button to move it, drag its corner to resize it. Dashed outlines are placed automatically.
      {#if fine}On this fine grid, edges snap to the page and to other widgets: hold Alt to place freely.{/if}
    </small>
    <div class="tool-buttons">
      {#if selectedPlace && pageCount > 1}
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
      <button class="button" disabled={!anyPlaced} onclick={resetLayout} title="Let every button be placed automatically again">AUTO LAYOUT</button>
    </div>
  </div>
</div>

<style>
  .layout-editor {
    display: grid;
    gap: 8px;
  }

  /* A phone held sideways. */
  .phone {
    padding: 10px 14px;
    border: 2px solid #3a3b35;
    border-radius: 18px;
    background: #0d0e0c;
    box-shadow: inset 0 0 0 1px #000;
  }

  /* The height follows the width, like a phone screen. */
  .screen {
    position: relative;
    padding-top: calc(100% / 2.2);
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
      linear-gradient(90deg, #ffffff0d 1px, transparent 1px),
      linear-gradient(180deg, #ffffff0d 1px, transparent 1px);
    background-size: calc(100% / var(--columns)) calc(100% / var(--rows));
  }

  .canvas.fine .cell,
  .canvas.fine .ghost {
    margin: 1px;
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
    border: 1px dashed #ffffff0d;
    border-radius: 4px;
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
    border-radius: 8px;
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
    border-radius: 8px;
    background: #73c9a422;
    pointer-events: none;
  }

  .ghost.invalid {
    border-color: var(--error);
    background: #df696c22;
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
    font: 700 0.62rem "Cascadia Code", Consolas, monospace;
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
    border-radius: 4px;
    background: #272823;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.64rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
  }

  .pages button.active,
  .grid-choice button.active {
    border-color: var(--accent);
    background: #3a3324;
    color: var(--accent-bright);
  }

  .pages small {
    margin-left: 4px;
    color: var(--muted);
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
