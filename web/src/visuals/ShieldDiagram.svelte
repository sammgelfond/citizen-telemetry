<script lang="ts">
  import { levelTone, polarPoint, shieldArcs } from "../visuals";

  let { faces, level }: { faces: (number | null)[]; level: number | null } = $props();

  const CX = 110;
  const CY = 95;
  const RADIUS = 58;
  const LABEL_RADIUS = 82;

  // Always four faces; a face the game does not send is drawn as "—".
  const FACE_COUNT = 4;
  const arcs = shieldArcs(FACE_COUNT);
  const segments = $derived(Array.from({ length: FACE_COUNT }, (_, index) => faces[index] ?? null));
  const showLabels = true;
</script>

<svg class="shield-diagram" viewBox="0 0 220 190" aria-hidden="true">
  <path
    class="shield-ship"
    d="M110 58 117 74 128 80 124 96 110 91 96 96 92 80 103 74Z"
  />
  {#each arcs as arc (arc.index)}
    {@const raw = segments[arc.index] ?? null}
    {@const filled = raw === null ? 0 : (arc.span * raw) / 100}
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
    {#if filled > 0}
      <circle
        class={`arc-value tone-${levelTone(raw)}`}
        cx={CX}
        cy={CY}
        r={RADIUS}
        pathLength="360"
        stroke-dasharray={`${filled} 360`}
        transform={`rotate(${arc.start - 90} ${CX} ${CY})`}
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
  <text class={`global-value tone-${levelTone(level)}`} x={CX} y={CY + 30}>
    {level === null ? "—" : `${Math.round(level)}%`}
  </text>
  <text class="global-label" x={CX} y={CY + 41}>GLOBAL</text>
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
    fill: #2d2c25;
    stroke: var(--accent);
    stroke-linejoin: round;
    stroke-width: 1.5;
  }

  circle {
    fill: none;
    stroke-linecap: butt;
    stroke-width: 9;
    transition: stroke-dasharray 0.5s ease, stroke 0.3s ease;
  }

  .arc-track {
    stroke: #2b2c26;
  }

  .arc-track.missing {
    stroke: #3a3b34;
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
    font-family: "Cascadia Code", Consolas, monospace;
    text-anchor: middle;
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
