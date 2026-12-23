<script lang="ts">
  import { numberValue, percent } from "./dashboard";
  import { arcLeft, levelTone, polarPoint, shieldArcs, shieldFaces, shieldPercent, shieldQuadrants, shipDisplayName, shipImageUrl, SHIELD_QUADRANTS } from "./visuals";
  import { gameName, type ItemNames } from "./weapons";
  import { roleLine, specsFor, specsLine, type ShipSpecs } from "./shipSpecs";
  import ShipHolo from "./visuals/ShipHolo.svelte";
  import { shieldsOff } from "./cardProblems";
  import VehicleSilhouette from "./visuals/VehicleSilhouette.svelte";

  /**
   * SHIP & SHIELDS: the ship as large as the card allows, inside its four shields. The picture takes the
   * colour of the hull (the accent while it is sound). Low cards keep the drawing, wide ones put the text beside it.
   */
  let {
    values,
    live,
    shipImages,
    shipImagesCleared = 0,
    names = {},
    specs = null,
    look = null,
    format
  }: {
    values: Record<string, string | number | boolean | null>;
    live: boolean;
    /** The player allows ship pictures. */
    shipImages: boolean;
    shipImagesCleared?: number;
    /** The game's own ship names, when the PC app has read them. */
    names?: ItemNames;
    specs?: ShipSpecs | null;
    /** "ship": no ring, the ship takes its place. "strip": the name and the bars in one line under the drawing. */
    look?: string | null;
    format: (value: string | number | boolean | null | undefined) => string;
  } = $props();

  // The drawing is 300 × 300; the shields' ring is outside the ship.
  const CENTRE = 150;
  const RING = 139;
  const ship = $derived(look === "ship" ? 290 : 190);
  const arcs = shieldArcs(SHIELD_QUADRANTS, 12);
  // Left and right, the text is wider than it is tall: a little nearer the ship.
  const labels = arcs.map((arc) => polarPoint(CENTRE, CENTRE, arc.index % 2 ? 105 : 115, arc.middle));

  const faces = $derived(shieldQuadrants(shieldFaces(values)));
  const shields = $derived(shieldPercent(values["vehicle.state.shields.level"]));
  const hullValue = $derived(numberValue(values["vehicle.state.health"]));
  // The game sends 0 when it does not say.
  const hull = $derived(hullValue !== null && hullValue > 0 ? percent(hullValue) : null);
  const hullTone = $derived(levelTone(hull));

  const shipClass = $derived(values["vehicle.state.class_name"]);
  const shipName = $derived(values["vehicle.state.name"]);
  const name = $derived(
    gameName(names, shipName)?.name ?? shipDisplayName(shipName) ?? gameName(names, shipClass)?.name ?? shipDisplayName(shipClass) ?? "NO SHIP"
  );
  const maker = $derived(
    [values["vehicle.state.manufacturer"], values["vehicle.state.type"]]
      .filter((part) => part !== undefined && part !== null && part !== "")
      .map((part) => format(part))
      .join(" · ")
  );
  const shipSpecs = $derived(specsFor(specs, shipClass));
  const role = $derived(roleLine(shipSpecs));
  const facts = $derived(specsLine(shipSpecs));

  const image = $derived(shipImageUrl(shipClass, shipImages, shipImagesCleared));
  let failedImage = $state<string | null>(null);
  const showImage = $derived(image !== null && failedImage !== image);

  // NAV turns the shields off: an empty ring is then no alarm.
  const off = $derived(look === "strip" && shieldsOff(values));
  const toneOf = (level: number | null) => (off && level === 0 ? "none" : levelTone(level));

  const text = (value: number | null) => (value === null ? "—" : `${Math.round(value)}%`);
</script>

