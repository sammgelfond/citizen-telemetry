<script lang="ts">
  import { onDestroy } from "svelte";
  import { buttonState, displayReading, type CockpitButton } from "./cockpit";

  /** One cockpit widget. CockpitTab draws plain buttons itself; the phone pages use this for all four types. */
  let {
    button,
    values,
    format,
    editing,
    selected = false,
    pressing = false,
    running = false,
    flash = null,
    disabled = false,
    remote = false,
    visible = true,
    keyLabel,
    onpress,
    onselect
  }: {
    button: CockpitButton;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    editing: boolean;
    selected?: boolean;
    pressing?: boolean;
    running?: boolean;
    flash?: "sent" | "failed" | null;
    /** The key cannot be pressed now (no key, or another press is running). */
    disabled?: boolean;
    remote?: boolean;
    /** False when the widget is on another phone page: an open guard closes. */
    visible?: boolean;
    keyLabel: string;
    onpress: () => void;
    onselect: () => void;
  } = $props();

  /** Seconds the guard stays lifted before it closes by itself. */
  const GUARD_OPEN_MS = 4000;

  const status = $derived(buttonState(button.state, values, format));
  const reading = $derived(button.type === "display" ? displayReading(button, values, format) : null);
  let guardOpen = $state(false);
  let guardTimer: number | undefined;

  // The guard closes when leaving play mode, or when the widget stops being guarded.
  $effect(() => {
    if (editing || button.type !== "guarded" || !visible) closeGuard();
  });
  onDestroy(() => window.clearTimeout(guardTimer));

  function closeGuard() {
    window.clearTimeout(guardTimer);
    guardOpen = false;
  }

  function openGuard() {
    guardOpen = true;
    if (remote) navigator.vibrate?.(10);
    window.clearTimeout(guardTimer);
    guardTimer = window.setTimeout(() => (guardOpen = false), GUARD_OPEN_MS);
  }

  function click() {
    if (editing) return onselect();
    if (button.type === "display") return;
    if (button.type === "guarded" && !guardOpen) return openGuard();
    if (button.type === "guarded") closeGuard();
    onpress();
  }

  const title = $derived(
    editing
      ? "Edit this widget"
      : button.type === "display"
        ? "Shows a value from the game"
        : button.type === "guarded" && !guardOpen
          ? "Lift the guard first"
          : disabled ? "No key bound" : `Press ${keyLabel} in Star Citizen`
  );
</script>

<button
  class={`widget ${button.type} light-${status.light}`}
  class:selected
  class:editing
  class:pressing
  class:running
  class:sent={flash === "sent"}
  class:failed={flash === "failed"}
  class:open={guardOpen}
  disabled={!editing && button.type !== "display" && disabled}
  aria-pressed={button.type === "toggle" ? status.light === "on" : undefined}
  {title}
  onclick={click}
