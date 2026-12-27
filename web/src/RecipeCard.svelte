<script module lang="ts">
  import { SvelteMap } from "svelte/reactivity";

  /** The quality of each part's material, by blueprint, kept while the app is open; a new one starts at the last ALL AT. */
  const kept = new SvelteMap<string, number[]>();
  let last = $state(750);
</script>

<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import { amountText, BEST_QUALITY, craftTimeText, effectAt, HOW_TEXTS, QUALITY_STEPS, qualityNote, recipeText, spotsOf, type Crafting, type CraftPart, type CraftRecipe } from "./crafting";

  /** One blueprint: what each part takes, where that is mined, and what its quality changes. */
  let {
    recipe,
    data,
    kind,
    where,
    chosen,
    onpick
  }: {
    recipe: CraftRecipe;
    data: Crafting;
    kind: string;
    /** WHERE: the places of the other systems are dimmed; null for everywhere. */
    where: string | null;
    chosen: boolean;
    /** Null on the phone: it only shows the list. */
    onpick: (() => void) | null;
  } = $props();

  const FIRST_PLACES = 4;
  const wide = new SvelteSet<string>();

  const qualities = $derived(kept.get(recipe.key) ?? recipe.parts.map(() => last));
  const same = $derived(qualities.every((quality) => quality === qualities[0]) ? qualities[0] : null);
  const note = $derived(qualityNote(recipe));
  const heading = $derived([kind, recipeText(recipe)].filter(Boolean).join(" · ").toUpperCase());

  function setAll(quality: number) {
    last = quality;
    kept.set(recipe.key, recipe.parts.map(() => quality));
  }
  const setOne = (at: number, quality: number) => kept.set(recipe.key, qualities.map((known, index) => (index === at ? quality : known)));

  /** Those of the chosen system first. */
  function spots(material: string) {
    const all = spotsOf(data.places, material);
    return where ? [...all].sort((a, b) => Number(b.system === where) - Number(a.system === where)) : all;
  }
  const least = (part: CraftPart) => Math.min(...part.materials.map((material) => material.least));
</script>

