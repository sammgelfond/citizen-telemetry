<script lang="ts">
  import { setContext } from "svelte";
  import { CARD_DATA, NO_CARD_DATA, type CardData } from "./cards";
  import { gridOf, pageLayout } from "./cockpit";
  import { whatOf, type Shape } from "./gallery";
  import { sampleCardData } from "./hudSample";
  import SharedPicture from "./SharedPicture.svelte";
  import { formatValue } from "./valueText";

  /** A shared panel, HUD or widget as the players see it, for the owner's pages of the gallery's server (`gallery/src/page.mjs`): every page of it, or its `first`. */
  let { panel, first = false }: { panel: Shape; first?: boolean } = $props();

  const sample = sampleCardData(NO_CARD_DATA.here);
  setContext(CARD_DATA, {
    get data(): CardData {
      return sample;
    }
  });
  const pages = $derived(first || whatOf(panel) !== "panel" ? 1 : pageLayout(panel.buttons, gridOf(panel)).length);
</script>

{#each { length: pages } as _, page (page)}
  {#if pages > 1}<p class="small">Page {page + 1}</p>{/if}
  <div class="real"><SharedPicture shape={panel} {page} format={(value) => formatValue(value as Parameters<typeof formatValue>[0])} /></div>
{/each}
