<script lang="ts">
  import { gmText, type QuantumRange } from "./fuel";
  import { gainText } from "./logbook";
  import { heldNow, scuText, type Book } from "./runs";
  import { bestRoutes, boughtAt, farText, fromHere, fromPlace, goingTo, money, nearestLoad, roomText, roundTrips, routesFrom, soldAt, worthSelling, type Lists, type Price, type Ship, type TradeStatus } from "./trade";
  import type { Here } from "./whereabouts";

  /** TRADE: the prices where the player is, or where their jump goes; first, what those give for what is in the hold. */
  let {
    status,
    lists,
    here,
    ship,
    balance,
    range,
    book,
    names
  }: {
    status: TradeStatus | null;
    lists: Lists | null;
    here: Here;
    /** The ship flown, when UEX knows it. */
    ship: Ship | null;
    /** The player's aUEC, null when the game does not say it. */
    balance: number | null;
    /** How far the quantum tank takes the ship; null when unknown. */
    range: QuantumRange | null;
    /** What was bought and sold (MY RUNS), and the goods' names. */
    book: Book;
    names: Record<string, string>;
  } = $props();

  const going = $derived(lists && goingTo(lists, here));
  const place = $derived(going ?? (lists && fromHere(lists, here).place));
  const sold = $derived(lists && place ? soldAt(lists, place) : []);
  const bought = $derived.by(() => {
    if (!lists || !place) return [];
    const worth = worthSelling(lists, place);
    return worth.length ? worth : boughtAt(lists, place);
  });
  const choice = $derived(ship && ship.scu >= 1 ? { hold: ship.scu, money: balance, system: null, illegal: false, order: "profit" as const } : null);
  const best = $derived(lists && place && choice ? bestRoutes(routesFrom(lists, fromPlace(place), choice))[0] : undefined);

  /** The best way there and back; null when it only is the one-way load above. */
  const trip = $derived.by(() => {
    const found = lists && place && choice ? roundTrips(lists, fromPlace(place), choice)[0] : undefined;
    return found?.back ? { ...found, back: found.back } : null;
  });

  /** What is in the hold, and what the place gives for it. Where the player already is, only what it buys. */
  const held = $derived.by(() => {
    if (!lists || !place) return [];
    const loads = heldNow(book.loads, Date.now()).map((load) => {
      const pays = lists.prices.find((one) => one.place === place && one.good === names[load.good])?.sell || null;
      return { ...load, name: names[load.good] ?? "Unknown goods", pays, won: pays === null ? null : (pays - load.each) * load.scu };
    });
    return loads.filter((load) => going || load.pays !== null).slice(0, 3);
  });
  const next = $derived(lists && going && choice && held.length ? nearestLoad(lists, fromPlace(going), choice) : null);
  const left = $derived(going && range && here.jump?.distance !== undefined ? Math.max(0, range.now - here.jump.distance / 1e6) : null);
</script>

{#snippet goods(title: string, rows: Price[], price: "buy" | "sell")}
  <section>
    <h3>{title}</h3>
    {#each rows.slice(0, 5) as row (row.good)}
      <div><span>{row.good}{#if price === "buy"}<small>{money(row.scu)} SCU</small>{:else if row.room !== null}<small>{roomText(row)}</small>{/if}</span><strong>{money(row[price])}</strong></div>
    {:else}
      <p>Nothing.</p>
    {/each}
  </section>
{/snippet}

{#if !status?.enabled}
  <p class="empty-inline">PRICES ARE OFF: TURN THEM ON IN THE TRADE TAB</p>
{:else if !lists}
  <p class="empty-inline">{status.failed ? "UEX DOES NOT ANSWER" : "READING THE PRICES…"}</p>
{:else if !place}
  <p class="empty-inline">NO SHOP KNOWN WHERE YOU ARE</p>
{:else}
  <div class="trade" title="aUEC for one SCU, reported by players on UEX">
    <header>
      <small>{going ? "YOU ARE GOING TO" : "YOU ARE AT"}</small>
      <b>{place.name}</b>
    </header>
    {#each held as load (load.good)}
      <section class="load">
        <h3>YOUR {scuText(load.scu)} SCU OF {load.name.toUpperCase()}</h3>
        {#if load.pays !== null}
          <b class={load.won! < 0 ? "loss" : "gain"}>{gainText(Math.round(load.won!))}</b>
          <small>IT PAYS {money(load.pays)} / SCU · YOU PAID {money(load.each)}</small>
        {:else}
          <p>NOT BOUGHT THERE, AS FAR AS UEX KNOWS</p>
        {/if}
      </section>
    {/each}
    {#if going && held.length}
      {#if left !== null || next}
        <section>
          <h3>THEN, FROM THERE</h3>
          {#if left !== null}<div><span>Quantum fuel</span><strong>{gmText(left)} left</strong></div>{/if}
          {#if next}<div><span>Nearest load worth it</span><strong>{next === going ? "There" : next.name}</strong></div>{/if}
        </section>
      {/if}
    {:else}
    {#if best && place}
      <section>
        <h3>BEST FROM {going ? "THERE" : "HERE"}</h3>
        <div class="best">
          <span>{best.good} → {best.sell.place.name}<small>{best.sell.place.system} · {farText(fromPlace(place), best.sell.place)} · {best.scu} SCU</small></span>
          <strong>+{money(best.gain)}</strong>
        </div>
      </section>
    {/if}
    {#if trip && place}
      <section>
        <h3>BEST ROUND TRIP</h3>
        <div class="best">
          <span>{trip.out?.good ?? "Empty"} → {trip.place.name}<small>{trip.place.system} · {farText(fromPlace(place), trip.place)}{trip.out ? ` · ${trip.out.scu} SCU` : ""}</small><small>BACK WITH {trip.back.scu} SCU OF {trip.back.good.toUpperCase()}</small></span>
          <strong>+{money(trip.gain)}</strong>
        </div>
      </section>
    {/if}
    {@render goods(going ? "IT BUYS" : "SELL", bought, "sell")}
    {@render goods(going ? "IT SELLS" : "BUY", sold, "buy")}
    {/if}
  </div>
{/if}

<style>
  .trade {
    display: grid;
    /* Never wider than the card: a long name would push the prices out. */
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 9px;
  }

  header {
    display: grid;
    gap: 2px;
  }

  small,
  h3,
  p {
    margin: 0;
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  b {
    color: var(--text);
    font: 700 1.05rem var(--font-ui);
  }

  h3 {
    padding-bottom: 3px;
    color: var(--accent);
    letter-spacing: 0.1em;
  }

  section > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 0;
    border-top: 1px solid var(--edge-soft);
    font-size: 0.84rem;
  }

  span {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .best > span {
    white-space: normal;
  }

  div:not(.best) > span small {
    margin-left: 7px;
  }

  .best small {
    display: block;
    overflow: hidden;
    padding-top: 1px;
    letter-spacing: 0.03em;
    text-overflow: ellipsis;
  }

  strong {
    font: 700 0.9rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .load {
    display: grid;
    gap: 3px;
    padding: 8px 10px;
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--edge));
    border-left: 3px solid var(--accent);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }

  .load h3 {
    padding: 0;
  }

  .load b {
    font-size: 1.4rem;
    font-variant-numeric: tabular-nums;
  }

  .best strong,
  .load .gain {
    color: var(--signal);
  }

  .load .loss {
    color: var(--error);
  }
</style>
