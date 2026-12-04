<script lang="ts">
  import { controlParts, keyText, type ButtonState, type CockpitButton } from "../cockpit";

  /**
   * Three-position selector: each position presses its own key, once. Going from the first to the
   * third sends only the third's key. The game does not say which position it is on, so no stop is
   * ever shown as the current one: a stop only lights for a moment when it is pressed.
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
    /** Another press or a sequence is running: no position can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  const stops = $derived(controlParts(button, "selector"));

  let pressed = $state<string | null>(null);
  let pressedTimer: ReturnType<typeof setTimeout> | undefined;

  function pick(id: string) {
    press(id);
    pressed = id;
    clearTimeout(pressedTimer);
    pressedTimer = setTimeout(() => (pressed = null), 350);
  }
</script>

<div class="face selector-face">
  <span class="label">{label}</span>
  {#if status.light !== "none"}
    <span class="state">{status.text}</span>
  {/if}
  <span class="track">
    <span class="slot" aria-hidden="true"></span>
    {#each stops as stop (stop.id)}
      <button
        class="stop"
        class:pressed={pressed === stop.id}
        disabled={editing || busy || !stop.key}
        tabindex={editing ? -1 : undefined}
        aria-label={`${label} ${stop.label}`}
        title={stop.key ? `${stop.label}: press ${keyText(stop.key)} in Star Citizen` : `${stop.label}: no key bound`}
        onclick={() => pick(stop.id)}
      >
        <span class="detent" aria-hidden="true"></span>
        <span class="part">{stop.label}</span>
        <span class="key">{stop.key ? `${keyText(stop.key)}${stop.hold ? " · HOLD" : ""}` : "NO KEY"}</span>
      </button>
    {/each}
  </span>
</div>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  .face.selector-face {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  .face.selector-face:not(:has(.state)) {
    grid-template-rows: auto minmax(0, 1fr);
  }

  /* Three stops across a recessed slot; down the slot when the widget is tall and narrow. */
  .track {
    position: relative;
    display: grid;
    justify-self: stretch;
    width: 100%;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    min-height: 0;
    gap: 3px;
    padding: 3px;
    border: 2px solid #0a0a09;
    border-radius: calc(var(--radius) * 0.7);
    background: #0d0d0b;
    box-shadow: inset 0 2px 6px #000c;
  }

  .slot {
    position: absolute;
    top: 50%;
    right: 16%;
    left: 16%;
    height: 4px;
    translate: 0 -50%;
    border-radius: 2px;
    background: #000;
    box-shadow: 0 1px 0 #ffffff12;
  }

  .stop {
    position: relative;
    display: grid;
    grid-template-rows: auto auto auto;
    align-content: center;
    justify-items: center;
    gap: 0.2em;
    min-width: 0;
    min-height: 0;
    padding: 2px;
    border: 1px solid #ffffff0d;
    border-radius: calc(var(--radius) * 0.5);
    background: linear-gradient(180deg, #2e2f29d0, #1c1d19d0);
    color: var(--w-text, var(--text));
    cursor: pointer;
    font: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .stop:hover:not(:disabled) {
    background: linear-gradient(180deg, color-mix(in srgb, var(--widget-accent) 20%, #34342e), #24251f);
  }

  .stop:active:not(:disabled) {
    box-shadow: inset 0 2px 6px #000a;
  }

  .stop:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .stop:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  /* The detent: a small lever head, lit only for a moment after a press. */
  .detent {
    width: clamp(6px, 9cqmin, 16px);
    aspect-ratio: 1;
    border: 1px solid #000;
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, #6a6a60, #2a2b24);
    transition:
      background 0.2s,
      box-shadow 0.2s;
  }

  .stop.pressed .detent,
  .stop:active:not(:disabled) .detent {
    background: var(--widget-light);
    box-shadow: 0 0 8px var(--widget-light);
  }

  .part {
    max-width: 100%;
    overflow: hidden;
    font: 700 calc(clamp(7px, 8cqmin, 16px) * var(--text-scale, 1)) "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.06em;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .key {
    max-width: 100%;
    overflow: hidden;
    color: var(--widget-accent);
    font: 700 calc(clamp(6px, 6cqmin, 12px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  @container (max-aspect-ratio: 4 / 5) {
    .track {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: repeat(3, minmax(0, 1fr));
    }

    .slot {
      top: 16%;
      bottom: 16%;
      left: 50%;
      width: 4px;
      height: auto;
      translate: -50% 0;
    }

    .stop {
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto auto;
      justify-items: start;
      column-gap: 0.5em;
      text-align: left;
    }

    .detent {
      grid-row: 1 / 3;
      align-self: center;
    }
  }

  /* A low selector: no key line; the keys are in the titles. */
  @container (max-height: 90px) {
    .key {
      display: none;
    }
  }
</style>
