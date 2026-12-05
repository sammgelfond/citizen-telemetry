<script lang="ts">
  import {
    ALIGNS,
    FONTS,
    IMAGE_NAME_PATTERN,
    lookValue,
    MAX_BORDER_WIDTH,
    MAX_GLOW,
    MAX_LABEL_LENGTH,
    PATTERNS,
    TEXT_SIZES,
    withLookValue,
    type LookState,
    type LookStateName,
    type WidgetLook
  } from "./cockpit";

  /**
   * The look of one widget, IDLE and ACTIVE: background, border and text. Every setting starts
   * empty ("inherit"): IDLE follows the widget's style and the panel theme, ACTIVE follows IDLE.
   * The ✕ next to a setting empties it again.
   */
  let {
    look,
    label,
    tab = $bindable("idle"),
    onchange
  }: {
    look: WidgetLook | null;
    /** The widget name, shown when the look sets no text. */
    label: string;
    tab?: LookStateName;
    onchange: (look: WidgetLook | null) => void;
  } = $props();

  /** Corner slider range; ROUND sets the largest value the format allows. */
  const MAX_CORNER_SLIDER = 40;
  const ROUND = 999;
  /** Where an empty slider's thumb sits: about what the theme draws. */
  const USUAL_CORNERS = 8;
  const MAX_PICTURE_BYTES = 2 * 1024 * 1024;

  let uploading = $state(false);
  let pictureError = $state("");

  type Section = keyof LookState;
  const own = <S extends Section, K extends keyof LookState[S]>(section: S, key: K): LookState[S][K] | null =>
    look ? look[tab][section][key] : null;
  const shown = <S extends Section, K extends keyof LookState[S]>(section: S, key: K): LookState[S][K] | null =>
    lookValue(look, tab, section, key);
  function set<S extends Section, K extends keyof LookState[S]>(section: S, key: K, value: LookState[S][K]) {
    onchange(withLookValue(look, tab, section, key, value));
  }

  /** What an empty setting does, shown next to it: IDLE follows the STYLE block and the theme. */
  const inherited = $derived(tab === "idle" ? "AUTO" : "AS IDLE");
  const STATE_HINT = {
    idle: "IDLE: how the widget looks when its light is off.",
    active: "ACTIVE: when its light is on. Empty settings keep the IDLE look."
  };

  function numberFrom(event: Event): number {
    return Number((event.currentTarget as HTMLInputElement).value);
  }

  async function addPicture(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    pictureError = "";
    if (file.size > MAX_PICTURE_BYTES) {
      pictureError = "Pictures can be at most 2 MB.";
      return;
    }
    uploading = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let start = 0; start < bytes.length; start += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
      }
      const response = await fetch("/api/cockpit-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: btoa(binary) })
      });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok || typeof answer.name !== "string" || !IMAGE_NAME_PATTERN.test(answer.name)) {
        pictureError = typeof answer.error === "string" ? answer.error : "The picture could not be added.";
        return;
      }
      set("background", "image", answer.name);
    } catch {
      pictureError = "The picture could not be added.";
    } finally {
      uploading = false;
    }
  }
</script>

