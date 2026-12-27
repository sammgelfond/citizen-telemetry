<script lang="ts">
  import { untrack } from "svelte";
  import ThemeFrame from "./ThemeFrame.svelte";
  import { allTokens, derive, fixTheme, surpriseTheme, themeBases, themeProblems, TOKEN_NAMES, typedColor, type Base, type ThemeProblem } from "./themeMaker";
  import { BANDS, BARS, CORNERS, GROUNDS, LETTERS, MAX_THEME_NAME, parseThemes, type ColorToken, type Look, type MadeTheme, type Shape } from "./themeShapes";

  /**
   * THEME MAKER (SETTINGS → APPEARANCE, PC only): the player's own colours, letters and corners for the whole app, seen at
   * once on the real cards of the DASHBOARD, in a frame (ThemeFrame.svelte). It says what would be hard to
   * read, or make a danger easy to miss, and repairs it; it never forbids it.
   */
  let { theme, look, shipImages, shipImagesCleared, onsaved, onclose }: {
    /** The one to change; null for a new one. */
    theme: MadeTheme | null;
    /** The look a new one starts from: the theme worn. */
    look: Base;
    shipImages: boolean;
    shipImagesCleared: number;
    onsaved: (theme: MadeTheme) => void;
    onclose: () => void;
  } = $props();

  const LISTS: { title: string; name: keyof Shape; list: readonly { id: string }[] }[] = [
    { title: "LETTERS", name: "letters", list: LETTERS },
    { title: "CORNERS", name: "corners", list: CORNERS },
    { title: "BACKGROUND", name: "ground", list: GROUNDS },
    { title: "BAND UNDER THE TOP BAR", name: "band", list: BANDS },
    { title: "CARD TITLES", name: "bars", list: BARS }
  ];
  const labelOf = (id: string) => (id === "exo" ? "EXO 2" : id.toUpperCase());
  const bases = themeBases();

  const first = untrack(() => theme ?? { ...look.look, id: "", name: "" });
  let name = $state(first.name);
  let made = $state.raw<Look>({ letters: first.letters, corners: first.corners, ground: first.ground, band: first.band, bars: first.bars, colors: first.colors });
  let base = $state(untrack(() => (theme ? "" : look.id)));
  // Colours of one's own choice for the cards or the lines: they would be lost in the short list.
  let every = $state(untrack(() => theme !== null && JSON.stringify(derive(theme.colors)) !== JSON.stringify(theme.colors)));
  let trouble = $state(false);
  let changed = $state(false);
  let leaving = $state(false);
  let saving = $state(false);
  let problem = $state("");

  const wrongs = $derived(themeProblems(made.colors));
  const badTokens = $derived(new Set(wrongs.flatMap(({ tokens }) => tokens)));

  function set(next: Partial<Look>, from = ""): void {
    made = { ...made, ...next };
    base = from;
    changed = true;
    leaving = false;
    problem = "";
  }
  function color(token: ColorToken, value: string): void {
    const colors = { ...made.colors, [token]: value };
    set({ colors: every ? colors : derive(colors) });
  }
  const fix = (what: ThemeProblem["what"]) => set({ colors: fixTheme(made.colors, what, !every) });

  function typed(token: ColorToken, input: HTMLInputElement): void {
    const value = typedColor(input.value);
    if (value) color(token, value);
    input.value = made.colors[token];
  }

  // --- the end ---------------------------------------------------------------------------------------------------------

  async function save(): Promise<void> {
    saving = true;
    problem = "";
    try {
      const response = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: { ...made, id: theme?.id ?? null, name: name.trim() || "MY THEME" } })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      const saved = parseThemes(data).find((one) => one.id === data.id);
      if (!saved) throw new Error("The theme was not saved.");
      onsaved(saved);
    } catch (reason) {
      problem = reason instanceof Error ? reason.message : String(reason);
    } finally {
      saving = false;
    }
  }

  /** A theme being made is not lost by one press. */
  function leave(): void {
    if (changed && !leaving) leaving = true;
    else onclose();
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape") { event.preventDefault(); leave(); } }} />

<div class="page" role="dialog" aria-modal="true" aria-labelledby="maker-title">
  <header>
    <div>
      <p>SETTINGS · APPEARANCE</p>
      <h2 id="maker-title">THEME MAKER</h2>
    </div>
    <input class="name" maxlength={MAX_THEME_NAME} placeholder="MY THEME" aria-label="Its name" bind:value={() => name, (value) => { name = value.toUpperCase(); changed = true; }} />
    <span class="grow"></span>
    {#if problem}<span class="problem" role="alert">{problem}</span>{/if}
    {#if leaving}
      <span class="problem" role="alert">Your changes are not saved.</span>
      <button class="button" onclick={onclose}>LEAVE WITHOUT SAVING</button>
      <button class="button" onclick={() => (leaving = false)}>KEEP WORKING</button>
    {:else}
      <button class="button" title="A new palette each time, always readable" onclick={() => set(surpriseTheme())}>✦ SURPRISE ME</button>
      <button class="button" onclick={leave}>CANCEL</button>
    {/if}
    <button class="button accent-button" disabled={saving} onclick={() => void save()}>{saving ? "SAVING…" : "SAVE AND WEAR IT"}</button>
  </header>

  <div class="maker">
    <div class="tools">
      <section>
        <h3>START FROM</h3>
        <div class="bases">
          {#each bases as one (one.id)}
            {@const { panel, edge, accent } = one.look.colors}
            <button class:on={base === one.id} aria-pressed={base === one.id} style={`--p:${panel};--e:${edge};--a:${accent}`} onclick={() => set(one.look, one.id)}>{one.label}</button>
          {/each}
        </div>
      </section>

      <section>
        <h3>
          COLOURS
          <span class="choice" role="group" aria-label="How many colours to choose">
            <button class:active={!every} aria-pressed={!every} onclick={() => (every = false)}>SIMPLE</button>
            <button class:active={every} aria-pressed={every} onclick={() => (every = true)}>EVERY ONE</button>
          </span>
        </h3>
        {#each allTokens(every) as token (token)}
          {@const { name: label, hint } = TOKEN_NAMES[token]}
          <div class="colour" class:bad={badTokens.has(token)}>
            <input type="color" value={made.colors[token]} aria-label={label} oninput={(event) => color(token, event.currentTarget.value)} />
            <div><b>{label}</b><small>{hint}</small></div>
            <input class="code" maxlength="7" spellcheck="false" value={made.colors[token]} aria-label={`${label}, as a code`} onchange={(event) => typed(token, event.currentTarget)} />
          </div>
        {/each}
        {#if !every}<p class="note">The cards, lines and quiet text follow by themselves.</p>{/if}
      </section>

      <section>
        <h3>SHAPE</h3>
        {#each LISTS as { title, name: key, list } (key)}
          <div class="option">
            <span>{title}</span>
            <span class="choice" role="group" aria-label={title}>
              {#each list as { id } (id)}
                <button class:active={made[key] === id} aria-pressed={made[key] === id} onclick={() => set({ [key]: id })}>{labelOf(id)}</button>
              {/each}
            </span>
          </div>
        {/each}
      </section>
    </div>

    <div class="look">
      <div class="over">
        <span class="choice" role="group" aria-label="What the picture shows">
          <button class:active={!trouble} aria-pressed={!trouble} onclick={() => (trouble = false)}>ALL IS WELL</button>
          <button class:active={trouble} aria-pressed={trouble} onclick={() => (trouble = true)}>IN TROUBLE</button>
        </span>
        <span class="grow"></span>
        <small>THE REAL DASHBOARD, WITH MADE-UP VALUES</small>
      </div>
      {#if wrongs.length}
        <div class="read wrong" role="status">
          {#each wrongs as { what, text } (what)}
            <div><span>⚠ {text}</span><button class="button" onclick={() => fix(what)}>FIX IT</button></div>
          {/each}
        </div>
      {:else}
        <div class="read" role="status">✓ Everything can be read, and a danger cannot be missed.</div>
      {/if}
      <ThemeFrame look={made} {trouble} {shipImages} {shipImagesCleared} />
    </div>
  </div>
</div>

<style>
  .page {
    position: fixed;
    inset: 0;
    z-index: 900;
    overflow: auto;
    background: var(--pattern), var(--background);
  }

  header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    padding: 12px 18px;
    border-bottom: 1px solid var(--edge);
    background: var(--panel);
  }

  header p {
    margin: 0;
    color: var(--accent);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  h2 {
    margin: 2px 0 0;
    font: 700 1.4rem var(--font-ui);
    letter-spacing: 0.03em;
  }

  .grow {
    flex: 1;
  }

  .problem {
    color: var(--ink-error);
    font: 600 0.84rem var(--font-ui);
  }

  .name,
  .code {
    box-sizing: border-box;
    min-width: 0;
    padding: 9px 11px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.86rem var(--font-ui);
  }

  .name {
    width: 250px;
    margin-left: 8px;
  }

  .maker {
    display: grid;
    grid-template-columns: 384px minmax(0, 1fr);
    align-items: start;
    gap: 14px;
    padding: 14px 18px;
  }

  .tools {
    display: grid;
    gap: 10px;
    min-width: 0;
  }

  section {
    padding: 12px 13px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 32px;
    margin: 0 0 6px;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .bases {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .bases button {
    padding: 8px 6px;
    border: 1px solid var(--e);
    border-radius: calc(4px * var(--round));
    background: var(--p);
    color: var(--a);
    font: 700 0.74rem var(--font-ui);
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .bases button.on,
  .bases button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .colour {
    display: grid;
    grid-template-columns: 38px minmax(0, 1fr) 88px;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    border-top: 1px solid var(--edge-soft);
  }

  h3 + .colour,
  h3 + .option {
    border-top: 0;
  }

  .colour input[type="color"] {
    width: 38px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: none;
    cursor: pointer;
  }

  .colour input[type="color"]::-webkit-color-swatch-wrapper {
    padding: 2px;
  }

  .colour input[type="color"]::-webkit-color-swatch {
    border: 0;
    border-radius: calc(2px * var(--round));
  }

  .colour b,
  .colour small {
    display: block;
  }

  .colour b {
    font: 700 0.86rem var(--font-ui);
  }

  .colour small,
  .note,
  .over small {
    color: var(--muted);
    font: 0.76rem var(--font-ui);
  }

  .colour.bad b {
    color: var(--ink-error);
  }

  .code {
    width: 88px;
    padding: 6px 7px;
    font: 600 0.76rem var(--font-mono);
  }

  .note {
    margin: 6px 0 0;
  }

  .option {
    display: grid;
    justify-items: start;
    gap: 5px;
    padding: 8px 0;
    border-top: 1px solid var(--edge-soft);
  }

  .option > span:first-child {
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .option .choice {
    flex-wrap: wrap;
    max-width: 100%;
  }

  .look {
    position: sticky;
    top: 82px;
    display: grid;
    gap: 10px;
    min-width: 0;
  }

  .over {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .read {
    display: grid;
    gap: 7px;
    padding: 10px 13px;
    border: 1px solid var(--signal);
    border-left-width: 4px;
    border-radius: calc(5px * var(--round));
    background: var(--panel);
    font: 600 0.88rem/1.4 var(--font-ui);
  }

  .read.wrong {
    border-color: var(--warning);
  }

  .read div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  @media (max-width: 1000px) {
    .maker {
      grid-template-columns: minmax(0, 1fr);
    }

    .look {
      position: static;
      order: -1;
    }
  }
</style>
