<script lang="ts">
  import { setContext, untrack } from "svelte";
  import { CARD_DATA, type CardData } from "../cards";
  import { PAGE, type Dashboard } from "../dashboards";
  import { DASHBOARD_VALUES, sampleCardData } from "../hudSample";
  import Stage from "./Stage.svelte";

  /**
   * A dashboard in small, still, in the theme worn, with the values of the moment it opened. Nothing in it can be pressed.
   * Without the game, made-up values, and no photo asked for a ship nobody flies.
   */
  let { dashboard, values, data }: { dashboard: Dashboard; values: Record<string, unknown>; data: CardData } = $props();

  const live = untrack(() => data.live);
  const still = untrack(() => (live ? values : DASHBOARD_VALUES));
  /** A made-up place where the player's is not known; a map remembers what it is given, so never on one. */
  const placed = untrack(() => data.here.place?.length || dashboard.back.kind === "map" || dashboard.buttons.some(({ card }) => card?.startsWith("map")));
  const somewhere = untrack(() => (placed ? {} : { here: { ...data.here, place: ["Stanton", "Hurston", "Lorville"] }, sample: true }));
  const stillData = untrack(() => ({ ...(live ? data : { ...sampleCardData(data.here), shipImages: false }), ...somewhere }));
  setContext(CARD_DATA, { data: stillData });

  /** Drawn once it comes near the window: a list of them holds planets and screens nobody looks at yet. */
  let near = $state(false);
  function watch(node: HTMLElement) {
    const observer = new IntersectionObserver(
      (seen) => {
        if (!seen.some((one) => one.isIntersecting)) return;
        near = true;
        observer.disconnect();
      },
      { rootMargin: "150px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }
</script>

<div class="preview" style={`aspect-ratio:${PAGE.width}/${PAGE.height}`} inert aria-hidden="true" {@attach watch}>
  {#if near}<Stage {dashboard} values={still} live />{/if}
</div>

<style>
  .preview {
    overflow: hidden;
    width: 100%;
    background: var(--background);
  }
</style>
