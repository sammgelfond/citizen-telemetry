<script lang="ts">
  import { onDestroy } from "svelte";
  import { HOLD_RING_MS, type ButtonState, type CockpitButton } from "../cockpit";

  /**
   * Hold ring: keep it pressed until the ring is full, then it presses its key once. Letting go
   * earlier cancels, and nothing is sent. Holding longer sends nothing more: one press, one key.
   */
  let {
    button,
    label,
    status,
    keyLabel,
    editing,
    visible,
    running,
    disabled,
    press
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
    status: ButtonState;
    keyLabel: string;
    editing: boolean;
    visible: boolean;
    /** Its sequence is running: one tap stops it, without holding (stopping is always safe). */
    running: boolean;
    disabled: boolean;
    press: (action?: string) => void;
  } = $props();

  let holding = $state(false);
  let timer: number | undefined;

  $effect(() => {
    if (editing || !visible || disabled) cancel();
  });
  onDestroy(() => window.clearTimeout(timer));

  function start() {
    if (editing || disabled || holding) return;
    if (running) {
      press();
      return;
    }
    holding = true;
    timer = window.setTimeout(() => {
      holding = false;
      press();
    }, HOLD_RING_MS);
  }

  function cancel() {
    window.clearTimeout(timer);
    holding = false;
  }

  function keydown(event: KeyboardEvent) {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) {
      event.preventDefault();
      start();
    }
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === " " || event.key === "Enter") cancel();
  }
</script>

<button
  class="face hold-face"
  class:holding
  {disabled}
  tabindex={editing ? -1 : undefined}
  style={`--ring-ms:${HOLD_RING_MS}ms`}
  title={button.press === "sequence" || (button.key || button.gameAction) ? `Keep pressed for ${HOLD_RING_MS / 1000} s to press ${keyLabel}` : "No key bound"}
  onpointerdown={(event) => {
    if (event.button === 0) start();
  }}
  onpointerup={cancel}
  onpointerleave={cancel}
  onpointercancel={cancel}
  onkeydown={keydown}
  onkeyup={keyup}
  onblur={cancel}
  oncontextmenu={(event) => event.preventDefault()}
>
  <span class="label">{label}</span>
  <span class="ring" aria-hidden="true">
    <svg viewBox="0 0 100 100">
      <circle class="track" cx="50" cy="50" r="42" />
      <circle class="fill" cx="50" cy="50" r="42" pathLength="100" />
    </svg>
    <span class="hint">{holding ? "HOLD…" : "HOLD"}</span>
  </span>
  <span class="foot">
    <span class="state">{status.light === "none" ? `${HOLD_RING_MS / 1000} S` : status.text}</span>
    <span class="keycap">{keyLabel}</span>
  </span>
</button>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  .face.hold-face {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    justify-items: center;
    text-align: center;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    /* A held finger must not scroll the page or start a long-press menu. */
    --face-touch: none;
  }

  /* The state and the key share the last row, so the ring keeps most of the height. */
  .foot {
    justify-self: center;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5em;
    max-width: 100%;
    min-width: 0;
  }

  .face.hold-face .keycap {
    margin-top: 0;
    min-width: 0;
  }

  .face.hold-face .ring {
    justify-self: stretch;
  }

  .ring {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  svg {
    position: absolute;
    width: auto;
    height: 100%;
    max-width: 100%;
    aspect-ratio: 1;
    transform: rotate(-90deg);
  }

  circle {
    fill: none;
    stroke-width: 9;
  }

  .track {
    stroke: #00000066;
  }

  .fill {
    stroke: var(--widget-accent);
    stroke-dasharray: 100;
    stroke-dashoffset: 100;
    stroke-linecap: round;
    transition: stroke-dashoffset 150ms ease-out;
  }

  .holding .fill {
    stroke-dashoffset: 0;
    transition: stroke-dashoffset var(--ring-ms) linear;
  }

  .hint {
    position: relative;
    color: var(--w-muted, var(--muted));
    font: 700 calc(clamp(7px, 8cqmin, 14px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .holding .hint {
    color: var(--widget-accent);
  }

  @media (prefers-reduced-motion: reduce) {
    .holding .fill {
      transition: none;
      stroke-dashoffset: 50;
    }
  }
</style>
