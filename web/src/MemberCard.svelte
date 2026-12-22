<script lang="ts">
  import { awayText, clockText, hurtText, jumpView, levels, makerName, problemOf, seatText, shieldsOff, silentText, type MemberCard } from "./social";
  import { positionText } from "./partyMap";
  import { arcLeft, levelTone, shieldArcs, shieldQuadrants, shipImageUrl, SHIELD_QUADRANTS } from "./visuals";
  import ShipHolo from "./visuals/ShipHolo.svelte";
  import BodyFigure from "./visuals/BodyFigure.svelte";

  /** One member of the party: the ship in its shields, or the body on foot, then where they are and their mission. */
  let {
    card,
    colour,
    you = false,
    seen,
    now,
    shipImages,
    shipImagesCleared = 0
  }: {
    card: MemberCard;
    colour: string;
    you?: boolean;
    /** When the card came, and the time now: a jump counts down, and an old card says so. */
    seen: number;
    now: number;
    /** The player allows ship pictures. */
    shipImages: boolean;
    shipImagesCleared?: number;
  } = $props();

  const CENTRE = 60;
  const RING = 54;
  const arcs = shieldArcs(SHIELD_QUADRANTS, 12);

  const silent = $derived(silentText(seen, now));
  const problem = $derived(silent ? null : problemOf(card));
  const bars = $derived(levels(card));
  const jump = $derived(jumpView(card, seen, now));
  const onFoot = $derived(card.posture === "foot" || card.posture === "eva");
  const title = $derived(onFoot ? (card.posture === "foot" ? "On foot" : "Outside, in space") : (card.ship?.name ?? ""));
  const maker = $derived(onFoot || !card.ship ? "" : makerName(card.ship.class));
  /** A position given says more than "Near …". */
  const given = $derived(positionText(card.place ?? [], card.pos));
  const place = $derived(given ? [...(card.place ?? []).filter((step) => !step.startsWith("Near ")), given] : (card.place ?? []));
  const away = $derived(awayText(card));
  const empty = $derived(!title && !bars.length && !place.length && !jump && !card.mission);

  // The shields' ring only when they are shared; one face alone is the whole bubble.
  const faces = $derived(card.faces?.length ? shieldQuadrants(card.faces) : null);
  const hullTone = $derived(levelTone(card.hull ?? null));
  const image = $derived(onFoot || !card.ship ? null : shipImageUrl(card.ship.class, shipImages, shipImagesCleared));
  let failedImage = $state<string | null>(null);
  const picture = $derived(image !== failedImage ? image : null);
</script>

