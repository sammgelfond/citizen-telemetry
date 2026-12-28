<script lang="ts">
  import type { CardData } from "../cards";
  import { DASHBOARD_STYLES, type DashboardStyleId } from "../dashboardStyle";
  import { screensOf } from "../dashboards";
  import { VIEW_NAMES } from "../dashboardViews";
  import { RULES, type When } from "../mfd/pages";
  import { desk } from "./desk.svelte";
  import Preview from "./Preview.svelte";

  /** DASHBOARDS ▾: ORIGINAL and BRIDGE, the player's own, what makes a new one, and what the screens do by themselves. */
  let { style = "original", onstyle = () => {}, values, data }: {
    /** On the PC. */
    style?: DashboardStyleId;
    onstyle?: (style: DashboardStyleId) => void;
    values: Record<string, unknown>;
    data: CardData;
  } = $props();

  let deleting = $state<string | null>(null);
  let exported = $state(false);
  let input = $state<HTMLInputElement>();
  const mine = $derived(desk.mine);
  const auto = $derived(mine?.auto ?? { on: false, not: [] });
  const swap = (when: When) => desk.setAuto({ ...auto, not: auto.not.includes(when) ? auto.not.filter((one) => one !== when) : [...auto.not, when] });

  async function importFile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) await desk.importFile(file);
  }
</script>

