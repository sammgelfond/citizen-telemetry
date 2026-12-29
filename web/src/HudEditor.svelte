<script lang="ts" module>
  /** Unsaved edits left behind when the tab closed: taken back when the same HUD opens again. */
  let left: { id: string; initial: string; draft: string } | null = null;
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { EditHistory } from "./history";
  import { groupFields } from "./fieldGroups";
  import { isInstrument } from "./cards";
  import BehindBar from "./dashboards/BehindBar.svelte";
  import { PIECES } from "./dashboards/pieces";
  import PieceSettings from "./dashboards/PieceSettings.svelte";
  import { skinOf, type DashboardHud } from "./dashboards";
  import SearchSelect, { type SearchGroup, type SearchOption } from "./SearchSelect.svelte";
  import CockpitWidget from "./CockpitWidget.svelte";
  import LookEditor from "./LookEditor.svelte";
  import InsertGallery from "./InsertGallery.svelte";
  import PanelCanvas from "./PanelCanvas.svelte";
  import {
    DECOR_HINTS,
    DECOR_KINDS,
    DECOR_NAMES,
    DEFAULT_SEGMENTS,
    DEPLOYMENT_FIELDS,
    DISPLAY_KINDS,
    ENUM_PREFIXES,
    GRIDS,
    MAX_LABEL_LENGTH,
    MAX_SEGMENTS,
    MAX_THRESHOLD_LABEL,
    MAX_THRESHOLDS,
    MAX_UNIT_LENGTH,
    MIN_SEGMENTS,
    SHAPES,
    TEXT_SIZES,
    THEMES,
    themeLabel,
    displayKind,
    fromTemplate,
    isDecor,
    newId,
    newThreshold,
    optionalNumber,
    withDisplayKind,
    type CockpitButton,
    type CockpitPanel,
    type DecorKind,
    type LookStateName,
    type ThemeName,
    type WidgetLook,
    type WidgetPos,
    type WidgetStyle
  } from "./cockpit";
  import {
    HUD_BACKGROUNDS,
    HUD_SHOW,
    type HudShowWhen,
    MAX_NAME,
    MAX_HUD_SIZE,
    MIN_HUD_SIZE,
    MIN_OPACITY,
    clampHudSide,
    clampOpacity,
    formatHudValue,
    hudCellsFor,
    hudFreeRect,
    HUD_MIN_CELLS,
    hudProblem,
    showsOnly,
    type Hud
  } from "./huds";
  import {
    asGalleryTemplate,
    MAX_TEMPLATE_NAME,
    MAX_USER_TEMPLATES,
    parseUserTemplates,
    templateFrom,
    type UserTemplate,
    type WidgetTemplate
  } from "./templates";

  type Field = { path: string; label: string; kind: "number" | "boolean" | "string" };

  /**
   * The HUD editor (HUDS tab → EDIT): the HUD's window (name, size, background, opacity, theme),
   * its widgets on the 48×27 grid in the HUD's own shape, INSERT limited to what only shows
   * (screens, dashboard cards, decorations, the player's own ones), and the settings of the
   * widget picked. Nothing is saved before DONE; CANCEL drops every change.
   *
   * A dashboard (DASHBOARD → DASHBOARDS, `hud.dash`) is edited here too: instead of its window, what is behind its
   * instruments, its theme and its view; and INSERT starts with its instruments.
   */
  let {
    hud,
    values,
    fields,
    enumLabels,
    saving,
    onsave,
    oncancel,
    ondirty = () => {},
    themes = [],
    onwear = () => {}
  }: {
    /** The HUD as saved; the editor works on its own copy. */
    hud: Hud | DashboardHud;
    values: Record<string, unknown>;
    fields: Field[];
    enumLabels: Record<string, string>;
    /** DONE is being saved. */
    saving: boolean;
    onsave: (hud: Hud | DashboardHud) => void;
    oncancel: () => void;
    ondirty?: (dirty: boolean) => void;
    /** A dashboard may wear a theme of the player's own; `onwear`: the one picked, to see it at once. */
    themes?: readonly { id: string; name: string }[];
    onwear?: (theme: string | null) => void;
  } = $props();

  const GRID = GRIDS["48x27"];
  const format = formatHudValue;

  const initial = untrack(() => JSON.stringify(hud));
  const resumed = left && left.initial === initial ? left.draft : null;
  left = null;
  let draft = $state<Hud & Partial<DashboardHud>>(JSON.parse(resumed ?? initial));
  const isDashboard = untrack(() => draft.dash !== undefined);
  /** What the page says it is. */
  const kindName = isDashboard ? "dashboard" : "HUD";
  $effect(() => {
    if (draft.dash) onwear(draft.dash.theme);
  });
  let selectedId = $state<string | null>(null);
  let message = $state("");
  let tone = $state<"muted" | "good" | "error">("muted");
  let lookTab = $state<LookStateName>("idle");
  let copiedLook = $state<{ style: WidgetStyle; look: WidgetLook | null } | null>(null);
  let trash = $state<"off" | "ready" | "over">("off");
  // Raw: fromTemplate clones it, and a $state proxy cannot be cloned.
  let dragged = $state.raw<WidgetTemplate | null>(null);
  const incoming = $derived.by(() => {
    if (!dragged) return null;
    // Its cockpit-page size in pixels on this HUD, given in 8×5 cells as PanelCanvas expects.
    const cells = cellsFor(dragged.size);
    return { name: dragged.name, size: { w: (cells.w * 8) / GRID.columns, h: (cells.h * 5) / GRID.rows }, button: fromTemplate(dragged.widget, []) };
  });

  /** On a HUD, the size it has on a cockpit page, in pixels; on a dashboard, in eighths and fifths of the page. */
  function cellsFor(size: { w: number; h: number }): { w: number; h: number } {
    if (!isDashboard) return hudCellsFor(size, draft);
    const part = (size: number, of: number, all: number) => Math.max(2, Math.min(all, Math.round((size * all) / of)));
    return { w: part(size.w, 8, GRID.columns), h: part(size.h, 5, GRID.rows) };
  }

  const dirty = $derived(JSON.stringify(draft) !== initial);
  const problem = $derived(hudProblem(draft, isDashboard ? "dashboard" : "HUD"));
  const selected = $derived(draft.buttons.find((button) => button.id === selectedId) ?? null);
  const fieldGroups = $derived(groupFields(fields));
  // PanelCanvas edits a panel: the HUD is one, on the fine grid. Read and written through the draft.
  const panel: CockpitPanel = {
    get id() {
      return draft.id;
    },
    get title() {
      return draft.name;
    },
    grid: "48x27",
    get theme() {
      return draft.theme as ThemeName;
    },
    get buttons() {
      return draft.buttons;
    },
    set buttons(buttons: CockpitButton[]) {
      draft.buttons = buttons;
    }
  };

  $effect(() => ondirty(dirty));

  function say(text: string, kind: "muted" | "good" | "error" = "muted") {
    message = text;
    tone = kind;
  }

  // --- Undo and redo: every change is a step; typing in one field counts as one. ---
  const history = new EditHistory();
  history.reset(resumed ?? initial);
  let historyTick = $state(0);
  const canUndo = $derived(historyTick >= 0 && history.canUndo);
  const canRedo = $derived(historyTick >= 0 && history.canRedo);

  $effect(() => {
    const snapshot = JSON.stringify(draft);
    const focused = document.activeElement;
    const key = focused instanceof HTMLInputElement ? `input:${focused.getAttribute("aria-label") ?? focused.type}` : "";
    history.record(snapshot, Date.now(), key);
    untrack(() => historyTick++);
  });

  function applyHistory(snapshot: string | null) {
    if (snapshot === null) return;
    draft = JSON.parse(snapshot);
    if (selectedId && !draft.buttons.some((button) => button.id === selectedId)) selectedId = null;
    historyTick++;
  }

  const undo = () => applyHistory(history.undo());
  const redo = () => applyHistory(history.redo());

  function onKeydown(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey) undo();
    else if (key === "y" || (key === "z" && event.shiftKey)) redo();
    else return;
    event.preventDefault();
  }

  // --- Widgets ---
  function takenIds(): string[] {
    return draft.buttons.map((button) => button.id);
  }

  /** The smallest a widget may be on a HUD: nothing is pressed, so no room for a finger is kept. */
  const smallestOnHud = (button: CockpitButton) => (isDecor(button) ? { w: 1, h: 1 } : isDashboard ? { w: 2, h: 2 } : { ...HUD_MIN_CELLS });

  /**
   * Room for a new widget of `cells`: the biggest free place up to that size, so it shrinks to fit
   * (near `at`, the pointer, when dropped); null when not even the smallest size fits.
   */
  function freePlace(cells: { w: number; h: number }, button: CockpitButton, at: { x: number; y: number } | null = null): WidgetPos | null {
    const taken = draft.buttons.filter((item) => !isDecor(item) && item.pos).map((item) => item.pos as WidgetPos);
    const rect = hudFreeRect(taken, cells, smallestOnHud(button), at);
    return rect ? { page: 0, ...rect } : null;
  }

  /** Where a new widget goes; a decoration sits on its own layer, so it always has room. */
  function placeFor(button: CockpitButton, size: { w: number; h: number }): WidgetPos | null {
    const cells = cellsFor(size);
    if (isDecor(button)) return { page: 0, x: 0, y: 0, ...cells };
    return freePlace(cells, button);
  }

  /** A template dragged over the HUD: under the pointer, shrunk to the free room there. */
  function placeDrop(at: { x: number; y: number }, cells: { w: number; h: number }, button: CockpitButton): { pos: WidgetPos; valid: boolean } {
    if (isDecor(button)) {
      const x = Math.max(0, Math.min(GRID.columns - cells.w, Math.round(at.x - cells.w / 2)));
      const y = Math.max(0, Math.min(GRID.rows - cells.h, Math.round(at.y - cells.h / 2)));
      return { pos: { page: 0, x, y, ...cells }, valid: true };
    }
    const pos = freePlace(cells, button, at);
    return pos ? { pos, valid: true } : { pos: { page: 0, x: 0, y: 0, ...cells }, valid: false };
  }

  /** A new widget for the HUD: it only shows, so a card keeps no zones. */
  function hudWidget(template: WidgetTemplate): CockpitButton {
    const button = fromTemplate(template.widget, takenIds());
    return { ...button, actions: [], hidden: false, locked: false };
  }

  function insert(template: WidgetTemplate, at: WidgetPos | null = null) {
    const button = hudWidget(template);
    const pos = at ?? placeFor(button, template.size);
    if (!pos) {
      say("NO ROOM: the HUD is full. Make its widgets smaller, or the window bigger.", "error");
      return;
    }
    draft.buttons.push({ ...button, pos: { ...pos, page: 0 } });
    selectedId = button.id;
    const wanted = cellsFor(template.size);
    const shrunk = pos.w < wanted.w || pos.h < wanted.h;
    say(
      `${template.name} added${shrunk ? ", made smaller to fit" : ""}. ${button.type === "display" && !button.state.field ? "Pick the value it shows on the right." : "Change it on the right."}`,
      "good"
    );
  }

  function remove(buttonId: string) {
    const button = draft.buttons.find((item) => item.id === buttonId);
    draft.buttons = draft.buttons.filter((item) => item.id !== buttonId);
    if (selectedId === buttonId) selectedId = null;
    say(`${button?.label || "The widget"} deleted. UNDO brings it back.`, "good");
  }

  function duplicateSelected() {
    if (!selected?.pos) return;
    const copy: CockpitButton = { ...$state.snapshot(selected), id: newId("button", takenIds()), locked: false };
    const pos = isDecor(copy) ? { ...selected.pos } : freePlace({ w: selected.pos.w, h: selected.pos.h }, copy);
    if (!pos) {
      say("NO ROOM for a copy on this HUD.", "error");
      return;
    }
    draft.buttons.push({ ...copy, pos });
    selectedId = copy.id;
  }

  function setStyle(patch: Partial<WidgetStyle>) {
    if (selected) selected.style = { ...selected.style, ...patch };
  }

  function setLook(look: WidgetLook | null) {
    if (selected) selected.look = look;
  }

  function copyLook() {
    if (selected) copiedLook = $state.snapshot({ style: selected.style, look: selected.look });
  }

  function pasteLook() {
    if (!selected || !copiedLook) return;
    const copy = structuredClone($state.snapshot(copiedLook));
    selected.style = copy.style;
    selected.look = copy.look;
  }

  function setDecor(kind: DecorKind) {
    if (selected) selected.decor = kind;
  }

  // --- The value shown ---
  function valueGroups(button: CockpitButton): SearchGroup[] {
    const current = button.state.field;
    const top: SearchOption[] = [{ value: "", label: "Pick a value" }];
    if (current && !fields.some((field) => field.path === current)) top.push({ value: current, label: current });
    return [
      { label: "", options: top },
      ...fieldGroups.map((group) => ({
        label: group.label,
        options: group.fields.map((field) => ({ value: field.path, label: field.label, search: field.path }))
      }))
    ];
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

  // --- When the HUD shows ---
  const SHOW_NAMES: Record<HudShowWhen, string> = { always: "ALWAYS", ship: "IN A SHIP", foot: "ON FOOT", value: "ON A VALUE" };
  const SHOW_HINTS: Record<HudShowWhen, string> = {
    always: "Over the game all the time.",
    ship: "Only while you sit in a ship's seat.",
    foot: "Only on foot or in EVA.",
    value: "Only while the value picked is on (or equal to the value given)."
  };

  function setShow(when: HudShowWhen) {
    draft.show = when === "value" ? { when, field: draft.show.field, equals: draft.show.equals } : { when, field: null, equals: null };
  }

  function showFieldGroups(): SearchGroup[] {
    const current = draft.show.field;
    const top: SearchOption[] = [{ value: "", label: "Pick a value" }];
    if (current && !fields.some((field) => field.path === current)) top.push({ value: current, label: current });
    return [
      { label: "", options: top },
      ...fieldGroups.map((group) => ({
        label: group.label,
        options: group.fields.map((field) => ({ value: field.path, label: field.label, search: field.path }))
      }))
    ];
  }

  // --- The window ---
  function setSide(axis: "width" | "height", input: HTMLInputElement) {
    draft[axis] = clampHudSide(Number(input.value), axis);
    input.value = String(draft[axis]);
  }

  // --- The player's own templates (INSERT → MINE, SAVE AS TEMPLATE) ---
  let userTemplates = $state.raw<UserTemplate[]>([]);
  let templateName = $state("");
  let savingTemplate = $state(false);
  const mineGallery = $derived(userTemplates.map(asGalleryTemplate));

  async function saveAsTemplate() {
    if (!selected) return;
    if (userTemplates.length >= MAX_USER_TEMPLATES) {
      say(`You can keep at most ${MAX_USER_TEMPLATES} templates: delete some in the COCKPIT's INSERT → MINE.`, "error");
      return;
    }
    const name = (templateName.trim() || selected.label || "My widget").slice(0, MAX_TEMPLATE_NAME);
    const button = $state.snapshot(selected) as CockpitButton;
    const ids = new Set(userTemplates.map((item) => item.id));
    let id = "";
    do id = `tpl-${Math.random().toString(36).slice(2, 10)}`;
    while (ids.has(id));
    const template = templateFrom(button, button.pos, GRID, name, id);
    savingTemplate = true;
    try {
      const response = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templates: [...userTemplates, template] })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save your templates.");
      userTemplates = parseUserTemplates(body);
      templateName = "";
      say(`${template.name} saved: find it in INSERT → MINE, here and in the COCKPIT.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      savingTemplate = false;
    }
  }

  function done() {
    if (problem) {
      say(problem, "error");
      return;
    }
    const clean = $state.snapshot(draft) as Hud | DashboardHud;
    onsave({ ...clean, name: clean.name.trim() });
  }

  /** CANCEL: the changes go, they are not kept for later. */
  let dropped = false;

  function cancel() {
    if (dirty && !window.confirm(`Drop the changes made to this ${kindName}?`)) return;
    dropped = true;
    oncancel();
  }

  onMount(() => {
    // Leaving the tab keeps the changes for when this HUD is edited again (DONE and CANCEL close first).
    const keep = () => {
      const now = JSON.stringify($state.snapshot(draft));
      if (!dropped && now !== initial) left = { id: draft.id, initial, draft: now };
    };
    void fetch("/api/templates")
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => {
        if (body) userTemplates = parseUserTemplates(body);
      })
      .catch(() => {});
    return keep;
  });
</script>

<svelte:window onkeydown={onKeydown} />

<section class="hud-editor" aria-label={`Edit ${draft.name}`}>
  <header class="window-bar">
    <label class="name">
      <span>NAME</span>
      <input bind:value={draft.name} maxlength={MAX_NAME} aria-label={`${isDashboard ? "Dashboard" : "HUD"} name`} />
    </label>
    {#if draft.dash}
      <BehindBar bind:setup={draft.dash} {themes} />
    {:else}
    <label class="side">
      <span>WIDTH</span>
      <input type="number" min={MIN_HUD_SIZE.width} max={MAX_HUD_SIZE.width} step="10" value={draft.width}
        aria-label="Window width in pixels" onchange={(event) => setSide("width", event.currentTarget)} />
    </label>
    <label class="side">
      <span>HEIGHT</span>
      <input type="number" min={MIN_HUD_SIZE.height} max={MAX_HUD_SIZE.height} step="10" value={draft.height}
        aria-label="Window height in pixels" onchange={(event) => setSide("height", event.currentTarget)} />
    </label>
    <div class="field">
      <span>BACKGROUND</span>
      <div class="segmented" role="group" aria-label="Background">
        {#each HUD_BACKGROUNDS as background (background)}
          <button class:active={draft.background === background} onclick={() => (draft.background = background)}>{background.toUpperCase()}</button>
        {/each}
      </div>
    </div>
    <label class="opacity">
      <span>OPACITY · {draft.opacity} %</span>
      <input type="range" min={MIN_OPACITY} max="100" step="5" value={draft.opacity} aria-label="Opacity"
        oninput={(event) => (draft.opacity = clampOpacity(Number(event.currentTarget.value)))} />
    </label>
    <label class="theme">
      <span>THEME</span>
      <select bind:value={draft.theme} aria-label="Theme of the widgets">
        {#each THEMES as theme (theme)}<option value={theme}>{themeLabel(theme)}</option>{/each}
      </select>
    </label>
    <div class="field">
      <span>SHOW</span>
      <div class="segmented" role="group" aria-label="When the HUD shows">
        {#each HUD_SHOW as when (when)}
          <button class:active={draft.show.when === when} title={SHOW_HINTS[when]} onclick={() => setShow(when)}>{SHOW_NAMES[when]}</button>
        {/each}
      </div>
    </div>
    {/if}
    <div class="actions">
      <button class="button" disabled={!canUndo} onclick={undo} title="Undo (Ctrl+Z)">↶ UNDO</button>
      <button class="button" disabled={!canRedo} onclick={redo} title="Redo (Ctrl+Y)">↷ REDO</button>
      <button class="button" disabled={saving} onclick={cancel}>CANCEL</button>
      <button class="button accent-button" disabled={saving || Boolean(problem)} title={problem || `Save this ${kindName}`} onclick={done}>
        {saving ? "SAVING…" : "DONE"}
      </button>
    </div>
  </header>
  {#if draft.show.when === "value"}
    {@const choices = enumChoices(draft.show.field)}
    <div class="show-row">
      <label class="show-field">
        <span>SHOWS WHILE</span>
        <SearchSelect
          groups={showFieldGroups()}
          value={draft.show.field ?? ""}
          onchange={(field) => (draft.show = { when: "value", field: field || null, equals: null })}
          label="Value that shows the HUD"
          placeholder="Search values…"
        />
      </label>
      <label class="show-equals">
        <span>IS</span>
        {#if choices.length}
          <select value={draft.show.equals ?? ""} aria-label="Shows when the value is"
            onchange={(event) => (draft.show.equals = event.currentTarget.value || null)}>
            <option value="">ON (any)</option>
            {#each choices as choice (choice)}<option value={choice}>{enumLabels[choice] ?? choice}</option>{/each}
          </select>
        {:else}
          <input value={draft.show.equals ?? ""} placeholder="ON (any)" aria-label="Shows when the value is"
            onchange={(event) => (draft.show.equals = event.currentTarget.value.trim() || null)} />
        {/if}
      </label>
      <small class="hint">
        ON means true, a number other than 0, or a state. During MOVE HUDS every HUD shows, so you can place it;
        without the game's values it shows too.
      </small>
    </div>
  {/if}
  {#if message || problem}
    <p class={`message tone-${problem && !message ? "error" : tone}`} role="status">{message || problem}</p>
  {/if}

  <div class="editor-layout">
    <div class="side-column" class:trash-ready={trash !== "off"} class:trash-over={trash === "over"} data-trash>
      {#if trash !== "off"}
        <div class="trash-zone" aria-hidden="true"><b>✕</b>DROP HERE<br />TO DELETE</div>
      {/if}
      <InsertGallery
        theme={draft.theme as ThemeName}
        target={draft.name || `the ${kindName}`}
        pieces={isDashboard ? PIECES : []}
        {values}
        {format}
        mine={mineGallery}
        allow={(template) => showsOnly(template.widget as { type: CockpitButton["type"] })}
        keys={false}
        busy={savingTemplate}
        onpick={(template) => insert(template)}
        ondrag={(template) => (dragged = template)}
      />
    </div>

    <div class="canvas-column">
      <PanelCanvas
        {panel}
        {values}
        {format}
        {selectedId}
        keyLabel={() => ""}
        onselect={(id) => (selectedId = id)}
        onmessage={(text) => say(text, "error")}
        {incoming}
        ondrop={(pos) => dragged && insert(dragged, pos)}
        ontrash={(state) => (trash = state)}
        ondelete={remove}
        hud={{ width: draft.width, height: draft.height, background: draft.background, back: draft.dash?.back }}
        smallest={smallestOnHud}
        {placeDrop}
      />
      <small class="hint">
        {#if isDashboard}
          Laid out for a wide window: it grows and shrinks with yours. Arrows move the widget picked, Shift + arrows resize it.
        {:else}
          The window is {draft.width} × {draft.height} px over the game: it is laid out at that size, then enlarged here to place widgets easily.
          Values are dimmed in the HUD while the game is not sending them.
        {/if}
      </small>
    </div>

    <aside class="widget-settings" aria-label="Widget settings">
      {#if selected}
        <h3>WIDGET SETTINGS</h3>
        <label>
          <span>{selected.type === "decor" ? "TEXT" : "NAME"}</span>
          <input bind:value={selected.label} maxlength={MAX_LABEL_LENGTH} placeholder={selected.type === "decor" ? "No text" : ""} aria-label="Widget name" />
        </label>

        {#if selected.type === "decor"}
          <div class="editor-field">
            <span>DECORATION</span>
            <div class="segmented kinds">
              {#each DECOR_KINDS as kind (kind)}
                <button class:active={selected.decor === kind} onclick={() => setDecor(kind)}>{DECOR_NAMES[kind]}</button>
              {/each}
            </div>
            <small class="hint">{DECOR_HINTS[selected.decor ?? "plate"]} It sits under the other widgets.</small>
          </div>
        {:else if isInstrument(selected.card)}
          <PieceSettings button={selected} onchange={(piece) => selected && (selected.piece = piece)} />
        {:else if selected.type === "card"}
          <small class="hint">A dashboard card shows the same values as on the DASHBOARD tab. On a {kindName} nothing is pressed.</small>
        {/if}

        {#if selected.type === "display"}
          {@const shown = selected.display}
          {@const kind = displayKind(shown)}
          <div class="editor-field">
            <span>VALUE SHOWN</span>
            <SearchSelect
              groups={valueGroups(selected)}
              value={selected.state.field ?? ""}
              onchange={(field) => selected && (selected.state = { field: field || null, activeValue: null })}
              label="Value shown"
              placeholder="Search values…"
            />
          </div>
          {#if selected.state.field}<small class="field-path">{selected.state.field}</small>{/if}

          <div class="editor-field">
            <span>SHOW AS</span>
            <div class="segmented kinds">
              {#each DISPLAY_KINDS as choice (choice)}
                <button class:active={kind === choice} onclick={() => selected && (selected.display = withDisplayKind(shown, choice))}>{choice.toUpperCase()}</button>
              {/each}
            </div>
            {#if kind === "segments"}
              <label class="inline">
                <span>BLOCKS</span>
                <input type="number" min={MIN_SEGMENTS} max={MAX_SEGMENTS} step="1" value={shown.segments ?? DEFAULT_SEGMENTS} aria-label="Blocks"
                  onchange={(event) => {
                    const count = Math.round(Number(event.currentTarget.value));
                    shown.segments = Number.isFinite(count) ? Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, count)) : DEFAULT_SEGMENTS;
                    event.currentTarget.value = String(shown.segments);
                  }} />
              </label>
            {/if}
            <div class="display-range">
              <label class="inline">
                <span>MIN</span>
                <input type="number" placeholder="auto" value={shown.min ?? ""} aria-label="Minimum" onchange={(event) => (shown.min = optionalNumber(event.currentTarget.value))} />
              </label>
              <label class="inline">
                <span>MAX</span>
                <input type="number" placeholder="auto" value={shown.max ?? ""} aria-label="Maximum" onchange={(event) => (shown.max = optionalNumber(event.currentTarget.value))} />
              </label>
              <label class="inline">
                <span>UNIT</span>
                <input bind:value={shown.unit} maxlength={MAX_UNIT_LENGTH} placeholder="m/s" aria-label="Unit" />
              </label>
            </div>
            <small class="hint">MIN and MAX set where a bar or gauge is empty and full. Values from 0 to 1 fill it on their own.</small>
          </div>

          {#if kind === "lamp" && needsValue(selected.state.field)}
            {@const choices = enumChoices(selected.state.field)}
            <label>
              <span>LIT WHEN VALUE IS</span>
              {#if choices.length}
                <select value={selected.state.activeValue ?? ""} aria-label="Lit when value is"
                  onchange={(event) => selected && (selected.state.activeValue = event.currentTarget.value || null)}>
                  <option value="">Pick a value</option>
                  {#each choices as choice (choice)}<option value={choice}>{enumLabels[choice] ?? choice}</option>{/each}
                </select>
              {:else}
                <input value={selected.state.activeValue ?? ""} placeholder="Exact value" aria-label="Lit when value is"
                  onchange={(event) => selected && (selected.state.activeValue = event.currentTarget.value.trim() || null)} />
              {/if}
            </label>
          {/if}

          <div class="editor-field">
            <span>COLOUR THRESHOLDS</span>
            {#if shown.thresholds.length > 0}
              <div class="threshold-row threshold-head" aria-hidden="true">
                <span>FROM</span><span></span><span>NAME</span><span>BLINK</span><span></span>
              </div>
            {/if}
            {#each shown.thresholds as threshold, index (index)}
              <div class="threshold-row">
                <input type="number" value={threshold.from} aria-label="From this value up" title="From this value up"
                  onchange={(event) => {
                    const value = optionalNumber(event.currentTarget.value);
                    if (value === null) event.currentTarget.value = String(threshold.from);
                    else threshold.from = value;
                  }} />
                <input type="color" class="threshold-color" bind:value={threshold.color} aria-label="Colour" title="Colour from this value up" />
                <input bind:value={threshold.label} maxlength={MAX_THRESHOLD_LABEL} placeholder="NAME" aria-label="Name" title="Shown by a STATUS display" />
                <input type="checkbox" class="threshold-blink" bind:checked={threshold.blink} aria-label="Blink" title="The reading pulses while the value is here" />
                <button class="icon-button" title="Remove this threshold" aria-label="Remove this threshold" onclick={() => shown.thresholds.splice(index, 1)}>✕</button>
              </div>
            {/each}
            {#if shown.thresholds.length < MAX_THRESHOLDS}
              <button class="button" onclick={() => shown.thresholds.push(newThreshold(shown))}>+ ADD THRESHOLD</button>
            {/if}
            <small class="hint">From each value up, the reading takes that colour. Compare with the number as it is shown: 20 means 20 %, not 0.2.</small>
          </div>
        {/if}

        <!-- The screens wear the theme, and only instruments of numbers have a text size. -->
        {#if !skinOf(selected.card)}
        <div class="editor-field">
          <span>STYLE</span>
          <div class="colour-row">
            <label class="colour">
              <input type="color" aria-label="Accent colour" value={selected.style.accent ?? "#d3b77f"}
                oninput={(event) => setStyle({ accent: event.currentTarget.value })} />
              <span>ACCENT</span>
              {#if selected.style.accent}
                <button class="icon-button" title="Back to the default colour" aria-label="Reset accent colour" onclick={() => setStyle({ accent: null })}>✕</button>
              {/if}
            </label>
            <label class="colour">
              <input type="color" aria-label="Light colour" value={selected.style.backlight ?? "#73c9a4"}
                oninput={(event) => setStyle({ backlight: event.currentTarget.value })} />
              <span>LIGHT</span>
              {#if selected.style.backlight}
                <button class="icon-button" title="Back to the default colour" aria-label="Reset light colour" onclick={() => setStyle({ backlight: null })}>✕</button>
              {/if}
            </label>
          </div>
          <div class="segmented" role="group" aria-label="Text size">
            {#each TEXT_SIZES as size (size)}
              <button class:active={selected.style.textSize === size} onclick={() => setStyle({ textSize: size })}>{size.toUpperCase()}</button>
            {/each}
          </div>
          {#if !isInstrument(selected.card)}
          <div class="segmented" role="group" aria-label="Shape">
            {#each SHAPES as shape (shape)}
              <button class:active={selected.style.shape === shape} onclick={() => setStyle({ shape })}>{shape.toUpperCase()}</button>
            {/each}
          </div>
          {/if}
        </div>
        {/if}

        {#if !isInstrument(selected.card)}
        <div class="editor-field">
          <span>LOOK</span>
          <div class={`look-preview theme-${draft.theme}`} aria-label="Preview" inert>
            <CockpitWidget
              button={selected}
              theme={draft.theme}
              onHud
              {values}
              {format}
              editing={false}
              keyLabel=""
              previewLight={lookTab === "active" ? "on" : "off"}
              onpress={() => {}}
              onselect={() => {}}
            />
          </div>
          <LookEditor look={selected.look} label={selected.label} bind:tab={lookTab} onchange={setLook} />
          <div class="editor-actions">
            <button class="button" onclick={copyLook}>COPY LOOK</button>
            <button class="button" disabled={!copiedLook} onclick={pasteLook}>PASTE LOOK</button>
            <button class="button" disabled={!selected.look} onclick={() => setLook(null)}>RESET LOOK</button>
          </div>
        </div>
        {/if}

        <div class="editor-actions">
          <button class="button" class:accent-button={selected.hidden} aria-pressed={selected.hidden} title="A hidden widget is drawn only while editing"
            onclick={() => selected && (selected.hidden = !selected.hidden)}>{selected.hidden ? "HIDDEN · SHOW" : "HIDE"}</button>
          <button class="button" class:accent-button={selected.locked} aria-pressed={selected.locked} title="A locked widget cannot be moved or resized"
            onclick={() => selected && (selected.locked = !selected.locked)}>{selected.locked ? "LOCKED · UNLOCK" : "LOCK"}</button>
        </div>
        <!-- An instrument is only for dashboards: the COCKPIT and the HUDS could not take it. -->
        {#if !isInstrument(selected.card)}
        <div class="editor-field">
          <span>TEMPLATE</span>
          <div class="template-row">
            <input bind:value={templateName} maxlength={MAX_TEMPLATE_NAME} placeholder={selected.label || "My widget"} aria-label="Template name" />
            <button class="button accent-button" disabled={savingTemplate} onclick={saveAsTemplate}>{savingTemplate ? "SAVING…" : "SAVE AS TEMPLATE"}</button>
          </div>
          <small class="hint">Keeps a copy of this widget in INSERT → MINE, here and in the COCKPIT.</small>
        </div>
        {/if}
        <div class="editor-actions">
          <button class="button" onclick={duplicateSelected}>DUPLICATE</button>
          <button class="button danger-button" onclick={() => selected && remove(selected.id)}>DELETE</button>
        </div>
      {:else}
        <h3>WIDGET SETTINGS</h3>
        <p class="hint">
          Pick {isDashboard ? "an instrument" : "a widget on the HUD"}, or add one from INSERT{isDashboard ? "" : ": screens, dashboard cards and decorations"}. A {kindName} only shows values; it never
          presses a key.
        </p>
      {/if}
      {#if dirty}<p class="unsaved">Unsaved changes. Press DONE to save{isDashboard ? "" : "; the HUD over the game changes then"}.</p>{/if}
    </aside>
  </div>
</section>

<style>
  .hud-editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-width: 0;
  }

  .window-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px 14px;
    padding: 10px 12px;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--background));
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .window-bar label,
  .window-bar .field,
  .widget-settings label,
  .editor-field {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .window-bar span,
  .widget-settings label > span,
  .editor-field > span {
    color: var(--muted);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .window-bar input,
  .window-bar select,
  .widget-settings input,
  .widget-settings select {
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.88rem var(--font-ui);
  }

  .window-bar .name input {
    width: 190px;
  }

  .window-bar .side input {
    width: 86px;
  }

  .window-bar .opacity input {
    width: 140px;
    padding: 0;
    accent-color: var(--accent);
  }

  .window-bar .actions {
    display: flex;
    gap: 6px;
    margin-left: auto;
  }

  .show-row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 14px;
    padding: 10px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .show-row label {
    display: grid;
    gap: 6px;
  }

  .show-row span {
    color: var(--muted);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .show-field {
    width: 320px;
  }

  .show-row :global(.search-select > button) {
    min-height: 34px;
    padding: 0 10px;
    font: 600 0.88rem var(--font-ui);
  }

  .show-row select,
  .show-row input {
    min-height: 34px;
    min-width: 180px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.88rem var(--font-ui);
  }

  .show-row .hint {
    flex: 1 1 260px;
  }

  .message {
    margin: 0;
    font: 600 0.8rem var(--font-ui);
  }

  .tone-good {
    color: var(--ink-good, var(--good));
  }

  .tone-error {
    color: var(--ink-error, var(--error));
  }

  .tone-muted {
    color: var(--muted);
  }

  .editor-layout {
    display: grid;
    grid-template-columns: 210px minmax(0, 1fr) 290px;
    align-items: start;
    gap: 12px;
  }

  .canvas-column {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .side-column {
    position: relative;
    min-width: 0;
  }

  /* Dragging a widget of the HUD: the INSERT column takes it to delete it. */
  .trash-zone {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: grid;
    place-content: center;
    gap: 6px;
    border: 2px dashed color-mix(in srgb, var(--error) 60%, transparent);
    border-radius: calc(7px * var(--round));
    background: color-mix(in srgb, var(--background) 86%, transparent);
    color: var(--ink-error, var(--error));
    font: 700 0.75rem var(--font-mono);
    letter-spacing: 0.08em;
    text-align: center;
    pointer-events: none;
  }

  .trash-zone b {
    font-size: 1.6rem;
  }

  .trash-over .trash-zone {
    background: color-mix(in srgb, var(--error) 22%, var(--background));
  }

  .widget-settings {
    position: sticky;
    top: calc(var(--bar, 0px) + 8px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: max-content;
    align-content: start;
    gap: 14px;
    min-width: 0;
    max-height: calc(100vh - 16px - var(--bar, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--background));
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .widget-settings h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  .widget-settings input,
  .widget-settings select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
  }

  .widget-settings :global(.search-select > button) {
    min-height: 34px;
    padding: 0 10px;
    font: 600 0.88rem var(--font-ui);
  }

  .widget-settings label.inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .widget-settings label.inline input {
    width: 100px;
  }

  .look-preview {
    height: 104px;
    padding: 8px;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: var(--p-bg, var(--panel-deep));
    pointer-events: none;
  }

  .segmented {
    display: inline-flex;
    justify-self: start;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
  }

  .segmented.kinds {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .segmented button {
    min-width: 62px;
    min-height: 30px;
    padding: 0 6px;
    border: 0;
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
    font: 700 0.66rem var(--font-mono);
  }

  .segmented button.active {
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
    color: var(--accent-bright);
  }

  .template-row {
    display: flex;
    gap: 6px;
  }

  .template-row input {
    flex: 1;
  }

  .template-row .button {
    flex: none;
  }

  .colour-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .widget-settings label.colour {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .widget-settings label.colour input,
  .widget-settings input.threshold-color {
    width: 34px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    cursor: pointer;
  }

  .widget-settings input.threshold-color {
    width: 30px;
  }

  .display-range {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .widget-settings .display-range label.inline {
    display: grid;
    gap: 3px;
  }

  .widget-settings .display-range label.inline input {
    width: 100%;
  }

  .threshold-row {
    display: grid;
    grid-template-columns: 60px 30px minmax(0, 1fr) 36px 28px;
    align-items: center;
    gap: 5px;
  }

  .threshold-head span {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .widget-settings input.threshold-blink {
    justify-self: center;
    width: 16px;
    height: 16px;
  }

  .hint,
  .widget-settings small {
    margin: 0;
    overflow: visible;
    color: var(--muted);
    font-size: 0.8rem;
    text-overflow: clip;
    white-space: normal;
  }

  .widget-settings .field-path {
    display: block;
    margin-top: -8px;
    overflow: hidden;
    color: color-mix(in srgb, var(--background) 30%, var(--muted));
    font: 600 0.66rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .editor-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .danger-button {
    border-color: color-mix(in srgb, var(--error) 49%, var(--panel));
    color: var(--ink-error);
  }

  .unsaved {
    margin: 0;
    color: var(--warning);
    font-size: 0.8rem;
  }

  @media (max-width: 1100px) {
    .editor-layout {
      grid-template-columns: 180px minmax(0, 1fr);
    }

    .widget-settings {
      grid-column: 1 / -1;
      position: static;
      max-height: none;
    }
  }
</style>
