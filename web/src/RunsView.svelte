<script lang="ts" module>
  /** Kept while the app runs. */
  const kept = $state({ show: "all" as "all" | "session" | "wins" });
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import { gainText } from "./logbook";
  import { bestOf, bestWays, byDay, goneNow, heldNow, hourOf, inLastDays, lastDays, loadText, placeName, runWay, scuText, sumOf, type Book, type Load, type Run, type Traded } from "./runs";
  import { aroundText, farText, fromHere, money, placesFor, shortMoney, type Lists } from "./trade";
  import type { Here } from "./whereabouts";

  /** MY RUNS: what each trade run really gave, and what to do with what is in the hold. */
  let {
    traded,
    book,
    lists,
    prices,
    here,
    since,
    remote,
    ongone,
    onprices,
    ongoods
  }: {
    traded: Traded | null;
    book: Book;
    lists: Lists | null;
    /** UEX's prices are on. */
    prices: boolean;
    here: Here;
    /** When this session began, in ms; null when none is known. */
    since: number | null;
    /** On a phone: it only looks. */
    remote: boolean;
    /** The player lost these loads, or has them after all. */
    ongone: (loads: Load[], gone: boolean) => Promise<string | null>;
    onprices: () => void;
    /** Every place that buys these goods. */
    ongoods: (name: string) => void;
  } = $props();

  const SHOWS: [typeof kept.show, string][] = [["all", "ALL"], ["session", "THIS SESSION"], ["wins", "WINS ONLY"]];
  const DAYS = 14;
  /** Runs shown at first, and added by each press of SHOW OLDER. */
  const PAGE = 60;

  let now = $state(Date.now());
  let shown = $state(PAGE);
  let problem = $state("");
  let busy = $state(false);

  onMount(() => {
    const timer = window.setInterval(() => (now = Date.now()), 30_000);
    return () => window.clearInterval(timer);
  });

  const name = (good: string) => traded?.names[good] ?? "Unknown goods";
  const mine = $derived(since === null ? [] : book.runs.filter((run) => run.at >= since));
  const session = $derived(sumOf(mine));
  const week = $derived(inLastDays(book.runs, now, 7));
  const weekSum = $derived(sumOf(week));
  const best = $derived(bestOf(book.runs));
  const days = $derived(lastDays(book.runs, now, DAYS));
  const top = $derived(Math.max(1, ...days.map((day) => Math.abs(day.gain))));
  const ways = $derived(bestWays(book.runs).slice(0, 5));
  const held = $derived(heldNow(book.loads, now));
  const gone = $derived(goneNow(book.loads, now).slice(0, 3));
  const from = $derived(lists && fromHere(lists, here));

  const wanted = $derived(kept.show === "session" ? mine : kept.show === "wins" ? book.runs.filter((run) => (run.gain ?? 0) > 0) : book.runs);
  const listed = $derived(byDay(wanted.slice(0, shown), now));

  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
  const gain = (amount: number) => gainText(Math.round(amount));
  const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "S"}`;
  const tone = (amount: number) => (amount < 0 ? "loss" : amount > 0 ? "gain" : "");

  function ago(at: number): string {
    const minutes = Math.floor(Math.max(0, now - at) / 60_000);
    return minutes < 1 ? "JUST NOW" : minutes < 60 ? `${minutes} MIN AGO` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} H AGO` : `${Math.floor(minutes / 1440)} D AGO`;
  }

  function route(run: Run): string {
    const [start, end] = [placeName(run.from), placeName(run.to)];
    return run.of ? (start || end ? `${start ?? "?"} → ${end ?? "?"}` : "Places not known") : `→ ${end ?? "?"}`;
  }

  async function lose(loads: Load[], lost: boolean) {
    busy = true;
    problem = (await ongone(loads, lost)) ?? "";
    busy = false;
  }
</script>

