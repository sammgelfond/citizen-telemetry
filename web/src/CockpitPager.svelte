<script lang="ts">
  import { onDestroy, onMount, untrack, type Snippet } from "svelte";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { gridOf, pageLayout, pageRule, panelRules, PANEL_SHOW_NAMES, PANEL_SHOW_TAGS, type CockpitButton, type CockpitPanel } from "./cockpit";
  import { openFullView } from "./fullView";
  import { pressOnTouch } from "./touchPress";

  type Place = { panelId: string; page: number };

  /**
   * The cockpit's pages: one page per panel page, swiped sideways. A swipe may start on a button: it
   * presses nothing. On a phone or a tablet, a finger that stays in place presses without going up (touchPress.ts).
   * Full screen by default (FULL SCREEN, the phone). `embedded`: the same pages inside the
   * COCKPIT tab, at the layout editor's phone shape, with panel and page tabs and arrows.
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
    runningStep = 0,
    flash,
    pressDisabled,
    keyLabel,
    onpress,
    onclose = () => {},
    embedded = false,
    covered = false,
    tools,
    goToPanel = null,
    at = null,
    onpage = () => {},
    auto = false
  }: {
    panels: CockpitPanel[];
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    remote: boolean;
    message: string;
    messageTone: "muted" | "good" | "error";
    pressing: readonly string[];
    runningId: string | null;
    /** The step of that sequence under way, from 1. */
    runningStep?: number;
    flash: { buttonId: string; ok: boolean } | null;
    pressDisabled: (button: CockpitButton) => boolean;
    keyLabel: (button: CockpitButton) => string;
    /** A press of one zone of a widget; "main" is the widget's own key. */
    onpress: (button: CockpitButton, action: string) => void;
    onclose?: () => void;
    /** Shown inside the COCKPIT tab instead of full screen. */
    embedded?: boolean;
    /** Out of sight, behind FULL SCREEN or another tab: nothing of it is laid out nor drawn again meanwhile. */
    covered?: boolean;
    /** What the tab puts at the end of the row of tabs; in full screen, after the dots. */
    tools?: Snippet;
    /** SHOW WHEN: the page the player's context turned to; a new seq turns to it again. */
    goToPanel?: { panelId: string; page: number; seq: number } | null;
    /**
     * The page shown by the other view, so that FULL SCREEN opens on the page the tab shows, and the tab
     * is on the page left in full screen. Full screen only starts there; the tab follows it.
     */
    at?: Place | null;
    /** This view turned to another page. */
    onpage?: (place: Place) => void;
    /** AUTO is on: the tabs of panels and pages with a rule show it. */
    auto?: boolean;
  } = $props();

  const pages = $derived(
    panels.flatMap((panel) => {
      const grid = gridOf(panel);
      // Hidden layers keep their place but are not drawn.
      const layouts = pageLayout(panel.buttons, grid).map((page) => page.filter(({ button }) => !button.hidden));
      return layouts.map((widgets, index) => ({
        key: `${panel.id}-${index}`,
        panelId: panel.id,
        page: index,
        pageCount: layouts.length,
        title: layouts.length > 1 ? `${panel.title} ${index + 1}/${layouts.length}` : panel.title,
        grid,
        theme: panel.theme ?? "standard",
        rule: pageRule(panel, index),
        widgets
      }));
    })
  );

  let scroller: HTMLDivElement | undefined = $state();
  /** Dims the pages for playing in the dark; remembered on this device. */
  let night = $state(localStorage.getItem("cockpit-night") === "1");
  $effect(() => localStorage.setItem("cockpit-night", night ? "1" : "0"));
  const placeOf = (place: Place) => pages.findIndex((page) => page.panelId === place.panelId && page.page === place.page);
  let current = $state(untrack(() => (!embedded && at ? Math.max(0, placeOf(at)) : 0)));

  /** The pages are moving: the ones beside show too. */
  let sliding = $state(false);
  let slid: number | undefined;
  /** What each page last showed: out of sight, it is not drawn again 20 times a second, and catches up as it comes back. */
  const lastShown = new Map<string, Record<string, unknown>>();
  function valuesOf(key: string, index: number): Record<string, unknown> {
    const seen = !covered && (index === current || (sliding && Math.abs(index - current) <= 1));
    if (!seen) return lastShown.get(key) ?? untrack(() => values);
    lastShown.set(key, values);
    return values;
  }

  /**
   * The pages laid out beside the one in view, by key. All of them at once took an old tablet seconds each time the cockpit
   * came back: the one in view comes first, then its two neighbours, ready for a swipe, once nothing moves.
   */
  let laid = $state.raw<ReadonlySet<string>>(new Set());
  /** Those whose widgets were made: they stay made, only put away. */
  let made = $state.raw<ReadonlySet<string>>(new Set());
  const BESIDE = 250;
  function lay(keys: (string | undefined)[]) {
    const all = keys.filter((key) => key !== undefined);
    if (all.length !== laid.size || all.some((key) => !laid.has(key))) laid = new Set(all);
    if (all.some((key) => !made.has(key))) made = new Set([...made, ...all]);
  }
  $effect(() => {
    if (covered) return untrack(() => lay([]));
    const shownNow = pages[current]?.key;
    if (sliding) return untrack(() => lay([...laid, shownNow]));
    const beside = [pages[current + 1]?.key, pages[current - 1]?.key].filter((key) => key !== undefined);
    untrack(() => lay([shownNow, ...beside.filter((key) => laid.has(key))]));
    let timer = window.setTimeout(function next() {
      const missing = beside.find((key) => !laid.has(key));
      if (missing === undefined) return;
      lay([...laid, missing]);
      timer = window.setTimeout(next, BESIDE);
    }, BESIDE);
    return () => window.clearTimeout(timer);
  });

  function onScroll() {
    if (!scroller || scroller.clientWidth === 0) return;
    sliding = true;
    window.clearTimeout(slid);
    slid = window.setTimeout(() => (sliding = false), 250);
    const at = scroller.scrollLeft / scroller.clientWidth;
    // Never an empty page under the finger, even before its turn came.
    if (!covered) lay([...laid, pages[Math.floor(at)]?.key, pages[Math.ceil(at)]?.key]);
    current = Math.round(at);
  }

  function goTo(index: number, smooth = true) {
    // On a phone, a page further away is shown at once: those in between are not made for nothing.
    const motion = smooth && document.documentElement.dataset.motion === "full" && !(remote && Math.abs(index - current) > 1);
    scroller?.scrollTo({ left: index * scroller.clientWidth, behavior: motion ? "smooth" : "auto" });
  }

  /** The page the keys are going to: a second press during the smooth scroll counts from there. */
  let heading = { index: 0, until: 0 };

  /** ↑ ↓ on another PC's keyboard: the next page, or the one before; stops at both ends. False when there is no other page. */
  export function turnPage(step: number): boolean {
    if (pages.length < 2) return false;
    const from = performance.now() < heading.until ? heading.index : current;
    const index = Math.min(pages.length - 1, Math.max(0, from + step));
    heading = { index, until: performance.now() + 500 };
    goTo(index);
    return true;
  }

  // SHOW WHEN: turn to the page the context asks for, unless it is shown already. The first turn
  // is straight away (the cockpit opens on it), later ones smoothly.
  let turned = false;
  // Opened on the page of the tab: the last turn is already behind it, only the next one counts.
  let skipped = untrack(() => (at && !embedded ? goToPanel?.seq : undefined));
  $effect(() => {
    const target = goToPanel;
    untrack(() => {
      if (!target || !scroller || target.seq === skipped) return;
      skipped = undefined;
      const index = pages.findIndex((page) => page.panelId === target.panelId && page.page === target.page);
      if (index < 0 || index === current) return;
      goTo(index, turned);
      turned = true;
      current = index;
    });
  });

  $effect(() => {
    const place = at;
    untrack(() => {
      if (!embedded || !place) return;
      const index = placeOf(place);
      if (index < 0 || index === current) return;
      goTo(index, false);
      current = index;
    });
  });

  $effect(() => {
    const page = pages[current];
    if (page) untrack(() => onpage({ panelId: page.panelId, page: page.page }));
  });

  /** Embedded: the height left in the window under the bars above the pages, in pixels. */
  let roomHeight = $state(0);
  function measureRoom() {
    if (!embedded || !scroller) return;
    const top = scroller.getBoundingClientRect().top + window.scrollY;
    roomHeight = Math.max(160, window.innerHeight - top - 36);
  }

  // Keep the page shown when the phone turns.
  function onResize() {
    measureRoom();
    scroller?.scrollTo({ left: current * scroller.clientWidth });
  }

  let leave: (() => void) | null = null;

  /** Sends under the finger, not when it goes up. */
  const atOnce = (button: CockpitButton) => remote && button.type !== "guarded" && button.control !== "hold-ring";

  onMount(() => {
    if (!embedded) {
      if (current > 0) goTo(current, false);
      turned = at !== null;
      leave = openFullView(onclose, { landscape: true });
    }
    if (remote && scroller) pressOnTouch(scroller, ".at-once button", () => !sliding);
    measureRoom();
    // A tab shown after being hidden, or a window resized: measure again.
    const stage = scroller?.parentElement;
    if (embedded && stage) {
      const observer = new ResizeObserver(() => measureRoom());
      observer.observe(stage);
      const stop = leave;
      leave = () => {
        observer.disconnect();
        stop?.();
      };
    }
  });

  /** First page of each panel, for the panel tabs. */
  const panelStarts = $derived(
    panels.map((panel) => ({ panel, index: pages.findIndex((page) => page.panelId === panel.id) })).filter((item) => item.index >= 0)
  );
  const shown = $derived(pages[current]);
  /** The pages of the panel shown, for the page tabs. */
  const panelPages = $derived(shown ? pages.map((page, index) => ({ page, index })).filter(({ page }) => page.panelId === shown.panelId) : []);

  onDestroy(() => {
    window.clearTimeout(slid);
    leave?.();
  });
