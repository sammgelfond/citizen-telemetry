<script lang="ts">
  import { getContext } from "svelte";
  import ActivityPanel from "../ActivityPanel.svelte";
  import EnvironmentPanel from "../EnvironmentPanel.svelte";
  import FlightPanel from "../FlightPanel.svelte";
  import FlightSettingsPanel from "../FlightSettingsPanel.svelte";
  import FootStatusPanel from "../FootStatusPanel.svelte";
  import FuelPanel from "../FuelPanel.svelte";
  import MapPanel from "../MapPanel.svelte";
  import MissionPanel from "../MissionPanel.svelte";
  import PowerPanel from "../PowerPanel.svelte";
  import ShipPanel from "../ShipPanel.svelte";
  import ShipShieldsPanel from "../ShipShieldsPanel.svelte";
  import VitalsPanel from "../VitalsPanel.svelte";
  import WeaponsPanel from "../WeaponsPanel.svelte";
  import HudCard from "../cards/HudCard.svelte";
  import Instrument from "../dashboards/Instrument.svelte";
  import GearVtol from "../cards/GearVtol.svelte";
  import Shields from "../cards/Shields.svelte";
  import ShipSystems from "../cards/ShipSystems.svelte";
  import { CARD_DATA, CARD_LAYOUT_WIDTH, isHudCard, isInstrument, NO_CARD_DATA, type CardData } from "../cards";
  import { specsFor } from "../shipSpecs";
  import SkinCard, { isDrawn } from "../skins/Card.svelte";
  import type { Skin } from "../skins/skin";
  import { textScale } from "../textSize";
  import { keyText, gameActionLabel, canPress, type CockpitButton } from "../cockpit";

  /**
   * Dashboard card: the same drawing as on the DASHBOARD tab. The card has no key of its own;
   * each zone (an action named after a part, like "pwr") presses its own key, one key per press.
   * Parts without a zone, and cards without parts to press, only show the game's values.
   */
  let {
    button,
    label,
    skin = null,
    flat = false,
    values,
    format,
    editing,
    busy,
    press
  }: {
    button: CockpitButton;
    label: string;
    /** Three cards are drawn again in the looks of the screens. */
    skin?: Skin | null;
    /** Nothing in 3D: a HUD. */
    flat?: boolean;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    editing: boolean;
    /** Another press or a sequence is running: no zone can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  // What some cards need besides the values (fuel estimate, ship pictures…), set by CockpitTab.
  const context = getContext<{ readonly data: CardData } | undefined>(CARD_DATA);
  const data = $derived(context?.data ?? NO_CARD_DATA);

  const zones = $derived(
    Object.fromEntries(
      button.actions.map((action) => [
        action.id,
        {
          title: action.key ? `Press ${keyText(action.key)} in Star Citizen` : action.gameAction ? `${gameActionLabel(action.gameAction)} in Star Citizen` : "No key bound to this zone",
          disabled: editing || busy || !canPress(action)
        }
      ])
    )
  );
  // A DASHBOARD card is laid out at the widget's width, but never narrower than it reads well;
  // then, if it is too wide or too tall for the widget, the whole card is scaled down to fit
  // (never up). A small widget shows the whole card, smaller, instead of cutting it off.
  const narrowest = $derived(button.card && !isInstrument(button.card) ? (CARD_LAYOUT_WIDTH[button.card] ?? 0) : 0);
  let boxWidth = $state(0);
  let boxHeight = $state(0);
  let contentHeight = $state(0);
  // TEXT SIZE does not change a panel: the card gets that much more room, then shrinks back.
  // The letters of STARFIGHTER and FAST JET are wider: the card gets more room for them too.
  const layoutWidth = $derived(Math.max(narrowest, boxWidth) * $textScale * (skin ? 1.14 : 1));
  const scale = $derived(
    layoutWidth && boxWidth && boxHeight && contentHeight ? Math.min(1 / ($textScale * (skin ? 1.14 : 1)), boxWidth / layoutWidth, boxHeight / contentHeight) : 1
  );
  const scaledStyle = $derived(
    `--panel-height:${boxWidth ? (boxHeight * layoutWidth) / boxWidth : 0}px;width:${layoutWidth}px;top:${Math.max(0, (boxHeight - contentHeight * scale) / 2)}px;transform:translateX(-50%) scale(${scale})`
  );

  const shown = $derived(values as Record<string, string | number | boolean | null>);
  const formatShown = $derived(format as (value: string | number | boolean | null | undefined) => string);
</script>

{#if skin && isDrawn(button.card)}
<SkinCard card={button.card} {skin} {flat} {values} {data} {zones} onzone={(id) => press(id)} />
{:else if isInstrument(button.card)}
<div class="face hud-face"><Instrument {button} card={button.card} {values} {data} /></div>
{:else if button.card && isHudCard(button.card)}
<div class="face hud-face"><HudCard card={button.card} {label} {values} {data} {skin} /></div>
{:else}
<div class="face card-face" class:dashboard-card={button.card !== "ship-systems" && button.card !== "gear-vtol"}>
  <span class="label">{label}</span>
  {#if button.card === "ship-systems"}
    <ShipSystems {values} format={format as (value: never) => string} {zones} onzone={(id) => press(id)} />
  {:else if button.card === "gear-vtol"}
    <GearVtol {values} {zones} onzone={(id) => press(id)} />
  {:else}
    <!-- The DASHBOARD's own card, unchanged; only WEAPONS and FLIGHT SETTINGS have parts to press. -->
    <div class="card-panel" bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
      <div class="card-scaled" style={scaledStyle} bind:offsetHeight={contentHeight}>
        {#if button.card === "flight"}
          <FlightPanel {values} specs={specsFor(data.shipSpecs, values["vehicle.state.class_name"])} />
        {:else if button.card === "ship"}
          <ShipPanel values={shown} live={data.live} shipImages={data.shipImages} shipImagesCleared={data.shipImagesCleared} names={data.itemNames} specs={data.shipSpecs} format={formatShown} />
        {:else if button.card === "ship-shields"}
          <ShipShieldsPanel values={shown} live={data.live} shipImages={data.shipImages} shipImagesCleared={data.shipImagesCleared} names={data.itemNames} specs={data.shipSpecs} format={formatShown} />
        {:else if button.card === "shields"}
          <Shields {values} shipImages={data.shipImages} shipImagesCleared={data.shipImagesCleared} />
        {:else if button.card === "fuel"}
          <FuelPanel {values} live={data.live} estimate={data.fuelEstimate} specs={specsFor(data.shipSpecs, values["vehicle.state.class_name"])} />
        {:else if button.card === "power"}
          <PowerPanel values={shown} />
        {:else if button.card === "weapons"}
          <WeaponsPanel {values} ship={data.ship} names={data.itemNames} {zones} onzone={(id) => press(id)} />
        {:else if button.card === "vitals"}
          <VitalsPanel {values} />
        {:else if button.card === "foot-status"}
          <FootStatusPanel {values} injuries={data.injuries} />
        {:else if button.card === "environment"}
          <EnvironmentPanel {values} />
        {:else if button.card === "flight-settings"}
          <FlightSettingsPanel {values} {zones} onzone={(id) => press(id)} />
        {:else if button.card === "events"}
          <ActivityPanel values={shown} format={formatShown} />
        {:else if button.card === "missions"}
          <!-- No brief: it would make the whole card, title and objectives too, scale down. -->
          <MissionPanel missions={data.missions} brief={false} />
        {:else if button.card === "map" || button.card === "map-near"}
          <MapPanel here={data.here} members={data.members} missions={data.missions} look={button.card === "map-near" ? "near" : null} />
        {/if}
      </div>
    </div>
  {/if}
</div>
{/if}

<style>
  .face.hud-face.hud-face {
    display: block;
    padding: 0;
  }

  /* A dashboard card on a CLEAR HUD: its name in the same strip as the others. */
  :global(.theme-clear .widget.tile.zones) .face.card-face > .label {
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
    background: color-mix(in srgb, var(--accent) 11%, transparent);
    color: color-mix(in srgb, var(--accent) 60%, #fff);
    height: clamp(18px, 8cqh, 28px);
    font-size: clamp(10px, 4.2cqh, 15px);
    line-height: clamp(18px, 8cqh, 28px);
  }

  /* Doubled class: wins over the shared face rule (justify-items: start) whatever the CSS order. */
  .face.card-face {
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  /* The DASHBOARD's cards are dense: their name stays the size of a card title (SIZE still scales it). */
  .face.card-face.dashboard-card .label {
    font-size: calc(clamp(10px, 6cqmin, 17px) * var(--text-scale, 1));
    letter-spacing: 0.08em;
  }

  /*
   * A DASHBOARD card keeps its own layout: it is drawn at the widget's width (at least
   * CARD_LAYOUT_WIDTH) and scaled down when it does not fit the height left under the name, centred. Text keeps the dashboard's
   * alignment, not the widget's.
   */
  .card-panel {
    position: relative;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    text-align: left;
    justify-self: stretch;
    align-self: stretch;
  }

  .card-scaled {
    position: absolute;
    left: 50%;
    display: grid;
    align-content: start;
    gap: 8px;
    transform-origin: top center;
  }

  /* The tiles fill the widget: rows share its height. */
  .card-face :global(.ship-systems) {
    width: 100%;
    min-height: 0;
    grid-auto-rows: minmax(0, 1fr);
    align-self: stretch;
  }

  /* Inside the SHIP card the system tiles keep the dashboard's height. */
  .card-panel :global(.ship-systems) {
    grid-auto-rows: auto;
  }

  /* It fills what it is given, and here the height comes from the content: as tall as the widget, or enough to read. */
  .card-panel :global(.ship-shields) {
    height: max(var(--panel-height, 0px), 330px);
  }

  /* The map is drawn at the size it gets. */
  .card-panel :global(.map-panel) {
    height: max(var(--panel-height, 0px), 90px);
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

  /*
   * A short SHIP SYSTEMS card (previews, small widgets): each tile keeps its code; the colour gives
   * the state. The DASHBOARD's cards are scaled instead, so they keep their tiles whole.
   */
  @container (max-height: 130px) {
    .card-face:not(.dashboard-card) :global(.system-tile > svg),
    .card-face:not(.dashboard-card) :global(.system-tile > span),
    .card-face:not(.dashboard-card) :global(.system-tile > small) {
      display: none;
    }

    .card-face:not(.dashboard-card) :global(.system-tile > strong) {
      grid-column: 1 / -1;
      grid-row: 1 / -1;
      text-align: center;
    }
  }
</style>
