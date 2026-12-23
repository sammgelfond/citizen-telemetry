<script lang="ts">
  import type { ShipSpecs } from "./shipSpecs";
  import { CARD_HEIGHT, CARD_WIDTH, footFace, onFoot, streamCardFace } from "./streamCard";
  import { arcLeft, levelTone, SHIELD_QUADRANTS, shieldArcs, shipImageUrl } from "./visuals";
  import ShipHolo from "./visuals/ShipHolo.svelte";
  import VehicleSilhouette from "./visuals/VehicleSilhouette.svelte";
  import type { ItemNames } from "./weapons";

  /** The card drawn over a stream (the ship, or the player out of it), at its own size (480 × 180): sizes are in pixels, TEXT SIZE does not change it. */
  let {
    values,
    names,
    specs,
    shipImages,
    shipImagesCleared
  }: {
    values: Record<string, unknown>;
    names: ItemNames;
    specs: ShipSpecs | null;
    shipImages: boolean;
    shipImagesCleared: number;
  } = $props();

  const arcs = shieldArcs(SHIELD_QUADRANTS, 12);
  const face = $derived(streamCardFace(values, names, specs));
  const hullTone = $derived(levelTone(face.hull));
  const image = $derived(shipImageUrl(values["vehicle.state.class_name"], shipImages, shipImagesCleared));
  let failedImage = $state<string | null>(null);
  const showImage = $derived(image !== null && failedImage !== image);
  const foot = $derived(onFoot(values) ? footFace(values) : null);
</script>

<div class="stream-card" style={`width:${CARD_WIDTH}px;height:${CARD_HEIGHT}px`}>
  {#if foot}
  <div class="ship">
    <svg viewBox="0 0 300 300" aria-hidden="true">
      <circle cx="150" cy="150" r="138" />
      <circle class={`tone-${foot.health.tone}`} cx="150" cy="150" r="138" pathLength="100" stroke-dasharray={`${foot.health.percent} 100`} transform="rotate(-90 150 150)" />
    </svg>
    <p class="health"><b>{foot.health.text}</b>HEALTH</p>
  </div>
  <div class="flight">
    <strong class="name">{foot.name}</strong>
    <div>
      <p class="speed"><b>{foot.oxygen.text}</b> OXYGEN</p>
      <div class="track"><i class={`tone-${foot.oxygen.tone}`} style={`width:${foot.oxygen.percent}%`}></i></div>
    </div>
    <dl>
      <div><dt>HUNGER</dt><dd class={`tone-${foot.hunger.tone}`}>{foot.hunger.text}</dd></div>
      <div><dt>THIRST</dt><dd class={`tone-${foot.thirst.tone}`}>{foot.thirst.text}</dd></div>
      <div><dt>HEART</dt><dd>{foot.heart}</dd></div>
      <div><dt>BODY</dt><dd class={`tone-${foot.body.tone}`}>{foot.body.text}</dd></div>
    </dl>
  </div>
  {:else}
  <div class="ship">
    {#if showImage && image}
      <!-- A layer of its own: the ring changes with the values, the tinted picture does not. -->
      <svg viewBox="0 0 300 300" aria-hidden="true">
        <ShipHolo src={image} cx={150} cy={150} size={205} tone={hullTone === "caution" || hullTone === "danger" ? hullTone : "bright"} onfail={() => (failedImage = image)} />
      </svg>
      <small>FLEETYARDS.NET</small>
    {:else}
      <div class="outline"><VehicleSilhouette type={values["vehicle.state.type"]} live={false} /></div>
    {/if}
    <svg viewBox="0 0 300 300" aria-hidden="true">
      {#each arcs as arc (arc.index)}
        {@const level = face.shields[arc.index]}
        {@const left = arcLeft(arc, level ?? 0)}
        <circle cx="150" cy="150" r="142" pathLength="360" stroke-dasharray={`${arc.span} 360`} transform={`rotate(${arc.start - 90} 150 150)`} />
        {#if level}
          <circle class={`tone-${levelTone(level)}`} cx="150" cy="150" r="142" pathLength="360" stroke-dasharray={`${left.span} 360`} transform={`rotate(${left.start - 90} 150 150)`} />
        {/if}
      {/each}
    </svg>
  </div>
  <div class="flight">
    <strong class="name">{face.name}</strong>
    <div>
      <p class="speed"><b>{face.speed}</b> M/S</p>
      <div class="track"><i style={`width:${face.speedFill}%`}></i></div>
    </div>
    <dl>
      <div><dt>G-FORCE</dt><dd>{face.g}</dd></div>
      <div><dt>ALTITUDE</dt><dd>{face.altitude}</dd></div>
      <div><dt>HYDRO</dt><dd class={`tone-${levelTone(face.hydrogen)}`}>{face.hydrogenText}</dd></div>
      <div><dt>QUANTUM</dt><dd class={`tone-${levelTone(face.quantum)}`}>{face.quantumText}</dd></div>
    </dl>
  </div>
  {/if}
</div>

<style>
  .stream-card {
    display: flex;
    box-sizing: border-box;
    gap: 16px;
    padding: 12px 18px 12px 12px;
    border: 1px solid var(--edge);
    border-left: 3px solid var(--accent);
    background: color-mix(in srgb, var(--background) 93%, transparent);
    color: var(--text);
    font-family: var(--font-ui);
  }

  .ship {
    position: relative;
    width: 154px;
    height: 154px;
    flex: none;
  }

  .ship > svg,
  .outline {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .outline {
    display: grid;
    place-items: center;
  }

  .outline :global(.orbit),
  .outline :global(.status-light) {
    display: none;
  }

  small {
    position: absolute;
    bottom: 17px;
    width: 100%;
    color: var(--muted);
    font: 7px var(--font-mono);
    text-align: center;
  }

  circle {
    fill: none;
    stroke: var(--edge);
    stroke-width: 9;
  }

  circle.tone-good {
    stroke: var(--signal);
  }

  circle.tone-warn,
  circle.tone-caution {
    stroke: var(--warning);
  }

  circle.tone-bad,
  circle.tone-danger {
    stroke: var(--error);
  }

  .flight {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
    justify-content: space-between;
  }

  .name {
    overflow: hidden;
    color: var(--accent);
    font-size: 19px;
    letter-spacing: 1.5px;
    line-height: 1.2;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
  }

  p,
  dl,
  dd {
    margin: 0;
  }

  .speed {
    color: var(--muted);
    font-size: 17px;
    line-height: 1;
  }

  .speed b {
    color: var(--text);
    font-size: 52px;
    font-variant-numeric: tabular-nums;
  }

  .track {
    height: 6px;
    margin-top: 4px;
    background: var(--edge);
  }

  .track i {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .track i.tone-warn {
    background: var(--warning);
  }

  .track i.tone-bad {
    background: var(--error);
  }

  .health {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    color: var(--muted);
    font-size: 13px;
    letter-spacing: 1px;
    text-align: center;
  }

  .health b {
    color: var(--text);
    font-size: 36px;
    letter-spacing: 0;
    line-height: 1.1;
  }

  dl {
    display: grid;
    grid-template-columns: repeat(4, auto);
    justify-content: space-between;
  }

  dt {
    color: var(--muted);
    font-size: 12px;
    letter-spacing: 0.8px;
  }

  dd {
    font-size: 19px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  dd.tone-good {
    color: var(--signal);
  }

  dd.tone-warn,
  dd.tone-caution {
    color: var(--warning);
  }

  dd.tone-bad,
  dd.tone-danger {
    color: var(--error);
  }
</style>