{#snippet two(first: string, second: string)}<span class="two"><span>{first}</span><small>{second}</small></span>{/snippet}

{#each held as load (load.good)}
  <section class="hold" class:alone={!prices}>
    <div>
      <small>IN YOUR HOLD NOW</small>
      <strong>{loadText(load.scu, name(load.good))}</strong>
      <small>BOUGHT {placeName(load.place) ? `AT ${placeName(load.place)!.toUpperCase()} · ` : ""}{ago(load.at)}</small>
      <small>YOU PAID {money(load.paid)} · SELL ABOVE {money(load.each)} / SCU TO WIN</small>
      {#if !remote}<button class="button" disabled={busy} title="The ship was lost, or it was sold with the app closed" onclick={() => void lose(load.loads, true)}>✕ I DO NOT HAVE IT ANY MORE</button>{/if}
    </div>
    {#if prices}<div>
      {#if lists && from}
        <div class="row load head"><span>SELL IT AT</span><span class="end">DISTANCE</span><span class="end">PER SCU</span><span class="end">YOU WOULD WIN</span></div>
        {#each placesFor(lists, name(load.good), load.each, from, 4) as one, index (one.place.id)}
          {@const won = (one.sell - load.each) * load.scu}
          <button class={["row", "load", { best: index === 0 }]} title="See every place that buys it" onclick={() => ongoods(name(load.good))}>
            {@render two(one.place.name, aroundText(one.place))}<small class="end">{farText(from, one.place)}</small><strong>{money(one.sell)}</strong><strong class={tone(won)}>{gain(won)}</strong>
          </button>
        {:else}<p class="none">Nobody on UEX says who buys it.</p>{/each}
      {:else}<p class="none">Reading the prices…</p>{/if}
    </div>{/if}
  </section>
{/each}
{#if held.length && !prices}
  <section class="lost">
    <span>Where to sell it best?</span><small>WITH UEX'S PRICES ON, THE BEST PLACES SHOW HERE</small>
    {#if !remote}<button class="button" onclick={onprices}>ABOUT THE PRICES</button>{/if}
  </section>
{/if}

{#each gone as load (load.trades[0].key)}
  <section class="lost">
    <span>{loadText(load.left, name(load.good))}</span><small>NOT IN YOUR HOLD ANY MORE · YOU PAID {money((load.paid * load.left) / load.scu)} · NOT COUNTED</small>
    {#if !remote}<button class="button" disabled={busy} onclick={() => void lose([load], false)}>I STILL HAVE IT</button>{/if}
  </section>
{/each}
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

{#if !traded}
  <p class="none">READING…</p>
{:else if !book.runs.length}
  <section class="box empty">
    <h3>{held.length ? "SELL IT TO MAKE YOUR FIRST RUN" : "NO RUN YET"}</h3>
    <p>Buy goods at a shop and sell them somewhere else: the run shows here by itself, with what it gave you and how long it took. Nothing to fill in.</p>
    <p>{@render how()}</p>
  </section>
{:else}
  <div class="tiles">
    <div class="tile">
      <small>THIS SESSION</small><b class={tone(session.gain)}>{gain(session.gain)}</b>
      <small>{many(session.runs, "RUN")}{session.sales ? ` · ${gain(session.sales)} FROM SALES` : ""}</small>
    </div>
    <div class="tile">
      <small>AN HOUR OF TRADING</small><b>{(session.hour ?? weekSum.hour) === null ? "—" : gain((session.hour ?? weekSum.hour)!)}</b>
      <small title="From buying to selling">{session.hour === null ? "LAST 7 DAYS" : "THIS SESSION"}</small>
    </div>
    <div class="tile">
      <small>LAST 7 DAYS</small><b class={tone(weekSum.gain)}>{gain(weekSum.gain)}</b>
      <small>{many(weekSum.runs, "RUN")}{weekSum.losses ? ` · ${weekSum.losses} AT A LOSS` : ""}</small>
    </div>
    <div class="tile">
      <small>BEST RUN</small><b>{best ? gain(best.gain!) : "—"}</b>
      <small>{best ? `${name(best.good).toUpperCase()}${best.minutes ? ` · ${best.minutes} MIN` : ""}` : "NONE WON YET"}</small>
    </div>
    <div class="tile chart">
      <small>PROFIT A DAY, LAST {DAYS} DAYS</small>
      <div class="days">
        {#each days as day (day.name)}
          <i class={{ still: !day.runs, less: day.gain < 0 }} style:height={day.runs ? `${Math.max(6, (Math.abs(day.gain) / top) * 100)}%` : null} title={`${day.name}: ${day.runs ? `${gain(day.gain)}, ${many(day.runs, "RUN").toLowerCase()}` : "no run"}`}></i>
        {/each}
      </div>
      <small class="ends"><span>{days[0].name}</span><span>TODAY</span></small>
    </div>
  </div>

  <div class="main">
    <section class="box">
      <h3>
        MY RUNS
        <span class="choice" role="radiogroup" aria-label="Runs shown">
          {#each SHOWS as [id, label] (id)}<button role="radio" aria-checked={kept.show === id} class:active={kept.show === id} onclick={() => ((kept.show = id), (shown = PAGE))}>{label}</button>{/each}
        </span>
      </h3>
      <div class="row run head"><span>SOLD</span><span>GOODS</span><span>FROM → TO</span><span class="end">PAID</span><span class="end">GOT</span><span class="end">TIME</span><span class="end">PROFIT</span><span class="end">AN HOUR</span></div>
      {#each listed as day (day.start)}
        {@const all = sumOf(day.runs)}
        <div class="day">{day.name} <span>{all.runs ? gain(all.gain) : ""}{all.sales ? `${all.runs ? " · AND " : ""}${money(all.sales)} FROM SALES` : ""}</span></div>
        {#each day.runs as run (run.id)}
          {@const hour = hourOf(run)}
          <div class="row run">
            <small class="clock">{clock.format(run.at)}</small>
            {@render two(name(run.good), run.scu === null ? "" : run.of && run.scu < run.of ? `${scuText(run.scu)} OF ${scuText(run.of)} SCU SOLD` : `${scuText(run.scu)} SCU`)}
            {@render two(route(run), run.of ? (runWay(run) ?? "") : "NOT BOUGHT: MINED OR FOUND")}
            <strong class="pay">{run.of ? shortMoney(run.paid) : "—"}</strong>
            <strong class="pay">{shortMoney(run.got)}</strong>
            <small class="end">{run.minutes === null ? "—" : `${run.minutes} MIN`}</small>
            <strong class={run.gain === null ? "found" : tone(run.gain)}>{gain(run.gain ?? run.got)}</strong>
            <small class="end">{hour === null ? "—" : `${shortMoney(hour)}/H`}</small>
          </div>
        {/each}
      {:else}<p class="none">{kept.show === "wins" ? "No run won anything yet." : "No sale in this session yet."}</p>{/each}
      {#if wanted.length > shown}<button class="button more" onclick={() => (shown += PAGE)}>SHOW OLDER</button>{/if}
    </section>
    <div class="side">
      <section class="box">
        <h3>YOUR BEST ROUTES <small>BY PROFIT AN HOUR</small></h3>
        <div class="row way head"><span>ROUTE</span><span class="end">AVERAGE</span><span class="end">AN HOUR</span></div>
        {#each ways as way, index (`${way.good}/${way.from}/${way.to}`)}
          <div class={["row", "way", { best: index === 0 }]}>
            <span class="two"><span>{name(way.good)}{#if way.count > 1}<em>× {way.count}</em>{/if}</span><small>{way.from} → {way.to}</small></span>
            <strong class="gain">{gain(way.average)}</strong><small class="end">{shortMoney(way.hour)}</small>
          </div>
        {:else}<p class="none">After your first run that wins, bought and sold with the app open.</p>{/each}
      </section>
      <section class="box">
        <h3>HOW IT KNOWS</h3>
        <p>{@render how()}</p>
        {#if book.refused.length}<p>{book.refused.length === 1 ? "One request a shop refused is" : `${book.refused.length} requests the shops refused are`} left out: no money moved.</p>{/if}
      </section>
    </div>
  </div>
{/if}

{#snippet how()}The game writes each purchase and each sale in its log on this PC. The app matches them by goods, oldest first. Nothing is sent anywhere.{/snippet}

<style>
  small,
  p,
  .head,
  .day,
  .choice button {
    margin: 0;
    color: var(--muted);
    font: 600 0.64rem/1.45 var(--font-mono);
    letter-spacing: 0.05em;
  }

  .box {
    min-width: 0;
    padding: 11px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel);
  }

  .box p + p {
    margin-top: 8px;
  }

  h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    margin: 0 0 6px;
    color: var(--accent);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .choice {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .choice button {
    padding: 5px 9px;
    border: 0;
    border-left: 1px solid var(--edge);
    background: none;
    cursor: pointer;
  }

  .choice button:first-child {
    border-left: 0;
  }

  .choice button:hover {
    color: var(--text);
  }

  .choice button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .hold {
    display: grid;
    grid-template-columns: minmax(230px, 0.7fr) minmax(0, 1.6fr);
    gap: 10px 22px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-left: 3px solid var(--accent);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .hold.alone {
    grid-template-columns: minmax(0, 1fr);
  }

  .hold > div:first-child {
    display: grid;
    align-content: start;
    gap: 4px;
  }

  .hold > div > strong {
    font: 700 1.2rem var(--font-ui);
  }

  .hold .button {
    justify-self: start;
    margin-top: 8px;
  }

  .lost {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 7px 14px;
    border: 1px dashed var(--edge);
    border-radius: calc(5px * var(--round));
    color: var(--muted);
    font: 600 0.88rem var(--font-ui);
  }

  .lost small {
    flex: 1 1 220px;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr)) minmax(0, 1.6fr);
    gap: 10px;
  }

  .tile {
    display: grid;
    align-content: center;
    gap: 4px;
    padding: 10px 13px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel);
  }

  .tile b {
    font: 700 1.45rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .days {
    display: flex;
    height: 54px;
    align-items: end;
    gap: 3px;
    border-bottom: 1px solid var(--edge);
  }

  .days i {
    flex: 1;
    border-radius: 2px 2px 0 0;
    background: var(--signal);
  }

  .days i.still {
    height: 2px;
    background: var(--edge);
  }

  .days i.less {
    background: var(--error);
  }

  .ends {
    display: flex;
    justify-content: space-between;
  }

  .main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 0.38fr);
    align-items: start;
    gap: 12px;
  }

  .side {
    display: grid;
    gap: 12px;
  }

  .day {
    display: flex;
    gap: 10px;
    padding: 12px 5px 4px;
    color: var(--accent);
    font-weight: 700;
    letter-spacing: 0.1em;
  }

  .day span {
    color: var(--muted);
  }

  .row {
    display: grid;
    width: 100%;
    min-height: 35px;
    align-items: center;
    gap: 0 14px;
    padding: 3px 5px;
    border: 0;
    border-top: 1px solid var(--edge-soft);
    background: none;
    color: var(--text);
    font: 400 0.88rem var(--font-ui);
    text-align: left;
  }

  .row.head {
    min-height: 20px;
    border: 0;
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
  }

  button.row {
    cursor: pointer;
  }

  button.row:hover {
    background: color-mix(in srgb, var(--accent) 7%, transparent);
  }

  .row.best {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  .load {
    grid-template-columns: minmax(0, 1fr) 96px 84px 108px;
  }

  .run {
    grid-template-columns: 42px minmax(0, 1.05fr) minmax(0, 1.6fr) 72px 72px 58px 92px 72px;
  }

  .way {
    grid-template-columns: minmax(0, 1fr) 76px 58px;
  }

  .two {
    display: grid;
    min-width: 0;
    gap: 1px;
  }

  .two > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row strong {
    font: 700 0.92rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .end {
    text-align: right;
    white-space: nowrap;
  }

  .tile .gain,
  .row .gain {
    color: var(--signal);
  }

  .tile .loss,
  .row .loss,
  .problem {
    color: var(--error);
  }

  .row .found {
    color: var(--accent-bright);
  }

  em {
    margin-left: 6px;
    padding: 1px 5px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: 600 0.56rem var(--font-mono);
    vertical-align: 1px;
  }

  .more {
    margin-top: 10px;
  }

  .empty {
    max-width: 720px;
    padding: 18px 20px;
  }

  .empty p,
  .none {
    font: 400 0.92rem/1.5 var(--font-ui);
    letter-spacing: 0;
  }

  .empty p:first-of-type {
    color: var(--text);
  }

  .none {
    padding: 10px 4px;
  }

  @container (max-width: 1050px) {
    .main {
      grid-template-columns: minmax(0, 1fr);
    }

    .tiles {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .chart {
      grid-column: 1 / -1;
    }
  }

  /* A phone: the goods and the way in one column, then the profit. */
  @container (max-width: 640px) {
    .hold {
      grid-template-columns: minmax(0, 1fr);
    }

    .tiles {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .tile b {
      font-size: 1.2rem;
    }

    .load {
      grid-template-columns: minmax(0, 1fr) auto 92px;
      gap: 0 10px;
    }

    .load > strong:nth-of-type(1),
    .load.head span:nth-child(3),
    .run.head,
    .run .clock,
    .run .pay,
    .run > .end {
      display: none;
    }

    .run {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 1px 10px;
      padding: 5px;
    }

    .run strong {
      grid-row: 1 / 3;
      grid-column: 2;
      align-self: center;
    }

    .run .two + .two > span {
      color: var(--muted);
      font-size: 0.8rem;
    }

    .run .two + .two > small {
      display: none;
    }
  }
</style>
