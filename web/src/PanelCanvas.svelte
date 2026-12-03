<script lang="ts">
  import CockpitWidget from "./CockpitWidget.svelte";
  import {
    canPlace,
    draggedPos,
    frozenPlaces,
    pageLayout,
    PAGE_COLUMNS,
    PAGE_ROWS,
    type CockpitButton,
    type CockpitPanel,
    type WidgetPos
  } from "./cockpit";

  /**
   * The first phone page of a panel, to arrange by hand: drag a widget to move it, drag its
   * corner to resize it. Arrow keys move the selected widget; Shift + arrows resize it.
   */
  let {
    panel,
    values,
    format,
    selectedId,
    keyLabel,
    onselect
  }: {
    panel: CockpitPanel;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    selectedId: string | null;
    keyLabel: (button: CockpitButton) => string;
    onselect: (buttonId: string) => void;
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
  };

  const pages = $derived(pageLayout(panel.buttons));
  const first = $derived(pages[0]);
  const overflow = $derived(pages.slice(1).reduce((count, page) => count + page.length, 0));
  const anyPlaced = $derived(panel.buttons.some((button) => button.pos !== null));

  let canvas: HTMLDivElement | undefined = $state();
  let drag = $state<Drag | null>(null);

  function area(pos: WidgetPos): string {
    return `grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`;
  }

  /** Give every widget on the page its current place, so moving one leaves the others where they are. */
  function freeze() {
    const places = frozenPlaces(panel.buttons);
    for (const button of panel.buttons) {
      const pos = places.get(button.id);
      if (pos) button.pos = pos;
    }
  }

  function place(id: string, pos: WidgetPos): boolean {
    if (!canPlace(first, id, pos)) return false;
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
    drag = { id, mode, startX: event.clientX, startY: event.clientY, origin, pos: origin, valid: true, moved: false };
  }

  function move(event: PointerEvent) {
    if (!drag || !canvas) return;
    const dxPx = event.clientX - drag.startX;
    const dyPx = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 5) return;
    const rect = canvas.getBoundingClientRect();
    const dx = Math.round(dxPx / (rect.width / PAGE_COLUMNS));
    const dy = Math.round(dyPx / (rect.height / PAGE_ROWS));
    const pos = draggedPos(drag.origin, dx, dy, drag.mode);
    drag = { ...drag, moved: true, pos, valid: canPlace(first, drag.id, pos) };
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
    place(id, draggedPos(origin, step[0], step[1], event.shiftKey ? "resize" : "move"));
  }

  function resetLayout() {
    for (const button of panel.buttons) button.pos = null;
  }
</script>

<div class="layout-editor">
  <div class="phone">
    <div class="screen">
    <div
      class="canvas"
      bind:this={canvas}
      style={`--columns:${PAGE_COLUMNS};--rows:${PAGE_ROWS}`}
      aria-label={`${panel.title}: phone page layout`}
    >
      {#each Array(PAGE_COLUMNS * PAGE_ROWS) as _, index (index)}
        <i class="slot" style={`grid-area:${Math.floor(index / PAGE_COLUMNS) + 1} / ${(index % PAGE_COLUMNS) + 1}`}></i>
      {/each}

      {#each first as { button, pos } (button.id)}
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
      {/if}
    </div>
    </div>
  </div>

  <div class="layout-tools">
    <small>
      Drag a button to move it, drag its corner to resize it. Dashed outlines are placed automatically.
      {#if overflow > 0}<b>{overflow} more on the next page{overflow === 1 ? "" : "s"}: make room to bring {overflow === 1 ? "it" : "them"} here.</b>{/if}
    </small>
    <button class="button" disabled={!anyPlaced} onclick={resetLayout} title="Let every button be placed automatically again">AUTO LAYOUT</button>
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
    min-height: 0;
    height: 100%;
    padding: 8px;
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

  .layout-tools b {
    display: block;
    color: var(--warning);
    font-weight: 600;
  }
</style>
