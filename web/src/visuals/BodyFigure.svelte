<script lang="ts" module>
  /** Whether the card is a light one: its text is dark then. */
  function isLight(element: Element): boolean {
    const { color } = getComputedStyle(element);
    const [red, green, blue] = (color.match(/-?[\d.]+/g) ?? []).map(Number).map((value) => (color.startsWith("rgb") ? value / 255 : value));
    return red * 0.3 + green * 0.59 + blue * 0.11 < 0.5;
  }
</script>

<script lang="ts">
  import { look, SHAPES, type FigureTone, type Hurt } from "../figure";

  /** The player out of a seat: a hurt part is filled with its injury's colour, a low health colours the whole body. */
  let { hurt = [], tone, floor = true }: { hurt?: readonly Hurt[]; tone: FigureTone; /** The ring under the feet: not in space. */ floor?: boolean } = $props();

  let figure: SVGSVGElement;
  let light = $state(false);

  $effect(() => {
    const read = () => (light = isLight(figure));
    read();
    const themes = new MutationObserver(read);
    themes.observe(document.documentElement, { attributeFilter: ["data-app-theme"] });
    return () => themes.disconnect();
  });
</script>

<svg bind:this={figure} class:light viewBox="0 0 250 500" aria-hidden="true">
  {#if floor}
    <ellipse cx="125" cy="462" rx="92" ry="17" />
    <ellipse class="inner" cx="125" cy="462" rx="74" ry="13" />
  {/if}
  <g transform="translate(125 0)">
    {#each look(hurt, tone, light) as { part, colour, hurt: filled } (part)}
      <g class:filled fill={colour} stroke={colour}>
        {#each SHAPES[part] as points (points)}<polygon {points} />{/each}
      </g>
    {/each}
  </g>
</svg>

<style>
  svg {
    --ring: #5fd3ee;
    display: block;
    height: 100%;
    aspect-ratio: 1 / 2;
  }

  .light {
    --ring: #146892;
  }

  polygon {
    fill-opacity: 0.2;
    stroke-width: 2.4;
    stroke-linejoin: round;
  }

  .filled polygon {
    fill-opacity: 0.75;
  }

  ellipse {
    fill: none;
    stroke: var(--ring);
    stroke-width: 2.4;
  }

  .inner {
    opacity: 0.45;
    stroke-dasharray: 7 5;
    stroke-width: 1.4;
  }
</style>
