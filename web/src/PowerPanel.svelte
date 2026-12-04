<script lang="ts">
  import { POWER_SYSTEMS, onlinePowerSystems } from "./dashboard";

  /** The POWER card: how many systems are on, then one tile per system. */
  let { values }: { values: Record<string, string | number | boolean | null> } = $props();

  const online = $derived(onlinePowerSystems(values));
</script>

<div class="power-overview">
  <strong>{online}<small>/{POWER_SYSTEMS.length}</small></strong>
  <span>SYSTEMS ONLINE</span>
  <i></i>
</div>
<div class="power-grid">
  {#each POWER_SYSTEMS as system (system.path)}
    {@const enabled = values[system.path]}
    <div class="power-node" class:enabled={enabled === true} class:disabled={enabled === false} title={system.label}>
      <i></i>
      <span>{system.short}</span>
      <strong>{enabled === true ? "ON" : enabled === false ? "OFF" : "N/A"}</strong>
    </div>
  {/each}
</div>
