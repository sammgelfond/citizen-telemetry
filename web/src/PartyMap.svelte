<script lang="ts">
  import { bodyPoint, draw, gatePoint, groups, MAP, moonOrbit, moonPoint, orbitHeight, SYSTEMS, systemsShown, type Pin, type Traveller } from "./partyMap";

  /** WHERE EVERYONE IS: the party on a drawn map of the system, then in words. */
  let { people }: { people: Traveller[] } = $props();

  /** Picked by the player; else the system they are in. */
  let picked = $state<string | null>(null);
  const id = $props.id();

  const shown = $derived(systemsShown(people));
  const name = $derived(shown.find((one) => one.name === picked)?.name ?? shown[0]?.name ?? null);
  const system = $derived(SYSTEMS.find((one) => one.name === name) ?? null);
  const drawn = $derived(system ? draw(system.name, people) : null);
  const list = $derived(groups(people));
  const named = $derived(new Set(drawn?.clusters.map((cluster) => cluster.key)));
  const lowest = (radius: number, moons: number) => radius + (moons ? 32 : 14);
</script>

{#snippet pinned(pin: Pin)}
  <g class="pin" class:old={pin.old} class:you={pin.you}>
    <title>{pin.name}</title>
    <circle cx={pin.x} cy={pin.y} r="9.5" style:fill={pin.colour} />
    <text x={pin.x} y={pin.y + 3.6}>{[...pin.name][0]?.toUpperCase()}</text>
  </g>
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
      <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="img" aria-label={`Map of ${system.name}: the list below says where everyone is`}>
        <defs>
          <radialGradient id={`${id}-lit`} cx="35%" cy="30%">
            <stop offset="0" stop-color="#fff" stop-opacity="0.35" />
            <stop offset="1" stop-color="#000" stop-opacity="0.45" />
          </radialGradient>
          <radialGradient id={`${id}-sun`}>
            <stop offset="0" stop-color="#fff3cf" />
            <stop offset="0.4" stop-color="#f0c66a" />
            <stop offset="1" stop-color="#f0c66a" stop-opacity="0" />
          </radialGradient>
          <marker id={`${id}-tip`} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="tip" d="M0 0 8 4 0 8Z" /></marker>
        </defs>
        {#each system.bodies as body (body.name)}
          <ellipse class="orbit" cx={MAP.x} cy={MAP.y} rx={body.orbit} ry={orbitHeight(body.orbit)} />
        {/each}
        <circle cx={MAP.x} cy={MAP.y} r="25" fill={`url(#${id}-sun)`} />
        <text class="star" x={MAP.x} y={MAP.y + 33}>{system.name.toUpperCase()}</text>
        {#each system.gates as gate (gate.name)}
          {@const at = gatePoint(gate)}
          <path class="gate" d={`M${at.x} ${at.y - 5}l5 5-5 5-5-5Z`} />
          <text x={Math.max(38, Math.min(MAP.width - 38, at.x))} y={at.y + (named.has(gate.name) ? 21 : 15)}>{gate.name}</text>
        {/each}
        {#each system.bodies as body (body.name)}
          {@const at = bodyPoint(body)}
          {#if body.moons.length}<circle class="ring" cx={at.x} cy={at.y} r={moonOrbit(body)} />{/if}
          <circle cx={at.x} cy={at.y} r={body.radius} fill={body.colour} />
          <circle cx={at.x} cy={at.y} r={body.radius} fill={`url(#${id}-lit)`} />
          {#each body.moons as moon (moon.name)}
            {@const spot = moonPoint(body, moon)}
            <circle class="moon" cx={spot.x} cy={spot.y} r="3.2"><title>{moon.name}</title></circle>
          {/each}
          <text class="planet" x={at.x} y={at.y + lowest(body.radius, body.moons.length)}>{body.name.toUpperCase()}</text>
        {/each}
        {#each drawn.hops as hop (hop.pin.id)}
          <path class="hop" d={hop.path} marker-end={`url(#${id}-tip)`} />
        {/each}
        {#each drawn.clusters as cluster (cluster.key)}
          {#if cluster.name}
            <text class="spot" x={cluster.name.x} y={cluster.name.y} text-anchor={cluster.name.side === 0 ? "middle" : cluster.name.side > 0 ? "start" : "end"}>{cluster.label}</text>
          {/if}
          {#each cluster.pins as pin (pin.id)}{@render pinned(pin)}{/each}
          {#if cluster.more}
            <g class="pin more"><circle cx={cluster.more.x} cy={cluster.more.y} r="9.5" /><text x={cluster.more.x} y={cluster.more.y + 3.4}>+{cluster.more.count}</text></g>
          {/if}
        {/each}
        {#each drawn.hops as hop (hop.pin.id)}
          {@render pinned(hop.pin)}
          {#if hop.left}<text class="left" x={hop.note.x} y={hop.note.y}>{hop.left}</text>{/if}
        {/each}
      </svg>
    {:else}
      <p class="none">The map shows once somebody says where they are.</p>
    {/if}
    <div class="groups">
      {#each list as group (group.title)}
        <section>
          <h3>{group.title}</h3>
          {#each group.people as { person, where, left } (person.id)}
            <p class:old={person.old} title={where}><i style:background={person.colour}></i><b>{person.name}</b><span>{where}</span>{#if left}<em>{left}</em>{/if}{#if person.team}<strong style:--team={person.colour}>{person.team}</strong>{/if}</p>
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

  svg {
    display: block;
    width: 100%;
    max-height: 460px;
  }

  .orbit {
    fill: none;
    stroke: var(--edge);
    stroke-dasharray: 2 4;
  }

  .ring {
    fill: none;
    stroke: color-mix(in srgb, var(--accent) 24%, transparent);
  }

  .moon,
  .gate {
    fill: var(--muted);
  }

  /* Readable over the orbits. */
  text {
    fill: var(--muted);
    stroke: var(--panel);
    stroke-width: 3px;
    stroke-linejoin: round;
    paint-order: stroke;
    font: 600 9px var(--font-mono);
    text-anchor: middle;
  }

  text[text-anchor="start"] {
    text-anchor: start;
  }

  text[text-anchor="end"] {
    text-anchor: end;
  }

  .planet {
    fill: var(--accent);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .star {
    font-size: 8.5px;
    letter-spacing: 0.14em;
  }

  .spot {
    fill: var(--text);
  }

  .hop {
    fill: none;
    stroke: var(--ink-night);
    stroke-dasharray: 5 4;
    stroke-width: 1.6;
  }

  .tip,
  .left {
    fill: var(--ink-night);
  }

  .pin circle {
    stroke: var(--panel-deep);
    stroke-width: 2;
  }

  .pin.you circle {
    stroke: var(--accent-bright);
  }

  /* On the member's own colour, always a light one. */
  .pin text {
    fill: #15140f;
    stroke: none;
    font-size: 10.5px;
    font-weight: 800;
  }

  .pin.more circle {
    fill: var(--panel-raised);
    stroke: var(--edge);
  }

  .pin.more text {
    fill: var(--text);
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
