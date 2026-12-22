<script lang="ts">
  import { areaLines, isIn, needTexts, oddsText, sourceNote, type BlueprintSource } from "./blueprints";

  /** The missions that give a blueprint: for whom, where, and the standing each takes. `here`: the system to put first. */
  let { sources, here }: { sources: readonly BlueprintSource[]; here: string | null } = $props();

  const ordered = $derived(here ? [...sources].sort((a, b) => Number(isIn([b], here)) - Number(isIn([a], here))) : sources);
</script>

<div class="sources">
  {#each ordered as source, index (index)}
    {@const note = sourceNote(source)}
    {@const all = source.missions.every((mission) => mission.elsewhere)}
    <section class="source">
      <header>
        <b>{source.client ?? "Unnamed client"}</b>
        {#if !source.terminal || source.areas.some((area) => area.systems.length || area.places.length)}
          {#each areaLines(source.areas) as line (line.systems)}
            <span>{line.systems ? `${line.systems} · ` : ""}{line.text}</span>
          {/each}
        {/if}
        {#if source.terminal}<span class="terminal">AT A GUILD TERMINAL · not in the mobiGlas</span>{/if}
        <span class="odds" title={`One of these:\n${source.blueprints.join("\n")}`}>{source.event ? "EVENT ONLY · " : ""}{oddsText(source)}</span>
      </header>
      <ul>
        {#each source.missions as mission, at (at)}
          <li>
            <span class:unnamed={!mission.title}>{mission.title ?? "Its name changes each time"}{mission.elsewhere && !all ? " ◆" : ""}{mission.varies ? " ?" : ""}</span>
            {#if mission.needs.length}
              <small title={mission.needs.length > 1 ? "The reputation it takes, with each of them" : "The reputation it takes"}>
                {#each needTexts(mission, source.client) as need, line (line)}<span>{need}</span>{/each}
              </small>
            {/if}
          </li>
        {/each}
      </ul>
      {#if note}<p>{note}</p>{/if}
    </section>
  {:else}
    <p class="none">No mission of the game gives it now. It may come from an event.</p>
  {/each}
</div>

<style>
  .sources {
    display: grid;
    gap: 8px;
    padding: 2px 10px 10px;
  }

  .source {
    display: grid;
    align-content: start;
    gap: 2px;
    min-width: 0;
    padding: 9px 11px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 3px 12px;
    margin-bottom: 3px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--edge-soft);
  }

  header b {
    color: var(--accent-bright);
    font: 700 0.8rem var(--font-ui);
  }

  header span,
  small {
    color: var(--muted);
    font: 600 0.62rem/1.6 var(--font-mono);
  }

  header .odds {
    margin-left: auto;
    padding: 1px 7px;
    border: 1px solid color-mix(in srgb, var(--signal) 45%, var(--edge));
    border-radius: calc(3px * var(--round));
    color: var(--signal);
    white-space: nowrap;
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
    gap: 0 34px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: 14px;
    min-width: 0;
    padding: 2px 0;
    border-bottom: 1px dotted var(--edge-soft);
    color: var(--text);
    font-size: 0.82rem;
  }

  li small {
    display: grid;
    flex: none;
    max-width: 65%;
    align-content: start;
    text-align: right;
  }

  header .terminal {
    color: var(--text);
  }

  .unnamed {
    color: var(--muted);
  }

  p {
    margin: 6px 0 0;
    padding: 5px 8px;
    border-radius: calc(3px * var(--round));
    background: color-mix(in srgb, var(--warning) 12%, transparent);
    color: var(--warning);
    font: 600 0.62rem/1.45 var(--font-mono);
  }

  .none {
    margin: 0;
    background: none;
    color: var(--muted);
  }
</style>
