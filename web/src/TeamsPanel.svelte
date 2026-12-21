<script lang="ts">
  import { MAX_TEAM_NAME, MAX_TEAMS, MY_COLOUR, nextTeamName, TEAM_NAMES, teamColour, type SocialParty, type TeamChange } from "./social";

  /** TEAMS, for the party's leader: make, name and remove teams, and put everyone in one. */
  let {
    party,
    myName,
    busy,
    problem,
    onchange,
    onclose
  }: {
    party: SocialParty;
    myName: string;
    busy: boolean;
    problem: string;
    onchange: (change: TeamChange) => void;
    onclose: () => void;
  } = $props();

  let dragged = $state<string | null>(null);
  /** The box under the player being dragged: a team, or null for NO TEAM. */
  let over = $state<number | null | undefined>(undefined);
  let closeButton = $state<HTMLButtonElement | null>(null);

  const people = $derived([
    { id: party.id, name: myName, you: true, team: party.team },
    ...party.members.map(({ id, card, team }) => ({ id, name: card.name, you: false, team }))
  ]);
  const boxes = $derived([{ id: null, name: "NO TEAM" }, ...party.teams]);

  $effect(() => closeButton?.focus());

  function move(who: string, team: number | null) {
    if (people.find((one) => one.id === who)?.team !== team) onchange({ do: "move", who, team });
  }

  function drop(event: DragEvent, team: number | null) {
    event.preventDefault();
    if (dragged) move(dragged, team);
    dragged = null;
    over = undefined;
  }

  function rename(field: HTMLInputElement, team: { id: number; name: string }) {
    const name = field.value.trim();
    if (!name) field.value = team.name;
    else if (name !== team.name) onchange({ do: "rename", team: team.id, name });
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onclose(); } }} />

<div class="backdrop" role="presentation">
  <div class="panel" role="dialog" aria-modal="true" aria-labelledby="teams-title">
    <header>
      <h2 id="teams-title">TEAMS</h2>
      <small>Only you see this: you lead the party.</small>
    </header>
    <p>Drag a player into a team, or pick it in their list. Click a team's name to change it.</p>
    {#if problem}<p class="error" role="alert">{problem}</p>{/if}
    <div class="boxes">
      {#each boxes as box (box.id)}
        {@const inside = people.filter((one) => one.team === box.id)}
        <section
          class="box"
          class:over={dragged !== null && over === box.id}
          style:--team={teamColour(box.id)}
          aria-label={box.name}
          ondragover={(event) => { if (dragged) { event.preventDefault(); over = box.id; } }}
          ondrop={(event) => drop(event, box.id)}
        >
          <div class="name">
            {#if box.id === null}
              <strong>{box.name}</strong>
            {:else}
              {@const team = { id: box.id, name: box.name }}
              <input
                value={box.name}
                maxlength={MAX_TEAM_NAME}
                list="team-names"
                aria-label="Team name"
                spellcheck="false"
                autocomplete="off"
                onchange={(event) => rename(event.currentTarget, team)}
                onkeydown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
              />
              <button class="icon-button" aria-label={`Remove ${box.name}`} title="Remove this team: its players go to NO TEAM" disabled={busy} onclick={() => onchange({ do: "remove", team: team.id })}>✕</button>
            {/if}
          </div>
          {#each inside as one (one.id)}
            <div
              class="player"
              class:dragged={dragged === one.id}
              role="group"
              aria-label={one.name}
              draggable="true"
              ondragstart={(event) => { event.dataTransfer?.setData("text/plain", ""); dragged = one.id; }}
              ondragend={() => { dragged = null; over = undefined; }}
            >
              <i aria-hidden="true">⠿</i>
              <b title={one.name}>{one.name}</b>
              {#if one.you}<em>YOU</em>{/if}
              <select aria-label={`Team of ${one.name}`} value={one.team === null ? "" : String(one.team)} disabled={busy} onchange={({ currentTarget: { value } }) => move(one.id, value === "" ? null : Number(value))}>
                <option value="">No team</option>
                {#each party.teams as team (team.id)}<option value={String(team.id)}>{team.name}</option>{/each}
              </select>
            </div>
          {:else}
            <p class="empty">{box.id === null ? "Everyone has a team" : "Drop a player here"}</p>
          {/each}
        </section>
      {/each}
    </div>
    <datalist id="team-names">{#each TEAM_NAMES as name (name)}<option value={name}></option>{/each}</datalist>
    <footer>
      <button class="button" disabled={busy || party.teams.length >= MAX_TEAMS} onclick={() => onchange({ do: "add", name: nextTeamName(party.teams) })}>+ NEW TEAM</button>
      <small>{party.teams.length >= MAX_TEAMS ? `${MAX_TEAMS} teams at most.` : "Someone who joins the party has no team, and can pick one alone."}</small>
      <span class="space"></span>
      <button class="button accent-button" bind:this={closeButton} onclick={onclose}>DONE</button>
    </footer>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(8 8 6 / 72%);
  }

  .panel {
    display: flex;
    flex-direction: column;
    width: min(1180px, 100%);
    max-height: calc(100vh - 32px);
    gap: 12px;
    padding: 20px;
    border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  header {
    justify-content: space-between;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: var(--display-weight);
    letter-spacing: 0.12em;
  }

  p {
    font-size: 0.85rem;
  }

  small {
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.76rem;
  }

  .error {
    color: var(--error);
  }

  .space {
    flex: 1;
  }

  .boxes {
    display: grid;
    min-height: 0;
    gap: 12px;
    overflow-y: auto;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
  }

  .box {
    display: flex;
    flex-direction: column;
    min-height: 190px;
    gap: 7px;
    padding: 10px;
    border: 1px solid color-mix(in srgb, var(--team) 40%, var(--edge));
    border-top: 4px solid var(--team);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
  }

  .box.over {
    outline: 2px dashed var(--team);
    outline-offset: -5px;
  }

  .name {
    display: flex;
    min-height: 34px;
    align-items: center;
    gap: 6px;
  }

  .name strong {
    color: var(--muted);
    font: 700 0.84rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .name input {
    min-width: 0;
    flex: 1;
    padding: 7px 9px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel);
    color: var(--text);
    font: 700 0.88rem var(--font-mono);
  }

  .player {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: var(--panel);
    cursor: grab;
  }

  .player.dragged {
    opacity: 0.45;
  }

  .player i {
    color: var(--muted);
    font-style: normal;
  }

  .player b {
    min-width: 0;
    overflow: hidden;
    font-size: 0.86rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .player em {
    flex: none;
    color: var(--accent-bright);
    font: 600 0.52rem var(--font-mono);
  }

  .player select {
    width: 88px;
    flex: none;
    margin-left: auto;
    padding: 4px 3px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: var(--panel-deep);
    color: var(--muted);
    font: 600 0.68rem var(--font-mono);
  }

  .empty {
    margin: auto;
    color: var(--muted);
    font-size: 0.76rem;
  }
</style>
