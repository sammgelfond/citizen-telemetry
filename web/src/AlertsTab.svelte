<script lang="ts">
  import {
    ALERT_EVENTS,
    OPERATOR_WORDS,
    READY_ALERTS,
    READY_GROUPS,
    describeRule,
    firstCondition,
    hasReady,
    levelBounds,
    plainName,
    playedAgo,
    readingNow,
    readyRule,
    ruleLevel,
    ruleReading,
    shownLevel,
    storedLevel,
    telemetryUnit,
    withUnit,
    type AlertField,
    type AlertWords,
    type ReadyAlert
  } from "./alertRules";
  import { groupFields } from "./fieldGroups";
  import { LANDING_HEIGHTS, type LandingCalls } from "./landingCalls";
  import SearchSelect, { type SearchGroup } from "./SearchSelect.svelte";
  import {
    MY_VOICE_PREFIX,
    SOUND_ALERTS,
    VOICES_TOOL_URL,
    VOICE_LINES,
    VOICE_SPEAKERS,
    VOICE_STYLES,
    hasSound,
    isSoundAlertConditionActive,
    myVoiceName,
    soundName,
    voiceLine,
    type MyVoiceLine,
    type StoredSoundAlert,
    type ThresholdOperator,
    type VoiceChoice
  } from "./soundAlerts";

  /** The ALERTS & SOUNDS page: it shows and edits the rules; App.svelte keeps, saves and plays them. */
  let {
    alerts,
    fields,
    values,
    live,
    words,
    myLines,
    soundsOn,
    played,
    status,
    problem,
    unread,
    landing,
    profiles,
    profileId,
    busy,
    onlanding,
    onlistenlanding,
    onsoundson,
    onsave,
    ondelete,
    onplay,
    onvoice,
    onfile,
    onprofile,
    onloadprofile,
    onsaveprofile
  }: {
    alerts: readonly StoredSoundAlert[];
    fields: readonly AlertField[];
    values: Readonly<Record<string, unknown>>;
    live: boolean;
    words: AlertWords;
    myLines: readonly MyVoiceLine[];
    /** Off: no alert plays by itself; ▶ still does. */
    soundsOn: boolean;
    /** When each alert last played by itself, since the app started. */
    played: Readonly<Record<string, number>>;
    status: string;
    problem: boolean;
    /** The file of the alerts could not be read: nothing to show, and nothing to change that would be lost. */
    unread: boolean;
    /** The heights read aloud at landing. */
    landing: LandingCalls;
    onlanding: (calls: LandingCalls) => void;
    onlistenlanding: () => void;
    profiles: readonly { id: string; name: string }[];
    profileId: string;
    /** A profile is being saved or loaded. */
    busy: boolean;
    onsoundson: (on: boolean) => void;
    onsave: (rule: StoredSoundAlert, message: string) => void;
    ondelete: (id: string) => void;
    onplay: (rule: StoredSoundAlert) => void;
    onvoice: (id: string, voice: VoiceChoice) => void;
    onfile: (id: string, file: File) => void;
    onprofile: (id: string) => void;
    onloadprofile: () => void;
    /** Without a name: over the profile chosen. */
    onsaveprofile: (name?: string) => void;
  } = $props();

  type SoundTab = "voice" | "mine" | "file";
  const SOUND_TABS: { id: SoundTab; name: string }[] = [
    { id: "voice", name: "VOICE" },
    { id: "mine", name: "MY LINES" },
    { id: "file", name: "AUDIO FILE" }
  ];
  const LINE_GROUPS = [...new Set(VOICE_LINES.map((line) => line.group))].map((group) => ({
    group,
    lines: VOICE_LINES.filter((line) => line.group === group)
  }));

  // The built-in rules of the first versions show once they have a sound; the player's own always do.
  const shown = $derived(alerts.filter((rule) => rule.custom || hasSound(rule)));
  let pickedId = $state("");
  const picked = $derived(shown.find((rule) => rule.id === pickedId) ?? shown[0]);
  const on = $derived(shown.filter((rule) => rule.enabled && hasSound(rule)).length);

  // What is under the pointer while a slider moves: saved when it is let go.
  let level = $state<number | null>(null);
  let volume = $state<number | null>(null);
  let landingVolume = $state<number | null>(null);
  let tabAsked = $state<SoundTab | null>(null);
  let group = $state<"ALL" | (typeof READY_GROUPS)[number]>("ALL");
  let adding = $state(false);
  let newProfile = $state<string | null>(null);
  let editor: HTMLElement | undefined = $state();
  let clock = $state(Date.now());
  $effect(() => {
    const timer = window.setInterval(() => (clock = Date.now()), 15_000);
    return () => window.clearInterval(timer);
  });

  const soundTab = $derived<SoundTab>(tabAsked ?? (myVoiceName(picked?.voice?.line) !== null ? "mine" : picked?.audio ? "file" : "voice"));
  const field = $derived(picked?.fieldPath ? fields.find((entry) => entry.path === picked.fieldPath) : undefined);
  const kind = $derived(field?.kind ?? picked?.valueKind ?? "number");
  const isField = $derived(picked?.custom === true && (picked.sourceType ?? "field") === "field");
  const reading = $derived(isField && live && picked?.fieldPath && kind === "number" ? readingNow(picked.fieldPath, values) : null);
  const setLevel = $derived(picked?.fieldPath ? (level ?? shownLevel(picked.fieldPath, picked.threshold ?? 0, values)) : 0);
  const bounds = $derived(levelBounds(picked?.fieldPath ?? "", picked?.fieldPath ? shownLevel(picked.fieldPath, picked.threshold ?? 0, values) : 0, reading));
  const missingLine = $derived.by(() => {
    const mine = myVoiceName(picked?.voice?.line);
    return mine !== null && !myLines.some((line) => line.id === mine) ? mine : null;
  });

  const sources = $derived<SearchGroup[]>([
    ...groupFields(fields).map((entry) => ({
      label: entry.label,
      options: entry.fields.map((one) => {
        const now = ruleReading({ id: "", enabled: false, fieldPath: one.path }, values, words);
        return { value: `field:${one.path}`, label: `${one.label}${now === null ? "" : ` — ${now}`}`, search: one.path };
      })
    })),
    { label: "Game events", options: ALERT_EVENTS.map((event) => ({ value: `event:${event.type}`, label: event.label })) }
  ]);

  const percent = (value: number) => Math.max(0, Math.min(100, ((value - bounds.min) / (bounds.max - bounds.min)) * 100));
  const nameOf = (rule: StoredSoundAlert) => rule.label ?? SOUND_ALERTS.find((alert) => alert.id === rule.id)?.label ?? rule.id;

  function whenText(rule: StoredSoundAlert): string {
    if (rule.custom) return describeRule(rule, values, words);
    const builtIn = SOUND_ALERTS.find((alert) => alert.id === rule.id);
    if (!builtIn?.fieldPath) return builtIn?.description ?? "";
    return describeRule({ ...rule, fieldPath: builtIn.fieldPath, valueKind: "number", operator: "below", threshold: rule.threshold ?? builtIn.threshold }, values, words);
  }

  function soundNote(rule: StoredSoundAlert): string {
    const speaker = VOICE_SPEAKERS.find((entry) => entry.id === rule.voice?.speaker)?.name;
    const who = !rule.voice ? "Audio file" : myVoiceName(rule.voice.line) !== null ? "My line" : speaker;
    return `${who} · ${rule.volume ?? 80}%${rule.repeat ? " · repeats" : ""}`;
  }

  function lineText(rule: StoredSoundAlert): string {
    if (!rule.voice) return rule.fileName ?? "NO SOUND YET";
    const mine = myVoiceName(rule.voice.line);
    if (mine === null) return `“${voiceLine(rule.voice.line)?.text ?? rule.voice.line}”`;
    return `“${myLines.find((line) => line.id === mine)?.text ?? mine}”`;
  }

  function pick(id: string) {
    pickedId = id;
    level = null;
    volume = null;
    tabAsked = null;
  }

  function change(patch: Partial<StoredSoundAlert>) {
    if (picked) onsave({ ...picked, ...patch }, `SAVED · ${patch.label ?? nameOf(picked)}`);
  }

  function rename(input: HTMLInputElement) {
    const label = input.value.trim();
    if (label) change({ label });
    else input.value = picked ? nameOf(picked) : "";
  }

  function sourcePatch(source: string): Partial<StoredSoundAlert> | null {
    const nothing = { fieldPath: undefined, valueKind: undefined, operator: undefined, threshold: undefined, matchValue: undefined, repeat: false };
    const event = ALERT_EVENTS.find((entry) => source === `event:${entry.type}`);
    if (event) return { ...nothing, sourceType: event.type };
    const chosen = fields.find((entry) => source === `field:${entry.path}`);
    if (!chosen) return null;
    return { ...nothing, sourceType: "field", fieldPath: chosen.path, valueKind: chosen.kind, ...firstCondition(chosen, values) };
  }

  function setSource(source: string) {
    const patch = sourcePatch(source);
    if (patch) change(patch);
  }

  function setOperator(operator: ThresholdOperator) {
    if (!picked?.fieldPath) return;
    if (operator === "changes") return change({ operator, repeat: false });
    if (kind === "number") return change({ operator, threshold: picked.threshold ?? (field ? firstCondition(field, values).threshold : 0) });
    const now = values[picked.fieldPath];
    change({ operator, matchValue: picked.matchValue ?? (kind === "boolean" ? true : String(now ?? "")) });
  }

  function saveLevel(input: HTMLInputElement) {
    const shownNow = input.valueAsNumber;
    level = null;
    if (picked?.fieldPath && Number.isFinite(shownNow)) change({ threshold: storedLevel(picked.fieldPath, shownNow, values) });
    else input.value = String(setLevel);
  }

  function saveInterval(input: HTMLInputElement) {
    const seconds = Math.max(1, Math.min(60, Math.round(input.valueAsNumber || 5)));
    input.value = String(seconds);
    change({ repeatIntervalSeconds: seconds });
  }

  function setVoice(patch: Partial<VoiceChoice>) {
    if (!picked) return;
    const voice = { speaker: "heart" as const, style: "chime" as const, ...picked.voice, ...patch };
    if (voice.line) onvoice(picked.id, voice as VoiceChoice);
  }

  function setTwice(twice: boolean) {
    if (!picked?.voice) return;
    const { twice: _, ...once } = picked.voice;
    onvoice(picked.id, twice ? { ...once, twice } : once);
  }

  function chooseFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (picked && file) onfile(picked.id, file);
    input.value = "";
    tabAsked = null;
  }

  function addReady(ready: ReadyAlert) {
    const rule = readyRule(ready, values);
    onsave(rule, `ALERT ADDED · ${ready.name}`);
    onplay(rule);
    pick(rule.id);
  }

  function addFrom(source: string) {
    const patch = sourcePatch(source);
    if (!patch) return;
    const label = (patch.fieldPath ? plainName(patch.fieldPath, words) : ALERT_EVENTS.find((event) => event.type === patch.sourceType)?.label ?? "Alert").slice(0, 48);
    const id = `custom-${crypto.randomUUID()}`;
    onsave({ id, custom: true, label, enabled: true, volume: 80, voice: { line: "attention", speaker: "heart", style: "chime" }, ...patch }, `ALERT ADDED · ${label}`);
    adding = false;
    pick(id);
    editor?.scrollIntoView({ block: "nearest" });
  }

  function setHeight(height: number, said: boolean) {
    onlanding({ ...landing, heights: LANDING_HEIGHTS.filter((one) => (one === height ? said : landing.heights.includes(one))) });
  }

  function saveNewProfile() {
    const name = newProfile?.trim();
    if (!name) return;
    newProfile = null;
    onsaveprofile(name);
  }
