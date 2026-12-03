<script lang="ts">
  import CockpitWidget from "./CockpitWidget.svelte";
  import { fromTemplate, pressText, type ThemeName } from "./cockpit";
  import { GALLERY_TABS, TEMPLATES, type GalleryTab, type WidgetTemplate } from "./templates";

  /**
   * INSERT gallery: ready-made widgets by kind, each drawn live in the target panel's theme.
   * A click hands the template over; the cockpit tab makes the widget and finds its place.
   */
  let {
    theme,
    target,
    values,
    format,
    onpick
  }: {
    theme: ThemeName;
    /** Name of the panel that receives the widget, or null when there is none yet. */
    target: string | null;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    onpick: (template: WidgetTemplate) => void;
  } = $props();

  let tab = $state<GalleryTab>("buttons");
  const current = $derived(GALLERY_TABS.find((item) => item.id === tab) ?? GALLERY_TABS[0]);
  // Previews are made once: templates never change.
  const previews = TEMPLATES.map((template) => ({ template, button: fromTemplate(template.widget, []) }));
  const shown = $derived(previews.filter((item) => item.template.tab === tab));
  /** Width over height of a widget on a phone held sideways (a 16:9 screen cut into 8×5 cells). */
  const ratio = (size: { w: number; h: number }) => (size.w * 16) / 8 / ((size.h * 9) / 5);
</script>

<aside class="gallery" aria-label="Insert a widget">
  <h3>INSERT</h3>
  <div class="tabs" role="tablist" aria-label="Kind of widget">
    {#each GALLERY_TABS as item (item.id)}
      <button role="tab" aria-selected={tab === item.id} class:active={tab === item.id} onclick={() => (tab = item.id)}>{item.label}</button>
    {/each}
  </div>
  <small class="hint">{target ? `Click to add to ${target}.` : "Click to add to a new panel."}</small>
  {#if shown.length === 0}
    <p class="hint">{current.empty}</p>
  {:else}
    <div class="cards">
      {#each shown as { template, button } (template.id)}
        <button class="card" title={`Add a ${template.name.toLowerCase()}`} onclick={() => onpick(template)}>
          <span class={`preview theme-${theme}`} style={`--ratio:${ratio(template.size)}`} inert>
            <CockpitWidget
              {button}
              {values}
              {format}
              editing={false}
              keyLabel={pressText(button, null)}
              onpress={() => {}}
              onselect={() => {}}
            />
          </span>
          <span class="name">{template.name}</span>
        </button>
      {/each}
    </div>
  {/if}
</aside>

<style>
  .gallery {
    position: sticky;
    top: 8px;
    display: grid;
    gap: 10px;
    min-width: 0;
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    padding: 12px;
    border: 1px solid #5a503b;
    border-radius: 7px;
    background: var(--panel);
  }

  h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: 4px;
  }

  .tabs button {
    min-height: 28px;
    padding: 0 4px;
    border: 0;
    background: #272823;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.6rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.05em;
  }

  .tabs button.active {
    background: #3a3324;
    color: var(--accent-bright);
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.78rem;
    white-space: normal;
  }

  .cards {
    display: grid;
    gap: 8px;
  }

  .card {
    display: grid;
    gap: 5px;
    padding: 6px;
    border: 1px solid var(--edge);
    border-radius: 5px;
    background: #1b1c18;
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }

  .card:hover,
  .card:focus-visible {
    border-color: var(--accent);
    outline: none;
  }

  /* The widget at a fixed size, shaped like it will be on the page. */
  .preview {
    display: block;
    width: min(100%, 100px * var(--ratio));
    aspect-ratio: var(--ratio);
    pointer-events: none;
  }

  .name {
    color: var(--muted);
    font: 700 0.62rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
  }
</style>
