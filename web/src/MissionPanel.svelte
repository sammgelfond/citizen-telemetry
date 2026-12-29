<script lang="ts">
  import {
    END_LABELS,
    missionFocus,
    missionKind,
    missionTitle,
    progressText,
    recentEnd,
    rewardNames,
    rewardTitle,
    timeLeft,
    wantedFrom,
    type MissionInfo,
    type MissionsState
  } from "./missions";

  /**
   * The MISSIONS card: the tracked mission in big with its objective, the other active missions,
   * and the last ended ones. Read from the game's Game.log by the server, so it works even with the
   * stream off; when the stream names the tracked contract (PTU and later), that one is tracked, with
   * its progress and time left. The blueprints a mission can give come from the game's files (rewards.rs). `brief`: show
   * the contract's brief under the objectives, and open the list of the blueprints (the DASHBOARD; not the cockpit, where
   * the card is scaled to fit its widget).
   */
  let { missions, brief = true }: { missions: MissionsState; brief?: boolean } = $props();

  // The end banner shows for a while after a mission ends: the clock moves it on.
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 5000);
    return () => clearInterval(timer);
  });

  const view = $derived(missionFocus(missions));
  /** The mission whose whole list of blueprints is open. */
  let opened = $state<string | null>(null);
  const ended = $derived(recentEnd(missions, now));
  // The mission in the banner is not listed again under it.
  const recent = $derived(view.recent.filter((mission) => mission.id !== ended?.id));

  const MARKS: Record<string, string> = { completed: "✓", failed: "✗", abandoned: "–", ended: "–", active: "›" };
  const mark = (state: string) => MARKS[state] ?? "›";
  const endLabel = (mission: MissionInfo) => (mission.state === "active" ? "" : END_LABELS[mission.state]);
  // The objectives worth showing under the big title: the last few, the one in progress last.
  const steps = (mission: MissionInfo) => mission.objectives.slice(-4);
  // The brief's blank lines become a small gap between paragraphs, not a whole empty line.
  const paragraphs = (text: string) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
</script>

<div class="mission-card" class:closed={missions.gameClosed}>
  {#if !missions.available}
    <div class="activity-empty">
      <span class="activity-pulse"></span>
      <strong>NO GAME LOG</strong>
      <small>Star Citizen's Game.log was not found.</small>
    </div>
  {:else}
    {#if ended}
      <div class={`mission-banner ${ended.state}`} role="status">
        <strong>{endLabel(ended)}</strong>
        <span>{missionTitle(ended)}</span>
      </div>
    {/if}

    {#if view.focus}
      {@const focus = view.focus}
      <section class="mission-focus" aria-label="Tracked mission">
        <small class="mission-tag">{focus.tracked ? "TRACKED" : "ACTIVE"}{missionKind(focus) ? ` · ${missionKind(focus)}` : ""}</small>
        <h3>{missionTitle(focus)}</h3>
        {#if progressText(focus) || timeLeft(focus.endsAt, now)}
          <small class="mission-meta">{#each [progressText(focus), timeLeft(focus.endsAt, now)].filter(Boolean) as part, index (index)}{index ? " · " : ""}<span>{part}</span>{/each}</small>
        {/if}
        {#if steps(focus).length}
          <ol class="mission-steps">
            {#each steps(focus) as step, index (index)}
              <li class={step.state}><i>{mark(step.state)}</i><span>{step.text}</span></li>
            {/each}
          </ol>
        {/if}
        {#if !focus.objective}
          <p class="mission-waiting">No objective shown yet{focus.tracked ? "." : ": track it in the mobiGlas."}</p>
        {/if}
        {#each focus.rewards ?? [] as reward, index (index)}
          {@const names = rewardNames(reward)}
          {@const open = brief && opened === focus.id}
          <div class="mission-reward" class:wanted={names.first[0].wanted}>
            <small>{rewardTitle(reward)}</small>
            <ul>
              {#each open ? [...names.first, ...names.others] : names.first as blueprint (blueprint.name)}
                <li class:wanted={blueprint.wanted} class:received={blueprint.received} title={blueprint.wanted ? "You want this one" : blueprint.received ? "You have it already" : undefined}>
                  <i>{blueprint.wanted ? "★" : blueprint.received ? "✓" : "·"}</i><span>{blueprint.name}</span>
                </li>
              {/each}
            </ul>
            {#if names.others.length}
              {#if brief}
                <button aria-expanded={open} onclick={() => (opened = open ? null : focus.id)}>{open ? "show less" : `and ${names.others.length} other${names.others.length > 1 ? "s" : ""} ›`}</button>
              {:else}
                <p>and {names.others.length} other{names.others.length > 1 ? "s" : ""}</p>
              {/if}
            {/if}
          </div>
        {/each}
        {#if brief && focus.description}
          <!-- Plain text only: line breaks kept by CSS, never read as HTML. -->
          <div class="mission-brief" aria-label="Contract brief">
            {#each paragraphs(focus.description) as paragraph, index (index)}
              <p>{paragraph}</p>
            {/each}
          </div>
        {/if}
      </section>
    {:else if !ended}
      <div class="activity-empty">
        <span class="activity-pulse"></span>
        <strong>{missions.gameClosed ? "GAME CLOSED" : "NO ACTIVE MISSION"}</strong>
        <small>{missions.gameClosed ? "Missions end when you quit." : "Accept a contract in the mobiGlas."}</small>
      </div>
    {/if}

    {#if view.others.length}
      <ul class="mission-list" aria-label="Other active missions">
        {#each view.others as mission (mission.id)}
          <li>
            <i>›</i>
            <div>
              <strong>{#if wantedFrom(mission).length}<b class="mission-star" title={`Can give ${wantedFrom(mission).join(", ")}`}>★</b>{" "}{/if}{missionTitle(mission)}</strong>
              <small>{mission.objective ?? missionKind(mission)}</small>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    {#if recent.length}
      <ul class="mission-list ended" aria-label="Last ended missions">
        {#each recent as mission (mission.id)}
          <li class={mission.state}>
            <i>{mark(mission.state)}</i>
            <div><strong>{missionTitle(mission)}</strong><small>{endLabel(mission)}</small></div>
          </li>
        {/each}
      </ul>
    {/if}

    {#if missions.gameClosed && view.focus}
      <p class="mission-waiting">GAME CLOSED · these missions may be gone.</p>
    {/if}
  {/if}
</div>
