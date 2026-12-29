<script lang="ts">
  import "./themes.css";
  import { gridOf, isDecor, pageLayout, pressText, type CockpitPanel, type WidgetPos } from "./cockpit";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { PANEL_VALUES } from "./hudSample";

  /**
   * One page of a panel as the cockpit shows it, with made-up values, scaled to its room. Nothing in it can be pressed;
   * with `onpick`, a click on a widget picks it (null: picked no more).
   */
  let { panel, page = 0, format, picked = null, onpick = null }: {
    panel: CockpitPanel;
    page?: number;
    format: (value: unknown) => string;
    picked?: string | null;
    onpick?: ((id: string | null) => void) | null;
  } = $props();

  /** The shape of a page in the COCKPIT tab. */
  const WIDTH = 1180;
  const HEIGHT = 580;
  const grid = $derived(gridOf(panel));
  const widgets = $derived((pageLayout(panel.buttons, grid)[page] ?? []).filter(({ button }) => !button.hidden));
  /** A decoration under a widget must not take its click. */
  const targets = $derived(onpick ? widgets.toSorted((a, b) => Number(isDecor(b.button)) - Number(isDecor(a.button))) : []);
  let width = $state(0);
  const box = $derived(`--columns:${grid.columns};--rows:${grid.rows};width:${WIDTH}px;height:${HEIGHT}px;transform:scale(${width / WIDTH})`);
  const area = (pos: WidgetPos) => `grid-area:${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`;
</script>

<div class="picture" style={`aspect-ratio:${WIDTH}/${HEIGHT}`} bind:clientWidth={width}>
  {#if width > 0}
    <section class={`page theme-${panel.theme ?? "standard"}`} class:fine={grid.columns > 16} style={box} inert aria-hidden="true">
      {#each widgets as { button, pos } (button.id)}
        <div class="cell" style={area(pos)}>
          <CockpitWidget {button} theme={panel.theme} values={PANEL_VALUES} {format} editing={false} keyLabel={pressText(button, null)} onpress={() => {}} onselect={() => {}} />
        </div>
      {/each}
    </section>
    {#if onpick}
      <div class="page targets" class:fine={grid.columns > 16} style={box} role="group" aria-label="Widgets of this page">
        {#each targets as { button, pos } (button.id)}
          <button class="cell target" class:on={picked === button.id} style={area(pos)} aria-pressed={picked === button.id}
            aria-label={button.label || "Widget without a name"} title="Keep only this widget" onclick={() => onpick(picked === button.id ? null : button.id)}></button>
        {/each}
      </div>
    {/if}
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

  .targets {
    background: none;
  }

  .target {
    padding: 0;
    border: 0;
    border-radius: calc(5px * var(--round));
    background: none;
    cursor: pointer;
  }

  .target:hover,
  .target:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--accent-bright) 60%, transparent);
    outline-offset: -2px;
  }

  .target.on {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    outline: 4px solid var(--accent-bright);
    outline-offset: -2px;
  }

  .page.fine {
    gap: 0;
  }

  .page.fine .cell {
    margin: 2px;
  }
</style>