{#snippet reset(section: Section, key: string, what: string)}
  {#if own(section, key as never) !== null}
    <button class="reset" title={`Back to ${inherited.toLowerCase()}`} aria-label={`Reset ${what}`} onclick={() => set(section, key as never, null as never)}>✕</button>
  {:else}
    <span class="inherit">{inherited}</span>
  {/if}
{/snippet}

{#snippet colour(section: Section, what: string, fallback: string)}
  {@const value = shown(section, "color" as never) as string | null}
  <div class="row">
    <span class="name">COLOUR</span>
    <input type="color" aria-label={`${tab} ${what} colour`} value={value ?? fallback}
      oninput={(event) => set(section, "color" as never, event.currentTarget.value as never)} />
    {@render reset(section, "color", `${what} colour`)}
  </div>
{/snippet}

{#snippet slider(section: Section, key: string, name: string, what: string, max: number, unit: string, usual: number)}
  {@const value = shown(section, key as never) as number | null}
  <div class="row">
    <span class="name">{name}</span>
    <input type="range" min="0" {max} aria-label={`${tab} ${what}`} value={Math.min(value ?? usual, max)} class:unset={value === null}
      oninput={(event) => set(section, key as never, numberFrom(event) as never)} />
    <span class="amount">{value === null ? "" : `${value}${unit}`}</span>
    {@render reset(section, key, what)}
  </div>
{/snippet}

<div class="look-editor">
  <div class="tabs" role="tablist" aria-label="Look state">
    <button role="tab" aria-selected={tab === "idle"} class:active={tab === "idle"} onclick={() => (tab = "idle")}>IDLE</button>
    <button role="tab" aria-selected={tab === "active"} class:active={tab === "active"} onclick={() => (tab = "active")}>ACTIVE</button>
  </div>
  <small class="hint">{STATE_HINT[tab]}</small>

  <fieldset>
    <legend>BACKGROUND</legend>
    {@render colour("background", "background", "#2c2c26")}
    {@render slider("background", "opacity", "OPACITY", "background opacity", 100, "%", 100)}
    <div class="row">
      <span class="name">PATTERN</span>
      <select aria-label={`${tab} background pattern`} value={shown("background", "pattern") ?? ""}
        onchange={(event) => set("background", "pattern", (event.currentTarget.value || null) as never)}>
        <option value="">{inherited}</option>
        {#each PATTERNS as pattern (pattern)}<option value={pattern}>{pattern.toUpperCase()}</option>{/each}
      </select>
    </div>
    <div class="row">
      <span class="name">PICTURE</span>
      {#if shown("background", "image")}
        <img class="thumb" src={`/api/cockpit-images/${shown("background", "image")}`} alt="Background" />
      {/if}
      <label class="file button-like" class:busy={uploading}>
        {uploading ? "ADDING…" : shown("background", "image") ? "CHANGE" : "ADD"}
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onchange={addPicture} />
      </label>
      {@render reset("background", "image", "background picture")}
    </div>
    {#if pictureError}<small class="problem">{pictureError}</small>{/if}
  </fieldset>

  <fieldset>
    <legend>BORDER</legend>
    {@render colour("border", "border", "#45443b")}
    {@render slider("border", "width", "WIDTH", "border width", MAX_BORDER_WIDTH, " px", 1)}
    <div class="row">
      <span class="name">CORNERS</span>
      <input type="range" min="0" max={MAX_CORNER_SLIDER} aria-label={`${tab} corner size`}
        value={Math.min(shown("border", "corners") ?? USUAL_CORNERS, MAX_CORNER_SLIDER)} class:unset={shown("border", "corners") === null}
        oninput={(event) => set("border", "corners", numberFrom(event))} />
      <button class="chip" class:active={shown("border", "corners") === ROUND} onclick={() => set("border", "corners", ROUND)}>ROUND</button>
      {@render reset("border", "corners", "corner size")}
    </div>
    {@render slider("border", "glow", "GLOW", "border glow", MAX_GLOW, " px", 0)}
  </fieldset>

  <fieldset>
    <legend>TEXT</legend>
    <div class="row">
      <span class="name">TEXT</span>
      <input type="text" aria-label={`${tab} text`} maxlength={MAX_LABEL_LENGTH} placeholder={shown("text", "content") === "" ? "NO TEXT" : label}
        value={shown("text", "content") ?? ""}
        oninput={(event) => set("text", "content", event.currentTarget.value === "" ? null : event.currentTarget.value)} />
      <button class="chip" class:active={shown("text", "content") === ""} title="Show no text" onclick={() => set("text", "content", "")}>NONE</button>
      {@render reset("text", "content", "text")}
    </div>
    <div class="row">
      <span class="name">FONT</span>
      <select aria-label={`${tab} font`} value={shown("text", "font") ?? ""}
        onchange={(event) => set("text", "font", (event.currentTarget.value || null) as never)}>
        <option value="">{inherited}</option>
        {#each FONTS as font (font)}<option value={font}>{font.toUpperCase()}</option>{/each}
      </select>
    </div>
    <div class="row">
      <span class="name">SIZE</span>
      <div class="segmented" role="group" aria-label={`${tab} text size`}>
        {#each TEXT_SIZES as size (size)}
          <button class:active={shown("text", "size") === size} onclick={() => set("text", "size", size)}>{size.toUpperCase()}</button>
        {/each}
      </div>
      {@render reset("text", "size", "text size")}
    </div>
    <div class="row">
      <span class="name">ALIGN</span>
      <div class="segmented" role="group" aria-label={`${tab} text alignment`}>
        {#each ALIGNS as align (align)}
          <button class:active={shown("text", "align") === align} onclick={() => set("text", "align", align)}>{align.toUpperCase()}</button>
        {/each}
      </div>
      {@render reset("text", "align", "text alignment")}
    </div>
    {@render colour("text", "text", "#e9e4d4")}
    {@render slider("text", "glow", "GLOW", "text glow", MAX_GLOW, " px", 0)}
  </fieldset>
</div>

<style>
  .look-editor {
    display: grid;
    gap: 10px;
    min-width: 0;
  }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .tabs button,
  .segmented button,
  .chip,
  .button-like {
    min-height: 28px;
    padding: 0 8px;
    border: 0;
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .tabs button.active,
  .segmented button.active,
  .chip.active {
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
    color: var(--accent-bright);
  }

  fieldset {
    display: grid;
    gap: 8px;
    min-width: 0;
    margin: 0;
    padding: 10px;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
  }

  legend {
    padding: 0 4px;
    color: var(--accent);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 28px;
  }

  .name {
    flex: 0 0 64px;
    color: var(--muted);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  input[type="text"],
  select {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    min-height: 30px;
    padding: 0 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.84rem var(--font-ui);
  }

  input[type="color"] {
    width: 34px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    cursor: pointer;
  }

  input[type="range"] {
    flex: 1 1 auto;
    min-width: 0;
    accent-color: var(--accent);
  }

  /* An empty setting: the thumb shows the usual value, but the style and theme decide. */
  input.unset {
    opacity: 0.45;
  }

  .amount {
    flex: 0 0 42px;
    color: var(--text);
    font: 600 0.7rem var(--font-mono);
    text-align: right;
  }

  .segmented {
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .segmented button {
    flex: 1 1 0;
    min-width: 0;
    padding: 0 3px;
    overflow: hidden;
    font-size: 0.58rem;
    letter-spacing: 0.02em;
  }

  .chip,
  .button-like {
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .button-like {
    display: inline-flex;
    align-items: center;
  }

  .button-like.busy {
    cursor: progress;
  }

  .file input {
    display: none;
  }

  .thumb {
    width: 44px;
    height: 28px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    object-fit: cover;
  }

  .reset {
    flex: 0 0 auto;
    width: 26px;
    height: 26px;
    margin-left: auto;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
  }

  .reset:hover {
    color: var(--accent-bright);
  }

  .inherit {
    flex: 0 0 auto;
    margin-left: auto;
    color: color-mix(in srgb, var(--background) 27%, color-mix(in srgb, var(--accent) 11%, var(--muted)));
    font: 700 0.56rem var(--font-mono);
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  .hint,
  .problem {
    margin: 0;
    overflow: visible;
    color: var(--muted);
    font-size: 0.78rem;
    text-overflow: clip;
    white-space: normal;
  }

  .problem {
    color: var(--error);
  }
</style>
