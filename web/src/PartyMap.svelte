<script lang="ts">
  import { groups, SYSTEMS, systemsShown, type PlaceKind, type Traveller } from "./partyMap";
  import SystemMap from "./SystemMap.svelte";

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

  /** Picked by the player, until they change system; else the one they are in. */
  let picked = $state.raw<{ from: string | null; name: string } | null>(null);

  const shown = $derived(systemsShown(people));
  const own = $derived(shown[0]?.name ?? null);
  const name = $derived(picked?.from === own ? picked.name : own);
  const system = $derived(SYSTEMS.find((one) => one.name === name) ?? null);
  const list = $derived(groups(people, kinds));
</script>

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
    <div class="systems" role="group" aria-label="System">
      {#each SYSTEMS as one (one.name)}
        <button aria-pressed={one.name === name} onclick={() => (picked = { from: own, name: one.name })}>{one.name.toUpperCase()} {shown.find((known) => known.name === one.name)?.count ?? ""}</button>
      {/each}
    </div>
    <span class="hint">PLACES, NOT TO SCALE</span>
  </div>
  <div class="inside">
    {#if system}
      <div class="drawing"><SystemMap {system} {people} moves letters label={`Map of ${system.name}: the list below says where everyone is`} /></div>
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

  .drawing {
    margin-bottom: 9px;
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
