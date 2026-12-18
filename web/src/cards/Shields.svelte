<script lang="ts">
  import ShieldDiagram from "../visuals/ShieldDiagram.svelte";
  import { shieldFaces, shieldPercent, shipImageUrl } from "../visuals";

  /**
   * The SHIELD QUADRANTS drawing for cockpit "card" widgets: the same diagram and data as the
   * DASHBOARD tab (which draws it inline in App.svelte). It only shows.
   */
  let {
    values,
    shipImages,
    shipImagesCleared
  }: {
    values: Record<string, unknown>;
    shipImages: boolean;
    shipImagesCleared: number;
  } = $props();

  const level = $derived(shieldPercent(values["vehicle.state.shields.level"]));
</script>

<div class="shield-graphic" role="img" aria-label={`Shields ${level === null ? "unknown" : `${Math.round(level)} percent`}`}>
  <ShieldDiagram
    faces={shieldFaces(values)}
    {level}
    hull={shieldPercent(values["vehicle.state.health"])}
    shipImage={shipImageUrl(values["vehicle.state.class_name"], shipImages, shipImagesCleared)}
  />
</div>
