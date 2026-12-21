<script lang="ts">
  import { beltDots, bodyPoint, draw, gatePoint, groups, kept, labels, MAP, MOST_ZOOM, moonOrbit, moonPoint, orbitHeight, SHAPES, shrunk, skyDots, stationSize, stopPoint, SYSTEMS, systemsShown, WHOLE, zoomed, type Pin, type PlaceKind, type Traveller, type View } from "./partyMap";
  import { hasLook, look, ROCK, stationLook } from "./worlds";

  /** WHERE EVERYONE IS: the party on a drawn map of the system, then in words. */
  let {
    people,
    kinds = {},
    busy = false,
    onposition
  }: {
    people: Traveller[];
    kinds?: Record<string, PlaceKind>;
    busy?: boolean;
    /** MY POSITION: takes what `/showlocation` copied. */
    onposition: () => void;
  } = $props();

  /** Picked by the player; else the system they are in. */
  let picked = $state<string | null>(null);
  const id = $props.id();

  const shown = $derived(systemsShown(people));
  const name = $derived(shown.find((one) => one.name === picked)?.name ?? shown[0]?.name ?? null);
  const system = $derived(SYSTEMS.find((one) => one.name === name) ?? null);
  const drawn = $derived(system ? draw(system.name, people) : null);
  const list = $derived(groups(people, kinds));

  let view = $state.raw<View>(WHOLE);
  let svg = $state<SVGSVGElement | null>(null);
  let held = $state.raw<{ x: number; y: number; view: View } | null>(null);
  const STEP = 1.5;
  const box = $derived(`${view.x - MAP.width / view.zoom / 2} ${view.y - MAP.height / view.zoom / 2} ${MAP.width / view.zoom} ${MAP.height / view.zoom}`);
  const zoom = $derived(view.zoom);
  const small = $derived(shrunk(zoom));
  /** Drawn around 0 0, there. */
  const at = ({ x, y }: { x: number; y: number }) => `translate(${x} ${y}) scale(${small})`;
  const names = $derived(system && drawn ? labels(system, zoom, drawn) : []);
  const stops = $derived(system ? system.stops.filter((stop) => !stop.small || zoom >= stop.zoom) : []);
  const sky = $derived(system ? skyDots(system) : null);
  const belts = $derived(system ? system.belts.map((belt) => ({ belt, rocks: beltDots(belt) })) : []);

  // Another system: from the whole map again.
  $effect(() => {
    void name;
    view = WHOLE;
  });

  const close = $derived(zoom >= SHAPES);
  const half = $derived(stationSize(zoom));

  /** The planets and stations as the game shows them, by name; a plain colour until they are read, or without the game. */
  let looks = $state.raw<Record<string, string>>({});
  $effect(() => {
    if (!system) return;
    let gone = false;
    const show = async (one: string, size: number, light = { x: 0, y: 0 }) => {
      const picture = hasLook(one) ? await look(one, size, light) : null;
      if (picture && !gone) looks = { ...looks, [one]: picture };
    };
    for (const body of system.bodies) {
      const { x, y } = bodyPoint(body);
      void show(body.name, 256, { x: MAP.x - x, y: MAP.y - y });
      for (const moon of body.moons) void show(moon.name, 64);
    }
    // The stations' shapes only show closer.
    if (close) for (const one of new Set(system.stops.map((stop) => stationLook(stop.name)))) void show(one, 128);
    return () => (gone = true);
  });
  const toStar = ({ x, y }: { x: number; y: number }) => `rotate(${(Math.atan2(MAP.y - y, MAP.x - x) * 180) / Math.PI + 180})`;

  function wheel(event: WheelEvent) {
    const next = event.deltaY < 0 ? STEP : 1 / STEP;
    // Nothing left to zoom out of: the page scrolls.
    if (!svg || !event.deltaY || (next < 1 && view.zoom === 1)) return;
    event.preventDefault();
    const matrix = svg.getScreenCTM();
    if (matrix) view = zoomed(view, next, new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()));
  }

  function hold(event: PointerEvent) {
    if (event.button !== 0 || view.zoom === 1) return;
    svg?.setPointerCapture(event.pointerId);
    held = { x: event.clientX, y: event.clientY, view };
  }

  function drag(event: PointerEvent) {
    const scale = held && svg?.getScreenCTM()?.a;
    if (held && scale) view = kept({ ...held.view, x: held.view.x - (event.clientX - held.x) / scale, y: held.view.y - (event.clientY - held.y) / scale });
  }
