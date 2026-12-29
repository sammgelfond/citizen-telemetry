<script lang="ts">
  import { arcLeft, holoToneForLevel, levelTone, polarPoint, shieldArcs, shieldQuadrants, SHIELD_QUADRANTS } from "../visuals";
  import ShipHolo from "./ShipHolo.svelte";

  let {
    faces,
    level,
    hull = null,
    shipImage = null
  }: {
    faces: readonly (number | null)[];
    level: number | null;
    /** Hull health in %: the ship's colour (the ring and GLOBAL follow the shields). */
    hull?: number | null;
    /** FleetYards top view of the current ship; the drawn outline is shown without it. */
    shipImage?: string | null;
  } = $props();

  let failedImage = $state<string | null>(null);
  const showImage = $derived(shipImage !== null && failedImage !== shipImage);

  const CX = 110;
  const CY = 95;
  const RADIUS = 58;
  const LABEL_RADIUS = 82;

  // Always four quadrants; a single face (one bubble) fills all four, a face not sent is "—".
  const arcs = shieldArcs(SHIELD_QUADRANTS);
  const segments = $derived(shieldQuadrants(faces));
  const showLabels = true;
</script>

<svg class="shield-diagram" viewBox="0 0 220 190" aria-hidden="true">
  {#if showImage && shipImage}
    <!-- The ship takes the colour of its hull health; the ring shows the shields. -->
    <ShipHolo src={shipImage} cx={CX} cy={CY} size={94} tone={holoToneForLevel(levelTone(hull))} onfail={() => (failedImage = shipImage)} />
    <text class="credit" x="218" y="188">FLEETYARDS.NET</text>
  {:else}
    <path
      class="shield-ship"
      d="M110 58 117 74 128 80 124 96 110 91 96 96 92 80 103 74Z"
    />
  {/if}
  {#each arcs as arc (arc.index)}
    {@const raw = segments[arc.index] ?? null}
    {@const left = arcLeft(arc, raw ?? 0)}
    <circle
      class="arc-track"
      class:missing={raw === null}
      cx={CX}
      cy={CY}
      r={RADIUS}
      pathLength="360"
      stroke-dasharray={`${arc.span} 360`}
      transform={`rotate(${arc.start - 90} ${CX} ${CY})`}
    />
    {#if left.span > 0}
      <circle
        class={`arc-value tone-${levelTone(raw)}`}
        cx={CX}
        cy={CY}
        r={RADIUS}
        pathLength="360"
        stroke-dasharray={`${left.span} 360`}
        transform={`rotate(${left.start - 90} ${CX} ${CY})`}
      />
    {/if}
    {#if showLabels}
      {@const point = polarPoint(CX, CY, LABEL_RADIUS, arc.middle)}
      <text class="face-number" x={point.x} y={point.y - 5}>{arc.index + 1}</text>
      <text class={`face-value tone-${levelTone(raw)}`} x={point.x} y={point.y + 8}>
        {raw === null ? "—" : `${Math.round(raw)}%`}
      </text>
    {/if}
  {/each}
  <text class={`global-value tone-${levelTone(level)}`} class:over-ship={showImage} x={CX} y={CY + 30}>
    {level === null ? "—" : `${Math.round(level)}%`}
  </text>
  <text class="global-label" class:over-ship={showImage} x={CX} y={CY + 41}>GLOBAL</text>
</svg>

<style>
  .shield-diagram {
    width: 100%;
    max-width: 320px;
    height: 100%;
    min-height: 140px;
    overflow: visible;
  }

  .shield-ship {
    fill: color-mix(in srgb, var(--background) 52%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
    stroke: var(--accent);
    stroke-linejoin: round;
    stroke-width: 1.5;
  }

  circle {
    fill: none;
    stroke-linecap: butt;
    stroke-width: 9;
    transition: stroke 0.3s ease;
  }

  .arc-track {
    stroke: color-mix(in srgb, var(--panel-deep) 40%, var(--edge));
  }

  .arc-track.missing {
    stroke: var(--edge);
    stroke-width: 2;
  }

  circle.tone-good {
    stroke: var(--signal);
  }

  circle.tone-caution {
    stroke: var(--warning);
  }

  circle.tone-danger {
    stroke: var(--error);
  }

  text.tone-good {
    fill: var(--signal);
  }

  text.tone-caution {
    fill: var(--warning);
  }

  text.tone-danger {
    fill: var(--error);
  }

  text.tone-none {
    fill: var(--muted);
  }

  text {
    stroke: none;
    font-family: var(--font-mono);
    text-anchor: middle;
  }

  /* Readable on top of the ship image. */
  .over-ship {
    paint-order: stroke;
    stroke: var(--panel);
    stroke-width: 3.5px;
    stroke-linejoin: round;
  }

  .credit {
    fill: color-mix(in srgb, var(--background) 24%, var(--muted));
    font-size: 5.5px;
    letter-spacing: 0.08em;
    text-anchor: end;
  }

  .face-number,
  .global-label {
    fill: var(--muted);
    font-size: 9px;
    font-weight: 600;
    letter-spacing: 0.08em;
  }

  .face-value {
    font-size: 12px;
    font-weight: 700;
  }

  .global-value {
    font-size: 15px;
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    circle {
      transition: none;
    }
  }
</style>
