<script lang="ts">
  import { onDestroy } from "svelte";
  import type { ButtonState, CockpitButton } from "../cockpit";
  import TileIcon from "./TileIcon.svelte";

  /**
   * Guarded switch: the first press lifts the cover and sends nothing; the second press sends the key.
   * The cover closes after a few seconds, after the press, in the editor, and when its page is left.
   */
  let {
    button,
    label,
    status,
    keyLabel,
    editing,
    remote,
    visible,
    disabled,
    press
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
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

{#if button.tile}
  <button
    class="face strip-face"
    class:open
    {disabled}
    tabindex={editing ? -1 : undefined}
    title={open ? `Press ${keyLabel} in Star Citizen` : button.key || button.gameAction ? "Lift the guard first" : "No key bound"}
    onclick={click}
  >
    <span class="strip">
      <span class="label">{label}</span>
      {#if status.light !== "none"}<span class="state">{status.text}</span>{/if}
    </span>
    <span class="under">
      <TileIcon name={button.tile.icon} />
      <span class="confirm">{button.press === "sequence" ? "START" : "CONFIRM"}</span>
      <span class="keycap">{keyLabel}</span>
      <span class="lid" aria-hidden="true"><span class="slot"></span><span>LIFT COVER</span></span>
    </span>
  </button>
{:else}
<button
  class="face"
  class:open
  {disabled}
  tabindex={editing ? -1 : undefined}
  title={open ? `Press ${keyLabel} in Star Citizen` : (button.key || button.gameAction) ? "Lift the guard first" : "No key bound"}
  onclick={click}
>
  <span class="label">{label}</span>
  <span class="state">{open ? "PRESS TO FIRE" : status.light === "none" ? "GUARDED" : status.text}</span>
  <span class="keycap">{keyLabel}</span>
  <span class="switch" aria-hidden="true">
    <span class="well"><span class="push"></span></span>
    <span class="hinge"></span>
    <span class="cover"><em>LIFT</em></span>
  </span>
</button>
{/if}

<style>
  /* As a tile: the red cover fills the widget, under its name. Doubled class: see CockpitWidget. */
  button.face.strip-face {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    overflow: hidden;
  }

  .under {
    position: relative;
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: center;
    justify-content: center;
    gap: clamp(3px, 4cqmin, 12px);
    min-height: 0;
    width: 100%;
    perspective: 600px;
  }

  .under > :global(.tile-icon) {
    width: clamp(18px, 26cqmin, 52px);
    height: clamp(18px, 26cqmin, 52px);
    color: var(--error);
  }

  .confirm {
    color: #ffb9ba;
    font: 700 calc(clamp(11px, 13cqmin, 26px) * var(--text-scale, 1)) "Bahnschrift", "Segoe UI", sans-serif;
  }

  .strip-face .keycap {
    margin: 0;
  }

  .lid {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: clamp(3px, 5cqmin, 12px);
    background:
      repeating-linear-gradient(-55deg, var(--error) 0 9px, #2a1415 9px 18px) top / 100% clamp(5px, 7cqmin, 12px) no-repeat,
      repeating-linear-gradient(-55deg, var(--error) 0 9px, #2a1415 9px 18px) bottom / 100% clamp(5px, 7cqmin, 12px) no-repeat,
      linear-gradient(#6d2f31, #4a1f21);
    box-shadow: inset 0 1px #ffffff2b, inset 0 -3px #0007;
    color: #ffd9d9;
    font: 700 min(calc(clamp(11px, 15cqmin, 26px) * var(--text-scale, 1)), 13cqw) "Bahnschrift", "Segoe UI", sans-serif;
    transform-origin: top;
    transition: transform 200ms ease, opacity 200ms ease;
    white-space: nowrap;
  }

  .slot {
    width: 34%;
    height: clamp(4px, 6cqmin, 10px);
    border-radius: 9px;
    background: #2a1112;
    box-shadow: inset 0 2px 3px #000, 0 1px #ffffff2b;
  }

  .open .lid {
    transform: rotateX(88deg);
    opacity: 0;
  }

  @container (max-height: 90px) {
    .under > :global(.tile-icon),
    .slot {
      display: none;
    }
  }

  .face:not(.strip-face) {
    --switch: clamp(26px, 36cqmin, 90px);
    --pad-right: calc(var(--pad) + var(--switch) + 4px);
  }

  .switch {
    position: absolute;
    top: calc(var(--pad) + var(--switch) * 0.12);
    right: var(--pad);
    width: var(--switch);
    height: var(--switch);
    perspective: calc(var(--switch) * 3);
  }

  /* The red push button, sunk in its well. */
  .well {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    border: 1px solid #000a;
    border-radius: 6px;
    background: radial-gradient(circle, #0c0c0a 55%, #26261f 57%, #151612);
    box-shadow: inset 0 2px 5px #000c;
  }

  .push {
    width: 56%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle at 38% 32%, #ff9a9a, #c62a2d 52%, #5b1012);
    box-shadow: 0 2px 3px #000b, inset 0 -2px 3px #0006;
    transition: transform 80ms ease, box-shadow 160ms ease;
  }

  :global(.light-on) .push {
    box-shadow: 0 0 12px var(--error), 0 2px 3px #000b;
  }

  .face:active:not(:disabled).open .push {
    transform: scale(0.92);
  }

  .hinge {
    position: absolute;
    top: -3px;
    left: 8%;
    right: 8%;
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(180deg, #8d8a7c, #3b3a33);
    z-index: 2;
  }

  /* The cover swings up on its hinge, overshoots a little and settles. */
  .cover {
    position: absolute;
    inset: -2px;
    display: grid;
    place-items: center;
    border: 1px solid #00000090;
    border-radius: 6px;
    background:
      linear-gradient(180deg, #ffffff30, transparent 40%),
      repeating-linear-gradient(135deg, #d6ae4a 0 6px, #1b1b17 6px 12px);
    box-shadow: 0 3px 5px #000a, inset 0 0 0 2px #00000040;
    transform-origin: top center;
    transition: transform 320ms cubic-bezier(0.34, 1.56, 0.64, 1), filter 200ms ease;
    z-index: 1;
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
    transform: rotateX(118deg);
    filter: brightness(0.55);
  }

  .face:not(.strip-face).open .state {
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
    .face:not(.strip-face).open .state {
      animation: none;
    }

    .lid,
    .cover {
      transition: none;
    }
  }
</style>
