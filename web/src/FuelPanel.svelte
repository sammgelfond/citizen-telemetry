<script lang="ts">
  import { FUEL_METERS, HYDROGEN_PATH, QUANTUM_PATH, percent } from "./dashboard";
  import { formatJumps, formatMinutes, type FuelEstimate } from "./fuel";

  /** The FUEL card: three tubes (hydrogen, quantum, boost) with the time and jumps left. */
  let {
    values,
    live,
    estimate
  }: {
    values: Record<string, unknown>;
    /** The stream is live (not standby). */
    live: boolean;
    estimate: FuelEstimate;
  } = $props();
</script>

<div class="fuel-bank">
  {#each FUEL_METERS as meter (meter.path)}
    {@const ratio = percent(values[meter.path])}
    <div class="fuel-column">
      <div class="fuel-tube"><span style={`height:${ratio ?? 0}%`}></span></div>
      <strong>{ratio === null ? "N/A" : `${Math.round(ratio)}%`}</strong>
      <span>{meter.label}</span>
      {#if meter.path === HYDROGEN_PATH}
        <!-- Nothing until there is an estimate: a lone dash read like a fault. -->
        <em class="fuel-estimate" title="Time left at the burn rate of the last 90 seconds">{estimate.hydrogenMinutes === null ? " " : formatMinutes(estimate.hydrogenMinutes)}</em>
      {:else if meter.path === QUANTUM_PATH}
        <em class="fuel-estimate" title={estimate.lastJumpUse === null ? "Shown after your first quantum jump" : `Jumps left like the last one (${Math.round(estimate.lastJumpUse * 100)}% of the tank)`}>{estimate.quantumJumps === null ? " " : formatJumps(estimate.quantumJumps)}</em>
      {:else}
        <em class="fuel-estimate" aria-hidden="true">&nbsp;</em>
      {/if}
    </div>
  {/each}
</div>
<div class="fuel-footer"><span>FUEL RESERVES</span><i></i><strong>{live ? "LIVE" : "STANDBY"}</strong></div>