</script>

{#snippet pinned(pin: Pin)}
  <g class="pin" class:old={pin.old} class:you={pin.you} transform={at(pin)}>
    <title>{pin.name}</title>
    <circle r="9.5" style:fill={pin.colour} />
    <text y="3.6">{[...pin.name][0]?.toUpperCase()}</text>
  </g>
{/snippet}

{#snippet sign(kind: PlaceKind)}
  {@const words = { ground: "On the ground", station: "In a station", space: "In space" }[kind]}
  <svg class="sign" viewBox="0 0 14 14" role="img" aria-label={words}>
    <title>{words}</title>
    {#if kind === "ground"}<path d="M1 11.5h12M3.5 11.5V7L7 4l3.5 3v4.5M6 11.5V9h2v2.5" />
    {:else if kind === "station"}<path d="M1 5h3v4H1ZM10 5h3v4h-3ZM4 7h1M9 7h1" /><circle cx="7" cy="7" r="2" />
    {:else}<path d="M7 1.5 8.2 5.8 12.5 7 8.2 8.2 7 12.5 5.8 8.2 1.5 7 5.8 5.8Z" />{/if}
  </svg>
{/snippet}

<article class="card">
  <div class="card-header">
    <h2>WHERE EVERYONE IS</h2>
    {#if shown.length > 1}
      <div class="systems" role="group" aria-label="System">
        {#each shown as one (one.name)}
          <button aria-pressed={one.name === name} onclick={() => (picked = one.name)}>{one.name.toUpperCase()} {one.count}</button>
        {/each}
      </div>
    {/if}
    <span class="hint">PLACES, NOT TO SCALE</span>
  </div>
  <div class="inside">
    {#if system && drawn}
      <div class="map">
      <svg bind:this={svg} viewBox={box} class:near={view.zoom > 1} class:held={held !== null} onwheel={wheel} onpointerdown={hold} onpointermove={drag} onpointerup={() => (held = null)} onpointercancel={() => (held = null)} role="img" aria-label={`Map of ${system.name}: the list below says where everyone is`}>
        <defs>
          <!-- Lit from the left: turned towards the star. -->
          <radialGradient id={`${id}-lit`} cx="22%" cy="50%" r="80%">
            <stop offset="0" stop-color="#fff" stop-opacity="0.42" />
            <stop offset="0.35" stop-color="#fff" stop-opacity="0" />
            <stop offset="0.6" stop-color="#000" stop-opacity="0.25" />
            <stop offset="1" stop-color="#000" stop-opacity="0.85" />
          </radialGradient>
          <radialGradient id={`${id}-sun`}>
            <stop offset="0" stop-color="#fff" />
            <stop offset="0.16" stop-color={system.star} />
            <stop offset="0.24" stop-color={system.star} stop-opacity="0.42" />
            <stop offset="0.5" stop-color={system.star} stop-opacity="0.12" />
            <stop offset="1" stop-color={system.star} stop-opacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-sky`}>
            <stop offset="0" stop-color={system.sky} stop-opacity="0.5" />
            <stop offset="0.55" stop-color={system.sky} stop-opacity="0.2" />
            <stop offset="1" stop-color={system.sky} stop-opacity="0" />
          </radialGradient>
          <marker id={`${id}-tip`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="tip" d="M0 0 8 4 0 8Z" /></marker>
        </defs>
        <ellipse cx="170" cy="150" rx="260" ry="170" fill={`url(#${id}-sky)`} />
        <ellipse cx="380" cy="310" rx="220" ry="150" fill={`url(#${id}-sky)`} />
        {#if sky}
          <path class="dots faint" d={sky.faint} />
          <path class="dots bright" d={sky.bright} />
        {/if}
        <ellipse class="dial" cx={MAP.x} cy={MAP.y} rx="248" ry={orbitHeight(248)} pathLength="360" />
        <ellipse class="dial long" cx={MAP.x} cy={MAP.y} rx="248" ry={orbitHeight(248)} pathLength="360" />
        {#each belts as { belt, rocks } (belt.name)}
          <g style:color={belt.colour}>
            <ellipse class="haze" cx={MAP.x} cy={MAP.y} rx={belt.orbit} ry={orbitHeight(belt.orbit)} />
            <path class="dots rock" d={rocks.small} />
            <path class="dots rock big" d={rocks.big} />
          </g>
        {/each}
        {#each system.bodies as body (body.name)}
          <ellipse class="orbit" cx={MAP.x} cy={MAP.y} rx={body.orbit} ry={orbitHeight(body.orbit)} />
        {/each}
        <circle cx={MAP.x} cy={MAP.y} r="62" fill={`url(#${id}-sun)`} />
        {#each system.bodies as body (body.name)}
          {@const { x, y } = bodyPoint(body)}
          {@const r = body.radius}
          {#if body.moons.length}<circle class="ring" cx={x} cy={y} r={moonOrbit(body)} />{/if}
          <g transform={`translate(${x} ${y})`}>
            {#if body.air}
              <circle r={r + 3.5} fill={body.air} opacity="0.12" />
              <circle r={r + 1.4} fill={body.air} opacity="0.4" />
            {/if}
            {#if looks[body.name]}
              {@const half = body.name === ROCK ? r * 1.5 : r}
              <image href={looks[body.name]} x={-half} y={-half} width={2 * half} height={2 * half} />
            {:else}
              <circle {r} fill={body.colour} />
            {/if}
            {#if body.gas && !looks[body.name]}
              {#each [-0.62, -0.28, 0.12, 0.5] as band, index (band)}
                {@const half = r * Math.sqrt(1 - band * band)}
                <path class="band" class:pale={index % 2 === 0} d={`M${-half} ${band * r}Q0 ${band * r + r * 0.16} ${half} ${band * r}`} stroke-width={r * (index % 2 ? 0.2 : 0.13)} />
              {/each}
            {/if}
            {#if body.name !== ROCK || !looks[body.name]}<circle {r} fill={`url(#${id}-lit)`} transform={toStar({ x, y })} />{/if}
          </g>
          {#each body.moons as moon (moon.name)}
            {@const spot = moonPoint(body, moon)}
            <g transform={`translate(${spot.x} ${spot.y})`}>
              <title>{moon.name}</title>
              <circle class="moon" r="3" />
              {#if looks[moon.name]}<image href={looks[moon.name]} x="-3" y="-3" width="6" height="6" /><circle r="3" fill={`url(#${id}-lit)`} transform={toStar(spot)} />{/if}
            </g>
          {/each}
        {/each}
        {#each stops as stop (stop.name)}
          {@const picture = close ? looks[stationLook(stop.name)] : undefined}
          {@const spot = stopPoint(system, stop)}
          <g class="stop" transform={picture ? `translate(${spot.x} ${spot.y})` : at(spot)}>
            <title>{stop.name}</title>
            {#if picture}<image href={picture} x={-half} y={-half} width={2 * half} height={2 * half} />{:else}
            {#if stop.small}<path d="M-2.6-2.6h5.2v5.2h-5.2Z" />{:else}<path d="M-5.5-1.6h3v3.2h-3ZM2.5-1.6h3v3.2h-3ZM-2.5 0h5" /><circle r="2" />{/if}
            {/if}
          </g>
        {/each}
        {#each system.gates as gate (gate.name)}
          <g class="gate" transform={at(gatePoint(gate))}>
            <title>{gate.name}</title>
            <path d="M0-6.5 6.5 0 0 6.5-6.5 0Z" /><circle r="1.8" />
          </g>
        {/each}
        {#each drawn.hops as hop (hop.pin.id)}
          <path class="hop" d={hop.path} marker-end={`url(#${id}-tip)`} />
        {/each}
        {#each names as name (name.key)}
          <text class={name.kind} x={name.x} y={name.y} font-size={name.size} stroke-width={3 * small} text-anchor={name.anchor}>{name.text}</text>
        {/each}
        {#each drawn.clusters as cluster (cluster.key)}
          {#each cluster.pins as pin (pin.id)}{@render pinned(pin)}{/each}
          {#if cluster.more}
            <g class="pin more" transform={at(cluster.more)}><circle r="9.5" /><text y="3.4">+{cluster.more.count}</text></g>
          {/if}
        {/each}
        {#each drawn.hops as hop (hop.pin.id)}{@render pinned(hop.pin)}{/each}
      </svg>
      <div class="zoom" role="group" aria-label="Zoom">
        <button aria-label="Zoom in" title="Zoom in (mouse wheel)" disabled={view.zoom >= MOST_ZOOM} onclick={() => (view = zoomed(view, STEP))}>+</button>
        <button aria-label="Zoom out" title="Zoom out (mouse wheel)" disabled={view.zoom === 1} onclick={() => (view = zoomed(view, 1 / STEP))}>−</button>
        {#if view.zoom > 1}<button onclick={() => (view = WHOLE)}>ALL</button>{/if}
      </div>
      </div>
    {:else}
      <p class="none">The map shows once somebody says where they are.</p>
    {/if}
    <div class="position">
      <button class="button" disabled={busy} onclick={onposition}>MY POSITION</button>
      <small>Type <b>/showlocation</b> in the game's chat, then press. Gone at your next jump or place.</small>
    </div>
    <div class="groups">
      {#each list as group (group.title)}
        <section>
          <h3>{group.title}</h3>
          {#each group.people as { person, where, left, kind } (person.id)}
            <p class:old={person.old} title={where}><i style:background={person.colour}></i><b>{person.name}</b>{#if kind}{@render sign(kind)}{/if}<span>{where}</span>{#if left}<em>{left}</em>{/if}{#if person.team}<strong style:--team={person.colour}>{person.team}</strong>{/if}</p>
          {/each}
        </section>
      {/each}
    </div>
  </div>
</article>

<style>
  .hint {
    margin-left: auto;
    color: var(--muted);
    font: 600 0.52rem var(--font-mono);
    letter-spacing: 0.06em;
    white-space: nowrap;
  }

  .card-header {
    min-height: 32px;
    padding: 0 9px;
  }

  .card-header h2 {
    flex: 0 1 auto;
  }

  .systems {
    display: flex;
    gap: 4px;
  }

  .systems button {
    padding: 3px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font: 600 0.56rem var(--font-mono);
  }

  .systems button[aria-pressed="true"] {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  .inside {
    padding: 6px 12px 12px;
  }

  /* A window on space: dark in every theme. */
  .map {
    --space: #07090d;
    --name: var(--text);
    --quiet: var(--muted);
    --brass: var(--accent);
    --bright: var(--accent-bright);
    --jump: var(--ink-night);
    position: relative;
    margin-bottom: 9px;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: var(--space);
    box-shadow: inset 0 0 0 3px var(--space), inset 0 0 0 4px color-mix(in srgb, var(--accent) 22%, transparent);
  }

  :global(:root[data-app-scheme="light"]) .map {
    --name: #f1eee6;
    --quiet: #a9a79f;
    --brass: color-mix(in srgb, var(--accent) 45%, #fff);
    --bright: #fff;
    --jump: #a9c4ff;
  }

  .map svg {
    display: block;
    width: 100%;
    max-height: 460px;
  }

  svg.near {
    cursor: grab;
    touch-action: none;
  }

  svg.held {
    cursor: grabbing;
  }

  .orbit,
  .ring,
  circle.moon,
  .dots,
  .stop :is(path, circle),
  .gate path,
  .hop {
    vector-effect: non-scaling-stroke;
  }

  .zoom {
    position: absolute;
    top: 9px;
    right: 9px;
    display: grid;
    gap: 4px;
  }

  .zoom button {
    min-width: 26px;
    height: 26px;
    padding: 0 5px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: color-mix(in srgb, var(--space) 80%, var(--brass));
    color: var(--bright);
    cursor: pointer;
    font: 700 0.8rem var(--font-mono);
  }

  .zoom button:last-child:nth-child(3) {
    font-size: 0.56rem;
  }

  .zoom button:disabled {
    color: var(--quiet);
    cursor: default;
    opacity: 0.5;
  }

  .dots {
    fill: none;
    stroke: #fff;
    stroke-linecap: round;
  }

  .faint {
    opacity: 0.38;
    stroke-width: 0.9;
  }

  .bright {
    opacity: 0.8;
    stroke-width: 1.7;
  }

  .rock {
    opacity: 0.6;
    stroke: currentColor;
    stroke-width: 1.2;
  }

  .rock.big {
    opacity: 0.85;
    stroke-width: 2.3;
  }

  .haze {
    fill: none;
    opacity: 0.09;
    stroke: currentColor;
    stroke-width: 15;
  }

  /* Its edge, marked every 5 degrees. */
  .dial {
    fill: none;
    opacity: 0.35;
    stroke: var(--brass);
    stroke-dasharray: 0.35 4.65;
    stroke-width: 3;
  }

  .dial.long {
    opacity: 0.7;
    stroke-dasharray: 0.5 29.5;
    stroke-width: 7;
  }

  .orbit {
    fill: none;
    stroke: color-mix(in srgb, var(--brass) 34%, transparent);
  }

  .ring {
    fill: none;
    stroke: color-mix(in srgb, var(--brass) 28%, transparent);
    stroke-dasharray: 2 3;
  }

  .band {
    fill: none;
    stroke: rgb(0 0 0 / 20%);
  }

  .band.pale {
    stroke: rgb(255 255 255 / 24%);
  }

  circle.moon {
    fill: #b9b3a6;
    stroke: var(--space);
    stroke-width: 0.8;
  }

  g.stop {
    fill: var(--space);
    stroke: var(--quiet);
    stroke-width: 1.1;
  }

  .gate path {
    fill: color-mix(in srgb, var(--brass) 25%, var(--space));
    stroke: var(--brass);
    stroke-width: 1.3;
  }

  .gate circle {
    fill: var(--bright);
  }

  /* Readable over the orbits. */
  text {
    fill: var(--quiet);
    stroke: var(--space);
    stroke-linejoin: round;
    paint-order: stroke;
    font-family: var(--font-mono);
    font-weight: 600;
  }

  .planet {
    fill: var(--bright);
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .star,
  .belt {
    letter-spacing: 0.1em;
  }

  .belt {
    opacity: 0.85;
  }

  text.gate {
    fill: var(--brass);
  }

  text.stop,
  text.moon {
    fill: color-mix(in srgb, var(--name) 72%, var(--space));
  }

  .spot {
    fill: var(--name);
  }

  .hop {
    fill: none;
    stroke: var(--jump);
    stroke-dasharray: 5 4;
    stroke-width: 1.6;
  }

  .tip,
  .left {
    fill: var(--jump);
  }

  .pin circle {
    stroke: var(--space);
    stroke-width: 2;
  }

  .pin.you circle {
    stroke: var(--bright);
  }

  /* On the member's own colour, always a light one. */
  .pin text {
    fill: #15140f;
    stroke: none;
    font-size: 10.5px;
    font-weight: 800;
    text-anchor: middle;
  }

  .pin.more circle {
    fill: color-mix(in srgb, var(--space) 75%, var(--brass));
    stroke: var(--quiet);
  }

  .pin.more text {
    fill: var(--name);
    font-size: 9px;
  }

  .old {
    opacity: 0.45;
  }

  .none {
    margin: 0;
    padding: 30px 10px;
    color: var(--muted);
    font-size: 0.82rem;
    text-align: center;
  }

  .position {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 0 9px;
  }

  .position .button {
    flex: none;
  }

  .position small {
    color: var(--muted);
    font-size: 0.72rem;
    line-height: 1.35;
  }

  .position b {
    color: var(--text);
    font-family: var(--font-mono);
    font-weight: 600;
  }

  .groups {
    display: grid;
    gap: 9px 18px;
    padding-top: 9px;
    border-top: 1px solid var(--edge-soft);
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  }

  h3 {
    margin: 0 0 3px;
    color: var(--muted);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .groups p {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 7px;
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.55;
    white-space: nowrap;
  }

  .groups i {
    width: 9px;
    height: 9px;
    flex: none;
    border-radius: 50%;
  }

  .sign {
    width: 14px;
    height: 14px;
    flex: none;
    fill: none;
    stroke: var(--accent);
    stroke-linejoin: round;
    stroke-width: 1.2;
  }

  .groups b {
    flex: none;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .groups em {
    flex: none;
    color: var(--ink-night);
    font: 600 0.68rem var(--font-mono);
  }

  .groups strong {
    flex: none;
    margin-left: auto;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--team) 50%, var(--edge));
    border-radius: calc(3px * var(--round));
    color: color-mix(in srgb, var(--team) var(--team-ink, 55%), var(--text));
    font: 700 0.54rem/1.6 var(--font-mono);
    text-transform: uppercase;
  }

  .groups span {
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
  }
</style>
