<script lang="ts">
  import type { ButtonState, CockpitButton } from "../cockpit";

  /** Switch: a lever that is up when the game says ON. Pressing sends the key, the game moves the lever. */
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
  aria-pressed={status.light === "on"}
  title={button.key ? `Press ${keyLabel} in Star Citizen` : "No key bound"}
  onclick={() => press()}
>
  <span class="label">{button.label}</span>
  <span class="state">{status.light === "none" ? "" : status.text}</span>
  <span class="keycap">{keyLabel}</span>
  <span class="lever" aria-hidden="true"><i></i></span>
</button>

<style>
  .face {
    --pad-right: calc(var(--pad) + clamp(16px, 22cqmin, 44px));
  }

  .lever {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    width: clamp(14px, 18cqmin, 38px);
    height: clamp(30px, 40cqmin, 84px);
    border: 1px solid #00000080;
    border-radius: 999px;
    background: #151612;
    box-shadow: inset 0 2px 4px #00000090;
  }

  .lever i {
    position: absolute;
    right: 12%;
    bottom: 5%;
    left: 12%;
    height: 45%;
    border-radius: 999px;
    background: linear-gradient(180deg, #8d8a7c, #4b4a40);
    transition: bottom 160ms ease, background 160ms ease;
  }

  :global(.light-on) .lever i {
    bottom: 50%;
    background: linear-gradient(180deg, color-mix(in srgb, var(--widget-light) 45%, #fff), var(--widget-light));
    box-shadow: 0 0 10px var(--widget-light);
  }

  :global(.light-moving) .lever i {
    bottom: 27%;
    background: var(--warning);
  }

  @media (prefers-reduced-motion: reduce) {
    .lever i {
      transition: none;
    }
  }
</style>
