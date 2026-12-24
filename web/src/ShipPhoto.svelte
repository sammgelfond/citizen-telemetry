<script lang="ts">
  import { shipPhotoUrl } from "./visuals";

  /** A ship's photo from FleetYards.net, asked only once it is near the screen. Nothing without one. */
  let { name, images, cleared, small = false }: { name: string; images: boolean; cleared: number; small?: boolean } = $props();

  const url = $derived(shipPhotoUrl(name, images, cleared));
  let missing = $state("");
</script>

{#if url && missing !== url}
  <!-- By url: a photo never stays under another ship's name while the next one comes. -->
  {#key url}
    <img class:small src={url} alt={small ? "" : name} loading="lazy" decoding="async" draggable="false" onerror={() => (missing = url)} />
  {/key}
{:else if small}
  <span class="small"></span>
{/if}

<style>
  img {
    display: block;
    width: 100%;
    aspect-ratio: 5 / 3;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
    object-fit: cover;
  }

  .small {
    width: 50px;
    height: 30px;
    flex: none;
    aspect-ratio: auto;
    border-radius: calc(3px * var(--round));
  }
</style>
