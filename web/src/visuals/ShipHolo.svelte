<svelte:options namespace="svg" />

<script lang="ts" module>
  let nextId = 0;
</script>

<script lang="ts">
  import { HOLO_GREY, HOLO_TINTS, type HoloTone } from "../visuals";

  let {
    src,
    cx,
    cy,
    size,
    tone = "gold",
    onfail = () => {}
  }: {
    src: string;
    cx: number;
    cy: number;
    size: number;
    tone?: HoloTone;
    /** The image could not be loaded: the caller shows its own drawing instead. */
    onfail?: () => void;
  } = $props();

  const id = `ship-holo-${nextId++}`;
  const tint = $derived(HOLO_TINTS[tone]);
  const x = $derived(cx - size / 2);
  const y = $derived(cy - size / 2);
  // FleetYards top views point the nose left; turn them nose up.
  const turn = $derived(`rotate(90 ${cx} ${cy})`);
</script>

<defs>
  <filter id={`${id}-tint`} color-interpolation-filters="sRGB">
    <feColorMatrix type="matrix" values={HOLO_GREY} result="grey" />
    <feFlood style={`flood-color: ${tint.color}`} result="tone" />
    <feComposite in="grey" in2="tone" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" />
  </filter>
  <pattern id={`${id}-scan`} width="3" height="3" patternUnits="userSpaceOnUse">
    <rect width="3" height="1" fill="rgb(0 0 0 / 32%)" />
  </pattern>
  <mask id={`${id}-shape`} style="mask-type: alpha">
    <image href={src} {x} {y} width={size} height={size} transform={turn} preserveAspectRatio="xMidYMid meet" />
  </mask>
</defs>
<image
  class="ship-holo"
  href={src}
  {x}
  {y}
  width={size}
  height={size}
  transform={turn}
  preserveAspectRatio="xMidYMid meet"
  style={`filter: url(#${id}-tint) drop-shadow(0 0 3px color-mix(in srgb, ${tint.color} ${tint.glow}%, transparent))`}
  onerror={onfail}
/>
<rect {x} {y} width={size} height={size} fill={`url(#${id}-scan)`} mask={`url(#${id}-shape)`} pointer-events="none" />

<style>
  .ship-holo {
    transition: filter 0.3s ease;
  }
</style>
