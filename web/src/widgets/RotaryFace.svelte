<script lang="ts">
  import { controlParts, keyText, type ButtonState, type CockpitButton } from "../cockpit";

  /**
   * Rotary knob: a tap on its left or right side turns it one step (that side's key, once), and a
   * tap on the knob pushes it (the "push" zone). It has no key of its own and never repeats while
   * held. The knob only nods toward the side pressed: it never claims to know an angle.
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
    /** Another press or a sequence is running: no part can be pressed now. */
    busy: boolean;
    press: (action?: string) => void;
  } = $props();

  const parts = $derived(controlParts(button, "rotary"));
  const left = $derived(parts[0]);
  const push = $derived(parts[1]);
  const right = $derived(parts[2]);

  let nod = $state<"left" | "right" | null>(null);
  let nodTimer: ReturnType<typeof setTimeout> | undefined;

  function turn(side: "left" | "right") {
    press(side);
    nod = side;
    clearTimeout(nodTimer);
    nodTimer = setTimeout(() => (nod = null), 260);
  }

  const keyTitle = (part: { label: string; key: CockpitButton["key"] }) =>
    part.key ? `${part.label}: press ${keyText(part.key)} in Star Citizen` : `${part.label}: no key bound`;
</script>

<div class="face rotary-face">
  <span class="label">{label}</span>
  {#if status.light !== "none"}
    <span class="state">{status.text}</span>
  {/if}
  <span class="rotary">
    {#each [left, right] as side (side.id)}
      <button
        class={`side side-${side.id}`}
        disabled={editing || busy || !side.key}
        tabindex={editing ? -1 : undefined}
        aria-label={`${label} ${side.label}`}
        title={keyTitle(side)}
        onclick={() => turn(side.id === "left" ? "left" : "right")}
      >
        <span class="arrow" aria-hidden="true">{side.id === "left" ? "↺" : "↻"}</span>
        <span class="part">{side.label}</span>
        <span class="key">{side.key ? `${keyText(side.key)}${side.hold ? " · HOLD" : ""}` : "NO KEY"}</span>
      </button>
    {/each}
    <button
      class="knob"
      class:nod-left={nod === "left"}
      class:nod-right={nod === "right"}
      class:pushable={!!push.key}
      disabled={editing || busy || !push.key}
      tabindex={editing ? -1 : undefined}
      aria-label={`${label} ${push.label}`}
      title={keyTitle(push)}
      onclick={() => press("push")}
    >
      <span class="grip" aria-hidden="true"></span>
      <span class="pointer" aria-hidden="true"></span>
      {#if push.key}<span class="push">{push.label}</span>{/if}
    </button>
  </span>
</div>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  .face.rotary-face {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    justify-items: stretch;
    --face-touch: auto;
  }

  .face.rotary-face:not(:has(.state)) {
    grid-template-rows: auto minmax(0, 1fr);
  }

  /* Left side, knob, right side: each a third of the width, so each stays big enough to tap. */
  .rotary {
    display: grid;
    justify-self: stretch;
    width: 100%;
    grid-template-columns: 1fr 1.3fr 1fr;
    align-items: stretch;
    min-height: 0;
    gap: 3px;
  }

  .side {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 0.15em;
    min-width: 0;
    min-height: 0;
    padding: 2px;
    border: 1px solid #0a0a09;
    border-radius: calc(var(--radius) * 0.7);
    background: linear-gradient(180deg, #34342e, #22231e);
    color: var(--w-text, var(--text));
    cursor: pointer;
    font: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .side-left {
    grid-column: 1;
    grid-row: 1;
  }

  .side-right {
    grid-column: 3;
    grid-row: 1;
  }

  .side:hover:not(:disabled) {
    background: linear-gradient(180deg, color-mix(in srgb, var(--widget-accent) 22%, #3a3a33), #2a2a24);
  }

  .side:active:not(:disabled) {
    background: linear-gradient(180deg, #1b1c18, #2a2a24);
    box-shadow: inset 0 2px 6px #000a;
  }

  .side:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .side:focus-visible,
  .knob:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .arrow {
    color: var(--widget-accent);
    font-size: calc(clamp(10px, 16cqmin, 30px) * var(--text-scale, 1));
    line-height: 1;
  }

  .part {
    max-width: 100%;
    overflow: hidden;
    font: 700 calc(clamp(7px, 7.5cqmin, 15px) * var(--text-scale, 1)) "Bahnschrift", "Segoe UI", sans-serif;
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

  /* The knob: a round cap with grip ridges and a pointer, in the middle third. */
  .knob {
    position: relative;
    grid-column: 2;
    grid-row: 1;
    align-self: center;
    justify-self: center;
    width: min(100%, 100cqh);
    max-height: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: 2px solid #0a0a09;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #5a5a50, #26271f 62%, #1a1b16);
    box-shadow:
      0 3px 8px #000a,
      inset 0 1px 0 #ffffff22;
    color: var(--w-text, var(--text));
    cursor: default;
    font: inherit;
    transition: rotate 0.12s ease-out;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .knob.pushable:not(:disabled) {
    cursor: pointer;
  }

  .knob.pushable:active:not(:disabled) {
    scale: 0.94;
    box-shadow: inset 0 2px 6px #000c;
  }

  /* A knob without a push key is still drawn whole: it only cannot be pushed. */
  .knob:disabled:not(.pushable) {
    opacity: 1;
  }

  .knob.pushable:disabled {
    opacity: 0.6;
  }

  .knob.nod-left {
    rotate: -28deg;
  }

  .knob.nod-right {
    rotate: 28deg;
  }

  .grip {
    position: absolute;
    inset: 9%;
    border-radius: 50%;
    background: repeating-conic-gradient(#ffffff10 0 6deg, #00000030 6deg 12deg);
    mask: radial-gradient(circle, transparent 58%, #000 60%);
  }

  .pointer {
    position: absolute;
    top: 8%;
    left: calc(50% - 2px);
    width: 4px;
    height: 26%;
    border-radius: 2px;
    background: var(--widget-accent);
    box-shadow: 0 0 6px color-mix(in srgb, var(--widget-accent) 60%, transparent);
  }

  .push {
    position: absolute;
    inset: 40% 12% auto;
    overflow: hidden;
    font: 700 calc(clamp(6px, 6cqmin, 12px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
    text-align: center;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* A small knob: only the arrows; names and keys are in the titles. */
  @container (max-width: 150px) {
    .part,
    .key,
    .push {
      display: none;
    }
  }
</style>
