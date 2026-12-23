<script lang="ts">
  import type { Snippet } from "svelte";
  import { mapStyle } from "./mapStyle";
  import { beltDots, bodyPoint, bodyRadius, distanceNotes, distanceText, draw, GATE, gatePoint, kept, labels, MAP, MOONS_FLAT, MOST_ZOOM, moonOrbit, moonPoint, moonRadius, nearView, NOTE, onPlane, orbitShape, orbitTrail, placeAt, placesOf, RING, SHAPES, shrunk, skyDots, stationSize, stopPoint, WHOLE, zoomed, type Body, type Box, type Pin, type StarSystem, type Traveller, type View } from "./partyMap";
  import { SKY, skyPicture } from "./sky";
  import type { MissionMark } from "./whereabouts";
  import { BALL, hasLook, look, ROCK, stationLook, type Ball } from "./worlds";

  /**
   * A star system, drawn, with people in it: SOCIAL's map, and the MAP card of the DASHBOARD, the cockpit and the HUDs.
   * In one of two styles (SETTINGS): the night sky in the theme's colours, or as the game's own star map.
   */
  let {
    system,
    people,
    fill = false,
    near = false,
    moves = false,
    letters = false,
    missions = [],
    foot = null,
    corner,
    label
  }: {
    system: StarSystem;
    people: Traveller[];
    /** As large as its parent, whatever its shape; else as wide as it, in the map's own shape. */
    fill?: boolean;
    /** Around the player, instead of the whole system. */
    near?: boolean;
    /** The player can zoom (the mouse wheel too), drag, and click a place for its distance. */
    moves?: boolean;
    /** The first letter of each name on its pin: in SOCIAL only. */
    letters?: boolean;
    /** Marked at their planet. */
    missions?: MissionMark[];
    /** What is written over the map's lower left corner, in pixels: names keep out of it. */
    foot?: { width: number; height: number } | null;
    /** In the upper left corner. */
    corner?: Snippet;
    label: string;
  } = $props();

  const id = $props.id();
  const game = $derived($mapStyle === "starmap");
  const drawn = $derived(draw(system.name, people));
  const pins = $derived([...drawn.clusters.flatMap((cluster) => cluster.pins), ...drawn.hops.map((hop) => hop.pin)]);
  const me = $derived(pins.find((pin) => pin.you));

  // Where it opens; the player's own moves hold until they are somewhere else.
  const home = $derived(near && me ? nearView(me) : WHOLE);
  const homeKey = $derived(`${system.name} ${home.x.toFixed()} ${home.y.toFixed()} ${home.zoom}`);
  let moved = $state.raw<{ key: string; view: View } | null>(null);
  const view = $derived(moved?.key === homeKey ? moved.view : home);
  const show = (next: View) => (moved = { key: homeKey, view: next });

  let width = $state(0);
  let height = $state(0);
  /** What is seen, in the map's units: more than the map in a card of another shape. */
  const seen = $derived.by(() => {
    const [wide, high] = [MAP.width / view.zoom, MAP.height / view.zoom];
    if (!fill || !width || !height) return { width: wide, height: high };
    return width / height > wide / high ? { width: (high * width) / height, height: high } : { width: wide, height: (wide * height) / width };
  });
  const box = $derived(`${view.x - seen.width / 2} ${view.y - seen.height / 2} ${seen.width} ${seen.height}`);
  /** Pixels for one unit. */
  const pixels = $derived(width ? width / seen.width : 1.5);

  const zoom = $derived(view.zoom);
  /** Names and marks get smaller than the map as it grows, but stay readable in a small card. */
  const small = $derived(Math.max(shrunk(zoom), Math.min(2.3, 0.95 / pixels)));
  /** The same for the pins, gates and flags: in a small card they stay smaller than the names. */
  const mark = $derived(Math.max(shrunk(zoom), Math.min(1.7, 0.72 / pixels)));
  const at = ({ x, y }: { x: number; y: number }) => `translate(${x} ${y}) scale(${mark})`;
  const places = $derived(placesOf(system, zoom, mark));

  /** The planets and moons with a mission: one mark each, whatever their number. */
  const marks = $derived.by(() => {
    const here = missions.filter((one) => one.system === system.name);
    return [...new Set(here.map((one) => one.key))].flatMap((key) => {
      const place = places.find((one) => one.key === key);
      const all = here.filter((one) => one.key === key);
      if (!place) return [];
      // Planted on its edge, on the side without anybody, or beside the people there.
      const there = drawn.clusters.find((one) => one.key === key)?.pins ?? [];
      const [out, y] = [place.radius * 0.62, place.y - place.radius * 0.78 + 1];
      const free = [place.x + out, place.x - out - 13 * mark].find((x) => [...pins, ...system.gates.map(gatePoint)].every((pin) => pin.x + 9 * mark < x || pin.x - 9 * mark > x + 13 * mark || pin.y - 9 * mark > y || pin.y + 9 * mark < y - 16 * mark));
      const x = free ?? Math.max(place.x + out, ...there.map((pin) => pin.x + 9 * mark));
      return [{ key, x, y: free === undefined && there.length ? there[0].y + 4 * mark : y, tracked: all.some((one) => one.tracked), titles: all.map((one) => one.title) }];
    });
  });

  let cornerWidth = $state(0);
  let cornerHeight = $state(0);
  let zoomWidth = $state(0);
  let zoomHeight = $state(0);
  const edges = $derived<Box>([view.x - seen.width / 2, view.y - seen.height / 2, view.x + seen.width / 2, view.y + seen.height / 2]);
  const covered = $derived.by(() => {
    const [left, top, right, bottom] = edges;
    const found: Box[] = marks.map(({ x, y }) => [x - 2 * mark, y - 17 * mark, x + 14 * mark, y + mark]);
    if (foot?.width) found.push([left, bottom - (foot.height + 10) / pixels, left + (foot.width + 12) / pixels, bottom]);
    if (zoomWidth && zoomHeight) found.push([right - (zoomWidth + 12) / pixels, top, right, top + (zoomHeight + 12) / pixels]);
    if (cornerWidth && cornerHeight) found.push([left, top, left + (cornerWidth + 12) / pixels, top + (cornerHeight + 12) / pixels]);
    return found;
  });
  const mine = $derived(people.find((one) => one.you));
  /** Under the planets' names, where there is room for a second line. */
  const notes = $derived(pixels >= 0.95 && width >= 300 ? distanceNotes(system, mine, game) : {});
  const names = $derived(labels(system, zoom, drawn, small, edges, covered, { notes, game, mark, few: pixels < 0.75 || width < 180 }));
  /** The place the player is at: a ring around it on the game's map. */
  const here = $derived.by(() => {
    const own = drawn.clusters.find((one) => one.pins.some((pin) => pin.you));
    return own && places.find((one) => one.key === own.key);
  });

  /** The place asked about. */
  let asked = $state.raw<{ system: string; key: string } | null>(null);
  const chosen = $derived(moves && asked?.system === system.name ? placesOf(system, zoom, mark, true).find((one) => one.key === asked?.key) : undefined);
  const ring = $derived(chosen ? chosen.radius + (chosen.body ? 4 : 5) * mark : 0);
  /** From the player to it, between their two marks. */
  const line = $derived.by(() => {
    if (!chosen || !me || mine?.to !== null) return null;
    const far = Math.hypot(chosen.x - me.x, chosen.y - me.y);
    const [from, to] = [(11 * mark) / far, 1 - ring / far];
    const at = (part: number) => `${me.x + (chosen.x - me.x) * part} ${me.y + (chosen.y - me.y) * part}`;
    return to > from ? `M${at(from)}L${at(to)}` : null;
  });
  const stops = $derived(system.stops.filter((stop) => !stop.small || zoom >= stop.zoom));
  const sky = $derived(skyDots(system));
  const belts = $derived(system.belts.map((belt) => ({ belt, rocks: beltDots(belt) })));
  /** From the farthest to the nearest, the star (null) in its place. */
  const bodies = $derived.by<(Body | null)[]>(() => {
    const far = [...system.bodies].sort((a, b) => bodyPoint(a).depth - bodyPoint(b).depth);
    return [...far.filter((body) => bodyPoint(body).depth < 1), null, ...far.filter((body) => bodyPoint(body).depth >= 1)];
  });
  const close = $derived(zoom >= SHAPES);
  const half = $derived(stationSize(zoom));

  let clouds = $state.raw<string | null>(null);
  $effect(() => {
    if (game) return;
    let gone = false;
    void skyPicture(system).then((picture) => {
      if (!gone) clouds = picture;
    });
    return () => (gone = true);
  });

  /** The planets and stations as the game shows them, by name; a plain colour until they are read, or without the game. */
  let looks = $state.raw<Record<string, string>>({});
  $effect(() => {
    let gone = false;
    const read = async (one: string, size: number, lit: Ball = { light: [] }) => {
      const picture = hasLook(one) ? await look(one, size, lit) : null;
      if (picture && !gone) looks = { ...looks, [one]: picture };
    };
    for (const body of system.bodies) {
      const angle = (body.angle * Math.PI) / 180;
      // From the star, and a little from above and from us: no planet is all dark.
      const light = [-Math.cos(angle), -0.22, 0.6 - 0.7 * Math.sin(angle)];
      void read(body.name, 384, { light, air: body.air, gas: body.gas });
      for (const moon of body.moons) void read(moon.name, 128, { light });
    }
    // The stations' shapes only show closer.
    if (close) for (const one of new Set(system.stops.map((stop) => stationLook(stop.name)))) void read(one, 128);
    return () => (gone = true);
  });
  const toStar = ({ x, y }: { x: number; y: number }) => `rotate(${(Math.atan2(MAP.y - y, MAP.x - x) * 180) / Math.PI + 180})`;

  let svg = $state<SVGSVGElement | null>(null);
  let held = $state.raw<{ x: number; y: number; view: View } | null>(null);
  const STEP = 1.5;

  function wheel(event: WheelEvent) {
    // A touchpad sends many small turns: each one zooms less.
    const next = STEP ** (-Math.sign(event.deltaY) * Math.min(1, Math.abs(event.deltaY) / 100));
    // Nothing left to zoom out of: the page scrolls.
    if (!moves || !svg || !event.deltaY || (next < 1 && view.zoom === 1)) return;
    event.preventDefault();
    const matrix = svg.getScreenCTM();
    if (matrix) show(zoomed(view, next, new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())));
  }

  /** A press that has not become a drag. */
  let press: { x: number; y: number; key?: string } | null = null;
  const SLIP = 5;

  function hold(event: PointerEvent) {
    if (!moves || event.button !== 0) return;
    press = { x: event.clientX, y: event.clientY, key: (event.target as Element).closest<SVGElement>("[data-place]")?.dataset.place };
    if (view.zoom === 1) return;
    svg?.setPointerCapture(event.pointerId);
    held = { x: event.clientX, y: event.clientY, view };
  }

  function letGo(event: PointerEvent) {
    const matrix = svg?.getScreenCTM();
    if (press && matrix) {
      const key = press.key ?? placeAt(places, new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()), 12 / pixels)?.key;
      // Again, or beside every place: nothing is asked any more.
      asked = key && key !== chosen?.key ? { system: system.name, key } : null;
    }
    press = held = null;
  }

  function drag(event: PointerEvent) {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLIP) press = null;
    const scale = held && svg?.getScreenCTM()?.a;
    if (held && scale) show(kept({ ...held.view, x: held.view.x - (event.clientX - held.x) / scale, y: held.view.y - (event.clientY - held.y) / scale }));
  }
