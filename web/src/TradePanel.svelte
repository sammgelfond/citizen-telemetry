<script lang="ts">
  import { bestRoutes, boughtAt, farText, fromHere, fromPlace, goingTo, money, routesFrom, soldAt, worthSelling, type Lists, type Price, type Ship, type TradeStatus } from "./trade";
  import type { Here } from "./whereabouts";

  /** TRADE: the prices where the player is, or where their jump goes. */
  let {
    status,
    lists,
    here,
    ship,
    balance
  }: {
    status: TradeStatus | null;
    lists: Lists | null;
    here: Here;
    /** The ship flown, when UEX knows it. */
    ship: Ship | null;
    /** The player's aUEC, null when the game does not say it. */
    balance: number | null;
  } = $props();

  const going = $derived(lists && goingTo(lists, here));
  const place = $derived(going ?? (lists && fromHere(lists, here).place));
  const sold = $derived(lists && place ? soldAt(lists, place) : []);
  const bought = $derived.by(() => {
    if (!lists || !place) return [];
    const worth = worthSelling(lists, place);
    return worth.length ? worth : boughtAt(lists, place);
  });
  const best = $derived(
    lists && place && ship && ship.scu >= 1
      ? bestRoutes(routesFrom(lists, fromPlace(place), { hold: ship.scu, money: balance, system: null, illegal: false, order: "profit" }))[0]
      : undefined
  );
</script>

{#snippet goods(title: string, rows: Price[], price: "buy" | "sell")}
  <section>
    <h3>{title}</h3>
    {#each rows.slice(0, 5) as row (row.good)}
      <div><span>{row.good}</span><strong>{money(row[price])}</strong></div>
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
    {#if best && place}
      <section>
        <h3>BEST FROM {going ? "THERE" : "HERE"}</h3>
        <div class="best">
          <span>{best.good} → {best.sell.place.name}<small>{best.sell.place.system} · {farText(fromPlace(place), best.sell.place)} · {best.scu} SCU</small></span>
          <strong>+{money(best.gain)}</strong>
        </div>
      </section>
    {/if}
    {@render goods(going ? "IT BUYS" : "SELL", bought, "sell")}
    {@render goods(going ? "IT SELLS" : "BUY", sold, "buy")}
  </div>
{/if}

<style>
  .trade {
    display: grid;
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

  .best strong {
    color: var(--signal);
  }
</style>
