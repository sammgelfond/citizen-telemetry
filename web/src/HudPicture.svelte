<script lang="ts">
  import { setContext } from "svelte";
  import { CARD_DATA, type CardData } from "./cards";
  import { fromTemplate } from "./cockpit";
  import HudFace from "./HudFace.svelte";
  import { hudFromPreset, type HudPreset } from "./huds";
  import { SAMPLE_VALUES, sampleCardData } from "./hudSample";
  import { TEMPLATES } from "./templates";

  /** A ready-made HUD as it will look, with made-up values, scaled to its room. */
  let { preset, here }: { preset: HudPreset; here: CardData["here"] } = $props();

  const HEIGHT = 160;
  const data = $derived(sampleCardData(here));
  setContext(CARD_DATA, {
    get data(): CardData {
      return data;
    }
  });

  const make = (id: string) => {
    const template = TEMPLATES.find((item) => item.id === id);
    return template ? fromTemplate(template.widget, []) : null;
  };
  const hud = $derived(hudFromPreset(preset, make, new Set()));
  let width = $state(0);
  const scale = $derived(Math.max(0, Math.min(1, (width - 28) / hud.width, (HEIGHT - 22) / hud.height)));
</script>

<div class="picture" style={`height:${HEIGHT}px`} bind:clientWidth={width} inert>
  {#if scale > 0}
    <div style={`width:${hud.width * scale}px;height:${hud.height * scale}px`}>
      <div class="hud" style={`width:${hud.width}px;height:${hud.height}px;transform:scale(${scale})`}>
        <HudFace {hud} values={SAMPLE_VALUES} live={true} tags={false} />
      </div>
    </div>
  {/if}
</div>

<style>
  .picture {
    display: grid;
    place-items: center;
    overflow: hidden;
  }

  .hud {
    transform-origin: top left;
  }
</style>
