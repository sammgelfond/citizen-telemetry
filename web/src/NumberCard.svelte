<script lang="ts">
  import { bigNumber } from "./instruments";

  /** SPEED, GROUND, G-FORCE and HEADING: one value, as big as the card allows. */
  let { card, values }: { card: string; values: Record<string, unknown> } = $props();

  const shown = $derived(bigNumber(card, values));
  // The size follows the number of characters, not the text's own width: nothing is measured. Never under
  // three, so that 9 and 100 look alike.
  const length = $derived(Math.max(3, shown.text.length));
</script>

<div class="number-card">
  <strong style={`--length:${length}`}>{shown.text}</strong>
  <small>{shown.unit}</small>
</div>

<style>
  .number-card {
    display: flex;
    height: 100%;
    min-height: 0;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    container-type: size;
  }

  strong {
    color: var(--text);
    font: 700 1rem/1 var(--font-ui);
    font-size: min(62cqh, calc(150cqw / var(--length)));
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  small {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }
</style>
