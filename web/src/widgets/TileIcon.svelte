<script lang="ts">
  import { iconPaths } from "../tiles";

  /** The line drawing of a tile. Nothing for a tile without one, or one this version does not know. */
  let { name }: { name: string | null } = $props();
  const paths = $derived(iconPaths(name));
</script>

{#if paths.length}
  <svg class="tile-icon" viewBox="0 0 24 24" aria-hidden="true">
    {#each paths as d (d)}<path {d} />{/each}
  </svg>
{/if}

<style>
  .tile-icon {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.6;
  }
</style>