<section class="recipe" aria-label={recipe.name}>
  <div class="recipe-head">
    <div class="title"><h2>{recipe.name}</h2><p>{heading}{recipe.given ? " · EVERYONE HAS IT" : ""}</p></div>
    <div class="time"><b>{craftTimeText(recipe.seconds)}</b><small>TO CRAFT</small></div>
    {#if onpick}<button class="button pick" class:accent-button={!chosen} aria-pressed={chosen} onclick={onpick}>{chosen ? "✓ ON THE LIST" : "+ TO CRAFT"}</button>{/if}
  </div>
  <div class="set-all" role="group" aria-label="Quality of every material">
    <span>ALL AT</span>
    <div class="steps">
      {#each QUALITY_STEPS as step (step)}<button class:active={same === step} aria-pressed={same === step} onclick={() => setAll(step)}>{step}</button>{/each}
    </div>
  </div>
  {#if recipe.pick}<p class="note">ANY {recipe.pick} OF THESE {recipe.parts.length} PARTS ARE ENOUGH. The list counts the first {recipe.pick}.</p>{/if}
  <div class="parts">
    {#each recipe.parts as part, at (at)}
      {@const quality = qualities[at] ?? last}
      <section class="part">
        <div class="takes">
          <p class="sub">{part.name.toUpperCase()}{part.materials.length > 1 ? " · ONE OF" : ""}</p>
          {#each part.materials as material (material.name)}
            <strong>{material.name}</strong><span class="amount">{amountText(material)}</span>
          {/each}
        </div>
        <div class="mined">
          {#each part.materials as material (material.name)}
            {@const all = spots(material.name)}
            {@const open = wide.has(material.name)}
            <p class="sub">{all.length ? `MINE IT ${[...new Set(all.map((spot) => HOW_TEXTS[spot.how]))].join(" OR ")}` : "WHERE"}{part.materials.length > 1 ? ` · ${material.name.toUpperCase()}` : ""}</p>
            <div class="spots">
              {#each open ? all : all.slice(0, FIRST_PLACES) as spot (`${spot.place} ${spot.how}`)}
                <span class="spot" class:trace={!spot.share} class:off={where !== null && spot.system !== where} title={`${spot.system} · ${HOW_TEXTS[spot.how].toLowerCase()}`}>{spot.place}<small>{spot.share ? `${spot.share} %` : "TRACES"}</small></span>
              {/each}
              {#if data.lagrange.has(material.name)}<span class="spot trace" title="The game's files do not say which ones">Some Lagrange points</span>{/if}
              {#if !all.length && !data.lagrange.has(material.name)}<span class="note">Not in the game's mining lists.</span>{/if}
              {#if all.length > FIRST_PLACES && !open}<button class="more" onclick={() => wide.add(material.name)}>+ {all.length - FIRST_PLACES} MORE</button>{/if}
            </div>
          {/each}
        </div>
        <div class="own">
          <label>
            QUALITY
            <input type="range" min="0" max={BEST_QUALITY} step="10" value={quality} aria-label={`Quality of the ${part.materials.map((material) => material.name).join(" or ")}`} oninput={(event) => setOne(at, event.currentTarget.valueAsNumber)} />
            <b>{quality}</b>
          </label>
          <div class="effects">
            {#if quality < least(part)}
              <div class="bad">Refused below quality {least(part)}</div>
            {:else}
              {#each part.effects as effect, index (index)}
                {@const change = effectAt(effect, quality)}
                <div>{effect.stat}<b class:good={change.good === true} class:bad={change.good === false}>{change.text}</b></div>
              {:else}
                <span class="note">The quality changes nothing.</span>
              {/each}
            {/if}
          </div>
        </div>
      </section>
    {/each}
  </div>
  {#if recipe.twins}<p class="note">Another blueprint of the same name takes something else: check it at the fabricator.</p>{/if}
  {#if note}<p class={note.refused ? "refused" : "note"}>{note.text}</p>{/if}
</section>

<style>
  .recipe {
    display: grid;
    gap: 14px;
    min-width: 0;
    padding: 14px 16px 16px;
    border: 1px solid var(--edge-soft);
    border-left: 3px solid var(--accent);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .recipe-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 18px;
  }

  h2 {
    margin: 0;
    color: var(--text);
    font: var(--display-weight) 1.35rem var(--font-display);
    overflow-wrap: anywhere;
  }

  .title {
    min-width: 0;
  }

  .title p {
    margin: 3px 0 0;
    color: var(--muted);
    font: 600 0.66rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .time {
    display: grid;
    padding-left: 18px;
    border-left: 1px solid var(--edge);
  }

  .time b {
    color: var(--accent-bright);
    font: var(--display-weight) 1.15rem var(--font-display);
  }

  .time small {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .pick {
    margin-left: auto;
  }

  .set-all {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin: -4px 0 -6px;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .steps {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .steps button {
    padding: 5px 11px;
    border: 0;
    border-right: 1px solid var(--edge-soft);
    background: none;
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    cursor: pointer;
  }

  .steps button:last-child {
    border-right: 0;
  }

  .steps button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  .parts {
    display: grid;
    gap: 8px;
    container-type: inline-size;
  }

  .part {
    display: grid;
    grid-template-columns: minmax(130px, 0.8fr) minmax(0, 1.6fr) minmax(230px, 1.2fr);
    align-items: center;
    gap: 8px 20px;
    padding: 12px 14px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel-deep);
  }

  .part > div {
    min-width: 0;
  }

  .sub {
    margin: 0 0 4px;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .spots + .sub {
    margin-top: 8px;
  }

  .takes strong {
    display: block;
    font: 600 1.02rem var(--font-ui);
  }

  .amount {
    display: block;
    margin-top: 2px;
    color: var(--accent-bright);
    font: 600 0.78rem var(--font-mono);
  }

  .amount + strong {
    margin-top: 6px;
  }

  .spots {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .spot {
    display: inline-flex;
    align-items: baseline;
    gap: 7px;
    padding: 3px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    font: 400 0.8rem var(--font-ui);
    white-space: nowrap;
  }

  .spot small {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
  }

  .spot.trace {
    border-style: dashed;
    color: var(--muted);
  }

  .spot.off {
    opacity: 0.45;
  }

  .more {
    border: 0;
    background: none;
    color: var(--accent);
    font: 600 0.64rem var(--font-mono);
    cursor: pointer;
  }

  .own {
    display: grid;
    gap: 7px;
  }

  .own label {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 44px;
    align-items: center;
    gap: 10px;
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .own input {
    width: 100%;
    margin: 0;
    accent-color: var(--accent);
  }

  .own label b {
    color: var(--accent-bright);
    font: var(--display-weight) 1.1rem var(--font-display);
    text-align: right;
  }

  .effects {
    display: grid;
    gap: 3px;
  }

  .effects div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font: 400 0.84rem var(--font-ui);
  }

  .effects b {
    font: 700 0.9rem var(--font-mono);
    white-space: nowrap;
  }

  .good {
    color: var(--signal);
  }

  .bad {
    color: var(--error);
  }

  .note,
  .refused {
    margin: 0;
    color: var(--muted);
    font: 600 0.66rem/1.5 var(--font-mono);
    letter-spacing: 0.04em;
  }

  .refused {
    padding: 7px 10px;
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--warning) 12%, transparent);
    color: var(--warning);
  }

  @container (max-width: 760px) {
    .part {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
    }

    .mined {
      grid-row: 2;
      grid-column: 1 / -1;
    }
  }

  @container (max-width: 460px) {
    .part {
      grid-template-columns: minmax(0, 1fr);
    }

    .mined {
      grid-row: auto;
    }

    .spot {
      white-space: normal;
    }
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
