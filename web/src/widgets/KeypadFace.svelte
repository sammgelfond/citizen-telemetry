<script lang="ts">
  import { controlParts, type ButtonState, type CockpitButton } from "../cockpit";

  /**
   * Keypad: twelve keys, each pressing its own zone's key, once. There is no "type a code" mode:
   * one tap, one key. Keys without a key bound are drawn dim and press nothing.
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
    /** Another press or a sequence is running: no key can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  const keys = $derived(controlParts(button, "keypad"));
  /** The longest name sizes them all, so none is cut; past 9 letters it is, rather than shrink the others. */
  const letters = $derived(Math.min(9, Math.max(...keys.map((part) => part.label.length))));
</script>

<div class="face keypad-face" style={`--letters:${letters}`}>
  <span class="label">{label}</span>
  {#if status.light !== "none"}
    <span class="state">{status.text}</span>
  {/if}
  <span class="pad">
    {#each keys as part (part.id)}
      <button
        class="pad-key"
        disabled={editing || busy || !part.ready}
        tabindex={editing ? -1 : undefined}
        aria-label={`${label} ${part.label}`}
        title={part.chip ? `${part.label}: press ${part.chip} in Star Citizen` : `${part.label}: no key bound`}
        onclick={() => press(part.id)}
      >
        <span class="part">{part.label}</span>
        <span class="key">{part.chip ? part.chip : "—"}</span>
      </button>
    {/each}
  </span>
</div>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  .face.keypad-face {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  .face.keypad-face:not(:has(.state)) {
    grid-template-rows: auto minmax(0, 1fr);
  }

  /* Four keys across and three down; three across and four down when the widget is tall. */
  .pad {
    display: grid;
    justify-self: stretch;
    width: 100%;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    grid-template-rows: repeat(3, minmax(0, 1fr));
    min-height: 0;
    gap: 3px;
    padding: 3px;
    border-radius: calc(var(--radius) * 0.7);
    background: #0a0a09;
    box-shadow: inset 0 0 0 1px #ffffff10;
  }

  .pad-key {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 0.1em;
    min-width: 0;
    min-height: 0;
    padding: 1px;
    border: 1px solid #000;
    border-radius: calc(var(--radius) * 0.45);
    background: linear-gradient(180deg, #3a3a33, #24251f);
    box-shadow: inset 0 1px 0 #ffffff14;
    color: var(--w-text, var(--text));
    cursor: pointer;
    font: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .pad-key:hover:not(:disabled) {
    background: linear-gradient(180deg, color-mix(in srgb, var(--widget-accent) 22%, #3a3a33), #2a2a24);
  }

  .pad-key:active:not(:disabled) {
    background: linear-gradient(180deg, #1b1c18, #2a2a24);
    box-shadow: inset 0 2px 6px #000a;
  }

  .pad-key:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .pad-key:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .part {
    max-width: 100%;
    overflow: hidden;
    font: 700
      max(7px, min(calc(clamp(8px, 9cqmin, 20px) * var(--text-scale, 1)), calc((100cqw - 2 * var(--pad) - 22px) / var(--across, 4) / (var(--letters) * 0.68))))
      "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.04em;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .key {
    max-width: 100%;
    overflow: hidden;
    color: var(--widget-accent);
    font: 700 calc(clamp(6px, 5cqmin, 11px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  @container (orientation: portrait) {
    .pad {
      --across: 3;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      grid-template-rows: repeat(4, minmax(0, 1fr));
    }
  }

  /* A small keypad: the keys get the room, so no name row and no key line (keys are in the titles). */
  @container (max-height: 150px) {
    .face.keypad-face > .label,
    .face.keypad-face > .state {
      display: none;
    }

    .face.keypad-face {
      grid-template-rows: minmax(0, 1fr);
    }
  }

  @container (max-height: 200px) or (max-width: 200px) {
    .key {
      display: none;
    }
  }
</style>
