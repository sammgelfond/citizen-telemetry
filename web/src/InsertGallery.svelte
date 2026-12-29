<script lang="ts">
  import { untrack } from "svelte";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { fromTemplate, pressText, type ThemeName } from "./cockpit";
  import { GALLERY_TABS, TEMPLATES, type GalleryTab, type WidgetTemplate } from "./templates";

  /**
   * INSERT gallery: ready-made widgets by kind, each drawn live in the target panel's theme.
   * A click hands the template over; the cockpit tab makes the widget and finds its place. A card
   * can also be dragged onto the grid: `ondrag` tells which one is on the move (null when it ends).
   */
  let {
    theme,
    target,
    values,
    format,
    mine = [],
    ondelete = () => {},
    onexport = () => {},
    onimport = () => {},
    busy = false,
    onpick,
    ondrag = () => {},
    allow = (template) => template.tab !== "hud",
    keys = true,
    tab = $bindable(null),
    ongallery = null,
    pieces = []
  }: {
    /** The instruments of a dashboard, in a tab of their own, first. */
    pieces?: readonly WidgetTemplate[];
    theme: ThemeName;
    /** Name of the panel that receives the widget, or null when there is none yet. */
    target: string | null;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    /** The player's own templates, shown in the MINE tab. */
    mine?: WidgetTemplate[];
    ondelete?: (template: WidgetTemplate) => void;
    /** EXPORT: write all of them in a pack file, to share or keep. */
    onexport?: () => void;
    /** IMPORT: add the templates of a pack file the player picked. */
    onimport?: (file: File) => void;
    /** A save, export or import is under way. */
    busy?: boolean;
    onpick: (template: WidgetTemplate) => void;
    ondrag?: (template: WidgetTemplate | null) => void;
    /** Only these templates are offered, in every tab (MINE too); tabs left empty are not shown. By default all but the HUDs' own. */
    allow?: (template: WidgetTemplate) => boolean;
    /** The widgets press keys (the cockpit): say that READY ones use the game's default keys. */
    keys?: boolean;
    /** The tab open; null: the first one. */
    tab?: GalleryTab | null;
    /** MINE → GALLERY: more widgets, ours and the players'. Null where it is not offered. */
    ongallery?: (() => void) | null;
  } = $props();

  function dragStart(event: DragEvent, template: WidgetTemplate) {
    ondrag(template);
    event.dataTransfer?.setData("text/plain", template.name);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
  }

  // Previews are made once: templates never change (nor does `allow`).
  const previews = untrack(() => [...pieces, ...TEMPLATES.filter((template) => allow(template))].map((template) => ({ template, button: fromTemplate(template.widget, []) })));
  const tabs = GALLERY_TABS.filter((item) => item.id === "mine" || previews.some((preview) => preview.template.tab === item.id));
  const current = $derived(tabs.find((item) => item.id === tab) ?? tabs[0]);
  /**
   * Templates already wired to a key or a game value come first, then the blank ones. A dashboard
   * card always shows the game's values, so it is ready even with no part to press.
   */
  const wired = (template: WidgetTemplate) =>
    Boolean(
      template.widget.type === "card" ||
        template.widget.key ||
        template.widget.state?.field ||
        template.widget.actions?.some((action) => action.key)
    );
  const minePreviews = $derived(mine.filter((template) => allow(template)).map((template) => ({ template, button: fromTemplate(template.widget, []) })));
  const shown = $derived(current.id === "mine" ? minePreviews : previews.filter((item) => item.template.tab === current.id));
  const groups = $derived(
    [
      { label: "READY", items: shown.filter((item) => wired(item.template)) },
      { label: "BLANK", items: shown.filter((item) => !wired(item.template)) }
    ].filter((group) => group.items.length > 0)
  );
  /** Width over height of a widget on a phone held sideways (a 16:9 screen cut into 8×5 cells). */
  const ratio = (size: { w: number; h: number }) => (size.w * 16) / 8 / ((size.h * 9) / 5);
</script>

