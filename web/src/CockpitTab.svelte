<script lang="ts">
  import { onMount } from "svelte";
  import { groupFields } from "./fieldGroups";
  import {
    allButtonIds,
    buttonState,
    captureKey,
    clampHold,
    keyText,
    MAX_HOLD_MS,
    MAX_LABEL_LENGTH,
    MIN_HOLD_MS,
    moveItem,
    newButton,
    newId,
    type CockpitButton,
    type CockpitControls,
    type CockpitPanel
  } from "./cockpit";

  type Field = { path: string; label: string; kind: "number" | "boolean" | "string" };

  let {
    active,
    clientId,
    externalRevision = 0,
    ondirty = () => {},
    values,
    fields,
    enumLabels,
    format,
    remote = false
  }: {
    active: boolean;
    clientId: string;
    /** Increases when another window saved the panels. */
    externalRevision?: number;
    ondirty?: (dirty: boolean) => void;
    values: Record<string, unknown>;
    fields: Field[];
    enumLabels: Record<string, string>;
    format: (value: unknown) => string;
    /** Shown on a paired phone: buttons only, panels are edited on the PC. */
    remote?: boolean;
  } = $props();

  const DEPLOYMENT_FIELDS = new Set([
    "vehicle.state.flight.state.gear",
    "vehicle.state.flight.state.vtol",
    "vehicle.state.flight.state.transformation"
  ]);
  const ENUM_PREFIXES: [string, string][] = [
    ["vehicle.state.doors.open_state", "DOOR_OPEN_STATE_"],
    ["vehicle.state.doors.lock_state", "DOOR_LOCK_STATE_"],
    ["vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_"],
    ["vehicle.state.annunciators.", "ANNUNCIATOR_STATE_"],
    ["vehicle.state.type", "VEHICLE_TYPE_"],
    ["actor.state.locomotion", "ACTOR_LOCOMOTION_STATE_"],
    ["actor.state.crew_role", "ACTOR_CREW_ROLE_"]
  ];

  let controls = $state<CockpitControls>({ version: 1, panels: [] });
  let saved = $state<CockpitControls>({ version: 1, panels: [] });
  let loaded = $state(false);
  let editing = $state(false);
  let saving = $state(false);
  let selected = $state<{ panelId: string; buttonId: string } | null>(null);
  let capturing = $state(false);
  let captureHint = $state("");
  let pressing = $state<string | null>(null);
  let flash = $state<{ buttonId: string; ok: boolean } | null>(null);
  let message = $state("");
  let messageTone = $state<"muted" | "good" | "error">("muted");
  let flashTimer: number | undefined;

  const dirty = $derived(JSON.stringify(controls) !== JSON.stringify(saved));
  const selectedPanel = $derived(controls.panels.find((panel) => panel.id === selected?.panelId));
  const selectedButton = $derived(selectedPanel?.buttons.find((button) => button.id === selected?.buttonId));
  const fieldGroups = $derived(groupFields(fields));

  $effect(() => ondirty(editing && dirty));

  // Another window saved: take its version, unless there are unsaved changes here.
  let seenRevision = 0;
  $effect(() => {
    const revision = externalRevision;
    if (revision === seenRevision) return;
    seenRevision = revision;
    if (!dirty) void load();
  });

  // Leaving the tab must never leave the key capture listening.
  $effect(() => {
    if (!active) capturing = false;
  });

  onMount(() => {
    void load();
    return () => window.clearTimeout(flashTimer);
  });

  function copy(data: CockpitControls): CockpitControls {
    return JSON.parse(JSON.stringify(data));
  }

  function say(text: string, tone: "muted" | "good" | "error" = "muted") {
    message = text;
    messageTone = tone;
  }

  async function load() {
    try {
      const response = await fetch("/api/controls");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not load cockpit panels.");
      saved = body.controls;
      controls = copy(body.controls);
      loaded = true;
      say(remote ? "Tap a button to press its key in Star Citizen." : "Click a button to press its key in Star Citizen.");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function save() {
    saving = true;
    try {
      const response = await fetch("/api/controls", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ controls })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save cockpit panels.");
      saved = body.controls;
      controls = copy(body.controls);
      editing = false;
      selected = null;
      capturing = false;
      say("Panels saved.", "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      saving = false;
    }
  }

  function cancelEdit() {
    controls = copy(saved);
    editing = false;
    selected = null;
    capturing = false;
    // Re-read the file: another window may have saved while this copy was being edited.
    void load().then(() => say("Changes discarded."));
  }

  async function press(button: CockpitButton) {
    if (editing || pressing || !button.key) return;
    pressing = button.id;
    let ok = false;
    if (remote) navigator.vibrate?.(15);
    try {
      const response = await fetch("/api/controls/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buttonId: button.id })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "The key could not be sent.");
      ok = true;
      if (remote) navigator.vibrate?.(5);
      say(`${button.label} · ${keyText(button.key)} sent to Star Citizen.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      pressing = null;
      flash = { buttonId: button.id, ok };
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => (flash = null), 700);
    }
  }

  function startEditing() {
    editing = true;
    say("Edit mode: pick a button to change it, then press DONE to save.");
  }

  function addPanel() {
    const panel: CockpitPanel = {
      id: newId("panel", controls.panels.map((item) => item.id)),
      title: "NEW PANEL",
      buttons: []
    };
    controls.panels.push(panel);
    addButton(panel.id);
  }

  function addButton(panelId: string) {
    const panel = controls.panels.find((item) => item.id === panelId);
    if (!panel) return;
    const button = newButton(allButtonIds(controls));
    panel.buttons.push(button);
    selected = { panelId, buttonId: button.id };
    capturing = false;
  }

  function removePanel(panelId: string) {
    controls.panels = controls.panels.filter((panel) => panel.id !== panelId);
    if (selected?.panelId === panelId) selected = null;
  }

  function movePanel(index: number, step: -1 | 1) {
    controls.panels = moveItem(controls.panels, index, step);
  }

  function removeSelectedButton() {
    if (!selectedPanel || !selectedButton) return;
    selectedPanel.buttons = selectedPanel.buttons.filter((button) => button.id !== selectedButton.id);
    selected = null;
    capturing = false;
  }

  function moveSelectedButton(step: -1 | 1) {
    if (!selectedPanel || !selectedButton) return;
    const index = selectedPanel.buttons.findIndex((button) => button.id === selectedButton.id);
    selectedPanel.buttons = moveItem(selectedPanel.buttons, index, step);
  }

  function selectButton(panelId: string, buttonId: string) {
    selected = { panelId, buttonId };
    capturing = false;
  }

  function startCapture() {
    capturing = true;
    captureHint = "Press the key (with Ctrl / Shift / Alt if needed)…";
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (!capturing || !active || !selectedButton) return;
    event.preventDefault();
    event.stopPropagation();
    const result = captureKey(event);
    if (result.kind === "waiting") return;
    if (result.kind === "unsupported") {
      captureHint = `${event.code || "This key"} cannot be sent. Try another key.`;
      return;
    }
    selectedButton.key = result.key;
    capturing = false;
  }

  function setStateField(button: CockpitButton, field: string) {
    button.state = { field: field || null, activeValue: null };
  }

  function enumChoices(field: string | null): string[] {
    if (!field) return [];
    const prefix = ENUM_PREFIXES.find(([path]) => field.startsWith(path))?.[1];
    const current = values[field];
    const fromValue = typeof current === "string" ? current.replace(/[A-Z]+$/, "") : "";
    const match = prefix ?? fromValue;
    if (!match) return [];
    return Object.keys(enumLabels).filter((key) => key.startsWith(match) && !key.endsWith("_UNSPECIFIED"));
  }

  function needsValue(field: string | null): boolean {
    if (!field || DEPLOYMENT_FIELDS.has(field)) return false;
    return fields.find((item) => item.path === field)?.kind === "string";
  }

  function lightCaption(button: CockpitButton): string {
    if (!button.state.field) return "No state light.";
    if (DEPLOYMENT_FIELDS.has(button.state.field)) return "Lit when deployed, blinking while it moves.";
    if (button.state.activeValue) return `Lit when the value is ${format(button.state.activeValue)}.`;
    return needsValue(button.state.field) ? "Pick the value that lights the button." : "Lit when ON.";
  }
</script>

<svelte:window onkeydowncapture={onWindowKeydown} />

<section class="cockpit" class:editing class:remote aria-label="Cockpit control panels">
  <div class="cockpit-bar">
    {#if !remote}
    <div class="cockpit-actions">
      {#if editing}
        <button class="button edit-done" onclick={save} disabled={saving}>{saving ? "SAVING…" : "DONE"}</button>
        <button class="button" onclick={cancelEdit} disabled={saving}>CANCEL</button>
        <button class="button accent-button" onclick={addPanel}>+ NEW PANEL</button>
      {:else}
        <button class="button accent-button" onclick={startEditing} disabled={!loaded}>EDIT PANELS</button>
      {/if}
    </div>
    {/if}
    <p class={`cockpit-message tone-${messageTone}`} role="status">{message}</p>
  </div>

  {#if remote}
  <p class="cockpit-note">
    Buttons only work while <b>Star Citizen is the active window</b> on the PC. Edit panels on the PC.
  </p>
  {:else}
  <p class="cockpit-note">
    Each button brings Star Citizen to the front and presses the key you bound in the game
    (<b>Options → Keybindings</b>). The light shows the real state reported by the game.
  </p>
  {/if}

  {#if loaded && controls.panels.length === 0}
    <div class="cockpit-empty">
      <p>No panel yet.{#if remote} Create one on the PC, in the COCKPIT tab.{/if}</p>
      {#if !remote}<button class="button accent-button" onclick={() => { editing = true; addPanel(); }}>+ CREATE A PANEL</button>{/if}
    </div>
  {/if}

  <div class="cockpit-layout">
    <div class="panel-list">
      {#each controls.panels as panel, panelIndex (panel.id)}
        <article class="control-panel">
          <header>
            {#if editing}
              <input
                class="panel-title-input"
                bind:value={panel.title}
                maxlength={MAX_LABEL_LENGTH}
                aria-label="Panel name"
              />
              <div class="panel-tools">
                <button class="icon-button" title="Move panel up" aria-label="Move panel up" disabled={panelIndex === 0} onclick={() => movePanel(panelIndex, -1)}>↑</button>
                <button class="icon-button" title="Move panel down" aria-label="Move panel down" disabled={panelIndex === controls.panels.length - 1} onclick={() => movePanel(panelIndex, 1)}>↓</button>
                <button class="icon-button danger" title="Delete panel" aria-label="Delete panel" onclick={() => removePanel(panel.id)}>✕</button>
              </div>
            {:else}
              <h2>{panel.title}</h2>
              <span>{panel.buttons.length} BUTTON{panel.buttons.length === 1 ? "" : "S"}</span>
            {/if}
          </header>

          <div class="button-grid">
            {#each panel.buttons as button (button.id)}
              {@const status = buttonState(button.state, values, format)}
              <button
                class={`control-button light-${status.light}`}
                class:selected={editing && selected?.buttonId === button.id}
                class:pressing={pressing === button.id}
                class:sent={flash?.buttonId === button.id && flash.ok}
                class:failed={flash?.buttonId === button.id && !flash.ok}
                disabled={!editing && (!button.key || pressing !== null)}
                title={editing ? "Edit this button" : button.key ? `Press ${keyText(button.key)} in Star Citizen` : "No key bound"}
                onclick={() => (editing ? selectButton(panel.id, button.id) : press(button))}
              >
                <span class="lamp" aria-hidden="true"></span>
                <span class="control-label">{button.label}</span>
                {#if status.light !== "none"}
                  <span class="control-state">{status.text}</span>
                {/if}
                <span class="keycap">{keyText(button.key)}{button.press === "hold" ? ` · HOLD ${button.holdMs} MS` : ""}</span>
              </button>
            {/each}
            {#if editing}
              <button class="control-button add-button" onclick={() => addButton(panel.id)}>
                <span class="control-label">+ ADD BUTTON</span>
              </button>
            {/if}
          </div>
        </article>
      {/each}
    </div>

    {#if editing}
      <aside class="button-editor" aria-label="Button settings">
        {#if selectedButton}
          <h3>BUTTON SETTINGS</h3>
          <label>
            <span>NAME</span>
            <input bind:value={selectedButton.label} maxlength={MAX_LABEL_LENGTH} />
          </label>

          <div class="editor-field">
            <span>KEY IN STAR CITIZEN</span>
            <div class="key-row">
              <strong class="keycap big" class:listening={capturing}>
                {capturing ? "WAITING…" : keyText(selectedButton.key)}
              </strong>
              {#if capturing}
                <button class="button" onclick={() => (capturing = false)}>CANCEL</button>
              {:else}
                <button class="button accent-button" onclick={startCapture}>
                  {selectedButton.key ? "CHANGE KEY" : "SET KEY"}
                </button>
              {/if}
            </div>
            {#if capturing}<small>{captureHint}</small>{/if}
          </div>

          <div class="editor-field">
            <span>PRESS</span>
            <div class="segmented">
              <button class:active={selectedButton.press === "tap"} onclick={() => selectedButton && (selectedButton.press = "tap")}>TAP</button>
              <button class:active={selectedButton.press === "hold"} onclick={() => selectedButton && (selectedButton.press = "hold")}>HOLD</button>
            </div>
            {#if selectedButton.press === "hold"}
              <label class="inline">
                <input
                  type="number"
                  min={MIN_HOLD_MS}
                  max={MAX_HOLD_MS}
                  step="50"
                  value={selectedButton.holdMs}
                  onchange={(event) => selectedButton && (selectedButton.holdMs = clampHold(Number(event.currentTarget.value)))}
                />
                <span>MS HELD</span>
              </label>
            {/if}
          </div>

          <label>
            <span>STATE LIGHT</span>
            <select
              value={selectedButton.state.field ?? ""}
              onchange={(event) => selectedButton && setStateField(selectedButton, event.currentTarget.value)}
            >
              <option value="">None</option>
              {#if selectedButton.state.field && !fields.some((field) => field.path === selectedButton?.state.field)}
                <option value={selectedButton.state.field}>{selectedButton.state.field}</option>
              {/if}
              {#each fieldGroups as group (group.label)}
                <optgroup label={group.label}>
                  {#each group.fields as field (field.path)}<option value={field.path}>{field.label}</option>{/each}
                </optgroup>
              {/each}
            </select>
          </label>
          {#if selectedButton.state.field}<small class="field-path">{selectedButton.state.field}</small>{/if}

          {#if needsValue(selectedButton.state.field)}
            {@const choices = enumChoices(selectedButton.state.field)}
            <label>
              <span>LIT WHEN VALUE IS</span>
              {#if choices.length}
                <select
                  value={selectedButton.state.activeValue ?? ""}
                  onchange={(event) => selectedButton && (selectedButton.state.activeValue = event.currentTarget.value || null)}
                >
                  <option value="">Pick a value</option>
                  {#each choices as choice (choice)}<option value={choice}>{enumLabels[choice] ?? choice}</option>{/each}
                </select>
              {:else}
                <input
                  value={selectedButton.state.activeValue ?? ""}
                  placeholder="Exact value"
                  onchange={(event) => selectedButton && (selectedButton.state.activeValue = event.currentTarget.value.trim() || null)}
                />
              {/if}
            </label>
          {/if}
          <small class="hint">{lightCaption(selectedButton)}</small>

          <div class="editor-actions">
            <button class="button" onclick={() => moveSelectedButton(-1)}>← MOVE</button>
            <button class="button" onclick={() => moveSelectedButton(1)}>MOVE →</button>
            <button class="button danger-button" onclick={removeSelectedButton}>DELETE</button>
          </div>
        {:else}
          <h3>BUTTON SETTINGS</h3>
          <p class="hint">Pick a button on the left, or add one, to set its name, key and state light.</p>
        {/if}
        {#if dirty}<p class="unsaved">Unsaved changes. Press DONE to save; clicks use the saved keys.</p>{/if}
      </aside>
    {/if}
  </div>
</section>

<style>
  .cockpit {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 10px;
  }

  .cockpit-bar {
    display: flex;
    min-height: 34px;
    align-items: center;
    gap: 12px;
  }

  .cockpit-actions {
    display: flex;
    gap: 6px;
  }

  .cockpit-message {
    overflow: hidden;
    margin: 0 0 0 auto;
    font: 600 0.72rem "Cascadia Code", Consolas, monospace;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }

  .cockpit-note {
    margin: 0;
    color: var(--muted);
    font-size: 0.82rem;
  }

  .cockpit-note b {
    color: var(--text);
    font-weight: 600;
  }

  .cockpit-empty {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 40px;
    border: 1px dashed var(--edge);
    border-radius: 7px;
    color: var(--muted);
  }

  .cockpit-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 12px;
  }

  .editing .cockpit-layout {
    grid-template-columns: minmax(0, 1fr) 320px;
  }

  .panel-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
    align-items: start;
    gap: 12px;
  }

  .control-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border: 1px solid #3b3b34;
    border-radius: 7px;
    background: linear-gradient(180deg, var(--panel-raised), var(--panel));
  }

  .control-panel header {
    display: flex;
    min-height: 28px;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--edge-soft);
  }

  .control-panel h2 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.82rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .control-panel header > span {
    color: var(--muted);
    font: 600 0.62rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .panel-title-input {
    min-width: 0;
    flex: 1;
  }

  .panel-tools {
    display: flex;
    gap: 4px;
  }

  .panel-tools .icon-button {
    width: 28px;
    height: 28px;
  }

  .button-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 10px;
  }

  .control-button {
    position: relative;
    display: grid;
    min-height: 112px;
    align-content: start;
    gap: 6px;
    padding: 14px 12px 12px;
    overflow: hidden;
    border: 1px solid #45443b;
    border-radius: 8px;
    background: linear-gradient(180deg, #2c2c26, #1f201c);
    box-shadow: inset 0 1px 0 #ffffff0d, 0 2px 0 #0a0a09;
    color: var(--text);
    cursor: pointer;
    text-align: left;
    transition: border-color 130ms ease, box-shadow 130ms ease, transform 80ms ease, background 130ms ease;
  }

  .control-button:hover:not(:disabled) {
    border-color: #8a7959;
  }

  .control-button:active:not(:disabled),
  .control-button.pressing {
    transform: translateY(2px);
    box-shadow: inset 0 2px 6px #00000080;
  }

  .control-button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .control-button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .lamp {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 14px;
    height: 14px;
    border: 1px solid #00000080;
    border-radius: 50%;
    background: #34352f;
    box-shadow: inset 0 1px 2px #00000080;
  }

  .light-none .lamp {
    display: none;
  }

  .light-on {
    border-color: #3f7a60;
    background: linear-gradient(180deg, #243a30, #1b2a23);
  }

  .light-on .lamp {
    background: var(--signal);
    box-shadow: 0 0 10px var(--signal), 0 0 2px #fff inset;
  }

  .light-on .control-state {
    color: var(--signal);
  }

  .light-moving .lamp {
    background: var(--warning);
    box-shadow: 0 0 10px var(--warning);
    animation: lamp-blink 0.7s steps(2, jump-none) infinite;
  }

  .light-moving .control-state {
    color: var(--warning);
  }

  .light-unknown .lamp {
    border-style: dashed;
    border-color: var(--muted);
    background: transparent;
  }

  .control-label {
    padding-right: 22px;
    color: var(--text);
    font: 700 0.95rem "Bahnschrift", "Segoe UI", sans-serif;
    letter-spacing: 0.04em;
    overflow-wrap: anywhere;
  }

  .control-state {
    color: var(--muted);
    font: 700 0.7rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .keycap {
    justify-self: start;
    margin-top: auto;
    padding: 3px 7px;
    border: 1px solid #4b4a40;
    border-radius: 4px;
    background: #151612;
    color: var(--accent);
    font: 700 0.66rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.05em;
  }

  .keycap.big {
    padding: 6px 10px;
    font-size: 0.85rem;
  }

  .keycap.listening {
    border-color: var(--warning);
    color: var(--warning);
    animation: lamp-blink 1s steps(2, jump-none) infinite;
  }

  .control-button.sent {
    border-color: var(--signal);
    box-shadow: 0 0 0 2px #73c9a455;
  }

  .control-button.failed {
    border-color: var(--error);
    box-shadow: 0 0 0 2px #df696c55;
  }

  .control-button.selected {
    border-color: var(--accent-bright);
    box-shadow: 0 0 0 2px #d3b77f66;
  }

  .editing .control-button:not(.add-button) {
    border-style: dashed;
  }

  .add-button {
    place-content: center;
    border-style: dashed;
    background: transparent;
    box-shadow: none;
    text-align: center;
  }

  .add-button .control-label {
    padding: 0;
    color: var(--accent);
    font-size: 0.8rem;
  }

  .button-editor {
    position: sticky;
    min-width: 0;
    top: 8px;
    display: grid;
    gap: 14px;
    padding: 14px;
    border: 1px solid #5a503b;
    border-radius: 7px;
    background: var(--panel);
  }

  .button-editor h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.1em;
  }

  .button-editor label,
  .editor-field {
    display: grid;
    gap: 6px;
  }

  .button-editor label > span,
  .editor-field > span {
    color: var(--muted);
    font: 700 0.64rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.08em;
  }

  .button-editor input,
  .button-editor select,
  .panel-title-input {
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.88rem "Bahnschrift", "Segoe UI", sans-serif;
  }

  .button-editor > *,
  .button-editor label,
  .editor-field {
    min-width: 0;
  }

  .button-editor input,
  .button-editor select {
    width: 100%;
    min-width: 0;
  }

  .button-editor label.inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .button-editor label.inline input {
    width: 100px;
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

  .hint,
  .button-editor small {
    margin: 0;
    overflow: visible;
    color: var(--muted);
    font-size: 0.8rem;
    text-overflow: clip;
    white-space: normal;
  }

  .field-path {
    margin-top: -8px;
    overflow: hidden;
    color: #6f6e66;
    font: 600 0.66rem "Cascadia Code", Consolas, monospace;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .editor-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .danger-button,
  .icon-button.danger {
    border-color: #7a4142;
    color: #ee9b9c;
  }

  .unsaved {
    margin: 0;
    color: var(--warning);
    font-size: 0.8rem;
  }

  @keyframes lamp-blink {
    to { opacity: 0.25; }
  }

  /* Paired phone: thumb-sized buttons, two per row, no double-tap zoom. */
  .remote .panel-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .remote .button-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(140px, 42vw), 1fr));
  }

  .remote .control-button {
    min-height: 96px;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .remote .cockpit-message {
    min-height: 1.3em;
  }

  @media (max-width: 900px) {
    .editing .cockpit-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .button-editor {
      position: static;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .light-moving .lamp,
    .keycap.listening {
      animation: none;
    }
  }
</style>
