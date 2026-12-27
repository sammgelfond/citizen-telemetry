<script lang="ts">
  import OwnerPanel from "./OwnerPanel.svelte";
  import type { OwnerWhole } from "./ownerTexts";

  /** The first page of a shared panel, HUD or widget, asked for and drawn when it comes near the screen. */
  let { load }: { load: () => Promise<OwnerWhole> } = $props();

  let near = $state(false);

  function watch(target: HTMLElement) {
    const eye = new IntersectionObserver((seen) => {
      if (!seen.some((one) => one.isIntersecting)) return;
      near = true;
      eye.disconnect();
    }, { rootMargin: "300px" });
    eye.observe(target);
    return () => eye.disconnect();
  }
</script>

<span class="thumb" {@attach watch}>
  {#if near}
    {#await load() then { panel }}<OwnerPanel {panel} first={true} />{:catch}<!-- Its place stays empty. -->{/await}
  {/if}
</span>