<div class="head">
  <b>DASHBOARDS</b>
  {#if !desk.phone}
    <button class="button" disabled={desk.busy || desk.full} title="An empty one, to fill from INSERT" onclick={() => void desk.blank()}>+ EMPTY</button>
    <button class="button" disabled={desk.busy || desk.full} title="A dashboard someone gave you" onclick={() => input?.click()}>IMPORT…</button>
    <input bind:this={input} type="file" accept=".json,application/json" hidden onchange={importFile} />
    {#if desk.gallery}<button class="button accent-button" title="Dashboards to try and take, ours and the players', and where to share yours" onclick={() => { desk.menu = false; desk.gallery?.(null); }}>★ GALLERY</button>{/if}
  {/if}
</div>

{#if desk.phone}
  <button class="old" class:on={!mine} aria-pressed={!mine} onclick={() => void desk.show(null, desk.view)}><strong>CARDS</strong><small>One under the other, as laid out on the PC.</small></button>
{:else}
  <div class="two">
    {#each DASHBOARD_STYLES as one (one.id)}
      {@const on = !mine && one.id === style}
      <button class="old" class:on aria-pressed={on} onclick={() => { onstyle(one.id); void desk.show(null, desk.view); }}><strong>{one.label}</strong><small>{one.hint}</small></button>
    {/each}
  </div>
{/if}

{#if desk.all.dashboards.length}
  <div class="two">
    {#each desk.all.dashboards as one (one.id)}
      <article class:on={one.id === mine?.id}>
        <button class="see" aria-pressed={one.id === mine?.id} onclick={() => void desk.show(one)}>
          <Preview dashboard={one} {values} {data} />
          <span><strong>{one.name}</strong><small>{VIEW_NAMES[one.view]}</small></span>
        </button>
        {#if !desk.phone}
          <div>
            <button disabled={desk.busy} onclick={() => void desk.edit(one)}>EDIT</button>
            <button disabled={desk.busy || desk.full} onclick={() => void desk.add(one, "stay")}>COPY</button>
            {#if desk.gallery}<button disabled={one.buttons.length === 0} title="Puts it in the GALLERY, for every player" onclick={() => { desk.menu = false; desk.gallery?.(one.id); }}>SHARE</button>{/if}
            <button disabled={desk.busy} title="Writes it in a file, to keep a copy or give it to someone" onclick={async () => (exported = await desk.exportFile(one))}>EXPORT</button>
            <button disabled={desk.busy} class:sure={deleting === one.id} onclick={() => { if (deleting !== one.id) deleting = one.id; else { deleting = null; void desk.remove(one); } }}>{deleting === one.id ? "SURE?" : "DELETE…"}</button>
          </div>
        {/if}
      </article>
    {/each}
  </div>
{:else if desk.phone}
  <p>Yours come here by themselves: on the PC, open DASHBOARDS ▾ in the DASHBOARD tab.</p>
{:else}
  <p>{desk.gallery ? "Take one in the GALLERY and change it, or start from an empty one." : "The GALLERY has some to take: it opens from the app's main window."} ORIGINAL and BRIDGE keep your layouts.</p>
{/if}

{#if desk.message}
  <p class="said" class:bad={desk.message.bad} role="status">{desk.message.text}{#if exported && !desk.message.bad}<button class="button" onclick={() => void desk.showFile()}>SHOW FILE</button>{/if}</p>
{/if}

{#if mine && !desk.phone && screensOf(mine).length}
  <div class="auto">
    <button class="flip" role="switch" aria-checked={auto.on} onclick={() => desk.setAuto({ ...auto, on: !auto.on })}>
      <i></i>
      <span><strong>SCREENS THAT CHANGE BY THEMSELVES</strong><small>One screen of {mine.name} shows the page you need, then goes back to yours. Press a page and it stays.</small></span>
    </button>
    {#if auto.on}
      <div class="when">
        {#each RULES as rule (rule.when)}
          {@const on = !auto.not.includes(rule.when)}
          <button aria-pressed={on} class:on onclick={() => swap(rule.when)}><b>{on ? "✓" : ""}</b><span>{rule.says}</span><em>{rule.shows}</em></button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

{#if data.shipImages}<small class="credit">SHIP MODELS AND PHOTOS: FLEETYARDS.NET</small>{/if}

<style>
  .credit {
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.05em;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .head b {
    margin-right: auto;
    color: var(--accent-bright);
    font: 700 0.8rem var(--font-mono);
    letter-spacing: 0.1em;
  }
  .two {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  article,
  .old {
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
  }
  .old {
    display: grid;
    align-content: start;
    gap: 3px;
    padding: 9px 12px;
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }
  .on {
    border-color: var(--accent-bright);
  }
  .old:hover,
  article:hover {
    border-color: var(--accent);
  }
  strong {
    font: 700 0.85rem var(--font-ui);
    letter-spacing: 0;
  }
  small {
    color: var(--muted);
    font: 500 0.76rem/1.35 var(--font-ui);
    letter-spacing: 0;
  }
  .see {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }
  .see span {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 10px;
  }
  .see strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .see small {
    flex: none;
    font: 700 0.62rem var(--font-mono);
  }
  article > div {
    display: flex;
    border-top: 1px solid var(--edge);
  }
  article > div button {
    flex: 1;
    min-height: 30px;
    padding: 0;
    border: 0;
    border-right: 1px solid var(--edge);
    background: none;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.04em;
  }
  article > div button:last-child {
    border-right: 0;
  }
  article > div button:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--text);
  }
  article > div button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  article > div .sure {
    background: color-mix(in srgb, var(--error) 22%, transparent);
    color: var(--ink-hot);
  }
  p {
    margin: 0;
    color: var(--muted);
    font: 500 0.85rem/1.4 var(--font-ui);
    letter-spacing: 0;
  }
  .said {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    color: var(--ink-good);
    overflow-wrap: anywhere;
  }
  .said.bad {
    color: var(--ink-error);
  }
  .auto {
    display: grid;
    gap: 10px;
    padding: 9px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
  }
  .flip {
    display: flex;
    min-height: 44px;
    align-items: center;
    gap: 13px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }
  .flip > i {
    position: relative;
    width: 42px;
    height: 22px;
    flex: none;
    border: 1px solid var(--edge);
    border-radius: 12px;
    background: var(--background);
  }
  .flip > i::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--muted);
    content: "";
  }
  .flip[aria-checked="true"] > i {
    border-color: var(--signal);
    background: color-mix(in srgb, var(--signal) 35%, transparent);
  }
  .flip[aria-checked="true"] > i::after {
    left: 23px;
    background: var(--signal);
  }
  .flip span {
    display: grid;
    gap: 3px;
  }
  .when {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 6px;
  }
  .when button {
    display: grid;
    min-height: 46px;
    grid-template-columns: 18px minmax(0, 1fr);
    align-items: center;
    gap: 1px 8px;
    padding: 6px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: none;
    color: var(--muted);
    cursor: pointer;
    text-align: left;
  }
  .when b {
    grid-row: span 2;
    color: var(--signal);
    font: 700 0.95rem var(--font-ui);
  }
  .when span {
    font: 600 0.74rem var(--font-ui);
  }
  .when em {
    font: 700 0.8rem var(--font-ui);
    font-style: normal;
  }
  .when em::before {
    content: "→ ";
  }
  .when .on {
    border-color: color-mix(in srgb, var(--signal) 55%, var(--edge));
    color: var(--text);
  }
</style>
