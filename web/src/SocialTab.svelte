<script module lang="ts">
  import type { Position } from "./partyMap";

  /** Where each one was before their jump, for its line on the map. Kept while another tab is open. */
  const lastPlaces = new Map<string, { trail: string[]; position?: Position }>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { copyText } from "./clipboard";
  import MemberCardView from "./MemberCard.svelte";
  import PartyMap from "./PartyMap.svelte";
  import TeamsPanel from "./TeamsPanel.svelte";
  import { locate, type Traveller } from "./partyMap";
  import {
    awayText,
    clockText,
    codeText,
    jumpView,
    MAX_MEMBERS,
    MAX_NAME,
    MY_COLOUR,
    onMyMission,
    partyColours,
    SHARES,
    silentText,
    teamColour,
    teamViews,
    togetherText,
    type Choices,
    type MemberCard,
    type Social,
    type SocialStatus,
    type TeamChange
  } from "./social";

  /** SOCIAL (PC only): a party by code, its members, and what the player shares with them. */
  let {
    status,
    shipImages,
    shipImagesCleared = 0
  }: {
    status: SocialStatus | null;
    /** The player allows ship pictures. */
    shipImages: boolean;
    shipImagesCleared?: number;
  } = $props();

  // The player's own card follows the game: read again while the tab is open.
  const REFRESH_MS = 2000;

  let social = $state.raw<Social | null>(null);
  let name = $state("");
  let code = $state("");
  let busy = $state(false);
  let problem = $state("");
  let copied = $state("");
  let sharing = $state(false);
  let arranging = $state(false);
  /** The width the cards have, and how many fit side by side. */
  let width = $state(0);
  const CARD = 270;
  const GAP = 10;
  const columns = $derived(Math.max(1, Math.floor((width + GAP) / (CARD + GAP))));

  const everyone = (now: Social) => [
    ...(now.me ? [{ id: "me", card: now.me, seen: now.now }] : []),
    ...(now.party?.members ?? [])
  ];

  const travellers = $derived.by((): Traveller[] => {
    if (!social) return [];
    const { now } = social;
    return everyone(social).map(({ id, card, seen }) => {
      const flying = card.jump?.phase === "traveling" ? jumpView(card, seen, now) : null;
      return {
        id,
        name: card.name,
        colour: colours[id],
        team: teamOf(id),
        away: awayText(card)?.title,
        you: id === "me",
        old: silentText(seen, now) !== null,
        trail: card.place ?? [],
        position: card.pos,
        to: flying ? (card.jump?.to ?? "") : null,
        left: flying?.left ?? "",
        from: lastPlaces.get(id)?.trail ?? card.place ?? [],
        fromPosition: lastPlaces.get(id)?.position
      };
    });
  });

  function rememberPlaces(now: Social) {
    const here = everyone(now);
    for (const id of lastPlaces.keys()) if (!here.some((one) => one.id === id)) lastPlaces.delete(id);
    for (const { id, card } of here) {
      if (!card.place) lastPlaces.delete(id);
      else if (card.jump?.phase !== "traveling" && (card.pos || locate(card.place))) lastPlaces.set(id, { trail: card.place, position: card.pos });
    }
  }

  /** Counts the requests: the answer to an older one is dropped. */
  let asked = 0;

  const party = $derived(social?.party ?? null);
  const together = $derived(party ? onMyMission(social?.me ?? null, party.members) : 0);
  const colours = $derived(party ? partyColours(party) : { me: MY_COLOUR });
  const teams = $derived(social && party?.teams.length ? teamViews(party, social.me, social.now) : []);

  /** The name of a member's team; "" without one, or once they are gone. */
  function teamOf(id: string): string {
    const team = id === "me" ? party?.team : party?.members.find((member) => member.id === id)?.team;
    return party?.teams.find((one) => one.id === team)?.name ?? "";
  }

  async function ask(path: string, body?: unknown): Promise<void> {
    const turn = ++asked;
    const response = await fetch(`/api/social${path}`, body === undefined ? undefined : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    if (turn !== asked) return;
    if (!social) name = data.choices.name ?? "";
    rememberPlaces(data);
    social = data;
  }

  async function act(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    problem = "";
    copied = "";
    try {
      await action();
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
  }

  function refresh() {
    // The state's own strip says when the app does not answer.
    if (!busy && !document.hidden) ask("").catch(() => undefined);
  }

  $effect(() => {
    void status?.revision;
    untrack(refresh);
  });

  $effect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  });

  async function share(change: Partial<Choices>) {
    if (social) await ask("/share", { ...social.choices, ...change });
  }

  /** The name typed, when it is not saved yet: a click on a button comes before the field says it changed. */
  async function saveName() {
    if (social && name.trim() !== (social.choices.name ?? "")) {
      await share({ name: name.trim() || null });
      name = social.choices.name ?? "";
    }
  }

  const create = () => act(async () => {
    await saveName();
    await ask("/create", {});
  });

  const join = () => act(async () => {
    await saveName();
    await ask("/join", { code });
    code = "";
  });

  const leave = () => act(async () => {
    await ask("/leave", {});
    sharing = false;
    arranging = false;
  });

  /** The party server answers a moment later: the state's revision then says so. */
  const changeTeams = (change: TeamChange) => act(() => ask("/team", change)).then(refresh);

  async function copy(text: string) {
    copied = (await copyText(text)) ? "COPIED" : "COULD NOT COPY";
  }