{#snippet bar(label: string, level: number | null)}
  <div class="bar">
    <span>{label}</span>
    <div class="track"><i class={`tone-${levelTone(level)}`} style={`width:${level ?? 0}%`}></i></div>
    <b class={`tone-${toneOf(level)}`}>{text(level)}</b>
  </div>
{/snippet}

<div class="ship-shields">
  <div class="layout" class:strip={look === "strip"}>
    <div class="stage">
      <div class="drawing" role="img" aria-label={`${name}, shields ${text(shields)}, hull ${text(hull)}`}>
        {#if showImage && image}
          <!-- A layer of its own: the ring changes with the values, the tinted picture does not. -->
          <svg class="picture" viewBox="0 0 300 300" aria-hidden="true">
            <ShipHolo
              src={image}
              cx={CENTRE}
              cy={CENTRE}
              size={ship}
              tone={hullTone === "caution" || hullTone === "danger" ? hullTone : "bright"}
              onfail={() => (failedImage = image)}
            />
          </svg>
        {:else}
          <div class="outline" class:alone={look === "ship"}><VehicleSilhouette type={values["vehicle.state.type"]} {live} /></div>
        {/if}
        {#if look !== "ship"}
        <svg viewBox="0 0 300 300" aria-hidden="true">
          {#each arcs as arc (arc.index)}
            {@const level = faces[arc.index]}
            {@const left = arcLeft(arc, level ?? 0)}
            <circle class="back" class:missing={level === null} cx={CENTRE} cy={CENTRE} r={RING} pathLength="360" stroke-dasharray={`${arc.span} 360`} transform={`rotate(${arc.start - 90} ${CENTRE} ${CENTRE})`} />
            {#if level}
              <circle class={`tone-${levelTone(level)}`} cx={CENTRE} cy={CENTRE} r={RING} pathLength="360" stroke-dasharray={`${left.span} 360`} transform={`rotate(${left.start - 90} ${CENTRE} ${CENTRE})`} />
            {/if}
            <text class={`tone-${toneOf(level)}`} x={labels[arc.index].x} y={labels[arc.index].y + 6}>{text(level)}</text>
          {/each}
        </svg>
        {/if}
      </div>
    </div>
    <div class="identity">
      <strong title={name}>{name}</strong>
      {#if maker}<span class="more">{maker}</span>{/if}
      {#if role}<span class="most" title={role}>{role}</span>{/if}
      {#if facts}<span class="most" title={`${facts} · from the game's files (the ship as sold)`}>{facts}</span>{/if}
      {@render bar("SHIELDS", shields)}
      {@render bar("HULL", hull)}
    </div>
  </div>
  {#if showImage}<small class="credit">FLEETYARDS.NET</small>{/if}
</div>

<style>
  .ship-shields {
    position: relative;
    height: 100%;
    min-height: 0;
    container: ship-shields / size;
  }

  .layout {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: 8px;
  }

  .stage {
    display: grid;
    min-width: 0;
    min-height: 0;
    flex: 1;
    place-items: center;
    container-type: size;
  }

  .drawing {
    position: relative;
    width: min(100cqw, 100cqh);
    aspect-ratio: 1;
  }

  .drawing > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .drawing > .picture {
    will-change: transform;
  }

  .outline {
    position: absolute;
    inset: 22%;
    display: grid;
    place-items: center;
  }

  .outline.alone {
    inset: 4%;
  }

  .outline :global(.vehicle-silhouette) {
    width: 100%;
  }

  .outline :global(.orbit),
  .outline :global(.status-light) {
    display: none;
  }

  circle {
    fill: none;
    stroke-width: 11;
  }

  .back {
    stroke: color-mix(in srgb, var(--panel-deep) 40%, var(--edge));
  }

  .back.missing {
    stroke: var(--edge);
    stroke-width: 2;
  }

  circle.tone-good {
    stroke: var(--signal);
  }

  circle.tone-caution {
    stroke: var(--warning);
  }

  circle.tone-danger {
    stroke: var(--error);
  }

  /* Readable over the ship. */
  text {
    fill: var(--text);
    stroke: var(--panel);
    stroke-width: 4px;
    stroke-linejoin: round;
    paint-order: stroke;
    font: 700 17px var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-anchor: middle;
  }

  text.tone-caution {
    fill: var(--warning);
  }

  text.tone-danger {
    fill: var(--error);
  }

  text.tone-none {
    fill: var(--muted);
  }

  .identity {
    display: grid;
    min-width: 0;
    flex: none;
    gap: 5px;
    text-align: center;
  }

  .identity > strong {
    overflow: hidden;
    color: var(--text);
    font: var(--display-weight) 1.45rem/1.1 var(--font-display);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .identity > span {
    overflow: hidden;
    color: var(--muted);
    font: 500 0.64rem var(--font-mono);
    letter-spacing: 0.04em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bar {
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr) 2.6rem;
    align-items: center;
    gap: 8px;
    text-align: left;
  }

  .bar > span {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .bar > b {
    color: var(--text);
    font: 700 0.72rem var(--font-mono);
    text-align: right;
  }

  .track {
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--panel-deep) 40%, var(--edge));
  }

  .track i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--signal);
  }

  .track i.tone-caution {
    background: var(--warning);
  }

  .track i.tone-danger {
    background: var(--error);
  }

  .bar > b.tone-caution {
    color: var(--warning);
  }

  .bar > b.tone-danger {
    color: var(--error);
  }

  /* One line under the drawing: the name over its maker, then the two bars. */
  .strip {
    gap: 6px;
  }

  .strip .identity {
    grid-template-columns: minmax(0, auto) minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    gap: 1px 20px;
    padding-top: 8px;
    border-top: 1px solid var(--edge);
    text-align: left;
  }

  .strip .identity > :is(strong, .more) {
    grid-column: 1;
  }

  .strip .most {
    display: none;
  }

  .strip .bar {
    grid-template-columns: auto minmax(0, 1fr) 3.4rem;
    grid-row: 1 / span 2;
  }

  /* Their columns are said: left to the grid, the bars took the name's. */
  .strip .bar:nth-last-child(2) {
    grid-column: 2;
  }

  .strip .bar:last-child {
    grid-column: 3;
  }

  .strip .bar > b {
    font: 700 1.15rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .strip .track {
    height: 8px;
  }

  @container ship-shields (max-width: 520px) {
    .strip .identity {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .strip .identity > :is(strong, .more) {
      grid-column: 1 / -1;
    }

    .strip .bar {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-row: 3;
    }

    .strip .bar:nth-last-child(2) {
      grid-column: 1;
    }

    .strip .bar:last-child {
      grid-column: 2;
    }

    .strip .bar .track {
      grid-column: 1 / -1;
      grid-row: 2;
    }
  }

  .credit {
    position: absolute;
    top: 0;
    right: 0;
    color: color-mix(in srgb, var(--background) 24%, var(--muted));
    font: 0.44rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  /* Less room: first the specs go, then the maker, then the bars. */
  @container ship-shields (max-height: 420px) {
    .most {
      display: none;
    }
  }

  @container ship-shields (max-height: 320px) {
    .more {
      display: none;
    }

    .identity > strong {
      font-size: 1.1rem;
    }
  }

  @container ship-shields (max-height: 230px) {
    .bar {
      display: none;
    }
  }

  /* Wide: the text goes beside the drawing, with room for everything again. */
  @container ship-shields (min-aspect-ratio: 7/5) and (min-width: 380px) {
    .layout:not(.strip) {
      flex-direction: row;
      align-items: center;
      gap: 18px;
    }

    .layout:not(.strip) .stage {
      height: 100%;
    }

    .layout:not(.strip) .identity {
      flex: 0 1 44%;
      gap: 7px;
      text-align: left;
    }

    .identity > strong {
      font-size: 1.45rem;
    }

    .more,
    .layout:not(.strip) .most {
      display: block;
    }

    .bar {
      display: grid;
    }
  }
</style>
