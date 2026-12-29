<script lang="ts">
  import "./themes.css";
  import "./skins/skins.css";
  import { buttonState, lookCss, lookStateFor, TEXT_SCALE, zonesOnly, type ButtonState, type CockpitButton, type Light } from "./cockpit";
  import ButtonFace from "./widgets/ButtonFace.svelte";
  import CardFace from "./widgets/CardFace.svelte";
  import DecorFace from "./widgets/DecorFace.svelte";
  import DisplayFace from "./widgets/DisplayFace.svelte";
  import GuardedFace from "./widgets/GuardedFace.svelte";
  import HoldRingFace from "./widgets/HoldRingFace.svelte";
  import KeypadFace from "./widgets/KeypadFace.svelte";
  import RockerFace from "./widgets/RockerFace.svelte";
  import RotaryFace from "./widgets/RotaryFace.svelte";
  import SelectorFace from "./widgets/SelectorFace.svelte";
  import TileFace from "./widgets/TileFace.svelte";
  import ToggleFace from "./widgets/ToggleFace.svelte";
  import { worn } from "./mfd/worn.svelte";
  import Frame from "./skins/Frame.svelte";
  import { skinAccent, skinOf } from "./skins/skin";
  import { tileDetail } from "./tiles";

  /**
   * One cockpit widget, wherever it is shown: the panel list, the phone pages and the layout editor.
   * This shell draws the frame, applies the widget's style and picks the face for its type.
   * Faces draw the inside and call `press(action)`; "main" is the widget's own key, and widgets
   * with several keys will name the others.
   *
   * The frame is a size container: faces size their text and parts from it (cqmin units), so a
   * widget looks right at 1×1 and at 8×5. Whoever places a widget must give it a definite height.
   */
  let {
    button,
    theme,
    onHud = false,
    values,
    format,
    editing,
    selected = false,
    pressing = false,
    running = false,
    step = 0,
    flash = null,
    disabled = false,
    remote = false,
    visible = true,
    keyLabel,
    previewLight,
    whole = false,
    onpress,
    onselect
  }: {
    button: CockpitButton;
    /** The theme of its panel or HUD. */
    theme: string | undefined;
    /** In a HUD: STARFIGHTER and FAST JET give it no frame of its own. */
    onHud?: boolean;
    values: Record<string, unknown>;
    format: (value: unknown) => string;
    editing: boolean;
    selected?: boolean;
    pressing?: boolean;
    running?: boolean;
    /** The step of its sequence under way, from 1 (a tile lists them); 0 when none runs. */
    step?: number;
    flash?: "sent" | "failed" | null;
    /** The key cannot be pressed now (no key, or another press is running). */
    disabled?: boolean;
    remote?: boolean;
    /** False when the widget is on another phone page: an open guard closes. */
    visible?: boolean;
    keyLabel: string;
    /** The look editor's preview: shows the widget with this light, whatever the game says. */
    previewLight?: Light;
    /** Numbers without needless decimals (the HUDs in CLEAR). */
    whole?: boolean;
    onpress: (action: string) => void;
    onselect: () => void;
  } = $props();

  // The same one while it says the same: nothing of the widget is worked out again for it.
  let before: ButtonState | undefined;
  const gameStatus = $derived.by(() => {
    const now = buttonState(button.state, values, format);
    return before?.light === now.light && before.text === now.text ? before : (before = now);
  });
  const status = $derived(previewLight ? { ...gameStatus, light: previewLight } : gameStatus);
  // The widget's own look for its current state, over its style and the panel theme.
  const lookState = $derived(lookStateFor(button, status.light));
  const look = $derived(lookCss(button.look, lookState));
  const label = $derived(look.text ?? button.label);
  const skin = $derived(skinOf(theme));
  const accent = $derived(skinAccent(button.style.accent, skin));
  /** The player gave it a background, a border or a picture: it keeps them, and has no frame of these looks. */
  const ownFace = $derived(look.image !== null || look.declarations.some((one) => /^(--top|--w-border|--w-texture|--radius|--look-glow|border-width):/.test(one)));
  const bare = $derived(skin !== null && !ownFace && button.type !== "decor");
  const detail = $derived(tileDetail(button.tile, values, format));
  /** A tile whose own face stays, under a strip with its name: a card, or a control with several keys. */
  const strips = $derived(!!button.tile && (button.type === "card" || zonesOnly(button)));
  const styleVars = $derived(
    [
      skin ? worn.look.vars : "",
      accent ? `--widget-accent:${accent}` : "",
      button.style.backlight ? `--widget-light:${button.style.backlight}` : "",
      `--text-scale:${TEXT_SCALE[button.style.textSize] ?? 1}`,
      `--label-word:${Math.max(1, ...label.split(/\s+/).map((word) => word.length))}`,
      `--key-chars:${Math.max(1, keyLabel.length)}`,
      ...look.declarations
    ]
      .filter(Boolean)
      .join(";")
  );

  function press(action = "main") {
    if (!editing) onpress(action);
  }