<article class="card mate" class:problem-warn={problem?.tone === "caution"} class:problem-bad={problem?.tone === "danger"}>
  <div class="card-header">
    <i class="dot" style:background={colour}></i>
    <h2 title={card.name}>{card.name}</h2>
    {#if you}<em>YOU</em>{/if}
    {#if problem}<b class="alert">{problem.label} {problem.value}%</b>{/if}
    <span class="seat" class:silent={silent !== null}>{silent ?? seatText(card)}</span>
  </div>
  <div class="inside" class:old={silent !== null}>
    {#if away}
      <div class="away">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {#if card.game === "off"}<path d="M12 3v9M6.6 6.6a7.6 7.6 0 1 0 10.8 0" />
          {:else if card.game === "menu"}<path d="M4 6h16M4 12h16M4 18h16" />
          {:else}<path d="M6 3h12M6 21h12M7.5 3c0 5 9 5 9 9s-9 4-9 9M16.5 3c0 5-9 5-9 9s9 4 9 9" />{/if}
        </svg>
        <strong>{away.title}</strong>
        <small>{away.hint}</small>
      </div>
    {:else if empty}
      <p class="nothing">Nothing to show: nothing is shared.</p>
    {:else}
      {#if onFoot}
        <div class="drawing body"><BodyFigure hurt={card.injuries} tone={levelTone(card.health ?? null)} floor={card.posture === "foot"} /></div>
      {:else if card.ship || faces}
        <div class="drawing">
          {#if picture}
            <!-- A layer of its own: the ring changes with the values, the tinted picture does not. -->
            <svg class="picture" viewBox="0 0 120 120" aria-hidden="true">
              <ShipHolo
                src={picture}
                cx={CENTRE}
                cy={CENTRE}
                size={faces ? 76 : 112}
                tone={hullTone === "caution" || hullTone === "danger" ? hullTone : "bright"}
                onfail={() => (failedImage = picture)}
              />
            </svg>
          {/if}
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {#if !picture}<path class={`shape tone-${hullTone}`} d="M60 30 68 52 88 64 84 74 68 70 65 84H55L52 70 36 74 32 64 52 52Z" />{/if}
            {#each faces ? arcs : [] as arc (arc.index)}
              {@const level = faces?.[arc.index] ?? null}
              {@const left = arcLeft(arc, level ?? 0)}
              <circle class="back" cx={CENTRE} cy={CENTRE} r={RING} pathLength="360" stroke-dasharray={`${arc.span} 360`} transform={`rotate(${arc.start - 90} ${CENTRE} ${CENTRE})`} />
              {#if level}
                <circle class={`tone-${shieldsOff(card) ? "off" : levelTone(level)}`} cx={CENTRE} cy={CENTRE} r={RING} pathLength="360" stroke-dasharray={`${left.span} 360`} transform={`rotate(${left.start - 90} ${CENTRE} ${CENTRE})`} />
              {/if}
            {/each}
          </svg>
        </div>
      {/if}
      <div class="who">
        {#if title}<strong {title}>{title}</strong>{/if}
        {#if maker}<small>{maker}</small>{/if}
        {#each bars as bar (bar.label)}
          <div class={`level tone-${bar.tone}`}>
            <span>{bar.label}</span>
            <div class="track"><i style:width={`${bar.value}%`}></i></div>
            <b>{bar.tone === "off" && bar.value === 0 ? "OFF" : `${bar.value}%`}</b>
          </div>
        {/each}
      </div>
      <div class="lines">
        {#if card.injuries?.length}
          <p class="hurt" title={hurtText(card.injuries)}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5h4V6h3.5v4H10v3.5H6V10H2.5V6H6Z" /></svg>
            <span>{hurtText(card.injuries)}</span>
          </p>
        {/if}
        {#if place.length}
          <p title={place.join(" › ")}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5S3 9.6 3 6.3a5 5 0 0 1 10 0C13 9.6 8 14.5 8 14.5Z" /><circle cx="8" cy="6.3" r="1.7" /></svg>
            <!-- The place itself stays readable when there is no room for the rest. -->
            {#if place.length > 1}<span class="around">{place.slice(0, -1).join(" › ")} ›</span>{/if}
            <b>{place.at(-1)}</b>
            {#if given && card.pos}<time title="When this position was given">{clockText(card.pos.at)}</time>{/if}
          </p>
        {/if}
        {#if jump}
          <p class="jump" title={jump.text}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h9M8 4l4 4-4 4M14 3v10" /></svg>
            <span>{jump.text}</span>
            {#if jump.left}<time>{jump.left}</time>{/if}
          </p>
        {/if}
        {#if card.mission}
          <p title={card.mission.title}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 14V2.5h8L10 5.5l2 3H4" /></svg>
            <span>{card.mission.title}</span>
            {#if card.mission.total !== null}<time>{card.mission.done ?? 0} / {card.mission.total}</time>{/if}
          </p>
        {/if}
      </div>
    {/if}
  </div>
</article>

<style>
  .card-header {
    min-height: 32px;
    padding: 0 9px;
  }

  .card-header h2 {
    flex: 0 1 auto;
    color: var(--text);
    font-size: 0.72rem;
    letter-spacing: 0.04em;
  }

  .dot {
    width: 9px;
    height: 9px;
    flex: none;
    border-radius: 50%;
  }

  em {
    padding: 1px 5px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-radius: calc(3px * var(--round));
    color: var(--accent-bright);
    font: 600 0.52rem var(--font-mono);
  }

  .alert {
    padding: 2px 6px;
    border-radius: calc(3px * var(--round));
    background: var(--problem);
    color: var(--panel-deep);
    font: 700 0.56rem var(--font-mono);
    white-space: nowrap;
  }

  .seat {
    margin-left: auto;
    color: var(--muted);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.06em;
    white-space: nowrap;
  }

  .seat.silent {
    color: var(--warning);
  }

  .inside {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .old {
    opacity: 0.42;
  }

  .away {
    display: grid;
    margin: auto;
    padding: 24px 8px;
    gap: 6px;
    justify-items: center;
    text-align: center;
  }

  .away svg {
    width: 46px;
    height: 46px;
    margin-bottom: 6px;
    fill: none;
    stroke: var(--muted);
    stroke-linecap: round;
    stroke-width: 1.4;
  }

  .away strong {
    font: 700 1.05rem var(--font-display);
  }

  .away small {
    color: var(--muted);
    font-size: 0.78rem;
  }

  .nothing {
    margin: auto;
    padding: 24px 8px;
    color: var(--muted);
    font-size: 0.82rem;
    text-align: center;
  }

  .drawing {
    position: relative;
    height: 150px;
  }

  .drawing > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  /* The picture has room above the head and under the feet. */
  .drawing.body {
    display: grid;
    height: 186px;
    justify-content: center;
    margin: -16px 0 -8px;
  }

  .picture {
    will-change: transform;
  }

  circle {
    fill: none;
    stroke-width: 5;
  }

  .back {
    stroke: color-mix(in srgb, var(--panel-deep) 40%, var(--edge));
  }

  .tone-good { --tone: var(--signal); }
  .tone-caution { --tone: var(--warning); }
  .tone-danger { --tone: var(--error); }
  .tone-off { --tone: var(--muted); }

  circle:not(.back) {
    stroke: var(--tone);
  }

  .shape {
    fill: color-mix(in srgb, var(--tone, var(--accent)) 14%, var(--panel));
    stroke: var(--tone, var(--accent));
    stroke-linejoin: round;
    stroke-width: 1.5;
  }

  .who {
    display: grid;
    gap: 4px;
  }

  .who strong {
    overflow: hidden;
    font: var(--display-weight) 1.12rem/1.15 var(--font-display);
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .who small {
    margin-bottom: 4px;
    color: var(--muted);
    font: 500 0.62rem var(--font-mono);
    text-align: center;
  }

  .level {
    display: grid;
    align-items: center;
    gap: 8px;
    grid-template-columns: 3.7rem minmax(0, 1fr) 2.4rem;
  }

  .level span {
    color: var(--muted);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .level b {
    font: 700 0.72rem var(--font-mono);
    text-align: right;
  }

  .level:not(.tone-good) b {
    color: var(--tone);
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
    background: var(--tone);
  }

  .lines {
    margin-top: auto;
  }

  .lines p {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 7px;
    margin: 0;
    padding: 7px 0;
    border-top: 1px solid var(--edge-soft);
    font-size: 0.8rem;
  }

  .lines p:last-child {
    padding-bottom: 0;
  }

  .lines svg {
    width: 14px;
    height: 14px;
    flex: none;
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.4;
  }

  .lines svg circle {
    stroke: inherit;
    stroke-width: inherit;
  }

  .lines span,
  .lines b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lines span {
    flex: 0 1 auto;
  }

  .lines b {
    flex: 0 2 auto;
    min-width: 40%;
  }

  .lines .around {
    flex-shrink: 9;
    color: var(--muted);
  }

  .lines time {
    margin-left: auto;
    color: var(--accent-bright);
    font: 700 0.68rem var(--font-mono);
    white-space: nowrap;
  }

  .hurt {
    color: var(--error);
  }

  .hurt svg {
    stroke: var(--error);
  }

  .jump,
  .jump time {
    color: var(--ink-night);
  }

  .jump svg {
    stroke: var(--ink-night);
  }
</style>