<aside class="gallery" aria-label="Insert a widget">
  <h3>INSERT</h3>
  <div class="tabs" role="tablist" aria-label="Kind of widget">
    {#each tabs as item (item.id)}
      <button role="tab" aria-label={`${item.label} widgets`} aria-selected={current.id === item.id} class:active={current.id === item.id} onclick={() => (tab = item.id)}>{pieces.length > 0 && item.id === "dashboard" ? "CARDS" : item.label}</button>
    {/each}
  </div>
  {#if current.id === "mine"}
    <div class="pack-tools">
      <button class="tool" disabled={busy || mine.length === 0} title="Write all your templates in a pack file, to share them or keep a copy" onclick={onexport}>EXPORT</button>
      <label class="tool" class:disabled={busy} title="Add the templates of a pack file to yours">
        IMPORT
        <input
          type="file"
          accept=".json,application/json"
          aria-label="Import a template pack"
          disabled={busy}
          onchange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.value = "";
            if (file) onimport(file);
          }}
        />
      </label>
      {#if ongallery}<button class="tool wide" disabled={busy} title="Widgets ready to use: ours, and those of other players" onclick={ongallery}>★ FROM THE GALLERY</button>{/if}
    </div>
  {/if}
  <small class="hint">{target ? `Drag onto the grid, or click to add to ${target}.` : "Click to add to a new panel."}</small>
  {#if shown.length === 0}
    <p class="hint">{current.id === "mine" && ongallery ? "No template of yours yet. Take one in the GALLERY, or pick a widget, then SAVE AS TEMPLATE on the right." : current.empty}</p>
  {:else if current.id === "mine"}
    <div class="cards">
      {#each shown as { template, button } (template.id)}
        <div class="mine">
          <button class="card" title={`Add ${template.name}`} draggable="true" ondragstart={(event) => dragStart(event, template)} ondragend={() => ondrag(null)} onclick={() => onpick(template)}>
            <span class={`preview theme-${theme}`} style={`--ratio:${ratio(template.size)}`} inert>
              <CockpitWidget
                {button}
                {theme}
                onHud={!keys}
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
          <button class="delete" aria-label={`Delete the template ${template.name}`} title="Delete this template" onclick={() => ondelete(template)}>✕</button>
        </div>
      {/each}
    </div>
  {:else}
    {#if groups.some((group) => group.label === "READY") && current.id !== "screens" && keys}
      <small class="hint">READY widgets use the game's default keys. If you changed yours, pick it with FROM GAME.</small>
    {/if}
    {#each groups as group (group.label)}
    <h4>{group.label}</h4>
    <div class="cards">
      {#each group.items as { template, button } (template.id)}
        <button class="card" title={`Add a ${template.name.toLowerCase()}`} draggable="true" ondragstart={(event) => dragStart(event, template)} ondragend={() => ondrag(null)} onclick={() => onpick(template)}>
          <span class={`preview theme-${theme}`} style={`--ratio:${ratio(template.size)}`} inert>
            <CockpitWidget
              {button}
              {theme}
              onHud={!keys}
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
    {/each}
  {/if}
</aside>

<style>
  .gallery {
    position: sticky;
    top: calc(var(--bar, 0px) + 8px);
    display: grid;
    /* Rows keep their full height and the gallery scrolls: without this, a short window squeezes the
       rows and the tabs (overflow: hidden) collapse to a line. */
    grid-auto-rows: max-content;
    align-content: start;
    gap: 10px;
    min-width: 0;
    max-height: calc(100vh - 16px - var(--bar, 0px));
    overflow-y: auto;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--background));
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .tabs button {
    min-height: 28px;
    padding: 0 4px;
    border: 0;
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.05em;
  }

  .tabs button.active {
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
    color: var(--accent-bright);
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.78rem;
    white-space: normal;
  }

  h4 {
    margin: 4px 0 -2px;
    color: var(--accent);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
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
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 44%, var(--panel-raised));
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

  /* Your own templates: the card, and a delete button beside it. */
  .mine {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px;
  }

  /* EXPORT / IMPORT, above your own templates. */
  .pack-tools {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .tool {
    display: grid;
    place-items: center;
    min-height: 28px;
    padding: 0 4px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--accent-bright);
    cursor: pointer;
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.05em;
  }

  .tool.wide {
    grid-column: 1 / -1;
    min-height: 32px;
    border-color: var(--accent);
  }

  .tool:hover:not(:disabled):not(.disabled) {
    border-color: var(--accent);
  }

  .tool:disabled,
  .tool.disabled {
    color: var(--muted);
    cursor: default;
    opacity: 0.6;
  }

  /* The file picker is the whole label; the input itself stays out of sight. */
  .tool input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .tool.disabled {
    pointer-events: none;
  }

  .delete {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid color-mix(in srgb, var(--error) 49%, var(--panel));
    border-radius: calc(3px * var(--round));
    background: color-mix(in srgb, var(--background) 44%, var(--panel-raised));
    color: var(--ink-error);
    cursor: pointer;
    font-size: 0.72rem;
  }

  .name {
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.06em;
  }
</style>