</script>

{#snippet pinned(pin: Pin)}
  <g class="pin" class:old={pin.old} class:you={pin.you} transform={at(pin)}>
    <title>{pin.name}</title>
    {#if pin.you && game && !letters}
      <path class="arrow" d="M0-18 6.5-3.5 0-7-6.5-3.5Z" />
    {:else}
      {@const r = letters ? 9.5 : pin.you ? 8.5 : 5.2}
      {#if pin.you && !game}<circle class="halo" r="22" fill={`url(#${id}-halo)`} />{/if}
      <circle class="coin" {r} style:fill={pin.colour} />
      <circle r={r - 0.8} fill={`url(#${id}-round)`} />
      {#if letters}<text y="3.6">{[...pin.name][0]?.toUpperCase()}</text>
      {:else if pin.you}<path class="arrow" d="M0-5.4 4.4 4.2 0 1.7-4.4 4.2Z" />{/if}
    {/if}
  </g>
{/snippet}

<div class="map" class:fill class:starmap={game} class:asks={moves} bind:clientWidth={width} bind:clientHeight={height}>
  <svg bind:this={svg} viewBox={box} class:near={moves && view.zoom > 1} class:held={held !== null} onwheel={wheel} onpointerdown={hold} onpointermove={drag} onpointerup={letGo} onpointercancel={() => (press = held = null)} role="img" aria-label={label}>
    <defs>
      <!-- Without the game's pictures: lit from the left, turned towards the star. -->
      <radialGradient id={`${id}-lit`} cx="18%" cy="50%" r="86%">
        <stop offset="0" stop-color="#fff" stop-opacity="0.5" />
        <stop offset="0.3" stop-color="#fff" stop-opacity="0" />
        <stop offset="0.55" stop-color="#000" stop-opacity="0.22" />
        <stop offset="0.82" stop-color="#000" stop-opacity="0.82" />
        <stop offset="1" stop-color="#000" stop-opacity="0.93" />
      </radialGradient>
      <radialGradient id={`${id}-sun`}>
        <stop offset="0" stop-color="#fff" />
        <stop offset="0.6" stop-color="#fffaf0" />
        <stop offset="1" stop-color={system.star} />
      </radialGradient>
      <radialGradient id={`${id}-shine`}>
        <stop offset="0" stop-color={system.star} stop-opacity="0.8" />
        <stop offset="0.22" stop-color={system.star} stop-opacity="0.3" />
        <stop offset="0.6" stop-color={system.star} stop-opacity="0.07" />
        <stop offset="1" stop-color={system.star} stop-opacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-deep`} cx="50%" cy="42%" r="80%">
        <stop class="middle" offset="0" /><stop class="between" offset="0.55" /><stop class="edge" offset="1" />
      </radialGradient>
      <!-- An orbit: faint behind the star, bright in front of it. -->
      <linearGradient id={`${id}-orbit`} x1="0" y1="0" x2="0" y2="1">
        <stop class="behind" offset="0" /><stop class="front" offset="1" />
      </linearGradient>
      <radialGradient id={`${id}-halo`}>
        <stop offset="0.3" stop-color="#ffe9b8" stop-opacity="0.6" />
        <stop offset="1" stop-color="#ffe9b8" stop-opacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-round`} cx="36%" cy="28%" r="75%">
        <stop offset="0" stop-color="#fff" stop-opacity="0.75" />
        <stop offset="0.45" stop-color="#fff" stop-opacity="0" />
        <stop offset="1" stop-color="#000" stop-opacity="0.38" />
      </radialGradient>
      <marker id={`${id}-tip`} viewBox="0 0 8 8" refX="6" refY="4" markerUnits="userSpaceOnUse" markerWidth={9 * mark} markerHeight={9 * mark} orient="auto"><path class="tip" d="M0 0 8 4 0 8Z" /></marker>
    </defs>

    <g class="sky">
      {#if clouds && !game}<image href={clouds} x={SKY.x} y={SKY.y} width={SKY.width} height={SKY.height} preserveAspectRatio="none" />{/if}
      <rect x={edges[0]} y={edges[1]} width={seen.width} height={seen.height} fill={`url(#${id}-deep)`} />
      {#if !game}<path class="dots faint" d={sky.faint} />{/if}
      <path class="dots cold" d={sky.cold} />
      <path class="dots warm" d={sky.warm} />
    </g>

    {#if game}
      {#each [60, 120, 180, 240] as orbit (orbit)}<ellipse class="plane" {...orbitShape(orbit)} />{/each}
      <path class="plane axis" d={`M${onPlane(248, 180).x} ${MAP.y}H${onPlane(248, 0).x}M${MAP.x} ${onPlane(248, -90).y}V${onPlane(248, 90).y}`} />
    {/if}
    {#each belts as { belt, rocks } (belt.name)}
      <g class="belt-rocks" style:color={game ? undefined : belt.colour}>
        {#each rocks as { path, size, light }, index (index)}<path class="dots" d={path} stroke-width={size} opacity={light} />{/each}
      </g>
    {/each}
    {#each system.bodies as body (body.name)}
      {@const shape = orbitShape(body.orbit)}
      {#if game}<ellipse class="orbit glow" {...shape} />{/if}
      <ellipse class="orbit" {...shape} stroke={`url(#${id}-orbit)`} />
      {#if !game}{#each orbitTrail(body) as { path, light } (path)}<path class="trail" d={path} opacity={light} />{/each}{/if}
    {/each}

    {#each bodies as body (body?.name)}
      {#if !body}
        <circle cx={MAP.x} cy={MAP.y} r={game ? 92 : 125} fill={`url(#${id}-shine)`} />
        <circle cx={MAP.x} cy={MAP.y} r="11" fill={`url(#${id}-sun)`} />
      {:else}
        {@const spot = bodyPoint(body)}
        {@const r = bodyRadius(body)}
        {@const picture = looks[body.name]}
        {#if body.moons.length}<ellipse class="ring" cx={spot.x} cy={spot.y} rx={moonOrbit(body)} ry={moonOrbit(body) * MOONS_FLAT} />{/if}
        <g data-place={body.name} transform={`translate(${spot.x} ${spot.y})`}>
          {#if picture}
            {@const size = body.name === ROCK ? r * 1.25 : r / BALL}
            <circle {r} fill="transparent" />
            <image href={picture} x={-size} y={-size} width={2 * size} height={2 * size} />
          {:else}
            <circle {r} fill={body.colour} />
            {#if body.gas}
              {#each [-0.62, -0.28, 0.12, 0.5] as band, row (band)}
                {@const long = r * Math.sqrt(1 - band * band)}
                <path class="band" class:pale={row % 2 === 0} d={`M${-long} ${band * r}Q0 ${band * r + r * 0.16} ${long} ${band * r}`} stroke-width={r * (row % 2 ? 0.2 : 0.13)} />
              {/each}
            {/if}
            <circle r={r + 0.3} fill={`url(#${id}-lit)`} transform={toStar(spot)} />
          {/if}
        </g>
        {#each body.moons as moon (moon.name)}
          {@const place = moonPoint(body, moon)}
          {@const small = moonRadius(body)}
          <g data-place={`${body.name}/${moon.name}`} transform={`translate(${place.x} ${place.y})`}>
            <title>{moon.name}</title>
            {#if looks[moon.name]}
              <circle r={small} fill="transparent" />
              <image href={looks[moon.name]} x={-small / BALL} y={-small / BALL} width={(2 * small) / BALL} height={(2 * small) / BALL} />
            {:else}
              <circle class="moon" r={small} /><circle r={small} fill={`url(#${id}-lit)`} transform={toStar(place)} />
            {/if}
          </g>
        {/each}
      {/if}
    {/each}

    {#each stops as stop (stop.name)}
      {@const picture = close ? looks[stationLook(stop.name)] : undefined}
      {@const spot = stopPoint(system, stop)}
      <g class="stop" class:minor={stop.small} class:far={zoom < stop.zoom} data-place={stop.on ?? stop.name} transform={picture ? `translate(${spot.x} ${spot.y})` : at(spot)}>
        <title>{stop.name}</title>
        {#if picture}<image href={picture} x={-half} y={-half} width={2 * half} height={2 * half} />{:else if zoom < stop.zoom}<circle class="reach" r="5" /><circle r="1.3" />{:else}<path d="M0-3.1 3.1 0 0 3.1-3.1 0Z" /><circle r="0.9" />{/if}
      </g>
    {/each}
    {#each system.gates as gate (gate.name)}
      <g class="gate" data-place={gate.name} transform={at(gatePoint(gate))}>
        <title>{gate.name}</title>
        {#if game}
          <circle class="mouth" r={GATE} /><circle class="hoop" r="3.6" /><path class="hoop" d="M-6.2-2.6V-6.2H-2.6M6.2 2.6V6.2H2.6" />
        {:else}
          <ellipse class="mouth" rx={GATE * 0.86} ry={GATE * 1.12} />
          <ellipse class="hoop" rx={GATE * 0.86} ry={GATE * 1.12} pathLength="60" />
          <circle class="heart" r="1.7" />
        {/if}
      </g>
    {/each}
    {#each drawn.hops as hop (hop.pin.id)}
      <path class="hop glow" d={hop.path} />
      <path class="hop" d={hop.path} marker-end={`url(#${id}-tip)`} />
    {/each}
    {#if game && here}<circle class="here" cx={here.x} cy={here.y} r={here.radius + RING * mark} pathLength="96" />{/if}
    {#if chosen}
      {#if line}<path class="line" d={line} />{/if}
      <circle class="chosen" cx={chosen.x} cy={chosen.y} r={ring} />
    {/if}
    {#each marks as mark (mark.key)}
      <g class="mission" class:tracked={mark.tracked} data-place={mark.key} transform={at(mark)}>
        <title>{mark.titles.join("\n")}</title>
        <path class="pole" d="M0 0V-15.5" /><path d="M0-15.5Q4-17.6 7-15T13-14.6V-7.2Q10-5.6 7-7.8T0-7.8Z" />
      </g>
    {/each}
    {#each names as name (name.key)}
      <text class={name.kind} data-place={places.some((one) => one.key === name.key) ? name.key : undefined} x={name.x} y={name.y} font-size={name.size} stroke-width={2.4 * small} text-anchor={name.anchor}>{name.text}{#if name.note}<tspan class="note" class:mine={here?.key === name.key} x={name.x} dy={name.size * 1.02} font-size={name.size * NOTE}>{name.note}</tspan>{/if}</text>
    {/each}
    {#each drawn.clusters as cluster (cluster.key)}
      {#each cluster.pins as pin (pin.id)}{@render pinned(pin)}{/each}
      {#if cluster.more}
        <g class="pin more" transform={at(cluster.more)}><circle class="coin" r="9.5" /><text y="3.4">+{cluster.more.count}</text></g>
      {/if}
    {/each}
    {#each drawn.hops as hop (hop.pin.id)}{@render pinned(hop.pin)}{/each}
  </svg>
  <div class="corner" bind:clientWidth={cornerWidth} bind:clientHeight={cornerHeight}>
    {@render corner?.()}
    {#if chosen}
      <div class="asked" role="status">
        <b>{chosen.name}</b>
        <span>{distanceText(system, chosen, mine, game)}</span>
        {#each marks.find((mark) => mark.key === chosen.key)?.titles.slice(0, 3) as title, index (index)}<em>{title}</em>{/each}
        <button aria-label="Close" title="Close" onclick={() => (asked = null)}>×</button>
      </div>
    {/if}
  </div>
  {#if moves}
    <div class="zoom" role="group" aria-label="Zoom" bind:clientWidth={zoomWidth} bind:clientHeight={zoomHeight}>
      <button aria-label="Zoom in" title="Zoom in (mouse wheel)" disabled={view.zoom >= MOST_ZOOM} onclick={() => show(zoomed(view, STEP))}>+</button>
      <button aria-label="Zoom out" title="Zoom out (mouse wheel)" disabled={view.zoom === 1} onclick={() => show(zoomed(view, 1 / STEP))}>−</button>
      {#if view.zoom > 1}<button onclick={() => show(WHOLE)}>ALL</button>{/if}
    </div>
  {/if}
</div>

<style>
  /* A window on space: dark in every theme. */
  .map {
    --space: #05070c;
    --name: var(--text);
    --quiet: color-mix(in srgb, var(--muted) 55%, var(--text));
    --brass: var(--accent);
    --bright: var(--accent-bright);
    --jump: var(--ink-night);
    --orbit: var(--accent);
    --flag: var(--accent-bright);
    --mine: var(--accent-bright);
    position: relative;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: var(--space);
  }

  /* Its frame, over the drawing. */
  .map::after {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--space) 80%, transparent), inset 0 0 0 4px color-mix(in srgb, var(--accent) 24%, transparent);
    content: "";
    pointer-events: none;
  }

  .map.fill {
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
  }

  :global(:root[data-app-scheme="light"]) .map {
    --name: #f1eee6;
    --quiet: #a9a79f;
    --brass: color-mix(in srgb, var(--accent) 45%, #fff);
    --bright: #fff;
    --jump: #a9c4ff;
    --orbit: color-mix(in srgb, var(--accent) 45%, #fff);
    --flag: #fff;
    --mine: #fff;
  }

  /* The same in every theme: the colours of the game's star map. */
  :global(:root) .map.starmap {
    --space: #050d18;
    --name: #dff3ff;
    --quiet: #8cc0e2;
    --brass: #a9dcff;
    --bright: #e9f8ff;
    --jump: #ffcf7d;
    --orbit: #78cdff;
    --flag: #f3d391;
    --mine: #3dffa2;
  }

  .middle,
  .between,
  .edge {
    stop-color: var(--space);
  }

  .middle {
    stop-opacity: 0.1;
  }

  .between {
    stop-opacity: 0.24;
  }

  .edge {
    stop-opacity: 0.85;
  }

  .starmap :is(.middle, .between, .edge) {
    stop-opacity: 1;
  }

  .starmap .middle {
    stop-color: #133452;
  }

  .starmap .between {
    stop-color: #0a1b2e;
  }

  .behind,
  .front {
    stop-color: var(--orbit);
  }

  .behind {
    stop-opacity: 0.16;
  }

  .front {
    stop-opacity: 0.62;
  }

  .starmap .behind {
    stop-opacity: 0.45;
  }

  .starmap .front {
    stop-opacity: 0.95;
  }

  svg {
    display: block;
    width: 100%;
    max-height: 460px;
  }

  .fill svg {
    position: absolute;
    inset: 0;
    height: 100%;
    max-height: none;
  }

  svg.near {
    cursor: grab;
    touch-action: none;
  }

  svg.held {
    cursor: grabbing;
  }

  .orbit,
  .trail,
  .ring,
  circle.moon,
  .plane,
  .here,
  .dots,
  .stop :is(path, circle),
  .hop {
    vector-effect: non-scaling-stroke;
  }

  .asks [data-place] {
    cursor: pointer;
  }

  .corner {
    position: absolute;
    z-index: 1;
    top: 9px;
    left: 10px;
    display: grid;
    max-width: calc(100% - 60px);
    gap: 5px;
    justify-items: start;
    pointer-events: none;
  }

  .corner > :global(*) {
    pointer-events: auto;
  }

  .asked {
    position: relative;
    display: grid;
    max-width: 100%;
    box-sizing: border-box;
    padding: 5px 28px 6px 9px;
    border-left: 2px solid var(--bright);
    background: color-mix(in srgb, var(--space) 86%, transparent);
    color: var(--name);
    line-height: 1.35;
  }

  .asked :is(b, span, em) {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .asked b {
    font-size: 0.82rem;
  }

  .asked span {
    font: 600 0.72rem var(--font-mono);
  }

  .asked em {
    color: var(--brass);
    font-size: 0.72rem;
    font-style: normal;
  }

  .asked em::before {
    display: inline-block;
    width: 8px;
    height: 11px;
    margin-right: 6px;
    background: var(--bright);
    clip-path: polygon(0 0, 100% 28%, 22% 56%, 22% 100%, 0 100%);
    content: "";
    vertical-align: -1px;
  }

  .asked button {
    position: absolute;
    top: 0;
    right: 0;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--quiet);
    cursor: pointer;
    font: 700 1rem var(--font-mono);
  }

  .asked button:hover {
    color: var(--bright);
  }

  .zoom {
    position: absolute;
    z-index: 1;
    top: 9px;
    right: 9px;
    display: grid;
    gap: 4px;
  }

  /* A small card: the map keeps its room. */
  @container map-panel (max-width: 260px) or (max-height: 170px) {
    .zoom {
      display: none;
    }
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
    stroke-linecap: round;
  }

  .starmap .sky .dots {
    opacity: 0.34;
    stroke: #fff;
    stroke-width: 1.1;
  }

  .faint {
    opacity: 0.42;
    stroke: #fff;
    stroke-width: 0.9;
  }

  .cold {
    opacity: 0.85;
    stroke: #cfe0ff;
    stroke-width: 1.5;
  }

  .warm {
    opacity: 0.8;
    stroke: #ffe0b8;
    stroke-width: 1.6;
  }

  .belt-rocks {
    color: #8cc3e6;
  }

  .belt-rocks .dots {
    stroke: color-mix(in srgb, currentColor 80%, #fff);
  }

  /* The plane of the orbits, on the game's map. */
  .plane {
    fill: none;
    opacity: 0.09;
    stroke: var(--orbit);
  }

  .axis {
    opacity: 0.18;
    stroke-dasharray: 7 6;
  }

  .orbit {
    fill: none;
    stroke-width: 1.3;
  }

  .orbit.glow {
    opacity: 0.13;
    stroke: var(--orbit);
    stroke-width: 6;
  }

  .trail {
    fill: none;
    stroke: var(--bright);
    stroke-width: 1.5;
  }

  .ring {
    fill: none;
    stroke: color-mix(in srgb, var(--brass) 26%, transparent);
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

  .stop path {
    fill: color-mix(in srgb, var(--space) 70%, var(--name));
    stroke: color-mix(in srgb, var(--name) 80%, transparent);
    stroke-width: 1;
  }

  .stop circle {
    fill: var(--name);
  }

  .stop.minor {
    opacity: 0.7;
  }

  /* Too far for its name: a dot, still easy to click. */
  .stop.far {
    opacity: 0.55;
  }

  .stop .reach {
    fill: transparent;
  }

  /* A ring in six pieces around the light of the jump point. */
  .gate .mouth {
    fill: color-mix(in srgb, var(--jump) 26%, var(--space));
    stroke: color-mix(in srgb, var(--brass) 45%, var(--space));
    stroke-width: 1.2;
  }

  .gate .hoop {
    fill: none;
    stroke: var(--brass);
    stroke-dasharray: 7.5 2.5;
    stroke-width: 2.6;
  }

  .gate .heart {
    fill: var(--jump);
  }

  .starmap .gate .mouth {
    fill: transparent;
    stroke: none;
  }

  .starmap .gate .hoop {
    stroke: var(--name);
    stroke-dasharray: none;
    stroke-width: 1.7;
  }

  /* Readable over the orbits. */
  text {
    fill: var(--quiet);
    stroke: var(--space);
    stroke-linejoin: round;
    paint-order: stroke;
    font-family: var(--font-ui);
    font-weight: 600;
  }

  .planet {
    fill: var(--bright);
    font-weight: 700;
    letter-spacing: 0.06em;
  }

  .star,
  .belt {
    fill: color-mix(in srgb, var(--name) 88%, var(--space));
    letter-spacing: 0.06em;
  }

  .starmap .star {
    font-weight: 700;
  }

  text.gate {
    fill: var(--brass);
    letter-spacing: 0.04em;
  }

  .note {
    fill: var(--quiet);
    font-weight: 500;
    letter-spacing: 0;
  }

  .note.mine {
    fill: var(--mine);
  }

  /* Around the player's place, on the game's map. */
  .here {
    fill: none;
    stroke: var(--mine);
    stroke-dasharray: 2 2 5 3;
    stroke-width: 2.4;
  }

  text.stop,
  text.moon {
    fill: color-mix(in srgb, var(--name) 78%, var(--space));
  }

  .spot {
    fill: var(--name);
  }

  .chosen,
  .line {
    fill: none;
    stroke: var(--bright);
    vector-effect: non-scaling-stroke;
  }

  .chosen {
    stroke-width: 1.6;
  }

  .line {
    opacity: 0.7;
    stroke-dasharray: 1.5 5;
    stroke-linecap: round;
    stroke-width: 1.6;
  }

  /* A flag; plain for the tracked one. */
  .mission path {
    fill: color-mix(in srgb, var(--space) 80%, var(--flag));
    stroke: var(--flag);
    stroke-linejoin: round;
    stroke-width: 1.4;
  }

  .mission path.pole {
    stroke-linecap: round;
    stroke-width: 1.8;
  }

  .mission.tracked path {
    fill: var(--flag);
  }

  .hop {
    fill: none;
    stroke: var(--jump);
    stroke-dasharray: 5 4;
    stroke-width: 1.7;
  }

  .hop.glow {
    opacity: 0.2;
    stroke-dasharray: none;
    stroke-linecap: round;
    stroke-width: 7;
  }

  .tip,
  .left {
    fill: var(--jump);
  }

  .coin {
    stroke: var(--space);
    stroke-width: 1.5;
  }

  .you .coin {
    stroke: #fff;
    stroke-width: 2;
  }

  .arrow {
    fill: #15140f;
  }

  .starmap .you .coin {
    stroke: var(--mine);
  }

  .starmap .arrow {
    fill: var(--mine);
    paint-order: stroke;
    stroke: var(--space);
    stroke-width: 2;
  }

  /* On the member's own colour, always a light one. */
  .pin text {
    fill: #15140f;
    stroke: none;
    font-size: 10.5px;
    font-weight: 800;
    text-anchor: middle;
  }

  .more .coin {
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
</style>
