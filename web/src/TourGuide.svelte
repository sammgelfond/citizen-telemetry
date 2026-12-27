<script lang="ts">
  import { onMount } from "svelte";
  import { tourKey, tourStops } from "./tour";
  import type { MainTab } from "./windowing";

  /** THE TOUR: the real app behind, one part of its top bar lit, and a card that says what it is for. */
  let {
    gallery,
    onopen,
    onclose
  }: {
    gallery: boolean;
    /** Opens a tab behind the card. */
    onopen: (tab: MainTab) => void;
    /** `finished`: every stop was seen; false for SKIP and Esc. */
    onclose: (finished: boolean) => void;
  } = $props();

  const stops = $derived(tourStops(gallery));
  let at = $state(0);
  const stop = $derived(stops[at]);
  const last = $derived(at === stops.length - 1);
  let nextButton: HTMLButtonElement;

  function go(to: number): void {
    at = to;
    const tab = stops[to].opens;
    if (tab) onopen(tab);
  }

  // The light follows its target by itself (CSS anchor): the bar moves when a count or the status changes.
  $effect(() => {
    const target = document.querySelector<HTMLElement>(stop.target);
    if (!target) return;
    target.style.setProperty("anchor-name", "--tour");
    return () => target.style.removeProperty("anchor-name");
  });

  onMount(() => {
    go(0);
    nextButton.focus();
  });

  function onkeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      return onclose(false);
    }
    const to = tourKey(event.key, at, stops.length);
    if (to === null) return;
    event.preventDefault();
    go(to);
  }
</script>

<svelte:window {onkeydown} />

<div class="tour">
  <div class="light" aria-hidden="true"></div>
  <div class="card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
    <header>
      <h2 id="tour-title">{stop.title}</h2>
      <span class="count" aria-label={`Stop ${at + 1} of ${stops.length}`}>{at + 1} / {stops.length}</span>
    </header>
    <div id="tour-text" aria-live="polite">
      <p>{stop.text}</p>
      <p class="start">{stop.start}</p>
    </div>
    <footer>
      {#if !last}<button class="button" onclick={() => onclose(false)}>SKIP</button>{/if}
      <span class="space"></span>
      <button class="button" disabled={at === 0} onclick={() => go(at - 1)}>BACK</button>
      <button class="button accent-button" bind:this={nextButton} onclick={() => (last ? onclose(true) : go(at + 1))}>{last ? "DONE" : "NEXT"}</button>
    </footer>
  </div>
</div>

<style>
  /* Over the page: nothing behind can be clicked meanwhile. */
  .tour {
    position: fixed;
    inset: 0;
    z-index: 50;
    overflow: hidden;
  }

  /* All dark but the target; without a target, all of it. */
  .light {
    position: fixed;
    inset: 50% auto auto 50%;
    border-radius: calc(4px * var(--round));
    box-shadow: 0 0 0 200vmax rgb(8 8 6 / 36%);
    pointer-events: none;
  }

  @supports (anchor-name: --tour) {
    .light {
      position-anchor: --tour;
      inset: calc(anchor(top, 50%) - 2px) calc(anchor(right, 50%) - 2px) calc(anchor(bottom, 50%) - 2px) calc(anchor(left, 50%) - 2px);
      outline: 2px solid var(--accent-bright);
    }
  }

  /* Always at the same place, so that NEXT stays under the pointer. */
  .card {
    position: absolute;
    bottom: 32px;
    left: 50%;
    display: grid;
    width: min(540px, calc(100% - 32px));
    min-height: 208px;
    max-height: calc(100% - 96px);
    grid-template-rows: auto 1fr auto;
    gap: 12px;
    padding: 18px 20px;
    overflow-y: auto;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 65%);
    translate: -50% 0;
  }

  header,
  footer {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  header {
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: var(--display-weight);
    letter-spacing: 0.12em;
  }

  .count {
    color: var(--muted);
    font: 0.75rem var(--font-mono);
  }

  p {
    margin: 0;
    color: var(--text);
    font-size: 0.95rem;
    line-height: 1.45;
  }

  .start {
    margin-top: 8px;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.85rem;
  }

  .space {
    flex: 1;
  }
</style>
