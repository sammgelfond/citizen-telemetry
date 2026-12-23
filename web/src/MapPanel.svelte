<script module lang="ts">
  import { Travels } from "./whereabouts";

  /** Kept while the card is not on screen. */
  const travels = new Travels();
  let lastSystem = "Stanton";
</script>

<script lang="ts">
  import { mapStyle } from "./mapStyle";
  import type { MissionsState } from "./missions";
  import { SYSTEMS, systemNamed, systemsShown } from "./partyMap";
  import { dotPeople, MY_COLOUR, partyColours, type PartyDots, type Person } from "./social";
  import SystemMap from "./SystemMap.svelte";
  import { hereText, missionMarks, type Here } from "./whereabouts";

  /**
   * MAP: the player on the map of their system, and their party as plain dots. No name is shown: a HUD may be on a
   * stream (SOCIAL has the names).
   */
  let {
    here,
    members = null,
    missions = null,
    look = null,
    moves = false
  }: {
    here: Here;
    /** How many are in the player's party, them included; null outside one. */
    members?: number | null;
    /** Those on a planet or a moon are marked there. */
    missions?: MissionsState | null;
    /** "near": around the player. */
    look?: string | null;
    /** The player can zoom, drag, click a place and look at another system. */
    moves?: boolean;
  } = $props();

  const REFRESH_MS = 2000;
  let party = $state.raw<{ people: Person[]; colours: Record<string, string>; now: number } | null>(null);
  const together = $derived((members ?? 0) > 1);

  $effect(() => {
    if (!together) return;
    let gone = false;
    const read = async () => {
      const answer = await fetch("/api/social/dots").catch(() => null);
      const dots = answer?.ok ? ((await answer.json().catch(() => null)) as PartyDots | null) : null;
      if (gone || !dots) return;
      party = dots.party ? { people: dotPeople(dots), colours: partyColours(dots.party), now: dots.now } : null;
    };
    void read();
    const timer = setInterval(read, REFRESH_MS);
    return () => {
      gone = true;
      clearInterval(timer);
      party = null;
    };
  });

  const people = $derived.by(() => {
    const now = party?.now ?? Date.now();
    const everyone: Person[] = [{ id: "me", card: { ...here, name: "You" }, seen: now }, ...(party?.people ?? [])];
    travels.follow(everyone);
    return everyone.map((one) => travels.traveller(one, now, one.id === "me" ? MY_COLOUR : (party?.colours[one.id] ?? MY_COLOUR)));
  });
  const playing = $derived((here.place?.length ?? 0) > 0);
  // A system the map does not have is said, not drawn as another one.
  const unknown = $derived(playing && !systemNamed(here.place?.[0]) && !systemsShown(people).length);
  /** The system the player is in, or was in last. */
  const own = $derived.by(() => (lastSystem = systemsShown(people)[0]?.name ?? lastSystem));
  /** Another one, looked at until the player changes system. */
  let picked = $state.raw<{ from: string; name: string } | null>(null);
  const system = $derived(SYSTEMS.find((one) => one.name === (picked?.from === own ? picked.name : own)) ?? SYSTEMS[0]);
  const marks = $derived(missionMarks(missions ?? { missions: [] }));
  let footWidth = $state(0);
  let footHeight = $state(0);
  const text = $derived(hereText(here));
  const left = $derived(here.jump?.phase === "traveling" ? people[0].left : "");
</script>

{#snippet systems()}
  <div class="systems" role="group" aria-label="System">
    {#each SYSTEMS as { name } (name)}
      {@const mission = marks.some((mark) => mark.system === name)}
      <button aria-pressed={name === system.name} title={`${name}${playing && !unknown && name === own ? ": you are here" : ""}${mission ? " (mission)" : ""}`} onclick={() => (picked = { from: own, name })}>
        {name.toUpperCase()}{#if playing && !unknown && name === own}<i class="you"></i>{/if}{#if mission}<i></i>{/if}
      </button>
    {/each}
  </div>
{/snippet}

<div class="map-panel" class:starmap={$mapStyle === "starmap"} class:idle={!playing && !moves}>
  <SystemMap {system} {people} {moves} missions={marks} foot={{ width: footWidth, height: footHeight }} corner={moves ? systems : undefined} fill near={look === "near"} label={`Map of ${system.name}. ${text}`} />
  <p class="where" bind:offsetWidth={footWidth} bind:offsetHeight={footHeight} class:jumping={here.jump?.phase === "traveling"}>
    {#if !playing}<span>YOUR PLACE SHOWS ONCE YOU ARE IN THE GAME</span>
    {:else if unknown}<b>{text}</b><span>NOT ON THE MAP YET</span>
    {:else}<span>{own.toUpperCase()}</span><b>{text}</b>{#if left}<em>{left}</em>{/if}{/if}
  </p>
</div>

<style>
  .map-panel {
    --mark: #f0d7a2;
    --told: #b9b5aa;
    --jumping: #a9c4ff;
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 0;
    container: map-panel / size;
  }

  .map-panel.starmap {
    --mark: #a9dcff;
    --told: #a3c9e2;
    --jumping: #ffcf7d;
  }

  .systems {
    display: flex;
    gap: 4px;
  }

  .systems button {
    display: flex;
    height: 24px;
    align-items: center;
    gap: 5px;
    padding: 0 8px;
    border: 1px solid color-mix(in srgb, var(--mark) 28%, transparent);
    border-radius: calc(3px * var(--round));
    background: rgb(5 7 12 / 72%);
    color: var(--told);
    cursor: pointer;
    font: 600 0.56rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .systems button[aria-pressed="true"] {
    border-color: var(--mark);
    color: #fff;
  }

  /* A flag for a mission there, a dot for the player. */
  .systems i {
    width: 7px;
    height: 10px;
    background: #f0d7a2;
    clip-path: polygon(0 0, 100% 28%, 22% 56%, 22% 100%, 0 100%);
  }

  .systems i.you {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #fff;
    clip-path: none;
  }

  .where {
    position: absolute;
    bottom: 9px;
    left: 10px;
    display: flex;
    max-width: calc(100% - 20px);
    box-sizing: border-box;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    padding: 4px 8px;
    border-left: 2px solid var(--mark);
    background: rgb(5 7 12 / 72%);
    color: #f1eee6;
    font-size: 0.78rem;
    line-height: 1.3;
    pointer-events: none;
    white-space: nowrap;
  }

  .where.jumping {
    border-color: var(--jumping);
  }

  .where b {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .where span {
    overflow: hidden;
    color: var(--told);
    font: 600 0.56rem var(--font-mono);
    letter-spacing: 0.1em;
    text-overflow: ellipsis;
  }

  .where em {
    color: var(--jumping);
    font: 700 0.72rem var(--font-mono);
  }

  .idle :global(svg) {
    opacity: 0.6;
  }

  @container map-panel (max-width: 260px) or (max-height: 170px) {
    .systems {
      display: none;
    }
  }

  /* Too low for both: the map keeps the room. */
  @container map-panel (max-height: 160px) or (max-width: 220px) {
    .where span {
      display: none;
    }

    .where {
      bottom: 5px;
      left: 6px;
      padding: 2px 6px;
    }
  }
</style>
