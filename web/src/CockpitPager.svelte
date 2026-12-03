<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { gridOf, pageLayout, type CockpitButton, type CockpitPanel } from "./cockpit";

  /**
   * Full-screen phone view: one page per panel, swiped sideways. A swipe scrolls the pages,
   * and the browser drops the click of a finger that moved, so a swipe never presses a key.
   */
  let {
    panels,
    values,
    format,
    remote,
    message,
    messageTone,
    pressing,
    runningId,
    flash,
    pressDisabled,
    keyLabel,
    onpress,
    onclose
  }: {
    panels: CockpitPanel[];
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    remote: boolean;
    message: string;
    messageTone: "muted" | "good" | "error";
    pressing: string | null;
    runningId: string | null;
    flash: { buttonId: string; ok: boolean } | null;
    pressDisabled: (button: CockpitButton) => boolean;
    keyLabel: (button: CockpitButton) => string;
    /** A press of one zone of a widget; "main" is the widget's own key. */
    onpress: (button: CockpitButton, action: string) => void;
    onclose: () => void;
  } = $props();

  const pages = $derived(
    panels.flatMap((panel) => {
      const grid = gridOf(panel);
      // Hidden layers keep their place but are not drawn.
      const layouts = pageLayout(panel.buttons, grid).map((page) => page.filter(({ button }) => !button.hidden));
      return layouts.map((widgets, index) => ({
        key: `${panel.id}-${index}`,
        title: layouts.length > 1 ? `${panel.title} ${index + 1}/${layouts.length}` : panel.title,
        grid,
        theme: panel.theme ?? "standard",
        widgets
      }));
    })
  );

  let scroller: HTMLDivElement | undefined = $state();
  /** Dims the pages for playing in the dark; remembered on this device. */
  let night = $state(localStorage.getItem("cockpit-night") === "1");
  $effect(() => localStorage.setItem("cockpit-night", night ? "1" : "0"));
  let current = $state(0);
  let wakeLock: { release: () => Promise<void> } | null = null;
  let wentFullscreen = false;

  function onScroll() {
    if (!scroller || scroller.clientWidth === 0) return;
    current = Math.round(scroller.scrollLeft / scroller.clientWidth);
  }

  function goTo(index: number) {
    scroller?.scrollTo({ left: index * scroller.clientWidth, behavior: "smooth" });
  }

  // Keep the page shown when the phone turns.
  function onResize() {
    scroller?.scrollTo({ left: current * scroller.clientWidth });
  }

  function onFullscreenChange() {
    if (document.fullscreenElement) wentFullscreen = true;
    else if (wentFullscreen) onclose(); // left with the back gesture or Esc
  }

  async function keepScreenOn() {
    try {
      const lock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      wakeLock = (await lock?.request("screen")) ?? null;
    } catch {
      wakeLock = null; // needs HTTPS on most phones: the screen just follows its own timeout
    }
  }

  function onVisibility() {
    // The browser drops the wake lock when the page is hidden; take it again on return.
    if (document.visibilityState === "visible") void keepScreenOn();
  }

  onMount(() => {
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibility);
    void (async () => {
      try {
        await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
        const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
        await orientation.lock?.("landscape");
      } catch {
        // No full screen (iPhone) or no orientation lock: the view still fills the window.
      }
    })();
    void keepScreenOn();
  });

  onDestroy(() => {
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    document.removeEventListener("visibilitychange", onVisibility);
    void wakeLock?.release().catch(() => {});
    try {
      screen.orientation?.unlock?.();
    } catch {
      // nothing to unlock
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  });
</script>

<svelte:window onresize={onResize} />

<div class="pager" role="dialog" aria-label="Cockpit, full screen">
  <header>
    <button class="close" onclick={onclose} aria-label="Leave full screen">✕</button>
    <strong>{pages[current]?.title ?? ""}</strong>
    <nav aria-label="Pages">
      {#each pages as page, index (page.key)}
        <button class="dot" class:active={index === current} aria-label={`Page ${index + 1}: ${page.title}`} onclick={() => goTo(index)}></button>
      {/each}
    </nav>
    <p class={`message tone-${messageTone}`} role="status">{message}</p>
    <button class="night-toggle" class:active={night} aria-pressed={night} onclick={() => (night = !night)} title="Dim the screen for playing in the dark">☾</button>
  </header>

  <div class="pages" class:night bind:this={scroller} onscroll={onScroll}>
    {#each pages as page, index (page.key)}
      <section class={`page theme-${page.theme}`} class:fine={page.grid.columns > 16} style={`--columns:${page.grid.columns};--rows:${page.grid.rows}`} aria-label={page.title}>
        {#if page.widgets.length === 0}
          <p class="empty">{panels.length && page.key.endsWith("-0") ? "No button on this panel. Add some on the PC." : "Empty page."}</p>
        {/if}
        {#each page.widgets as { button, pos } (button.id)}
          <div class="cell" style={`grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`}>
            <CockpitWidget
              {button}
              {values}
              {format}
              {remote}
              editing={false}
              visible={index === current}
              pressing={pressing === button.id}
              running={runningId === button.id}
              flash={flash?.buttonId === button.id ? (flash.ok ? "sent" : "failed") : null}
              disabled={pressDisabled(button)}
              keyLabel={keyLabel(button)}
              onpress={(action) => onpress(button, action)}
              onselect={() => {}}
            />
          </div>
        {/each}
      </section>
    {/each}
  </div>
  <p class="turn">Turn the phone sideways for the best fit.</p>
</div>

<style>
  .pager {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background: #121310;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    user-select: none;
    -webkit-user-select: none;
  }

  header {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 10px;
    padding: 4px 8px;
    border-bottom: 1px solid var(--edge);
  }

  .close {
    width: 30px;
    height: 26px;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: #272823;
    color: var(--muted);
    font: 700 0.8rem "Cascadia Code", Consolas, monospace;
  }

  header strong {
    overflow: hidden;
    color: var(--accent-bright);
    font: 700 0.75rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  nav {
    display: flex;
    gap: 2px;
  }

  .dot {
    width: 18px;
    height: 22px;
    padding: 0;
    border: 0;
    background: radial-gradient(circle, #5a5850 3px, transparent 4px);
  }

  .dot.active {
    background: radial-gradient(circle, var(--accent-bright) 4px, transparent 5px);
  }

  .message {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font: 600 0.66rem "Cascadia Code", Consolas, monospace;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .night-toggle {
    width: 30px;
    height: 26px;
    flex: 0 0 auto;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: #272823;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .night-toggle.active {
    border-color: #6f8fd0;
    color: #a9c3ff;
  }

  .pages.night {
    filter: brightness(0.5) saturate(0.85);
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }

  .pages {
    display: flex;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  .pages::-webkit-scrollbar {
    display: none;
  }

  .page {
    display: grid;
    background: var(--p-bg, transparent);
    flex: 0 0 100%;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    gap: 6px;
    padding: 6px;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }

  .cell {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  /* 48×27: no gap between cells (it would eat the page), each widget keeps a thin margin instead. */
  .page.fine {
    gap: 0;
  }

  .page.fine .cell {
    margin: 2px;
  }

  /* Horizontal swipes scroll the pages; taps press. */
  .cell {
    --face-touch: pan-x;
  }

  .empty {
    grid-column: 1 / -1;
    grid-row: 2;
    margin: 0;
    color: var(--muted);
    text-align: center;
  }

  .turn {
    display: none;
  }

  @media (orientation: portrait) and (max-width: 700px) {
    .turn {
      position: absolute;
      right: 8px;
      bottom: calc(8px + env(safe-area-inset-bottom));
      left: 8px;
      display: block;
      margin: 0;
      padding: 6px;
      border: 1px solid var(--edge);
      border-radius: 4px;
      background: #1a1b18ee;
      color: var(--muted);
      font: 600 0.7rem "Cascadia Code", Consolas, monospace;
      text-align: center;
      pointer-events: none;
    }
  }
</style>
