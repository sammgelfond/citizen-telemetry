<script lang="ts">
  import { gameActionLabel, keyText, sequenceDurationMs, type ButtonState, type CockpitButton } from "../cockpit";
  import TileIcon from "./TileIcon.svelte";

  /**
   * A button or a switch drawn as a tile: its icon, a big name, its state with a second reading,
   * the key, and a light bar along the bottom. A sequence lists its steps instead, the one under
   * way lit. Like every face, it sends one press; the state always comes from the game.
   */
  let {
    button,
    label,
    status,
    detail,
    keyLabel,
    step,
    editing,
    disabled,
    press
  }: {
    button: CockpitButton;
    /** Text shown as the name: the look's text, or the widget name. */
    label: string;
    status: ButtonState;
    /** The second reading ("ON GROUND"), or "". */
    detail: string;
    keyLabel: string;
    /** The step of its sequence under way, from 1; 0 when it is not running. */
    step: number;
    editing: boolean;
    disabled: boolean;
    press: (action?: string) => void;
  } = $props();

  const sequence = $derived(button.press === "sequence" && button.steps.length > 0);
  // An action without a key: its full name is too long for the key's place (the tooltip has it).
  const cap = $derived(!button.key && button.gameAction ? keyLabel.replace(gameActionLabel(button.gameAction), "GAME") : keyLabel);
  const total = $derived((sequenceDurationMs(button.steps) / 1000).toFixed(1));
  const seconds = (ms: number) => `${Number((ms / 1000).toFixed(2))} S`;
</script>

<button
  class="face tile-face"
  class:steps-face={sequence}
  class:long-key={cap.length > 5}
  {disabled}
  tabindex={editing ? -1 : undefined}
  aria-pressed={button.type === "toggle" ? status.light === "on" : undefined}
  title={sequence ? `${label}: press ${keyLabel}` : button.key || button.gameAction ? `${label}: press ${keyLabel} in Star Citizen` : `${label}: no key bound`}
  onclick={() => press()}
