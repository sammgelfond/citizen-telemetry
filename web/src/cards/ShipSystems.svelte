<script lang="ts">
  import SystemIcon from "../visuals/SystemIcon.svelte";
  import { SYSTEM_INDICATORS, zoneIdOf } from "../cards";
  import { annunciatorFlashing, annunciatorLabel, annunciatorTone, shipLight } from "../visuals";

  /**
   * The system tiles of the SHIP & SYSTEMS card (PWR, WPN, THR…), drawn by the DASHBOARD tab and
   * by cockpit "card" widgets. Without `zones` every tile only shows its state, exactly as the
   * dashboard always did. With zones (cockpit only, opt-in), a tile named in `zones` is a button
   * that presses that zone's key; the other tiles still only show.
   */
  type Zone = { title: string; disabled: boolean };
  let {
    values,
    format,
    zones = null,
    onzone = () => {}
  }: {
    values: Record<string, unknown>;
    format: (value: never) => string;
    /** Clickable tiles by zone id ("pwr"); null on the dashboard. */
    zones?: Record<string, Zone> | null;
    onzone?: (id: string) => void;
  } = $props();
</script>

<div class="ship-systems" aria-label="System indicators">
  {#each SYSTEM_INDICATORS as indicator (indicator.code)}
    {@const signal = shipLight(values, indicator.path)}
    {@const tone = annunciatorTone(signal)}
    {@const zone = zones?.[zoneIdOf(indicator.code)]}
    {#if zone}
      <button
        type="button"
        class="system-tile zone"
        class:nominal={tone === "nominal"}
        class:warning={tone === "warning"}
        class:critical={tone === "critical"}
        class:off={tone === "off"}
        class:flashing={annunciatorFlashing(signal)}
        title={zone.title}
        disabled={zone.disabled}
        onclick={() => onzone(zoneIdOf(indicator.code))}
      >
        <SystemIcon code={indicator.code} />
        <strong>{indicator.code}</strong>
        <span>{indicator.label}</span>
        <small>{annunciatorLabel(signal)}</small>
      </button>
    {:else}
      <div
        class="system-tile"
        class:nominal={tone === "nominal"}
        class:warning={tone === "warning"}
        class:critical={tone === "critical"}
        class:off={tone === "off"}
        class:flashing={annunciatorFlashing(signal)}
        title={`${indicator.label} · ${format(signal as never)}`}
      >
        <SystemIcon code={indicator.code} />
        <strong>{indicator.code}</strong>
        <span>{indicator.label}</span>
        <small>{annunciatorLabel(signal)}</small>
      </div>
    {/if}
  {/each}
</div>

<style>
  /* A clickable tile: a button that looks like the tile, with a frame to show it can be pressed. */
  .zone {
    font: inherit;
    text-align: left;
    cursor: pointer;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 12%, transparent), 0 2px 0 color-mix(in srgb, var(--background) 56%, black);
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .zone:hover:not(:disabled) {
    border-color: var(--accent);
  }

  .zone:active:not(:disabled) {
    transform: translateY(1px);
    box-shadow: inset 0 2px 5px #00000080;
  }

  .zone:disabled {
    cursor: not-allowed;
  }

  .zone:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
