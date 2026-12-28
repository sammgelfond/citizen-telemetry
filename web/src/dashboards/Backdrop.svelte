<script lang="ts">
  import { getContext } from "svelte";
  import { CARD_DATA, NO_CARD_DATA, type CardData } from "../cards";
  import type { Back } from "../dashboards";
  import MapPanel from "../MapPanel.svelte";
  import { shipPosterUrl } from "../visuals";
  import Planet from "./Planet.svelte";
  import { worldAt } from "./worldAt";

  /** Behind the instruments: the planet the player is at, the photo of their ship, the map, the stars, or the theme alone. */
  let { back, values }: { back: Back; values: Record<string, unknown> } = $props();

  const context = getContext<{ readonly data: CardData } | undefined>(CARD_DATA);
  const data = $derived(context?.data ?? NO_CARD_DATA);
  /** Before the game says where the player is: Hurston. */
  const world = $derived(back.world ?? worldAt(data.here.place ?? []) ?? "Hurston");
  const poster = $derived(shipPosterUrl(values["vehicle.state.class_name"], data.shipImages, data.shipImagesCleared));
  /** The photo that could not be had: the stars take its place. */
  let missing = $state<string | null>(null);

  // The same sky every time.
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const STARS = Array.from({ length: 260 }, () => ({ x: next() * 1600, y: next() * 900, r: next() ** 4 * 1.5 + 0.35, light: next() * 0.65 + 0.15 }));
  /** Drawn at one of three sizes: the slider does not paint it anew at each step. */
  const drawn = $derived(back.size <= 700 ? 700 : back.size <= 1500 ? 1300 : 2200);
</script>

{#snippet sky(light = 1)}
  <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
    {#each STARS as star, i (i)}<circle cx={star.x} cy={star.y} r={star.r} opacity={star.light * light} />{/each}
  </svg>
{/snippet}

<div class={`back ${back.kind} ${back.shade}`} aria-hidden="true">
  {#if back.kind === "stars"}
    {@render sky()}
  {:else if back.kind === "planet"}
    {@render sky()}
    <div class="ball" style={`left:${back.x}%;top:${back.y}%;width:${back.size / 14.4}cqw;height:${back.size / 14.4}cqw`}>
      <Planet name={world} size={drawn} light={back.light} />
    </div>
  {:else if back.kind === "map"}
    {@render sky(0.6)}
    <div class="chart"><MapPanel here={data.here} members={data.members} missions={data.missions} /></div>
  {:else if back.kind === "photo"}
    {#if poster && poster !== missing}<img src={poster} alt="" onerror={() => (missing = poster)} />{:else}{@render sky()}{/if}
  {/if}
  <i></i>
</div>

<style>
  .back {
    container-type: inline-size;
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: var(--background);
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  circle {
    fill: #fff;
  }
  .ball {
    position: absolute;
    transform: translate(-50%, -50%);
  }
  .planet {
    background: radial-gradient(80% 90% at 75% 60%, color-mix(in srgb, var(--accent) 14%, #07080b), #050609 70%);
  }
  .stars {
    background: radial-gradient(90% 80% at 60% 40%, color-mix(in srgb, var(--accent) 9%, #07080c), #040507 75%);
  }
  .photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 32%;
  }
  i {
    position: absolute;
    inset: 0;
  }
  .photo i {
    background:
      linear-gradient(
        90deg,
        color-mix(in srgb, var(--background) 92%, transparent),
        color-mix(in srgb, var(--background) 60%, transparent) 30%,
        transparent 58%
      ),
      linear-gradient(0deg, var(--background) 3%, color-mix(in srgb, var(--background) 72%, transparent) 26%, transparent 52%);
  }
  .map {
    background: radial-gradient(60% 70% at 50% 45%, color-mix(in srgb, var(--accent) 12%, #05070c), #04050a 75%);
  }
  .chart {
    position: absolute;
    inset: 0 23.6% 12%;
    mask: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
  }
  .chart :global(.where) {
    display: none;
  }
  .chart :global(.map-panel),
  .chart :global(.map-panel > *) {
    border: 0 !important;
    box-shadow: none !important;
  }
  .back.bottom i {
    background:
      linear-gradient(0deg, #04060bdd, transparent 34%), linear-gradient(180deg, #04060b88, transparent 30%), linear-gradient(90deg, #04060bcc, transparent 32%),
      linear-gradient(#04060b4d, #04060b4d);
  }
  .planet i {
    background: radial-gradient(120% 110% at 50% 45%, transparent 55%, #000a);
  }
  .back.left i {
    background: linear-gradient(90deg, #050609ee 4%, #05060999 26%, transparent 50%), linear-gradient(0deg, #050609bb, transparent 28%);
  }
  .metal {
    background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 5%, #0d0d0d), color-mix(in srgb, var(--accent) 2%, #080808) 60%, #050505);
  }
  .metal i {
    background: repeating-linear-gradient(0deg, #ffffff05 0 1px, transparent 1px 3px), radial-gradient(80% 60% at 50% 0, #ffffff0c, transparent);
  }
  .plain i {
    background:
      radial-gradient(60% 65% at 50% 46%, color-mix(in srgb, var(--accent) 15%, transparent), transparent),
      repeating-linear-gradient(0deg, color-mix(in srgb, var(--accent) 5%, transparent) 0 1px, transparent 1px 30px),
      repeating-linear-gradient(90deg, color-mix(in srgb, var(--accent) 5%, transparent) 0 1px, transparent 1px 30px);
  }
</style>
