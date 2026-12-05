<script lang="ts">
  import GearDiagram from "../visuals/GearDiagram.svelte";
  import { GEAR_VTOL_ZONES } from "../cards";

  /**
   * The GEAR & VTOL drawing of the dashboard, for cockpit "card" widgets. The drawing itself is
   * GearDiagram, unchanged (the DASHBOARD tab uses it directly). Each half named in `zones` gets a
   * clear button over it: the gear half on the left, the VTOL half on the right. The diagram keeps
   * its proportions and is centred, so the middle of the widget is always the divider of the drawing.
   */
  type Zone = { title: string; disabled: boolean };
  let {
    values,
    zones,
    onzone
  }: {
    values: Record<string, unknown>;
    zones: Record<string, Zone>;
    onzone: (id: string) => void;
  } = $props();
</script>

<div class="gear-vtol">
  <GearDiagram
    gear={values["vehicle.state.flight.state.gear"]}
    vtol={values["vehicle.state.flight.state.vtol"]}
    landed={values["vehicle.state.flight.state.is_landed"]}
  />
  <div class="halves">
    {#each GEAR_VTOL_ZONES as part (part.id)}
      {@const zone = zones[part.id]}
      {#if zone}
        <button
          type="button"
          class="half zone"
          aria-label={part.label}
          title={zone.title}
          disabled={zone.disabled}
          onclick={() => onzone(part.id)}
        ></button>
      {:else}
        <span class="half"></span>
      {/if}
    {/each}
  </div>
</div>

<style>
  .gear-vtol {
    position: relative;
    display: flex;
    min-height: 0;
    align-items: center;
    justify-content: center;
  }

  .halves {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
  }

  .zone {
    border: 1px solid transparent;
    border-radius: calc(5px * var(--round));
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .zone:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .zone:active:not(:disabled) {
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .zone:disabled {
    cursor: not-allowed;
  }

  .zone:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
</style>
