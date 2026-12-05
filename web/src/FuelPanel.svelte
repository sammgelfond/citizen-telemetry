<script lang="ts">
  import { FUEL_METERS, HYDROGEN_PATH, QUANTUM_PATH, percent } from "./dashboard";
  import { formatJumps, formatMinutes, type FuelEstimate } from "./fuel";
  import { tankAmount, type ShipSpecs } from "./shipSpecs";

  /** The FUEL card: three tubes (hydrogen, quantum, boost) with the time and jumps left. */
  let {
    values,
    live,
    estimate,
    specs = null
  }: {
    values: Record<string, unknown>;
    /** The stream is live (not standby). */
    live: boolean;
    estimate: FuelEstimate;
    /** The flown ship's own tank capacities, when the PC app has read them. */
    specs?: ShipSpecs | null;
  } = $props();

  const capacity = (path: string) => (path === HYDROGEN_PATH ? specs?.hydrogen ?? null : path === QUANTUM_PATH ? specs?.quantum ?? null : null);
</script>

<div class="fuel-bank">
  {#each FUEL_METERS as meter (meter.path)}
    {@const ratio = percent(values[meter.path])}
    {@const amount = tankAmount(ratio, capacity(meter.path))}
    <div class="fuel-column">
      <div class="fuel-tube"><span style={`height:${ratio ?? 0}%`}></span></div>
      <strong title={amount ?? undefined}>{ratio === null ? "N/A" : `${Math.round(ratio)}%`}</strong>
      <span>{meter.label}{#if amount}<small class="fuel-amount">{amount}</small>{/if}</span>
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
