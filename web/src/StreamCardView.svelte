<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import { parseShipSpecs, type ShipSpecs } from "./shipSpecs";
  import StreamCard from "./StreamCard.svelte";
  import StreamBanner from "./StreamBanner.svelte";
  import { BannerNews, CARD_WIDTH, inShip, onFoot, SOURCE_HEIGHT, TEST_MS, TEST_VALUES, testBanners, type Banner } from "./streamCard";
  import { parseItemNames, type ItemNames } from "./weapons";

  /** The page of the browser source in OBS (`/card`): the card at the bottom, the banners above it, see-through around them, as large as the source. */
  let values = $state.raw<Record<string, unknown>>({});
  let names = $state.raw<ItemNames>({});
  let specs = $state.raw<ShipSpecs | null>(null);
  let shipImages = $state(false);
  let shipImagesCleared = $state(0);
  let shown = $state(false);
  let width = $state(CARD_WIDTH);
  let height = $state(SOURCE_HEIGHT);
  const scale = $derived(Math.min(width / CARD_WIDTH, height / SOURCE_HEIGHT));

  // The banners wait for each other.
  let banners = $state.raw<Banner[]>([]);
  const news = new BannerNews();
  /** TEST: an example for a while, when there is nothing real to show. */
  let testing = $state(false);
  let tests: number | null = null;
  let testEnd: ReturnType<typeof setTimeout> | undefined;

  function followTests(count: unknown): void {
    if (typeof count !== "number") return;
    if (tests !== null && count > tests) {
      banners = testBanners(count);
      testing = true;
      clearTimeout(testEnd);
      testEnd = setTimeout(() => (testing = false), TEST_MS);
    }
    tests = count;
  }

  function read(event: MessageEvent): void {
    const message = JSON.parse(String(event.data)) as Record<string, unknown>;
    values = (message.values ?? {}) as Record<string, unknown>;
    names = parseItemNames(message.itemNames);
    specs = parseShipSpecs(message.shipSpecs);
    shipImages = message.shipImages === true;
    shipImagesCleared = typeof message.shipImagesCleared === "number" ? message.shipImagesCleared : 0;
    applyAppTheme(document.documentElement, message.appTheme);
    const seen = (message.news ?? {}) as Record<string, unknown>;
    // On foot, the values come only when the player ticked it.
    shown = message.live === true && (inShip(values) || (onFoot(values) && "actor.vitals.health.current" in values));
    const found = news.read(seen, Date.now());
    if (message.live === true && found.length) banners = [...banners, ...found];
    followTests(seen.tests);
  }

  onMount(() => {
    document.documentElement.classList.add("stream-card-page");
    let events: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      events = new EventSource("/card/events");
      events.onmessage = read;
      // The app closed, or the card was turned off: nothing old stays on the stream.
      events.onerror = () => {
        shown = false;
        banners = [];
        // Another start of the app counts from 0 again.
        tests = null;
        events?.close();
        retry = setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      clearTimeout(retry);
      clearTimeout(testEnd);
      events?.close();
    };
  });
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

<div class="scaled" style={`width:${CARD_WIDTH}px;transform:scale(${scale})`}>
  {#if banners.length}
    {#key banners[0].id}<StreamBanner banner={banners[0]} ondone={() => (banners = banners.slice(1))} />{/key}
  {/if}
  {#if shown}
    <StreamCard {values} {names} {specs} {shipImages} {shipImagesCleared} />
  {:else if testing}
    <StreamCard values={TEST_VALUES} names={{}} specs={null} shipImages={false} shipImagesCleared={0} />
  {/if}
</div>

<style>
  :global(html.stream-card-page),
  :global(html.stream-card-page body) {
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: transparent;
    /* A dark colour scheme would give the page an opaque dark canvas behind everything. */
    color-scheme: normal;
  }

  .scaled {
    position: absolute;
    bottom: 0;
    left: 0;
    display: grid;
    /* A long name is cut, it does not widen the banner. */
    grid-template-columns: 100%;
    gap: 8px;
    transform-origin: 0 100%;
  }
</style>
