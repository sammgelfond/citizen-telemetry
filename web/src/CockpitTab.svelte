<script lang="ts">
  import { onMount, setContext, untrack, type Snippet } from "svelte";
  import { EditHistory } from "./history";
  import { groupFields } from "./fieldGroups";
  import SearchSelect, { type SearchGroup, type SearchOption } from "./SearchSelect.svelte";
  import ProfileBar from "./ProfileBar.svelte";
  import GameBindPicker from "./GameBindPicker.svelte";
  import KeyCheck from "./KeyCheck.svelte";
  import type { AccountStatus } from "./account";
  import GalleryView from "./GalleryView.svelte";
  import { inPlaceOf, type PanelShelf, type What } from "./gallery";
  import GameActionPicker from "./GameActionPicker.svelte";
  import CockpitWidget from "./CockpitWidget.svelte";
  import LookEditor from "./LookEditor.svelte";
  import InsertGallery from "./InsertGallery.svelte";
  import {
    asGalleryTemplate,
    type GalleryTab,
    MAX_TEMPLATE_NAME,
    MAX_PACK_BYTES,
    MAX_USER_TEMPLATES,
    parseUserTemplates,
    readPack,
    templateFrom,
    TEMPLATES,
    type UserTemplate,
    type WidgetTemplate
  } from "./templates";
  import { PRESETS, type PanelPreset } from "./presets";
  import { CARD_DATA, CARD_ZONE_LIST, NO_CARD_DATA, type CardData } from "./cards";
  import CockpitPager from "./CockpitPager.svelte";
  import PanelCanvas from "./PanelCanvas.svelte";
  import TileIcon from "./widgets/TileIcon.svelte";
  import { canBeTile, guessTile, TILE_ICONS, TILE_READINGS, withTiles } from "./tiles";
  import type { BoundKey, GameAction, GameBind, PressKind } from "./cockpit";
  import { DEFAULT_PROFILE, parseProfileInfo, profileLabel, type ProfileInfo, type ShipProfileState } from "./profiles";
  import {
    allButtonIds,
    buttonProblem,
    buttonState,
    DISPLAY_KINDS,
    displayKind,
    withDisplayKind,
    newThreshold,
    MAX_THRESHOLDS,
    MAX_THRESHOLD_LABEL,
    MIN_SEGMENTS,
    MAX_SEGMENTS,
    DEFAULT_SEGMENTS,
    MAX_UNIT_LENGTH,
    optionalNumber,
    withType,
    withControl,
    hasOwnKey,
    zonesOnly,
    CONTROL_ZONE_LIST,
    HOLD_RING_MS,
    type ControlKind,
    type WidgetType,
    captureKey,
    clampDelay,
    clampHold,
    isModifierCode,
    DEFAULT_HOLD_MS,
    pickedHold,
    keyText,
    MAX_SEQUENCE_MS,
    MAX_STEP_DELAY_MS,
    MAX_STEPS,
    newStep,
    pressText,
    pressKind,
    withPress,
    sequenceDurationMs,
    type RunningMacro,
    MAX_HOLD_MS,
    MAX_LABEL_LENGTH,
    MIN_HOLD_MS,
    moveItem,
    newButton,
    newId,
    newPanel,
    type CockpitButton,
    type CockpitControls,
    type CockpitPanel,
    type WidgetPos,
    type ZonePatch,
    MAX_ACTIONS,
    setZone,
    findFreePlace,
    MAIN_ACTION,
    pressTarget,
    fromTemplate,
    insertPlace,
    smallestSize,
    decorPlace,
    placeInPanel,
    MAX_PAGES,
    DECOR_KINDS,
    DECOR_NAMES,
    DECOR_HINTS,
    DEPLOYMENT_FIELDS,
    ENUM_PREFIXES,
    type DecorKind,
    frozenPlaces,
    panelFromPreset,
    MAX_PANELS,
    MAX_PANEL_FILE_BYTES,
    readPanelPack,
    withFreshIds,
    isDecor,
    gridOf,
    pageLayout,
    SHAPES,
    TEXT_SIZES,
    PANEL_THEMES,
    vibrationFor,
    gameActionLabel,
    canPress,
    autoPage,
    playContext,
    type PanelShow,
    type LookStateName,
    type WidgetLook,
    type WidgetStyle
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
    remote = false,
    shipProfile = { ship: null, controls: DEFAULT_PROFILE },
    macro = null,
    cardData = {},
    autoSwitch = true,
    galleryOffered = false,
    account = null,
    oncloudsave = null,
    hudsAvailable = false,
    cansee = () => true,
    onseehud = () => {},
    onseetheme = () => {},
    ongallery = null,
    onautoswitch = () => {},
    fullTabs,
    onfull = () => {}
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
    /** Ship flown now and the profiles it uses (from the live state). */
    shipProfile?: ShipProfileState;
    /** Sequence running now, from the live state (it may have been started on another screen). */
    macro?: RunningMacro | null;
    /** What dashboard cards need besides the values (fuel estimate, ship pictures, live stream). */
    cardData?: Partial<Omit<CardData, "ship">>;
    /** AUTO (saved on the PC): panels with a SHOW WHEN rule turn up by themselves in play. */
    autoSwitch?: boolean;
    /** This app has the GALLERY. */
    galleryOffered?: boolean;
    /** For the GALLERY: the state's `account`, and how SETTINGS → CLOUD SAVE opens. */
    account?: AccountStatus | null;
    oncloudsave?: (() => void) | null;
    /** This app can open HUDs over the game. */
    hudsAvailable?: boolean;
    /** GALLERY: whether this window can show what was just added; a HUD is in another tab. */
    cansee?: (what: What) => boolean;
    onseehud?: (id: string) => void;
    /** Shows the player's themes, in SETTINGS. */
    onseetheme?: () => void;
    /** Opens the GALLERY's own tab; null, in a window without it: in place of the cockpit. */
    ongallery?: ((what: What, back: string) => void) | null;
    onautoswitch?: (enabled: boolean) => void;
    /** The app's tabs, shown at the top of FULL SCREEN (the phone's page only). */
    fullTabs?: Snippet;
    /** FULL SCREEN was opened or left. */
    onfull?: (on: boolean) => void;
  } = $props();

  // Every card in this tab (panels, phone pages, previews) reads it through CardFace.
  setContext(CARD_DATA, {
    get data(): CardData {
      return { ...NO_CARD_DATA, ...cardData, ship: shipProfile.ship };
    }
  });

  let controls = $state<CockpitControls>({ version: 1, panels: [] });
  let saved = $state<CockpitControls>({ version: 1, panels: [] });
  let loaded = $state(false);
  let info = $state<ProfileInfo>({ profile: DEFAULT_PROFILE, active: DEFAULT_PROFILE, ship: null, ships: [] });
  let editing = $state(false);

  // SHOW WHEN: the context last followed (plain, not reactive) and the panel it turned to, for
  // both pagers. Nothing moves while editing or with AUTO off; a change seen meanwhile is
  // followed once play comes back, and turning AUTO on follows the context of the moment.
  let followed: PanelShow[] = [];
  let autoTarget = $state<{ panelId: string; page: number; seq: number } | null>(null);
  // A string, so the effect below runs only when the context changes, not at each frame.
  const playing = $derived(playContext(values).join(" "));
  const hasRules = $derived(controls.panels.some((panel) => (panel.pageShow ?? []).some((rule) => rule !== null)));
  $effect(() => {
    const context = (playing ? playing.split(" ") : []) as PanelShow[];
    const on = autoSwitch;
    const paused = editing;
    const ready = loaded;
    untrack(() => {
      if (!on) followed = [];
      // Before the panels load there is nothing to turn to: the context waits for them.
      if (!on || paused || !ready) return;
      const target = autoPage(followed, context, controls.panels);
      followed = context;
      if (target) autoTarget = { ...target, seq: (autoTarget?.seq ?? 0) + 1 };
    });
  });
  /** Full-screen pages, made for a phone held sideways. */
  let fullscreen = $state(false);
  export function setFull(on: boolean) {
    fullscreen = on;
    onfull(on);
  }
  /** The page in view, in the tab or in full screen: each opens where the other was. */
  let place = $state<{ panelId: string; page: number } | null>(null);
  let tabPager = $state<CockpitPager>();
  let fullPager = $state<CockpitPager>();
  /** Turns the pages of the view shown, the tab's or FULL SCREEN's; false when there is nothing to turn. */
  export function turnPage(step: number): boolean {
    return (fullPager ?? tabPager)?.turnPage(step) ?? false;
  }
  /** Panel shown in the editor (one at a time, picked with the panel tabs). */
  let editPanelId = $state<string | null>(null);
  const editPanel = $derived(controls.panels.find((panel) => panel.id === editPanelId) ?? controls.panels[0] ?? null);
  /** Side columns of the editor folded away, for a bigger grid. */
  let galleryFolded = $state(false);
  let settingsFolded = $state(false);
  let saving = $state(false);
  let selected = $state<{ panelId: string; buttonId: string } | null>(null);
  let capturing = $state(false);
  /** Whose key the capture fills: the widget's own key, one sequence step, or one zone. */
  type CaptureTarget = { kind: "main" } | { kind: "step"; index: number } | { kind: "zone"; id: string };
  let captureTarget = $state<CaptureTarget>({ kind: "main" });
  const capturingStep = (index: number) => capturing && captureTarget.kind === "step" && captureTarget.index === index;
  const capturingZone = (id: string) => capturing && captureTarget.kind === "zone" && captureTarget.id === id;
  let captureHint = $state("");
  let pressing = $state<string | null>(null);
  let flash = $state<{ buttonId: string; ok: boolean } | null>(null);
  let message = $state("");
  let messageTone = $state<"muted" | "good" | "error">("muted");
  let flashTimer: number | undefined;
  /** Undo and redo while editing; reset whenever the panels are loaded or saved. */
  const history = new EditHistory();
  let historyTick = $state(0);
  const canUndo = $derived(historyTick >= 0 && editing && history.canUndo);
  const canRedo = $derived(historyTick >= 0 && editing && history.canRedo);
  /** COPY LOOK takes the style and the look together; PASTE LOOK puts both on another widget. */
  let copiedLook = $state<{ style: WidgetStyle; look: WidgetLook | null } | null>(null);
  /** Look state being edited; the preview shows the widget in that state. */
  let lookTab = $state<LookStateName>("idle");

  const dirty = $derived(JSON.stringify(controls) !== JSON.stringify(saved));
  const selectedPanel = $derived(controls.panels.find((panel) => panel.id === selected?.panelId));
  const selectedButton = $derived(selectedPanel?.buttons.find((button) => button.id === selected?.buttonId));
  const fieldGroups = $derived(groupFields(fields));
  const saveProblem = $derived(
    controls.panels.flatMap((panel) => panel.buttons).map(buttonProblem).find(Boolean) ?? ""
  );

  // Every edit is one undo step; typing in one field counts as a single step.
  $effect(() => {
    const snapshot = JSON.stringify(controls);
    if (!editing) return;
    const focused = document.activeElement;
    const key = focused instanceof HTMLInputElement ? `input:${focused.getAttribute("aria-label") ?? focused.type}` : "";
    history.record(snapshot, Date.now(), key);
    untrack(() => historyTick++);
  });

  $effect(() => ondirty(editing && dirty));

  // Another window saved: take its version, unless there are unsaved changes here.
  let seenRevision = 0;
  $effect(() => {
    const revision = externalRevision;
    if (revision === seenRevision) return;
    seenRevision = revision;
    // Outside the editor the panels follow the ship; the editor keeps the profile being edited.
    if (!dirty) void load(editing ? info.profile : undefined);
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
    exported = false;
  }


  function profileUrl(base: string, name?: string): string {
    return name ? `${base}?profile=${encodeURIComponent(name)}` : base;
  }

  async function load(name?: string): Promise<void> {
    try {
      const response = await fetch(profileUrl("/api/controls", name));
      const body = await response.json();
      if (response.status === 404 && name) return load(); // that profile was deleted meanwhile
      if (!response.ok) throw new Error(body.error ?? "Could not load cockpit panels.");
      info = parseProfileInfo(body);
      saved = body.controls;
      controls = copy(body.controls);
      resetHistory();
      loaded = true;
      // No "click a button…" status here: the line under the toolbar already says it.
      if (!editing) say("");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function saveProfile(name: string, data: CockpitControls | null): Promise<boolean> {
    saving = true;
    try {
      const response = await fetch("/api/controls", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ profile: name, controls: data })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save cockpit panels.");
      info = parseProfileInfo(body);
      saved = body.controls;
      controls = copy(body.controls);
      resetHistory();
      return true;
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
      return false;
    } finally {
      saving = false;
    }
  }

  /** USE MY KEYS (KeyCheck): saved at once, outside the editor. */
  async function useMyKeys(fixed: CockpitControls): Promise<boolean> {
    const done = await saveProfile(info.profile, fixed);
    if (done) say("These buttons now press your own keys.", "good");
    return done;
  }

  async function createShipProfile(ship: string) {
    if (await saveProfile(ship, copy(saved))) {
      selected = null;
      say(`${profileLabel(ship)} now has its own panels, copied from the ones shown. Edit them, then press DONE.`, "good");
    }
  }

  async function deleteProfile(name: string) {
    if (!window.confirm(`Delete the ${profileLabel(name)} panels? This ship will use the ALL SHIPS panels.`)) return;
    if (await saveProfile(name, null)) {
      selected = null;
      say(`${profileLabel(name)} panels deleted.`, "good");
    }
  }

  async function selectProfile(name: string) {
    selected = null;
    capturing = false;
    await load(name);
  }

  async function save() {
    if (saveProblem) {
      say(saveProblem, "error");
      return;
    }
    const name = info.profile;
    if (!(await saveProfile(name, controls))) return;
    editing = false;
    selected = null;
    capturing = false;
    // Back to the panels of the ship flown now.
    if (info.profile !== info.active) await load();
    say(`${profileLabel(name)} panels saved.`, "good");
  }

  function cancelEdit() {
    controls = copy(saved);
    editing = false;
    selected = null;
    capturing = false;
    // Re-read the file: another window may have saved while this copy was being edited.
    void load().then(() => say("Changes discarded."));
  }

  async function pressSequence(button: CockpitButton) {
    const stopping = macro?.buttonId === button.id;
    if (remote) navigator.vibrate?.(15);
    if (!stopping) say(`${button.label} · running ${button.steps.length} steps…`);
    let ok = false;
    try {
      const response = await fetch("/api/controls/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buttonId: button.id, profile: info.profile })
      });
      const body = await response.json();
      if (!response.ok) {
        if (info.profile !== shipProfile.controls) void load();
        throw new Error(body.error ?? "The sequence could not be sent.");
      }
      ok = true;
      if (body.ignored) return;
      if (body.stopping) say(`${button.label} · stopping…`);
      else if (body.stopped) say(`${button.label} stopped after step ${body.step}.`);
      else say(`${button.label} · ${body.steps} steps sent to Star Citizen.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      if (!stopping) {
        flash = { buttonId: button.id, ok };
        window.clearTimeout(flashTimer);
        flashTimer = window.setTimeout(() => (flash = null), 700);
      }
    }
  }

  async function press(button: CockpitButton, action: string = MAIN_ACTION) {
    if (editing) return;
    const target = pressTarget(button, action);
    if (!target) return;
    if (target.press === "sequence") return pressSequence(button);
    if (pressing || !canPress(target)) return;
    pressing = button.id;
    let ok = false;
    if (remote) navigator.vibrate?.(vibrationFor(button.type));
    try {
      const response = await fetch("/api/controls/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buttonId: button.id, profile: info.profile, ...(action === MAIN_ACTION ? {} : { action }) })
      });
      const body = await response.json();
      if (!response.ok) {
        // The ship changed between loading the panels and the press: show the right ones.
        if (info.profile !== shipProfile.controls) void load();
        throw new Error(body.error ?? "The key could not be sent.");
      }
      ok = true;
      if (remote) navigator.vibrate?.(5);
      // "game": the game took the action itself; "key": the key was pressed (no game, or it refused).
      const sent = body.via === "game" && target.gameAction ? gameActionLabel(target.gameAction) : keyText(target.key);
      say(`${target.label} · ${sent} sent to Star Citizen.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      pressing = null;
      flash = { buttonId: button.id, ok };
      window.clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => (flash = null), 700);
    }
  }

  function resetHistory() {
    history.reset(JSON.stringify(controls));
    historyTick++;
  }

  function applyHistory(snapshot: string | null) {
    if (snapshot === null) return;
    controls = JSON.parse(snapshot);
    capturing = false;
    historyTick++;
  }

  const undo = () => applyHistory(history.undo());
  const redo = () => applyHistory(history.redo());

  function duplicateSelected() {
    if (!selectedPanel || !selectedButton) return;
    const twin: CockpitButton = JSON.parse(JSON.stringify(selectedButton));
    twin.id = newId("button", allButtonIds(controls));
    twin.locked = false;
    twin.pos = null;
    if (selectedButton.pos) {
      const grid = gridOf(selectedPanel);
      const placed = pageLayout(selectedPanel.buttons, grid).flat();
      twin.pos = isDecor(twin)
        ? findFreePlace(placed, twin.id, selectedButton.pos.page, selectedButton.pos.w, selectedButton.pos.h, grid, undefined, true)
        : findFreePlace(placed, twin.id, selectedButton.pos.page, selectedButton.pos.w, selectedButton.pos.h, grid, smallestSize(twin, grid));
    }
    const index = selectedPanel.buttons.findIndex((button) => button.id === selectedButton.id);
    selectedPanel.buttons.splice(index + 1, 0, twin);
    selected = { panelId: selectedPanel.id, buttonId: twin.id };
    capturing = false;
  }

  function setStyle(patch: Partial<WidgetStyle>) {
    if (selectedButton) selectedButton.style = { ...selectedButton.style, ...patch };
  }

  function setLook(look: WidgetLook | null) {
    if (selectedButton) selectedButton.look = look;
  }

  function copyLook() {
    if (selectedButton) copiedLook = $state.snapshot({ style: selectedButton.style, look: selectedButton.look });
  }

  function pasteLook() {
    if (!selectedButton || !copiedLook) return;
    const copy = structuredClone($state.snapshot(copiedLook));
    selectedButton.style = copy.style;
    selectedButton.look = copy.look;
  }

  // --- The player's own templates (INSERT → MINE) ---
  // Raw: the list is always replaced as a whole, and the gallery clones its widgets (a deep
  // $state proxy cannot be cloned).
  let userTemplates = $state.raw<UserTemplate[]>([]);
  let templateName = $state("");
  let savingTemplate = $state(false);
  const mineGallery = $derived(userTemplates.map(asGalleryTemplate));

  /** Those of the app's file: a HUD's editor in another window may have saved one meanwhile. */
  async function readTemplates() {
    const response = await fetch("/api/templates", { cache: "no-store" });
    if (!response.ok) throw new Error((await response.json()).error ?? "Could not load your templates.");
    userTemplates = parseUserTemplates(await response.json());
  }

  async function writeTemplates(list: UserTemplate[]) {
    const response = await fetch("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templates: list })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "Could not save your templates.");
    userTemplates = parseUserTemplates(body);
  }

  async function loadTemplates() {
    try {
      await readTemplates();
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  async function storeTemplates(list: UserTemplate[]): Promise<boolean> {
    savingTemplate = true;
    try {
      await writeTemplates(list);
      return true;
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
      return false;
    } finally {
      savingTemplate = false;
    }
  }

  const TEMPLATES_FULL = `You can keep at most ${MAX_USER_TEMPLATES} templates: delete some in INSERT → MINE.`;

  function templateOf(panel: CockpitPanel, button: CockpitButton, typed: string): UserTemplate {
    const grid = gridOf(panel);
    // Its size is the place it takes on the phone page now, even when placed automatically.
    const place = pageLayout(panel.buttons, grid).flat().find((item) => item.button.id === button.id)?.pos ?? null;
    const name = typed.trim() || button.label.trim() || "My widget";
    return templateFrom($state.snapshot(button) as CockpitButton, place, grid, name, newId("tpl", userTemplates.map((item) => item.id)));
  }

  /** SAVE AS TEMPLATE: a copy of the selected widget, as it looks now, in INSERT → MINE. */
  async function saveAsTemplate() {
    if (!selectedPanel || !selectedButton) return;
    if (userTemplates.length >= MAX_USER_TEMPLATES) {
      say(TEMPLATES_FULL, "error");
      return;
    }
    const template = templateOf(selectedPanel, selectedButton, templateName);
    if (await storeTemplates([...userTemplates, template])) {
      templateName = "";
      say(`${template.name} saved: find it in INSERT → MINE.`, "good");
    }
  }

  async function deleteTemplate(template: WidgetTemplate) {
    if (!window.confirm(`Delete the template ${template.name}? Widgets already made from it stay.`)) return;
    if (await storeTemplates(userTemplates.filter((item) => item.id !== template.id))) say(`${template.name} deleted.`, "good");
  }

  /** EXPORT: every template, with the pictures their looks use, in one pack file on this PC. */
  async function exportTemplates() {
    const name = window.prompt("Name of the template pack:", "My templates");
    if (name === null) return;
    savingTemplate = true;
    try {
      const response = await fetch("/api/templates/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || "My templates" })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not export your templates.");
      const count = body.count === 1 ? "1 template" : `${body.count} templates`;
      say(`${count} exported to ${body.file}. Send that file to share them; IMPORT adds them on another PC.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      savingTemplate = false;
    }
  }

  /** IMPORT: the templates of a pack file are added to yours, with new names for their pictures. */
  async function importTemplates(file: File) {
    if (file.size > MAX_PACK_BYTES) {
      say("This file is too big for a template pack.", "error");
      return;
    }
    const read = readPack(await file.text());
    if ("error" in read) {
      say(read.error, "error");
      return;
    }
    savingTemplate = true;
    try {
      const response = await fetch("/api/templates/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pack: read.pack })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not import the templates.");
      userTemplates = parseUserTemplates(body);
      const count = body.added === 1 ? "1 template" : `${body.added} templates`;
      say(`${count} added to INSERT → MINE.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      savingTemplate = false;
    }
  }

  // Another widget picked: its settings start from the top.
  let editorPane = $state<HTMLElement>();
  const selectedKey = $derived(selected ? `${selected.panelId}/${selected.buttonId}` : "");
  $effect(() => {
    void selectedKey;
    if (editorPane) editorPane.scrollTop = 0;
  });

  function startEditing() {
    void loadTemplates();
    resetHistory();
    editing = true;
    say("Edit mode: pick a button to change it, then press DONE to save.");
  }

  /** A cockpit holds at most MAX_PANELS panels (controls.py refuses more). */
  function roomForPanel(): boolean {
    if (controls.panels.length < MAX_PANELS) return true;
    say(`A cockpit holds at most ${MAX_PANELS} panels: delete one first.`, "error");
    return false;
  }

  /** A panel file is being written or read. */
  let panelBusy = $state(false);
  /** The message is about a fresh EXPORT: SHOW FILE sits beside it. */
  let exported = $state(false);
  /** Without the GALLERY: where players share their panels (GitHub Discussions, category "panels"). */
  const SHARED_PANELS_URL = "https://github.com/sammgelfond/citizen-telemetry/discussions/categories/panels";

  /** EXPORT: the panel as shown (saved or not), with its pictures, in a file to share. */
  async function exportPanel(panel: CockpitPanel) {
    if (panel.buttons.length === 0) {
      say("This panel is empty: add widgets before exporting it.", "error");
      return;
    }
    panelBusy = true;
    try {
      const response = await fetch("/api/panels/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ panel: $state.snapshot(panel) })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not export the panel.");
      say(`${panel.title || "The panel"} exported to ${body.file}. ${galleryOffered ? "+ PANEL → IMPORT FROM FILE adds it on another PC; the GALLERY shares it with every player." : "Share it in + PANEL → BROWSE SHARED PANELS; + PANEL → IMPORT FROM FILE adds it on another PC."}`, "good");
      exported = true;
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      panelBusy = false;
    }
  }

  /** SHOW FILE: the panel file just exported, in Explorer (the server opens only that file). */
  async function showExportedFile() {
    try {
      const response = await fetch("/api/panels/show", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "Could not open the folder.");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    }
  }

  /** IMPORT FROM FILE: a panel someone exported, added as a new panel (DONE saves it). */
  async function importPanel(file: File) {
    presetMenu = false;
    if (!roomForPanel()) return;
    if (file.size > MAX_PANEL_FILE_BYTES) {
      say("This file is too big for a panel.", "error");
      return;
    }
    const read = readPanelPack(await file.text());
    if ("error" in read) {
      say(read.error, "error");
      return;
    }
    panelBusy = true;
    try {
      const response = await fetch("/api/panels/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pack: read.pack })
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not import the panel.");
      const panel = withFreshIds(body.panel as CockpitPanel, [...controls.panels.map((item) => item.id), ...allButtonIds(controls)]);
      controls.panels.push(panel);
      editPanelId = panel.id;
      selected = null;
      capturing = false;
      say(`${panel.title || "Panel"} imported: ${panel.buttons.length} widgets. Press DONE to keep it. Check the keys: they are the ones of the PC it came from.`, "good");
    } catch (error) {
      say(error instanceof Error ? error.message : String(error), "error");
    } finally {
      panelBusy = false;
    }
  }

  function addPanel() {
    if (!roomForPanel()) return;
    const panel = newPanel(controls.panels.map((item) => item.id));
    controls.panels.push(panel);
    editPanelId = panel.id;
    addButton(panel.id);
  }

  /** The "+ PANEL" menu: an empty panel or a ready-made one (presets.ts). */
  let presetMenu = $state(false);
  let presetBox: HTMLDivElement | undefined = $state();
  $effect(() => {
    if (!presetMenu) return;
    const close = (event: Event) => {
      if (!presetBox?.contains(event.target as Node)) presetMenu = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  });

  const presetWidgets = (preset: PanelPreset) => preset.pages.reduce((sum, page) => sum + page.length, 0);

  /** The "+ PANEL" menu opens under its button; with many panels, that is near the window's edge. */
  function keepInWindow(menu: HTMLElement) {
    const over = menu.getBoundingClientRect().right - document.documentElement.clientWidth + 14;
    if (over > 0) menu.style.left = `${-over}px`;
  }

  function addPreset(preset: PanelPreset) {
    presetMenu = false;
    if (!roomForPanel()) return;
    const panel = panelFromPreset(preset, TEMPLATES, [...controls.panels.map((item) => item.id), ...allButtonIds(controls)]);
    controls.panels.push(panel);
    editPanelId = panel.id;
    selected = null;
    capturing = false;
    say(
      `${preset.title} panel added: ${panel.buttons.length} widgets on ${preset.pages.length} ${preset.pages.length === 1 ? "page" : "pages"}. Keys are the game's defaults: if you changed one, pick the widget, then FROM GAME.`,
      "good"
    );
  }

  /** GALLERY: what players share, in place of the cockpit, which comes back on the page it left. What it opens on; null: closed. */
  let gallery = $state<What | null>(null);
  /** The open tab of INSERT. */
  let insertTab = $state<GalleryTab | null>(null);
  let comeBack = $state<{ panelId: string; page: number } | null>(null);

  const back = $derived(editing ? "MY PANELS" : "MY COCKPIT");
  function openGallery(what: What) {
    presetMenu = false;
    capturing = false;
    if (ongallery) return ongallery(what, back);
    comeBack = place;
    gallery = what;
  }
  // Its own tab may have added or changed some.
  $effect(() => {
    if (active && ongallery) untrack(() => editing && void loadTemplates());
  });

  function closeGallery() {
    gallery = null;
    // It may have added or changed some.
    if (editing) void loadTemplates();
  }

  /** In play it is saved at once; in the editor DONE saves it, with the other changes. */
  async function addFromGallery(shared: CockpitPanel): Promise<{ id: string } | { error: string }> {
    if (controls.panels.length >= MAX_PANELS) return { error: `A cockpit holds at most ${MAX_PANELS} panels: delete one first.` };
    const panel = withFreshIds(shared, [...controls.panels.map((item) => item.id), ...allButtonIds(controls)]);
    if (editing) {
      controls.panels.push(panel);
      return { id: panel.id };
    }
    const done = await saveProfile(info.profile, { ...copy(saved), panels: [...copy(saved).panels, panel] });
    return done ? { id: panel.id } : { error: message };
  }

  /** A new version in the place of the player's panel, which goes to a file first: nothing of theirs is lost. */
  async function replaceFromGallery(id: string, shared: CockpitPanel): Promise<{ old: CockpitPanel; file: string } | { error: string }> {
    const old = $state.snapshot((editing ? controls : saved).panels.find((panel) => panel.id === id)) as CockpitPanel | undefined;
    if (!old) return { error: "Your panel is not in this cockpit any more." };
    let file = "";
    if (old.buttons.length > 0) {
      const response = await fetch("/api/panels/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ panel: old }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body.file !== "string") return { error: `Yours could not be saved in a file first, so nothing changed. ${body.error ?? ""}`.trim() };
      file = body.file;
    }
    const next = inPlaceOf(old, withFreshIds(shared, [...controls.panels.map((item) => item.id), ...allButtonIds(controls)]));
    return (await putPanel(next)) ? { old, file } : { error: message };
  }

  /** In the place of the panel with the same identifier. */
  async function putPanel(panel: CockpitPanel): Promise<boolean> {
    const put = (panels: CockpitPanel[]) => panels.map((one) => (one.id === panel.id ? panel : one));
    if (editing) {
      if (selected?.panelId === panel.id) selected = null;
      controls.panels = put(controls.panels);
      return true;
    }
    return saveProfile(info.profile, { ...copy(saved), panels: put(copy(saved).panels) });
  }

  async function removeFromGallery(id: string): Promise<boolean> {
    if (editing) {
      controls.panels = controls.panels.filter((panel) => panel.id !== id);
      return true;
    }
    return saveProfile(info.profile, { ...copy(saved), panels: copy(saved).panels.filter((panel) => panel.id !== id) });
  }

  /** The cockpit's panels for the GALLERY, wherever it is open. */
  export const shelf: PanelShelf = {
    get panels() {
      return controls.panels;
    },
    get editing() {
      return editing;
    },
    get busy() {
      // Before the player's panels are read, one more would take their place.
      return saving || !loaded;
    },
    add: addFromGallery,
    replace: replaceFromGallery,
    put: putPanel,
    remove: removeFromGallery
  };

  /** SEE IT: the panel, or the widget in INSERT → MINE, which is only in the editor. */
  export function see(what: What, id: string) {
    if (what === "panel") {
      comeBack = { panelId: id, page: 0 };
      if (editing) showPanel(id);
    } else if (what === "widget") {
      [insertTab, galleryFolded] = ["mine", false];
      if (!editing) startEditing();
    }
    closeGallery();
  }

  function showPanel(panelId: string) {
    editPanelId = panelId;
    if (selected && selected.panelId !== panelId) selected = null;
    capturing = false;
  }

  function addButton(panelId: string) {
    const panel = controls.panels.find((item) => item.id === panelId);
    if (!panel) return;
    const button: CockpitButton = { ...newButton(allButtonIds(controls)), tile: { icon: null, detail: null } };
    panel.buttons.push(button);
    selected = { panelId, buttonId: button.id };
    capturing = false;
  }

  /** Panel the INSERT gallery adds to: the one being edited, else the first. */
  const insertTarget = $derived(selectedPanel ?? editPanel);
  /** Page shown in the editor for each panel: new widgets go there first. */
  let shownPage = $state<Record<string, number>>({});
  const insertPage = (panelId: string) => shownPage[panelId] ?? 0;

  /** The gallery template being dragged onto the grid, if any. */
  // Raw: a deep proxy would break structuredClone in fromTemplate().
  let dragged = $state.raw<WidgetTemplate | null>(null);
  const incoming = $derived(dragged ? { name: dragged.name, size: dragged.size, button: fromTemplate(dragged.widget, []) } : null);

  /** A template dropped on the grid: it goes exactly there, the others keep the place they had. */
  function dropTemplate(panelId: string, pos: WidgetPos) {
    const template = dragged;
    dragged = null;
    if (template) insertTemplate(template, { panelId, pos });
  }

  function insertTemplate(template: WidgetTemplate, at: { panelId: string; pos: WidgetPos } | null = null) {
    let panel = at ? controls.panels.find((item) => item.id === at.panelId) ?? null : insertTarget;
    if (!panel) {
      controls.panels.push(newPanel([]));
      panel = controls.panels[controls.panels.length - 1];
    }
    // Read the panel through `controls`, so the change below is tracked.
    const target = controls.panels.find((item) => item.id === panel.id);
    if (!target) return;
    const button = fromTemplate(template.widget, allButtonIds(controls));
    if (at) {
      // Pin the automatic layout as it looks now, so nothing moves around the dropped widget.
      const places = frozenPlaces(target.buttons, gridOf(target));
      for (const item of target.buttons) item.pos = places.get(item.id) ?? null;
      button.pos = { ...at.pos };
    } else if (isDecor(button)) {
      // A decoration needs a place of its own: pin the automatic layout first, as it looks now.
      if (!target.buttons.some((item) => item.pos)) {
        const places = frozenPlaces(target.buttons, gridOf(target));
        for (const item of target.buttons) item.pos = places.get(item.id) ?? null;
      }
      button.pos = decorPlace(target, template.size, insertPage(target.id));
    } else {
      button.pos = insertPlace(target, template.size, smallestSize(button, gridOf(target)), insertPage(target.id));
    }
    target.buttons.push(button);
    selected = { panelId: target.id, buttonId: button.id };
    capturing = false;
    say(`${template.name} added to ${target.title}${button.pos ? `, page ${button.pos.page + 1}` : ""}. ${
      button.type === "decor"
        ? "It sits under the widgets and never presses anything."
        : button.type === "card"
        ? button.card && CARD_ZONE_LIST[button.card]?.length
          ? "Its parts with a key are buttons: see ZONES on the right."
          : "It shows the same values as on the DASHBOARD tab."
        : zonesOnly(button)
        ? "Set the key of each part in ZONES on the right."
        : button.type === "display"
        ? button.state.field ? "Change it on the right." : "Pick the value it shows on the right."
        : button.key ? `Key: ${keyText(button.key)}${template.tab === "mine" ? "" : ", the game's default"}.` : "Set its key on the right."
    }`, "good");
  }

  function removePanel(panelId: string) {
    controls.panels = controls.panels.filter((panel) => panel.id !== panelId);
    if (selected?.panelId === panelId) selected = null;
  }

  function movePanel(index: number, step: -1 | 1) {
    controls.panels = moveItem(controls.panels, index, step);
  }

  /** A widget being dragged on the grid: the INSERT column becomes a place to drop it and delete it. */
  let trash = $state<"off" | "ready" | "over">("off");

  function deleteDropped(panelId: string, buttonId: string) {
    const panel = controls.panels.find((item) => item.id === panelId);
    const button = panel?.buttons.find((item) => item.id === buttonId);
    if (!panel || !button) return;
    panel.buttons = panel.buttons.filter((item) => item.id !== buttonId);
    if (selected?.buttonId === buttonId) selected = null;
    capturing = false;
    say(`${button.label || "The widget"} deleted. UNDO brings it back.`, "good");
  }

  function removeSelectedButton() {
    if (!selectedPanel || !selectedButton) return;
    selectedPanel.buttons = selectedPanel.buttons.filter((button) => button.id !== selectedButton.id);
    selected = null;
    capturing = false;
  }

  /** Move the selected widget to another panel, keeping its place when it is free there. */
  function moveToPanel(panelId: string) {
    const from = selectedPanel;
    const button = selectedButton;
    const target = controls.panels.find((panel) => panel.id === panelId);
    if (!from || !button || !target || target === from) return;
    // A decoration needs a place of its own: pin the other panel's automatic layout first.
    if (isDecor(button) && !target.buttons.some((item) => item.pos)) {
      const places = frozenPlaces(target.buttons, gridOf(target));
      for (const item of target.buttons) item.pos = places.get(item.id) ?? null;
    }
    const pos = placeInPanel(button, from.grid, target);
    if (pos === null && target.buttons.some((item) => item.pos) && !isDecor(button)) {
      // Placed panel with no room left: it would flow into a free cell, or nowhere.
      const room = pageLayout([...target.buttons, { ...button, pos: null }], gridOf(target))
        .flat()
        .some((item) => item.button.id === button.id && item.pos.page < MAX_PAGES);
      if (!room) {
        say(`${target.title} is full: make room there first.`, "error");
        return;
      }
    }
    from.buttons = from.buttons.filter((item) => item.id !== button.id);
    target.buttons.push({ ...$state.snapshot(button), pos });
    selected = { panelId: target.id, buttonId: button.id };
    capturing = false;
    say(`${button.label || "Widget"} moved to ${target.title}${pos ? `, page ${pos.page + 1}` : ""}.`, "good");
  }

  function moveSelectedButton(step: -1 | 1) {
    if (!selectedPanel || !selectedButton) return;
    const index = selectedPanel.buttons.findIndex((button) => button.id === selectedButton.id);
    selectedPanel.buttons = moveItem(selectedPanel.buttons, index, step);
  }

  function selectButton(panelId: string, buttonId: string) {
    selected = { panelId, buttonId };
    editPanelId = panelId;
    capturing = false;
  }

  function startCapture(target: CaptureTarget = { kind: "main" }) {
    captureTarget = target;
    capturing = true;
    captureHint = "Press the key (with Ctrl / Shift / Alt, left or right, if needed)…";
  }

  // Modifier keys held down, by code: the only way to tell Right Alt from Left Alt.
  const heldModifiers = new Set<string>();

  function onWindowKeyup(event: KeyboardEvent) {
    heldModifiers.delete(event.code);
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (isModifierCode(event.code)) heldModifiers.add(event.code);
    // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) in the editor; text fields keep their own undo.
    if (editing && active && !capturing && (event.ctrlKey || event.metaKey) && !event.altKey) {
      const letter = event.key.toLowerCase();
      const inField = event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]");
      if (!inField && (letter === "z" || letter === "y")) {
        event.preventDefault();
        if (letter === "y" || event.shiftKey) redo();
        else undo();
        return;
      }
    }
    if (!capturing || !active || !selectedButton) return;
    event.preventDefault();
    event.stopPropagation();
    const result = captureKey(event, heldModifiers);
    if (result.kind === "waiting") return;
    if (result.kind === "unsupported") {
      captureHint = `${event.code || "This key"} cannot be sent. Try another key.`;
      return;
    }
    const target = captureTarget;
    // Another key is pressed the way the one before was: a double tap stays one.
    const like = (before: { key: BoundKey | null } | undefined) => (before?.key?.doubleTap ? { ...result.key, doubleTap: true } : result.key);
    if (target.kind === "step") {
      const step = selectedButton.steps[target.index];
      if (step) step.key = like(step);
    } else if (target.kind === "zone") {
      setZone(selectedButton, target.id, { key: like(zoneOf(target.id)) }, zoneLabel(target.id));
    } else if (hasOwnKey(selectedButton)) {
      selectedButton.key = like(selectedButton);
    }
    capturing = false;
  }

  /** Parts of the selected card that can be zones, then any other zone the widget already has. */
  const zoneRows = $derived.by(() => {
    if (!selectedButton) return [];
    const parts =
      selectedButton.type === "card" && selectedButton.card
        ? CARD_ZONE_LIST[selectedButton.card] ?? []
        : selectedButton.type === "button" && selectedButton.control
        ? CONTROL_ZONE_LIST[selectedButton.control]
        : [];
    if (parts.length === 0) return [];
    const known = new Set(parts.map((part) => part.id));
    const others = selectedButton.actions
      .filter((zone) => !known.has(zone.id))
      .map((zone) => ({ id: zone.id, label: zone.label || zone.id.toUpperCase() }));
    return [...parts, ...others];
  });

  function zoneLabel(id: string): string {
    return zoneRows.find((row) => row.id === id)?.label ?? id.toUpperCase();
  }

  /** A control's parts can be renamed (the name is the zone's label); a card's parts cannot. */
  const renamableZones = $derived(selectedButton?.type === "button" && !!selectedButton.control);

  /** ✕ takes the key away; a part keeps the name the player gave it. */
  function clearZoneKey(id: string) {
    const zone = zoneOf(id);
    // A zone that still sends a game action, or keeps its own name, stays without its key.
    if (zone && (zone.gameAction || (renamableZones && zone.label && zone.label !== zoneLabel(id)))) changeZone(id, { key: null });
    else changeZone(id, null);
  }

  /** The zone whose GAME ACTION is being picked (one at a time, under the list). */
  let actionZone = $state<string | null>(null);

  function pickZoneAction(id: string, action: GameAction | null) {
    const zone = zoneOf(id);
    if (action) changeZone(id, { gameAction: action.action });
    else if (zone?.key || (renamableZones && zone?.label && zone.label !== zoneLabel(id))) changeZone(id, { gameAction: null });
    else changeZone(id, null);
    actionZone = null;
  }

  // SEND: KEY or GAME ACTION. GAME ACTION picked but no action chosen yet stays shown (per widget),
  // and an action left for KEY comes back when GAME ACTION is picked again.
  let gameSendChosen = $state<Record<string, boolean>>({});
  const lastGameAction: Record<string, string> = {};
  const sendsGameAction = $derived(
    !!selectedButton && (!!selectedButton.gameAction || gameSendChosen[selectedButton.id] === true)
  );

  function setSend(game: boolean) {
    if (!selectedButton) return;
    const id = selectedButton.id;
    if (game) {
      if (!selectedButton.gameAction && lastGameAction[id]) selectedButton.gameAction = lastGameAction[id];
    } else if (selectedButton.gameAction) {
      lastGameAction[id] = selectedButton.gameAction;
      selectedButton.gameAction = null;
    }
    gameSendChosen = { ...gameSendChosen, [id]: game };
  }

  function pickAction(action: GameAction | null) {
    if (!selectedButton) return;
    if (!action) return setSend(false);
    selectedButton.gameAction = action.action;
    if (action && selectedButton.label === "NEW BUTTON") selectedButton.label = gameActionLabel(action.action).slice(0, MAX_LABEL_LENGTH);
  }

  function zoneOf(id: string) {
    return selectedButton?.actions.find((zone) => zone.id === id);
  }

  /** A zone gets a key: the zone is created if the part had none. */
  function changeZone(id: string, patch: ZonePatch | null) {
    if (!selectedButton) return;
    if (!setZone(selectedButton, id, patch, zoneLabel(id))) say(`A widget can have at most ${MAX_ACTIONS} zones.`, "error");
  }

  function applyZoneBind(bind: GameBind) {
    if (!bind.key || captureTarget.kind !== "zone") return;
    const id = captureTarget.id;
    const zone = selectedButton?.actions.find((action) => action.id === id);
    changeZone(id, { key: bind.key, press: bind.press, holdMs: pickedHold(bind, zone?.holdMs ?? DEFAULT_HOLD_MS) });
    capturing = false;
  }

  /** A key bound in the game: fill it in, and name a new button after the action. */
  function applyBind(bind: GameBind) {
    if (!selectedButton || !bind.key) return;
    selectedButton.key = { ...bind.key };
    selectedButton.press = bind.press;
    selectedButton.holdMs = pickedHold(bind, selectedButton.holdMs);
    if (selectedButton.label === "NEW BUTTON") selectedButton.label = bind.label.toUpperCase().slice(0, MAX_LABEL_LENGTH);
    capturing = false;
  }

  function applyStepBind(bind: GameBind) {
    const step = captureTarget.kind === "step" ? selectedButton?.steps[captureTarget.index] : undefined;
    if (!step || !bind.key) return;
    step.key = { ...bind.key };
    step.press = bind.press;
    step.holdMs = pickedHold(bind, step.holdMs);
    capturing = false;
  }

  function setPress(kind: PressKind) {
    if (selectedButton) Object.assign(selectedButton, withPress(selectedButton.key, kind));
  }

  function makeSequence(button: CockpitButton) {
    button.press = "sequence";
    if (button.steps.length === 0) {
      // Start from the button's own key, if it had one.
      button.steps = [{ ...newStep(), key: button.key ? { ...button.key } : null }];
    }
  }

  function addStep() {
    if (!selectedButton || selectedButton.steps.length >= MAX_STEPS) return;
    selectedButton.steps.push(newStep());
    startCapture({ kind: "step", index: selectedButton.steps.length - 1 });
  }

  function removeStep(index: number) {
    if (!selectedButton) return;
    selectedButton.steps = selectedButton.steps.filter((_, position) => position !== index);
    capturing = false;
  }

  function moveStep(index: number, step: -1 | 1) {
    if (!selectedButton) return;
    selectedButton.steps = moveItem(selectedButton.steps, index, step);
    capturing = false;
  }

  const TYPE_CHOICES: { type: WidgetType; label: string; hint: string }[] = [
    { type: "button", label: "BUTTON", hint: "Presses its key." },
    { type: "toggle", label: "SWITCH", hint: "A lever: up when the state light is on. Pick a state light so it follows the game." },
    { type: "guarded", label: "GUARDED", hint: "Tap once to lift the guard, then again to press. The guard closes by itself after 4 s." },
    { type: "display", label: "DISPLAY", hint: "Shows a value from the game. It never presses a key." }
  ];

  function setType(type: WidgetType) {
    if (!selectedPanel || !selectedButton) return;
    const index = selectedPanel.buttons.findIndex((button) => button.id === selectedButton.id);
    selectedPanel.buttons[index] = withType(selectedButton, type);
    capturing = false;
  }

  const CONTROL_CHOICES: { control: ControlKind | null; label: string; hint: string }[] = [
    { control: null, label: "PLAIN", hint: "A plain button." },
    { control: "hold-ring", label: "HOLD RING", hint: `Keep it pressed until the ring is full (${HOLD_RING_MS / 1000} s): then it presses its key once. Letting go earlier sends nothing.` },
    { control: "rocker", label: "ROCKER", hint: "Two halves, UP and DOWN, each with its own key (for example more and less power). It has no key of its own." },
    { control: "rotary", label: "ROTARY", hint: "A knob: a tap on its left or right side turns it one step (that side's key), a tap on the knob pushes it. It has no key of its own." },
    { control: "selector", label: "3-POSITION", hint: "Three positions, each with its own key. The game does not say which one is set, so no position stays lit." },
    { control: "keypad", label: "KEYPAD", hint: "Twelve keys, each with its own key. One tap sends one key." }
  ];

  function setIcon(icon: string | null) {
    if (selectedButton?.tile) selectedButton.tile.icon = icon;
  }

  function setControl(control: ControlKind | null) {
    if (!selectedPanel || !selectedButton) return;
    const index = selectedPanel.buttons.findIndex((button) => button.id === selectedButton.id);
    selectedPanel.buttons[index] = withControl(selectedButton, control);
    capturing = false;
  }

  /** TILE or CLASSIC for the widget picked. */
  function setTile(tile: boolean) {
    if (selectedButton) selectedButton.tile = tile ? guessTile(selectedButton, TEMPLATES) : null;
  }

  /** MAKE TILES: every classic button of the panel, in one step that UNDO takes back. */
  function makeTiles(panel: CockpitPanel) {
    const index = controls.panels.findIndex((item) => item.id === panel.id);
    if (index < 0) return;
    controls.panels[index].buttons = withTiles(panel.buttons, TEMPLATES);
    say(`${panel.title}: its buttons are tiles. UNDO brings the classic look back.`);
  }

  /** A tile's second reading: the ones with words of their own first, then every value of the game. */
  const readingGroups = $derived.by((): SearchGroup[] => {
    const current = selectedButton?.tile?.detail ?? null;
    const top: SearchOption[] = [{ value: "", label: "None" }, ...TILE_READINGS.map(({ field, label }) => ({ value: field, label }))];
    const known = new Set(top.map((option) => option.value));
    if (current && !known.has(current) && !fields.some((field) => field.path === current)) top.push({ value: current, label: current });
    return [
      { label: "", options: top },
      ...fieldGroups.map((group) => ({
        label: group.label,
        options: group.fields.filter((field) => !known.has(field.path)).map((field) => ({ value: field.path, label: field.label, search: field.path }))
      }))
    ];
  });

  const PLAY_NOTE = "Each button brings Star Citizen to the front and presses the key bound in the game. Its light is the game's real state.";

  function setDecor(kind: DecorKind) {
    if (selectedButton) selectedButton.decor = kind;
  }

  function pressDisabled(button: CockpitButton): boolean {
    // A card has no key of its own: it is only "disabled" while another press runs; each zone
    // checks its own key.
    if (zonesOnly(button)) return pressing !== null || macro !== null;
    if (button.type === "decor") return true;
    return button.press === "sequence"
      ? button.steps.length === 0 || (macro !== null && macro.buttonId !== button.id)
      : !canPress(button) || pressing !== null || macro !== null;
  }

  /** "None" first (and a field this stream does not send, kept as it is), then the categories. */
  function stateFieldGroups(button: CockpitButton): SearchGroup[] {
    const current = button.state.field;
    const top: SearchOption[] = [{ value: "", label: button.type === "display" ? "Pick a value" : "None" }];
    if (current && !fields.some((field) => field.path === current)) top.push({ value: current, label: current });
    return [
      { label: "", options: top },
      ...fieldGroups.map((group) => ({
        label: group.label,
        options: group.fields.map((field) => ({ value: field.path, label: field.label, search: field.path }))
      }))
    ];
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
    if (button.type === "display") {
      if (!button.state.field) return "Pick the value to show.";
      return button.display.style === "lamp" ? `Lamp: ${lightCaption({ ...button, type: "button" }).toLowerCase()}` : "";
    }
    if (!button.state.field) return "No state light.";
    if (DEPLOYMENT_FIELDS.has(button.state.field)) return "Lit when deployed, blinking while it moves.";
    if (button.state.activeValue) return `Lit when the value is ${format(button.state.activeValue)}.`;
    return needsValue(button.state.field) ? "Pick the value that lights the button." : "Lit when ON.";
  }
</script>

<svelte:window onkeydowncapture={onWindowKeydown} onkeyupcapture={onWindowKeyup} onblur={() => heldModifiers.clear()} />

{#if fullscreen && !editing && active}
  <CockpitPager
    bind:this={fullPager}
    panels={controls.panels}
    {values}
    {format}
    {remote}
    {message}
    {messageTone}
    {pressing}
    runningId={macro?.buttonId ?? null}
    runningStep={macro?.step ?? 0}
    {flash}
    {pressDisabled}
    keyLabel={(button) => pressText(button, macro)}
    onpress={press}
    onclose={() => setFull(false)}
    tools={fullTabs}
    at={place}
    onpage={(shown) => (place = shown)}
    goToPanel={autoSwitch ? autoTarget : null}
  />
{/if}

{#snippet zoneEditor(hint: string)}
          <div class="editor-field">
            <span>ZONES</span>
            <ul class="zone-list">
              {#each zoneRows as row (row.id)}
                {@const zone = zoneOf(row.id)}
                {@const listening = capturingZone(row.id)}
                <li class="step-row zone-row" class:unbound={!zone?.key && !zone?.gameAction}>
                  {#if renamableZones}
                    <input class="zone-name zone-name-input" value={zone?.label || row.label} maxlength={MAX_LABEL_LENGTH}
                      aria-label={`Name of ${row.label}`} title="The name shown on this part"
                      onfocus={() => (capturing = false)}
                      onchange={(event) => changeZone(row.id, { label: event.currentTarget.value || row.label })} />
                  {:else}
                    <strong class="zone-name">{row.label}</strong>
                  {/if}
                  <button
                    class="keycap step-key"
                    class:listening
                    aria-label={`Key of ${row.label}`}
                    title="Click, then press the key"
                    onclick={() => (listening ? (capturing = false) : startCapture({ kind: "zone", id: row.id }))}
                  >
                    {listening ? "PRESS A KEY…" : zone?.key ? keyText(zone.key) : "SET KEY"}
                  </button>
                  <button class="keycap step-key game-action-chip" class:chosen={!!zone?.gameAction} class:listening={actionZone === row.id}
                    aria-label={`Game action of ${row.label}`} title="The in-game action this part sends (Star Citizen 5.0)"
                    onclick={() => { capturing = false; actionZone = actionZone === row.id ? null : row.id; }}>
                    {zone?.gameAction ? gameActionLabel(zone.gameAction) : "ACTION"}
                  </button>
                  {#if zone?.key || zone?.gameAction}
                    <select
                      aria-label={`${row.label} press`}
                      value={pressKind(zone)}
                      onchange={(event) => changeZone(row.id, withPress(zone.key, event.currentTarget.value))}
                    >
                      <option value="tap">TAP</option>
                      {#if zone.key}<option value="double">DOUBLE TAP</option>{/if}
                      <option value="hold">HOLD</option>
                    </select>
                    {#if zone.press === "hold"}
                      <label class="step-number-input">
                        <input type="number" min={MIN_HOLD_MS} max={MAX_HOLD_MS} step="50" value={zone.holdMs}
                          aria-label={`${row.label} hold time`}
                          onchange={(event) => changeZone(row.id, { holdMs: Number(event.currentTarget.value) })} />
                        <span>MS HELD</span>
                      </label>
                    {/if}
                    <span class="step-tools">
                      <button class="icon-button danger" title="No key: this part only shows its state" aria-label={`Remove the key of ${row.label}`}
                        onclick={() => { capturing = false; clearZoneKey(row.id); }}>✕</button>
                    </span>
                  {/if}
                </li>
              {/each}
            </ul>
            {#if capturing && captureTarget.kind === "zone"}
              <small>{zoneLabel(captureTarget.id)}: {captureHint}</small>
              <GameBindPicker onpick={applyZoneBind} />
            {/if}
            {#if actionZone && zoneRows.some((row) => row.id === actionZone)}
              {@const id = actionZone}
              <small>{zoneLabel(id)}: the game action it sends; its key is pressed when the game cannot take it.</small>
              <GameActionPicker value={zoneOf(id)?.gameAction ?? null} label={`Game action of ${zoneLabel(id)}`} onpick={(action) => pickZoneAction(id, action)} />
            {/if}
            <small class="hint">{hint}</small>
          </div>
{/snippet}

<!-- In play: the buttons and the status line, beside the panel and page tabs on the PC (one row, so the page is bigger). -->
{#snippet playTools()}
  {#if loaded && hasRules}
    {#if remote}
      {#if autoSwitch}<span class="profile-chip" title="Panels with a SHOW WHEN rule turn up by themselves">AUTO</span>{/if}
    {:else}
      <label class="ship-images-toggle" title="Turn to a panel by itself when you stand up, man a turret or switch NAV / SCM (its SHOW WHEN rule)">
        <input type="checkbox" checked={autoSwitch} onchange={(event) => onautoswitch(event.currentTarget.checked)} />
        AUTO
      </label>
    {/if}
  {/if}
  {#if info.ships.length > 0}
    <span class="profile-chip" title="Panels in use for this ship">{profileLabel(info.profile)}</span>
  {/if}
  <p class={`cockpit-message tone-${messageTone}`} class:idle={!message && !remote} role="status" title={message || (remote ? "" : PLAY_NOTE)}>{message || (remote ? "" : PLAY_NOTE)}</p>
  {#if !remote}
    {#if exported}
      <button class="button" onclick={showExportedFile} title="Open the folder of the file just exported">SHOW FILE</button>
    {/if}
    {#if galleryOffered}<button class="button" onclick={() => openGallery("panel")} disabled={!loaded} title="Panels, HUDs and widgets made by other players, and where to share yours">GALLERY</button>{/if}
    <button class="button accent-button" onclick={startEditing} disabled={!loaded}>EDIT PANELS</button>
  {/if}
  {#if loaded && controls.panels.length > 0}
    <button class="button accent-button" onclick={() => setFull(true)} title="The panels alone on the whole screen; Esc leaves (F11: the whole app)">FULL SCREEN</button>
  {/if}
{/snippet}

<section class="cockpit" class:editing class:remote
  style={editing ? `--gallery-width:${galleryFolded ? "34px" : "210px"};--settings-width:${settingsFolded ? "34px" : "290px"}` : undefined}
  aria-label="Cockpit control panels">
  {#if gallery && !remote}
  <GalleryView
    first={gallery}
    cockpit={shelf}
    {account}
    {oncloudsave}
    {hudsAvailable}
    here={cardData.here ?? NO_CARD_DATA.here}
    {format}
    {fields}
    {enumLabels}
    {back}
    {cansee}
    onsee={(what, id) => {
      if (what === "hud") {
        closeGallery();
        onseehud(id);
      } else if (what === "theme") onseetheme();
      else see(what, id);
    }}
    onclose={closeGallery}
  />
  {:else}
  {#if editing}
  <!-- One row, so the grid starts higher: the buttons and panels, what was just done, the profile. -->
  <div class="cockpit-bar edit-bar">
    <div class="cockpit-actions">
        <button class="button edit-done" onclick={save} disabled={saving}>{saving ? "SAVING…" : "DONE"}</button>
        <button class="button" onclick={cancelEdit} disabled={saving}>CANCEL</button>
        <button class="button" onclick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">↶ UNDO</button>
        <button class="button" onclick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">↷ REDO</button>
        <div class="panel-tabs" role="group" aria-label="Panels">
          {#each controls.panels as panel (panel.id)}
            <button class="panel-tab" class:active={editPanel?.id === panel.id} onclick={() => showPanel(panel.id)}>{panel.title || "PANEL"}</button>
          {/each}
          <div class="add-panel" bind:this={presetBox}>
            <button class="panel-tab add-tab" aria-haspopup="menu" aria-expanded={presetMenu} onclick={() => (presetMenu = !presetMenu)}>+ PANEL</button>
            {#if presetMenu}
              <div class="preset-menu" use:keepInWindow role="menu" aria-label="New panel" tabindex="-1" onkeydown={(event) => { if (event.key === "Escape") { event.preventDefault(); presetMenu = false; } }}>
                <button role="menuitem" onclick={() => { presetMenu = false; addPanel(); }}>
                  <strong>EMPTY PANEL</strong>
                  <small>Start from nothing and add widgets from INSERT.</small>
                </button>
                <span class="preset-group">READY-MADE</span>
                {#each PRESETS as preset (preset.id)}
                  <button role="menuitem" onclick={() => addPreset(preset)}>
                    <strong>{preset.title}</strong>
                    <small>{preset.description}</small>
                    <em>{presetWidgets(preset)} WIDGETS · {preset.pages.length} {preset.pages.length === 1 ? "PAGE" : "PAGES"} · {preset.theme.toUpperCase()}</em>
                  </button>
                {/each}
                <span class="preset-group">SHARED</span>
                <label class="preset-file" class:disabled={panelBusy}>
                  <strong>IMPORT FROM FILE…</strong>
                  <small>A panel someone exported (its EXPORT button), with its pictures.</small>
                  <input
                    type="file"
                    accept=".json,application/json"
                    aria-label="Import a panel file"
                    disabled={panelBusy}
                    onchange={(event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0];
                      input.value = "";
                      if (file) void importPanel(file);
                    }}
                  />
                </label>
                {#if galleryOffered}
                  <button role="menuitem" onclick={() => openGallery("panel")}>
                    <strong>GALLERY</strong>
                    <small>Panels made by other players, and where to share yours.</small>
                  </button>
                {:else}
                  <a class="preset-link" role="menuitem" href={SHARED_PANELS_URL} target="_blank" rel="noreferrer" onclick={() => (presetMenu = false)}>
                    <strong>BROWSE SHARED PANELS ↗</strong>
                    <small>Panels made by other players, and where to share yours (opens GitHub in your browser).</small>
                  </a>
                {/if}
              </div>
            {/if}
          </div>
        </div>
    </div>
    <p class={`cockpit-message tone-${messageTone}`} role="status" title={message}>{message}</p>
    {#if exported}
      <button class="button" onclick={showExportedFile} title="Open the folder of the file just exported">SHOW FILE</button>
    {/if}
    <ProfileBar
      {info}
      ship={shipProfile.ship}
      what="panels"
      locked={dirty}
      busy={saving}
      onselect={selectProfile}
      oncreate={createShipProfile}
      ondelete={deleteProfile}
    />
  </div>
  {:else if remote || controls.panels.length === 0}
  <div class="cockpit-bar">{@render playTools()}</div>
  {/if}

  {#if loaded && !remote && !editing}
    <KeyCheck controls={saved} {active} {saving} onfix={useMyKeys} />
  {/if}

  {#if remote}
  <p class="cockpit-note">
    Buttons only work while <b>Star Citizen is the active window</b> on the PC. Edit panels on the PC.
  </p>
  {:else if controls.panels.length === 0}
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
    {#if editing && galleryFolded}
      <button class="fold-strip" class:trash-ready={trash !== "off"} class:trash-over={trash === "over"} data-trash
        onclick={() => (galleryFolded = false)} aria-label="Show the INSERT gallery" title="Show the INSERT gallery">{trash === "off" ? "INSERT ›" : "✕ DELETE"}</button>
    {:else if editing}
      <div class="side-column" class:trash-ready={trash !== "off"} class:trash-over={trash === "over"} data-trash>
      {#if trash !== "off"}
        <div class="trash-zone" aria-hidden="true"><b>✕</b>DROP HERE<br />TO DELETE</div>
      {/if}
      <button class="fold" onclick={() => (galleryFolded = true)} aria-label="Fold the INSERT gallery" title="Fold the gallery for a bigger grid">‹</button>
      <InsertGallery
        theme={insertTarget?.theme ?? "standard"}
        target={insertTarget?.title ?? null}
        {values}
        {format}
        mine={mineGallery}
        ondelete={deleteTemplate}
        onexport={exportTemplates}
        onimport={importTemplates}
        busy={savingTemplate}
        bind:tab={insertTab}
        ongallery={galleryOffered ? () => openGallery("widget") : null}
        onpick={(template) => insertTemplate(template)}
        ondrag={(template) => (dragged = template)}
      />
      </div>
    {/if}
    {#if !editing && controls.panels.length > 0}
      <!-- In play the cockpit is its pages, the same as on the phone: one grid, nothing else. -->
      <div class="play-pages">
        <CockpitPager
          bind:this={tabPager}
          embedded
          at={fullscreen ? place : comeBack}
          onpage={(shown) => {
            comeBack = null;
            if (!fullscreen) place = shown;
          }}
          tools={remote ? undefined : playTools}
          panels={controls.panels}
          {values}
          {format}
          {remote}
          {message}
          {messageTone}
          {pressing}
          runningId={macro?.buttonId ?? null}
          runningStep={macro?.step ?? 0}
          {flash}
          {pressDisabled}
          keyLabel={(button) => pressText(button, macro)}
          onpress={press}
          goToPanel={autoSwitch ? autoTarget : null}
          auto={autoSwitch}
        />
      </div>
    {:else if editing}
    <!-- The editor: the panel picked with the tabs above, as its pages. -->
    <div class="panel-list">
      {#each controls.panels as panel, panelIndex (panel.id)}
        {#if panel.id === editPanel?.id}
        <article class={`control-panel theme-${panel.theme ?? "standard"}`}>
          <header>
              <input
                class="panel-title-input"
                bind:value={panel.title}
                maxlength={MAX_LABEL_LENGTH}
                aria-label="Panel name"
              />
              <select class="theme-select" bind:value={panel.theme} aria-label="Panel theme" title="Look of every button in this panel">
                {#each PANEL_THEMES as theme (theme)}<option value={theme}>{theme.toUpperCase()}</option>{/each}
              </select>
              <div class="panel-tools">
                {#if panel.buttons.some((button) => canBeTile(button) && !button.tile)}
                  <button class="button" onclick={() => makeTiles(panel)}
                    title="Draw every classic button of this panel as a tile: an icon, a big name and a light bar. UNDO takes it back.">MAKE TILES</button>
                {/if}
                <button class="button export-panel" disabled={panelBusy} onclick={() => exportPanel(panel)}
                  title="Write this panel, with its pictures, in a file to share it">EXPORT</button>
                <button class="icon-button" title="Move panel up" aria-label="Move panel up" disabled={panelIndex === 0} onclick={() => movePanel(panelIndex, -1)}>↑</button>
                <button class="icon-button" title="Move panel down" aria-label="Move panel down" disabled={panelIndex === controls.panels.length - 1} onclick={() => movePanel(panelIndex, 1)}>↓</button>
                <button class="icon-button danger" title="Delete panel" aria-label="Delete panel" onclick={() => removePanel(panel.id)}>✕</button>
              </div>
          </header>

            <PanelCanvas
              {panel}
              {values}
              {format}
              selectedId={selected?.panelId === panel.id ? selected.buttonId : null}
              keyLabel={(button) => pressText(button, macro)}
              onselect={(buttonId) => selectButton(panel.id, buttonId)}
              onmessage={(text) => say(text, "error")}
              onpage={(page) => (shownPage[panel.id] = page)}
              {incoming}
              ondrop={(pos) => dropTemplate(panel.id, pos)}
              ontrash={(state) => (trash = state)}
              ondelete={(buttonId) => deleteDropped(panel.id, buttonId)}
            />
            <button class="button accent-button add-widget" onclick={() => addButton(panel.id)}>+ ADD BUTTON</button>
        </article>
        {/if}
      {/each}
    </div>
    {/if}

    {#if editing && settingsFolded}
      <button class="fold-strip" onclick={() => (settingsFolded = false)} aria-label="Show the widget settings" title="Show the widget settings">‹ SETTINGS</button>
    {:else if editing}
      <div class="side-column">
      <button class="fold" onclick={() => (settingsFolded = true)} aria-label="Fold the widget settings" title="Fold the settings for a bigger grid">›</button>
      <aside class="button-editor" aria-label="Button settings" bind:this={editorPane}>
        {#if selectedButton}
          <h3>WIDGET SETTINGS</h3>
          <label>
            <span>{selectedButton.type === "decor" ? "TEXT" : "NAME"}</span>
            <input bind:value={selectedButton.label} maxlength={MAX_LABEL_LENGTH} placeholder={selectedButton.type === "decor" ? "No text" : ""} />
          </label>

          {#if selectedButton.type === "decor"}
          <div class="editor-field">
            <span>DECORATION</span>
            <div class="segmented decor-kinds">
              {#each DECOR_KINDS as kind (kind)}
                <button class:active={selectedButton.decor === kind} onclick={() => setDecor(kind)}>{DECOR_NAMES[kind]}</button>
              {/each}
            </div>
            <small class="hint">{DECOR_HINTS[selectedButton.decor ?? "plate"]} A decoration sits under the widgets on the phone pages and never presses anything.</small>
          </div>
          {:else if selectedButton.type === "card"}
          {#if zoneRows.length > 0}
          {@render zoneEditor("A dashboard card has no key of its own: each part with a key presses that key, and only that one. Click SET KEY, then press the key or pick it from the game keybinds. Parts without a key only show their state.")}
          {:else}
          <small class="hint">This dashboard card only shows the game's values: it has no part to press. Resize it like any widget.</small>
          {/if}
          {:else}
          <div class="editor-field">
            <span>TYPE</span>
            <div class="segmented">
              {#each TYPE_CHOICES as choice (choice.type)}
                <button class:active={selectedButton.type === choice.type} onclick={() => setType(choice.type)}>{choice.label}</button>
              {/each}
            </div>
            <small class="hint">{zonesOnly(selectedButton) ? "Each part presses its own key." : TYPE_CHOICES.find((choice) => choice.type === selectedButton?.type)?.hint}</small>
          </div>
          {#if selectedButton.type === "button"}
          <div class="editor-field">
            <span>CONTROL</span>
            <div class="segmented control-kinds">
              {#each CONTROL_CHOICES as choice (choice.label)}
                <button class:active={selectedButton.control === choice.control} onclick={() => setControl(choice.control)}>{choice.label}</button>
              {/each}
            </div>
            <small class="hint">{CONTROL_CHOICES.find((choice) => choice.control === selectedButton?.control)?.hint}</small>
          </div>
          {#if zoneRows.length > 0}
          {@render zoneEditor("Each part presses its own key, and only that one. Click SET KEY, then press the key or pick it from the game keybinds. A part without a key does nothing.")}
          {/if}
          {/if}
          {/if}

          {#if selectedButton.type === "display"}
            {@const shown = selectedButton.display}
            {@const kind = displayKind(shown)}
            <div class="editor-field">
              <span>SHOW AS</span>
              <div class="segmented display-kinds">
                {#each DISPLAY_KINDS as choice (choice)}
                  <button class:active={kind === choice} onclick={() => selectedButton && (selectedButton.display = withDisplayKind(shown, choice))}>{choice.toUpperCase()}</button>
                {/each}
              </div>
              {#if kind === "status"}
                <small class="hint">Shows the name of the threshold the value is in, with the number under it. Give each threshold a name below.</small>
              {:else if kind === "segments"}
                <label class="inline">
                  <span>BLOCKS</span>
                  <input type="number" min={MIN_SEGMENTS} max={MAX_SEGMENTS} step="1" value={shown.segments ?? DEFAULT_SEGMENTS}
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
                  <input type="number" placeholder="auto" value={shown.min ?? ""} onchange={(event) => (shown.min = optionalNumber(event.currentTarget.value))} />
                </label>
                <label class="inline">
                  <span>MAX</span>
                  <input type="number" placeholder="auto" value={shown.max ?? ""} onchange={(event) => (shown.max = optionalNumber(event.currentTarget.value))} />
                </label>
                <label class="inline">
                  <span>UNIT</span>
                  <input bind:value={shown.unit} maxlength={MAX_UNIT_LENGTH} placeholder="m/s" />
                </label>
              </div>
              <small class="hint">MIN and MAX set where a bar or gauge is empty and full. Values from 0 to 1 fill it on their own.</small>
            </div>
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
                  <button class="icon-button" title="Remove this threshold" aria-label="Remove this threshold"
                    onclick={() => shown.thresholds.splice(index, 1)}>✕</button>
                </div>
              {/each}
              {#if shown.thresholds.length < MAX_THRESHOLDS}
                <button class="button" onclick={() => shown.thresholds.push(newThreshold(shown))}>+ ADD THRESHOLD</button>
              {/if}
              <small class="hint">From each value up, the screen takes that colour; below the first one it keeps its own. Compare with the number as it is shown: 20 means 20 %, not 0.2.</small>
            </div>
          {/if}

          {#if hasOwnKey(selectedButton) && selectedButton.press !== "sequence"}
          <div class="editor-field">
            <span>SEND</span>
            <div class="segmented">
              <button class:active={!sendsGameAction} onclick={() => setSend(false)}>KEY</button>
              <button class:active={sendsGameAction} onclick={() => setSend(true)}>GAME ACTION</button>
            </div>
            <small class="hint">{sendsGameAction
              ? "Star Citizen 5.0 and later: the game does the action itself, once, whatever your keybinds. The backup key is pressed only when the game cannot (actions off in its options, an older game, not connected)."
              : "Presses the key below, like your keyboard would."}</small>
          </div>
          {#if sendsGameAction}
          <div class="editor-field">
            <span>GAME ACTION</span>
            <GameActionPicker value={selectedButton.gameAction ?? null} onpick={pickAction} />
          </div>
          {/if}
          <div class="editor-field">
            <span>{sendsGameAction ? "BACKUP KEY (OPTIONAL)" : "KEY IN STAR CITIZEN"}</span>
            <div class="key-row">
              <strong class="keycap big" class:listening={capturing}>
                {capturing ? "WAITING…" : keyText(selectedButton.key)}
              </strong>
              {#if capturing}
                <button class="button" onclick={() => (capturing = false)}>CANCEL</button>
              {:else}
                <button class="button accent-button" onclick={() => startCapture()}>
                  {selectedButton.key ? "CHANGE KEY" : "SET KEY"}
                </button>
              {/if}
            </div>
            {#if capturing}<small>{captureHint}</small>{/if}
            <GameBindPicker onpick={applyBind} />
          </div>
          {/if}

          {#if hasOwnKey(selectedButton)}
          <div class="editor-field">
            <span>PRESS</span>
            <div class="segmented press-kinds">
              <button class:active={selectedButton.press !== "sequence" && pressKind(selectedButton) === "tap"} onclick={() => setPress("tap")}>TAP</button>
              <button class:active={selectedButton.press !== "sequence" && pressKind(selectedButton) === "double"} disabled={!selectedButton.key}
                title="One press of this button taps the key twice, quickly" onclick={() => setPress("double")}>DOUBLE TAP</button>
              <button class:active={selectedButton.press === "hold"} onclick={() => setPress("hold")}>HOLD</button>
              <button class:active={selectedButton.press === "sequence"} onclick={() => selectedButton && makeSequence(selectedButton)}>SEQUENCE</button>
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

          {/if}

          {#if selectedButton.type !== "display" && selectedButton.press === "sequence"}
            {@const total = sequenceDurationMs(selectedButton.steps)}
            <div class="editor-field">
              <span>STEPS · {(total / 1000).toFixed(1)} S OF {MAX_SEQUENCE_MS / 1000} S MAX</span>
              <ol class="step-list">
                {#each selectedButton.steps as step, index (index)}
                  {@const listening = capturingStep(index)}
                  <li class="step-row sequence-step">
                    <b class="step-number">{index + 1}</b>
                    <button class="keycap step-key" class:listening onclick={() => (listening ? (capturing = false) : startCapture({ kind: "step", index }))} title="Click, then press the key">
                      {listening ? "PRESS A KEY…" : keyText(step.key)}
                    </button>
                    <select
                      aria-label={`Step ${index + 1} press`}
                      value={pressKind(step)}
                      onchange={(event) => Object.assign(step, withPress(step.key, event.currentTarget.value))}
                    >
                      <option value="tap">TAP</option>
                      {#if step.key}<option value="double">DOUBLE TAP</option>{/if}
                      <option value="hold">HOLD</option>
                    </select>
                    {#if step.press === "hold"}
                      <label class="step-number-input step-hold">
                        <input type="number" min={MIN_HOLD_MS} max={MAX_HOLD_MS} step="50" value={step.holdMs}
                          onchange={(event) => (step.holdMs = clampHold(Number(event.currentTarget.value)))} />
                        <span>MS HELD</span>
                      </label>
                    {/if}
                    {#if index < selectedButton.steps.length - 1}
                      <label class="step-number-input step-wait">
                        <span>THEN WAIT</span>
                        <input type="number" min="0" max={MAX_STEP_DELAY_MS} step="100" value={step.delayMs}
                          onchange={(event) => (step.delayMs = clampDelay(Number(event.currentTarget.value)))} />
                        <span>MS</span>
                      </label>
                    {/if}
                    <span class="step-tools">
                      <button class="icon-button" aria-label="Move step up" disabled={index === 0} onclick={() => moveStep(index, -1)}>↑</button>
                      <button class="icon-button" aria-label="Move step down" disabled={index === selectedButton.steps.length - 1} onclick={() => moveStep(index, 1)}>↓</button>
                      <button class="icon-button danger" aria-label="Delete step" onclick={() => removeStep(index)}>✕</button>
                    </span>
                  </li>
                {/each}
              </ol>
              <button class="button accent-button" disabled={selectedButton.steps.length >= MAX_STEPS} onclick={addStep}>
                + ADD STEP{selectedButton.steps.length >= MAX_STEPS ? ` · ${MAX_STEPS} MAX` : ""}
              </button>
              {#if capturing && captureTarget.kind === "step"}
                <small>{captureHint}</small>
                <GameBindPicker onpick={applyStepBind} />
              {/if}
              {#if total > MAX_SEQUENCE_MS}<small class="problem">Too long: shorten the waits or holds.</small>{/if}
              <small>
                The first key brings Star Citizen to the front. If you switch to another window during the
                sequence, it stops. Press the button again to stop it.
              </small>
            </div>
          {/if}

          <div class="editor-field">
            <span>STYLE</span>
            {#if canBeTile(selectedButton)}
              <div class="segmented" role="group" aria-label="Button style">
                <button class:active={!!selectedButton.tile} aria-pressed={!!selectedButton.tile} onclick={() => setTile(true)}>TILE</button>
                <button class:active={!selectedButton.tile} aria-pressed={!selectedButton.tile} onclick={() => setTile(false)}>CLASSIC</button>
              </div>
              {#if selectedButton.tile && selectedButton.type !== "card" && (selectedButton.type !== "button" || (!selectedButton.control && selectedButton.press !== "sequence"))}
                <div class="icon-choices" role="group" aria-label="Icon">
                  <button class:active={!selectedButton.tile.icon} aria-pressed={!selectedButton.tile.icon} title="No icon" aria-label="No icon" onclick={() => setIcon(null)}>—</button>
                  {#each Object.keys(TILE_ICONS) as icon (icon)}
                    <button class:active={selectedButton.tile.icon === icon} aria-pressed={selectedButton.tile.icon === icon} title={icon} aria-label={`Icon: ${icon}`} onclick={() => setIcon(icon)}>
                      <TileIcon name={icon} />
                    </button>
                  {/each}
                </div>
              {/if}
              {#if selectedButton.tile && selectedButton.type !== "guarded" && selectedButton.press !== "sequence" && !zonesOnly(selectedButton)}
                <small>SECOND READING: another value of the game, beside the state.</small>
                <SearchSelect
                  groups={readingGroups}
                  value={selectedButton.tile.detail ?? ""}
                  onchange={(field) => selectedButton?.tile && (selectedButton.tile.detail = field || null)}
                  label="Second reading"
                  placeholder="Search values…"
                />
              {/if}
            {/if}
            <div class="colour-row">
              <label class="colour">
                <input type="color" aria-label="Accent colour" value={selectedButton.style.accent ?? "#d3b77f"}
                  oninput={(event) => setStyle({ accent: event.currentTarget.value })} />
                <span>ACCENT</span>
                {#if selectedButton.style.accent}
                  <button class="icon-button" title="Back to the default colour" aria-label="Reset accent colour" onclick={() => setStyle({ accent: null })}>✕</button>
                {/if}
              </label>
              <label class="colour">
                <input type="color" aria-label="Backlight colour" value={selectedButton.style.backlight ?? "#73c9a4"}
                  oninput={(event) => setStyle({ backlight: event.currentTarget.value })} />
                <span>LIGHT</span>
                {#if selectedButton.style.backlight}
                  <button class="icon-button" title="Back to the default colour" aria-label="Reset light colour" onclick={() => setStyle({ backlight: null })}>✕</button>
                {/if}
              </label>
            </div>
            <small class="hint">Accent: key, bar and gauge. Light: lamp, lever and glow when ON.</small>
            <div class="segmented" role="group" aria-label="Text size">
              {#each TEXT_SIZES as size (size)}
                <button class:active={selectedButton.style.textSize === size} onclick={() => setStyle({ textSize: size })}>{size.toUpperCase()}</button>
              {/each}
            </div>
            <div class="segmented" role="group" aria-label="Shape">
              {#each SHAPES as shape (shape)}
                <button class:active={selectedButton.style.shape === shape} onclick={() => setStyle({ shape })}>{shape.toUpperCase()}</button>
              {/each}
            </div>
          </div>

          <div class="editor-field">
            <span>LOOK</span>
            <div class={`look-preview theme-${selectedPanel?.theme ?? "standard"}`} aria-label="Preview" inert>
              <CockpitWidget
                button={selectedButton}
                {values}
                {format}
                editing={false}
                keyLabel={pressText(selectedButton, null)}
                previewLight={lookTab === "active" ? "on" : "off"}
                onpress={() => {}}
                onselect={() => {}}
              />
            </div>
            {#if lookTab === "active" && selectedButton.type === "display" && selectedButton.display.style !== "lamp"}
              <small class="hint">Number, bar and gauge displays always show their IDLE look.</small>
            {/if}
            {#if lookTab === "active" && selectedButton.type === "decor"}
              <small class="hint">A decoration never lights: it always shows its IDLE look.</small>
            {/if}
            <LookEditor look={selectedButton.look} label={selectedButton.label} bind:tab={lookTab} onchange={setLook} />
            <div class="editor-actions">
              <button class="button" onclick={copyLook}>COPY LOOK</button>
              <button class="button" disabled={!copiedLook} onclick={pasteLook}>PASTE LOOK</button>
              <button class="button" disabled={!selectedButton.look} onclick={() => setLook(null)} title="Remove this widget's own look">RESET LOOK</button>
            </div>
          </div>

          {#if selectedButton.type !== "card" && selectedButton.type !== "decor"}
          {@const fieldName = selectedButton.type === "display" ? "VALUE SHOWN" : "STATE LIGHT"}
          <div class="editor-field">
            <span>{fieldName}</span>
            <SearchSelect
              groups={stateFieldGroups(selectedButton)}
              value={selectedButton.state.field ?? ""}
              onchange={(field) => selectedButton && setStateField(selectedButton, field)}
              label={fieldName === "VALUE SHOWN" ? "Value shown" : "State light"}
              placeholder="Search values…"
            />
          </div>
          {#if selectedButton.state.field}<small class="field-path">{selectedButton.state.field}</small>{/if}

          {#if needsValue(selectedButton.state.field) && (selectedButton.type !== "display" || selectedButton.display.style === "lamp")}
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
          {#if lightCaption(selectedButton)}<small class="hint">{lightCaption(selectedButton)}</small>{/if}
          {/if}

          <div class="editor-actions">
            <button class="button" class:accent-button={selectedButton.hidden} aria-pressed={selectedButton.hidden}
              title="A hidden widget is drawn only while editing"
              onclick={() => selectedButton && (selectedButton.hidden = !selectedButton.hidden)}>{selectedButton.hidden ? "HIDDEN · SHOW" : "HIDE"}</button>
            <button class="button" class:accent-button={selectedButton.locked} aria-pressed={selectedButton.locked}
              title="A locked widget cannot be moved or resized on the grid"
              onclick={() => selectedButton && (selectedButton.locked = !selectedButton.locked)}>{selectedButton.locked ? "LOCKED · UNLOCK" : "LOCK"}</button>
          </div>
          <div class="editor-field">
            <span>TEMPLATE</span>
            <div class="template-row">
              <input
                bind:value={templateName}
                maxlength={MAX_TEMPLATE_NAME}
                placeholder={selectedButton.label || "My widget"}
                aria-label="Template name"
              />
              <button class="button accent-button" disabled={savingTemplate} onclick={saveAsTemplate}>
                {savingTemplate ? "SAVING…" : "SAVE AS TEMPLATE"}
              </button>
            </div>
            <small class="hint">Keeps a copy of this widget as it is now (type, keys, zones, light, style, look, size) in INSERT → MINE.</small>
          </div>
          {#if controls.panels.length > 1 && selectedPanel}
            <label class="inline move-panel">
              <span>PANEL</span>
              <select value={selectedPanel.id} onchange={(event) => moveToPanel(event.currentTarget.value)} aria-label="Move to another panel"
                title="Move this widget to another panel">
                {#each controls.panels as panel (panel.id)}<option value={panel.id}>{panel.title}</option>{/each}
              </select>
            </label>
          {/if}
          <div class="editor-actions">
            <button class="button" onclick={() => moveSelectedButton(-1)}>← MOVE</button>
            <button class="button" onclick={() => moveSelectedButton(1)}>MOVE →</button>
            <button class="button" onclick={duplicateSelected} title="Copy this widget next to it">DUPLICATE</button>
            <button class="button danger-button" onclick={removeSelectedButton}>DELETE</button>
          </div>
        {:else}
          <h3>WIDGET SETTINGS</h3>
          <p class="hint">Pick a widget on the grid, or add one from INSERT, to set its name, key and state light.</p>
        {/if}
        {#if dirty}<p class="unsaved">Unsaved changes. Press DONE to save; clicks use the saved keys.</p>{/if}
      </aside>
      </div>
    {/if}
  </div>
  {/if}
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

  /* Many panels: the tabs wrap onto a second line, the buttons keep their size. */
  .cockpit-actions {
    display: flex;
    min-width: 0;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .cockpit-message {
    overflow: hidden;
    margin: 0 0 0 auto;
    font: 600 0.72rem var(--font-mono);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Nothing to say: what the buttons do, in one quiet line, whole in its tooltip. */
  .cockpit-message.idle {
    font: 400 0.82rem var(--font-ui);
  }

  /* Many panels, or a narrow window: the profile goes under. A long message takes two small lines, never a row. */
  .edit-bar {
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .edit-bar .cockpit-message {
    display: -webkit-box;
    flex: 1 1 160px;
    min-width: 0;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    line-height: 1.3;
    text-align: right;
    white-space: normal;
  }

  .profile-chip {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    padding: 3px 8px;
    border: 1px solid var(--signal);
    color: var(--signal);
    font: 700 0.62rem var(--font-mono);
    letter-spacing: 0.08em;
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
    border-radius: calc(7px * var(--round));
    color: var(--muted);
  }

  .play-pages {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .cockpit-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 12px;
  }

  .editing .cockpit-layout {
    grid-template-columns: var(--gallery-width, 210px) minmax(0, 1fr) var(--settings-width, 290px);
  }

  /* A side column of the editor, with its fold button in the corner. */
  .side-column {
    position: relative;
    min-width: 0;
  }

  .fold {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 2;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-raised);
    color: var(--accent-bright);
    font: 700 0.85rem var(--font-ui);
    cursor: pointer;
  }

  /* A folded side column: a thin strip that opens it again. */
  /* While a widget is dragged, the INSERT column takes it to delete it. */
  .trash-zone {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: grid;
    place-content: start center;
    gap: 8px;
    padding-top: 120px;
    border: 2px dashed var(--error);
    border-radius: calc(8px * var(--round));
    background: color-mix(in srgb, var(--background) 25%, var(--panel-deep) 72%);
    color: var(--error);
    font: 700 0.78rem var(--font-mono);
    letter-spacing: 0.1em;
    text-align: center;
    pointer-events: none;
  }

  .trash-zone b {
    font-size: 2rem;
  }

  .trash-over .trash-zone {
    background: color-mix(in srgb, var(--error) 12%, var(--background) 85%);
  }

  .fold-strip.trash-ready {
    border: 2px dashed var(--error);
    color: var(--error);
  }

  .fold-strip.trash-over {
    background: color-mix(in srgb, var(--error) 17%, var(--background));
  }

  .fold-strip {
    align-self: stretch;
    min-height: 160px;
    padding: 10px 0;
    border: 1px solid var(--edge);
    border-radius: calc(8px * var(--round));
    background: color-mix(in srgb, var(--panel-deep) 78%, var(--edge));
    color: var(--accent-bright);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.12em;
    writing-mode: vertical-rl;
    cursor: pointer;
  }

  .fold:focus-visible,
  .fold-strip:focus-visible,
  .panel-tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .panel-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: 12px;
  }

  .panel-tab {
    padding: 7px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    color: var(--muted);
    font: 700 0.7rem var(--font-mono);
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .panel-tab.active {
    border-color: var(--accent);
    background: var(--accent);
    color: color-mix(in srgb, var(--background) 26%, var(--panel-deep));
  }

  .panel-tab.add-tab {
    color: var(--accent-bright);
  }

  .add-panel {
    position: relative;
  }

  .preset-menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 50;
    display: grid;
    gap: 4px;
    width: 320px;
    padding: 8px;
    border: 1px solid var(--edge);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
    box-shadow: 0 12px 28px #000a;
  }

  .preset-menu button {
    display: grid;
    gap: 3px;
    padding: 8px 10px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .preset-file {
    position: relative;
    display: grid;
    gap: 3px;
    padding: 8px 10px;
    border: 1px dashed var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
    cursor: pointer;
  }

  .preset-file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .preset-file.disabled {
    opacity: 0.5;
    cursor: default;
  }

  .preset-link {
    display: grid;
    gap: 3px;
    padding: 8px 10px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(6px * var(--round));
    background: var(--panel-deep);
    text-decoration: none;
  }

  .preset-link:hover,
  .preset-link:focus-visible,
  .preset-file:hover,
  .preset-file:focus-within,
  .preset-menu button:hover,
  .preset-menu button:focus-visible {
    border-color: var(--accent);
    outline: none;
  }

  .preset-menu strong {
    color: var(--accent-bright);
    font: 700 0.74rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .preset-menu small {
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.35;
    white-space: normal;
  }

  .preset-menu em {
    color: var(--signal);
    font: 600 0.6rem var(--font-mono);
    font-style: normal;
    letter-spacing: 0.08em;
  }

  .preset-group {
    margin: 6px 2px 0;
    color: var(--muted);
    font: 700 0.6rem var(--font-mono);
    letter-spacing: 0.12em;
  }

  .panel-list {
    display: grid;
    /* auto-fit: with few panels they share the whole width instead of leaving empty columns. */
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    align-items: start;
    gap: 12px;
  }

  /* The page takes the whole middle column, but never gets taller than the window
     (the page is 2.2 times wider than tall; about 300px go to the panel's header and tools). */
  .editing .panel-list {
    grid-template-columns: minmax(0, 1fr);
  }

  .editing .panel-list > :global(*) {
    max-width: max(480px, calc((100vh - 300px) * 2.2));
  }

  .add-widget {
    align-self: flex-start;
    justify-self: start;
    width: auto;
    margin-top: 8px;
  }

  .control-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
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

  .panel-title-input {
    min-width: 0;
    flex: 1 1 120px;
  }

  .panel-tools {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .export-panel {
    width: auto;
    margin-right: 6px;
  }

  .panel-tools .icon-button {
    width: 28px;
    height: 28px;
  }

  .keycap {
    justify-self: start;
    margin-top: auto;
    padding: 3px 7px;
    border: 1px solid color-mix(in srgb, var(--panel-raised) 71%, color-mix(in srgb, var(--accent-bright) 29%, var(--muted)));
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--accent);
    font: 700 0.66rem var(--font-mono);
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

  /*
   * The settings scroll on their own, like the INSERT gallery: the page stays put, so the widget
   * being changed stays in sight in the middle. Rows keep their full height (no squeezing).
   */
  .button-editor {
    position: sticky;
    min-width: 0;
    top: calc(var(--bar, 0px) + 8px);
    display: grid;
    grid-auto-rows: max-content;
    align-content: start;
    max-height: calc(100vh - 16px - var(--bar, 0px));
    overflow-y: auto;
    overscroll-behavior: contain;
    gap: 14px;
    padding: 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--background));
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  .button-editor h3 {
    margin: 0;
    color: var(--accent-bright);
    font: 700 0.78rem var(--font-mono);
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
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .button-editor input,
  .button-editor select,
  .panel-title-input {
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.88rem var(--font-ui);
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

  /* The value pickers (SearchSelect) look like the editor's other fields. */
  .button-editor :global(.search-select > button) {
    min-height: 34px;
    padding: 0 10px;
    font: 600 0.88rem var(--font-ui);
  }

  .button-editor label.inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .button-editor label.inline input {
    width: 100px;
  }

  .theme-select {
    flex: 0 1 auto;
    width: 92px;
    min-width: 0;
    min-height: 30px;
    padding: 0 6px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel-raised));
    color: var(--accent-bright);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  /* The selected widget, in the look state being edited, at a typical size. */
  .look-preview {
    height: 104px;
    padding: 8px;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: var(--p-bg, #151612);
    pointer-events: none;
  }

  /* Six kinds: two rows of three, so none is cut off in the narrow panel. */
  .segmented.decor-kinds,
  .segmented.control-kinds,
  .segmented.display-kinds {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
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

  .zone-list {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .zone-name {
    min-width: 92px;
    font: 600 0.72rem var(--font-mono);
  }

  .button-editor input.zone-name-input {
    width: 108px;
    min-width: 0;
    flex: 0 0 auto;
  }

  /* A part without a key only shows its state: its row is dimmed. */
  .zone-row.unbound .zone-name {
    color: var(--muted);
  }

  .colour-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .button-editor label.colour {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .button-editor label.colour input {
    width: 34px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    cursor: pointer;
  }

  .display-range {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .button-editor .display-range label.inline {
    display: grid;
    gap: 3px;
  }

  .button-editor .display-range label.inline input {
    width: 100%;
  }

  /* One colour threshold: FROM, colour, name, blink, remove (a header line names the columns). */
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

  .button-editor input.threshold-color {
    width: 30px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: transparent;
    cursor: pointer;
  }

  .button-editor input.threshold-blink {
    justify-self: center;
    width: 16px;
    height: 16px;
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
    border-radius: calc(4px * var(--round));
  }

  .segmented button {
    min-width: 62px;
    padding: 0 6px;
    min-height: 30px;
    border: 0;
    background: color-mix(in srgb, var(--background) 46%, var(--edge));
    color: var(--muted);
    cursor: pointer;
    font: 700 0.66rem var(--font-mono);
  }

  /* Four choices, one of them two words: as wide as they need, never wider than the panel. */
  .segmented.press-kinds button {
    min-width: 0;
    padding: 0 8px;
  }

  .icon-choices {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(32px, 1fr));
    gap: 3px;
  }

  .icon-choices button {
    display: grid;
    place-items: center;
    height: 32px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--muted);
    cursor: pointer;
  }

  .icon-choices button :global(svg) {
    width: 19px;
    height: 19px;
  }

  .icon-choices button:hover,
  .icon-choices button.active {
    border-color: var(--accent);
    color: var(--accent-bright);
  }

  .icon-choices button.active {
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
  }

  .segmented button.active {
    background: color-mix(in srgb, var(--accent) 20%, var(--background));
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

  .danger-button,
  .icon-button.danger {
    border-color: color-mix(in srgb, var(--error) 49%, var(--panel));
    color: var(--ink-error);
  }

  .unsaved {
    margin: 0;
    color: var(--warning);
    font-size: 0.8rem;
  }

  .step-list {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .step-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--shade) 15%, transparent);
  }

  /* A sequence step: key, TAP/HOLD and its hold time on the first line, the wait on the second,
     so TAP and HOLD steps line up. */
  .step-row.sequence-step {
    display: grid;
    grid-template-columns: 14px auto auto minmax(0, 1fr) auto;
  }

  .sequence-step .step-tools {
    grid-column: 5;
    grid-row: 1;
  }

  /* Each on its own line, under the key: beside it, the hold time had no room left. */
  .sequence-step .step-hold,
  .sequence-step .step-wait {
    grid-column: 2 / -1;
  }

  .step-number {
    min-width: 14px;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
  }

  .button-editor .step-key {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    cursor: pointer;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .button-editor .step-row select {
    width: auto;
    min-height: 28px;
    font-size: 0.72rem;
  }

  .button-editor label.step-number-input {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .button-editor label.step-number-input input {
    width: 74px;
    min-height: 28px;
    font-size: 0.78rem;
  }

  .button-editor label.step-number-input span {
    font-size: 0.62rem;
  }

  .step-tools {
    display: flex;
    gap: 2px;
    margin-left: auto;
  }

  .button-editor small.problem {
    color: var(--error);
  }

  @keyframes lamp-blink {
    to { opacity: 0.25; }
  }

  /* Paired phone: thumb-sized buttons, two per row, no double-tap zoom. */
  .remote .panel-list {
    grid-template-columns: minmax(0, 1fr);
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
      max-height: none;
      overflow: visible;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .keycap.listening {
      animation: none;
    }
  }
</style>