</script>

<svelte:window onresize={onResize} />

<div class="pager" class:embedded class:remote role={embedded ? "region" : "dialog"} aria-label={embedded ? "Cockpit pages" : "Cockpit, full screen"}>
  {#if embedded}
  <div class="tabs">
    <div class="tab-group" role="group" aria-label="Panels">
      {#each panelStarts as { panel, index } (panel.id)}
        <button
          class="tab"
          class:active={shown?.panelId === panel.id}
          onclick={() => goTo(index)}
          title={auto && panelRules(panel).length > 0 ? `Turns up by itself: ${panelRules(panel).map((rule) => PANEL_SHOW_NAMES[rule]).join(", ")}` : undefined}
          >{panel.title || "PANEL"}{#if auto}{#each panelRules(panel) as rule (rule)}<small class="rule">{PANEL_SHOW_TAGS[rule]}</small>{/each}{/if}</button
        >
      {/each}
    </div>
    {#if panelPages.length > 1}
      <div class="tab-group" role="group" aria-label="Pages">
        {#each panelPages as { page, index } (page.key)}
          <button
            class="tab"
            class:active={index === current}
            onclick={() => goTo(index)}
            title={auto && page.rule ? `Turns up by itself: ${PANEL_SHOW_NAMES[page.rule]}` : undefined}
            >PAGE {page.page + 1}{#if auto && page.rule}<small class="rule">{PANEL_SHOW_TAGS[page.rule]}</small>{/if}</button
          >
        {/each}
      </div>
    {/if}
    {#if tools}<div class="tools">{@render tools()}</div>{/if}
  </div>
  {:else}
  <header>
    <button class="close" onclick={onclose} aria-label="Leave full screen">✕</button>
    <strong>{pages[current]?.title ?? ""}</strong>
    <nav aria-label="Pages">
      {#each pages as page, index (page.key)}
        <button class="dot" class:active={index === current} aria-label={`Page ${index + 1}: ${page.title}`} onclick={() => goTo(index)}></button>
      {/each}
    </nav>
    {#if tools}{@render tools()}{/if}
    <p class={`message tone-${messageTone}`} role="status">{message}</p>
    <button class="night-toggle" class:active={night} aria-pressed={night} onclick={() => (night = !night)} title="Dim the screen for playing in the dark">☾</button>
  </header>
  {/if}

  <div class="stage">
  {#if embedded || pages.length > 1}
    <button class="arrow" aria-label="Previous page" title={remote ? "Previous page (↑)" : undefined} disabled={current === 0} onclick={() => goTo(current - 1)}>‹</button>
  {/if}
  <div class="pages" class:night={night && !embedded} style={embedded && roomHeight ? `--room:${roomHeight}px` : undefined} bind:this={scroller} onscroll={onScroll}>
    {#each pages as page, index (page.key)}
      {@const pageValues = valuesOf(page.key, index)}
      {@const here = !covered && (index === current || laid.has(page.key))}
      <section class={`page theme-${page.theme}`} class:fine={page.grid.columns > 16} class:away={!here} style={`--columns:${page.grid.columns};--rows:${page.grid.rows}`} aria-label={page.title}>
        {#if page.widgets.length === 0}
          <p class="empty">{page.page > 0 ? "Empty page." : remote ? "No button on this panel. Add some on the PC." : "No button on this panel. Click EDIT PANELS to add some."}</p>
        {/if}
        {#if here || made.has(page.key)}
        {#each page.widgets as { button, pos } (button.id)}
          <div class="cell" class:at-once={atOnce(button)} style={`grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`}>
            <CockpitWidget
              {button}
              theme={page.theme}
              values={pageValues}
              {format}
              {remote}
              editing={false}
              visible={index === current}
              pressing={!covered && pressing.includes(button.id)}
              running={runningId === button.id}
              step={runningId === button.id ? runningStep : 0}
              flash={!covered && flash?.buttonId === button.id ? (flash.ok ? "sent" : "failed") : null}
              disabled={pressDisabled(button)}
              keyLabel={keyLabel(button)}
              onpress={(action) => onpress(button, action)}
              onselect={() => {}}
            />
          </div>
        {/each}
        {/if}
      </section>
    {/each}
  </div>
  {#if embedded || pages.length > 1}
    <button class="arrow" aria-label="Next page" title={remote ? "Next page (↓)" : undefined} disabled={current >= pages.length - 1} onclick={() => goTo(current + 1)}>›</button>
  {/if}
  </div>
  <p class="turn">{embedded ? "Turn the phone sideways, or open FULL SCREEN at the top, for bigger buttons." : "Turn the phone sideways for the best fit."}</p>
</div>

<style>
  .pager {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    background: color-mix(in srgb, var(--background) 94%, var(--panel));
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    user-select: none;
    -webkit-user-select: none;
  }

  .stage {
    display: grid;
    min-height: 0;
    grid-template-columns: auto minmax(0, 1fr) auto;
    /* A height known at once: one that follows the page had every widget measured again, twice, at each press. */
    grid-template-rows: minmax(0, 1fr);
    align-items: center;
  }

  /* Alone on its row when the arrows are not there. */
  .pager:not(.embedded) .pages {
    grid-column: 2;
    align-self: stretch;
  }

  .pager:not(.embedded) .arrow {
    width: 30px;
    margin: 0 3px;
  }

  /*
   * Inside the COCKPIT tab: the page keeps the shape of the layout editor's phone (about 2.2:1), as large as the tab allows
   * (its width, and the window's height under the bars above it: --room), between two arrows.
   */
  .pager.embedded {
    position: relative;
    inset: auto;
    z-index: auto;
    grid-template-rows: auto auto;
    /* Never as wide as the line beside the tabs: the page went off a narrow window. */
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding: 0;
    background: transparent;
  }

  .embedded {
    container-type: inline-size;
  }

  .embedded .stage {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }

  .embedded .pages {
    /* The editor's shape, 2.2:1; a window with height left over gives the page some of it, down to 1.85:1. */
    --page-width: max(280px, min(100cqw - 100px, var(--room, 70dvh) * 2.2));
    width: var(--page-width);
    height: min(var(--room, 70dvh), var(--page-width) / 1.85);
    border: 1px solid var(--edge);
    border-radius: 14px;
    background: var(--background);
  }

  /* A phone, or a small window: the page takes the whole width, at most a screen high once
     scrolled to; a swipe changes the page, so the arrows go. */
  @media (max-width: 700px), (max-height: 500px) {
    .embedded .pages {
      width: min(100%, calc((100dvh - 20px) * 2.2));
      height: auto;
      aspect-ratio: 2.2;
    }

    .pager .arrow {
      display: none;
    }

    /* Another page without a finger on the buttons. The tab has the names of the pages. */
    .pager.remote:not(.embedded) .arrow {
      display: block;
      width: 26px;
      margin: 0 1px;
      padding: 0;
    }
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 20px;
  }

  .tools {
    flex: 1 1 300px;
    display: flex;
    min-width: 0;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  .tools > :global(*) {
    flex: none;
  }

  /* Gives way before the ship's name does. */
  .tools > :global([role="status"]) {
    flex: 0 50 auto;
    min-width: 0;
  }

  /* The phone's. */
  .tools > :global(.remote-note) {
    flex: 1 1 0;
    min-width: 0;
  }

  .tab-group {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .tab {
    padding: 7px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    color: var(--muted);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .tab .rule {
    margin-left: 7px;
    font-size: 0.85em;
    opacity: 0.7;
  }

  .tab.active {
    border-color: var(--accent);
    background: var(--accent);
    color: color-mix(in srgb, var(--background) 26%, var(--panel-deep));
  }

  .arrow {
    width: 40px;
    height: 120px;
    flex: 0 0 auto;
    border: 1px solid var(--edge);
    border-radius: calc(8px * var(--round));
    background: color-mix(in srgb, var(--panel-deep) 78%, var(--edge));
    color: var(--accent-bright);
    font: 700 1.4rem var(--font-ui);
    cursor: pointer;
  }

  .arrow:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .tab:focus-visible,
  .arrow:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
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
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    font: 700 0.8rem var(--font-mono);
  }

  header strong {
    overflow: hidden;
    color: var(--accent-bright);
    font: 700 0.75rem var(--font-mono);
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
    background: radial-gradient(circle, color-mix(in srgb, var(--background) 65%, color-mix(in srgb, var(--accent) 22%, var(--text))) 3px, transparent 4px);
  }

  .dot.active {
    background: radial-gradient(circle, var(--accent-bright) 4px, transparent 5px);
  }

  .message {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font: 600 0.66rem var(--font-mono);
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .night-toggle {
    width: 30px;
    height: 26px;
    flex: 0 0 auto;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    font-size: 0.85rem;
  }

  .night-toggle.active {
    border-color: var(--ink-night-edge);
    color: var(--ink-night);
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
    /* What changes in a widget is laid out in its cell alone (a third of a second for each press on a slow tablet otherwise). */
    contain: layout size;
  }

  .page.away > .cell {
    display: none;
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
      border-radius: calc(4px * var(--round));
      background: color-mix(in srgb, var(--panel) 93%, transparent);
      color: var(--muted);
      font: 600 0.7rem var(--font-mono);
      text-align: center;
      pointer-events: none;
    }

    /* Under the page in the COCKPIT tab, not over it. */
    .embedded .turn {
      position: static;
    }
  }
</style>
