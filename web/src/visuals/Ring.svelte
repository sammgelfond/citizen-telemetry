<script lang="ts">
  import type { Tone } from "../instruments";

  /** A level drawn as a ring, with its value inside and its name under it. */
  let { label, level, text, tone, size = "3.3rem" }: { label: string; level: number | null; text: string; tone: Tone; size?: string } = $props();
</script>

<div class="ring-meter {tone}" style={`--size:${size}`}>
  <svg viewBox="0 0 60 60" aria-hidden="true">
    <circle class="back" cx="30" cy="30" r="25" />
    {#if level}<circle class="level" cx="30" cy="30" r="25" pathLength="100" stroke-dasharray={`${level} 100`} transform="rotate(-90 30 30)" />{/if}
    <text x="30" y="34.6">{text}</text>
  </svg>
  <small>{label}</small>
</div>

<style>
  .ring-meter {
    --tone: var(--muted);
    display: grid;
    min-width: 0;
    justify-items: center;
    gap: 2px;
  }

  .good {
    --tone: var(--signal);
  }

  .warn {
    --tone: var(--warning);
  }

  .bad {
    --tone: var(--error);
  }

  svg {
    width: min(100%, var(--size));
    aspect-ratio: 1;
  }

  circle {
    fill: none;
    stroke-width: 5.5;
  }

  .back {
    stroke: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  .level {
    stroke: var(--tone);
  }

  text {
    fill: var(--text);
    font: 700 13px var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-anchor: middle;
  }

  .warn text,
  .bad text {
    fill: var(--tone);
  }

  small {
    color: var(--muted);
    font: 600 0.62rem var(--font-ui);
    letter-spacing: 0.07em;
    white-space: nowrap;
  }

  /* A warning, not decoration: it flashes whatever ANIMATIONS says. */
  .bad svg {
    animation: alarm 1s steps(2, jump-none) infinite;
  }

  @keyframes alarm {
    to { opacity: 0.55; }
  }

  @media (prefers-reduced-motion: reduce) {
    .bad svg {
      animation: none;
    }
  }
</style>
