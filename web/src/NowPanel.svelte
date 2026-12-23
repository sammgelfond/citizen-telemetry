<script lang="ts">
  import { onlinePowerSystems, percent, POWER_SYSTEMS, QUANTUM_PATH } from "./dashboard";
  import { num, type Tone } from "./instruments";
  import { locationView } from "./location";
  import { durationText, sessionMs, type SessionSummary } from "./logbook";
  import { missionFocus, missionTitle, timeLeft, type MissionsState } from "./missions";
  import { clockText, COMBAT_HOLD_MS, faults, jumpLeft, nowMoment, shieldSides, threat, weakestSide } from "./now";
  import { quantumView } from "./quantum";
  import { countermeasureAmount, recordsAt } from "./weapons";
  import { deploymentPhase, levelTone, shieldPercent, shipDisplayName } from "./visuals";

  /** NOW: one card for the moment. A place and an objective in a quiet flight; the shields in a fight; the time left in a jump… */
  let {
    values,
    missions,
    session = null
  }: {
    values: Record<string, string | number | boolean | null>;
    missions: MissionsState;
    session?: SessionSummary | null;
  } = $props();

  type Box = { name: string; text: string; tone?: Tone };

  const I = "vehicle.state.flight.instruments.";
  const S = "vehicle.state.flight.state.";
  const now = $derived(nowMoment(values));

  // A fight stays on the card a moment after its last sign.
  let fighting = $state(false);
  $effect(() => {
    if (now === "combat") {
      fighting = true;
      return;
    }
    if (now === "none" || now === "away") fighting = false;
    const timer = setTimeout(() => (fighting = false), COMBAT_HOLD_MS);
    return () => clearTimeout(timer);
  });
  const moment = $derived(fighting && now !== "none" && now !== "away" ? "combat" : now);

  let clock = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (clock = Date.now()), 5000);
    return () => clearInterval(timer);
  });

  // --- the readings
  const hull = $derived(num(values["vehicle.state.health"]));
  const hullLevel = $derived(hull !== null && hull > 0 ? percent(hull) : null);
  const shields = $derived(shieldPercent(values["vehicle.state.shields.level"]));
  const boost = $derived(percent(values[`${I}boost.reserves`]));
  const decoys = $derived(countermeasureAmount(recordsAt("weapons.countermeasures.", values), "COUNTERMEASURE_TYPE_DECOY"));
  const place = $derived(locationView(values));
  const ship = $derived(shipDisplayName(values["vehicle.state.name"]) ?? shipDisplayName(values["vehicle.state.class_name"]));
  const mission = $derived(missions.gameClosed ? null : missionFocus(missions).focus);
  const sides = $derived(shieldSides(values));
  const weakest = $derived(weakestSide(values));
  const broken = $derived(faults(values));
  const travel = $derived(quantumView(values));
  const left = $derived(jumpLeft(values));
  const ground = $derived(num(values[`${I}radar_altitude`]));
  const vertical = $derived(num(values[`${I}vertical_speed_indicator`]));
  const speed = $derived(num(values[`${I}speed`]));
  const gear = $derived(deploymentPhase(values[`${S}gear`]));
  const vtol = $derived(deploymentPhase(values[`${S}vtol`]));

  // Where a jump started and how long it was: the game only says what is left. The bar never goes back.
  let from = $state<string | null>(null);
  let done = $state(0);
  let longest = 0;
  $effect(() => {
    if (travel?.phase !== "traveling") {
      longest = 0;
      if (done !== 0) done = 0;
      if (place?.place) from = place.around.at(-1) ?? place.place;
      return;
    }
    const rest = left.metres ?? left.eta;
    if (rest === null) return;
    longest = Math.max(longest, rest);
    const next = longest > 0 ? 100 * (1 - rest / longest) : 0;
    if (next > done) done = next;
  });

  const share = (level: number | null) => (level === null ? "—" : `${Math.round(level)}%`);
  const toneOf = (level: number | null): Tone => ({ good: "good", caution: "warn", danger: "bad", none: "muted" } as const)[levelTone(level)];
  const lowTone = (level: number | null): Tone => (toneOf(level) === "good" ? "muted" : toneOf(level));
  const low = (level: number | null, limit: number): Tone => (level !== null && level < limit ? "warn" : "muted");
  const signed = (value: number | null) => (value === null ? "—" : `${value > 0.05 ? "+" : ""}${(Math.abs(value) < 0.05 ? 0 : value).toFixed(1)} m/s`);

  const played = $derived<Box>({ name: "PLAYED", text: session ? durationText(sessionMs(session)) : "—" });
  const jumps = $derived<Box>({ name: "JUMPS", text: session ? String(session.quantum) : "—" });

  /** Three at most, the most useful first. */
  const quiet = $derived.by<Box[]>(() => {
    const boxes: Box[] = [];
    const time = mission && timeLeft(mission.endsAt, clock);
    if (time) boxes.push({ name: "TIME LEFT", text: time.replace("ENDS IN ", "") });
    if (mission?.progress) boxes.push({ name: "DONE", text: `${mission.progress.done} of ${mission.progress.total}` });
    const air = values["actor.environment.breathable_atmosphere"];
    if (typeof air === "boolean") boxes.push({ name: "AIR", text: air ? "GOOD" : "NONE", tone: air ? "good" : "bad" });
    return [...boxes, played, jumps].slice(0, 3);
  });