</script>

<svelte:document onvisibilitychange={refresh} />

{#snippet mate(card: MemberCard, colour: string, you: boolean, seen: number, now: number)}
  <MemberCardView {card} {colour} {you} {seen} {now} {shipImages} {shipImagesCleared} />
{/snippet}

{#snippet shared(now: Social)}
  <article class="card share">
    <div class="card-header"><h2>WHAT I SHARE</h2></div>
    <div class="body">
      <label class="option">
        <span><b>My name in the party</b><small>{now.gameName ? "Leave it empty for your name in the game" : "Only your party sees it"}</small></span>
        <input
          class="field"
          bind:value={name}
          maxlength={MAX_NAME}
          placeholder={now.gameName ?? "Your name"}
          spellcheck="false"
          autocomplete="off"
          onchange={() => act(saveName)}
        />
      </label>
      {#each SHARES as { id, label, hint } (id)}
        <label class="option">
          <span><b>{label}</b><small>{hint}</small></span>
          <input type="checkbox" checked={now.choices[id]} disabled={busy} onchange={(event) => act(() => share({ [id]: event.currentTarget.checked }))} />
        </label>
      {/each}
    </div>
  </article>
  <div class="preview">
    <h2>WHAT YOUR FRIENDS SEE</h2>
    {#if now.me}
      {@render mate(now.me, MY_COLOUR, false, now.now, now.now)}
      <p class="small">Turn something off, and it is gone from here and from your card on their screens. What LATEST NEWS said before stays there.</p>
    {:else}
      <p class="small">Write your name first.</p>
    {/if}
  </div>
{/snippet}

<div id="social-panel" class="social" role="tabpanel" aria-labelledby="social-tab" tabindex="0">
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if social && party}
    <section class="strip">
      <span class="caption">PARTY CODE</span>
      <strong class="code">{codeText(party.code)}</strong>
      <button class="button accent-button" onclick={() => copy(codeText(party.code))}>{copied || "COPY"}</button>
      <span class="stat"><b>{party.members.length + 1}</b> OF {MAX_MEMBERS}</span>
      <span class="stat"><b>{togetherText(party.since, social.now)}</b> TOGETHER</span>
      {#if together}<span class="stat"><b>{together}</b> ON YOUR MISSION</span>{/if}
      <span class="space"></span>
      <span class="link" class:good={party.connected} role="status">{party.connected ? "PARTY CONNECTED" : "CONNECTION LOST · COMING BACK…"}</span>
      {#if party.leading}<button class="button accent-button" onclick={() => (arranging = true)}>TEAMS</button>{/if}
      <button class="button" aria-expanded={sharing} onclick={() => (sharing = !sharing)}>{sharing ? "DONE" : "WHAT I SHARE"}</button>
      <button class="button leave" disabled={busy} onclick={leave}>LEAVE</button>
    </section>
    {#if sharing}
      <div class="columns">{@render shared(social)}</div>
    {/if}
    {#if arranging && party.leading}
      <TeamsPanel {party} myName={social.me?.name ?? "You"} {busy} {problem} onchange={changeTeams} onclose={() => (arranging = false)} />
    {/if}
    <div class="together">
      <div class="left" bind:clientWidth={width}>
        {#if teams.length}
          <div class="teams" style:--columns={columns}>
            {#each teams as team (team.id)}
              <section class="team" style:--team={teamColour(team.id)} style:--wide={Math.max(1, Math.min(columns, team.people.length))} aria-label={team.name}>
                <header>
                  <h2 title={team.name}>{team.name}</h2>
                  <span>{team.people.length} {team.people.length === 1 ? "MEMBER" : "MEMBERS"}{team.mine && team.id !== null ? " · YOUR TEAM" : ""}</span>
                  {#if team.trouble}<b>{team.trouble} IN TROUBLE</b>{/if}
                  {#if team.id !== null}
                    <button class="button" class:accent-button={!team.mine} disabled={busy || !party.connected} onclick={() => changeTeams({ do: "pick", team: team.mine ? null : team.id })}>{team.mine ? "LEAVE TEAM" : "JOIN"}</button>
                  {/if}
                </header>
                {#if team.people.length}
                  <div class="crew">
                    {#each team.people as { id, card, seen } (id)}
                      {@render mate(card, colours[id], id === "me", seen, social.now)}
                    {/each}
                  </div>
                {:else}
                  <p class="nobody">Nobody in this team yet</p>
                {/if}
              </section>
            {/each}
          </div>
        {:else}
          <div class="mates">
            {#if social.me}{@render mate(social.me, colours.me, true, social.now, social.now)}{/if}
            {#each party.members as { id, card, seen } (id)}
              {@render mate(card, colours[id], false, seen, social.now)}
            {/each}
          </div>
        {/if}
        {#if party.members.length === 0}<p class="small">Nobody else yet: give the code to your friends. Until one comes, only your name is sent.</p>{/if}
        {#if shipImages}<p class="credit">SHIP PICTURES: FLEETYARDS.NET</p>{/if}
      </div>
      <aside>
        <PartyMap people={travellers} kinds={social.placeKinds} {busy} onposition={() => act(() => ask("/position", {}))} />
        <article class="card">
          <div class="card-header"><h2>LATEST NEWS</h2></div>
          <ol class="news">
            {#each party.news as { at, id, name, text } (`${at} ${id} ${text}`)}
              {@const team = teamOf(id)}
              <li>
                <time>{clockText(at)}</time>
                <i style:background={colours[id] ?? "var(--muted)"}></i>
                {#if team}<em style:--team={colours[id]}>{team}</em>{/if}
                <b title={name}>{id === "me" ? "You" : name}</b>
                <span title={text}>{text}</span>
              </li>
            {/each}
          </ol>
        </article>
      </aside>
    </div>
  {:else if social}
    {#if social.lost}<p class="problem" role="status">{social.lost}</p>{/if}
    <div class="columns">
      <div class="doors">
        <article class="card">
          <div class="card-header"><h2>START A PARTY</h2></div>
          <div class="body">
            <p>You get a code. Give it to your friends: they see your card, and you see theirs.</p>
            <button class="button accent-button big" disabled={busy} onclick={create}>CREATE A PARTY</button>
          </div>
        </article>
        <article class="card">
          <div class="card-header"><h2>JOIN FRIENDS</h2></div>
          <form class="body" onsubmit={(event) => { event.preventDefault(); void join(); }}>
            <p>Paste the code a friend gave you.</p>
            <div class="row">
              <input class="field" bind:value={code} maxlength="40" aria-label="Party code" placeholder="K7QM 4RXW 2P" spellcheck="false" autocomplete="off" />
              <button class="button accent-button big" disabled={busy || !code.trim()}>JOIN</button>
            </div>
          </form>
        </article>
        <article class="card">
          <div class="card-header"><h2>PRIVACY</h2></div>
          <p class="body small">Nothing is sent outside a party, and only your name while you are alone in one. With others, only the people with the code see you. Nothing is kept: the party is gone when the last one leaves.</p>
        </article>
      </div>
      {@render shared(social)}
    </div>
  {/if}
</div>

<style>
  .social {
    display: grid;
    align-content: start;
    gap: 12px;
  }

  p {
    margin: 0;
    line-height: 1.45;
  }

  .columns {
    display: grid;
    align-items: start;
    gap: 14px;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  }

  .doors {
    display: grid;
    gap: 14px;
  }

  .body {
    padding: 14px 16px;
  }

  .body > p + * {
    margin-top: 14px;
  }

  .small,
  small {
    color: var(--muted);
    font-size: 0.82rem;
  }

  .big {
    min-height: 38px;
    padding: 0 18px;
  }

  .row {
    display: flex;
    gap: 8px;
  }

  .field {
    min-width: 0;
    padding: 8px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.9rem var(--font-mono);
  }

  .row .field {
    flex: 1;
  }

  .problem {
    padding: 10px 14px;
    border: 1px solid color-mix(in srgb, var(--error) 50%, var(--edge));
    border-radius: calc(6px * var(--round));
    color: var(--error);
  }

  .strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    padding: 9px 14px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .caption,
  .stat,
  .link {
    color: var(--muted);
    font: 600 0.66rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .code {
    color: var(--accent-bright);
    font: 700 1.15rem var(--font-mono);
    letter-spacing: 0.06em;
    user-select: all;
  }

  .stat b {
    color: var(--text);
    font-size: 0.95rem;
  }

  .link {
    color: var(--warning);
  }

  .link.good {
    color: var(--signal);
  }

  .space {
    flex: 1;
  }

  .leave {
    border-color: color-mix(in srgb, var(--error) 45%, var(--edge));
    color: var(--error);
  }

  .option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 11px 0;
    border-bottom: 1px solid var(--edge-soft);
  }

  .option:first-child {
    padding-top: 0;
  }

  .option:last-child {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .option small {
    display: block;
    margin-top: 2px;
  }

  .option .field {
    width: 190px;
  }

  .option input[type="checkbox"] {
    width: 18px;
    height: 18px;
    flex: none;
    accent-color: var(--accent);
  }

  /* The cards, then the map on their right, or under them in a narrow window. */
  .together {
    display: grid;
    align-items: start;
    gap: 12px;
    grid-template-columns: minmax(0, 1fr) clamp(400px, 38%, 540px);
  }

  .left,
  aside {
    display: grid;
    min-width: 0;
    gap: 12px;
  }

  aside .card-header {
    min-height: 32px;
    padding: 0 9px;
  }

  /* About ten lines, then it scrolls. */
  .news {
    max-height: 250px;
    margin: 0;
    padding: 8px 12px;
    overflow-y: auto;
    list-style: none;
  }

  .news li {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 0.8rem;
    line-height: 1.65;
    white-space: nowrap;
  }

  .news time {
    color: var(--muted);
    font: 600 0.68rem var(--font-mono);
  }

  .news i {
    width: 9px;
    height: 9px;
    flex: none;
    border-radius: 50%;
  }

  .news b {
    flex: none;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .news span {
    overflow: hidden;
    color: var(--muted);
    text-overflow: ellipsis;
  }

  @media (max-width: 900px) {
    .together {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .mates {
    display: grid;
    gap: 10px;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr));
  }

  /* As many columns as fit; a team takes one for each of its cards, and small ones fill the holes. */
  .teams {
    display: grid;
    gap: 14px 10px;
    grid-auto-flow: dense;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  }

  .team {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 8px;
    grid-column: span var(--wide);
  }

  .team > header {
    display: flex;
    min-height: 40px;
    align-items: center;
    gap: 9px;
    padding: 4px 6px 4px 10px;
    border: 1px solid color-mix(in srgb, var(--team) 45%, var(--edge));
    border-left: 4px solid var(--team);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--team) 9%, var(--panel));
  }

  .team h2 {
    margin: 0;
    overflow: hidden;
    color: color-mix(in srgb, var(--team) var(--team-ink, 55%), var(--text));
    font: 700 0.84rem var(--font-mono);
    letter-spacing: 0.06em;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .team > header span,
  .team > header b {
    overflow: hidden;
    color: var(--muted);
    font: 600 0.56rem var(--font-mono);
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .team > header b {
    flex: none;
    color: var(--error);
  }

  .team > header .button {
    min-height: 28px;
    flex: none;
    margin-left: auto;
    padding: 0 10px;
    font-size: 0.6rem;
  }

  .crew {
    display: grid;
    flex: 1;
    gap: 10px;
    grid-template-columns: repeat(var(--wide), minmax(0, 1fr));
  }

  .nobody {
    display: grid;
    min-height: 90px;
    flex: 1;
    place-items: center;
    border: 1px dashed var(--edge);
    border-radius: calc(6px * var(--round));
    color: var(--muted);
    font-size: 0.78rem;
  }

  .news em {
    flex: none;
    padding: 0 5px;
    border: 1px solid color-mix(in srgb, var(--team) 50%, var(--edge));
    border-radius: calc(3px * var(--round));
    color: color-mix(in srgb, var(--team) var(--team-ink, 55%), var(--text));
    font: 700 0.54rem/1.6 var(--font-mono);
    text-transform: uppercase;
  }

  .preview {
    display: grid;
    max-width: 360px;
    gap: 8px;
  }

  .preview h2 {
    margin: 0;
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .credit {
    color: color-mix(in srgb, var(--background) 24%, var(--muted));
    font: 0.5rem var(--font-mono);
    letter-spacing: 0.08em;
    text-align: right;
  }
</style>
