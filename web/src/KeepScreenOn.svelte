<script lang="ts">
  import { keepsWithSound, keepWithSound, soundVideoPlays } from "./keepAwake";

  /** KEEP SCREEN ON, on Apple's browsers only: elsewhere the page keeps the screen on by itself. */
  let { linked }: { /** The page is connected to the PC. */ linked: boolean } = $props();

  let wanted = $state(keepsWithSound());
  let told = $state(false);
  let box: HTMLElement;
  const mac = navigator.maxTouchPoints === 0;
  const waiting = $derived(wanted && !$soundVideoPlays);

  function change() {
    wanted = !wanted;
    told = true;
    keepWithSound(wanted);
  }

  function leave(event: Event) {
    if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.contains(event.target as Node)) told = false;
  }
</script>

<svelte:document onpointerdown={told ? leave : undefined} onkeydown={told ? leave : undefined} />

<div bind:this={box}>
  <button class:on={wanted && !waiting} class:waiting role="switch" aria-checked={wanted} onclick={change}><i></i>KEEP SCREEN ON</button>
  {#if told}
    <div class="keep-on-note" role="status">
      <p>
        {#if !wanted}<b>OFF</b> The screen sleeps when this device decides.
        {:else if !linked}<b>ON</b> Starts once the PC is reachable.
        {:else if waiting}<b>TOUCH THE PAGE ONCE</b> Then the screen stays on.
        {:else}<b>ON</b> The screen stays on while this page is open and linked to the PC. If your music stops, turn this off.{/if}
      </p>
      <p>
        {#if mac}Another way: open this page in Chrome or Edge, or change when the screen turns off in the Mac's settings, under Lock Screen.
        {:else}Another way: Settings → Display &amp; Brightness → Auto-Lock → Never.{/if}
      </p>
    </div>
  {/if}
</div>

<style>
  /* In pixels, like Aa beside it. */
  button {
    display: flex;
    height: 36px;
    align-items: center;
    gap: 7px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-raised);
    color: var(--muted);
    cursor: pointer;
    font: 600 11px var(--font-mono);
    white-space: nowrap;
  }

  i {
    width: 8px;
    height: 8px;
    border: 1px solid currentColor;
    border-radius: 50%;
  }

  .on {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  .waiting {
    border-color: var(--warning);
    color: var(--warning);
  }

  .on i {
    background: currentColor;
  }

  /* Placed from the header's readouts: never off a narrow screen. */
  .keep-on-note {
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

  p {
    margin: 0;
  }

  p + p {
    padding-top: 10px;
    border-top: 1px solid var(--edge);
    color: var(--muted);
  }

  b {
    display: block;
    color: var(--accent-bright);
  }
</style>