</script>

{#snippet boxes(list: Box[])}
  <div class="boxes">
    {#each list as box (box.name)}<div class={box.tone ?? "muted"}><small>{box.name}</small><strong>{box.text}</strong></div>{/each}
  </div>
{/snippet}

{#snippet bar(level: number | null, tone: Tone)}
  <div class="track {tone}"><b style={`width:${level ?? 0}%`}></b></div>
{/snippet}

<div class="now">
  {#if moment === "none"}
    <div class="empty"><strong>WAITING FOR THE GAME</strong><small>This card follows what you do.</small></div>
  {:else if moment === "combat"}
    <div class="fight">
      <div>
        <small>{weakest ? (weakest.name === "ALL" ? "SHIELDS" : `${weakest.name} SHIELD`) : "SHIELDS"}</small>
        <strong class="big {toneOf(weakest?.level ?? shields)}">{Math.round(weakest?.level ?? shields ?? 0)}<u>%</u></strong>
      </div>
      <div class="sides">
        {#each sides as side (side.name)}
          <span>{side.name}</span>{@render bar(side.level, toneOf(side.level))}<b class={lowTone(side.level)}>{share(side.level)}</b>
        {/each}
      </div>
    </div>
    {@render boxes([
      { name: "HULL", text: share(hullLevel), tone: lowTone(hullLevel) },
      { name: "BOOST", text: share(boost), tone: low(boost, 25) },
      { name: "DECOYS", text: decoys === null ? "—" : String(decoys), tone: decoys === 0 ? "bad" : "muted" }
    ])}
  {:else if moment === "fault"}
    <div class="alert"><small>{broken.slice(0, 3).join(" · ")}</small><strong>{broken.length > 1 ? `${broken.length} ALERTS` : "ALERT"}</strong></div>
    <div class="line"><span>HULL</span>{@render bar(hullLevel, toneOf(hullLevel))}<b class={lowTone(hullLevel)}>{share(hullLevel)}</b></div>
    {@render boxes([
      { name: "POWERED", text: `${onlinePowerSystems(values)} of ${POWER_SYSTEMS.length}` },
      { name: "SHIELDS", text: share(shields), tone: lowTone(shields) },
      { name: "GEAR", text: gear === "deployed" ? "DOWN" : gear === "retracted" ? "UP" : gear === "absent" ? "NONE" : "MOVING" }
    ])}
  {:else if moment === "jump"}
    <div><small>ARRIVAL IN</small><strong class="big good">{clockText(left.eta)}</strong></div>
    <div class="way"><span>{from ?? ""}</span>{@render bar(done, "good")}<span class="good">{travel?.destination ?? "—"}</span></div>
    {@render boxes([{ name: "DISTANCE LEFT", text: travel?.distance ?? "—" }, { name: "QUANTUM FUEL", text: share(percent(values[QUANTUM_PATH])), tone: low(percent(values[QUANTUM_PATH]), 15) }, jumps])}
  {:else if moment === "aligning"}
    <div><small>JUMP TO</small><h3>{travel?.destination ?? "—"}</h3></div>
    <div class="line"><span>SPOOL</span>{@render bar(travel?.spool ?? 0, "good")}<b>{share(travel?.spool ?? null)}</b></div>
    <div class="line"><span>CALIBRATION</span>{@render bar(travel?.calibration ?? 0, "good")}<b>{share(travel?.calibration ?? null)}</b></div>
    {@render boxes([{ name: "QUANTUM FUEL", text: share(percent(values[QUANTUM_PATH])), tone: low(percent(values[QUANTUM_PATH]), 15) }, jumps, played])}
  {:else if moment === "landing"}
    <div class="landing">
      <div>
        <div><small>ABOVE THE GROUND</small><strong class="big">{Math.round(ground ?? 0)}<u>m</u></strong></div>
        <div class="chips"><em class:on={gear === "deployed"}>GEAR {gear === "deployed" ? "DOWN" : "MOVING"}</em>{#if vtol !== "absent"}<em class:on={vtol === "deployed"}>VTOL {vtol === "deployed" ? "HOVER" : vtol === "retracted" ? "CRUISE" : "MOVING"}</em>{/if}</div>
      </div>
      <!-- The ground is the line at the bottom; a tick every 10 m, up to 50. -->
      <div class="ladder" aria-hidden="true">
        {#each [0, 10, 20, 30, 40, 50] as height (height)}<i class:major={height % 50 === 0} style={`bottom:${height * 2}%`}></i>{/each}
        <b style={`height:${Math.min(100, (ground ?? 0) * 2)}%`}></b>
      </div>
    </div>
    {@render boxes([
      { name: "VERTICAL", text: signed(vertical), tone: vertical !== null && vertical < -10 ? "bad" : vertical !== null && vertical < -5 ? "warn" : "good" },
      { name: "SPEED", text: speed === null ? "—" : `${Math.round(Math.abs(speed))} m/s` },
      { name: "HULL", text: share(hullLevel), tone: lowTone(hullLevel) }
    ])}
  {:else}
    <div class="place">
      <div>
        <small>{place ? place.around.join(" › ") || "YOU ARE AT" : "YOUR SHIP"}</small>
        <h3>{place ? (place.place ?? "—") : (ship ?? "—")}</h3>
      </div>
      <div class="chips">
        {#if place?.armistice}<em class="on">ARMISTICE</em>{/if}
        {#if place && place.crimeStat !== null}<em class:bad={place.crimeStat > 0}>CRIMESTAT {place.crimeStat}</em>{/if}
      </div>
    </div>
    <div class="objective" class:none={!mission}>
      <small>{mission ? (mission.objective ? "NEXT OBJECTIVE" : "MISSION") : "MISSION"}</small>
      <h3 title={mission ? missionTitle(mission) : undefined}>{mission ? (mission.objective ?? missionTitle(mission)) : "No active mission"}</h3>
      {#if mission?.progress}{@render bar((100 * mission.progress.done) / mission.progress.total, "muted")}{/if}
    </div>
    {@render boxes(quiet)}
  {/if}
  <span class="sr-only" role="status">{threat(values) ?? ""}</span>
</div>

<style>
  .now {
    display: flex;
    min-height: 100%;
    flex: 1 0 auto;
    flex-direction: column;
    justify-content: space-between;
    gap: 5px;
    font-family: var(--font-ui);
  }

  .now > :global(*) {
    min-width: 0;
  }

  small,
  .sides span,
  .line span {
    color: var(--muted);
    font: 600 0.62rem var(--font-ui);
    letter-spacing: 0.07em;
    white-space: nowrap;
  }

  small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  h3 {
    margin: 2px 0 0;
    overflow: hidden;
    color: var(--text);
    font: 700 1.35rem/1.15 var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .muted {
    --tone: var(--accent);
    --ink: var(--text);
  }

  .good {
    --tone: var(--signal);
    --ink: var(--signal);
  }

  .warn {
    --tone: var(--warning);
    --ink: var(--warning);
  }

  .bad {
    --tone: var(--error);
    --ink: var(--error);
  }

  .big {
    display: block;
    color: var(--ink, var(--text));
    font: 700 2.9rem/1 var(--font-ui);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .big u {
    margin-left: 5px;
    color: var(--muted);
    font-size: 0.42em;
    text-decoration: none;
  }

  .track {
    position: relative;
    height: 6px;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background) 16%, var(--edge));
  }

  .track b {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--tone);
  }

  .boxes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }

  .boxes > div {
    display: grid;
    min-width: 0;
    gap: 3px;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--text) 8%, transparent);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--text) 3%, transparent);
  }

  .boxes small {
    font-size: 0.62rem;
    letter-spacing: 0.04em;
  }

  .boxes strong {
    overflow: hidden;
    color: var(--ink);
    font: 700 0.94rem/1.1 var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .place {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 10px;
  }

  .place > div:first-child {
    min-width: 0;
  }

  .chips {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
  }

  .chips em {
    padding: 2px 6px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    color: var(--muted);
    font: 700 0.62rem/1.3 var(--font-mono);
    white-space: nowrap;
  }

  .chips .on {
    border-color: color-mix(in srgb, var(--signal) 56%, var(--panel));
    background: color-mix(in srgb, var(--signal) 13%, transparent);
    color: var(--signal);
  }

  .chips .bad {
    border-color: var(--error);
    color: var(--error);
  }

  .objective {
    display: grid;
    gap: 4px;
    padding: 7px 10px 8px;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--panel));
    border-left: 3px solid var(--accent);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--accent) 9%, transparent);
  }

  .objective h3 {
    margin: 0;
    color: var(--accent-bright);
    font-size: 1.02rem;
  }

  .objective.none {
    border-color: var(--edge);
    background: none;
  }

  .objective.none h3 {
    color: var(--muted);
  }

  .fight {
    display: grid;
    flex: 1;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 18px;
  }

  .sides {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 2.6rem;
    align-items: center;
    gap: 4px 8px;
  }

  .sides > b,
  .line > b {
    color: var(--ink, var(--text));
    font: 700 0.86rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .line {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 2.8rem;
    align-items: center;
    gap: 9px;
  }

  .alert,
  .empty {
    display: grid;
    flex: 1;
    align-content: center;
    justify-items: center;
    gap: 3px;
    padding: 8px;
    text-align: center;
  }

  .alert {
    border: 1px solid color-mix(in srgb, var(--error) 60%, var(--panel));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--error) 13%, transparent);
  }

  .alert small,
  .alert strong {
    max-width: 100%;
    color: var(--error);
  }

  .alert small {
    font-size: 0.8rem;
  }

  .alert strong {
    font: 700 1.5rem/1.1 var(--font-ui);
  }

  .empty strong {
    color: var(--muted);
    font-size: 0.9rem;
  }

  .way {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(40px, 1fr) minmax(0, auto);
    align-items: center;
    gap: 9px;
    font: 700 0.8rem var(--font-ui);
  }

  .way span {
    overflow: hidden;
    color: var(--ink, var(--text));
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .landing {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) 84px;
    gap: 10px;
  }

  .landing > div:first-child {
    display: grid;
    align-content: space-between;
    gap: 5px;
  }

  .landing .chips {
    justify-content: flex-start;
  }

  .ladder {
    position: relative;
    margin: 3px 8px 4px 0;
    border-right: 1px solid var(--muted);
    border-bottom: 4px solid var(--accent);
  }

  .ladder i {
    position: absolute;
    right: 0;
    width: 12px;
    height: 1px;
    background: var(--muted);
  }

  .ladder i.major {
    width: 22px;
  }

  .ladder b {
    position: absolute;
    right: -3px;
    bottom: 0;
    left: 0;
    border-top: 2px solid var(--accent-bright);
    border-right: 5px solid var(--signal);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @container (max-width: 250px) {
    .fight {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }

    .big {
      font-size: 2.1rem;
    }
  }
</style>
