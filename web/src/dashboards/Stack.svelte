<script lang="ts">
  import CockpitWidget from "../CockpitWidget.svelte";
  import type { Dashboard } from "../dashboards";
  import { formatHudValue } from "../huds";
  import Backdrop from "./Backdrop.svelte";
  import { textScale } from "../textSize";
  import { columnsOf, stacked } from "./stack";

  /** A dashboard too wide for this screen: its instruments one under the other, over what is behind it, which stays still. */
  let { dashboard, values, live }: { dashboard: Dashboard; values: Record<string, unknown>; live: boolean } = $props();

  let width = $state(0);
  const columns = $derived(columnsOf(width || 390));
  const placed = $derived(stacked(dashboard.buttons, columns, $textScale));
  /** Behind a list, the planet is seen from the side: large, and lower. The map's names would be read through it: its stars alone. */
  const back = $derived.by(() => {
    const { back } = dashboard;
    if (back.kind === "map") return { ...back, kind: "stars" as const };
    return back.kind === "planet" ? { ...back, size: 2600, x: 85, y: 78 } : back;
  });
</script>

<div class="behind"><Backdrop {back} {values} /></div>
<div class="stack theme-clear" class:waiting={!live} style={`--columns:${columns}`} bind:clientWidth={width}>
  {#each placed as { button, span, height } (button.id)}
    <div style={`grid-column:span ${span};height:${height}px`}>
      <CockpitWidget {button} theme="clear" {values} format={formatHudValue} editing={false} whole keyLabel="" onpress={() => {}} onselect={() => {}} />
    </div>
  {/each}
</div>

<style>
  .behind {
    position: absolute;
    inset: 0;
    opacity: 0.75;
  }
  .stack {
    position: absolute;
    inset: 0;
    display: grid;
    box-sizing: border-box;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    align-content: start;
    align-items: start;
    gap: 6px;
    padding: 10px 10px calc(20px + env(safe-area-inset-bottom));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .waiting {
    opacity: 0.45;
  }
  .stack > div {
    min-width: 0;
  }
</style>
