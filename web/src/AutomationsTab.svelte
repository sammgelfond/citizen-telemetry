<script lang="ts">
  import ProfileBar from "./ProfileBar.svelte";
  import { DEFAULT_PROFILE, parseProfileInfo, profileLabel, type ProfileInfo, type ShipProfileState } from "./profiles";
  import { onMount } from "svelte";
  import { groupFields } from "./fieldGroups";
  import {
    captureKey,
    clampHold,
    keyText,
    MAX_HOLD_MS,
    MAX_LABEL_LENGTH,
    MIN_HOLD_MS,
    newId
  } from "./cockpit";
  import {
    conditionForField,
    DEFAULT_COOLDOWN_MS,
    describeCondition,
    newRule,
    OPERATOR_LABELS,
    operatorsFor,
    RESULT_LABELS,
    ruleErrors,
    ruleProblems,
    secondsToMs,
    setOperator,
    toggleValue,
    type AutomationRule,
    type Automations,
    type FieldKind,
    type LogEntry
  } from "./automations";

  type Field = { path: string; label: string; kind: FieldKind };

  let {
    active,
    clientId,
    externalRevision = 0,
    ondirty = () => {},
    values,
    fields,
    enumLabels,
    format,
    fieldLabel,
    armed,
    met,
    log,
    serverError,
    shipProfile = { ship: null, controls: DEFAULT_PROFILE, automations: DEFAULT_PROFILE }
  }: {
    active: boolean;
    clientId: string;
    /** Increases when another window saved the automations. */
    externalRevision?: number;
    ondirty?: (dirty: boolean) => void;
    values: Record<string, unknown>;
    fields: Field[];
    enumLabels: Record<string, string>;
    format: (value: unknown) => string;
    fieldLabel: (path: string) => string;
    armed: boolean;
    met: Record<string, boolean>;
    log: LogEntry[];
    serverError: string | null;
    /** Ship flown now and the profiles it uses (from the live state). */
    shipProfile?: ShipProfileState;
  } = $props();

  const ENUM_PREFIXES: [string, string][] = [
    ["vehicle.state.annunciators.", "ANNUNCIATOR_STATE_"],
    ["vehicle.state.flight.state.", "VEHICLE_COMPONENT_DEPLOYMENT_STATE_"],
    ["vehicle.state.doors.open_state", "DOOR_OPEN_STATE_"],
    ["vehicle.state.doors.lock_state", "DOOR_LOCK_STATE_"],
    ["vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_"],
    ["vehicle.state.type", "VEHICLE_TYPE_"],
    ["actor.state.locomotion", "ACTOR_LOCOMOTION_STATE_"],
    ["actor.state.crew_role", "ACTOR_CREW_ROLE_"],
    ["events.events.", "GAME_EVENT_TYPE_"],
    ["weapons.countermeasures.", "COUNTERMEASURE_TYPE_"]
  ];

  let draft = $state<Automations>({ version: 1, rules: [] });
  let saved = $state<Automations>({ version: 1, rules: [] });
  let loaded = $state(false);
  let info = $state<ProfileInfo>({ profile: DEFAULT_PROFILE, active: DEFAULT_PROFILE, ship: null, ships: [] });
  let saving = $state(false);
  let arming = $state(false);
  let selectedId = $state<string | null>(null);
  let capturing = $state(false);
  let captureHint = $state("");
  let message = $state("");
  let messageTone = $state<"muted" | "good" | "error">("muted");

  const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(saved));
  const selected = $derived(draft.rules.find((rule) => rule.id === selectedId));
  const savedIds = $derived(new Set(saved.rules.map((rule) => rule.id)));
  /** The rules shown are the ones running now (live lamps only make sense then). */
  const inUse = $derived(info.profile === shipProfile.automations);
  const blocking = $derived(draft.rules.flatMap((rule) => ruleErrors(rule).map((error) => `${rule.name}: ${error}`)));
  const selectedField = $derived(selected ? fields.find((field) => field.path === selected.condition.field) : undefined);
  const fieldGroups = $derived(groupFields(fields));
  const selectedKind = $derived<FieldKind>(selectedField?.kind ?? kindOf(selected?.condition.field));

  onMount(() => {
    void load();
  });

  $effect(() => {
    if (!active) capturing = false;
  });

  $effect(() => ondirty(dirty));

  // Another window saved: take its version, unless there are unsaved changes here.
  let seenRevision = 0;
  $effect(() => {
    const revision = externalRevision;
    if (revision === seenRevision) return;
    seenRevision = revision;
    // Showing the rules in use: follow the ship. Showing another profile: stay on it.
    if (!dirty) void load(info.profile === info.active ? undefined : info.profile);
  });

  function kindOf(path: string | undefined): FieldKind {
    if (!path) return "string";
    const value = values[path];
    return typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "string";
  }

  function copy<T>(data: T): T {
    return JSON.parse(JSON.stringify(data));
  }

  function say(text: string, tone: "muted" | "good" | "error" = "muted") {
    message = text;
    messageTone = tone;
  }


  function profileUrl(base: string, name?: string): string {
    return name ? `${base}?profile=${encodeURIComponent(name)}` : base;
  }

  async function load(name?: string): Promise<void> {
    try {
      const response = await fetch(profileUrl("/api/automations", name));
      const body = await response.json();
      if (response.status === 404 && name) return load(); // that profile was deleted meanwhile
      if (!response.ok) throw new Error(body.error ?? "Could not load automations.");
      info = parseProfileInfo(body);
      saved = body.automations;
      draft = copy(body.automations);
      if (!draft.rules.some((rule) => rule.id === selectedId)) selectedId = draft.rules[0]?.id ?? null;
      loaded = true;
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function save() {
    if (blocking.length) {
      say(blocking[0], "error");
      return;
    }
    saving = true;
    try {
      const response = await fetch("/api/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ profile: info.profile, automations: draft })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save automations.");
      info = parseProfileInfo(body);
      saved = body.automations;
      draft = copy(body.automations);
      capturing = false;
      say(
        info.profile === info.active
          ? `${profileLabel(info.profile)} automations saved and active.`
          : `${profileLabel(info.profile)} automations saved. They run when you fly ${info.profile === DEFAULT_PROFILE ? "a ship without its own profile" : profileLabel(info.profile)}.`,
        "good"
      );
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      saving = false;
    }
  }

  function discard() {
    draft = copy(saved);
    if (!draft.rules.some((rule) => rule.id === selectedId)) selectedId = draft.rules[0]?.id ?? null;
    capturing = false;
    // Re-read the file: another window may have saved meanwhile.
    void load(info.profile).then(() => say("Changes discarded."));
  }

  async function saveProfile(name: string, data: Automations | null): Promise<boolean> {
    saving = true;
    try {
      const response = await fetch("/api/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ profile: name, automations: data })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save automations.");
      info = parseProfileInfo(body);
      saved = body.automations;
      draft = copy(body.automations);
      if (!draft.rules.some((rule) => rule.id === selectedId)) selectedId = draft.rules[0]?.id ?? null;
      return true;
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
      return false;
    } finally {
      saving = false;
    }
  }

  async function createShipProfile(ship: string) {
    if (await saveProfile(ship, copy(saved))) {
      say(`${profileLabel(ship)} now has its own automations, copied from the ones shown.`, "good");
    }
  }

  async function deleteProfile(name: string) {
    if (!window.confirm(`Delete the ${profileLabel(name)} automations? This ship will use the ALL SHIPS automations.`)) return;
    if (await saveProfile(name, null)) say(`${profileLabel(name)} automations deleted.`, "good");
  }

  async function selectProfile(name: string) {
    capturing = false;
    await load(name);
  }

  async function setArmed(next: boolean) {
    arming = true;
    try {
      const response = await fetch("/api/automations/arm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ armed: next })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not change the arm switch.");
      say(next ? "Automations ARMED: enabled rules will press keys." : "Automations disarmed: no key will be pressed.", next ? "good" : "muted");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      arming = false;
    }
  }

  function addRule() {
    const rule = newRule(newId("rule", draft.rules.map((item) => item.id)));
    draft.rules.push(rule);
    selectedId = rule.id;
    capturing = false;
  }

  function removeSelected() {
    draft.rules = draft.rules.filter((rule) => rule.id !== selectedId);
    selectedId = draft.rules[0]?.id ?? null;
    capturing = false;
  }

  function selectRule(id: string) {
    selectedId = id;
    capturing = false;
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (!capturing || !active || !selected) return;
    event.preventDefault();
    event.stopPropagation();
    const result = captureKey(event);
    if (result.kind === "waiting") return;
    if (result.kind === "unsupported") {
      captureHint = `${event.code || "This key"} cannot be sent. Try another key.`;
      return;
    }
    selected.key = result.key;
    capturing = false;
  }

  function setField(rule: AutomationRule, path: string) {
    const kind = fields.find((field) => field.path === path)?.kind ?? kindOf(path);
    rule.condition = conditionForField(path, kind, rule.condition);
  }

  function enumChoices(path: string): string[] {
    const prefix = ENUM_PREFIXES.find(([start]) => path.startsWith(start))?.[1];
    const current = values[path];
    const match = prefix ?? (typeof current === "string" ? current.replace(/[A-Z]+$/, "") : "");
    if (!match) return [];
    return Object.keys(enumLabels).filter((key) => key.startsWith(match) && !key.endsWith("_UNSPECIFIED"));
  }

  function clock(time: number): string {
    return new Date(time).toLocaleTimeString("en-GB", { hour12: false });
  }

  function currentValue(path: string): string {
    const value = values[path];
    return value === undefined || value === null ? "NO DATA" : format(value);
  }
</script>

<svelte:window onkeydowncapture={onWindowKeydown} />

<section class="automations" aria-label="Automations">
  <div class="arm-bar" class:armed>
    <button
      class="arm-switch"
      class:armed
      role="switch"
      aria-checked={armed}
      disabled={arming}
      onclick={() => setArmed(!armed)}
    >
      <span class="arm-knob" aria-hidden="true"></span>
      <span>{armed ? "ARMED" : "DISARMED"}</span>
    </button>
    <p>
      {#if armed}
        Enabled rules press their key when their condition becomes true, while Star Citizen is the active window.
      {:else}
        Nothing is pressed until you arm. The switch is off every time the app starts.
      {/if}
    </p>
    <div class="save-actions">
      {#if dirty}<span class="unsaved">UNSAVED CHANGES</span>{/if}
      <button class="button" onclick={discard} disabled={!dirty || saving}>DISCARD</button>
      <button class="button edit-done" onclick={save} disabled={!dirty || saving || !loaded}>{saving ? "SAVING…" : "SAVE"}</button>
    </div>
  </div>

  <ProfileBar
    {info}
    ship={shipProfile.ship}
    what="automations"
    locked={dirty}
    busy={saving}
    onselect={selectProfile}
    oncreate={createShipProfile}
    ondelete={deleteProfile}
  />

  {#if message || serverError}
    <p class={`auto-message tone-${serverError ? "error" : messageTone}`} role="status">{serverError ?? message}</p>
  {/if}

  <div class="auto-layout">
    <div class="rule-list">
      {#each draft.rules as rule (rule.id)}
        {@const problems = ruleProblems(rule)}
        {@const live = inUse && savedIds.has(rule.id) && met[rule.id] === true}
        {@const last = log.find((entry) => entry.ruleId === rule.id)}
        <button class="rule-card" class:selected={rule.id === selectedId} class:live class:off={!rule.enabled} onclick={() => selectRule(rule.id)}>
          <span class="rule-head">
            <span class="rule-lamp" aria-hidden="true"></span>
            <strong>{rule.name}</strong>
            <span class={`rule-badge ${rule.enabled ? "on" : ""}`}>{rule.enabled ? "ENABLED" : "OFF"}</span>
          </span>
          <span class="rule-line"><b>WHEN</b> {describeCondition(rule.condition, fieldLabel, format)}</span>
          <span class="rule-line"><b>PRESS</b> <span class="keycap">{keyText(rule.key)}</span>
            {#if rule.repeatMs}<small>· again every {rule.repeatMs / 1000} s while true</small>{/if}</span>
          <span class="rule-foot">
            <span>NOW · {currentValue(rule.condition.field)}{live ? " · CONDITION TRUE" : ""}</span>
            {#if problems.length}<span class="problem">{problems.join(" ")}</span>
            {:else if last}<span class={`result-${last.result}`}>{clock(last.time)} · {RESULT_LABELS[last.result] ?? last.result}</span>{/if}
          </span>
        </button>
      {/each}
      <button class="rule-card add-rule" onclick={addRule} disabled={!loaded}>+ NEW AUTOMATION</button>
    </div>

    <aside class="rule-editor" aria-label="Automation settings">
      {#if selected}
        <div class="editor-title">
          <h3>AUTOMATION</h3>
          <label class="enable-toggle">
            <input type="checkbox" bind:checked={selected.enabled} />
            <span>ENABLED</span>
          </label>
        </div>
        <label>
          <span>NAME</span>
          <input bind:value={selected.name} maxlength={MAX_LABEL_LENGTH} />
        </label>

        <fieldset>
          <legend>WHEN</legend>
          <label>
            <span>TELEMETRY FIELD</span>
            <select value={selected.condition.field} onchange={(event) => selected && setField(selected, event.currentTarget.value)}>
              {#if !fields.some((field) => field.path === selected?.condition.field)}
                <option value={selected.condition.field}>{fieldLabel(selected.condition.field)}</option>
              {/if}
              {#each fieldGroups as group (group.label)}
                <optgroup label={group.label}>
                  {#each group.fields as field (field.path)}
                    <option value={field.path}>{field.label}</option>
                  {/each}
                </optgroup>
              {/each}
            </select>
          </label>
          <small class="hint">Now: {currentValue(selected.condition.field)}</small>
          <small class="field-path">{selected.condition.field}</small>
          <label>
            <span>CONDITION</span>
            <select
              value={selected.condition.operator}
              onchange={(event) => selected && (selected.condition = setOperator(selected.condition, event.currentTarget.value as typeof selected.condition.operator))}
            >
              {#each operatorsFor(selectedKind) as operator (operator)}
                <option value={operator}>{OPERATOR_LABELS[operator]}</option>
              {/each}
            </select>
          </label>

          {#if selected.condition.operator === "above" || selected.condition.operator === "below"}
            <label>
              <span>THRESHOLD</span>
              <input
                type="number"
                value={selected.condition.threshold ?? 0}
                step="any"
                onchange={(event) => selected && (selected.condition.threshold = Number(event.currentTarget.value))}
              />
            </label>
          {:else if selected.condition.operator === "equals" || selected.condition.operator === "any_of"}
            {@const choices = selectedKind === "string" ? enumChoices(selected.condition.field) : []}
            {#if choices.length}
              <div class="choices">
                {#each choices as choice (choice)}
                  <label class="choice">
                    <input
                      type={selected.condition.operator === "equals" ? "radio" : "checkbox"}
                      name="condition-value"
                      checked={selected.condition.values.includes(choice)}
                      onchange={() => selected && (selected.condition = toggleValue(selected.condition, choice))}
                    />
                    <span>{enumLabels[choice] ?? choice}</span>
                  </label>
                {/each}
              </div>
            {:else}
              <label>
                <span>VALUE</span>
                <input
                  value={selected.condition.values[0] ?? ""}
                  placeholder="Exact value"
                  onchange={(event) => {
                    if (!selected) return;
                    const raw = event.currentTarget.value.trim();
                    const parsed = selectedKind === "number" && raw !== "" ? Number(raw) : raw;
                    selected.condition = { ...selected.condition, values: raw === "" ? [] : [parsed] };
                  }}
                />
              </label>
            {/if}
          {/if}
          <small class="hint">The key is pressed once when this becomes true, not continuously.</small>
        </fieldset>

        <fieldset>
          <legend>PRESS</legend>
          <div class="key-row">
            <strong class="keycap big" class:listening={capturing}>{capturing ? "WAITING…" : keyText(selected.key)}</strong>
            {#if capturing}
              <button class="button" onclick={() => (capturing = false)}>CANCEL</button>
            {:else}
              <button
                class="button accent-button"
                onclick={() => {
                  capturing = true;
                  captureHint = "Press the key you bound in Star Citizen…";
                }}
              >{selected.key ? "CHANGE KEY" : "SET KEY"}</button>
            {/if}
          </div>
          {#if capturing}<small class="hint">{captureHint}</small>{/if}
          <div class="segmented">
            <button class:active={selected.press === "tap"} onclick={() => selected && (selected.press = "tap")}>TAP</button>
            <button class:active={selected.press === "hold"} onclick={() => selected && (selected.press = "hold")}>HOLD</button>
          </div>
          {#if selected.press === "hold"}
            <label class="inline">
              <input
                type="number"
                min={MIN_HOLD_MS}
                max={MAX_HOLD_MS}
                step="50"
                value={selected.holdMs}
                onchange={(event) => selected && (selected.holdMs = clampHold(Number(event.currentTarget.value)))}
              />
              <span>MS HELD</span>
            </label>
          {/if}
        </fieldset>

        <fieldset>
          <legend>TIMING</legend>
          <label class="inline">
            <input
              type="number"
              min="1"
              step="0.5"
              value={selected.cooldownMs / 1000}
              onchange={(event) => selected && (selected.cooldownMs = secondsToMs(Number(event.currentTarget.value), DEFAULT_COOLDOWN_MS))}
            />
            <span>S MINIMUM BETWEEN TWO PRESSES</span>
          </label>
          <label class="inline">
            <input
              type="checkbox"
              checked={selected.repeatMs !== null}
              onchange={(event) => selected && (selected.repeatMs = event.currentTarget.checked ? 3000 : null)}
            />
            <span>PRESS AGAIN WHILE STILL TRUE</span>
          </label>
          {#if selected.repeatMs !== null}
            <label class="inline">
              <input
                type="number"
                min="1"
                step="0.5"
                value={selected.repeatMs / 1000}
                onchange={(event) => selected && (selected.repeatMs = secondsToMs(Number(event.currentTarget.value), 3000))}
              />
              <span>S BETWEEN REPEATS</span>
            </label>
          {/if}
        </fieldset>

        <div class="editor-actions">
          <button class="button danger-button" onclick={removeSelected}>DELETE AUTOMATION</button>
        </div>
      {:else}
        <h3>AUTOMATION</h3>
        <p class="hint">Create an automation to press a key when the game reports a state, for example the missile warning.</p>
      {/if}
    </aside>
  </div>

  <section class="activity" aria-label="Automation activity">
    <h3>ACTIVITY <span>LAST {log.length || 0}</span></h3>
    {#if log.length}
      <ol>
        {#each log as entry, index (`${entry.time}-${index}`)}
          <li>
            <time>{clock(entry.time)}</time>
            <strong>{entry.rule}</strong>
            <span class="value">{entry.value === null ? "" : format(entry.value)}</span>
            <span class={`result result-${entry.result}`} title={entry.message}>{RESULT_LABELS[entry.result] ?? entry.result}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="hint">Nothing fired yet this session. Each press, or skipped press, shows up here with the value that triggered it.</p>
    {/if}
  </section>
</section>

<style>
  .automations {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 12px;
  }

  .arm-bar {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 12px;
    border: 1px solid var(--edge);
    border-radius: 7px;
    background: var(--panel);
  }

  .arm-bar.armed {
    border-color: #9c684d;
    background: linear-gradient(90deg, #3a2620, var(--panel) 60%);
  }

  .arm-bar p {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .arm-switch {
    display: inline-flex;
    min-width: 150px;
    min-height: 40px;
    align-items: center;
    gap: 10px;
    padding: 0 14px 0 6px;
    border: 1px solid var(--edge);
    border-radius: 999px;
    background: #272823;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.8rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .arm-knob {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #45463e;
    transition: background 150ms ease, box-shadow 150ms ease;
  }

  .arm-switch.armed {
    border-color: #c0785a;
    color: #ffb08f;
  }

  .arm-switch.armed .arm-knob {
    background: #ee7d5a;
    box-shadow: 0 0 12px #ee7d5a;
  }

  .save-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }

  .unsaved {
    color: var(--warning);
    font: 700 0.64rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .auto-message {
    margin: 0;
    font: 600 0.75rem "Cascadia Code", Consolas, monospace;
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }

  .auto-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    align-items: start;
    gap: 12px;
  }

  .rule-list {
    display: grid;
    gap: 8px;
  }

  .rule-card {
    display: grid;
    gap: 6px;
    padding: 12px 14px;
    border: 1px solid #3b3b34;
    border-radius: 7px;
    background: linear-gradient(180deg, var(--panel-raised), var(--panel));
    color: var(--text);
    cursor: pointer;
    text-align: left;
  }

  .rule-card:hover { border-color: #8a7959; }
  .rule-card.selected { border-color: var(--accent-bright); box-shadow: 0 0 0 1px #d3b77f66; }
  .rule-card.off { opacity: 0.72; }

  .rule-head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rule-head strong {
    flex: 1;
    font: 700 0.95rem "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.04em;
  }

  .rule-lamp {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #34352f;
  }

  .rule-card.live .rule-lamp {
    background: var(--warning);
    box-shadow: 0 0 9px var(--warning);
  }

  .rule-badge {
    padding: 2px 8px;
    border: 1px solid var(--edge);
    border-radius: 999px;
    color: var(--muted);
    font: 700 0.6rem "Cascadia Code", Consolas, monospace;
  }

  .rule-badge.on {
    border-color: #3f7a60;
    color: var(--signal);
  }

  .rule-line {
    color: var(--text);
    font-size: 0.86rem;
  }

  .rule-line b {
    display: inline-block;
    min-width: 50px;
    color: var(--accent);
    font: 700 0.66rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .rule-line small { color: var(--muted); }

  .rule-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    color: var(--muted);
    font: 600 0.66rem "Cascadia Code", Consolas, monospace;
  }

  .problem { color: var(--warning); }

  .add-rule {
    place-items: center;
    min-height: 48px;
    border-style: dashed;
    background: transparent;
    color: var(--accent);
    font: 700 0.78rem "Cascadia Code", Consolas, monospace;
  }

  .keycap {
    display: inline-block;
    padding: 2px 7px;
    border: 1px solid #4b4a40;
    border-radius: 4px;
    background: #151612;
    color: var(--accent);
    font: 700 0.68rem "Cascadia Code", Consolas, monospace;
  }

  .keycap.big { padding: 6px 10px; font-size: 0.85rem; }

  .keycap.listening {
    border-color: var(--warning);
    color: var(--warning);
  }

  .rule-editor {
    position: sticky;
    top: 8px;
    display: grid;
    min-width: 0;
    gap: 12px;
    padding: 14px;
    border: 1px solid #5a503b;
    border-radius: 7px;
    background: var(--panel);
  }

  .rule-editor h3,
  .activity h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .editor-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .rule-editor label {
    display: grid;
    min-width: 0;
    gap: 6px;
  }

  .rule-editor label > span,
  legend {
    color: var(--muted);
    font: 700 0.64rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .rule-editor label.inline,
  .rule-editor label.enable-toggle,
  .rule-editor label.choice {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rule-editor label.enable-toggle > span { color: var(--signal); }

  fieldset {
    display: grid;
    min-width: 0;
    gap: 10px;
    margin: 0;
    padding: 10px 12px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: 6px;
  }

  legend { padding: 0 4px; color: var(--accent); }

  .rule-editor input:not([type="checkbox"]):not([type="radio"]),
  .rule-editor select {
    width: 100%;
    min-width: 0;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.88rem "Bahnschrift", "Segoe UI", sans-serif;
  }

  .rule-editor label.inline input:not([type="checkbox"]) {
    width: 90px;
    flex: none;
  }

  .rule-editor input[type="checkbox"],
  .rule-editor input[type="radio"] {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--accent);
  }

  .choices {
    display: grid;
    gap: 6px;
  }

  .choice span {
    color: var(--text);
    font-size: 0.86rem;
  }

  .key-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .segmented {
    display: inline-flex;
    justify-self: start;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: 4px;
  }

  .segmented button {
    min-width: 70px;
    min-height: 30px;
    border: 0;
    background: #272823;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.66rem "Cascadia Code", Consolas, monospace;
  }

  .segmented button.active {
    background: #3a3324;
    color: var(--accent-bright);
  }

  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
    white-space: normal;
  }

  .editor-actions { display: flex; gap: 6px; }

  .field-path {
    margin-top: -8px;
    overflow: hidden;
    color: #6f6e66;
    font: 600 0.66rem "Cascadia Code", Consolas, monospace;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .danger-button {
    border-color: #7a4142;
    color: #ee9b9c;
  }

  .activity {
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid var(--edge-soft);
    border-radius: 7px;
    background: var(--panel);
  }

  .activity h3 span {
    margin-left: 6px;
    color: var(--muted);
    font-size: 0.62rem;
  }

  .activity ol {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .activity li {
    display: grid;
    grid-template-columns: 80px minmax(0, 1fr) 220px 260px;
    align-items: center;
    gap: 12px;
    padding: 5px 4px;
    border-bottom: 1px solid var(--edge-soft);
    font-size: 0.84rem;
  }

  .activity time,
  .activity .value {
    color: var(--muted);
    font: 600 0.72rem "Cascadia Code", Consolas, monospace;
  }

  .result {
    justify-self: end;
    font: 700 0.66rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
  }

  .result-sent { color: var(--signal); }
  .result-not_in_front,
  .result-busy { color: var(--warning); }
  .result-blocked,
  .result-not_found,
  .result-error { color: var(--error); }

  @media (max-width: 980px) {
    .auto-layout { grid-template-columns: minmax(0, 1fr); }
    .rule-editor { position: static; }
    .arm-bar { flex-wrap: wrap; }
  }
</style>
