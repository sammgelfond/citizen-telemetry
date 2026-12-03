<script lang="ts">
  import { onDestroy } from "svelte";
  import type { ButtonState, CockpitButton } from "../cockpit";

  /**
   * Guarded switch: the first press lifts the cover and sends nothing; the second press sends the key.
   * The cover closes after a few seconds, after the press, in the editor, and when its page is left.
   */
  let {
    button,
    status,
    keyLabel,
    editing,
    remote,
    visible,
    disabled,
    press
  }: {
    button: CockpitButton;
    status: ButtonState;
    keyLabel: string;
    editing: boolean;
    remote: boolean;
    visible: boolean;
    disabled: boolean;
    press: (action?: string) => void;
  } = $props();

  const GUARD_OPEN_MS = 4000;
  let open = $state(false);
  let timer: number | undefined;

  $effect(() => {
    if (editing || !visible) close();
  });
  onDestroy(() => window.clearTimeout(timer));

  function close() {
    window.clearTimeout(timer);
    open = false;
  }

  function click() {
    if (!open) {
      open = true;
      if (remote) navigator.vibrate?.(10);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (open = false), GUARD_OPEN_MS);
      return;
    }
    close();
    press();
  }
</script>

<button
  class="face"
  class:open
  {disabled}
  tabindex={editing ? -1 : undefined}
  title={open ? `Press ${keyLabel} in Star Citizen` : button.key ? "Lift the guard first" : "No key bound"}
  onclick={click}
>
  <span class="label">{button.label}</span>
  <span class="state">{open ? "PRESS TO FIRE" : status.light === "none" ? "GUARDED" : status.text}</span>
  <span class="keycap">{keyLabel}</span>
  <span class="switch" aria-hidden="true">
    <span class="lamp"></span>
    <span class="cover"><em>{open ? "" : "LIFT"}</em></span>
  </span>
</button>

<style>
  .face {
    --switch: clamp(26px, 36cqmin, 90px);
    --pad-right: calc(var(--pad) + var(--switch) + 4px);
  }

  .switch {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    width: var(--switch);
    height: var(--switch);
    border: 1px solid #00000080;
    border-radius: 6px;
    background: #151612;
  }

  .switch .lamp {
    position: absolute;
    inset: 26%;
    border-radius: 50%;
    background: #6b2a2b;
    box-shadow: inset 0 1px 2px #00000080;
  }

  :global(.light-on) .switch .lamp {
    background: var(--error);
    box-shadow: 0 0 10px var(--error);
  }

  .cover {
    position: absolute;
    inset: -3px;
    display: grid;
    place-items: center;
    border: 1px solid #00000090;
    border-radius: 6px;
    background: repeating-linear-gradient(135deg, #c9a447 0 6px, #1b1b17 6px 12px);
    box-shadow: 0 2px 4px #000a;
    transform-origin: top center;
    transition: transform 180ms ease;
  }

  .cover em {
    padding: 0 3px;
    border-radius: 2px;
    background: #1b1b17;
    color: #e6c66a;
    font: 700 clamp(7px, 7cqmin, 13px) "Cascadia Code", Consolas, monospace;
    font-style: normal;
    letter-spacing: 0.06em;
  }

  .open .cover {
    transform: perspective(80px) rotateX(70deg) translateY(-10px);
  }

  .open .state {
    color: var(--error);
    animation: blink 0.8s steps(2, jump-none) infinite;
  }

  :global(.widget):has(.open) {
    border-color: var(--error);
  }

  @keyframes blink {
    to { opacity: 0.4; }
  }

  @media (prefers-reduced-motion: reduce) {
    .open .state {
      animation: none;
    }

    .cover {
      transition: none;
    }
  }
</style>
