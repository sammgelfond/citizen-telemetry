<script lang="ts" module>
  export type SearchOption = { value: string; label: string; /** Extra words the search also reads (a field path). */ search?: string };
  /** A group with an empty label has no heading (a "None" choice above the others). */
  export type SearchGroup = { label: string; options: SearchOption[] };

  let nextId = 0;
</script>

<script lang="ts">
  import { tick } from "svelte";

  /**
   * A drop-down list with a search box at the top. It opens inside the page (a fixed layer, so a
   * card's overflow never cuts it), like the `base-select` lists, never in a separate popup.
   */
  let {
    groups,
    value,
    onchange,
    id = undefined,
    label = "Choose",
    placeholder = "Search…"
  }: {
    groups: SearchGroup[];
    value: string;
    onchange: (value: string) => void;
    /** Given to the button, for a <label for>. */
    id?: string;
    /** Accessible name of the button and of the search box. */
    label?: string;
    placeholder?: string;
  } = $props();

  const listId = `search-select-${nextId++}`;
  let open = $state(false);
  let query = $state("");
  let active = $state(0);
  let button: HTMLButtonElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();
  let list: HTMLDivElement | undefined = $state();
  let place = $state({ left: 0, top: 0, width: 0, maxHeight: 360, up: false });

  const selected = $derived(groups.flatMap((group) => group.options).find((option) => option.value === value));

  /** Every word typed must appear in the name or the extra words. */
  const shown = $derived.by(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (option: SearchOption) => {
      const text = `${option.label} ${option.search ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    };
    return groups
      .map((group) => ({ label: group.label, options: words.length ? group.options.filter(matches) : group.options }))
      .filter((group) => group.options.length > 0);
  });
  const flat = $derived(shown.flatMap((group) => group.options));

  function measure() {
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const up = below < 260 && above > below;
    place = {
      left: Math.max(4, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 280) - 4)),
      top: up ? rect.top - 4 : rect.bottom + 4,
      width: Math.max(rect.width, 280),
      maxHeight: Math.max(160, Math.min(420, up ? above : below)),
      up
    };
  }

  async function show() {
    if (open) return;
    query = "";
    measure();
    open = true;
    active = Math.max(0, flat.findIndex((option) => option.value === value));
    await tick();
    input?.focus();
    scrollToActive();
  }

  function hide(focusButton = true) {
    if (!open) return;
    open = false;
    if (focusButton) button?.focus();
  }

  function choose(option: SearchOption) {
    hide();
    if (option.value !== value) onchange(option.value);
  }

  function scrollToActive() {
    list?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onInputKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!flat.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      active = (active + step + flat.length) % flat.length;
      scrollToActive();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = flat[active];
      if (option) choose(option);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      hide();
    } else if (event.key === "Tab") {
      hide(false);
    }
  }

  function onButtonKeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      void show();
    }
  }

  function onWindowPointerDown(event: PointerEvent) {
    if (!open) return;
    const target = event.target;
    if (target instanceof Node && (list?.parentElement?.contains(target) || button?.contains(target))) return;
    hide(false);
  }
</script>

<svelte:window
  onpointerdown={onWindowPointerDown}
  onresize={() => open && measure()}
  onscrollcapture={(event) => {
    // The page scrolled under the list: follow the button. Scrolling the list itself changes nothing.
    if (open && !(event.target instanceof Node && list?.contains(event.target))) measure();
  }}
/>

<div class="search-select">
  <button
    bind:this={button}
    {id}
    type="button"
    class="trigger"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={`${label}: ${selected?.label ?? value}`}
    onclick={() => (open ? hide() : void show())}
    onkeydown={onButtonKeydown}
  >
    <span class="current">{selected?.label ?? value}</span>
    <span class="arrow" aria-hidden="true">▾</span>
  </button>

  {#if open}
    <div
      class="layer"
      class:up={place.up}
      style={`left:${place.left}px;top:${place.top}px;width:${place.width}px;max-height:${place.maxHeight}px`}
    >
      <div class="search">
      <input
        bind:this={input}
        bind:value={query}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={flat[active] ? `${listId}-${active}` : undefined}
        autocomplete="off"
        spellcheck="false"
        {placeholder}
        onkeydown={onInputKeydown}
        oninput={() => (active = 0)}
      />
      </div>
      <div class="list" id={listId} role="listbox" aria-label={label} bind:this={list}>
        {#each shown as group, groupIndex (`${groupIndex}:${group.label}`)}
          <div class="group" role="group" aria-labelledby={group.label ? `${listId}-g${groupIndex}` : undefined}>
            {#if group.label}<div class="group-label" id={`${listId}-g${groupIndex}`}>{group.label}</div>{/if}
            {#each group.options as option (option.value)}
              {@const index = flat.indexOf(option)}
              <div
                class="option"
                class:active={index === active}
                class:selected={option.value === value}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={option.value === value}
                tabindex="-1"
                onpointermove={() => (active = index)}
                onclick={() => choose(option)}
                onkeydown={() => {}}
              >
                <span class="check" aria-hidden="true">{option.value === value ? "✓" : ""}</span>{option.label}
              </div>
            {/each}
          </div>
        {:else}
          <p class="none">Nothing matches “{query.trim()}”.</p>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .search-select {
    min-width: 0;
  }

  .trigger {
    display: flex;
    width: 100%;
    min-width: 0;
    min-height: 29px;
    align-items: center;
    gap: 6px;
    padding: 5px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    cursor: pointer;
    font: 0.57rem var(--font-mono);
    text-align: left;
  }

  .trigger:hover,
  .trigger[aria-expanded="true"] {
    border-color: var(--accent);
  }

  .current {
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .arrow {
    flex: 0 0 auto;
    color: var(--muted);
  }

  .layer {
    position: fixed;
    z-index: 2000;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--background) 39%, var(--panel-raised));
    box-shadow: 0 12px 30px #000c;
  }

  .layer.up {
    transform: translateY(-100%);
  }

  .search {
    display: grid;
    padding: 6px;
  }

  input {
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 7px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 0.68rem var(--font-mono);
  }

  input:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 0;
  }

  .list {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 4px 6px;
    scrollbar-color: color-mix(in srgb, var(--edge) 90%, color-mix(in srgb, var(--accent) 45%, var(--text))) transparent;
    scrollbar-width: thin;
  }

  .group-label {
    position: sticky;
    top: 0;
    padding: 7px 6px 4px;
    background: color-mix(in srgb, var(--background) 39%, var(--panel-raised));
    color: var(--accent);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .option {
    display: flex;
    min-width: 0;
    padding: 5px 6px;
    border-radius: calc(3px * var(--round));
    color: var(--text);
    cursor: pointer;
    font: 0.7rem var(--font-mono);
    overflow-wrap: anywhere;
  }

  .option.active {
    background: color-mix(in srgb, var(--background) 57%, color-mix(in srgb, var(--accent) 26%, var(--edge)));
    color: var(--accent-bright);
  }

  .option.selected {
    color: var(--accent-bright);
  }

  .check {
    width: 1.2em;
    flex: 0 0 auto;
  }

  .none {
    margin: 0;
    padding: 10px 6px;
    color: var(--muted);
    font: 0.66rem var(--font-mono);
  }
</style>
