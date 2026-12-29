<script lang="ts">
  import { setContext } from "svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { sampleCardData } from "./hudSample";
  import { OURS } from "./ours";
  import SharedPicture from "./SharedPicture.svelte";

  /** Some of ours in small, beside the button that opens the GALLERY, with made-up values. */
  let { ids, here, format }: { ids: readonly string[]; here: CardData["here"]; format: (value: unknown) => string } = $props();

  const data = $derived(sampleCardData(here));
  setContext(CARD_DATA, {
    get data(): CardData {
      return data;
    }
  });
  const shapes = $derived(OURS.filter(({ panel }) => ids.includes(panel.id)).map(({ shape }) => shape));
</script>

<span class="pictures" style={`--count:${shapes.length}`} inert aria-hidden="true">
  {#each shapes as shape (shape.id)}<span><SharedPicture {shape} {format} /></span>{/each}
</span>

<style>
  .pictures {
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(0, 1fr));
    gap: 5px;
    margin-bottom: 5px;
    pointer-events: none;
  }

  .pictures span {
    min-width: 0;
    overflow: hidden;
    border-radius: calc(3px * var(--round));
  }
</style>
