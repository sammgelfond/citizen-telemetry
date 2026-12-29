<script lang="ts">
  import CockpitWidget from "./CockpitWidget.svelte";
  import { worn } from "./mfd/worn.svelte";
  import Frame from "./skins/Frame.svelte";
  import { skinOf } from "./skins/skin";
  import { clampHudSide, formatHudValue, hudArea, type Hud } from "./huds";

  /**
   * A HUD as it shows over the game: its background and its widgets on the 48×27 grid, filling
   * its parent. Drawn by the HUD window itself (HudView) and by the previews of the HUDS tab.
   */
  let {
    hud,
    values,
    live,
    moving = false,
    tags = true,
    onresize = null
  }: {
    hud: Hud;
    values: Record<string, unknown>;
    /** Values are arriving from the game; otherwise the widgets are dimmed. */
    live: boolean;
    /** MOVE HUDS is on: a dashed outline and the hint. */
    moving?: boolean;
    /** Show the WAITING / DRAG TO MOVE tags (the HUD window); previews leave them out. */
    tags?: boolean;
    /**
     * The HUD window: while MOVE HUDS is on, its corner resizes it. Called as the corner moves,
     * then once more with `done` when it is let go.
     */
    onresize?: ((width: number, height: number, done: boolean) => void) | null;
  } = $props();

  let resizing: { x: number; y: number; width: number; height: number; last: [number, number]; changed: boolean } | null = null;

  function startResize(event: PointerEvent) {
    // Never up to the page: a press there has Windows drag the window, which takes the mouse from the corner.
    event.stopPropagation();
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget instanceof Element && event.currentTarget.setPointerCapture(event.pointerId);
    // The window as it is now: the saved size may not have caught up with it.
    const [width, height] = [window.innerWidth, window.innerHeight];
    resizing = { x: event.screenX, y: event.screenY, width, height, last: [width, height], changed: false };
  }

  function moveResize(event: PointerEvent) {
    if (!resizing || !onresize) return;
    // Let go without the page being told: the corner must not follow a mouse with no button down.
    if (!(event.buttons & 1)) return endResize();
    const width = clampHudSide(resizing.width + event.screenX - resizing.x, "width");
    const height = clampHudSide(resizing.height + event.screenY - resizing.y, "height");
    if (width === resizing.last[0] && height === resizing.last[1]) return;
    resizing.last = [width, height];
    resizing.changed = true;
    onresize(width, height, false);
  }

  function endResize() {
    if (!resizing) return;
    const { last, changed } = resizing;
    resizing = null;
    if (changed) onresize?.(last[0], last[1], true);
  }

  const widgets = $derived(hud.buttons.filter((button) => !button.hidden && hudArea(button) !== null));
  const skin = $derived(skinOf(hud.theme));
  /** CLEAR and the looks of the screens: the readings straight on the glass, edge to edge. */
  const clear = $derived(hud.theme === "clear" || skin !== null);
  /** There: a thin line between two readings side by side. */
  const ruled = (button: Hud["buttons"][number]) => clear && button.type !== "decor" && (button.pos?.x ?? 0) > 0;
  // Decorations first: they sit under the widgets, as on the cockpit pages.
  const ordered = $derived([...widgets.filter((button) => button.type === "decor"), ...widgets.filter((button) => button.type !== "decor")]);
</script>

<div class={`hud background-${hud.background}`} class:clear class:skinned={skin !== null} class:moving class:waiting={!live} style={`${skin ? `${worn.look.vars};` : ""}opacity:${hud.opacity / 100}`}>
  {#if skin && hud.background !== "none"}<Frame {skin} part="hud" solid={hud.background === "solid"} />{/if}
  <div class={`grid theme-${hud.theme}`}>
    {#each ordered as button (button.id)}
      <div class="cell" class:ruled={ruled(button)} style={`grid-area:${hudArea(button)}`}>
        <CockpitWidget {button} theme={hud.theme} onHud {values} format={formatHudValue} editing={false} whole={clear} keyLabel="" onpress={() => {}} onselect={() => {}} />
      </div>
    {/each}
  </div>
  {#if tags && moving && onresize}
    <span
      class="resize-grip"
      role="presentation"
      title="Drag to resize"
      onpointerdown={startResize}
      onpointermove={moveResize}
      onpointerup={endResize}
      onpointercancel={endResize}
      onlostpointercapture={endResize}
    ></span>
  {/if}
  {#if tags && moving}
    <p class="tag move-hint">{hud.name} · DRAG TO MOVE{onresize ? " · CORNER TO RESIZE" : ""}</p>
  {:else if tags && !live}
    <p class="tag waiting-tag">WAITING FOR THE GAME</p>
  {/if}
</div>

<style>
  .hud {
    position: relative;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: calc(6px * var(--round, 1));
    user-select: none;
  }

  .background-glass {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: color-mix(in srgb, var(--panel) 72%, transparent);
  }

  .background-solid {
    border-color: var(--edge);
    background: var(--panel);
  }

  /* CLEAR: dark glass whatever the app's theme, and widgets edge to edge. */
  .clear {
    padding: 0;
    overflow: hidden;
  }

  .clear.background-glass {
    border-color: color-mix(in srgb, var(--accent) 42%, transparent);
    background: color-mix(in srgb, color-mix(in srgb, var(--accent) 4%, #11120e) 82%, transparent);
  }

  .clear.background-solid {
    border-color: color-mix(in srgb, var(--accent) 42%, #11120e);
    background: color-mix(in srgb, var(--accent) 4%, #11120e);
  }

  /* STARFIGHTER and FAST JET: Frame.svelte draws the glass. */
  .hud.skinned.skinned {
    border-color: transparent;
    background: none;
  }

  /* No glass: a dark edge keeps the thin letters readable over a bright planet. */
  .skinned.background-none {
    --ink-shadow: 0 0 2px #000c, 0 1px 1px #000a;
    text-shadow: var(--ink-shadow);
  }

  .skinned .grid {
    position: relative;
  }

  .ruled {
    border-left: 1px solid color-mix(in srgb, var(--accent) 20%, transparent);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(48, minmax(0, 1fr));
    grid-template-rows: repeat(27, minmax(0, 1fr));
    width: 100%;
    height: 100%;
  }

  .cell {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  /* No values from the game: the HUD stays, dimmed, so the player sees it is not live. */
  .waiting .grid {
    opacity: 0.45;
  }

  .moving {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
    cursor: move;
  }

  .moving .grid {
    pointer-events: none;
  }

  .tag {
    position: absolute;
    right: 6px;
    bottom: 4px;
    margin: 0;
    padding: 1px 5px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--shade, #000) 70%, transparent);
    font: 700 9px var(--font-mono);
    letter-spacing: 0.1em;
    pointer-events: none;
  }

  .move-hint {
    right: 22px;
  }

  /* MOVE HUDS: the corner that resizes the window. */
  .resize-grip {
    position: absolute;
    right: 0;
    bottom: 0;
    z-index: 2;
    width: 18px;
    height: 18px;
    border-right: 3px solid var(--accent);
    border-bottom: 3px solid var(--accent);
    border-bottom-right-radius: calc(6px * var(--round, 1));
    background: color-mix(in srgb, var(--accent) 25%, transparent);
    cursor: nwse-resize;
    touch-action: none;
  }

  .move-hint {
    color: var(--accent);
  }

  .waiting-tag {
    color: var(--muted);
  }
</style>
