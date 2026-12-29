<script lang="ts">
  import { untrack } from "svelte";
  import type { CardData } from "../cards";
  import { isScreen, pageOf, screensOf, skinOf, type Dashboard } from "../dashboards";
  import type { Follow } from "./follow.svelte";
  import { ICONS } from "./icons";
  import Jet from "./Jet.svelte";
  import { read, type State } from "./model";
  import { PAGES, type Page } from "./pages";
  import Sc from "./Sc.svelte";
  import ScBits from "./ScBits.svelte";
  import { textScale } from "../textSize";
  import { widthAtOne } from "./size";
  import { stroke, widthOf } from "./stroke";
  import { worn } from "./worn.svelte";

  /**
   * A dashboard made of screens, on a phone, an upright tablet or in a small window: one screen at a time, as wide as it
   * goes, and a large key for each page. A finger that slides goes to the next one. A key lights up when its page has
   * something to say. It fills its parent.
   */
  let { dashboard, values, data, wide, tall, follow, bar = null }: {
    dashboard: Dashboard;
    values: Record<string, unknown>;
    data: CardData;
    /** The room there is, in pixels. */
    wide: number;
    tall: number;
    follow: Follow;
    /** Alone on a phone's whole screen: what its first line does. */
    bar?: { close: () => void; menu: () => void; night: boolean; dim: () => void } | null;
  } = $props();

  /** Of the kind of its first screen, in the app's theme. */
  const look = $derived(skinOf(dashboard.buttons.find((button) => isScreen(button.card))?.card) ?? "sc"),
    { ship: tint, sel: skin, vars } = $derived(worn.look),
    m = $derived(read(values, data));
  const side = $derived(wide > tall),
    big = $derived(!side && wide >= 700);
  /** TEXT SIZE, as far as a key or a light, five and ten in a row, lets its longest word grow. */
  const letters = (size: number, room: number, longest: number) => Math.max(size, Math.min(size * $textScale, room / (longest * 0.74)));
  /** On its side: half of what the keys leave, and the lights on two lines when their letters are larger. */
  const half = $derived((wide - 178) / 2),
    two = $derived(side && $textScale > 1);
  const sizes = $derived(
    `--more:${$textScale};--word:${letters(big ? 14 : 11, side ? 64 : (wide - 36) / 5 - 8, 7).toFixed(2)}px;--lamp:${(side && !two ? Math.min(10.5, (half - 27) / 10 / 2.8 - 0.7) : letters(wide <= 380 ? 10 : 10.5, two ? half / 5 - 9 : wide / 10 - 7, 4)).toFixed(2)}px`
  );
  const strokes = $derived(Math.max(15, Math.min(15 * $textScale, (15 * ((side ? 74 : (wide - 36) / 5) - 14)) / widthOf("FUEL", 15))));
  const far = $derived((m.ground ?? 0) >= 10000),
    ground = $derived(m.ground === null ? "--" : far ? String(Math.round(m.ground / 1000)) : m.whole(m.ground)),
    moment = $derived(data.live ? m.moment : "WAITING FOR THE GAME");
  /** On its side, what happens has the room the two figures leave it: the time to go is under it. */
  const word = $derived.by(() => {
    if (!side) return "";
    const figures = widthAtOne(m.speedText + ground) * 19 + widthAtOne(far ? "M/SKM" : "M/SM") * 11 * $textScale + 8,
      wideAt = (text: string) => widthAtOne(text) + text.length * 0.05,
      lines = data.live && m.eta ? [moment, m.eta] : [moment];
    return `font-size:${Math.max(9, Math.min(15 * $textScale, (half - 50 - figures) / Math.max(...lines.map(wideAt)), lines.length > 1 ? 15 * (0.5 + 0.5 * $textScale) : 99)).toFixed(2)}px`;
  });
  type Key = Page | "SHIP";
  const KEYS = $derived((look === "sc" && !side && !big ? ["SHIP", ...PAGES.map((p) => p[0])] : [...PAGES.map((p) => p[0])]) as Key[]),
    WORDS: Record<Key, string> = {
      SHIP: "SHIP",
      FLT: "FLIGHT",
      WPN: "WEAPONS",
      DEF: "STATUS",
      FUEL: "FUEL",
      SYS: "SYSTEMS",
      NAV: "NAV",
      LDG: "LANDING",
      MSN: "MISSION",
      PLT: "PILOT"
    };
  let picked = $state<Key | null>(null);
  // Another dashboard opens on its own page.
  $effect(() => {
    void dashboard.id;
    untrack(() => (picked = null));
  });
  /** Its main screen: the one on the left. */
  const first = $derived(pageOf(screensOf(dashboard).at(-1) ?? {})),
    own = $derived((picked && KEYS.includes(picked) ? picked : first) as Key),
    auto = $derived(!!follow.page && follow.page !== own),
    page = $derived((auto ? follow.page : own) as Key);
  const choose = (one: Key) => {
    if (one !== page) follow.pressed(page);
    picked = one;
  };
  const worst = (...all: State[]): State => (all.includes("bad") ? "bad" : all.includes("warn") ? "warn" : "ok"),
    lamp = (code: string) => m.lamp(code)?.state ?? "off";
  const says = $derived({
    DEF: worst(lamp("HIT"), lamp("MISL"), lamp("SHLD")),
    WPN: lamp("WPN"),
    FUEL: worst((m.hyd ?? 100) <= 15 ? "bad" : (m.hyd ?? 100) <= 30 ? "warn" : "ok"),
    SYS: worst(lamp("PWR"), lamp("COOL"), lamp("THR"), lamp("RADR")),
    NAV: lamp("QDRV"),
    LDG: m.gear !== "deployed" && m.gear !== "absent" && (m.ground ?? 999) < 100 && !m.landed ? "warn" : lamp("PROX")
  } as Partial<Record<Key, State>>);
  const go = (by: number) => {
    const at = KEYS.indexOf(page);
    choose(KEYS[(at + by + KEYS.length) % KEYS.length]);
  };
  let from: [number, number] | null = null;
  /** There, a finger turns the ship. */
  const onShip = (e: PointerEvent) => e.target instanceof HTMLCanvasElement;
  const end = (e: PointerEvent) => {
    if (!from) return;
    const x = e.clientX - from[0],
      y = e.clientY - from[1];
    from = null;
    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.6) go(x < 0 ? 1 : -1);
  };
