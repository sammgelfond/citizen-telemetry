<script lang="ts">
  import type { CockpitButton } from "../cockpit";

  /**
   * Decoration: a frame with a title, a divider, text, a hazard stripe, a plate or a picture. It
   * never presses anything and sits under the widgets. Its colours come from the widget's style
   * (ACCENT) and look, like any other widget; the picture is the look's background picture.
   */
  let {
    button,
    label,
    editing,
    picture
  }: {
    button: CockpitButton;
    /** Text shown: the look's text, or the widget name (may be empty). */
    label: string;
    editing: boolean;
    /** The look has a background picture. */
    picture: boolean;
  } = $props();

  const kind = $derived(button.decor ?? "plate");
</script>

<div class={`face decor-face kind-${kind}`} aria-label={label || undefined}>
  {#if kind === "frame"}
    {#if label}<span class="label frame-title">{label}</span>{/if}
  {:else if kind === "divider"}
    <span class="rule"></span>
    {#if label}<span class="label">{label}</span><span class="rule"></span>{/if}
  {:else if kind === "stripe"}
    {#if label}<span class="label tag">{label}</span>{/if}
  {:else if kind === "plate"}
    <i class="screw tl"></i><i class="screw tr"></i><i class="screw bl"></i><i class="screw br"></i>
    {#if label}<span class="label engraved">{label}</span>{/if}
  {:else if kind === "image"}
    {#if !picture}
      <!-- No picture yet: a faint frame with a mountain, and the way to add one while editing. -->
      <svg class="placeholder" viewBox="0 0 48 36" aria-hidden="true">
        <rect x="1" y="1" width="46" height="34" rx="3" />
        <circle cx="34" cy="11" r="4" />
        <path d="M4 31 L17 15 L26 25 L31 20 L44 31 Z" />
      </svg>
      {#if editing}<span class="hint">ADD THE PICTURE IN LOOK → BACKGROUND</span>{/if}
    {/if}
  {:else}
    <span class="label">{label}</span>
  {/if}
</div>

<style>
  /* Extra classes: these win over the shared face rule (CockpitWidget) whatever the CSS order. */
  .face.decor-face {
    pointer-events: none;
  }

  .face.decor-face.kind-frame {
    padding-top: clamp(3px, 4cqmin, 8px);
  }

  .face.decor-face .frame-title {
    padding: 0.1em 0.5em;
    border-radius: 3px;
    background: color-mix(in srgb, var(--widget-accent) 18%, #0d0e0b);
    color: var(--w-text, var(--widget-accent));
    font-size: calc(clamp(9px, 9cqmin, 18px) * var(--text-scale, 1));
    letter-spacing: 0.12em;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .face.decor-face.kind-divider {
    display: flex;
    align-items: center;
    gap: 0.6em;
    padding-block: 0;
  }

  .rule {
    flex: 1;
    height: max(2px, 4cqmin);
    max-height: 4px;
    border-radius: 2px;
    background: var(--widget-accent);
    opacity: 0.75;
  }

  .kind-divider .label {
    flex: none;
    color: var(--w-text, var(--widget-accent));
    font-size: calc(clamp(9px, 28cqh, 18px) * var(--text-scale, 1));
    letter-spacing: 0.14em;
    white-space: nowrap;
  }

  .face.decor-face.kind-text {
    align-content: center;
  }

  .kind-text .label {
    font-size: calc(clamp(11px, 34cqmin, 60px) * var(--text-scale, 1));
  }

  .face.decor-face.kind-stripe {
    align-content: center;
    justify-items: center;
    background: repeating-linear-gradient(-45deg, var(--widget-accent) 0 12px, #141511 12px 24px);
  }

  .face.decor-face .tag {
    padding: 0.15em 0.6em;
    border-radius: 3px;
    background: #141511;
    color: var(--w-text, var(--widget-accent));
    font-size: calc(clamp(9px, 30cqh, 18px) * var(--text-scale, 1));
    letter-spacing: 0.12em;
    white-space: nowrap;
  }

  .face.decor-face.kind-plate {
    align-content: center;
    justify-items: center;
    text-align: center;
  }

  .screw {
    position: absolute;
    width: clamp(4px, 6cqmin, 10px);
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 35%, #9a988a, #3a3a33 70%);
    box-shadow: 0 1px 0 #0008;
  }

  .tl { top: 6%; left: 4%; }
  .tr { top: 6%; right: 4%; }
  .bl { bottom: 6%; left: 4%; }
  .br { bottom: 6%; right: 4%; }

  .face.decor-face .engraved {
    color: var(--w-text, #b9b6a6);
    text-shadow: 0 1px 0 #000a, 0 -1px 0 #fff2;
    letter-spacing: 0.1em;
  }

  .face.decor-face.kind-image {
    align-content: center;
    justify-items: center;
    text-align: center;
  }

  .placeholder {
    width: min(60%, 60cqh);
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
    opacity: 0.6;
  }

  .placeholder circle,
  .placeholder path {
    fill: color-mix(in srgb, var(--muted) 35%, transparent);
    stroke: none;
  }

  .hint {
    color: var(--muted);
    font: 700 clamp(8px, 7cqmin, 12px) "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
  }
</style>