</script>

<div
  class={[
    `widget type-${button.type} light-${status.light} shape-${button.style.shape}`,
    button.type === "decor" ? `kind-${button.decor ?? "plate"}` : "",
    button.type === "button" && button.control ? `control-${button.control}` : "",
    button.tile ? "tile" : "",
    strips ? "zones" : "",
    button.tile && (strips || button.type === "guarded" || button.control === "hold-ring" || button.press === "sequence") ? "titled" : "",
    ...(skin ? [`skin skin-${skin}`, bare ? "bare" : "", onHud ? "on-hud" : ""] : []),
    skin && look.declarations.some((one) => one.startsWith("--w-text:")) ? "own-ink" : "",
    skin && look.declarations.some((one) => one.startsWith("--w-label-font:")) ? "own-letters" : "",
    ...look.classes
  ].join(" ")}
  class:editing
  class:selected
  class:pressing
  class:running
  class:sent={flash === "sent"}
  class:failed={flash === "failed"}
  style={styleVars}
>
  {#if look.image}
    <span class="picture" style={`background-image:url("${look.image}")`} aria-hidden="true"></span>
  {/if}
  <span class="decor" aria-hidden="true"></span>
  {#if skin && bare && !onHud}
    <Frame
      {skin}
      part={button.type === "display" || button.type === "card" ? "glass" : strips ? "plate" : "key"}
      light={button.type === "display" || strips ? "none" : status.light}
      hue={accent || button.style.backlight || "var(--sel)"}
      guard={button.type === "guarded"}
      shape={button.style.shape}
    />
  {/if}
  {#if button.type === "decor"}
    <DecorFace {button} {label} {editing} picture={look.image !== null} />
  {:else if button.type === "display"}
    <DisplayFace {button} {label} {values} {format} {whole} {skin} />
  {:else if button.type === "card"}
    <CardFace {button} {label} {skin} flat={onHud} {values} {format} {editing} busy={!editing && disabled} {press} />
  {:else if button.tile && (button.type === "toggle" || (button.type === "button" && !button.control))}
    <TileFace {button} {label} {status} {detail} {keyLabel} {step} {editing} disabled={!editing && disabled} {press} />
  {:else if button.type === "toggle"}
    <ToggleFace {button} {label} {status} {keyLabel} {editing} disabled={!editing && disabled} {press} />
  {:else if button.type === "guarded"}
    <GuardedFace {button} {label} {status} {keyLabel} {editing} {remote} {visible} disabled={!editing && disabled} {press} />
  {:else if button.control === "hold-ring"}
    <HoldRingFace {button} {label} {status} {detail} {keyLabel} {editing} {visible} {running} disabled={!editing && disabled} {press} />
  {:else if button.control === "rocker"}
    <RockerFace {button} {label} {status} {editing} busy={!editing && disabled} {press} />
  {:else if button.control === "rotary"}
    <RotaryFace {button} {label} {status} {editing} busy={!editing && disabled} {press} />
  {:else if button.control === "selector"}
    <SelectorFace {button} {label} {status} {editing} busy={!editing && disabled} {press} />
  {:else if button.control === "keypad"}
    <KeypadFace {button} {label} {status} {editing} busy={!editing && disabled} {press} />
  {:else}
    <ButtonFace {button} {label} {status} {keyLabel} {editing} disabled={!editing && disabled} {press} />
  {/if}
  {#if editing}
    <button class="select" aria-label={`Edit ${button.label}`} title="Edit this widget" onclick={onselect}></button>
  {/if}
</div>

<style>
  /* Theme variables come from the panel (themes.css); these are the standard look. */
  .widget {
    --widget-accent: var(--w-accent, var(--accent));
    --widget-light: var(--w-light, var(--signal));
    --top: var(--w-top, #2c2c26);
    --bottom: var(--w-bottom, #1f201c);
    --radius: var(--w-radius, 8px);
    --pad: clamp(5px, 9cqmin, 16px);
    position: relative;
    container-type: size;
    width: 100%;
    height: 100%;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--w-border, #45443b);
    border-radius: var(--radius);
    background: linear-gradient(180deg, var(--top), var(--bottom));
    box-shadow: var(--w-bevel, inset 0 1px 0 #ffffff0d, 0 2px 0 #0a0a09);
    color: var(--w-text, var(--text));
    transition: border-color 130ms ease, box-shadow 130ms ease, background 130ms ease, transform 80ms ease;
  }

  /* Texture and screws, under the content. A child, not ::before, so size queries can reach it. */
  .decor {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--w-decor, none);
    pointer-events: none;
  }

  .shape-round .decor {
    background: var(--w-texture, none);
  }

  @container (max-height: 80px) {
    .decor {
      background: var(--w-texture, none);
    }
  }

  /* The background picture of a look, under the texture and the content. */
  .picture {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: center / cover no-repeat;
    pointer-events: none;
  }

  .shape-square {
    --radius: 2px;
  }

  .shape-round {
    --radius: 999px;
  }



  /* Hovering, pressing and disabled come from the face's own button. */
  .widget:has(:global(button.face:hover:not(:disabled))) {
    border-color: #8a7959;
  }

  .widget.pressing,
  .widget:has(:global(button.face:active:not(:disabled))) {
    transform: translateY(1px);
    box-shadow: inset 0 2px 6px #00000080;
  }

  .widget:has(:global(button.face:disabled)) {
    opacity: 0.55;
  }

  .widget.light-on:not(.type-display) {
    border-color: color-mix(in srgb, var(--widget-light) 55%, var(--w-border, #45443b));
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--widget-light) 16%, var(--top)),
      color-mix(in srgb, var(--widget-light) 9%, var(--bottom))
    );
  }

  /* Tiles (tiles.ts): a raised key, lit more strongly than the classic look. */
  .widget.tile {
    box-shadow: var(--w-bevel, inset 0 1px 0 #ffffff14, 0 2px 0 #0a0a09), 0 5px 12px #0005;
  }

  .widget.tile.light-on {
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--widget-light) 26%, var(--top)),
      color-mix(in srgb, var(--widget-light) 12%, var(--bottom))
    );
  }

  .widget.tile.light-moving {
    border-color: color-mix(in srgb, var(--warning) 50%, var(--w-border, #45443b));
  }

  .widget.tile.type-guarded {
    border-color: color-mix(in srgb, var(--error) 50%, var(--w-border, #45443b));
  }

  /* No screws where the strip is. */
  .widget.titled .decor {
    background: var(--w-texture, none);
  }

  /* The strip with the name, as on the dashboard's cards. */
  .widget :global(.strip),
  .widget.tile.zones :global(.face > .label) {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6em;
    width: 100%;
    height: clamp(20px, 15cqmin, 34px);
    padding: 0 max(6px, var(--pad) * 0.8);
    border-bottom: 1px solid #0a0a09;
    background: linear-gradient(90deg, #ffffff12, #0000001a);
  }

  .widget :global(.strip .label),
  .widget.tile.zones :global(.face > .label) {
    color: color-mix(in srgb, var(--widget-accent) 75%, #fff);
    font-size: min(
      calc(clamp(10.5px, 9cqmin, 18px) * var(--text-scale, 1)),
      calc((100cqw - 14px) / (var(--label-word, 1) * 0.7))
    );
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .widget :global(.strip > :not(.label)) {
    flex: none;
    color: var(--w-muted, var(--muted));
    font: 700 calc(clamp(8px, 6.5cqmin, 12px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
  }

  @container (max-width: 130px) {
    .widget :global(.strip > :not(.label)) {
      display: none;
    }
  }

  .widget.light-on :global(.strip > .state) {
    color: var(--widget-light);
  }

  /* Cards and controls with several keys: the strip goes edge to edge over their usual parts. */
  .widget.tile.zones :global(.face > .label) {
    width: calc(100% + 2 * var(--pad));
    max-width: none;
    margin: calc(-1 * var(--pad)) calc(-1 * var(--pad)) 0;
    line-height: clamp(19px, 15cqmin, 33px);
    display: block;
  }

  /* Parts of a widget's own look (see lookCss in cockpit.ts). */
  .widget.look-own-active.light-on:not(.type-display) {
    background: linear-gradient(180deg, var(--top), var(--bottom));
  }

  .widget.look-own-active-border.light-on:not(.type-display) {
    border-color: var(--w-border);
  }

  .widget.look-glow {
    box-shadow: var(--look-glow), var(--w-bevel, inset 0 1px 0 #ffffff0d, 0 2px 0 #0a0a09);
  }

  .widget.look-glow.pressing {
    box-shadow: inset 0 2px 6px #00000080;
  }

  /* A filter, not text-shadow: the name clips its own overflow (for the ellipsis), not a filter. */
  .widget.look-text-glow :global(.label) {
    filter: drop-shadow(var(--look-text-glow) currentColor);
  }

  .widget.look-align-left :global(.face) {
    justify-items: start;
    text-align: left;
  }

  .widget.look-align-center :global(.face) {
    justify-items: center;
    text-align: center;
  }

  .widget.look-align-right :global(.face) {
    justify-items: end;
    text-align: right;
  }

  .widget.editing {
    border-style: dashed;
  }

  /*
   * Decorations: no bevel, and only a plate has a body. The frame draws its border; the others
   * have none until their look gives one (a look's values are inline, so they win over these).
   */
  .widget.type-decor {
    box-shadow: none;
  }

  .widget.type-decor:not(.kind-plate) {
    --top: transparent;
    --bottom: transparent;
  }

  .widget.kind-frame {
    --w-border: color-mix(in srgb, var(--widget-accent) 60%, transparent);
    border-width: 2px;
  }

  .widget.kind-divider,
  .widget.kind-text,
  .widget.kind-stripe,
  .widget.kind-image {
    --w-border: transparent;
  }

  /* While editing, an outline shows where a borderless decoration is. */
  .widget.type-decor.editing {
    outline: 1px dashed #ffffff33;
    outline-offset: -1px;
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

  .widget.running {
    border-color: var(--warning);
    animation: macro-pulse 0.9s ease-in-out infinite alternate;
  }

  @keyframes macro-pulse {
    from { box-shadow: 0 0 0 1px #e0a85a33; }
    to { box-shadow: 0 0 0 3px #e0a85a88; }
  }

  @media (prefers-reduced-motion: reduce) {
    .widget.running {
      animation: none;
    }
  }

  .select {
    position: absolute;
    inset: 0;
    z-index: 3;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    cursor: pointer;
  }

  .select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  /* Parts every face shares. Their sizes follow the widget's size. */
  .widget :global(.face) {
    position: absolute;
    inset: 0;
    display: grid;
    align-content: start;
    justify-items: start;
    gap: clamp(2px, 4cqmin, 8px);
    /* Faces keep room for their parts (lamp, lever, cover) with --pad-top / --pad-right. */
    padding: var(--pad-top, var(--pad)) var(--pad-right, var(--pad)) var(--pad) var(--pad-left, var(--pad));
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    touch-action: var(--face-touch, manipulation);
    -webkit-tap-highlight-color: transparent;
  }

  .widget :global(button.face) {
    cursor: pointer;
  }

  /* Round widgets: everything centred, away from the curved edges. */
  .widget.shape-round :global(.face) {
    --pad-left: calc(var(--pad) + 10cqw);
    --pad-right: calc(var(--pad) + 10cqw);
    justify-items: center;
    align-content: center;
    text-align: center;
  }

  .widget.shape-round :global(.keycap) {
    margin-top: 0;
  }

  .widget :global(button.face:disabled) {
    cursor: not-allowed;
  }

  .widget :global(button.face:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .widget :global(.label) {
    max-width: 100%;
    overflow: hidden;
    color: var(--w-text, var(--text));
    font: var(--w-label-font, 700 1em "Bahnschrift", "Segoe UI", sans-serif);
    /* The longest word must fit on one line: never "GUARDE / D". The room is the face's width
       less the padding that keeps its parts (lamp, lever, cover) clear. */
    font-size: min(
      calc(clamp(10px, 13cqmin, 30px) * var(--text-scale, 1)),
      calc((100cqw - var(--pad-left, var(--pad)) - var(--pad-right, var(--pad))) / (var(--label-word, 1) * 0.68))
    );
    line-height: 1.1;
    letter-spacing: var(--w-label-spacing, 0.04em);
    overflow-wrap: normal;
  }

  .widget :global(.state) {
    color: var(--w-muted, var(--muted));
    font: 700 calc(clamp(8px, 8.5cqmin, 16px) * var(--text-scale, 1)) "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .widget.light-on :global(.state) {
    color: var(--widget-light);
  }

  .widget.light-moving :global(.state) {
    color: var(--warning);
  }

  .widget :global(.keycap) {
    max-width: 100%;
    margin-top: auto;
    overflow: hidden;
    padding: 0.2em 0.6em;
    border: 1px solid #4b4a40;
    border-radius: 4px;
    background: #151612;
    color: var(--widget-accent);
    /* Shrinks (down to 7px) so "Y · HOLD 0.8 S" fits beside a cover; about 0.68 em per character,
       plus the chip's padding and border. */
    font: 700
      max(7px, min(clamp(8px, 9.5cqmin, 15px), calc((100cqw - var(--pad-left, var(--pad)) - var(--pad-right, var(--pad))) / (var(--key-chars, 1) * 0.68 + 1.6))))
      "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .widget.running :global(.keycap) {
    border-color: var(--warning);
    color: var(--warning);
  }

  /* Small widgets keep the essentials: the name, the key (or NO KEY), then the light. */
  @container (max-height: 70px) {
    .widget :global(.state) {
      display: none;
    }
  }

  /* Very short widgets (fine grid): one line of name, cut with an ellipsis, and no key. */
  @container (max-height: 44px) {
    .widget :global(.label) {
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .widget :global(.keycap) {
      display: none;
    }
  }

  @container (max-width: 90px) {
    .widget :global(.keycap) {
      display: none;
    }
  }
</style>
