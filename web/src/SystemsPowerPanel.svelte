<script lang="ts">
  import ShipSystems from "./cards/ShipSystems.svelte";
  import { POWER_SYSTEMS } from "./dashboard";

  /** SYSTEMS & POWER: the ten alert tiles, and under them what has power. */
  let { values, format }: { values: Record<string, unknown>; format: (value: never) => string } = $props();
</script>

<div class="systems-power">
  <ShipSystems {values} {format} />
  <div class="power" aria-label="Power">
    {#each POWER_SYSTEMS as system (system.path)}
      {@const on = values[system.path]}
      <span class:on={on === true} class:off={on === false} title={`${system.label}: ${on === true ? "on" : on === false ? "off" : "not sent"}`}>{system.tiny}</span>
    {/each}
  </div>
</div>

<style>
  .systems-power {
    display: flex;
    min-height: 100%;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 6px;
  }

  .systems-power > :global(.ship-systems) {
    flex: 1 0 auto;
    grid-auto-rows: minmax(35px, 1fr);
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }

  .systems-power :global(.system-tile strong) {
    font: 700 0.76rem var(--font-ui);
  }

  .power {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }

  .power span {
    flex: 1 1 auto;
    padding: 2px 4px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: 700 0.53rem/1.25 var(--font-mono);
    text-align: center;
    white-space: nowrap;
  }

  .power .on {
    border-color: color-mix(in srgb, var(--signal) 45%, var(--panel));
    background: color-mix(in srgb, var(--signal) 13%, var(--background));
    color: var(--signal);
  }

  .power .off {
    text-decoration: line-through;
  }

  @container (max-width: 300px) {
    .systems-power > :global(.ship-systems) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
