<script lang="ts">
  import GearVtol from "../cards/GearVtol.svelte";
  import ShipSystems from "../cards/ShipSystems.svelte";
  import { keyText, type CockpitButton } from "../cockpit";

  /**
   * Dashboard card: the same drawing as on the DASHBOARD tab. The card has no key of its own;
   * each zone (an action named after a tile, like "pwr") presses its own key, one key per press.
   * Tiles without a zone only show their state.
   */
  let {
    button,
    label,
    values,
    format,
    editing,
    busy,
    press
  }: {
    button: CockpitButton;
    label: string;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    editing: boolean;
    /** Another press or a sequence is running: no zone can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  const zones = $derived(
    Object.fromEntries(
      button.actions.map((action) => [
        action.id,
        {
          title: action.key ? `Press ${keyText(action.key)} in Star Citizen` : "No key bound to this zone",
          disabled: editing || busy || !action.key
        }
      ])
    )
  );
</script>

<div class="face card-face">
  <span class="label">{label}</span>
  {#if button.card === "ship-systems"}
    <ShipSystems {values} format={format as (value: never) => string} {zones} onzone={(id) => press(id)} />
  {:else if button.card === "gear-vtol"}
    <GearVtol {values} {zones} onzone={(id) => press(id)} />
  {/if}
</div>

<style>
  /* Doubled class: wins over the shared face rule (justify-items: start) whatever the CSS order. */
  .face.card-face {
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  /* The tiles fill the widget: rows share its height. */
  .card-face :global(.ship-systems) {
    width: 100%;
    min-height: 0;
    grid-auto-rows: minmax(0, 1fr);
    align-self: stretch;
  }

  /* The gear drawing takes the whole height left under the name. */
  .card-face :global(.gear-vtol) {
    width: 100%;
    height: 100%;
    align-self: stretch;
  }

  .card-face :global(.system-tile) {
    min-height: 0;
  }

  /* A short card (previews, small widgets): each tile keeps its code; the colour gives the state. */
  @container (max-height: 130px) {
    .card-face :global(.system-tile > svg),
    .card-face :global(.system-tile > span),
    .card-face :global(.system-tile > small) {
      display: none;
    }

    .card-face :global(.system-tile > strong) {
      grid-column: 1 / -1;
      grid-row: 1 / -1;
      text-align: center;
    }
  }
</style>