>
  {#if sequence}
    <span class="strip">
      <span class="label">{label}</span>
      <span class="total">{step ? keyLabel : `${button.steps.length} STEP${button.steps.length === 1 ? "" : "S"}, ${total} S`}</span>
    </span>
    <span class="steps">
      {#each button.steps as item, index (index)}
        <span class="step" class:done={index + 1 < step} class:now={index + 1 === step}>
          <span>{index + 1}</span>
          <span class="cap">{keyText(item.key)}</span>
          <span>{item.press === "hold" ? `HOLD ${seconds(item.holdMs)}` : item.key?.doubleTap ? "DOUBLE" : "TAP"}</span>
          {#if item.delayMs > 0 && index < button.steps.length - 1}<span class="wait">{seconds(item.delayMs)}</span>{/if}
        </span>
      {/each}
    </span>
  {:else}
    <TileIcon name={button.tile?.icon ?? null} />
    <span class="keycap">{cap}</span>
    <span class="words">
      <span class="label">{label}</span>
      {#if status.light !== "none" || detail}
        <span class="line">
          {#if status.light !== "none"}<span class="state">{status.text.toUpperCase()}</span>{/if}
          {#if detail}<span class="detail">{detail}</span>{/if}
        </span>
      {/if}
    </span>
    <!-- The second reading takes the switch's place: the state in words and the light bar say it already. -->
    {#if button.type === "toggle" && status.light !== "none" && !button.tile?.detail}
      <span class="slide" aria-hidden="true"><span></span></span>
    {/if}
  {/if}
  {#if status.light !== "none"}<span class="light-bar" aria-hidden="true"></span>{/if}
</button>

<style>
  /* Doubled class: wins over the shared face rule whatever the CSS order. */
  button.face.tile-face {
    --slide: 0px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    gap: 2px;
    padding-bottom: calc(var(--pad) + clamp(1px, 2cqmin, 4px));
    overflow: hidden;
  }

  .tile-face > :global(.tile-icon) {
    /* A very big name (SIZE: HUGE) takes its room from the icon. */
    flex: 0 1 auto;
    min-height: 0;
    width: clamp(20px, 33cqmin, 58px);
    height: clamp(20px, 33cqmin, 58px);
    color: var(--widget-accent);
  }

  :global(.light-on) .tile-face > :global(.tile-icon) {
    color: var(--widget-light);
  }

  :global(.light-moving) .tile-face > :global(.tile-icon) {
    color: var(--warning);
  }

  button.face.tile-face > .keycap {
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    max-width: calc(100% - 3 * var(--pad) - clamp(20px, 33cqmin, 58px));
    margin: 0;
    border-bottom-width: 2px;
  }

  .words {
    display: grid;
    justify-items: start;
    gap: clamp(1px, 2cqmin, 5px);
    width: 100%;
    /* Without an icon, the name still sits at the bottom, as on its neighbours. */
    margin-top: auto;
    padding-right: var(--slide);
  }

  button.face.tile-face:has(.slide) {
    --slide: calc(clamp(30px, 40cqmin, 62px) + 14px);
  }

  button.face.tile-face .words .label {
    font-size: min(
      calc(clamp(12px, 17cqmin, 28px) * var(--text-scale, 1)),
      calc((100cqw - 2 * var(--pad) - var(--slide)) / (var(--label-word, 1) * 0.66))
    );
    line-height: 1.05;
  }

  .line {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    white-space: nowrap;
  }

  button.face.tile-face .state,
  .detail {
    overflow: hidden;
    font: 700 calc(clamp(8.5px, 10cqmin, 15px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.03em;
    text-overflow: ellipsis;
  }

  .detail {
    color: var(--w-muted, var(--muted));
  }

  .detail:first-child {
    color: var(--widget-accent);
  }

  /* Where the game says the switch is; the light bar and the words say it too. */
  .slide {
    position: absolute;
    right: var(--pad);
    bottom: calc(var(--pad) + clamp(1px, 2cqmin, 4px));
    width: clamp(30px, 40cqmin, 62px);
    height: clamp(15px, 20cqmin, 31px);
    padding: 2px;
    border: 1px solid color-mix(in srgb, var(--w-text, var(--text)) 25%, transparent);
    border-radius: 99px;
    background: #0006;
  }

  .slide > span {
    display: block;
    height: 100%;
    aspect-ratio: 1;
    border-radius: 50%;
    background: linear-gradient(#8f8d80, #55564c);
  }

  :global(.light-on) .slide {
    border-color: var(--widget-light);
    background: color-mix(in srgb, var(--widget-light) 35%, #0008);
  }

  :global(.light-on) .slide > span {
    margin-left: auto;
    background: linear-gradient(#fff, var(--widget-light));
  }

  :global(.light-moving) .slide > span {
    margin-inline: auto;
    background: var(--warning);
  }

  .light-bar {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: clamp(3px, 3cqmin, 5px);
    background: color-mix(in srgb, var(--w-text, var(--text)) 14%, transparent);
  }

  :global(.light-on) .light-bar {
    background: var(--widget-light);
    box-shadow: 0 0 10px color-mix(in srgb, var(--widget-light) 60%, transparent);
  }

  :global(.light-moving) .light-bar {
    background: repeating-linear-gradient(-60deg, var(--warning) 0 10px, #4a3417 10px 20px);
    animation: blink 0.7s steps(2, jump-none) infinite;
  }

  :global(.light-unknown) .light-bar {
    background: none;
  }

  /* Low tiles (a phone): the icon goes beside the words. */
  @container (max-height: 84px) {
    button.face.tile-face:not(.steps-face) {
      flex-direction: row;
      align-items: center;
      justify-content: flex-start;
      gap: clamp(5px, 8cqmin, 10px);
    }

    button.face.tile-face .words {
      flex: 1;
      width: auto;
      margin: 0;
    }

    button.face.tile-face .words .label {
      /* Never too small to read: past that, the name is cut with an ellipsis (it is whole in the tooltip). */
      font-size: max(
        8.5px,
        min(
          calc(clamp(11px, 19cqmin, 16px) * var(--text-scale, 1)),
          calc((100cqw - 2 * var(--pad) - var(--slide) - var(--beside, 40px)) / (var(--label-word, 1) * 0.7))
        )
      );
      text-overflow: ellipsis;
    }

    /* Beside the name: the icon, and the key when it shows. */
    button.face.tile-face:not(.long-key):not(:has(.slide)) {
      --beside: 78px;
    }

    /* The row has room for the state again: the shared rule hides it under 70 px. */
    button.face.tile-face .state {
      display: block;
    }

    .tile-face .detail:not(:first-child) {
      display: none;
    }

    .slide {
      bottom: calc(50% - clamp(15px, 20cqmin, 31px) / 2);
    }

    /* The key sits in the corner only when the name leaves it room. */
    button.face.tile-face > .keycap {
      position: static;
      order: 3;
      max-width: 34%;
      font-size: clamp(7px, 13cqmin, 11px);
    }

    /* A long key ("R ALT + N") would squeeze the name: it stays in the title. */
    button.face.tile-face:is(:has(.slide), .long-key) > .keycap {
      display: none;
    }
  }

  @container (max-height: 46px) {
    button.face.tile-face .line {
      display: none;
    }
  }

  @container (max-width: 190px) {
    .detail:not(:first-child) {
      display: none;
    }
  }

  @container (max-width: 130px) {
    /* As specific as the rule that makes room for the key, which no longer shows. */
    button.face.tile-face:not(#key):not(#key) {
      --beside: 32px;
    }

    button.face.tile-face.tile-face > .keycap {
      display: none;
    }
  }

  @container (max-width: 84px) {
    button.face.tile-face > :global(.tile-icon) {
      width: 18px;
      height: 18px;
    }
  }

  /* Narrow and low (1×1 on a phone): the icon above a small name. */
  @container (max-height: 84px) and (max-width: 112px) {
    button.face.tile-face:not(.steps-face) {
      flex-direction: column;
      justify-content: center;
      gap: 3px;
    }

    button.face.tile-face .words {
      flex: none;
      width: 100%;
      justify-items: center;
      padding: 0;
      text-align: center;
    }

    button.face.tile-face .words .label {
      font-size: min(calc(13px * var(--text-scale, 1)), calc((100cqw - 2 * var(--pad)) / (var(--label-word, 1) * 0.68)));
    }

    .line {
      justify-content: center;
    }

    .slide {
      display: none;
    }
  }

  /* Too low for both: the name. */
  @container (max-height: 52px) and (max-width: 112px) {
    button.face.tile-face > :global(.tile-icon) {
      display: none;
    }
  }

  /* Low and narrow: the light bar and the words say it, the switch would squeeze the name. */
  @container (max-height: 84px) and (max-width: 150px) {
    button.face.tile-face:has(.slide) {
      --slide: 0px;
    }

    .slide {
      display: none;
    }
  }

  /* Round tiles: the icon and the name in the middle, the key under them. */
  :global(.shape-round) button.face.tile-face {
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3cqmin;
    padding: 8cqmin;
  }

  :global(.shape-round) button.face.tile-face .words {
    flex: none;
    justify-items: center;
    width: 100%;
    margin: 0;
    padding: 0;
    text-align: center;
  }

  :global(.shape-round) button.face.tile-face > .keycap {
    position: static;
    order: 3;
    max-width: 100%;
  }

  :global(.shape-round) :is(.slide, .detail:not(:first-child)) {
    display: none;
  }

  :global(.shape-round) .line {
    justify-content: center;
  }

  /* --- a sequence: its steps --- */
  button.face.tile-face.steps-face {
    align-items: stretch;
    justify-content: flex-start;
    gap: 0;
    padding: 0;
  }

  .steps {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
    grid-auto-rows: minmax(0, clamp(17px, 18cqmin, 34px));
    align-content: center;
    gap: clamp(2px, 2.5cqmin, 6px);
    min-height: 0;
    overflow: hidden;
    padding: clamp(3px, 4cqmin, 10px) var(--pad);
  }

  .step {
    display: flex;
    align-items: center;
    gap: 0.6em;
    min-width: 0;
    overflow: hidden;
    padding: 0 0.6em;
    border-left: 3px solid color-mix(in srgb, var(--w-text, var(--text)) 22%, transparent);
    border-radius: 2px;
    background: #0003;
    color: var(--w-muted, var(--muted));
    font: 700 calc(clamp(8.5px, 7cqmin, 13px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    white-space: nowrap;
  }

  .cap {
    padding: 0.05em 0.5em;
    border: 1px solid #55564a;
    border-bottom-width: 2px;
    border-radius: 3px;
    background: #151612;
    color: var(--widget-accent);
  }

  .wait {
    margin-left: auto;
  }

  .step.done {
    border-color: var(--widget-light);
    color: var(--widget-light);
  }

  .step.now {
    border-color: var(--warning);
    background: color-mix(in srgb, var(--warning) 14%, transparent);
    color: var(--warning);
  }

  /* A small sequence: its steps side by side, the number and the key only. */
  @container (max-height: 130px) {
    .steps {
      grid-template-columns: repeat(auto-fit, minmax(70px, 1fr));
      grid-auto-rows: 16px;
      align-content: start;
    }

    .step > :nth-child(n + 3) {
      display: none;
    }
  }

  @keyframes blink {
    to { opacity: 0.45; }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.light-moving) .light-bar {
      animation: none;
    }
  }
</style>
