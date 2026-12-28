<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CardData } from "../cards";
  import DashboardsMenu from "./DashboardsMenu.svelte";
  import { desk } from "./desk.svelte";

  /** On a phone or a tablet, DASHBOARDS ▾ comes up from the bottom, over the full screen too. `top`: what its first line goes to. */
  let { values, data, top }: { values: Record<string, unknown>; data: CardData; top?: Snippet } = $props();

  let sheet = $state<HTMLElement>();
  const close = () => (desk.menu = false);
  $effect(() => {
    if (!sheet) return;
    const before = document.activeElement;
    sheet.focus({ preventScroll: true });
    return () => before instanceof HTMLElement && before.isConnected && before.focus({ preventScroll: true });
  });
  $effect(() => close);

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !desk.menu) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#if desk.menu}
  <div class="veil" role="presentation" onclick={close}></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Dashboards" tabindex="-1" bind:this={sheet}>
    <button class="close" aria-label="Close" onclick={close}>✕</button>
    {#if top}<div class="top">{@render top()}</div>{/if}
    <DashboardsMenu {values} {data} />
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 1100;
    background: #000a;
  }
  .sheet {
    position: fixed;
    inset: auto 0 0;
    z-index: 1101;
    display: grid;
    max-width: 720px;
    max-height: 86vh;
    max-height: 86dvh;
    box-sizing: border-box;
    gap: 12px;
    margin: 0 auto;
    padding: 14px 14px calc(18px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--accent);
    border-bottom: 0;
    border-radius: 14px 14px 0 0;
    background: var(--panel-raised);
    color: var(--text);
    outline: none;
  }
  .close {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 48px;
    height: 48px;
    border: 0;
    background: none;
    color: var(--text);
    cursor: pointer;
    font-size: 1.1rem;
  }
  .top {
    display: grid;
    justify-items: start;
    gap: 10px;
    padding-right: 44px;
  }
  .sheet :global(.head) {
    min-height: 28px;
  }
  .sheet :global(.named button) {
    min-height: 44px;
  }
</style>
