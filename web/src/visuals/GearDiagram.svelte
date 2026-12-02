<script lang="ts">
  import { deploymentPhase, isMoving } from "../visuals";

  let { gear, vtol, landed }: { gear: unknown; vtol: unknown; landed: unknown } = $props();

  const gearPhase = $derived(deploymentPhase(gear));
  const vtolPhase = $derived(deploymentPhase(vtol));
  const legs = [
    { x: 66, top: 62, length: 40 },
    { x: 100, top: 74, length: 30 },
    { x: 134, top: 62, length: 40 }
  ];
  const nacelles = [30, 170];
</script>

<svg
  class={`gear-diagram gear-${isMoving(gearPhase) ? "moving" : gearPhase} vtol-${isMoving(vtolPhase) ? "moving" : vtolPhase}`}
  viewBox="0 0 200 128"
  aria-hidden="true"
>
  {#if landed === true}
    <path class="ground" d="M6 118H194" />
    <path class="ground-hatch" d="M14 118l-6 6M34 118l-6 6M54 118l-6 6M74 118l-6 6M94 118l-6 6M114 118l-6 6M134 118l-6 6M154 118l-6 6M174 118l-6 6M194 118l-6 6" />
  {/if}

  {#if gearPhase !== "absent"}
    {#each legs as leg (leg.x)}
      <g class="leg">
        <path class="strut" d={`M${leg.x} ${leg.top}V${leg.top + leg.length}`} />
        <path class="strut-brace" d={`M${leg.x} ${leg.top + leg.length * 0.35}l${leg.x < 100 ? 7 : leg.x > 100 ? -7 : 6} -9`} />
        <rect class="wheel" x={leg.x - 4.5} y={leg.top + leg.length - 1} width="9" height="14" rx="3.5" />
      </g>
    {/each}
  {/if}

  <path
    class="hull"
    d="M100 32C114 32 122 40 123 48L182 57V64L121 63C117 70 110 74 100 74S83 70 79 63L18 64V57L77 48C78 40 86 32 100 32Z"
  />
  <path class="canopy" d="M89 45C93 37 107 37 111 45" />
  <path class="panel-line" d="M100 52V70M79 56H58M121 56H142" />

  {#if gearPhase !== "absent"}
    {#each legs as leg (leg.x)}
      <path class="door door-left" d={`M${leg.x - 7} ${leg.top}H${leg.x}`} />
      <path class="door door-right" d={`M${leg.x} ${leg.top}H${leg.x + 7}`} />
    {/each}
  {/if}

  {#if vtolPhase !== "absent"}
    {#each nacelles as x (x)}
      <path class="thrust" d={`M${x} 67v14`} />
      <g class="nacelle-group">
        <rect class="nacelle" x={x - 10} y="51" width="20" height="9" rx="4" />
      </g>
    {/each}
  {/if}
</svg>

<style>
  .gear-diagram {
    width: 100%;
    max-width: 320px;
    height: auto;
    max-height: 100%;
    overflow: visible;
  }

  .hull {
    fill: #33332c;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linejoin: round;
  }

  .canopy,
  .panel-line {
    fill: none;
    stroke: var(--accent-bright);
    stroke-linecap: round;
    stroke-width: 1.2;
    opacity: 0.75;
  }

  .panel-line {
    stroke: #77705e;
    stroke-dasharray: 2 3;
  }

  .ground {
    stroke: #77705e;
    stroke-width: 1.5;
  }

  .ground-hatch {
    stroke: #4a473d;
    stroke-width: 1;
  }

  /* Legs fold up into the hull: scale from their top edge. */
  .leg {
    transform-box: fill-box;
    transform-origin: 50% 0;
    transform: scaleY(0);
    opacity: 0;
    transition:
      transform 0.9s ease,
      opacity 0.4s ease;
  }

  .strut,
  .strut-brace {
    fill: none;
    stroke: var(--accent-bright);
    stroke-linecap: round;
    stroke-width: 2.6;
  }

  .strut-brace {
    stroke-width: 1.6;
  }

  .wheel {
    fill: #1a1b18;
    stroke: var(--accent-bright);
    stroke-width: 2;
  }

  .door {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-width: 2.4;
    transform-box: fill-box;
    transition: transform 0.6s ease;
  }

  .door-left {
    transform-origin: 0 50%;
  }

  .door-right {
    transform-origin: 100% 50%;
  }

  .gear-deployed .leg,
  .gear-moving .leg {
    opacity: 1;
  }

  .gear-deployed .leg {
    transform: scaleY(1);
  }

  .gear-deployed .strut,
  .gear-deployed .strut-brace,
  .gear-deployed .wheel {
    stroke: var(--signal);
  }

  .gear-deployed .door-left,
  .gear-moving .door-left {
    transform: rotate(70deg);
  }

  .gear-deployed .door-right,
  .gear-moving .door-right {
    transform: rotate(-70deg);
  }

  .gear-moving .leg {
    animation: leg-travel 1.4s ease-in-out infinite alternate;
  }

  .gear-moving .strut,
  .gear-moving .strut-brace,
  .gear-moving .wheel,
  .gear-moving .door {
    stroke: var(--warning);
  }

  .gear-unknown .door {
    stroke: var(--muted);
    stroke-dasharray: 2 2;
  }

  /* VTOL nacelles: horizontal for cruise, vertical for hover. */
  .nacelle-group {
    transform-box: fill-box;
    transform-origin: 50% 50%;
    transition: transform 0.9s ease;
  }

  .nacelle {
    fill: #2a2a24;
    stroke: var(--accent);
    stroke-width: 1.6;
  }

  .thrust {
    stroke: var(--signal);
    stroke-dasharray: 2 3;
    stroke-linecap: round;
    stroke-width: 2;
    opacity: 0;
    transition: opacity 0.4s ease;
  }

  .vtol-deployed .nacelle-group {
    transform: rotate(90deg);
  }

  .vtol-deployed .nacelle {
    stroke: var(--signal);
  }

  .vtol-deployed .thrust {
    opacity: 0.9;
  }

  .vtol-moving .nacelle-group {
    animation: nacelle-tilt 1.4s ease-in-out infinite alternate;
  }

  .vtol-moving .nacelle {
    stroke: var(--warning);
  }

  @keyframes leg-travel {
    from {
      transform: scaleY(0.15);
    }
    to {
      transform: scaleY(0.85);
    }
  }

  @keyframes nacelle-tilt {
    from {
      transform: rotate(15deg);
    }
    to {
      transform: rotate(75deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .leg,
    .door,
    .nacelle-group {
      transition: none;
    }

    .gear-moving .leg {
      animation: none;
      transform: scaleY(0.5);
    }

    .vtol-moving .nacelle-group {
      animation: none;
      transform: rotate(45deg);
    }
  }
</style>
