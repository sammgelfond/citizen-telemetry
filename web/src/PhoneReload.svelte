<script lang="ts">
  /** ↻ on the phone's page: takes the page again from the PC; says UPDATE when the PC has a newer one. */
  let { updated, onreload }: { /** The PC serves another page than this one. */ updated: boolean; onreload: () => void } = $props();

  let told = $state<"unsaved" | "unreachable" | null>(null);
  let asking = $state(false);
  let box: HTMLElement;

  /** Asks the PC first: a reload without it would leave the browser's error page instead of ours. */
  async function reload(anyway = false) {
    if (asking) return;
    told = null;
    if (!anyway && document.querySelector('[data-unsaved="true"]')) {
      told = "unsaved";
      return;
    }
    asking = true;
    try {
      // "reload" also replaces the copy the browser may have kept.
      const response = await fetch("/", { cache: "reload", signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error();
      onreload();
    } catch {
      told = "unreachable";
    } finally {
      asking = false;
    }
  }

  function leave(event: Event) {
    if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.contains(event.target as Node)) told = null;
  }
</script>

<svelte:document onpointerdown={told ? leave : undefined} onkeydown={told ? leave : undefined} />

<div bind:this={box}>
  <button class="reload" class:updated disabled={asking} aria-label={updated ? "UPDATE: reload the page" : "Reload the page"} title={updated ? "The PC has a newer version of this page" : "Reload the page"} onclick={() => void reload()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4v5.4h-5.4" /></svg>
    {#if updated}UPDATE{/if}
  </button>
  {#if told}
    <div class="note" role="status">
      {#if told === "unsaved"}
        <p><b>YOUR LOGBOOK NOTE IS NOT SAVED</b> Reloading loses what you wrote.</p>
        <button onclick={() => void reload(true)}>RELOAD ANYWAY</button>
      {:else}
        <p><b>PC NOT REACHABLE</b> Check that the app is open on the PC, then try again.</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* In pixels, like Aa beside it. */
  button {
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-raised);
    color: var(--text);
    cursor: pointer;
    font: 600 12px var(--font-mono);
    white-space: nowrap;
  }

  .reload {
    display: flex;
    min-width: 44px;
    height: 36px;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 9px;
  }

  .reload:disabled {
    opacity: 0.5;
  }

  .updated {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    color: var(--accent-bright);
  }

  svg {
    width: 20px;
    height: 20px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
  }

  /* Placed from the header's readouts, as KEEP SCREEN ON's: never off a narrow screen. */
  .note {
    position: absolute;
    z-index: 40;
    top: calc(100% + 8px);
    right: 0;
    display: grid;
    width: 264px;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
    box-shadow: 0 12px 32px rgb(0 0 0 / 60%);
    color: var(--text);
    font: 500 13px/1.45 var(--font-ui);
  }

  .note button {
    min-height: 44px;
  }

  p {
    margin: 0;
  }

  b {
    display: block;
    color: var(--accent-bright);
  }
</style>