</script>

{#snippet key(one: Key)}{@const s = says[one]}<button
    class="key"
    class:on={page === one}
    class:warn={s === "warn"}
    class:bad={s === "bad"}
    aria-pressed={page === one}
    aria-label={one === "SHIP" ? "Your ship" : PAGES.find((p) => p[0] === one)![1]}
    onclick={() => choose(one)}
    >{#if auto && page === one}<em>AUTO</em>{/if}{#if look === "jet"}{@const w = widthOf(one, strokes)}<svg
        class="ltr"
        width={w + 6}
        height={strokes + 7}
        viewBox={`-3 ${-strokes - 3} ${w + 6} ${strokes + 7}`}><path d={stroke(one, 0, 0, strokes, "s")} /></svg
      >{:else}<svg class="ico" viewBox="0 0 24 24"
        ><path d={one === "SHIP" ? "M12 3l2.4 8 7 4v2.6l-7-1.6-.6 3 1.8 1.6h-7.2L10.2 19l-.6-3-7 1.6V15l7-4z" : ICONS[one]} /></svg
      ><span>{WORDS[one]}</span>{/if}</button
  >{/snippet}
{#snippet screen()}<div
    class="screen"
    role="group"
    aria-label="Slide to change page"
    onpointerdown={(e) => (from = onShip(e) ? null : [e.clientX, e.clientY])}
    onpointerup={end}
    onpointercancel={() => (from = null)}
  >
    {#if page === "SHIP"}<div class="ship"><ScBits {m} kind="disc" {tint} {skin} lone /></div>
      <div class="core"><ScBits {m} kind="core" {tint} {skin} /></div>{:else if look === "jet"}<Jet {m} {page} {tint} bare onpage={choose} />{:else}<Sc
        {m}
        {page}
        {tint}
        {vars}
        bare
        onpage={choose}
      />{/if}
  </div>{/snippet}
{#snippet reads()}<div class="reads" class:danger={m.danger}>
    <div><b>{m.speedText}</b><i>M/S</i></div>
    <strong style={word}
      >{moment}{#if data.live && m.eta}<em>{m.eta}</em>{/if}</strong
    >
    <div>
      <b>{ground}</b><i>{far ? "KM" : "M"}</i>
    </div>
  </div>{/snippet}
{#snippet lamps()}<div class="lamps">
    {#each m.lamps as l (l.code)}<span class={l.state} class:blink={l.flash} title={l.label}>{l.code === "QDRV" ? "QTM" : l.code}</span>{/each}
  </div>{/snippet}
{#snippet top()}<header>
    <button class="out" aria-label="Leave full screen" onclick={bar?.close}>✕</button><button class="name" aria-haspopup="dialog" onclick={bar?.menu}
      ><span>{dashboard.name}</span> ▾</button
    >
    <button class="out" class:lit={bar?.night} aria-label="Dim the screen" aria-pressed={bar?.night} onclick={bar?.dim}>☾</button>
  </header>{/snippet}

<section class={`deck ${look}`} class:side class:big class:two-lines={two} class:alone={bar !== null} class:waiting={!data.live} style={`${vars};${sizes}`} aria-label={dashboard.name}>
  {#if side}
    <div class="keys left">
      {#if bar}<button class="key out" aria-label="Leave full screen" onclick={bar.close}>✕</button>{/if}{#each KEYS.slice(0, 4) as one (one)}{@render key(one)}{/each}
    </div>
    <div class="two">
      <div class="mid">
        {@render reads()}
        <div class="half">
          {#if look === "sc"}<ScBits {m} kind="disc" {tint} {skin} lone />{:else}<Jet
              {m}
              page={page === "FLT" ? "DEF" : "FLT"}
              {tint}
              bare
              onpage={() => {}}
            />{/if}
        </div>
        {@render lamps()}
      </div>
      {@render screen()}
    </div>
    <div class="keys right">
      {#each KEYS.slice(4) as one (one)}{@render key(one)}{/each}
    </div>
  {:else}
    {#if bar}{@render top()}{/if}{@render reads()}{#if big}<div class="above">
        {#if look === "sc"}<ScBits {m} kind="disc" {tint} {skin} lone /><ScBits {m} kind="core" {tint} {skin} />{:else}<Jet
            {m}
            page={page === "FLT" ? "WPN" : "FLT"}
            {tint}
            bare
            onpage={() => {}}
          /><Jet {m} page={page === "DEF" ? "WPN" : "DEF"} {tint} bare onpage={() => {}} />{/if}
      </div>{/if}{@render screen()}{@render lamps()}
    <div class="keys">
      {#each KEYS as one, i (one)}{@render key(one)}{#if look === "jet" && i === 6}<span class="key blank"></span>{/if}{/each}
    </div>
  {/if}
</section>

<style>
  .deck {
    position: relative;
    display: grid;
    height: 100%;
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 50px minmax(0, 1fr) 26px auto;
    gap: 6px;
    padding: 4px 6px 8px;
    overflow: hidden;
    background: var(--frame);
    color: var(--v);
    font-family: Electrolize, Rajdhani, sans-serif;
    user-select: none;
    -webkit-user-select: none;
  }
  .alone {
    grid-template-rows: 44px 50px minmax(0, 1fr) 26px auto;
  }
  .waiting .screen,
  .waiting .half,
  .waiting .above,
  .waiting .lamps {
    opacity: 0.45;
  }
  .big {
    grid-template-rows: 64px minmax(0, 0.8fr) minmax(0, 1fr) 32px auto;
  }
  .big.alone {
    grid-template-rows: 48px 64px minmax(0, 0.8fr) minmax(0, 1fr) 32px auto;
  }
  .deck.side {
    grid-template-columns: 74px minmax(0, 1fr) 74px;
    grid-template-rows: minmax(0, 1fr);
  }
  .mid {
    display: grid;
    min-width: 0;
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: calc(32px * (0.5 + 0.5 * var(--more, 1))) minmax(0, 1fr) 20px;
    gap: 4px;
  }
  .two-lines .mid {
    grid-template-rows: calc(32px * (0.5 + 0.5 * var(--more, 1))) minmax(0, 1fr) 40px;
  }
  .two-lines .lamps {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .two {
    display: grid;
    min-height: 0;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 6px;
  }
  .half,
  .two .screen,
  .above > :global(*) {
    min-width: 0;
    min-height: 0;
  }
  .above {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    min-height: 0;
  }
  header {
    display: flex;
    align-items: center;
  }
  header button {
    height: 44px;
    min-width: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--v);
    font:
      400 calc(15px * var(--more, 1)) Electrolize,
      sans-serif;
    cursor: pointer;
    touch-action: manipulation;
  }
  header .name {
    display: flex;
    min-width: 0;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 6px;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  .name span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .out {
    font-size: 19px !important;
  }
  .lit {
    color: var(--sel) !important;
  }
  .reads {
    display: grid;
    align-items: center;
    grid-template-columns: 1fr auto 1fr;
    gap: 10px;
    padding: 0 12px;
    border: 1px solid var(--n);
    border-radius: 4px;
    background: linear-gradient(color-mix(in srgb, var(--sel) 13%, transparent), transparent);
  }
  .reads b {
    font-size: calc(25px * (0.5 + 0.5 * var(--more, 1)));
    font-weight: 400;
  }
  .reads i {
    margin-left: 4px;
    color: var(--l);
    font-size: calc(11px * var(--more, 1));
    font-style: normal;
  }
  .reads div:last-child {
    text-align: right;
  }
  .reads strong {
    font-size: calc(15px * var(--more, 1));
    font-weight: 400;
    letter-spacing: 0.05em;
    text-align: center;
  }
  .reads em {
    margin-left: 8px;
    color: var(--sel);
    font-style: normal;
  }
  .danger {
    border-color: var(--bad);
    background: var(--bad);
    color: #160500;
  }
  .danger i,
  .danger em {
    color: #160500;
  }
  .side .reads b {
    font-size: 19px;
  }
  .side .reads strong {
    line-height: 1.05;
    white-space: nowrap;
  }
  .side .reads em {
    display: block;
    margin: 0;
  }
  .big .reads b {
    font-size: calc(34px * (0.6 + 0.4 * var(--more, 1)));
  }
  .screen {
    min-width: 0;
    min-height: 0;
    touch-action: pan-y;
  }
  .screen:has(.ship) {
    display: grid;
    grid-template-rows: minmax(0, 1.12fr) minmax(0, 1fr);
    gap: 4px;
  }
  .ship,
  .core {
    min-height: 0;
  }
  .lamps {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: 3px;
  }
  .lamps span {
    display: grid;
    place-items: center;
    border: 1px solid var(--n);
    border-radius: 3px;
    background: color-mix(in srgb, var(--rim) 25%, var(--frame));
    color: var(--l);
    font-size: var(--lamp, 10.5px);
  }
  .lamps .ok {
    border-color: color-mix(in srgb, var(--sel) 55%, transparent);
    color: var(--v);
  }
  .lamps .warn {
    background: var(--warn);
    color: #1b1000;
  }
  .lamps .bad {
    background: var(--bad);
    color: #1b0400;
  }
  .keys {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
  }
  .side .keys {
    grid-template-columns: 1fr;
    grid-auto-rows: minmax(0, 1fr);
    gap: 5px;
  }
  .key {
    position: relative;
    display: grid;
    min-width: 0;
    min-height: 54px;
    place-content: center;
    place-items: center;
    gap: 3px;
    padding: 0;
    border: 1px solid var(--n);
    border-radius: 5px;
    background: linear-gradient(color-mix(in srgb, var(--sel) 15%, #0d1417), #0a1013);
    color: var(--l);
    font:
      400 var(--word, 11px) Electrolize,
      sans-serif;
    letter-spacing: 0.02em;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .side .key {
    min-height: 0;
  }
  .big .key {
    min-height: 66px;
  }
  .ico {
    width: 21px;
    height: 21px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .key.on {
    border-color: var(--sel);
    background: color-mix(in srgb, var(--sel) 34%, #0a1013);
    color: var(--v);
  }
  .key:active {
    background: color-mix(in srgb, var(--sel) 50%, #0a1013);
  }
  .key.warn::after,
  .key.bad::after {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--warn);
    content: "";
  }
  .key.bad {
    border-color: var(--bad);
  }
  .key.bad::after {
    background: var(--bad);
  }
  .key em {
    position: absolute;
    top: -4px;
    left: 50%;
    padding: 1px 6px;
    border-radius: 2px;
    background: var(--sel);
    color: #021016;
    font:
      400 calc(10px * var(--more, 1)) / 1.25 Electrolize,
      sans-serif;
    letter-spacing: 0.06em;
    transform: translateX(-50%);
  }
  .jet .key {
    border-color: #4a5054;
    border-radius: 4px;
    background: linear-gradient(#2c3134, #1b1e20);
    box-shadow: inset 0 1px #ffffff14;
  }
  .ltr {
    overflow: visible;
    fill: none;
    stroke: #c9ced1;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.8;
  }
  .jet .key.on {
    border-color: var(--sel);
  }
  .jet .key.on .ltr {
    stroke: var(--sel);
  }
  .jet .blank {
    opacity: 0.45;
    cursor: default;
  }
  @media (max-width: 380px) {
    .lamps {
      gap: 2px;
    }
  }
  .blink {
    animation: blink 0.8s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.4;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blink {
      animation: none;
    }
  }
</style>
