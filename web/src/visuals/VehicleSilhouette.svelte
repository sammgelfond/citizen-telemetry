<script lang="ts">
  import { vehicleShape } from "../visuals";
  import ShipHolo from "./ShipHolo.svelte";

  let {
    type,
    live,
    shipImage = null
  }: {
    type: unknown;
    live: boolean;
    /** FleetYards top view of the current ship; the generic outline is shown without it. */
    shipImage?: string | null;
  } = $props();

  let failedImage = $state<string | null>(null);
  const showImage = $derived(shipImage !== null && failedImage !== shipImage);

  const shape = $derived(vehicleShape(type));
</script>

<svg class="vehicle-silhouette" viewBox="0 0 150 140" aria-hidden="true">
  <circle cx="75" cy="65" r="54" class="orbit" />
  {#if showImage && shipImage}
    <ShipHolo src={shipImage} cx={75} cy={65} size={100} onfail={() => (failedImage = shipImage)} />
    <text class="credit" x="75" y="134">FLEETYARDS.NET</text>
  {:else if shape === "ground"}
    <path class="hull" d="M28 82 40 60 90 57 108 67 124 69V84H28Z" />
    <path class="line" d="M48 64 86 62 96 69H48ZM28 74H124" />
    <circle class="wheel" cx="48" cy="88" r="10" />
    <circle class="wheel" cx="104" cy="88" r="10" />
    <circle class="hub" cx="48" cy="88" r="3" />
    <circle class="hub" cx="104" cy="88" r="3" />
  {:else if shape === "gravlev"}
    <path class="hull" d="M24 72 58 58 104 60 128 70 104 79H46Z" />
    <path class="line" d="M62 58 70 49H84M58 70H108" />
    <path class="hover" d="M38 92H70M82 92H114" />
    <path class="hover faint" d="M44 99H64M88 99H108" />
  {:else if shape === "boat"}
    <path class="hull" d="M22 72H128L112 92H38Z" />
    <path class="line" d="M56 72 61 55H93L100 72M66 60H88" />
    <path class="water" d="M16 101q10-6 20 0t20 0 20 0 20 0 20 0 20 0" />
  {:else}
    <path class="hull" d="m75 16 15 34 25 18-11 31-29-12-29 12-11-31 25-18Z" />
    <path class="line" d="M75 19v68M50 50l25 13 25-13M46 99l29-12 29 12" />
  {/if}
  <circle cx="75" cy="116" r="4" class="status-light" class:live />
</svg>

<style>
  .vehicle-silhouette {
    width: min(100%, 140px);
    height: auto;
    overflow: visible;
  }

  .credit {
    fill: color-mix(in srgb, var(--background) 24%, var(--muted));
    font: 5.5px var(--font-mono);
    letter-spacing: 0.08em;
    text-anchor: middle;
  }

  .orbit {
    fill: none;
    stroke: color-mix(in srgb, var(--background) 50%, color-mix(in srgb, var(--accent) 51%, var(--text)));
    stroke-dasharray: 4 5;
    stroke-width: 1;
  }

  .hull {
    fill: color-mix(in srgb, var(--panel-raised) 31%, var(--edge));
    stroke: var(--accent);
    stroke-linejoin: round;
    stroke-width: 1.7;
  }

  .line {
    fill: none;
    stroke: var(--accent-bright);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.3;
  }

  .wheel {
    fill: var(--panel);
    stroke: var(--accent-bright);
    stroke-width: 2;
  }

  .hub {
    fill: var(--accent);
  }

  .hover {
    stroke: var(--signal);
    stroke-linecap: round;
    stroke-width: 2.5;
    filter: drop-shadow(0 0 3px var(--signal));
  }

  .hover.faint {
    stroke-width: 1.5;
    opacity: 0.5;
  }

  .water {
    fill: none;
    stroke: #5f8fa0;
    stroke-linecap: round;
    stroke-width: 1.5;
  }

  .status-light {
    fill: color-mix(in srgb, var(--edge) 90%, color-mix(in srgb, var(--accent) 45%, var(--text)));
  }

  .status-light.live {
    fill: var(--signal);
    filter: drop-shadow(0 0 4px var(--signal));
  }
</style>
