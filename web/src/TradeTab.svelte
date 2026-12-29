<script lang="ts" module>
  export type TradePage = "here" | "sell" | "routes" | "runs" | "refinery" | "fuel" | "ships";

  /** What the player chose, kept while the app runs. `hold`, `money`: null for the ship's own and the balance. */
  const kept = $state({
    page: "here" as TradePage,
    place: null as string | null,
    good: "",
    load: null as number | null,
    system: null as string | null,
    order: "price" as "price" | "near",
    hold: null as number | null,
    money: null as number | null,
    noLimit: false,
    illegal: false,
    routeOrder: "profit" as "profit" | "distance",
    back: false,
    ore: "",
    fuel: "hydrogen" as "hydrogen" | "quantum",
    fuelOrder: "near" as "near" | "price",
    ship: "",
    words: ""
  });

  /** For the strip of a low tank. */
  export function showFuel(kind: "hydrogen" | "quantum"): void {
    Object.assign(kept, { page: "fuel", fuel: kind, fuelOrder: "near", place: null });
  }

  /** For the strip of a sale. */
  export function showRuns(): void {
    kept.page = "runs";
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import type { QuantumRange } from "./fuel";
  import type { Book, Load, Traded } from "./runs";
  import RunsView from "./RunsView.svelte";
  import SearchSelect from "./SearchSelect.svelte";
  import ShipPhoto from "./ShipPhoto.svelte";
  import {
    TAKES,
    UEX_URL,
    aroundText,
    bestBuyers,
    roomText,
    takesAll,
    bestRoutes,
    boughtAt,
    buyersOf,
    farText,
    fromHere,
    fromPlace,
    fuelPlaces,
    goodsBought,
    isOld,
    landmarks,
    money,
    offersOf,
    oresOf,
    refined,
    loadText,
    refineriesFor,
    routeFuel,
    roundTrips,
    routesFrom,
    seenText,
    shipLines,
    shortMoney,
    soldAt,
    type From,
    type Lists,
    type Offer,
    type Place,
    type Price,
    type Route,
    type Ship,
    type TradeStatus
  } from "./trade";
  import type { Here } from "./whereabouts";

  /** TRADE: prices, routes, refineries, fuel and ships, from UEX's lists. */
  let {
    status,
    lists,
    here,
    ship,
    balance,
    range,
    shipName: flown,
    traded,
    book,
    since,
    shipImages,
    shipImagesCleared,
    remote,
    onenable,
    ongone
  }: {
    status: TradeStatus | null;
    lists: Lists | null;
    here: Here;
    /** The ship flown, when UEX knows it. */
    ship: Ship | null;
    /** The player's aUEC, null when the game does not say it. */
    balance: number | null;
    /** How far the quantum tank takes the ship flown; null when unknown. */
    range: QuantumRange | null;
    /** The ship flown, as the game names it. */
    shipName: string | null;
    /** MY RUNS: what was bought and sold, and when this session began. */
    traded: Traded | null;
    book: Book;
    since: number | null;
    /** The player allows ship pictures. */
    shipImages: boolean;
    shipImagesCleared: number;
    /** On a phone: it only looks. */
    remote: boolean;
    onenable: (enabled: boolean) => Promise<string | null>;
    ongone: (loads: Load[], gone: boolean) => Promise<string | null>;
  } = $props();

  const PAGES: [TradePage, string][] = [["here", "HERE"], ["sell", "WHERE TO SELL"], ["routes", "ROUTES"], ["runs", "MY RUNS"], ["refinery", "REFINERY"], ["fuel", "FUEL"], ["ships", "SHIPS"]];
  const SYSTEMS: [string | null, string][] = [[null, "ALL"], ["Stanton", "STANTON"], ["Pyro", "PYRO"], ["Nyx", "NYX"]];
  const ORDERS: ["price" | "near", string][] = [["price", "BEST PRICE"], ["near", "NEAREST"]];
  const ROUTE_ORDERS: ["profit" | "distance", string][] = [["profit", "BEST PROFIT"], ["distance", "BEST FOR THE DISTANCE"]];
  const WAYS: [boolean, string][] = [[false, "ONE WAY"], [true, "ROUND TRIP"]];
  const FUELS: ["hydrogen" | "quantum", string][] = [["hydrogen", "HYDROGEN"], ["quantum", "QUANTUM"]];
  const FUEL_ORDERS: ["near" | "price", string][] = [["near", "NEAREST"], ["price", "CHEAPEST"]];
  /** Longer lists are cut: nobody reads the 60th place. */
  const MOST = 40;

  let now = $state(Date.now());
  let problem = $state("");
  let busy = $state(false);

  onMount(() => {
    const timer = window.setInterval(() => (now = Date.now()), 60_000);
    return () => window.clearInterval(timer);
  });

  const placeKey = (place: Place) => `${place.system}/${place.name}`;
  const chosen = $derived(kept.place && lists ? (lists.places.find((place) => placeKey(place) === kept.place) ?? null) : null);
  const from: From = $derived(chosen ? fromPlace(chosen) : lists ? fromHere(lists, here) : { place: null, spot: null, system: null });
  const place = $derived(from.place);
  const placeGroups = $derived.by(() => {
    const withGoods = new Set(lists?.prices.map((price) => price.place));
    const option = (one: Place) => ({ value: placeKey(one), label: one.name, search: one.around });
    const systems = [...new Set(lists?.places.map((one) => one.system))];
    return [
      { label: "", options: [{ value: "", label: "Where I am" }] },
      ...systems.map((system) => ({ label: system.toUpperCase(), options: [...withGoods].filter((one) => one.system === system).map(option).sort((a, b) => a.label.localeCompare(b.label)) }))
    ];
  });

  const hold = $derived(kept.hold ?? ship?.scu ?? 0);
  const budget = $derived(kept.noLimit ? null : (kept.money ?? balance));
  const load = $derived(kept.load ?? (hold >= 1 ? hold : 1));

  const goods = $derived(lists ? goodsBought(lists) : []);
  const good = $derived(goods.includes(kept.good) ? kept.good : goods.includes("Gold") ? "Gold" : (goods[0] ?? ""));
  const buyers = $derived(lists && kept.page === "sell" ? buyersOf(lists, good, from, kept.system, kept.order) : []);
  const top = $derived(Math.max(0, ...buyers.map((one) => one.sell)));
  const advice = $derived(bestBuyers(buyers, from, load));

  const wanted = $derived({ hold, money: budget, system: kept.system, illegal: kept.illegal, order: kept.routeOrder });
  const routes = $derived(lists && kept.page === "routes" && !kept.back ? routesFrom(lists, from, wanted) : []);
  const trips = $derived(lists && kept.page === "routes" && kept.back ? roundTrips(lists, from, wanted) : []);
  const quick = $derived(lists && kept.page === "here" ? bestRoutes(routesFrom(lists, from, { hold, money: budget, system: null, illegal: false, order: "profit" })) : []);

  /** From a place the player chose, nobody knows how full the tank will be: as if it was filled there. */
  const reach = $derived(range && (chosen ? { ...range, now: range.full } : range));
  const marks = $derived(range && kept.page === "routes" ? landmarks(from.spot, range.full) : []);

  const ores = $derived(lists ? oresOf(lists) : []);
  const ore = $derived(ores.includes(kept.ore) ? kept.ore : (ores.find((name) => name.startsWith("Quantainium")) ?? ores[0] ?? ""));
  const refineries = $derived(lists && kept.page === "refinery" ? refineriesFor(lists, ore, from) : []);
  const most = $derived(Math.max(10, ...refineries.map((one) => Math.abs(one.bonus))));
  const refinedBuyers = $derived(lists && kept.page === "refinery" ? buyersOf(lists, refined(ore), from, null, "price").filter((one) => one.demand >= TAKES).slice(0, 8) : []);

  const pumps = $derived(lists && kept.page === "fuel" ? fuelPlaces(lists, kept.fuel, from, kept.fuelOrder) : []);
  const cheapest = $derived(Math.min(...pumps.map((one) => one.price)));

  const lines = $derived(lists && kept.page === "ships" ? shipLines(lists) : []);
  const found = $derived(lines.filter((line) => line.name.toLowerCase().includes(kept.words.trim().toLowerCase())));
  const shipName = $derived(lines.some((line) => line.name === kept.ship) ? kept.ship : (lines.find((line) => line.name === ship?.name) ?? lines[0])?.name ?? "");
  const shipLine = $derived(lines.find((line) => line.name === shipName));
  const shipScu = $derived(lists?.ships.find((one) => one.name === shipName)?.scu ?? 0);

  const hereRent = $derived(lists?.rent.filter((one) => one.place === place).sort((a, b) => a.price - b.price) ?? []);
  const hereFuel = $derived(lists?.fuel.filter((one) => one.place === place) ?? []);

  const options = (names: string[]) => [{ label: "", options: names.map((name) => ({ value: name, label: name })) }];

  function seeGood(name: string) {
    Object.assign(kept, { page: "sell", good: name, system: null });
  }

  function seeShip(name: string) {
    Object.assign(kept, { page: "ships", ship: name });
  }

  /** What was typed, or null (the app's own number) once emptied. */
  const typed = (event: Event, least: number): number | null => {
    const { value, valueAsNumber } = event.currentTarget as HTMLInputElement;
    return value.trim() && Number.isFinite(valueAsNumber) ? Math.max(least, Math.floor(valueAsNumber)) : null;
  };

  async function turn(enabled: boolean) {
    busy = true;
    problem = (await onenable(enabled)) ?? "";
    busy = false;
  }
</script>

{#snippet level(count: number, title: string)}
  <span class={["level", count >= 4 ? "good" : count >= TAKES ? "fair" : "poor"]} {title}>{#each { length: 7 } as _, index (index)}<i class:on={index < count}></i>{/each}</span>
{/snippet}
{#snippet demand(price: Price, mine: number)}<span class="stock demand">{#if price.room !== null}<small class:old={!takesAll(price, mine)}>{roomText(price)}</small>{/if}{@render level(price.demand, price.demand < TAKES ? "Almost full: the shop may refuse your load" : "How much the shop still buys, from what players last saw in it")}</span>{/snippet}
{#snippet seen(time: number)}<small class="end seen" class:old={isOld(time, now)}>{seenText(time, now)}</small>{/snippet}
{#snippet where(one: Place)}<span class="where"><span>{one.name}</span><small>{aroundText(one)}</small></span>{/snippet}
{#snippet distance(one: Place)}<small class="end far">{farText(from, one)}</small>{/snippet}
{#snippet illegal(name: string)}{#if lists?.illegal.has(name)}<em>ILLEGAL</em>{/if}{/snippet}

{#snippet choice<T>(label: string, choices: [T, string][], value: T, pick: (value: T) => void)}
  <div class="choice" role="radiogroup" aria-label={label}>
    {#each choices as [id, name] (name)}
      <button role="radio" aria-checked={value === id} class:active={value === id} onclick={() => pick(id)}>{name}</button>
    {/each}
  </div>
{/snippet}
{#snippet systems()}{@render choice("System", SYSTEMS, kept.system, (system) => (kept.system = system))}{/snippet}

{#snippet leg(one: Route)}
  <span class="leg" title={`Prices seen: ${seenText(one.buy.seen, now).toLowerCase()} where you buy, ${seenText(one.sell.seen, now).toLowerCase()} where you sell`}>
    <span class="where"><span>{one.good}{@render illegal(one.good)}</span><small>{loadText(one, hold)}</small></span>
    <strong class="gain">+{money(one.gain)}</strong>
    <small>PAY {shortMoney(one.cost)} · GET {shortMoney(one.cost + one.gain)}</small>
    {@render level(one.sell.demand, "How much the shop you sell to still buys, from what players last saw in it")}
  </span>
{/snippet}

{#snippet fuelLeft(one: Place)}
  {@const fuel = lists && reach && routeFuel(lists, from, one, reach)}
  {#if fuel}<span class={["fuel", fuel.tone]}><span><i style:width={`${Math.min(1, fuel.left) * 100}%`}></i></span><small>{fuel.text}</small></span>{:else}<small>—</small>{/if}
{/snippet}

{#snippet offers(title: string, unit: string, list: Offer[], none: string)}
  <section class="box">
    <h3>{title} <small>{list.length || ""}</small><small class="unit">{unit}</small></h3>
    {#each list as one (one.place.id)}
      <div class={["row", "three", { best: one.price <= list[0].price + 2 }]}>{@render where(one.place)}<strong>{money(one.price)}</strong>{@render distance(one.place)}</div>
    {:else}<p class="none">{none}</p>{/each}
  </section>
{/snippet}

<div id="trade-panel" class="trade" role="tabpanel" aria-labelledby="trade-tab" tabindex="0">
  <header class="heading">
    <div>
      {#if kept.page === "runs"}<p>READ FROM THE GAME'S LOG, ON {remote ? "YOUR" : "THIS"} PC{traded?.reading ? " · READING THE GOODS' NAMES…" : ""}</p>
      {:else}<p>PRICES REPORTED BY PLAYERS · <a href={UEX_URL} target="_blank" rel="noreferrer">UEX</a>{status?.enabled && status.reading ? " · READING…" : ""}</p>{/if}
      <h2>TRADE</h2>
    </div>
    {#if status}
      <div class="page-switch" role="radiogroup" aria-label="Page">
        {#each PAGES as [id, name] (id)}
          <button role="radio" aria-checked={kept.page === id} class:active={kept.page === id} onclick={() => (kept.page = id)}>{name}</button>
        {/each}
      </div>
    {/if}
  </header>

  {#if !status}
    <p class="none">CONNECTING…</p>
  {:else if kept.page === "runs"}
    <RunsView {traded} {book} {lists} prices={status.enabled} {here} {since} {remote} {ongone} onprices={() => (kept.page = "here")} ongoods={seeGood} />
  {:else if !status.enabled}
    <section class="box off">
      <h3>PRICES ARE OFF</h3>
      <p>What to buy and sell where you are, the best routes for your ship, refineries, fuel, and where to rent or buy a ship. The prices come from uexcorp.space, where players report them.</p>
      <p>Once on, this app downloads UEX's public price lists, every half hour at most and only while you look at them. They are the same for everyone: your name, your ship and your place are never sent to UEX.</p>
      <p>MY RUNS works without them: it reads what you bought and sold in the game's own log.</p>
      {#if remote}<p>Turn them on in the app on your PC.</p>
      {:else}<button class="button accent-button" disabled={busy} onclick={() => void turn(true)}>TURN ON</button>{/if}
    </section>
  {:else if !lists}
    <p class="none" role="status">{status.failed ? "UEX does not answer. The app tries again in a few minutes." : "Reading the prices: a few seconds the first time…"}</p>
  {:else}
    <section class="place">
      <div>
        <small>{chosen ? "A PLACE YOU CHOSE" : place ? "YOU ARE AT · FROM THE GAME" : "WHERE YOU ARE"}</small>
        <strong>{place?.name ?? from.spot?.label ?? "Not known yet"}</strong>
        <small>{place ? aroundText(place) : from.spot ? "No shop known here" : "The game says it once you are in the universe"}</small>
      </div>
      <ul>{#each place?.services ?? [] as service (service)}<li>{service}</li>{/each}</ul>
      <div class="pick"><small>COUNT FROM</small><SearchSelect groups={placeGroups} value={chosen ? placeKey(chosen) : ""} onchange={(value) => (kept.place = value || null)} label="Count from" placeholder="Find a place…" /></div>
    </section>

    {#if kept.page === "here"}
      {#if place}
        <div class="page here">
          <section class="box">
            <h3>YOU CAN BUY HERE <small class="unit">aUEC / SCU</small></h3>
            <div class="row goods head"><span>GOODS</span><span class="end">PRICE</span><span>STOCK</span><span class="end seen">SEEN</span></div>
            {#each soldAt(lists, place) as one (one.good)}
              <div class="row goods"><span class="name">{one.good}{@render illegal(one.good)}</span><strong>{money(one.buy)}</strong><span class="stock"><small>{money(one.scu)} SCU</small>{@render level(one.stock, "What the shop had when a player last looked")}</span>{@render seen(one.seen)}</div>
            {:else}<p class="none">No goods for sale here.</p>{/each}
          </section>
          <section class="box">
            <h3>YOU CAN SELL HERE <small class="unit">aUEC / SCU</small></h3>
            <div class="long">
              <div class="row goods head"><span>GOODS</span><span class="end">PRICE</span><span>DEMAND</span><span class="end seen">SEEN</span></div>
              {#each boughtAt(lists, place) as one (one.good)}
                <button class="row goods" title="See every place that buys it" onclick={() => seeGood(one.good)}><span class="name">{one.good}{@render illegal(one.good)}</span><strong>{money(one.sell)}</strong>{@render demand(one, 1)}{@render seen(one.seen)}</button>
              {:else}<p class="none">Nobody buys goods here.</p>{/each}
            </div>
          </section>
          <div class="side">
            <section class="box">
              <h3>BEST FROM HERE {#if hold >= 1}<small>{kept.hold === null && ship ? `${ship.name.toUpperCase()} · ` : ""}{hold} SCU</small>{/if}</h3>
              {#each quick.slice(0, 4) as one (one.good)}
                <button class="row two" title="See every route" onclick={() => (kept.page = "routes")}><span class="where"><span>{one.good}</span><small>→ {one.sell.place.name} · {one.sell.place.system} · {farText(from, one.sell.place)}</small></span><strong class="gain">+{money(one.gain)}</strong></button>
              {:else}<p class="none">{hold >= 1 ? "Nothing here sells for more elsewhere." : "Say how much your ship carries in ROUTES."}</p>{/each}
            </section>
            {#if hereFuel.length}
              <section class="box">
                <h3>FUEL HERE <small class="unit">aUEC / SCU</small></h3>
                {#each hereFuel as one (one.kind)}<div class="row goods short"><span class="name">{one.kind === "hydrogen" ? "Hydrogen" : "Quantum"}</span><strong>{money(one.price)}</strong>{@render seen(one.seen)}</div>{/each}
              </section>
            {/if}
            {#if hereRent.length}
              <section class="box">
                <h3>SHIPS TO RENT HERE <small>{hereRent.length}</small><small class="unit">aUEC / DAY</small></h3>
                <div class="long rent">{#each hereRent as one (one.ship)}<button class="row two" onclick={() => seeShip(one.ship)}><span class="name">{one.ship}</span><strong>{money(one.price)}</strong></button>{/each}</div>
              </section>
            {/if}
          </div>
        </div>
      {:else}
        <p class="none">No prices for where you are. Choose a place above, or look at the other pages: they count from the nearest place the app knows.</p>
      {/if}

    {:else if kept.page === "sell"}
      <div class="page main">
        <section class="box">
          <div class="tools">
            <div class="field"><small>I HAVE</small><SearchSelect groups={options(goods)} value={good} onchange={(value) => (kept.good = value)} label="Goods" placeholder="Find goods…" /></div>
            <label class="field"><input type="number" min="1" value={load} onchange={(event) => (kept.load = typed(event, 1))} /><small>SCU</small></label>
            {@render systems()}
            <div class="last">{@render choice("Order", ORDERS, kept.order, (order) => (kept.order = order))}</div>
          </div>
          <div class="long">
            <div class="row sell head"><span>WHERE</span><span class="end">PER SCU</span><span class="end">FOR MY LOAD</span><span class="end">DISTANCE</span><span>DEMAND</span><span class="end seen">SEEN</span></div>
            {#each buyers.slice(0, MOST) as one (one.place.id)}
              <div class={["row", "sell", { best: one.sell === top }]}>{@render where(one.place)}<strong>{money(one.sell)}</strong><strong class={{ gain: one.sell === top }}>{shortMoney(one.sell * load)}</strong>{@render distance(one.place)}{@render demand(one, load)}{@render seen(one.seen)}</div>
            {:else}<p class="none">Nobody buys it in this system.</p>{/each}
          </div>
        </section>
        <div class="side">
          {#each [{ title: "BEST PRICE WITH ROOM LEFT", one: advice.best }, { title: "THE NEAREST", one: advice.nearest }] as { title, one } (title)}
            {#if one}
              <section class="box advice"><small>{title}</small><b>{one.place.name}</b><span>{money(one.sell * load)} aUEC for {load} SCU</span><small>{one.place.system.toUpperCase()} · {farText(from, one.place)}</small></section>
            {/if}
          {/each}
          <section class="box"><h3>DEMAND</h3><p>Green and long: the shop still buys a lot. Red and short: it is almost full, and may refuse your load.</p><p>600+ SCU: it takes at least that, going by what players last saw in it; orange when your load is bigger. No number: UEX cannot tell, most often because the shop is empty and takes a lot.</p></section>
        </div>
      </div>

    {:else if kept.page === "routes"}
      {#if range}
        <section class="box range">
          <div>
            <small>QUANTUM RANGE NOW</small>
            <strong class:short={range.now < range.full / 4}>{Math.round(range.now)} Gm <span>of {Math.round(range.full)}</span></strong>
            <small>{flown ? `${flown.toUpperCase()} · ` : ""}{Math.round((range.now / range.full) * 100)}% OF THE TANK</small>
          </div>
          <div class="ruler" aria-hidden="true">
            <div><i style:width={`${Math.min(1, range.now / range.full) * 100}%`}></i></div>
            {#each marks as mark (mark.name)}<span class={{ low: mark.low, out: mark.gm > range.now, last: mark.at > 0.9 }} style:left={`${mark.at * 100}%`}>{mark.name} {Math.round(mark.gm)}</span>{/each}
          </div>
          <small class="how" title={range.measured ? "What your drive burnt on that jump, for the distance it made" : "The game does not say which quantum drive your ship has: this counts with the one it is sold with"}>{range.measured ? "MEASURED ON YOUR LAST JUMP" : "STOCK DRIVE: CHECKED AT YOUR NEXT JUMP"}</small>
        </section>
      {/if}
      <section class="box">
        <div class="tools">
          {@render choice("Way", WAYS, kept.back, (back) => (kept.back = back))}
          <label class="field"><small>MY HOLD</small><input type="number" min="0" placeholder={ship ? String(ship.scu) : "SCU"} value={kept.hold ?? ship?.scu ?? ""} onchange={(event) => (kept.hold = typed(event, 0))} /><small>SCU{kept.hold === null && ship ? ` · ${ship.name.toUpperCase()}` : ""}</small></label>
          <label class="field"><small>I CAN SPEND</small><input class="wide" type="number" min="0" step="10000" disabled={kept.noLimit} placeholder="No limit" value={kept.noLimit ? "" : (kept.money ?? balance ?? "")} onchange={(event) => (kept.money = typed(event, 0))} /><small>aUEC</small></label>
          <label class="field check"><input class="switch" type="checkbox" bind:checked={kept.noLimit} /><small>NO LIMIT</small></label>
          <label class="field check"><input class="switch" type="checkbox" bind:checked={kept.illegal} /><small>ILLEGAL GOODS</small></label>
          {@render systems()}
          <div class="last">{@render choice("Order", ROUTE_ORDERS, kept.routeOrder, (order) => (kept.routeOrder = order))}</div>
        </div>
        {#if kept.back}
          <div class={["row", "trip", "head", { fuelled: reach }]}><span>GO TO</span><span>BUY HERE, SELL THERE</span><span>BUY THERE, SELL HERE</span><span class="end">DISTANCE</span>{#if reach}<span>{chosen ? "FUEL THERE, FROM A FULL TANK" : "QUANTUM FUEL THERE"}</span>{/if}<span class="end">TOTAL</span></div>
          {#each trips.slice(0, MOST) as { place: there, out, back, gain }, index (there.id)}
            <div class={["row", "trip", { best: index === 0, fuelled: reach }]}>
              {@render where(there)}{#if out}{@render leg(out)}{:else}<small class="empty">GO EMPTY: NOTHING HERE PAYS THERE</small>{/if}{#if back}{@render leg(back)}{:else}<small class="empty">COME BACK EMPTY: NOTHING PAYS HERE</small>{/if}{@render distance(there)}{#if reach}{@render fuelLeft(there)}{/if}<strong class="gain total">+{money(gain)}</strong>
            </div>
          {/each}
        {:else}
        <div class={["row", "route", "head", { fuelled: reach }]}><span>BUY HERE</span><span>SELL AT</span><span class="end">YOU PAY</span><span class="end">YOU GET</span><span class="end">DISTANCE</span>{#if reach}<span>{chosen ? "FUEL, FROM A FULL TANK" : "QUANTUM FUEL"}</span>{/if}<span>DEMAND</span><span class="end">PROFIT</span></div>
        {#each routes.slice(0, MOST) as one, index (`${one.good}/${one.sell.place.id}`)}
          <div class={["row", "route", { best: index === 0, fuelled: reach }]} title={`Prices seen: ${seenText(one.buy.seen, now).toLowerCase()} here, ${seenText(one.sell.seen, now).toLowerCase()} there`}>
            <span class="where"><span>{one.good}{@render illegal(one.good)}</span><small>{loadText(one, hold)}</small></span>
            {@render where(one.sell.place)}<strong class="pay">{shortMoney(one.cost)}</strong><strong class="pay">{shortMoney(one.cost + one.gain)}</strong>{@render distance(one.sell.place)}{#if reach}{@render fuelLeft(one.sell.place)}{/if}{@render demand(one.sell, one.scu)}<strong class="gain">+{money(one.gain)}</strong>
          </div>
        {/each}
        {/if}
        {#if !routes.length && !trips.length}
          <p class="none">{!place ? "No prices for where you are: choose a place above." : hold < 1 ? "Say how much your ship carries." : kept.back ? "No trip from here pays, with these choices." : "Nothing here sells for more elsewhere, with these choices."}</p>
        {/if}
      </section>

    {:else if kept.page === "refinery"}
      <div class="page main">
        <section class="box">
          <div class="tools"><div class="field"><small>MY ORE</small><SearchSelect groups={options(ores)} value={ore} onchange={(value) => (kept.ore = value)} label="Ore" placeholder="Find an ore…" /></div><small>WHAT EACH REFINERY ADDS OR TAKES FOR THIS ORE</small></div>
          <div class="row refine head"><span>REFINERY</span><span>YIELD</span><span></span><span class="end">DISTANCE</span></div>
          {#each refineries as one (one.place.id)}
            <div class={["row", "refine", { best: one.bonus === refineries[0].bonus }]}>{@render where(one.place)}<span class="yield"><i class:less={one.bonus < 0} style:width={`${(Math.abs(one.bonus) / most) * 50}%`}></i></span><strong class={one.bonus < 0 ? "loss" : "gain"}>{one.bonus > 0 ? "+" : ""}{one.bonus}%</strong>{@render distance(one.place)}</div>
          {/each}
        </section>
        <section class="box">
          <h3>THEN SELL {refined(ore).toUpperCase()} <small class="unit">aUEC / SCU</small></h3>
          {#each refinedBuyers as one (one.place.id)}
            <button class="row three" title="See every place that buys it" onclick={() => seeGood(refined(ore))}>{@render where(one.place)}<strong>{money(one.sell)}</strong>{@render distance(one.place)}</button>
          {:else}<p class="none">No price known for it once refined.</p>{/each}
        </section>
      </div>

    {:else if kept.page === "fuel"}
      <section class="box">
        <div class="tools">
          {@render choice("Fuel", FUELS, kept.fuel, (kind) => (kept.fuel = kind))}
          <div class="last">{@render choice("Order", FUEL_ORDERS, kept.fuelOrder, (order) => (kept.fuelOrder = order))}</div>
        </div>
        <div class="row pump head"><span>WHERE</span><span class="end">PER SCU</span><span class="end">MORE THAN THE CHEAPEST</span><span class="end">DISTANCE</span><span class="end seen">SEEN</span></div>
        {#each pumps.slice(0, MOST) as one (one.place.id)}
          <div class={["row", "pump", { best: one.price === cheapest }]}>{@render where(one.place)}<strong>{money(one.price)}</strong><small class={["end", { gain: one.price === cheapest }]}>{one.price === cheapest ? "CHEAPEST" : `+${money(one.price - cheapest)}`}</small>{@render distance(one.place)}{@render seen(one.seen)}</div>
        {/each}
      </section>

    {:else}
      <div class="page main ships">
        <div>
          <header class="ship" class:pictured={shipImages}>
            {#if shipImages}<div class="photo"><ShipPhoto name={shipName} images={shipImages} cleared={shipImagesCleared} /></div>{/if}
            <div>
              <h3>{shipName}</h3>
              <dl>
                <div><dt>CARGO</dt><dd>{shipScu ? `${money(shipScu)} SCU` : "None"}</dd></div>
                <div><dt>RENT, A DAY</dt><dd>{shipLine?.rent ? `from ${money(shipLine.rent)}` : "Not for rent"}</dd></div>
                <div><dt>BUY</dt><dd>{shipLine?.buy ? `from ${money(shipLine.buy)}` : "Not in shops"}</dd></div>
              </dl>
              {#if shipImages}<small>PHOTO: FLEETYARDS.NET</small>{/if}
            </div>
          </header>
          <div class="page both">
            {@render offers("TO RENT", "aUEC / DAY", offersOf(lists.rent, shipName, from), "Not for rent anywhere.")}
            {@render offers("TO BUY", "aUEC", offersOf(lists.buy, shipName, from), "No shop in the game sells it, as far as UEX knows.")}
          </div>
        </div>
        <section class="box">
          <input type="search" placeholder="Find a ship…" aria-label="Find a ship" bind:value={kept.words} />
          <div class="long">
            <div class={["row", "three", "head", { pictures: shipImages }]}>{#if shipImages}<span></span>{/if}<span>SHIP</span><span class="end">RENT</span><span class="end">BUY</span></div>
            {#each found as line (line.name)}
              <button class={["row", "three", { best: line.name === shipName, pictures: shipImages }]} onclick={() => (kept.ship = line.name)}>{#if shipImages}<ShipPhoto small name={line.name} images={shipImages} cleared={shipImagesCleared} />{/if}<span class="name">{line.name}</span><small class="end">{line.rent === null ? "—" : shortMoney(line.rent)}</small><small class="end">{line.buy === null ? "—" : shortMoney(line.buy)}</small></button>
            {:else}<p class="none">No ship with this name.</p>{/each}
          </div>
        </section>
      </div>
    {/if}
  {/if}

  {#if status && kept.page === "runs"}
    <footer><p>Rewards of missions are not counted here. A place has a name only when the app was open.</p></footer>
  {:else if status?.enabled}
    <footer>
      <p>Prices come from players and can be old or wrong: SEEN says when each was last reported. Distances are in a straight line: 1 Gm is a million kilometres. Not made or endorsed by Cloud Imperium Games.</p>
      {#if status.failed && lists}<p>UEX does not answer: these are the last prices read.</p>{/if}
      {#if !remote}<button class="button" disabled={busy} onclick={() => void turn(false)}>TURN PRICES OFF</button>{/if}
    </footer>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</div>

<style>
  .trade {
    container-type: inline-size;
    display: grid;
    align-content: start;
    gap: 12px;
    padding: 14px;
  }

  .trade:focus-visible {
    outline: none;
  }

  small,
  p,
  .head,
  .choice button {
    margin: 0;
    color: var(--muted);
    font: 600 0.64rem/1.45 var(--font-mono);
    letter-spacing: 0.05em;
  }

  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 10px 16px;
    padding: 3px 1px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .heading > div:first-child {
    display: grid;
    gap: 5px;
  }

  .heading p {
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .heading a {
    color: inherit;
  }

  h2 {
    margin: 0;
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  .choice {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .choice button {
    padding: 5px 11px;
    border: 0;
    border-right: 1px solid var(--edge-soft);
    background: none;
    letter-spacing: 0.08em;
    cursor: pointer;
    white-space: nowrap;
  }

  .choice button:last-child {
    border-right: 0;
  }

  .choice button:hover {
    color: var(--text);
  }

  .choice button.active {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent-bright);
  }

  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .place {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 20px;
    padding: 11px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-left: 3px solid var(--accent);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--accent) 5%, var(--panel));
  }

  .pick > :global(.search-select) {
    flex: 1;
  }

  .place > div:first-child {
    display: grid;
    gap: 3px;
  }

  .place strong {
    font: 700 1.15rem var(--font-ui);
  }

  ul {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    padding: 3px 7px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .pick,
  .field {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pick {
    min-width: 260px;
  }

  .pick small,
  .field small {
    flex: none;
  }

  .field > :global(.search-select) {
    min-width: 170px;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding-bottom: 8px;
  }

  .last {
    margin-left: auto;
  }

  input:not(.switch) {
    width: 92px;
    height: 28px;
    padding: 0 9px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.74rem var(--font-mono);
  }

  .switch {
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: 10px;
    appearance: none;
    background: var(--panel-deep);
    cursor: pointer;
  }

  .switch::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--muted);
    content: "";
  }

  .switch:checked {
    border-color: var(--ink-good-edge);
    background: color-mix(in srgb, var(--signal) 20%, transparent);
  }

  .switch:checked::after {
    left: 19px;
    background: var(--signal);
  }

  input.wide {
    width: 130px;
  }

  input[type="search"] {
    width: 100%;
  }

  .page {
    display: grid;
    align-items: start;
    gap: 12px;
  }

  .here {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.8fr);
  }

  .main {
    grid-template-columns: minmax(0, 1fr) minmax(280px, 0.38fr);
  }

  .both {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .side {
    display: grid;
    gap: 12px;
  }

  .box {
    min-width: 0;
    padding: 11px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: var(--panel);
  }

  h3 {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 6px;
    color: var(--accent);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .unit {
    margin-left: auto;
  }

  .ship {
    display: grid;
    align-items: center;
    gap: 12px 20px;
    margin-bottom: 12px;
  }

  .ship.pictured {
    grid-template-columns: minmax(0, 420px) minmax(180px, 1fr);
  }

  /* Holds its place: the lists under it do not jump when the photo comes. */
  .photo {
    aspect-ratio: 5 / 3;
  }

  .ship h3 {
    margin: 0;
    color: var(--text);
    font: 700 1.6rem var(--font-ui);
    letter-spacing: 0;
  }

  dl {
    margin: 10px 0;
  }

  dl div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 14px;
    max-width: 330px;
    padding: 5px 0;
    border-top: 1px solid var(--edge-soft);
  }

  dt {
    color: var(--muted);
    font: 600 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  dd {
    margin: 0;
    font: 700 0.95rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .long {
    max-height: 62vh;
    overflow: auto;
    scrollbar-width: thin;
  }

  .long.rent {
    max-height: 260px;
  }

  .row {
    display: grid;
    width: 100%;
    min-height: 33px;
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
    letter-spacing: 0.08em;
  }

  /* Stays above a list that scrolls. */
  .long > .head {
    position: sticky;
    z-index: 1;
    top: 0;
    background: var(--panel);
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

  .goods {
    grid-template-columns: minmax(0, 1fr) 70px 72px 62px;
  }

  .goods.short {
    grid-template-columns: minmax(0, 1fr) 80px 66px;
  }

  .stock {
    display: grid;
    gap: 3px;
    white-space: nowrap;
  }

  .stock small:not(.old) {
    color: var(--text);
  }

  .sell {
    grid-template-columns: minmax(0, 1fr) 90px 96px 92px 72px 66px;
  }

  .route {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 84px 84px 92px 72px 96px;
  }

  .route.fuelled {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 72px 72px 92px minmax(160px, 0.9fr) 72px 92px;
  }

  .trip {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1.5fr) 92px 92px;
  }

  .trip.fuelled {
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.4fr) minmax(0, 1.4fr) 78px minmax(150px, 0.8fr) 88px;
  }

  .trip:not(.head) {
    padding-block: 7px;
  }

  .leg {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 1px 10px;
    min-width: 0;
  }

  .leg strong {
    font-size: 0.82rem;
  }

  .leg .level {
    justify-self: end;
  }

  .refine {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) 52px 92px;
  }

  .pump {
    grid-template-columns: minmax(0, 1.4fr) 80px minmax(80px, 0.6fr) 92px 70px;
  }

  .three {
    grid-template-columns: minmax(0, 1fr) 84px 92px;
  }

  .three.pictures {
    grid-template-columns: 50px minmax(0, 1fr) 52px 58px;
    gap: 0 10px;
  }

  .two {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .name,
  .where > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .where {
    display: grid;
    min-width: 0;
    gap: 1px;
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

  .row .gain {
    color: var(--signal);
  }

  .row .loss {
    color: var(--error);
  }

  .old {
    color: var(--warning);
  }

  em {
    margin-left: 6px;
    padding: 1px 4px;
    border: 1px solid color-mix(in srgb, var(--error) 55%, var(--edge));
    border-radius: calc(3px * var(--round));
    color: var(--error);
    font: 600 0.56rem var(--font-mono);
    vertical-align: 1px;
  }

  .level {
    display: inline-flex;
    gap: 2px;
  }

  .level i {
    width: 5px;
    height: 11px;
    border-radius: 1px;
    background: var(--edge);
  }

  .good .on {
    background: var(--signal);
  }

  .fair .on {
    background: var(--warning);
  }

  .poor .on {
    background: var(--error);
  }

  .fuel {
    display: grid;
    gap: 3px;
  }

  .fuel > span {
    overflow: hidden;
    height: 5px;
    border-radius: 2px;
    background: var(--panel-deep);
  }

  .fuel i {
    display: block;
    height: 100%;
    background: var(--tone);
  }

  .fuel small {
    color: var(--tone);
    white-space: nowrap;
  }

  .fuel.good {
    --tone: var(--signal);
  }

  .fuel.fair {
    --tone: var(--warning);
  }

  .fuel.poor {
    --tone: var(--error);
  }

  .range {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px 26px;
    padding: 13px 16px;
  }

  .range > div:first-child {
    display: grid;
    gap: 5px;
  }

  .range strong {
    font: 700 1.9rem/1 var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .range strong.short {
    color: var(--warning);
  }

  .range strong span {
    color: var(--muted);
    font: 600 0.78rem var(--font-ui);
  }

  .how {
    max-width: 180px;
  }

  .ruler {
    position: relative;
    height: 46px;
  }

  .ruler div {
    position: absolute;
    inset: 16px 0 auto;
    height: 12px;
    border: 1px solid var(--edge);
    border-radius: 3px;
    background: var(--panel-deep);
  }

  .ruler i {
    display: block;
    height: 100%;
    border-radius: 2px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--signal) 45%, transparent), var(--signal));
  }

  .ruler > span {
    position: absolute;
    top: 0;
    color: var(--text);
    font: 600 0.6rem var(--font-mono);
    transform: translateX(-50%);
    white-space: nowrap;
  }

  /* Its line stays on its place, whatever side the words are on. */
  .ruler > span.last {
    transform: translateX(-100%);
  }

  .ruler > span::after {
    position: absolute;
    top: 14px;
    left: 50%;
    width: 1px;
    height: 18px;
    background: currentcolor;
    content: "";
  }

  .ruler > span.last::after {
    left: 100%;
  }

  .ruler > span.low {
    top: 33px;
  }

  .ruler > span.low::after {
    top: -20px;
  }

  .ruler > span.out {
    color: var(--muted);
  }

  .yield {
    position: relative;
    height: 9px;
    border-radius: 2px;
    background: var(--panel-deep);
  }

  .yield i {
    position: absolute;
    inset: 0 auto 0 50%;
    border-radius: 2px;
    background: var(--signal);
  }

  .yield i.less {
    inset: 0 50% 0 auto;
    background: var(--error);
  }

  .yield::after {
    position: absolute;
    inset: -3px auto -3px 50%;
    width: 1px;
    background: var(--muted);
    content: "";
  }

  .advice {
    display: grid;
    gap: 3px;
    border-color: color-mix(in srgb, var(--signal) 40%, var(--edge));
    background: color-mix(in srgb, var(--signal) 7%, var(--panel));
  }

  .advice b {
    font: 700 1.2rem var(--font-ui);
  }

  .advice span {
    font-size: 0.88rem;
  }

  .off {
    display: grid;
    max-width: 720px;
    justify-items: start;
    gap: 10px;
    padding: 18px 20px;
  }

  .off p {
    color: var(--text);
    font: 400 0.92rem/1.5 var(--font-ui);
    letter-spacing: 0;
  }

  .none {
    padding: 12px 4px;
    font: 400 0.88rem/1.5 var(--font-ui);
    letter-spacing: 0;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 20px;
  }

  footer .button {
    flex: none;
  }

  .problem {
    color: var(--error);
  }

  @container (max-width: 1050px) {
    /* The ruler on a line of its own: its names touched. */
    .range {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .ruler {
      grid-row: 2;
      grid-column: 1 / -1;
    }

    .here,
    .main {
      grid-template-columns: minmax(0, 1fr);
    }

    .ships > .box {
      order: -1;
    }

    .ships .long {
      max-height: 240px;
    }

    .route.fuelled {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 92px minmax(170px, 0.9fr) 96px;
    }

    .trip.fuelled {
      grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.4fr) minmax(0, 1.4fr) 88px;
    }

    .trip.fuelled.head > :is(:nth-child(4), :nth-child(5)) {
      display: none;
    }

    /* The distance and the fuel, under the place and the loads. */
    .trip.fuelled > :is(.far, .fuel) {
      grid-row: 2;
      padding-top: 5px;
    }

    .trip.fuelled > .far {
      text-align: left;
    }

    .trip.fuelled > .fuel {
      grid-column: 2 / -1;
    }

    .route.fuelled .pay,
    .route.fuelled .demand,
    .route.fuelled.head span:is(:nth-child(3), :nth-child(4), :nth-child(7)) {
      display: none;
    }
  }

  /* A phone. */
  @container (max-width: 640px) {
    .choice {
      flex-wrap: wrap;
    }

    .choice button {
      flex: 1;
      padding: 9px 8px;
    }

    .heading > .page-switch {
      width: 100%;
      flex-wrap: wrap;
    }

    .heading > .page-switch button {
      flex: 1 0 30%;
    }

    .both,
    .ship.pictured {
      grid-template-columns: minmax(0, 1fr);
    }

    .long {
      max-height: none;
    }

    .place ul {
      order: 1;
      flex-basis: 100%;
    }

    .pick {
      width: 100%;
    }

    .last {
      width: 100%;
      margin: 0;
    }

    .row {
      gap: 0 10px;
    }

    .seen,
    .pay,
    .route.head,
    .trip.head,
    .sell.head,
    .pump.head {
      display: none;
    }

    /* "OTHER SYSTEM" on two lines. */
    .far {
      white-space: normal;
    }

    .three:not(.pictures) {
      grid-template-columns: minmax(0, 1fr) 76px 62px;
    }

    .goods {
      grid-template-columns: minmax(0, 1fr) auto 72px;
    }

    .goods.short {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .sell {
      grid-template-columns: minmax(0, 1fr) auto 72px;
    }

    .sell > strong:nth-of-type(2) {
      display: none;
    }

    .sell > .end,
    .route > .end {
      display: none;
    }

    .route,
    .route.fuelled {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    }

    .trip,
    .trip.fuelled {
      grid-template-columns: minmax(0, 1fr) auto auto;
      row-gap: 7px;
    }

    /* The place and the total first, then each way on a line of its own. */
    .trip:not(.head) > .far {
      grid-row: 1;
      grid-column: 2;
      padding: 0;
      text-align: right;
    }

    .trip > .total {
      grid-row: 1;
      grid-column: 3;
    }

    .trip > .leg,
    .trip > .empty {
      grid-column: 1 / -1;
      padding-left: 10px;
      border-left: 2px solid var(--edge);
    }

    .trip.fuelled > .fuel {
      grid-row: auto;
      grid-column: 1 / -1;
      padding-top: 0;
    }

    .trip.fuelled > small:not(.far, .empty) {
      display: none;
    }

    .route .fuel {
      grid-row: 2;
      grid-column: 1 / -1;
      padding: 3px 0 2px;
    }

    .route.fuelled > small {
      display: none;
    }

    .range {
      grid-template-columns: minmax(0, 1fr);
    }

    .ruler {
      grid-row: auto;
      height: 12px;
    }

    .ruler div {
      top: 0;
    }

    .ruler > span {
      display: none;
    }

    .how {
      max-width: none;
    }

    .route .demand {
      display: none;
    }

    .refine {
      grid-template-columns: minmax(0, 1fr) 46px 70px;
    }

    .refine .yield,
    .refine.head span:nth-child(2) {
      display: none;
    }

    .pump {
      grid-template-columns: minmax(0, 1fr) auto auto 70px;
    }

    footer {
      display: grid;
    }
  }
</style>
