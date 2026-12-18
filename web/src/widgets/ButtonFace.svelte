<script lang="ts">
  import type { ButtonState, CockpitButton } from "../cockpit";

  /** Plain button: its name, a lamp for the game state, and the key it presses. */
  let {
    button,
    label,
    status,
    keyLabel,
    editing,
    disabled,
    press
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
    status: ButtonState;
    keyLabel: string;
    editing: boolean;
    disabled: boolean;
    press: (action?: string) => void;
  } = $props();
</script>

<button
  class="face"
  {disabled}
  tabindex={editing ? -1 : undefined}
  title={button.press === "sequence" ? `Press ${keyLabel}` : (button.key || button.gameAction) ? `Press ${keyLabel} in Star Citizen` : "No key bound"}
  onclick={() => press()}
>
  <span class="label">{label}</span>
  {#if status.light !== "none"}
    <span class="lamp" aria-hidden="true"></span>
    <span class="state">{status.text}</span>
  {/if}
  <span class="keycap">{keyLabel}</span>
</button>

<style>
  .face {
    --pad-right: calc(var(--pad) + clamp(10px, 15cqmin, 26px));
  }

  .lamp {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    width: clamp(8px, 12cqmin, 22px);
    height: clamp(8px, 12cqmin, 22px);
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, #4a4b43, #24251f 70%);
    /* Chrome bezel around the lamp. */
    box-shadow: 0 0 0 2px #3a3a33, 0 0 0 3px #000, inset 0 1px 2px #000a;
  }

  /* On a round widget the lamp sits on top, in the middle. */
  :global(.shape-round) .face {
    --pad-top: calc(var(--pad) + clamp(8px, 12cqmin, 22px));
  }

  :global(.shape-round) .lamp {
    top: calc(var(--pad) / 2);
    right: auto;
    left: 50%;
    transform: translateX(-50%);
  }

  :global(.light-on) .lamp {
    background: radial-gradient(circle at 40% 35%, #fff, var(--widget-light) 50%);
    box-shadow: 0 0 0 2px #3a3a33, 0 0 0 3px #000, 0 0 10px var(--widget-light);
  }

  :global(.light-moving) .lamp {
    background: var(--warning);
    box-shadow: 0 0 10px var(--warning);
    animation: blink 0.7s steps(2, jump-none) infinite;
  }

  :global(.light-unknown) .lamp {
    background: transparent;
    box-shadow: 0 0 0 2px #3a3a33, 0 0 0 3px #000;
  }

  @keyframes blink {
    to { opacity: 0.4; }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.light-moving) .lamp {
      animation: none;
    }
  }
</style>
