<script lang="ts">
  import type { ButtonState, CockpitButton } from "../cockpit";

  /** Switch: a lever that is up when the game says ON. Pressing sends the key, the game moves the lever. */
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
  aria-pressed={status.light === "on"}
  title={button.key ? `Press ${keyLabel} in Star Citizen` : "No key bound"}
  onclick={() => press()}
>
  <span class="label">{label}</span>
  <span class="state">{status.light === "none" ? "" : status.text}</span>
  <span class="keycap">{keyLabel}</span>
  <svg class="lever" viewBox="0 0 40 64" aria-hidden="true">
    <rect class="plate" x="3" y="19" width="34" height="26" rx="4" />
    <circle class="screw" cx="8" cy="24" r="1.6" />
    <circle class="screw" cx="32" cy="40" r="1.6" />
    <circle class="nut" cx="20" cy="32" r="9" />
    <circle class="ring" cx="20" cy="32" r="5.5" />
    <g class="bat">
      <path class="stem" d="M17.5 32 L16.5 9 Q20 5.5 23.5 9 L22.5 32 Z" />
      <ellipse class="tip" cx="20" cy="8.5" rx="5.5" ry="4.5" />
    </g>
  </svg>
</button>

<style>
  .face {
    --lever: clamp(22px, 26cqmin, 64px);
    --pad-right: calc(var(--pad) + var(--lever) + 2px);
  }

  .lever {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    width: var(--lever);
    height: auto;
    overflow: visible;
  }

  .plate {
    fill: #161713;
    stroke: #00000099;
    stroke-width: 1;
  }

  .screw {
    fill: #6e6b5f;
  }

  .nut {
    fill: #3a3a33;
    stroke: #0009;
  }

  .ring {
    fill: #222;
  }

  /* The bat pivots on the nut: drawn pointing up, flipped through the plate when OFF. */
  .bat {
    transform-box: view-box;
    transform-origin: 20px 32px;
    transform: scaleY(-1);
    transition: transform 240ms cubic-bezier(0.3, 1.5, 0.5, 1);
  }

  .stem {
    fill: #9a978a;
    stroke: #00000066;
    stroke-width: 0.6;
  }

  .tip {
    fill: #c9c5b5;
    stroke: #00000066;
    stroke-width: 0.6;
    transition: fill 160ms ease;
  }

  :global(.light-on) .bat {
    transform: scaleY(1);
  }

  :global(.light-on) .tip {
    fill: var(--widget-light);
    filter: drop-shadow(0 0 3px var(--widget-light));
  }

  :global(.light-moving) .bat {
    transform: scaleY(0.2);
  }

  :global(.light-moving) .tip {
    fill: var(--warning);
  }

  @media (prefers-reduced-motion: reduce) {
    .bat {
      transition: none;
    }
  }
</style>
