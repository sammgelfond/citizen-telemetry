<script lang="ts">
  import "./themes.css";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { isDecor, pressText, type ThemeName } from "./cockpit";
  import { whatOf, type Shape } from "./gallery";
  import GalleryPicture from "./GalleryPicture.svelte";
  import HudFace from "./HudFace.svelte";
  import { dashboardOfShape } from "./gallery";
  import Preview from "./dashboards/Preview.svelte";
  import ThemePicture from "./ThemePicture.svelte";
  import { PANEL_VALUES, SAMPLE_VALUES } from "./hudSample";
  import { getContext } from "svelte";
  import { CARD_DATA, NO_CARD_DATA, type CardData } from "./cards";
  import { hudArea } from "./huds";

  /**
   * Something of the GALLERY as the app shows it, with made-up values, scaled to its room: a page of a panel; a HUD over a
   * made-up sky, `real` for its size on a 1920 × 1080 screen; a widget in a panel of the `theme`; a dashboard; a theme of the app in small. Nothing in it can be
   * pressed; with `onpick`, a click on a widget of a panel or a HUD picks it (null: picked no more).
   */
  let { shape, page = 0, format, picked = null, onpick = null, real = false, theme = null }: {
    shape: Shape;
    page?: number;
    format: (value: unknown) => string;
    picked?: string | null;
    onpick?: ((id: string | null) => void) | null;
    real?: boolean;
    theme?: ThemeName | null;
  } = $props();

  /** The shape of a page in the COCKPIT tab: a widget's size is a part of it. */
  const PAGE = { width: 1180, height: 580 };
  const SCREEN = { width: 1920, height: 1080 };
  /** Where a HUD opens on the screen until it is moved (TOP_MARGIN in hud_windows.rs). */
  const TOP = 32;
  const HUD_VALUES = { ...PANEL_VALUES, ...SAMPLE_VALUES };

  /** Where the player is, for a map. */
  const given = getContext<{ data: CardData } | undefined>(CARD_DATA);
  const what = $derived(whatOf(shape));
  const hud = $derived(shape.hud ? { id: shape.id, name: shape.title, shown: true, x: null, y: null, theme: shape.theme ?? "clear", ...shape.hud, buttons: shape.buttons } : null);
  const frame = $derived(real ? SCREEN : PAGE);
  const own = $derived(hud ?? { width: ((shape.size?.w ?? 1) / 8) * PAGE.width, height: ((shape.size?.h ?? 1) / 5) * PAGE.height });
  let width = $state(0);
  const height = $derived((width * frame.height) / frame.width);
  const scale = $derived(real ? width / SCREEN.width : Math.min((width * 0.92) / own.width, (height * 0.84) / own.height, hud ? 1.5 : 1.8));
  const top = $derived(real ? TOP * scale : (height - own.height * scale) / 2);
  const box = $derived(`left:${(width - own.width * scale) / 2}px;top:${top}px;width:${own.width}px;height:${own.height}px;transform:scale(${scale})`);
  /** A decoration under a widget must not take its click. */
  const targets = $derived(hud && onpick ? hud.buttons.toSorted((a, b) => Number(isDecor(b)) - Number(isDecor(a))) : []);
</script>

{#if shape.look}
  <ThemePicture look={shape.look} />
{:else if shape.dash}
  {@const dashboard = dashboardOfShape(shape)}
  {#key dashboard}<Preview {dashboard} values={{}} data={{ ...(given?.data ?? NO_CARD_DATA), live: false }} />{/key}
{:else if what === "panel"}
  <GalleryPicture panel={shape} {page} {format} {picked} {onpick} />
{:else}
  <div class={`picture ${hud ? "hud-scene" : `theme-${theme ?? shape.theme ?? "standard"}`}`} style={`aspect-ratio:${frame.width}/${frame.height}`} bind:clientWidth={width}>
    {#if width > 0}
      <div class="own" style={box} inert aria-hidden="true">
        {#if hud}<HudFace {hud} values={HUD_VALUES} live={true} tags={false} />
        {:else}<CockpitWidget button={shape.buttons[0]} theme={theme ?? shape.theme} values={PANEL_VALUES} {format} editing={false} keyLabel={pressText(shape.buttons[0], null)} onpress={() => {}} onselect={() => {}} />{/if}
      </div>
      {#if targets.length}
        <div class="own targets" style={box} role="group" aria-label="Widgets of this HUD">
          {#each targets as button (button.id)}
            <button class="target" class:on={picked === button.id} style={`grid-area:${hudArea(button)}`} aria-pressed={picked === button.id}
              aria-label={button.label || "Widget without a name"} title="Keep only this widget" onclick={() => onpick?.(picked === button.id ? null : button.id)}></button>
          {/each}
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .picture {
    position: relative;
    width: 100%;
    overflow: hidden;
  }

  .picture:not(:global(.hud-scene)) {
    background: var(--p-bg, var(--background));
  }

  .own {
    position: absolute;
    display: grid;
    transform-origin: top left;
  }

  .targets {
    grid-template-columns: repeat(48, minmax(0, 1fr));
    grid-template-rows: repeat(27, minmax(0, 1fr));
  }

  .target {
    padding: 0;
    border: 0;
    border-radius: calc(5px * var(--round));
    background: none;
    cursor: pointer;
  }

  .target:hover,
  .target:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--accent-bright) 60%, transparent);
    outline-offset: -1px;
  }

  .target.on {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    outline: 3px solid var(--accent-bright);
    outline-offset: -1px;
  }
</style>
