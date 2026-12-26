<script lang="ts">
  import "./themes.css";
  import { gridOf, pageLayout, pressText, type CockpitPanel } from "./cockpit";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { PANEL_VALUES } from "./hudSample";

  /** One page of a panel as the cockpit shows it, with made-up values, scaled to its room. Nothing in it can be pressed. */
  let { panel, page = 0, format }: { panel: CockpitPanel; page?: number; format: (value: unknown) => string } = $props();

  /** The shape of a page in the COCKPIT tab. */
  const WIDTH = 1180;
  const HEIGHT = 580;
  const grid = $derived(gridOf(panel));
  const widgets = $derived((pageLayout(panel.buttons, grid)[page] ?? []).filter(({ button }) => !button.hidden));
  let width = $state(0);
</script>

<div class="picture" style={`aspect-ratio:${WIDTH}/${HEIGHT}`} bind:clientWidth={width} inert aria-hidden="true">
  {#if width > 0}
    <section class={`page theme-${panel.theme ?? "standard"}`} class:fine={grid.columns > 16}
      style={`--columns:${grid.columns};--rows:${grid.rows};width:${WIDTH}px;height:${HEIGHT}px;transform:scale(${width / WIDTH})`}>
      {#each widgets as { button, pos } (button.id)}
        <div class="cell" style={`grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`}>
          <CockpitWidget {button} values={PANEL_VALUES} {format} editing={false} keyLabel={pressText(button, null)} onpress={() => {}} onselect={() => {}} />
        </div>
      {/each}
    </section>
  {/if}
</div>

<style>
  .picture {
    position: relative;
    width: 100%;
    overflow: hidden;
    background: var(--background);
  }

  /* As in CockpitPager. */
  .page {
    position: absolute;
    display: grid;
    box-sizing: border-box;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    gap: 6px;
    padding: 6px;
    background: var(--p-bg, transparent);
    transform-origin: top left;
  }

  .cell {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  .page.fine {
    gap: 0;
  }

  .page.fine .cell {
    margin: 2px;
  }
</style>