>
  <span class="label">{button.label}</span>

  {#if button.type === "display" && reading}
    {@const style = button.display.style}
    {#if style === "gauge"}
      <svg viewBox="0 0 120 70" aria-hidden="true">
        <path d="M12 62 A48 48 0 0 1 108 62" class="track" />
        <path d="M12 62 A48 48 0 0 1 108 62" pathLength="100" class="fill" style={`stroke-dasharray:${reading.percent ?? 0} 100`} />
        <text x="60" y="58" class="value">{reading.text}</text>
      </svg>
    {:else if style === "lamp"}
      <span class="big-lamp" class:lit={reading.lit} class:missing={reading.missing} aria-hidden="true"></span>
      <strong class="reading small">{reading.text}</strong>
    {:else}
      <strong class="reading" class:missing={reading.missing}>{reading.text}</strong>
      {#if style === "bar"}
        <span class="bar"><b style={`width:${reading.percent ?? 0}%`}></b></span>
      {/if}
    {/if}
  {:else if button.type === "button"}
    {#if status.light !== "none"}<span class="lamp" aria-hidden="true"></span>{/if}
    {#if status.light !== "none"}<span class="state">{status.text}</span>{/if}
    <span class="keycap">{keyLabel}</span>
  {:else if button.type === "toggle"}
    <span class="lever" aria-hidden="true"><i></i></span>
    <span class="state">{status.light === "none" ? "" : status.text}</span>
    <span class="keycap">{keyLabel}</span>
  {:else}
    <span class="switch" aria-hidden="true">
      <span class="lamp"></span>
      <span class="cover"><em>{guardOpen ? "" : "LIFT"}</em></span>
    </span>
    <span class="state">{guardOpen ? "PRESS TO FIRE" : status.light === "none" ? "GUARDED" : status.text}</span>
    <span class="keycap">{keyLabel}</span>
  {/if}
</button>

<style>
  .widget {
    position: relative;
    display: grid;
    min-height: 112px;
    align-content: start;
    justify-items: start;
    gap: 6px;
    padding: 12px;
    overflow: hidden;
    border: 1px solid #45443b;
    border-radius: 8px;
    background: linear-gradient(180deg, #2c2c26, #1f201c);
    box-shadow: inset 0 1px 0 #ffffff0d, 0 2px 0 #0a0a09;
    color: var(--text);
    cursor: pointer;
    font: inherit;
    text-align: left;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    transition: border-color 130ms ease, box-shadow 130ms ease, background 130ms ease;
  }

  .widget:hover:not(:disabled) {
    border-color: #8a7959;
  }

  .widget:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .widget:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .widget.editing {
    border-style: dashed;
  }

  .widget.selected {
    border-color: var(--accent-bright);
    box-shadow: 0 0 0 2px #d3b77f66;
  }

  .widget.sent {
    border-color: var(--signal);
    box-shadow: 0 0 0 2px #73c9a455;
  }

  .widget.failed {
    border-color: var(--error);
    box-shadow: 0 0 0 2px #df696c55;
  }

  .label {
    color: var(--text);
    font: 700 0.95rem "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.04em;
    overflow-wrap: anywhere;
  }

  .state {
    color: var(--muted);
    font: 700 0.7rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .keycap {
    margin-top: auto;
    padding: 3px 7px;
    border: 1px solid #4b4a40;
    border-radius: 4px;
    background: #151612;
    color: var(--accent);
    font: 700 0.66rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.05em;
  }

  /* Plain button: a lamp in the corner. */
  .button .label {
    padding-right: 22px;
  }

  .button > .lamp {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 14px;
    height: 14px;
    border: 1px solid #00000080;
    border-radius: 50%;
    background: #34352f;
    box-shadow: inset 0 1px 2px #00000080;
  }

  .button.light-on {
    border-color: #3f7a60;
    background: linear-gradient(180deg, #243a30, #1b2a23);
  }

  .button.light-on > .lamp {
    background: var(--signal);
    box-shadow: 0 0 10px var(--signal), 0 0 2px #fff inset;
  }

  .button.light-on .state {
    color: var(--signal);
  }

  .button.light-moving > .lamp {
    background: var(--warning);
    box-shadow: 0 0 10px var(--warning);
  }

  .button.light-unknown > .lamp {
    border-style: dashed;
    border-color: var(--muted);
    background: transparent;
  }

  .widget.pressing,
  .widget:active:not(:disabled):not(.display) {
    box-shadow: inset 0 2px 6px #00000080;
  }

  .widget.running {
    border-color: var(--warning);
  }

  /* Toggle: a lever that is up when the game says ON. */
  .lever {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 22px;
    height: 46px;
    border: 1px solid #00000080;
    border-radius: 11px;
    background: #151612;
    box-shadow: inset 0 2px 4px #00000090;
  }

  .lever i {
    position: absolute;
    left: 2px;
    bottom: 2px;
    width: 16px;
    height: 20px;
    border-radius: 8px;
    background: linear-gradient(180deg, #8d8a7c, #4b4a40);
    transition: bottom 160ms ease, background 160ms ease;
  }

  .toggle .label {
    padding-right: 30px;
  }

  .toggle.light-on .lever i {
    bottom: 22px;
    background: linear-gradient(180deg, #a6efcf, var(--signal));
    box-shadow: 0 0 10px var(--signal);
  }

  .toggle.light-on .state {
    color: var(--signal);
  }

  .toggle.light-moving .lever i {
    bottom: 12px;
    background: var(--warning);
  }

  .toggle.pressing .lever {
    border-color: var(--accent);
  }

  /* Guarded switch: a striped cover over the switch, lifted by the first press. */
  .guarded .label {
    padding-right: 50px;
  }

  .switch {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 42px;
    height: 42px;
    border: 1px solid #00000080;
    border-radius: 6px;
    background: #151612;
  }

  .switch .lamp {
    position: absolute;
    inset: 11px;
    border-radius: 50%;
    background: #6b2a2b;
    box-shadow: inset 0 1px 2px #00000080;
  }

  .guarded.light-on .switch .lamp {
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
    font: 700 0.5rem "Cascadia Code", Consolas, monospace;
    font-style: normal;
    letter-spacing: 0.06em;
  }

  .guarded.open {
    border-color: var(--error);
  }

  .guarded.open .cover {
    transform: perspective(80px) rotateX(70deg) translateY(-10px);
  }

  .guarded.open .state {
    color: var(--error);
    animation: blink 0.8s steps(2, jump-none) infinite;
  }

  /* Display: shows a value, never presses a key. */
  .display {
    cursor: default;
    background: linear-gradient(180deg, #20211d, #181915);
  }

  .display.editing {
    cursor: pointer;
  }

  .display:hover:not(.editing) {
    border-color: #45443b;
  }

  .reading {
    color: var(--text);
    font: 700 1.5rem "Bahnschrift", "Segoe UI", sans-serif;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .reading.small {
    font-size: 0.85rem;
  }

  .reading.missing {
    color: var(--muted);
  }

  .bar {
    position: relative;
    width: 100%;
    height: 8px;
    margin-top: auto;
    overflow: hidden;
    border-radius: 4px;
    background: #33342e;
  }

  .bar b {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 4px;
    background: var(--accent);
    transition: width 0.3s ease;
  }

  svg {
    justify-self: center;
    width: 100%;
    max-width: 150px;
  }

  svg .track,
  svg .fill {
    fill: none;
    stroke-linecap: round;
    stroke-width: 9;
  }

  svg .track {
    stroke: #33342e;
  }

  svg .fill {
    stroke: var(--accent);
    transition: stroke-dasharray 0.3s ease;
  }

  svg .value {
    fill: var(--text);
    font: 700 15px "Bahnschrift", "Segoe UI", sans-serif;
    text-anchor: middle;
  }

  .big-lamp {
    justify-self: center;
    width: 34px;
    height: 34px;
    border: 1px solid #00000080;
    border-radius: 50%;
    background: #34352f;
    box-shadow: inset 0 1px 3px #00000080;
  }

  .big-lamp.lit {
    background: var(--signal);
    box-shadow: 0 0 14px var(--signal), 0 0 3px #fff inset;
  }

  .big-lamp.missing {
    border-style: dashed;
    border-color: var(--muted);
    background: transparent;
  }

  .display .big-lamp + .reading {
    justify-self: center;
  }

  @keyframes blink {
    to { opacity: 0.4; }
  }

  @media (prefers-reduced-motion: reduce) {
    .guarded.open .state {
      animation: none;
    }

    .cover,
    .lever i {
      transition: none;
    }
  }
</style>