</script>

<div class="alerts">
  <header class="heading">
    <div>
      <p>A VOICE OR A SOUND WHEN SOMETHING HAPPENS · ON THIS PC</p>
      <h2>ALERTS & SOUNDS</h2>
    </div>
    <span class="status" class:problem aria-live="polite">{status}</span>
    <button class="button sounds" class:sounds-on={soundsOn} aria-pressed={soundsOn} title={soundsOn ? "Silence every sound the app makes by itself" : "The app makes no sound by itself; ▶ still plays"} onclick={() => onsoundson(!soundsOn)}>
      {soundsOn ? "● SOUNDS ON" : "○ SOUNDS OFF"}
    </button>
  </header>

  {#if unread}
  <section class="card unread" aria-label="Alerts not read">
    <h3>YOUR ALERTS COULD NOT BE READ</h3>
    <p>Their file is left as it is, and none plays until it can be read. The app tries again by itself. If it lasts, SETTINGS → HELP can bring back a copy of your settings.</p>
  </section>
  {:else}
  <div class="top">
    <section class="card" aria-label="My alerts">
      <header class="strip"><h3>MY ALERTS</h3><small>{soundsOn ? `${on} of ${shown.length} on` : "all silent: SOUNDS OFF"}</small></header>
      <ul class:silent={!soundsOn}>
        {#each shown as rule (rule.id)}
          {@const now = live && rule.custom ? ruleReading(rule, values, words) : null}
          <li class:picked={rule.id === picked?.id} class:off={!rule.enabled}>
            <input
              class="switch"
              type="checkbox"
              role="switch"
              checked={rule.enabled}
              disabled={!hasSound(rule)}
              aria-label={`${nameOf(rule)} on`}
              onchange={(event) => onsave({ ...rule, enabled: event.currentTarget.checked }, `${event.currentTarget.checked ? "ON" : "OFF"} · ${nameOf(rule)}`)}
            />
            <i class={`level ${ruleLevel(rule) ?? ""}`}></i>
            <button class="who" aria-label={`Edit ${nameOf(rule)}`} aria-pressed={rule.id === picked?.id} onclick={() => pick(rule.id)}>
              <strong>{nameOf(rule)}</strong>
              <span>{whenText(rule)}{played[rule.id] ? ` · played ${playedAgo(played[rule.id], clock)}` : ""}</span>
            </button>
            <span class="says" class:none={!hasSound(rule)}>
              <b title={soundName(rule, myLines)}>{lineText(rule)}</b>
              {#if hasSound(rule)}<small>{soundNote(rule)}</small>{/if}
            </span>
            <span class="now" class:hot={live && isSoundAlertConditionActive(values, rule)}>
              {#if now !== null}<small>NOW</small><b title={now}>{now}</b>{/if}
            </span>
            <button class="button play" aria-label={`Listen to ${nameOf(rule)}`} title="Listen" disabled={!hasSound(rule)} onclick={() => onplay(rule)}>▶</button>
          </li>
        {:else}
          <li class="empty">No alert yet: add one below, it is ready to use.</li>
        {/each}
      </ul>
      <div class="profiles">
        <label for="alert-profile">PROFILE</label>
        <select id="alert-profile" value={profileId} disabled={busy} onchange={(event) => onprofile(event.currentTarget.value)}>
          <option value="">None</option>
          {#each profiles as profile (profile.id)}<option value={profile.id}>{profile.name}</option>{/each}
        </select>
        <button class="button" disabled={busy || !profileId} title="Replace all your alerts with this profile's" onclick={onloadprofile}>LOAD</button>
        <button class="button" disabled={busy || !profileId} title="Put your alerts as they are now in this profile" onclick={() => onsaveprofile()}>SAVE</button>
        {#if newProfile === null}
          <button class="button" disabled={busy} onclick={() => (newProfile = "")}>SAVE AS…</button>
        {:else}
          <form onsubmit={(event) => { event.preventDefault(); saveNewProfile(); }}>
            <!-- svelte-ignore a11y_autofocus -->
            <input type="text" maxlength="60" placeholder="My flight alerts" aria-label="Name of the new profile" autofocus bind:value={newProfile} />
            <button class="button" disabled={!newProfile.trim()}>SAVE</button>
            <button type="button" class="button" onclick={() => (newProfile = null)}>CANCEL</button>
          </form>
        {/if}
      </div>
    </section>

    <section class="card editor" aria-label="Edit the alert" bind:this={editor}>
      <header class="strip"><h3>EDIT</h3><small>{picked ? "saved as you go" : ""}</small></header>
      {#if !picked}
        <p class="empty">The alert you pick in the list opens here.</p>
      {:else}
        {#key picked.id}
          <div class="fields">
            {#if picked.custom}
              <input class="name" type="text" maxlength="48" value={nameOf(picked)} aria-label="Name of the alert" onchange={(event) => rename(event.currentTarget)} />
            {:else}
              <strong class="name">{nameOf(picked)}</strong>
            {/if}

            <div class="part">
              <h4>WHEN</h4>
              {#if !picked.custom}
                <p>{whenText(picked)} (an alert of the first versions: add a new one to choose when)</p>
              {:else}
                <SearchSelect
                  groups={sources}
                  value={isField ? `field:${picked.fieldPath}` : `event:${picked.sourceType}`}
                  onchange={setSource}
                  label="What to listen for"
                  placeholder="Search values and events…"
                />
                {#if isField}
                  <div class="line">
                    <select value={picked.operator} aria-label="Trigger" onchange={(event) => setOperator(event.currentTarget.value as ThresholdOperator)}>
                      {#if kind === "number"}
                        <option value="below">{OPERATOR_WORDS.below}</option>
                        <option value="above">{OPERATOR_WORDS.above}</option>
                      {/if}
                      <option value="equals">{kind === "number" ? "reaches exactly" : OPERATOR_WORDS.equals}</option>
                      <option value="changes">{OPERATOR_WORDS.changes}</option>
                    </select>
                    {#if picked.operator !== "changes"}
                      {#if kind === "number"}
                        <input class="number" type="number" step="any" value={setLevel} aria-label="Level" onchange={(event) => saveLevel(event.currentTarget)} />
                        {telemetryUnit(picked.fieldPath ?? "")}
                      {:else if kind === "boolean"}
                        <select value={String(picked.matchValue ?? false)} aria-label="Value" onchange={(event) => change({ matchValue: event.currentTarget.value === "true" })}>
                          <option value="true">ON</option>
                          <option value="false">OFF</option>
                        </select>
                      {:else}
                        <input class="text" type="text" value={String(picked.matchValue ?? "")} aria-label="Value" placeholder="Exact value" onchange={(event) => change({ matchValue: event.currentTarget.value })} />
                      {/if}
                    {/if}
                  </div>
                  {#if kind === "number" && picked.operator !== "changes"}
                    <div class="gauge">
                      <div class="bar">
                        {#if picked.operator === "below"}<i style={`width:${percent(setLevel)}%`}></i>
                        {:else if picked.operator === "above"}<i style={`margin-left:${percent(setLevel)}%`}></i>{/if}
                      </div>
                      {#if reading !== null}
                        {@const at = percent(reading)}
                        <span class="mark" class:left={at < 12} class:right={at > 88} style={`left:${at}%`}><small>NOW {withUnit(picked.fieldPath ?? "", reading)}</small></span>
                      {/if}
                      <input
                        type="range"
                        {...bounds}
                        value={setLevel}
                        aria-label="Level"
                        oninput={(event) => (level = event.currentTarget.valueAsNumber)}
                        onchange={(event) => saveLevel(event.currentTarget)}
                      />
                    </div>
                  {:else if picked.fieldPath && live}
                    <p>Now: {ruleReading(picked, values, words) ?? "waiting for data"}</p>
                  {/if}
                  {#if picked.operator !== "changes"}
                    <label class="check">
                      <input type="checkbox" checked={picked.repeat === true} onchange={(event) => change({ repeat: event.currentTarget.checked, repeatIntervalSeconds: picked.repeatIntervalSeconds ?? 5 })} />
                      <span>Again every</span>
                      <input class="number" type="number" min="1" max="60" value={picked.repeatIntervalSeconds ?? 5} disabled={!picked.repeat} aria-label="Seconds between two times" onchange={(event) => saveInterval(event.currentTarget)} />
                      <span>seconds while it lasts</span>
                    </label>
                  {/if}
                  {#if picked.fieldPath?.startsWith("vehicle.state.shields.") && picked.operator === "below"}
                    <p>Stays quiet in NAV mode, which turns the shields off, and while they charge again.</p>
                  {/if}
                {/if}
              {/if}
            </div>

            <div class="part">
              <h4>PLAY</h4>
              <div class="choice" role="group" aria-label="Kind of sound">
                {#each SOUND_TABS as tab (tab.id)}
                  <button aria-pressed={soundTab === tab.id} onclick={() => (tabAsked = tab.id)}>{tab.name}</button>
                {/each}
              </div>
              {#if soundTab === "voice"}
                <select class="wide" value={voiceLine(picked.voice?.line ?? "") ? picked.voice?.line : ""} aria-label="Line" onchange={(event) => { setVoice({ line: event.currentTarget.value }); tabAsked = null; }}>
                  <option value="" disabled>Choose a line…</option>
                  {#each LINE_GROUPS as entry (entry.group)}
                    <optgroup label={entry.group}>
                      {#each entry.lines as line (line.id)}<option value={line.id}>“{line.text}”</option>{/each}
                    </optgroup>
                  {/each}
                </select>
              {:else if soundTab === "mine"}
                {#if myLines.length || missingLine}
                  <select class="wide" value={myVoiceName(picked.voice?.line) !== null ? picked.voice?.line : ""} aria-label="My line" onchange={(event) => { setVoice({ line: event.currentTarget.value }); tabAsked = null; }}>
                    <option value="" disabled>Choose a line…</option>
                    {#each myLines as line (line.id)}<option value={`${MY_VOICE_PREFIX}${line.id}`}>“{line.text}” · {line.voice}</option>{/each}
                    {#if missingLine}<option value={`${MY_VOICE_PREFIX}${missingLine}`}>{missingLine} · FILE MISSING</option>{/if}
                  </select>
                {/if}
                <p>Make any line with <a href={VOICES_TOOL_URL} target="_blank" rel="noreferrer">CITIZEN TELEMETRY VOICES ↗</a> (free, same voices): it shows up here.</p>
              {:else}
                <div class="line">
                  <label class="button file">
                    {picked.audio ? "CHANGE FILE…" : "CHOOSE A FILE…"}
                    <input type="file" accept="audio/*" aria-label={`Audio file of ${nameOf(picked)}`} onchange={(event) => chooseFile(event.currentTarget)} />
                  </label>
                  <span class="file-name">{picked.fileName ?? "MP3, WAV or OGG from this PC"}</span>
                </div>
              {/if}
              {#if soundTab !== "file"}
                <div class="line">
                  {#if soundTab === "voice"}
                    <div class="choice" role="group" aria-label="Speaker">
                      {#each VOICE_SPEAKERS as speaker (speaker.id)}
                        <button aria-pressed={picked.voice?.speaker === speaker.id} title={`${speaker.name} (${speaker.about})`} disabled={!picked.voice} onclick={() => setVoice({ speaker: speaker.id })}>{speaker.name.toUpperCase()}</button>
                      {/each}
                    </div>
                  {/if}
                  <div class="choice" role="group" aria-label="Style">
                    {#each VOICE_STYLES as style (style.id)}
                      <button aria-pressed={picked.voice?.style === style.id} title={style.id === "chime" ? "A cockpit chime first" : style.id === "radio" ? "As on a helmet radio" : "The voice alone"} disabled={!picked.voice} onclick={() => setVoice({ style: style.id })}>{style.id.toUpperCase()}</button>
                    {/each}
                  </div>
                </div>
                <label class="check">
                  <input type="checkbox" checked={picked.voice?.twice === true} disabled={!picked.voice} onchange={(event) => setTwice(event.currentTarget.checked)} />
                  <span>Say it twice</span>
                </label>
              {/if}
              <label class="volume">
                <span>Volume</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={volume ?? picked.volume ?? 80}
                  oninput={(event) => (volume = event.currentTarget.valueAsNumber)}
                  onchange={(event) => { change({ volume: event.currentTarget.valueAsNumber }); volume = null; }}
                />
                <b>{volume ?? picked.volume ?? 80}%</b>
              </label>
            </div>
          </div>
        {/key}
        <footer>
          <button class="button delete" onclick={() => ondelete(picked.id)}>DELETE</button>
          <button class="button gold" disabled={!hasSound(picked)} onclick={() => onplay(picked)}>▶ LISTEN</button>
        </footer>
      {/if}
    </section>
  </div>

  <section class="card calls" class:asleep={!landing.enabled || !soundsOn} aria-label="Landing calls">
    <div class="calls-about">
      <input class="switch" type="checkbox" role="switch" checked={landing.enabled} aria-label="Landing calls on" onchange={(event) => onlanding({ ...landing, enabled: event.currentTarget.checked })} />
      <div>
        <h3>LANDING CALLS</h3>
        <p>Reads your height as you come down to land, in metres. Also “Check gear”, “Too fast” and “Pull up”. Quiet when you only fly past, mine or salvage.</p>
      </div>
    </div>
    <div class="calls-choices">
      <div class="part">
        <h4>HEIGHTS</h4>
        <div class="choice" role="group" aria-label="Heights it says">
          {#each LANDING_HEIGHTS as height (height)}
            {@const said = landing.heights.includes(height)}
            <button aria-pressed={said} aria-label={`${height} metres`} onclick={() => setHeight(height, !said)}>{height}</button>
          {/each}
        </div>
      </div>
      <div class="part">
        <h4>VOICE</h4>
        <div class="choice" role="group" aria-label="Speaker of the landing calls">
          {#each VOICE_SPEAKERS as speaker (speaker.id)}
            <button aria-pressed={landing.speaker === speaker.id} title={`${speaker.name} (${speaker.about})`} onclick={() => onlanding({ ...landing, speaker: speaker.id })}>{speaker.name.toUpperCase()}</button>
          {/each}
        </div>
      </div>
      <div class="part">
        <h4>STYLE</h4>
        <div class="choice" role="group" aria-label="Style of the landing calls">
          {#each VOICE_STYLES as style (style.id)}
            <button aria-pressed={landing.style === style.id} title={style.id === "chime" ? "A cockpit chime before the warnings" : style.id === "radio" ? "As on a helmet radio" : "The voice alone"} onclick={() => onlanding({ ...landing, style: style.id })}>{style.id.toUpperCase()}</button>
          {/each}
        </div>
      </div>
      <label class="volume">
        <span>Volume</span>
        <input
          type="range"
          min="0"
          max="100"
          value={landingVolume ?? landing.volume}
          oninput={(event) => (landingVolume = event.currentTarget.valueAsNumber)}
          onchange={(event) => { onlanding({ ...landing, volume: event.currentTarget.valueAsNumber }); landingVolume = null; }}
        />
        <b>{landingVolume ?? landing.volume}%</b>
      </label>
      <button class="button gold" onclick={onlistenlanding}>▶ LISTEN</button>
    </div>
  </section>

  <section class="new" aria-label="Add an alert">
    <header>
      <h3>ADD AN ALERT</h3>
      <small>Ready to use. Everything can be changed afterwards.</small>
      <div class="choice" role="group" aria-label="Show">
        {#each ["ALL", ...READY_GROUPS] as const as name (name)}
          <button aria-pressed={group === name} onclick={() => (group = name)}>{name}</button>
        {/each}
      </div>
      <button class="button" aria-expanded={adding} onclick={() => (adding = !adding)}>{adding ? "CANCEL" : "+ FROM ANY VALUE…"}</button>
    </header>
    {#if adding}
      <div class="any">
        <span>What to listen for</span>
        <SearchSelect groups={sources} value="" onchange={addFrom} label="Value or event of the new alert" placeholder="Search values and events…" />
      </div>
    {/if}
    <ul class="gallery">
      {#each READY_ALERTS.filter((ready) => group === "ALL" || ready.group === group) as ready (ready.id)}
        {@const rule = readyRule(ready, values)}
        <li class="card">
          <i class={`level ${ruleLevel(rule)}`}></i>
          <strong>{ready.name}</strong>
          {#if hasReady(ready, alerts, values)}
            <span class="added">✓ ADDED</span>
          {:else}
            <button class="button gold" aria-label={`Add ${ready.name}`} onclick={() => addReady(ready)}>+ ADD</button>
          {/if}
          <p>{describeRule(rule, values, words)}</p>
          <em>{lineText(rule)}</em>
          <button class="button play" aria-label={`Listen to ${lineText(rule)}`} title="Listen" onclick={() => onplay(rule)}>▶</button>
        </li>
      {/each}
    </ul>
  </section>
  {/if}
</div>

<style>
  .alerts {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 14px;
    padding: 14px;
  }

  h2,
  h3,
  h4,
  p,
  ul {
    margin: 0;
    padding: 0;
  }

  ul {
    list-style: none;
  }

  .heading {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px 16px;
    padding: 3px 1px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .heading div {
    display: grid;
    gap: 5px;
    margin-right: auto;
  }

  .heading p {
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  h2 {
    color: var(--text);
    font: var(--display-weight) 1rem var(--font-display);
    letter-spacing: 0.12em;
  }

  h3 {
    color: var(--accent);
    font: var(--display-weight) 0.82rem var(--font-display);
    letter-spacing: 0.1em;
  }

  h4 {
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .status {
    max-width: 45%;
    padding-bottom: 7px;
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    overflow-wrap: anywhere;
  }

  .status.problem {
    color: var(--ink-error);
  }

  .sounds {
    min-width: 122px;
  }

  .sounds-on {
    border-color: var(--ink-good-edge);
    color: var(--ink-good);
  }

  .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(340px, 31rem);
    align-items: start;
    gap: 14px;
  }

  .card {
    min-width: 0;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
  }

  .unread {
    display: grid;
    gap: 8px;
    padding: 18px 16px;
    border-left: 3px solid var(--ink-error);
    line-height: 1.5;
  }

  .strip {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 34px;
    padding: 4px 12px;
    border-bottom: 1px solid var(--edge);
    border-radius: calc(5px * var(--round)) calc(5px * var(--round)) 0 0;
    background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 5%, var(--panel-raised)), var(--panel));
  }

  small {
    color: var(--muted);
    font: 0.72rem var(--font-ui);
  }

  .strip small {
    margin-left: auto;
  }

  .top li:not(.empty) {
    display: grid;
    grid-template-columns: auto 4px minmax(0, 1fr) minmax(0, 11.5rem) 5.5rem auto;
    align-items: center;
    gap: 12px;
    padding: 7px 12px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .top li.picked {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
    box-shadow: inset 3px 0 var(--accent);
  }

  .silent li {
    opacity: 0.6;
  }

  .empty {
    padding: 22px 14px;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .switch {
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: 10px;
    appearance: none;
    background: var(--panel-deep);
    cursor: pointer;
  }

  .switch::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--muted);
    content: "";
  }

  .switch:checked {
    border-color: var(--ink-good-edge);
    background: color-mix(in srgb, var(--signal) 20%, transparent);
  }

  .switch:checked::after {
    left: 19px;
    background: var(--signal);
  }

  .switch:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  :is(.switch, .who, .choice button, .gauge input):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* How serious the line is: grave, a caution, or for information. */
  .level {
    align-self: stretch;
    border-radius: 2px;
    background: var(--edge);
  }

  .level.major {
    background: var(--error);
  }

  .level.minor {
    background: var(--warning);
  }

  .level.info {
    background: var(--signal);
  }

  .who {
    display: grid;
    gap: 3px;
    min-width: 0;
    padding: 2px 0;
    border: 0;
    background: none;
    cursor: pointer;
    text-align: left;
  }

  .who strong,
  .gallery strong {
    overflow: hidden;
    font: 700 0.9rem var(--font-ui);
    letter-spacing: 0.05em;
    text-overflow: ellipsis;
  }

  .who strong {
    white-space: nowrap;
  }

  .who span {
    color: var(--muted);
    font: 0.76rem var(--font-ui);
  }

  .off .who strong,
  .off .says b {
    color: var(--muted);
  }

  .says,
  .now {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .says b,
  .now b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .says b {
    font: 0.82rem var(--font-ui);
  }

  .says.none b {
    color: var(--warning);
  }

  .now {
    text-align: right;
  }

  .now small {
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .now b {
    font: 700 0.92rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  .now.hot b {
    color: var(--ink-error);
  }

  .play {
    width: 32px;
    padding: 0;
    color: var(--signal);
  }

  .profiles,
  .profiles form,
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .profiles {
    padding: 10px 12px;
  }

  .profiles label {
    color: var(--muted);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  :is(.profiles, .fields) :is(select, input[type="text"], input[type="number"]) {
    min-width: 0;
    min-height: 32px;
    padding: 4px 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 0.84rem var(--font-ui);
  }

  :is(.fields, .any) :global(.search-select > button) {
    min-height: 32px;
    padding: 4px 10px;
    font: 0.84rem var(--font-ui);
  }

  .profiles select {
    max-width: 230px;
  }

  .fields {
    display: grid;
    gap: 16px;
    padding: 14px;
    font: 0.84rem var(--font-ui);
  }

  .fields .name {
    width: 100%;
    font: 700 1rem var(--font-ui);
    letter-spacing: 0.05em;
  }

  .part {
    display: grid;
    gap: 9px;
    min-width: 0;
  }

  .part p {
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.35;
  }

  .part a {
    color: var(--accent);
    font-weight: 700;
  }

  .fields .number {
    width: 5.6rem;
  }

  .fields .text,
  .file-name {
    flex: 1 1 0;
  }

  .file-name {
    min-width: 0;
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .wide {
    width: 100%;
  }

  .gauge {
    position: relative;
    height: 40px;
    margin: 0 8px;
  }

  .bar {
    position: absolute;
    inset: 13px 0 auto;
    height: 10px;
    overflow: hidden;
    border-radius: calc(5px * var(--round));
    background: var(--edge);
  }

  .bar i {
    display: block;
    height: 100%;
    background: color-mix(in srgb, var(--error) 60%, transparent);
  }

  .mark {
    position: absolute;
    top: 9px;
    width: 2px;
    height: 18px;
    margin-left: -1px;
    background: var(--signal);
  }

  .mark small {
    position: absolute;
    top: 19px;
    left: 0;
    color: var(--signal);
    font: 600 0.6rem var(--font-mono);
    transform: translateX(-50%);
    white-space: nowrap;
  }

  .mark.left small {
    transform: none;
  }

  .mark.right small {
    right: 0;
    left: auto;
    transform: none;
  }

  .gauge input {
    position: absolute;
    top: 9px;
    left: -8px;
    width: calc(100% + 16px);
    height: 18px;
    margin: 0;
    appearance: none;
    background: none;
    cursor: ew-resize;
  }

  .gauge input::-webkit-slider-thumb {
    width: 16px;
    height: 18px;
    border: 2px solid var(--panel);
    border-radius: calc(4px * var(--round));
    appearance: none;
    background: var(--accent-bright);
  }

  .check,
  .volume {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .check input[type="checkbox"] {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--signal);
  }

  .volume input {
    flex: 1;
    min-width: 0;
    accent-color: var(--accent);
  }

  .volume b {
    min-width: 2.8rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .choice {
    display: inline-flex;
    justify-self: start;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .choice button {
    min-height: 28px;
    padding: 0 11px;
    border: 0;
    background: var(--panel-deep);
    color: var(--muted);
    cursor: pointer;
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .choice button + button {
    border-left: 1px solid var(--edge);
  }

  .choice button[aria-pressed="true"] {
    background: color-mix(in srgb, var(--accent) 18%, var(--panel-deep));
    color: var(--accent-bright);
  }

  .choice button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .file {
    position: relative;
    display: inline-flex;
    align-items: center;
    cursor: pointer;
  }

  .file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .file:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  footer {
    display: flex;
    justify-content: space-between;
    padding: 11px 14px;
    border-top: 1px solid var(--edge);
  }

  .delete:hover {
    border-color: var(--error);
    color: var(--ink-error);
  }

  .gold:not(:disabled) {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--edge));
    background: color-mix(in srgb, var(--accent) 16%, var(--panel));
    color: var(--accent-bright);
  }

  .calls {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px 28px;
    padding: 12px 14px;
    font: 0.84rem var(--font-ui);
  }

  .calls-about {
    display: flex;
    flex: 1 1 320px;
    align-items: center;
    gap: 14px;
  }

  .calls-about .switch {
    flex: none;
  }

  .calls-about div {
    display: grid;
    gap: 4px;
  }

  .calls-about p {
    color: var(--muted);
    font-size: 0.78rem;
    line-height: 1.4;
  }

  .calls-choices {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px 18px;
  }

  .calls-choices .part {
    gap: 6px;
  }

  .calls-choices .volume input {
    width: 100px;
  }

  .calls.asleep :is(.part, .volume) {
    opacity: 0.6;
  }

  .new {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--edge-soft);
  }

  .new header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }

  .new header h3 {
    font-size: 0.9rem;
  }

  .new header small {
    margin-right: auto;
  }

  .any {
    display: grid;
    grid-template-columns: auto minmax(0, 32rem);
    align-items: center;
    gap: 12px;
    font-size: 0.84rem;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
    gap: 12px;
  }

  .gallery li {
    display: grid;
    grid-template-columns: 4px minmax(0, 1fr) auto;
    align-items: center;
    gap: 5px 12px;
    padding: 11px 12px;
  }

  .gallery .level {
    grid-row: 1 / 4;
  }

  .gallery p {
    grid-column: 2 / -1;
    color: color-mix(in srgb, var(--text) 78%, var(--muted));
    font-size: 0.79rem;
  }

  .gallery em {
    color: var(--muted);
    font: normal 0.79rem var(--font-ui);
  }

  .gallery .play {
    justify-self: end;
  }

  .added {
    min-height: 28px;
    align-content: center;
    color: var(--signal);
    font: 700 0.62rem var(--font-mono);
  }

  @media (max-width: 1150px) {
    .top {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 700px) {
    .top li:not(.empty) {
      grid-template-columns: auto 4px minmax(0, 1fr) auto;
    }

    .top .says,
    .top .now {
      display: none;
    }
  }
</style>
