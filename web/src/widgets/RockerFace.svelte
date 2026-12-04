<script lang="ts">
  import { CONTROL_ZONE_LIST, keyText, type ButtonState, type CockpitButton } from "../cockpit";

  /**
   * Rocker switch: two halves, each pressing its own key (zones "up" and "down"), one key per
   * press. The rocker has no key of its own; a half without a key only shows.
   */
  let {
    button,
    label,
    status,
    editing,
    busy,
    press
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
    status: ButtonState;
    editing: boolean;
    /** Another press or a sequence is running: no half can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  const halves = $derived(
    CONTROL_ZONE_LIST.rocker.map((part) => {
      const zone = button.actions.find((action) => action.id === part.id);
      return { ...part, key: zone?.key ?? null, hold: zone?.press === "hold" };
    })
  );
</script>

<div class="face rocker-face">
  <span class="label">{label}</span>
  {#if status.light !== "none"}
    <span class="state">{status.text}</span>
  {/if}
  <span class="rocker">
    {#each halves as half (half.id)}
      <button
        class={`half half-${half.id}`}
        disabled={editing || busy || !half.key}
        tabindex={editing ? -1 : undefined}
        aria-label={`${label} ${half.label}`}
        title={half.key ? `Press ${keyText(half.key)} in Star Citizen` : "No key bound to this half"}
        onclick={() => press(half.id)}
      >
        <span class="arrow" aria-hidden="true">{half.id === "up" ? "▲" : "▼"}</span>
        <span class="part">{half.label}</span>
        <span class="key">{half.key ? `${keyText(half.key)}${half.hold ? " · HOLD" : ""}` : "NO KEY"}</span>
      </button>
    {/each}
  </span>
</div>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  .face.rocker-face {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  .face.rocker-face:not(:has(.state)) {
    grid-template-rows: auto minmax(0, 1fr);
  }

  .rocker {
    display: grid;
    justify-self: stretch;
    width: 100%;
    grid-template-rows: 1fr 1fr;
    min-height: 0;
    overflow: hidden;
    border: 2px solid #0a0a09;
    border-radius: calc(var(--radius) * 0.7);
    background: #0a0a09;
    box-shadow: inset 0 0 0 1px #ffffff12;
  }

  .half {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto auto;
    align-content: center;
    column-gap: 0.5em;
    min-width: 0;
    min-height: 0;
    padding: 0 0.6em;
    border: 0;
    background: linear-gradient(180deg, #3a3a33, #24251f);
    color: var(--w-text, var(--text));
    cursor: pointer;
    font: inherit;
    text-align: left;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  /* The two halves meet in a hinge, like a real rocker. */
  .half-up {
    border-bottom: 1px solid #000;
  }

  .half-down {
    background: linear-gradient(180deg, #24251f, #1b1c18);
    border-top: 1px solid #ffffff10;
  }

  .half:hover:not(:disabled) {
    background: linear-gradient(180deg, color-mix(in srgb, var(--widget-accent) 22%, #3a3a33), #2a2a24);
  }

  .half:active:not(:disabled) {
    background: linear-gradient(180deg, #1b1c18, #2a2a24);
    box-shadow: inset 0 2px 6px #000a;
  }

  .half:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .half:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .arrow {
    grid-row: 1 / 3;
    align-self: center;
    color: var(--widget-accent);
    font-size: calc(clamp(9px, 14cqmin, 26px) * var(--text-scale, 1));
  }

  .part {
    overflow: hidden;
    font: 700 calc(clamp(8px, 9cqmin, 18px) * var(--text-scale, 1)) "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.06em;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .key {
    overflow: hidden;
    color: var(--widget-accent);
    font: 700 calc(clamp(7px, 7cqmin, 13px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* A narrow rocker: only the arrow and the part's name, centred; the key is in the title. */
  @container (max-width: 110px) {
    .half {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
      justify-items: center;
      padding: 0 2px;
    }

    .arrow {
      grid-row: auto;
      font-size: calc(clamp(9px, 12cqmin, 22px) * var(--text-scale, 1));
    }

    .part {
      display: none;
    }

    .key {
      display: none;
    }
  }
</style>
