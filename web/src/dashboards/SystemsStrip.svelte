<script lang="ts">
  import { SYSTEM_INDICATORS } from "../cards";
  import { annunciatorLabel, annunciatorTone, shipLight } from "../visuals";
  import SystemIcon from "../visuals/SystemIcon.svelte";

  /** The ship's ten systems in one row, or `across` in each. */
  let { values, across = 0 }: { values: Record<string, unknown>; across?: number } = $props();
</script>

<div class="s" style={across ? `grid-template-columns:repeat(${across}, minmax(0, 1fr))` : ""}>
  {#each SYSTEM_INDICATORS as system (system.code)}
    {@const light = shipLight(values, system.path)}
    <div class={annunciatorTone(light)}>
      <SystemIcon code={system.code} />
      <div><strong>{system.label}</strong><small>{annunciatorLabel(light)}</small></div>
    </div>
  {/each}
</div>

<style>
  .s {
    display: grid;
    height: 100%;
    grid-template-columns: repeat(10, minmax(0, 1fr));
  }
  .s > div {
    --c: var(--muted);
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    border-right: 1px solid var(--edge-soft);
  }
  .s > div:last-child {
    border: 0;
  }
  .s > div::after {
    content: "";
    position: absolute;
    right: 14px;
    bottom: 0;
    left: 14px;
    height: 2px;
    background: var(--c);
    opacity: 0.8;
  }
  .s :global(svg) {
    width: 21px;
    height: 21px;
    flex: none;
    color: var(--c);
  }
  .nominal {
    --c: var(--signal) !important;
  }
  .warning {
    --c: var(--warning) !important;
    background: color-mix(in srgb, var(--warning) 14%, transparent);
  }
  .critical {
    --c: var(--error) !important;
    background: color-mix(in srgb, var(--error) 18%, transparent);
  }
  strong {
    display: block;
    overflow: hidden;
    color: var(--text);
    font: 700 0.78rem/1.1 var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    color: var(--c);
    font: 700 0.56rem var(--font-mono);
    letter-spacing: 0.05em;
  }
  .off strong {
    color: var(--muted);
  }
</style>
