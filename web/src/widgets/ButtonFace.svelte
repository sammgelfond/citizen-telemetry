<script lang="ts">
  import type { ButtonState, CockpitButton } from "../cockpit";

  /** Plain button: its name, a lamp for the game state, and the key it presses. */
  let {
    button,
    status,
    keyLabel,
    editing,
    disabled,
    press
  }: {
    button: CockpitButton;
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
  title={button.press === "sequence" ? `Press ${keyLabel}` : button.key ? `Press ${keyLabel} in Star Citizen` : "No key bound"}
  onclick={() => press()}
>
  <span class="label">{button.label}</span>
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
    border: 1px solid #00000080;
    border-radius: 50%;
    background: #34352f;
    box-shadow: inset 0 1px 2px #00000080;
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
    background: var(--widget-light);
    box-shadow: 0 0 10px var(--widget-light), 0 0 2px #fff inset;
  }

  :global(.light-moving) .lamp {
    background: var(--warning);
    box-shadow: 0 0 10px var(--warning);
    animation: blink 0.7s steps(2, jump-none) infinite;
  }

  :global(.light-unknown) .lamp {
    border-style: dashed;
    border-color: var(--muted);
    background: transparent;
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
