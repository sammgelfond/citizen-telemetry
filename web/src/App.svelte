<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    createSoundProfileData,
    detectSoundAlerts,
    hasSound,
    isSoundAlertConditionActive,
    loadSoundAlerts,
    parseSoundProfileData,
    removeSoundAlert,
    replaceSoundAlerts,
    saveSoundAlert,
    isMyVoiceLines,
    VOICES_TOOL_URL,
    soundName,
    voiceLine,
    type MyVoiceLine,
    voiceUrl,
    type VoiceChoice,
    SOUND_ALERTS,
    type SoundAlertId,
    type SoundAlertSourceType,
    type StoredSoundAlert,
    type TelemetryValueKind,
    type ThresholdOperator
  } from "./soundAlerts";
  import { createShieldWatch } from "./shieldWatch";
  import { createVoicePlayer } from "./voicePlayer";
  import VoicePicker from "./VoicePicker.svelte";
  import {
    GRID_COLUMNS,
    bottomRow,
    clampItem,
    findFreeSpot,
    gridFromOrder,
    isGridItem,
    placeItem,
    portraitGrid,
    FIT_ROW_HEIGHT,
    type GridItem
  } from "./gridLayout";
  import {
    CARD_CATALOG,
    CLASSIC_GRID,
    PRESETS,
    addedSize,
    cardsFor,
    cleanCard,
    presetLayout,
    presetShown,
    readLayoutFile,
    MAX_LAYOUT_BYTES,
    sameLayout,
    shapeCard,
    type Layout
  } from "./dashboardCards";
  import { cardProblem, type Problem } from "./cardProblems";
  import NumberCard from "./NumberCard.svelte";
  import SessionPanel from "./SessionPanel.svelte";
  import ShipSystems from "./cards/ShipSystems.svelte";
  import {
    shieldFaces,
    shieldPercent,
    shipDisplayName,
    shipImageUrl
  } from "./visuals";
  import CockpitTab from "./CockpitTab.svelte";
  import PhoneAccessPanel from "./PhoneAccessPanel.svelte";
  import FeedbackPanel from "./FeedbackPanel.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import type { SettingsSectionId } from "./settingsSections";
  import SessionEndCard from "./SessionEndCard.svelte";
  import { parseTips, TIP_IDS, TIPS, type TipId } from "./tips";
  import WelcomeScreen from "./WelcomeScreen.svelte";
  import { RECAPS, unseenRecaps, type Recap } from "./whatsNew";
  import WhatsNewScreen from "./WhatsNewScreen.svelte";
  import { applyAppTheme, appTheme, DEFAULT_APP_THEME } from "./appThemes";
  import { mapStyle, mapStyleOf, type MapStyleId } from "./mapStyle";
  import { applyTextSize, textSize, type TextSizeId } from "./textSize";
  import { cardFlashes, motionMode, type CardFlash, type FlashTone } from "./motion";
  import { NO_HUD_WINDOWS, parseHudWindows, type HudWindowsState } from "./huds";
  import PhonePairing from "./PhonePairing.svelte";
  import { isProblem, offlineDelay, statusChip } from "./topBar";
  import { parseShipProfile, type ShipProfileState } from "./profiles";
  import { parseRunningMacro, type RunningMacro } from "./cockpit";
  import { FuelTracker, type FuelEstimate } from "./fuel";
  import { openFullView, useNativeWindow } from "./fullView";
  import { parseUpdate, updateBanner, type UpdateState } from "./updates";
  import { newTelemetryNotice, parseTelemetrySchema, type TelemetrySchemaState } from "./telemetrySchema";
  import {
    DASHBOARD_VIEWS,
    VIEW_NAMES,
    stepView,
    swipeStep,
    viewForLocomotion,
    type DashboardView
  } from "./dashboardViews";
  import { groupFields } from "./fieldGroups";
  import SearchSelect, { type SearchGroup } from "./SearchSelect.svelte";
  import { HYDROGEN_PATH, POWER_SYSTEMS, QUANTUM_PATH, FUEL_METERS } from "./dashboard";
  import { clientModeFrom, isPcHost, parsePhoneAccess, type ClientMode, type PhoneAccessState } from "./phone";
  import {
    changedElsewhere,
    fullscreenKey,
    isWindowFullscreen,
    newClientId,
    parseDetachedView,
    parseRevisions,
    parseTabs,
    TAB_NAMES,
    TABS,
    windowId,
    type RevisionKey,
    type Tab
  } from "./windowing";
  import GearDiagram from "./visuals/GearDiagram.svelte";
  import WeaponsPanel from "./WeaponsPanel.svelte";
  import FlightPanel from "./FlightPanel.svelte";
  import FlightSettingsPanel from "./FlightSettingsPanel.svelte";
  import ShipPanel from "./ShipPanel.svelte";
  import ShipShieldsPanel from "./ShipShieldsPanel.svelte";
  import { parseWanted } from "./blueprints";
  import { systemNamed } from "./partyMap";
  import LogbookTab from "./LogbookTab.svelte";
  import SocialTab from "./SocialTab.svelte";
  import HudsTab from "./HudsTab.svelte";
  import { parseLogbookStatus, type LogbookStatus } from "./logbook";
  import { parseScmdb, SCMDB_LABELS, type ScmdbState } from "./scmdb";
  import { parseStreamDeck, type StreamDeckState } from "./streamDeck";
  import { parseStreamCard, type StreamCardState } from "./streamCard";
  import { parseSocialStatus, type SocialStatus } from "./social";
  import FuelPanel from "./FuelPanel.svelte";
  import PowerPanel from "./PowerPanel.svelte";
  import ActivityPanel from "./ActivityPanel.svelte";
  import MapPanel from "./MapPanel.svelte";
  import MissionPanel from "./MissionPanel.svelte";
  import { NOWHERE, parseHere, type Here } from "./whereabouts";
  import { parseInjuries, type BodyPart, type Injury } from "./injuries";
  import { NO_MISSIONS, parseMissions, wantedNews, type MissionsState, type WantedNews } from "./missions";
  import { gameStatus, performanceParts, SHOWN_PATHS } from "./gameState";
  import { parseItemNames, type ItemNames } from "./weapons";
  import { parseShipSpecs, specsFor, type ShipSpecs } from "./shipSpecs";
  import { SYSTEM_INDICATORS, type CardData } from "./cards";
  import { ENUM_LABELS, formatValue } from "./valueText";
  import FootStatusPanel from "./FootStatusPanel.svelte";
  import VitalsPanel from "./VitalsPanel.svelte";
  import EnvironmentPanel from "./EnvironmentPanel.svelte";
  import ShieldDiagram from "./visuals/ShieldDiagram.svelte";

  type Scalar = string | number | boolean | null;
  type SoundProfileSummary = { id: string; name: string };
  type TelemetryValues = Record<string, Scalar>;
  type GridInteraction = {
    kind: "move" | "resize";
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    start: GridItem;
    original: GridItem[];
    columnStep: number;
    rowStep: number;
  };
  type TelemetryField = {
    path: string;
    label: string;
    unit: string;
    kind: TelemetryValueKind;
  };
  type AlertSourceOption =
    | { id: string; label: string; kind: "field"; field: TelemetryField }
    | { id: string; label: string; kind: "event"; sourceType: Exclude<SoundAlertSourceType, "field"> };

  /** Grid geometry: 12 columns, rows of GRID_ROW_HEIGHT px separated by GRID_GAP px. */
  const GRID_ROW_HEIGHT = 24;
  const GRID_GAP = 8;
  const EDIT_SPARE_ROWS = 8;
  const UNDO_STEPS = 50;

  const INDICATOR_NAMES: Record<string, string> = {
    PWR: "Power",
    WPN: "Weapons",
    THR: "Thrusters",
    SHLD: "Shields",
    COOL: "Cooling",
    QDRV: "Quantum drive",
    RADR: "Radar",
    PROX: "Proximity",
    HIT: "Impact",
    MISL: "Missile warning"
  };

  const PATH_LABELS: Record<string, string> = {
    "vehicle.state.doors.open_state": "Doors · open / closed",
    "vehicle.state.doors.lock_state": "Doors · locked / unlocked",
    "vehicle.state.master_mode.mode": "Master mode (NAV / SCM)",
    "vehicle.state.master_mode.spooled": "Master mode · spooled",
    "vehicle.state.flight.state.is_landed": "Landed",
    "vehicle.state.flight.state.transformation": "Transformation",
    "actor.state.seat_name": "Seat",
    "force_feedback.gunfire": "Gunfire rumble",
    "force_feedback.stick_shaker": "Stick shaker"
  };

  /** Cards whose content spreads over the height they are given (.card-body.fill). */
  const FILLING_CARDS = new Set(["flight", "fuel", "power", "vitals", "environment", "systems"]);
  const VISUAL_CARDS = new Set(["flight", "shields", "landing_gear", "vitals"]);

  const KNOWN_NUMERIC_FIELDS = [
    "vehicle.state.flight.instruments.g_meter.current",
    "vehicle.state.flight.instruments.g_meter.max",
    "vehicle.state.flight.instruments.altitude",
    "vehicle.state.flight.instruments.radar_altitude",
    "vehicle.state.flight.instruments.speed",
    "vehicle.state.flight.instruments.vertical_speed_indicator",
    "vehicle.state.flight.instruments.atmospheric_density",
    "vehicle.state.flight.instruments.heading",
    "vehicle.state.flight.instruments.hydrogen_fuel",
    "vehicle.state.flight.instruments.quantum_fuel",
    "vehicle.state.flight.instruments.boost.output",
    "vehicle.state.flight.instruments.boost.reserves",
    "vehicle.state.shields.level",
    "vehicle.state.shields.faces.0",
    "vehicle.state.shields.faces.1",
    "vehicle.state.shields.faces.2",
    "vehicle.state.shields.faces.3",
    "vehicle.state.health",
    "actor.vitals.health.current",
    "actor.vitals.health.max",
    "actor.vitals.oxygen.current",
    "actor.vitals.oxygen.max",
    "actor.vitals.hunger.current",
    "actor.vitals.hunger.max",
    "actor.vitals.thirst.current",
    "actor.vitals.thirst.max",
    "actor.vitals.body_temperature.current",
    "actor.vitals.body_temperature.max",
    "actor.vitals.gravity",
    "actor.vitals.pressure",
    "actor.vitals.heart_rate",
    "actor.vitals.intoxication_level",
    "actor.environment.external_temperature",
    "actor.environment.ambient_radiation_rate",
    "actor.state.uec_balance",
    "weapons.preset_index",
    "weapons.countermeasures.0.amount",
    "force_feedback.gunfire",
    "force_feedback.stick_shaker",
    ...["angular", "linear"].flatMap((axisGroup) =>
      ["x", "y", "z"].flatMap((axis) => [
        `force_feedback.${axisGroup}.${axis}.resistance`,
        `force_feedback.${axisGroup}.${axis}.damping`
      ])
    )
  ];

  const AVAILABILITY_SETTINGS = [
    "ifcs_coupled",
    "ifcs_esp",
    "ifcs_gravity_compensation",
    "ifcs_g_safe",
    "ifcs_cruise_mode",
    "ifcs_speed_limiter",
    "ifcs_proximity_assist",
    "ifcs_proximity_assist_landing",
    "ifcs_stability",
    "ifcs_core",
    "ifcs_wind_compensation",
    "ifcs_command_behaviour"
  ];

  const KNOWN_BOOLEAN_FIELDS = [
    "vehicle.state.lights_enabled",
    "vehicle.state.flight.state.is_landed",
    "vehicle.state.flight.instruments.boost.engaged",
    "vehicle.state.flight.instruments.boost.critical",
    ...AVAILABILITY_SETTINGS.flatMap((setting) => [
      `vehicle.state.flight.settings.${setting}.enabled`,
      `vehicle.state.flight.settings.${setting}.active`
    ]),
    ...[
      "ifcs_spacebreak_enables_boost",
      "advanced_hud_enabled_scm",
      "advanced_hud_enabled_nav",
      "advanced_hud_labels",
      "course_prediction",
      "ifcs_g_safe_disabled_by_boost",
      "flight_light_amplification"
    ].map((setting) => `vehicle.state.flight.settings.${setting}`),
    ...POWER_SYSTEMS.map((system) => system.path),
    "weapons.settings.fallback_convergence_distance",
    "weapons.settings.magnified_ui",
    "weapons.settings.precision_lines",
    "weapons.settings.staggered_fire",
    "weapons.settings.use_lag_pips",
    "weapons.settings.use_single_pips",
    "weapons.settings.use_fading_pips",
    "weapons.settings.gimbals_locked",
    "weapons.weapons.0.is_powered",
    "weapons.weapons.0.ready_to_fire",
    "weapons.weapons.0.contained_in_preset",
    "actor.environment.breathable_atmosphere",
    "turret.light_amplification"
  ];

  const KNOWN_ENUM_FIELDS = [
    ...SYSTEM_INDICATORS.map((indicator) => indicator.path),
    "vehicle.state.type",
    "vehicle.state.doors.open_state",
    "vehicle.state.doors.lock_state",
    "vehicle.state.flight.state.gear",
    "vehicle.state.flight.state.vtol",
    "vehicle.state.flight.state.transformation",
    "vehicle.state.master_mode.mode",
    "weapons.countermeasures.0.type",
    "events.events.0.type",
    "actor.state.locomotion",
    "actor.state.crew_role"
  ];

  const KNOWN_STRING_FIELDS = [
    "vehicle.state.name",
    "vehicle.state.class_name",
    "vehicle.state.manufacturer",
    "weapons.preset_name",
    "weapons.weapons.0.name",
    "actor.state.seat_name"
  ];

  const EVENT_ALERT_SOURCES: {
    id: string;
    label: string;
    sourceType: Exclude<SoundAlertSourceType, "field">;
  }[] = [
    { id: "preset:gear_deployed", label: "Landing gear · Deployed", sourceType: "gear_deployed" },
    { id: "preset:gear_retracted", label: "Landing gear · Retracted", sourceType: "gear_retracted" },
    { id: "preset:proximity_warning", label: "Proximity warning", sourceType: "proximity_warning" },
    { id: "preset:major_system_alert", label: "Major system warning", sourceType: "major_system_alert" },
    { id: "preset:pilot_death", label: "Pilot death", sourceType: "pilot_death" }
  ];

  const FIELD_LABELS: Record<string, string> = {
    active: "Active",
    altitude: "Altitude",
    amount: "Amount",
    atmospheric_density: "Atmospheric density",
    body_temperature: "Body temperature",
    boost: "Boost",
    breathable_atmosphere: "Breathable atmosphere",
    class_name: "Class",
    coolers: "Coolers",
    critical: "Critical",
    current: "Current",
    doors: "Doors",
    enabled: "Enabled",
    engaged: "Engaged",
    engines: "Engines",
    external_temperature: "External temperature",
    gear: "Landing gear",
    gravity_generators: "Gravity generators",
    gravity: "Gravity",
    g_meter: "G-force",
    gimbals_locked: "Gimbals locked",
    heading: "Heading",
    hunger: "Hunger",
    health: "Health",
    heart_rate: "Heart rate",
    hydrogen_fuel: "Hydrogen fuel",
    is_landed: "Landed",
    is_powered: "Powered",
    lights_enabled: "Lights",
    life_support: "Life support",
    locomotion: "Locomotion",
    manufacturer: "Manufacturer",
    max: "Maximum",
    name: "Name",
    oxygen: "Oxygen",
    output: "Output",
    powerplants: "Power plants",
    preset_index: "Preset index",
    preset_name: "Weapon preset",
    quantum_fuel: "Quantum fuel",
    radar_altitude: "Radar altitude",
    ready_to_fire: "Ready to fire",
    reserves: "Reserves",
    sensors: "Sensors",
    shields: "Shields",
    shield_emitters: "Shield emitters",
    shield_generators: "Shield generators",
    speed: "Speed",
    state: "State",
    temperature: "Temperature",
    thirst: "Thirst",
    type: "Type",
    uec_balance: "aUEC balance",
    vertical_speed_indicator: "Vertical speed",
    vtol: "VTOL",
    weapons: "Weapons"
  };

  let values: TelemetryValues = {};
  const fuelTracker = new FuelTracker();
  let fuelEstimate: FuelEstimate = fuelTracker.estimate();
  /** SHIP or ON FOOT. `grid` and `fit` are always the shown view's layout; `layouts` keeps both. */
  let dashboardView: DashboardView = "ship";
  let layouts: Record<DashboardView, Layout> = { ship: presetLayout("ship"), foot: presetLayout("foot") };
  let grid: GridItem[] = layouts.ship.grid;
  /** FIT TO WINDOW: the rows share the height of the window. */
  let fit = layouts.ship.fit;
  /** SAVE AS MINE: the player's own preset of each view. */
  let mine: Record<DashboardView, Layout | null> = { ship: null, foot: null };
  /** What UNDO goes back to, the last one first to come back. */
  let undo: Record<DashboardView, Layout[]> = { ship: [], foot: [] };
  /** EXPORT, IMPORT: the hidden file input, and whether SHOW FILE has a file to show. */
  let layoutFileInput: HTMLInputElement | undefined;
  let layoutExported = false;
  /** While dragging, the rows keep the height they had, so that nothing moves under the pointer. */
  let dragRowHeight: number | null = null;
  let weaponsProblem: Problem = null;
  /** AUTO: ON FOOT when the player leaves a seat, SHIP when they sit down (saved on the PC). */
  let dashboardAutoSwitch = true;
  /** Cockpit AUTO: panels with a SHOW WHEN rule turn up by themselves (saved on the PC). */
  let cockpitAutoSwitch = true;
  /** The whole app's theme, chosen in SETTINGS on the PC and sent to every window and phone. */
  let appThemeId = storedAppTheme();
  /** Saving a choice: state messages sent before the save still carry the old theme. */
  let appThemeSaving = 0;
  $: applyAppTheme(document.documentElement, appThemeId);
  /** SETTINGS → ANIMATIONS (the state's `animations`), kept on this device to start in it. */
  let animationsEnabled = storedAnimations();
  let animationsSaving = 0;
  /** SETTINGS → TEXT SIZE (the state's `textSize`), on the PC only: a phone has its own. */
  let textSizeId: TextSizeId = "normal";
  let textSizeSaving = 0;
  let mapStyleSaving = 0;
  const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
  let reducedBySystem = window.matchMedia(REDUCED_MOTION_QUERY).matches;
  $: motion = motionMode(animationsEnabled, reducedBySystem);
  $: document.documentElement.dataset.motion = motion;
  /** The stream has been live since the last time it was not: the cards power up once on the way in. */
  let streamLive = false;
  let powerUp = false;
  let powerUpTimer: number | undefined;
  /** DASHBOARD cards flashing for a game event; `n` restarts the flash. */
  let cardFlash: Record<string, { tone: FlashTone; n: number }> = {};
  let flashCount = 0;
  let seenLocomotionView: DashboardView | null = null;
  let pendingAutoView: DashboardView | null = null;
  /** Which side the new view slides in from. */
  let viewEnter: "next" | "previous" | null = null;
  let swipeStart: { id: number; x: number; y: number } | null = null;
  let previewGrid: GridItem[] | null = null;
  let gridInteraction: GridInteraction | null = null;
  let editLayout = false;
  /** The dashboard alone on the whole screen, like the cockpit's FULL SCREEN. */
  let dashboardFull = false;
  let leaveDashboardFull: (() => void) | null = null;
  /** Dims the full-screen dashboard for playing in the dark; remembered on this device. */
  let dashboardNight = localStorage.getItem("dashboard-night") === "1";
  $: localStorage.setItem("dashboard-night", dashboardNight ? "1" : "0");
  let gridElement: HTMLElement | null = null;
  let address = "127.0.0.1:2942";
  let statusText = "DISCONNECTED";
  let statusTone = "warning";
  let logActive = false;
  let connectionActive = false;
  /** Not connected, but the app connects by itself once the game answers. */
  let waitingForGame = false;
  /** No telemetry for a while: the address and CONNECT show under the bar. */
  let offline = false;
  let offlineTimer: number | undefined;
  let logStatus = "LOG INACTIVE";
  // A detached window shows a single tab (from ?window=); the main window shows them all.
  const detachedView: Tab | null = parseDetachedView(location.search);
  const clientId = newClientId();
  let activeTab: Tab = detachedView ?? "dashboard";
  let windowsAvailable = false;
  // This window's real Windows full screen (F11), PC app only; the state message confirms it.
  let windowFullscreen = false;
  // null while asking the server who we are; "phone" is a paired phone on the home Wi-Fi.
  let clientMode: ClientMode | null = null;
  let phoneAccess: PhoneAccessState = parsePhoneAccess(null);
  let phoneAccessRevision = 0;
  let showPhonePanel = false;
  let shipImagesEnabled = true;
  /** When the PC last cleared its picture cache: part of the picture URL. */
  let shipImagesCleared = 0;
  let showSettings = false;
  let showFeedback = false;
  /** The category SETTINGS opens on, when a button asks for one. */
  let settingsSection: SettingsSectionId | null = null;
  /** WELCOME: the first-start screen (the state's `welcome`), PC main window only. */
  let welcome = false;
  let welcomeSaving = 0;
  /** WHAT'S NEW: the recaps shown (none: closed), PC main window only. The state says once which version was seen last. */
  let news: readonly Recap[] = [];
  let newsKnown = false;
  /** TIPS: the tabs whose tip was not closed yet. */
  let tips: TipId[] = [];
  let wantedBlueprints: string[] = [];
  let wantedSound = true;
  let wantedSoundSaving = 0;
  /** The missions just accepted that can give a wanted blueprint, until closed or ended, and the wanted ones just
   * received, until closed; then all those looked at. */
  let wantedStrips: WantedNews[] = [];
  const wantedChecked = new Set<string>();
  /** SEE: the LOGBOOK opens on its BLUEPRINTS. */
  let logbookPage: "sessions" | "blueprints" = "sessions";
  let tipsSaving = 0;
  /** The summary when the game quits (SETTINGS → GAME), and whether it shows now. */
  let sessionEndEnabled = true;
  let sessionEndSaving = 0;
  let sessionEndShown = false;
  /** The game was running since this window opened: only then can it quit. */
  let gameSeen = false;
  let shipProfile: ShipProfileState = parseShipProfile(null);
  let runningMacro: RunningMacro | null = null;
  /** Missions from the game's Game.log (server side), for the MISSIONS card. */
  let missions: MissionsState = NO_MISSIONS;
  let injuries: Injury[] = [];
  /** The game's own ship and weapon names, read from its files by the PC app. */
  let itemNames: ItemNames = {};
  /** The flown ship's own specs, read from the game's files by the PC app. */
  let shipSpecs: ShipSpecs | null = null;
  let detachedTabs: Tab[] = [];
  // HUD windows over the game: open ones and MOVE HUDS (the HUDS tab).
  let hudWindows: HudWindowsState = NO_HUD_WINDOWS;
  let knownRevisions: Partial<Record<RevisionKey, number>> = {};
  let externalRevisions: Record<RevisionKey, number> = { grid: 0, sounds: 0, controls: 0, huds: 0 };
  let cockpitDirty = false;
  /** The HUD editor (HUDS tab) holds unsaved changes. */
  let hudDirty = false;
  // New versions (app_updates.py): LATER hides the strip for that version until the next start.
  let update: UpdateState | null = null;
  let updateDismissed: string | null = null;
  /** The game's telemetry schema at the last connection (NEW TELEMETRY notice, SETTINGS). */
  let telemetrySchema: TelemetrySchemaState | null = null;
  // The LOGBOOK's revision and import progress: the tab fetches the sessions when it changes.
  let logbookStatus: LogbookStatus | null = null;
  let scmdb: ScmdbState | null = null;
  let streamDeck: StreamDeckState | null = null;
  let streamCard: StreamCardState | null = null;
  let socialStatus: SocialStatus | null = null;
  /** Where the player is, for the MAP cards. */
  let here: Here = NOWHERE;
  let telemetrySeenSaving = false;
  let updateInstalling = false;
  let updateError = "";
  let windowError = "";
  let savedSounds: Record<SoundAlertId, StoredSoundAlert> = {};
  let soundsReady = false;
  let soundSyncTimer: number | undefined;
  let soundSync: Promise<void> = Promise.resolve();
  let soundStatus = "LOADING SAVED ALERTS…";
  let soundStatusTone = "muted";
  let soundProfileName = "Star Citizen Alerts";
  let soundProfiles: SoundProfileSummary[] = [];
  let selectedSoundProfileId = "";
  let savingSoundProfile = false;
  let loadingSoundProfile = false;
  let customRuleName = "G-force alert";
  let customRuleSourceId = "field:vehicle.state.flight.instruments.g_meter.current";
  let customRuleOperator: ThresholdOperator = "above";
  let customRuleThreshold = 1;
  let customRuleExpectedValue = "";
  let frameCount = 0;
  let socket: WebSocket | null = null;
  let socketConnected = false;
  let showAddMenu = false;
  let notice = "LOCAL LAYOUT";
  const playingSounds: { audio: HTMLAudioElement; url: string }[] = [];
  const voicePlayer = createVoicePlayer((message) => setSoundStatus(`COULD NOT PLAY VOICE · ${message}`, true));
  const repeatTimers = new Map<SoundAlertId, number>();
  let activeRepeatAlertIds = new Set<SoundAlertId>();
  // NAV mode turns the shields off: the low-shield alerts wait.
  const shieldWatch = createShieldWatch();

  $: availableCards = cardsFor(dashboardView).filter((card) => !grid.some((item) => item.id === card));
  // AUTO follows the player only when what they do changes, so a manual switch holds until then.
  $: followLocomotion(viewForLocomotion(values["actor.state.locomotion"]), dashboardAutoSwitch, editLayout);
  // DOM order follows the committed grid so cards are not re-inserted mid-drag.
  $: gridOrder = [...grid].sort((left, right) => left.y - right.y || left.x - right.x).map((item) => item.id);
  $: orderedGrid = gridOrder
    .map((id) => (previewGrid ?? grid).find((item) => item.id === id))
    .filter((item): item is GridItem => item !== undefined);
  // A tablet held upright shows the cards two by two (phones already stack them in one column).
  $: shownGrid = upright && !editLayout ? portraitGrid(orderedGrid) : orderedGrid;
  // FULL SCREEN always fills the screen.
  $: fitted = fit && !dashboardFull && gridInteraction === null;
  $: gridRows = Math.max(1, bottomRow(shownGrid) + (editLayout && !fitted ? EDIT_SPARE_ROWS : 0));
  $: shownPreset = presetShown(dashboardView, { grid, fit }, mine[dashboardView]);
  $: problems =
    statusTone === "good" && !editLayout
      ? new Map(shownGrid.map((item) => [item.id, cardProblem(item.id, values, weaponsProblem, item.look)]))
      : new Map<string, Problem>();
  $: fieldCount = Object.keys(values).length;
  // From the game's `game` frame (PTU and later): nothing in LIVE.
  $: gameChip = gameStatus(values);
  $: performance = performanceParts(values);
  $: enabledSoundCount = Object.values(savedSounds).filter((sound) => sound.enabled && hasSound(sound)).length;
  $: customSoundRules = Object.values(savedSounds).filter(
    (sound): sound is StoredSoundAlert & { custom: true } => sound.custom === true
  );
  // The field list changes only when a field appears or changes kind, not with every value:
  // the alert pickers and the cockpit's pickers are built from it.
  let telemetryFields: TelemetryField[] = [];
  let telemetryFieldsKey = "";
  $: refreshTelemetryFields(values, customSoundRules);
  $: alertSourceOptions = getAlertSourceOptions(telemetryFields);
  $: selectedRuleSource = alertSourceOptions.find((source) => source.id === customRuleSourceId);
  // Same categories as the cockpit picker: warnings, gear, shields, ship, flight, weapons, pilot…
  // The search box matches the name and the field path. The labels show the live values,
  // so the groups are built only while the ALERTS tab is shown.
  $: alertsShown = activeTab === "alerts" && !shownTabDetached;
  // MY LINES (Citizen Telemetry Voices writes them): read again each time ALERTS & SOUNDS shows,
  // and when the window comes back to the front (the player may have just made one).
  let myVoiceLines: MyVoiceLine[] = [];
  $: if (alertsShown && usesSounds) void refreshMyVoiceLines();
  async function refreshMyVoiceLines(): Promise<void> {
    try {
      const response = await fetch("/api/my-voices", { cache: "no-store" });
      const lines = response.ok ? (await response.json())?.lines : null;
      if (isMyVoiceLines(lines) && JSON.stringify(lines) !== JSON.stringify(myVoiceLines)) myVoiceLines = lines;
    } catch {
      // The list stays as it was; a chosen line still plays.
    }
  }
  $: alertSourceGroups = alertsShown ? getAlertSourceGroups(telemetryFields, values) : [];
  // The hidden cockpit stays mounted (unsaved edits) but does not follow the stream.
  $: cockpitShown = activeTab === "cockpit" && !shownTabDetached;
  let cockpitValues: TelemetryValues = {};
  $: if (cockpitShown) cockpitValues = values;
  // The HUDS tab's previews and editor draw cards too: same data, only while it is shown.
  let hudsCardData: CardData = { ...cardDataNow(), ship: null };
  $: if (activeTab === "huds" && !shownTabDetached) {
    void [statusTone, fuelEstimate, shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, socialStatus];
    hudsCardData = { ...cardDataNow(), ship: shipProfile.ship };
  }
  let cockpitCardData = cardDataNow();
  $: if (cockpitShown) {
    void [statusTone, fuelEstimate, shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, socialStatus];
    cockpitCardData = cardDataNow();
  }
  $: legacySoundAlerts = SOUND_ALERTS.filter((alert) => hasSound(savedSounds[alert.id]));

  async function detectClientMode(): Promise<ClientMode> {
    // On the PC a failure can only mean the app is closing; a phone keeps asking until it gets an answer.
    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await fetch("/api/remote/whoami");
        if (response.ok) return clientModeFrom(await response.json());
      } catch {
        // retried below
      }
      if (isPcHost(location.hostname)) return "pc";
      await new Promise((resolve) => window.setTimeout(resolve, Math.min(5000, 1000 * (attempt + 1))));
    }
  }

  async function startApp(): Promise<void> {
    clientMode = await detectClientMode();
    if (clientMode === "pair") return;
    if (clientMode === "phone") {
      // A phone shows the dashboard and the cockpit buttons; everything else stays on the PC.
      activeTab = location.hash === "#dashboard" ? "dashboard" : location.hash === "#logbook" ? "logbook" : "cockpit";
      void loadGrid();
      connectSocket();
      return;
    }
    if (!detachedView) {
      if (location.hash === "#alerts") activeTab = "alerts";
      if (location.hash === "#cockpit") activeTab = "cockpit";
      if (location.hash === "#logbook") activeTab = "logbook";
      if (location.hash === "#huds") activeTab = "huds";
      if (location.hash === "#social") activeTab = "social";
    }
    // A detached window only loads what its tab needs, so it never saves anything else.
    if (!detachedView || detachedView === "dashboard") void loadGrid();
    if (usesSounds) {
      void loadSavedSounds();
      void refreshSoundProfiles();
    }
    connectSocket();
  }

  /** Portrait and wider than a phone: a tablet held upright. */
  const UPRIGHT_QUERY = "(orientation: portrait) and (min-width: 721px)";
  let upright = window.matchMedia(UPRIGHT_QUERY).matches;

  onMount(() => {
    void startApp();
    const uprightMedia = window.matchMedia(UPRIGHT_QUERY);
    const onTurn = () => (upright = uprightMedia.matches);
    uprightMedia.addEventListener("change", onTurn);
    const motionMedia = window.matchMedia(REDUCED_MOTION_QUERY);
    const onMotion = () => (reducedBySystem = motionMedia.matches);
    motionMedia.addEventListener("change", onMotion);

    return () => {
      uprightMedia.removeEventListener("change", onTurn);
      motionMedia.removeEventListener("change", onMotion);
      window.clearTimeout(powerUpTimer);
      stopAllRepeatingSounds();
      socket?.close();
      stopPlayingSounds();
    };
  });

  $: isPhone = clientMode === "phone";
  $: watchConnection(statusTone === "good", socketConnected && !connectionActive && !waitingForGame);
  $: usesSounds = !isPhone && (!detachedView || detachedView === "alerts");
  $: shownTabDetached = !detachedView && !isPhone && detachedTabs.includes(activeTab);
  $: activeTabDirty =
    (activeTab === "cockpit" && cockpitDirty) ||
    (activeTab === "huds" && hudDirty) ||
    (activeTab === "dashboard" && editLayout);

  function applyRevisions(raw: unknown): void {
    const result = changedElsewhere(knownRevisions, parseRevisions(raw), clientId);
    knownRevisions = result.known;
    for (const key of result.changed) {
      if (key === "grid" && !editLayout && (!detachedView || detachedView === "dashboard")) void loadGrid();
      if (key === "sounds" && usesSounds) void loadSavedSounds();
      if (key === "controls" || key === "huds") {
        externalRevisions = { ...externalRevisions, [key]: externalRevisions[key] + 1 };
      }
    }
  }

  async function setWindowFullscreen(on: boolean): Promise<void> {
    windowError = "";
    windowFullscreen = on; // at once; the next state message confirms
    try {
      const response = await fetch("/api/windows/fullscreen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ window: windowId(detachedView), on })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      windowFullscreen = !on;
      windowError = `FULL SCREEN FAILED · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  // FULL SCREEN views use the window's own full screen in the PC app (not on the phone).
  $: useNativeWindow(
    clientMode === "pc" && windowsAvailable
      ? { isFullscreen: () => windowFullscreen, setFullscreen: (on) => void setWindowFullscreen(on) }
      : null
  );

  function onWindowFullscreenKey(event: KeyboardEvent): void {
    if (clientMode !== "pc" || !windowsAvailable) return;
    // An Esc that closes a menu, a drag or the full dashboard does only that.
    const usedElsewhere =
      event.defaultPrevented || (event.key === "Escape" && (dashboardFull || showAddMenu || showSettings || showFeedback || welcome || news.length > 0 || gridInteraction !== null || document.querySelector(":popover-open") !== null));
    const want = fullscreenKey(event.key, usedElsewhere, windowFullscreen);
    if (want === null) return;
    event.preventDefault();
    void setWindowFullscreen(want);
  }

  async function openTabWindow(tab: Tab): Promise<void> {
    windowError = "";
    try {
      const response = await fetch("/api/windows/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tab })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      windowError = `COULD NOT OPEN WINDOW · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  /** The last theme seen, to start in it on the next visit (phones keep it; the PC app may not). */
  function storedAnimations(): boolean {
    try {
      return localStorage.getItem("app-animations") !== "off";
    } catch {
      return true;
    }
  }

  function showAnimations(enabled: boolean): void {
    animationsEnabled = enabled;
    try {
      localStorage.setItem("app-animations", enabled ? "on" : "off");
    } catch {
      // Storage refused: the setting still comes with each state message.
    }
  }

  async function setAnimations(enabled: boolean): Promise<void> {
    showAnimations(enabled);
    animationsSaving += 1;
    try {
      const response = await fetch("/api/animations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      console.warn("Could not save the animations setting.", problem);
    } finally {
      animationsSaving -= 1;
    }
  }

  function showTextSize(id: TextSizeId): void {
    textSizeId = id;
    applyTextSize(id);
  }

  async function setTextSize(id: TextSizeId): Promise<void> {
    showTextSize(id);
    textSizeSaving += 1;
    try {
      const response = await fetch("/api/text-size", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ size: id })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      console.warn("Could not save the text size.", problem);
    } finally {
      textSizeSaving -= 1;
    }
  }

  async function setMapStyle(id: MapStyleId): Promise<void> {
    mapStyle.set(id);
    mapStyleSaving += 1;
    try {
      const response = await fetch("/api/map-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: id })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      console.warn("Could not save the map style.", problem);
    } finally {
      mapStyleSaving -= 1;
    }
  }

  /** The ✕ of an injury: treated (the game does not say it). The next state message drops it. */
  async function clearInjury(part: BodyPart): Promise<void> {
    try {
      const response = await fetch("/api/injuries/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ part })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      console.warn("Could not clear the injury.", problem);
    }
  }

  function startPowerUp(): void {
    if (motion !== "full" || editLayout) return;
    window.clearTimeout(powerUpTimer);
    powerUp = true;
    powerUpTimer = window.setTimeout(() => (powerUp = false), 1800);
  }

  function showFlashes(flashes: CardFlash[]): void {
    if (motion !== "full") return;
    const next = { ...cardFlash };
    for (const { card, tone } of flashes) {
      const n = ++flashCount;
      next[card] = { tone, n };
      window.setTimeout(() => {
        if (cardFlash[card]?.n !== n) return;
        const { [card]: _gone, ...rest } = cardFlash;
        cardFlash = rest;
      }, 1600);
    }
    cardFlash = next;
  }

  function storedAppTheme(): string {
    try {
      return appTheme(localStorage.getItem("app-theme")).id;
    } catch {
      return DEFAULT_APP_THEME;
    }
  }

  function showAppTheme(id: string): void {
    appThemeId = appTheme(id).id;
    try {
      localStorage.setItem("app-theme", appThemeId);
    } catch {
      // Storage refused: the theme still comes with each state message.
    }
  }

  async function setAppTheme(id: string): Promise<void> {
    const previous = appThemeId;
    showAppTheme(id);
    appThemeSaving += 1;
    try {
      const response = await fetch("/api/app-theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: appThemeId })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      showAppTheme(previous);
      notice = `THEME · ${String(error instanceof Error ? error.message : error)}`;
    } finally {
      appThemeSaving -= 1;
    }
  }

  async function postUpdates(path: string, body: unknown = {}): Promise<void> {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(await responseErrorMessage(response));
  }

  /** INSTALL & RESTART: the app closes, the new version swaps itself in and opens again. */
  async function installUpdate(): Promise<void> {
    updateError = "";
    updateInstalling = true;
    try {
      await postUpdates("/api/updates/install");
    } catch (error) {
      updateInstalling = false;
      updateError = String(error instanceof Error ? error.message : error);
    }
  }

  async function setUpdates(enabled: boolean): Promise<void> {
    try {
      await postUpdates("/api/updates", { enabled });
    } catch (error) {
      notice = `UPDATES · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  async function checkUpdates(): Promise<void> {
    updateDismissed = null;
    try {
      await postUpdates("/api/updates/check");
    } catch (error) {
      notice = `UPDATES · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  $: updateNotice = clientMode === "pc" && !detachedView ? updateBanner(update, updateDismissed) : null;
  $: hereSystem = systemNamed(String(values["actor.state.location.hierarchy.0.display_name"] ?? ""))?.name ?? null;
  $: tip = clientMode === "pc" && !shownTabDetached ? (tips.find((id) => id === activeTab) ?? null) : null;
  $: telemetryNotice = clientMode === "pc" && !detachedView ? newTelemetryNotice(telemetrySchema) : null;

  /** OK on NEW TELEMETRY: saved on the PC, so it shows again only for values newer still. */
  async function seeNewTelemetry(): Promise<void> {
    telemetrySeenSaving = true;
    try {
      const response = await fetch("/api/telemetry-schema/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      notice = `NEW TELEMETRY · ${String(error instanceof Error ? error.message : error)}`;
    } finally {
      telemetrySeenSaving = false;
    }
  }
  // Installing closes every window: finish the edits on screen first.
  $: updateBlocked = cockpitDirty || hudDirty || editLayout;

  async function setShipImages(enabled: boolean): Promise<void> {
    shipImagesEnabled = enabled;
    try {
      const response = await fetch("/api/ship-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      shipImagesEnabled = !enabled;
      notice = `SHIP IMAGES · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  async function closeTabWindow(tab: Tab): Promise<void> {
    windowError = "";
    try {
      const response = await fetch("/api/windows/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tab })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      windowError = `COULD NOT CLOSE WINDOW · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  function connectSocket(): void {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${location.host}/ws`);
    socket.addEventListener("open", () => {
      socketConnected = true;
    });
    socket.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (message.type !== "state") return;
        const nextValues = isTelemetryValues(message.values) ? message.values : {};
        const nextFrameCount = typeof message.frameCount === "number" ? message.frameCount : frameCount;
        const nextStatusTone = typeof message.statusTone === "string" ? message.statusTone : statusTone;
        // Alert sounds only play from the main window on the PC, never twice.
        if (detachedView || isPhone) {
          // no alert playback here
        } else if (nextStatusTone === "good" && nextFrameCount > frameCount) {
          shieldWatch.update(nextValues);
          if (!loadingSoundProfile) {
            const soundRules = Object.values(savedSounds);
            updateRepeatingAlerts(nextValues, soundRules);
            for (const alertId of detectSoundAlerts(values, nextValues, soundRules)) {
              const sound = savedSounds[alertId];
              if (
                sound?.enabled &&
                !shieldWatch.quiet(sound) &&
                !(sound.repeat && isSoundAlertConditionActive(nextValues, sound))
              ) playSound(alertId);
            }
          }
        } else if (nextStatusTone !== "good") {
          stopAllRepeatingSounds();
        }
        // ANIMATIONS: the cards power up when values start arriving (again).
        const frameArrived = nextStatusTone === "good" && nextFrameCount > frameCount;
        if (nextStatusTone !== "good") streamLive = false;
        else if (frameArrived && !streamLive) {
          streamLive = true;
          startPowerUp();
        }
        const previousValues = values;
        values = nextValues;
        if (nextStatusTone === "good") {
          fuelTracker.update(
            Date.now(),
            nextValues["vehicle.state.class_name"],
            nextValues[HYDROGEN_PATH],
            nextValues[QUANTUM_PATH]
          );
          fuelEstimate = fuelTracker.estimate();
        }
        statusText = typeof message.statusText === "string" ? message.statusText : statusText;
        statusTone = nextStatusTone;
        logActive = message.logActive === true;
        connectionActive = message.connectionActive === true;
        waitingForGame = message.waitingForGame === true;
        windowsAvailable = message.windowsAvailable === true;
        const nextHudWindows = parseHudWindows(message.hudWindows);
        if (differs(hudWindows, nextHudWindows)) hudWindows = nextHudWindows;
        const nextDetachedTabs = parseTabs(message.detachedTabs);
        if (differs(detachedTabs, nextDetachedTabs)) detachedTabs = nextDetachedTabs;
        windowFullscreen = isWindowFullscreen(message.fullscreenWindows, detachedView);
        const nextUpdate = parseUpdate(message.update);
        if (differs(update, nextUpdate)) update = nextUpdate;
        const nextLogbookStatus = parseLogbookStatus(message.logbook);
        if (differs(logbookStatus, nextLogbookStatus)) logbookStatus = nextLogbookStatus;
        const nextScmdb = parseScmdb(message.scmdb);
        if (differs(scmdb, nextScmdb)) scmdb = nextScmdb;
        const nextStreamDeck = parseStreamDeck(message.streamDeck);
        if (differs(streamDeck, nextStreamDeck)) streamDeck = nextStreamDeck;
        const nextStreamCard = parseStreamCard(message.streamCard);
        if (differs(streamCard, nextStreamCard)) streamCard = nextStreamCard;
        const nextSocialStatus = parseSocialStatus(message.social);
        if (differs(socialStatus, nextSocialStatus)) socialStatus = nextSocialStatus;
        const nextHere = parseHere(message.here);
        if (differs(here, nextHere)) here = nextHere;
        const nextTelemetrySchema = parseTelemetrySchema(message.telemetrySchema);
        if (differs(telemetrySchema, nextTelemetrySchema)) telemetrySchema = nextTelemetrySchema;
        shipImagesEnabled = message.shipImages !== false;
        dashboardAutoSwitch = message.dashboardAutoSwitch !== false;
        if (cockpitAutoSaving === 0) cockpitAutoSwitch = message.cockpitAutoSwitch !== false;
        if (welcomeSaving === 0) welcome = message.welcome === true;
        if (!newsKnown && message.whatsNewSeen !== undefined) {
          newsKnown = true;
          news = unseenRecaps(typeof message.whatsNewSeen === "string" ? message.whatsNewSeen : null);
        }
        if (sessionEndSaving === 0) sessionEndEnabled = message.sessionEnd !== false;
        const nextWanted = parseWanted(message.wantedBlueprints);
        if (differs(wantedBlueprints, nextWanted)) wantedBlueprints = nextWanted;
        if (wantedSoundSaving === 0) wantedSound = message.wantedSound !== false;
        const nextTips = parseTips(message.tips);
        if (tipsSaving === 0 && differs(tips, nextTips)) tips = nextTips;
        if (animationsSaving === 0 && typeof message.animations === "boolean" && message.animations !== animationsEnabled) showAnimations(message.animations);
        if (!isPhone && textSizeSaving === 0 && textSize(message.textSize) !== textSizeId) showTextSize(textSize(message.textSize));
        if (mapStyleSaving === 0) mapStyle.set(mapStyleOf(message.mapStyle));
        if (typeof message.appTheme === "string" && message.appTheme !== appThemeId && appThemeSaving === 0) showAppTheme(message.appTheme);
        shipImagesCleared = typeof message.shipImagesCleared === "number" ? message.shipImagesCleared : 0;
        // Unchanged objects are kept, so what depends on them is not redrawn 20 times a second.
        const nextShipProfile = parseShipProfile(message.shipProfile);
        if (differs(shipProfile, nextShipProfile)) shipProfile = nextShipProfile;
        const nextRunningMacro = parseRunningMacro(message.macro);
        if (differs(runningMacro, nextRunningMacro)) runningMacro = nextRunningMacro;
        const nextMissions = parseMissions(message.missions);
        // A flash only when there is one: a new object every message would redraw every card.
        const missionsChanged = differs(missions, nextMissions);
        const flashes = cardFlashes(previousValues, nextValues, missions.missions, missionsChanged ? nextMissions.missions : []);
        if (flashes.length) showFlashes(flashes);
        if (missionsChanged) {
          missions = nextMissions;
          if (!isPhone && !detachedView) followWanted();
        }
        if (!missions.available) gameSeen = false;
        else if (!missions.gameClosed) {
          gameSeen = true;
          sessionEndShown = false; // back in the game
        } else if (gameSeen) {
          gameSeen = false;
          sessionEndShown = sessionEndEnabled;
        }
        const nextInjuries = parseInjuries(message.injuries);
        if (differs(injuries, nextInjuries)) injuries = nextInjuries;
        const nextItemNames = parseItemNames(message.itemNames);
        if (differs(itemNames, nextItemNames)) itemNames = nextItemNames;
        const nextShipSpecs = parseShipSpecs(message.shipSpecs);
        if (differs(shipSpecs, nextShipSpecs)) shipSpecs = nextShipSpecs;
        const nextPhoneAccess = parsePhoneAccess(message.phoneAccess);
        if (JSON.stringify(nextPhoneAccess) !== JSON.stringify(phoneAccess)) {
          phoneAccess = nextPhoneAccess;
          phoneAccessRevision += 1;
        }
        applyRevisions(message.revisions);
        logStatus = typeof message.logStatus === "string" ? message.logStatus : logStatus;
        frameCount = nextFrameCount;
        address = typeof message.address === "string" ? message.address : address;
      } catch {
        stopAllRepeatingSounds();
        statusText = "INVALID TELEMETRY MESSAGE";
        statusTone = "warning";
      }
    });
    socket.addEventListener("close", () => {
      socketConnected = false;
      connectionActive = false;
      waitingForGame = false;
      stopAllRepeatingSounds();
      statusText = isPhone ? "PC NOT REACHABLE" : "LOCAL SERVER DISCONNECTED";
      statusTone = "warning";
      window.setTimeout(async () => {
        if (socketConnected) return;
        // A phone removed on the PC, or after phone access was turned off, must pair again.
        if (isPhone && (await detectClientMode()) === "pair") {
          clientMode = "pair";
          return;
        }
        if (!socketConnected) connectSocket();
      }, 1500);
    });
  }

  /**
   * The local server keeps the alerts on disk; the browser's IndexedDB is only a
   * cache, because the app window starts with empty browser storage on each launch.
   */
  async function loadSavedSounds(): Promise<void> {
    let sounds: StoredSoundAlert[];
    let serverError: unknown = null;
    try {
      const response = await fetch("/api/sound-alerts");
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const payload = (await response.json()) as { profile?: unknown };
      if (payload.profile) {
        sounds = parseSoundProfileData(payload.profile).alerts;
        await replaceSoundAlerts(sounds);
      } else {
        sounds = await loadSoundAlerts();
        if (sounds.length) queueSoundSync();
      }
    } catch (error) {
      serverError = error;
      try {
        sounds = await loadSoundAlerts();
      } catch (storageError) {
        setSoundStatus(`SOUND STORAGE ERROR · ${String(storageError)}`, true);
        return;
      }
    }
    const next: Record<SoundAlertId, StoredSoundAlert> = {};
    for (const sound of sounds) next[sound.id] = sound;
    savedSounds = next;
    soundsReady = true;
    if (serverError) {
      setSoundStatus(`COULD NOT LOAD SAVED ALERTS · ${String(serverError)}`, true);
      return;
    }
    const soundCount = sounds.filter(hasSound).length;
    setSoundStatus(soundCount ? `${soundCount} CUSTOM SOUND(S) LOADED` : "NO CUSTOM SOUNDS ASSIGNED");
  }

  function queueSoundSync(): void {
    if (soundSyncTimer !== undefined) window.clearTimeout(soundSyncTimer);
    soundSyncTimer = window.setTimeout(() => {
      soundSyncTimer = undefined;
      soundSync = soundSync.then(syncSoundsToServer);
    }, 400);
  }

  async function syncSoundsToServer(): Promise<void> {
    // Never overwrite the saved file before it has been loaded.
    if (!soundsReady) return;
    try {
      const profile = await createSoundProfileData("Current alerts", Object.values(savedSounds));
      const response = await fetch("/api/sound-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ profile })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      setSoundStatus(`ALERTS NOT SAVED TO DISK · ${String(error)}`, true);
    }
  }

  async function storeSound(sound: StoredSoundAlert): Promise<void> {
    await saveSoundAlert(sound);
    queueSoundSync();
  }

  async function deleteStoredSound(alertId: SoundAlertId): Promise<void> {
    await removeSoundAlert(alertId);
    queueSoundSync();
  }

  function setSoundStatus(message: string, isError = false): void {
    soundStatus = message;
    soundStatusTone = isError ? "error" : "muted";
  }

  async function responseErrorMessage(response: Response): Promise<string> {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return `HTTP ${response.status}`;
    }
    if (typeof payload === "object" && payload !== null && "error" in payload) {
      const error = payload.error;
      if (typeof error === "string") return error;
    }
    return `HTTP ${response.status}`;
  }

  function isSoundProfileSummary(value: unknown): value is SoundProfileSummary {
    return (
      typeof value === "object" &&
      value !== null &&
      "id" in value &&
      typeof value.id === "string" &&
      "name" in value &&
      typeof value.name === "string"
    );
  }

  async function refreshSoundProfiles(): Promise<void> {
    try {
      const response = await fetch("/api/sound-profiles");
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const payload: unknown = await response.json();
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("profiles" in payload) ||
        !Array.isArray(payload.profiles) ||
        !payload.profiles.every(isSoundProfileSummary)
      ) {
        throw new Error("The local server returned an invalid profile list.");
      }
      soundProfiles = payload.profiles;
      if (!soundProfiles.some((profile) => profile.id === selectedSoundProfileId)) {
        selectedSoundProfileId = "";
      }
    } catch (error) {
      setSoundStatus(`COULD NOT LIST PROFILES · ${String(error)}`, true);
    }
  }

  function selectSoundProfile(event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLSelectElement)) return;
    selectedSoundProfileId = input.value;
    const selected = soundProfiles.find((profile) => profile.id === selectedSoundProfileId);
    if (selected) soundProfileName = selected.name;
  }

  function setSoundVolume(alertId: SoundAlertId, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const sound = savedSounds[alertId];
    if (!sound) return;
    const rawVolume = Number(input.value);
    if (!Number.isFinite(rawVolume)) return;
    const volume = Math.max(0, Math.min(100, Math.round(rawVolume)));
    const updated = { ...sound, volume };
    savedSounds = { ...savedSounds, [alertId]: updated };
    void storeSound(updated)
      .then(() => setSoundStatus(`VOLUME SAVED · ${sound.label ?? (soundName(sound, myVoiceLines) || alertId)} · ${volume}%`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE VOLUME · ${String(error)}`, true));
  }

  async function saveSoundProfile(): Promise<void> {
    try {
      if (
        selectedSoundProfileId &&
        !window.confirm(`Update the saved profile "${soundProfileName.trim()}"?`)
      ) {
        return;
      }
      savingSoundProfile = true;
      const profile = await createSoundProfileData(soundProfileName, Object.values(savedSounds));
      const response = await fetch("/api/sound-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedSoundProfileId || undefined,
          profile
        })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const payload: unknown = await response.json();
      if (typeof payload !== "object" || payload === null || !("profile" in payload)) {
        throw new Error("The local server returned an invalid saved profile.");
      }
      const savedProfile = payload.profile;
      if (!isSoundProfileSummary(savedProfile)) {
        throw new Error("The local server returned an invalid saved profile.");
      }
      selectedSoundProfileId = savedProfile.id;
      soundProfileName = savedProfile.name;
      soundProfiles = [
        ...soundProfiles.filter((profileEntry) => profileEntry.id !== savedProfile.id),
        savedProfile
      ].sort((left, right) => left.name.localeCompare(right.name));
      setSoundStatus(`PROFILE SAVED · ${savedProfile.name}`);
    } catch (error) {
      setSoundStatus(`COULD NOT SAVE PROFILE · ${String(error)}`, true);
    } finally {
      savingSoundProfile = false;
    }
  }

  async function loadSoundProfile(): Promise<void> {
    if (!selectedSoundProfileId) {
      setSoundStatus("SELECT A SAVED PROFILE FIRST", true);
      return;
    }
    try {
      loadingSoundProfile = true;
      const response = await fetch(`/api/sound-profiles/${encodeURIComponent(selectedSoundProfileId)}`);
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const payload: unknown = await response.json();
      if (typeof payload !== "object" || payload === null || !("profile" in payload)) {
        throw new Error("The local server returned an invalid sound profile.");
      }
      const profile = parseSoundProfileData(payload.profile);
      if (!window.confirm(`Load "${profile.name}" and replace all current sound alerts and audio files?`)) {
        setSoundStatus("PROFILE LOAD CANCELLED");
        return;
      }
      stopAllRepeatingSounds();
      stopPlayingSounds();
      await replaceSoundAlerts(profile.alerts);
      const next: Record<SoundAlertId, StoredSoundAlert> = {};
      for (const alert of profile.alerts) next[alert.id] = alert;
      savedSounds = next;
      queueSoundSync();
      soundProfileName = profile.name;
      setSoundStatus(`PROFILE LOADED · ${profile.name}`);
    } catch (error) {
      setSoundStatus(`COULD NOT LOAD PROFILE · ${String(error)}`, true);
    } finally {
      loadingSoundProfile = false;
    }
  }

  function selectSound(alertId: SoundAlertId, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    if (!file) return;
    if (file.type && !file.type.startsWith("audio/")) {
      setSoundStatus("PLEASE CHOOSE AN AUDIO FILE", true);
      input.value = "";
      return;
    }

    const sound: StoredSoundAlert = {
      ...savedSounds[alertId],
      id: alertId,
      fileName: file.name,
      audio: file,
      enabled: true
    };
    delete sound.voice;
    savedSounds = { ...savedSounds, [alertId]: sound };
    void storeSound(sound)
      .then(() => setSoundStatus(`SAVED · ${file.name}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND · ${String(error)}`, true));
  }

  /** A spoken line replaces the audio file; null goes back to no sound (pick a file again). */
  function setSoundVoice(alertId: SoundAlertId, voice: VoiceChoice | null): void {
    const sound = savedSounds[alertId];
    if (!sound && !voice) return;
    stopRepeatingSound(alertId);
    const updated: StoredSoundAlert = { ...sound, id: alertId, enabled: voice ? true : (sound?.enabled ?? false) };
    if (voice) {
      updated.voice = voice;
      delete updated.audio;
      delete updated.fileName;
    } else {
      delete updated.voice;
      if (!updated.audio) updated.enabled = false;
    }
    savedSounds = { ...savedSounds, [alertId]: updated };
    void storeSound(updated)
      .then(() => {
        setSoundStatus(voice ? `VOICE SAVED · ${soundName(updated, myVoiceLines)}` : "VOICE OFF · CHOOSE AN AUDIO FILE");
        if (voice) playSound(alertId);
      })
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE VOICE · ${String(error)}`, true));
  }

  function setSoundEnabled(alertId: SoundAlertId, enabled: boolean): void {
    const sound = savedSounds[alertId];
    if (!hasSound(sound)) return;
    if (!enabled) stopRepeatingSound(alertId);
    const updated = { ...sound, enabled };
    savedSounds = { ...savedSounds, [alertId]: updated };
    void storeSound(updated)
      .then(() => setSoundStatus(`${enabled ? "ENABLED" : "DISABLED"} · ${soundName(sound, myVoiceLines)}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND SETTING · ${String(error)}`, true));
  }

  function deleteSound(alertId: SoundAlertId): void {
    const sound = savedSounds[alertId];
    if (!sound) return;
    stopRepeatingSound(alertId);
    void deleteStoredSound(alertId)
      .then(() => {
        const next = { ...savedSounds };
        delete next[alertId];
        savedSounds = next;
        setSoundStatus("SOUND REMOVED");
      })
      .catch((error: unknown) => setSoundStatus(`COULD NOT REMOVE SOUND · ${String(error)}`, true));
  }

  function playSound(alertId: SoundAlertId): void {
    const sound = savedSounds[alertId];
    if (sound?.voice) {
      voicePlayer.play({
        key: alertId,
        url: voiceUrl(sound.voice),
        level: voiceLine(sound.voice.line)?.level ?? "info",
        style: sound.voice.style,
        twice: sound.voice.twice === true,
        volume: (sound.volume ?? 80) / 100
      });
      setSoundStatus(`PLAYING · ${soundName(sound, myVoiceLines)}`);
      return;
    }
    if (!sound?.audio) return;
    const url = URL.createObjectURL(sound.audio);
    const audio = new Audio(url);
    audio.volume = (sound.volume ?? 80) / 100;
    const playing = { audio, url };
    playingSounds.push(playing);
    const release = (): void => {
      const index = playingSounds.indexOf(playing);
      if (index >= 0) playingSounds.splice(index, 1);
      URL.revokeObjectURL(url);
    };
    audio.addEventListener("ended", release, { once: true });
    audio.addEventListener(
      "error",
      () => {
        release();
        setSoundStatus(`COULD NOT PLAY · ${sound.fileName}`, true);
      },
      { once: true }
    );
    void audio
      .play()
      .then(() => setSoundStatus(`PLAYING · ${sound.fileName}`))
      .catch((error: unknown) => {
        release();
        setSoundStatus(`PLAYBACK BLOCKED · ${String(error)}`, true);
      });
  }

  function stopPlayingSounds(): void {
    voicePlayer.stop();
    for (const playing of playingSounds) {
      playing.audio.pause();
      URL.revokeObjectURL(playing.url);
    }
    playingSounds.length = 0;
  }

  function stopRepeatingSound(alertId: SoundAlertId): void {
    const timer = repeatTimers.get(alertId);
    if (timer !== undefined) window.clearTimeout(timer);
    repeatTimers.delete(alertId);
    activeRepeatAlertIds.delete(alertId);
  }

  function stopAllRepeatingSounds(): void {
    for (const timer of repeatTimers.values()) window.clearTimeout(timer);
    repeatTimers.clear();
    activeRepeatAlertIds = new Set();
  }

  function scheduleSoundRepeat(alertId: SoundAlertId): void {
    const sound = savedSounds[alertId];
    if (!sound?.enabled || !hasSound(sound) || !sound.repeat || !activeRepeatAlertIds.has(alertId)) return;
    const intervalSeconds = sound.repeatIntervalSeconds ?? 5;
    const timer = window.setTimeout(() => {
      repeatTimers.delete(alertId);
      const currentSound = savedSounds[alertId];
      if (!activeRepeatAlertIds.has(alertId)) return;
      if (!currentSound?.enabled || !hasSound(currentSound) || !currentSound.repeat) {
        stopRepeatingSound(alertId);
        return;
      }
      playSound(alertId);
      scheduleSoundRepeat(alertId);
    }, intervalSeconds * 1000);
    repeatTimers.set(alertId, timer);
  }

  function updateRepeatingAlerts(
    currentValues: TelemetryValues,
    soundRules: readonly StoredSoundAlert[]
  ): void {
    const activeRules = soundRules.filter(
      (rule) =>
        rule.repeat === true &&
        rule.enabled &&
        hasSound(rule) &&
        !shieldWatch.quiet(rule) &&
        isSoundAlertConditionActive(currentValues, rule)
    );
    const activeIds = new Set(activeRules.map((rule) => rule.id));
    for (const [alertId, timer] of repeatTimers) {
      if (activeIds.has(alertId)) continue;
      window.clearTimeout(timer);
      repeatTimers.delete(alertId);
    }
    activeRepeatAlertIds = activeIds;
    for (const rule of activeRules) {
      if (repeatTimers.has(rule.id)) continue;
      playSound(rule.id);
      scheduleSoundRepeat(rule.id);
    }
  }

  function persistSoundRule(rule: StoredSoundAlert, successMessage: string): void {
    savedSounds = { ...savedSounds, [rule.id]: rule };
    void storeSound(rule)
      .then(() => setSoundStatus(successMessage))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE ALERT · ${String(error)}`, true));
  }

  function addCustomSoundRule(): void {
    const label = customRuleName.trim();
    const source = selectedRuleSource;
    if (!label || !source) return;
    const rule: StoredSoundAlert = {
      id: `custom-${crypto.randomUUID()}`,
      custom: true,
      label,
      enabled: false
    };
    if (source.kind === "event") {
      rule.sourceType = source.sourceType;
    } else {
      rule.sourceType = "field";
      rule.fieldPath = source.field.path;
      rule.valueKind = source.field.kind;
      rule.operator = customRuleOperator;
      if (source.field.kind === "number") {
        if (customRuleOperator === "below" || customRuleOperator === "above" || customRuleOperator === "equals") {
          rule.threshold = customRuleThreshold;
        }
      } else if (customRuleOperator === "equals") {
        rule.matchValue =
          source.field.kind === "boolean" ? customRuleExpectedValue === "true" : customRuleExpectedValue;
      }
    }
    persistSoundRule(rule, `ALERT ADDED · ${label}`);
  }

  function setNewRuleSource(sourceId: string): void {
    customRuleSourceId = sourceId;
    const source = alertSourceOptions.find((option) => option.id === sourceId);
    if (source?.kind !== "field") return;
    if (source.field.kind === "number") {
      customRuleOperator = telemetryUnit(source.field.path) === "%" ? "below" : "above";
      customRuleThreshold = suggestedThreshold(source.field.path);
      return;
    }
    customRuleOperator = "changes";
    const current = values[source.field.path];
    customRuleExpectedValue = typeof current === "boolean" ? String(current) : String(current ?? "");
  }

  function updateCustomRule(
    ruleId: SoundAlertId,
    patch: Partial<
      Pick<
        StoredSoundAlert,
        | "label"
        | "sourceType"
        | "fieldPath"
        | "valueKind"
        | "operator"
        | "threshold"
        | "matchValue"
        | "repeat"
        | "repeatIntervalSeconds"
      >
    >
  ): void {
    const existing = savedSounds[ruleId];
    if (!existing?.custom) return;
    const updated = { ...existing, ...patch };
    if (
      updated.repeat !== true ||
      updated.operator === "changes" ||
      (updated.sourceType !== undefined && updated.sourceType !== "field")
    ) stopRepeatingSound(ruleId);
    persistSoundRule(updated, `ALERT UPDATED · ${updated.label}`);
  }

  function updateCustomRuleSource(rule: StoredSoundAlert & { custom: true }, sourceId: string): void {
    const source = alertSourceOptions.find((option) => option.id === sourceId);
    if (!source) return;
    if (source.kind === "event") {
      updateCustomRule(rule.id, {
        label: rule.label,
        sourceType: source.sourceType,
        fieldPath: undefined,
        valueKind: undefined,
        operator: undefined,
        threshold: undefined,
        matchValue: undefined,
        repeat: false
      });
      return;
    }

    const operator: ThresholdOperator = source.field.kind === "number"
      ? telemetryUnit(source.field.path) === "%" ? "below" : "above"
      : "changes";
    updateCustomRule(rule.id, {
      label: rule.label,
      sourceType: "field",
      fieldPath: source.field.path,
      valueKind: source.field.kind,
      operator,
      threshold: source.field.kind === "number" ? suggestedThreshold(source.field.path) : undefined,
      matchValue: undefined,
      repeat: false
    });
  }

  function telemetryFieldForRule(rule: StoredSoundAlert): TelemetryField | undefined {
    return rule.fieldPath ? telemetryFields.find((field) => field.path === rule.fieldPath) : undefined;
  }

  function sourceOptionId(rule: StoredSoundAlert): string {
    return rule.sourceType && rule.sourceType !== "field"
      ? `preset:${rule.sourceType}`
      : `field:${rule.fieldPath ?? ""}`;
  }

  function setCustomRuleOperator(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const select = event.currentTarget;
    if (!(select instanceof HTMLSelectElement)) return;
    if (!isThresholdOperator(select.value)) return;
    const matchValue =
      select.value === "equals" && rule.valueKind !== "number"
        ? rule.matchValue ?? (rule.valueKind === "boolean" ? false : "")
        : rule.matchValue;
    updateCustomRule(rule.id, {
      label: rule.label,
      sourceType: rule.sourceType ?? "field",
      fieldPath: rule.fieldPath,
      valueKind: rule.valueKind,
      operator: select.value,
      threshold:
        rule.valueKind === "number" && (select.value === "below" || select.value === "above" || select.value === "equals")
          ? rule.threshold ?? (rule.fieldPath ? suggestedThreshold(rule.fieldPath) : undefined)
          : rule.threshold,
      matchValue,
      repeat: select.value === "changes" ? false : rule.repeat,
      repeatIntervalSeconds: rule.repeatIntervalSeconds
    });
  }

  function setCustomRuleRepeat(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    updateCustomRule(rule.id, {
      repeat: input.checked,
      repeatIntervalSeconds: input.checked ? rule.repeatIntervalSeconds ?? 5 : rule.repeatIntervalSeconds
    });
  }

  function setCustomRuleRepeatInterval(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const rawInterval = Number(input.value);
    if (!Number.isFinite(rawInterval)) return;
    const intervalSeconds = Math.max(1, Math.min(60, Math.round(rawInterval)));
    input.value = String(intervalSeconds);
    updateCustomRule(rule.id, { repeatIntervalSeconds: intervalSeconds });
  }

  function updateCustomRuleLabel(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const label = input.value.trim();
    if (!label) {
      input.value = rule.label ?? "Custom alert";
      return;
    }
    updateCustomRule(rule.id, {
      label,
      sourceType: rule.sourceType ?? "field",
      fieldPath: rule.fieldPath,
      valueKind: rule.valueKind,
      operator: rule.operator,
      threshold: rule.threshold,
      matchValue: rule.matchValue
    });
  }

  function updateCustomRuleThreshold(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const threshold = Number(input.value);
    if (!Number.isFinite(threshold)) return;
    updateCustomRule(rule.id, {
      label: rule.label,
      sourceType: rule.sourceType ?? "field",
      fieldPath: rule.fieldPath,
      valueKind: rule.valueKind,
      operator: rule.operator ?? "below",
      threshold,
      matchValue: rule.matchValue
    });
  }

  function updateCustomRuleMatchValue(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) && !(input instanceof HTMLSelectElement)) return;
    const valueKind = rule.valueKind ?? "string";
    const matchValue = valueKind === "boolean" ? input.value === "true" : input.value;
    updateCustomRule(rule.id, {
      label: rule.label,
      sourceType: rule.sourceType ?? "field",
      fieldPath: rule.fieldPath,
      valueKind,
      operator: rule.operator ?? "equals",
      threshold: rule.threshold,
      matchValue
    });
  }

  function removeCustomRule(ruleId: SoundAlertId): void {
    stopRepeatingSound(ruleId);
    void deleteStoredSound(ruleId)
      .then(() => {
        const next = { ...savedSounds };
        delete next[ruleId];
        savedSounds = next;
        setSoundStatus("CUSTOM ALERT REMOVED");
      })
      .catch((error: unknown) => setSoundStatus(`COULD NOT REMOVE ALERT · ${String(error)}`, true));
  }

  /** What the cockpit's dashboard cards need besides the values. */
  function cardDataNow() {
    return { live: statusTone === "good", fuelEstimate, shipImages: shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, members: socialStatus?.members ?? null };
  }

  /** Assigning an equal object would still redraw what depends on it (legacy reactivity). */
  function differs(current: unknown, next: unknown): boolean {
    return JSON.stringify(current) !== JSON.stringify(next);
  }

  function refreshTelemetryFields(currentValues: TelemetryValues, savedRules: readonly StoredSoundAlert[]): void {
    const kinds = telemetryKinds(currentValues, savedRules);
    let key = "";
    for (const [path, kind] of kinds) key += `${path}=${kind};`;
    if (key === telemetryFieldsKey) return;
    telemetryFieldsKey = key;
    telemetryFields = [...kinds.entries()]
      .map(([path, kind]) => ({ path, label: fieldLabel(path), unit: telemetryUnit(path), kind }))
      .sort((left, right) => left.label.localeCompare(right.label) || left.path.localeCompare(right.path));
  }

  function telemetryKinds(
    currentValues: TelemetryValues,
    savedRules: readonly StoredSoundAlert[]
  ): Map<string, TelemetryValueKind> {
    const kinds = new Map<string, TelemetryValueKind>();
    for (const path of KNOWN_NUMERIC_FIELDS) kinds.set(path, "number");
    for (const path of KNOWN_BOOLEAN_FIELDS) kinds.set(path, "boolean");
    for (const path of KNOWN_ENUM_FIELDS) kinds.set(path, "string");
    for (const path of KNOWN_STRING_FIELDS) kinds.set(path, "string");
    for (const [path, value] of Object.entries(currentValues)) {
      if (value !== null) {
        kinds.set(path, typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "string");
      }
    }
    for (const rule of savedRules) {
      if (rule.fieldPath && !kinds.has(rule.fieldPath)) {
        const kind = rule.valueKind ?? (rule.operator === "below" || rule.operator === "above" ? "number" : "string");
        kinds.set(rule.fieldPath, kind);
      }
    }

    return kinds;
  }

  // `currentValues` is passed so the labels follow the stream while the ALERTS tab is shown.
  function getAlertSourceGroups(fields: TelemetryField[], currentValues: TelemetryValues): SearchGroup[] {
    void currentValues;
    return [
      ...groupFields(fields).map((group) => ({
        label: group.label,
        options: group.fields.map((field) => ({ value: `field:${field.path}`, label: fieldOptionLabel(field), search: field.path }))
      })),
      { label: "Game events", options: EVENT_ALERT_SOURCES.map((source) => ({ value: source.id, label: source.label })) }
    ];
  }

  function getAlertSourceOptions(fields: TelemetryField[]): AlertSourceOption[] {
    const fieldOptions: AlertSourceOption[] = fields.map((field) => ({
      id: `field:${field.path}`,
      label: `${field.label}${field.unit ? ` (${field.unit})` : ""} · ${field.path}`,
      kind: "field",
      field
    }));
    const eventOptions: AlertSourceOption[] = EVENT_ALERT_SOURCES.map((source) => ({
      ...source,
      kind: "event"
    }));
    return [...fieldOptions, ...eventOptions];
  }

  function isThresholdOperator(value: string): value is ThresholdOperator {
    return value === "below" || value === "above" || value === "changes" || value === "equals";
  }

  function telemetryUnit(path: string): string {
    if (path === "vehicle.state.flight.instruments.g_meter.current" || path === "vehicle.state.flight.instruments.g_meter.max") return "G";
    if (path.includes("altitude")) return "m";
    if (path === "vehicle.state.shields.level" || path === "vehicle.state.health" || path === "actor.vitals.health.current") return "%";
    return "";
  }

  /** A number the game really reported: not its "no value" float (about 3.4e38, sent in space). */
  function reported(raw: Scalar | undefined): number | null {
    return typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) < 1e30 ? raw : null;
  }

  function thresholdBounds(path: string): { min: number; max: number; step: number } {
    const unit = telemetryUnit(path);
    if (unit === "%") return { min: 0, max: 100, step: 1 };
    if (unit === "G") return { min: 0, max: 100, step: 0.1 };
    if (unit === "m") return { min: -100000, max: 100000, step: 1 };
    const current = reported(values[path]);
    const scale = Math.max(100, current !== null ? Math.ceil(Math.abs(current) * 2) : 1000);
    return { min: -scale, max: scale, step: 0.1 };
  }

  function suggestedThreshold(path: string): number {
    const unit = telemetryUnit(path);
    if (unit === "%") return 25;
    if (unit === "G") return 1;
    if (unit === "m") return 100;
    return reported(values[path]) ?? 0;
  }

  function fieldOptionLabel(field: TelemetryField): string {
    const current = values[field.path];
    const suffix = current === undefined || current === null ? "" : ` — ${fieldValueLabel(field.path)}`;
    return `${field.label}${field.unit ? ` (${field.unit})` : ""}${suffix}`;
  }

  function sourceHint(sourceId: string, currentValues: TelemetryValues): string {
    if (sourceId.startsWith("preset:")) return "GAME EVENT · plays once each time it happens";
    const path = sourceId.slice("field:".length);
    const current = currentValues[path];
    return `${path} · NOW ${current === undefined || current === null ? "WAITING FOR DATA" : fieldValueLabel(path)}`;
  }

  function fieldValueLabel(path: string): string {
    const value = values[path];
    if (value === undefined || value === null) return "WAITING FOR DATA";
    if (typeof value !== "number") return formatValue(value);
    if (reported(value) === null) return "NO VALUE";
    const unit = telemetryUnit(path);
    const displayedValue = displayThresholdValue(path, value);
    return `${formatMetric(displayedValue ?? value)}${unit ? ` ${unit}` : ""}`;
  }

  function describeCustomRule(rule: StoredSoundAlert): string {
    if (rule.sourceType && rule.sourceType !== "field") {
      return EVENT_ALERT_SOURCES.find((source) => source.sourceType === rule.sourceType)?.label ?? rule.sourceType;
    }
    const path = rule.fieldPath ?? "";
    const operator = rule.operator ?? "changes";
    if (operator === "changes") return `${fieldLabel(path)} · ANY CHANGE`;
    if (operator === "equals") {
      const expected = typeof rule.threshold === "number" ? rule.threshold : rule.matchValue;
      return `${fieldLabel(path)} · EQUALS ${String(expected ?? "")}${telemetryUnit(path)}`;
    }
    return `${fieldLabel(path)} · ${operator.toUpperCase()} ${formatMetric(rule.threshold ?? 0)}${telemetryUnit(path)}`;
  }

  function displayThresholdValue(path: string, value: number | null): number | null {
    if (value === null) return null;
    if (path === "vehicle.state.shields.level" || path === "vehicle.state.health") {
      return Math.max(0, Math.min(100, Math.abs(value) <= 1 ? value * 100 : value));
    }
    if (path === "actor.vitals.health.current") {
      const maximum = values["actor.vitals.health.max"];
      if (typeof maximum === "number" && maximum > 0) {
        return Math.max(0, Math.min(100, (value / maximum) * 100));
      }
    }
    return value;
  }

  function isTelemetryValues(value: unknown): value is TelemetryValues {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    return Object.values(value).every(
      (item) => item === null || typeof item === "string" || typeof item === "number" || typeof item === "boolean"
    );
  }

  function send(command: string, extra: Record<string, unknown> = {}): void {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      notice = "LOCAL SERVER NOT CONNECTED";
      return;
    }
    socket.send(JSON.stringify({ command, ...extra }));
  }

  /** The saved layout of a view and the player's own preset; null for the one never saved. */
  async function fetchLayout(view: DashboardView): Promise<{ saved: Layout | null; mine: Layout | null }> {
    const response = await fetch(`/api/grid?view=${view}`);
    if (!response.ok) throw new Error(await responseErrorMessage(response));
    const data = (await response.json()) as { mine?: unknown };
    const allowed = cardsFor(view);
    const read = (raw: unknown): Layout | null => {
      const layout = (raw ?? {}) as { grid?: unknown; fit?: unknown };
      if (!Array.isArray(layout.grid)) return null;
      const items = layout.grid.filter(isGridItem).filter((item) => allowed.includes(item.id));
      return { grid: items.map((item) => cleanCard(clampItem(item, CARD_CATALOG))), fit: layout.fit === true };
    };
    return { saved: read(data), mine: read(data.mine) };
  }

  /** Both views; each fills its own slot, and `grid` follows the view shown. */
  async function loadGrid(): Promise<void> {
    try {
      const [ship, foot] = await Promise.all([fetchLayout("ship"), fetchLayout("foot")]);
      layouts = {
        ship: ship.saved ?? (await loadLegacyLayout()) ?? presetLayout("ship"),
        foot: foot.saved ?? presetLayout("foot")
      };
      mine = { ship: ship.mine, foot: foot.mine };
      undo = { ship: [], foot: [] };
      ({ grid, fit } = layouts[dashboardView]);
      if (ship.saved || foot.saved) notice = "LAYOUT LOADED";
    } catch (error) {
      notice = `DEFAULT LAYOUT · ${String(error)}`;
    }
  }

  /** Older versions saved only the SHIP card order; turn it into grid positions. */
  async function loadLegacyLayout(): Promise<Layout | null> {
    const response = await fetch("/api/layout");
    if (!response.ok) return null;
    const data = (await response.json()) as { layout?: unknown };
    if (!Array.isArray(data.layout)) return null;
    const order = data.layout.filter((card): card is string => typeof card === "string" && card in CARD_CATALOG);
    const isDefaultOrder =
      order.length === CLASSIC_GRID.length && order.every((card, index) => card === CLASSIC_GRID[index].id);
    return isDefaultOrder ? null : { grid: gridFromOrder(order, CLASSIC_GRID, CARD_CATALOG), fit: false };
  }

  /** Saves the shown view (the view is read now, so a later switch cannot redirect it). */
  async function saveGrid(asMine = false, done = "LAYOUT SAVED"): Promise<void> {
    const view = dashboardView;
    const layout = { grid, fit };
    if (asMine) mine = { ...mine, [view]: layout };
    else layouts = { ...layouts, [view]: layout };
    try {
      const response = await fetch(`/api/grid?view=${view}${asMine ? "&mine=1" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify(layout)
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      notice = asMine ? "SAVED AS MINE" : done;
    } catch (error) {
      notice = `SAVE ERROR · ${String(error)}`;
    }
  }

  /** Every change of the player goes through here: UNDO brings the layout before it back. */
  function changeLayout(next: Partial<Layout>, done?: string): void {
    const before = { grid, fit };
    const after = { ...before, ...next };
    if (sameLayout(before, after)) return;
    undo = { ...undo, [dashboardView]: [...undo[dashboardView], before].slice(-UNDO_STEPS) };
    ({ grid, fit } = after);
    void saveGrid(false, done);
  }

  function undoLayout(): void {
    const steps = undo[dashboardView];
    const last = steps.at(-1);
    if (!last) return;
    cancelGridInteraction();
    undo = { ...undo, [dashboardView]: steps.slice(0, -1) };
    ({ grid, fit } = last);
    void saveGrid();
  }

  async function postLayoutFile(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(await responseErrorMessage(response));
    return (await response.json()) as Record<string, unknown>;
  }

  /** The view shown, in a file to share. */
  async function exportLayout(): Promise<void> {
    try {
      const { file } = await postLayoutFile(`/api/grid/export?view=${dashboardView}`, { grid, fit });
      layoutExported = true;
      notice = `EXPORTED TO ${String(file)}`;
    } catch (error) {
      notice = `EXPORT ERROR · ${String(error)}`;
    }
  }

  async function showLayoutFile(): Promise<void> {
    try {
      await postLayoutFile("/api/grid/show", {});
    } catch (error) {
      notice = String(error);
    }
  }

  /** Replaces the cards of the view shown; UNDO brings them back. */
  async function importLayout(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_LAYOUT_BYTES) {
      notice = "THIS FILE IS NOT A DASHBOARD LAYOUT";
      return;
    }
    try {
      const read = readLayoutFile(await file.text(), dashboardView);
      if ("error" in read) {
        notice = read.error;
      } else if (sameLayout({ grid, fit }, read.layout)) {
        notice = "THIS LAYOUT IS ALREADY SHOWN";
      } else {
        cancelGridInteraction();
        changeLayout(read.layout, "LAYOUT IMPORTED · UNDO BRINGS YOURS BACK");
      }
    } catch (error) {
      notice = `IMPORT ERROR · ${String(error)}`;
    }
  }

  function choosePreset(name: string): void {
    const own = mine[dashboardView];
    if (name !== "MINE") changeLayout(presetLayout(dashboardView, name));
    else if (own) changeLayout(own);
  }

  function shape(item: GridItem, change: { look?: string | null; title?: boolean }): void {
    changeLayout({ grid: grid.map((other) => (other.id === item.id ? shapeCard(other, change) : other)) });
  }

  function usualSize(item: GridItem): void {
    changeLayout({ grid: placeItem(grid, { ...item, ...pick(addedSize(item.id, dashboardView)) }, CARD_CATALOG) });
  }

  const pick = ({ w, h }: { w: number; h: number }) => ({ w, h });

  /** The options open under their button, inside the window. The browser closes them (Esc, a click elsewhere). */
  function placeOptions(event: ToggleEvent): void {
    const menu = event.currentTarget;
    if (event.newState !== "open" || !(menu instanceof HTMLElement)) return;
    const button = document.querySelector(`[popovertarget="${menu.id}"]`)?.getBoundingClientRect();
    if (!button) return;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 268, button.right - 260))}px`;
    menu.style.top = `${Math.max(8, Math.min(window.innerHeight - 190, button.bottom + 5))}px`;
  }

  /** Shows SHIP or ON FOOT. Never while editing: a drag or an unsaved change stays on its view. */
  function setDashboardView(view: DashboardView): void {
    if (view === dashboardView || editLayout || gridInteraction !== null) return;
    viewEnter = DASHBOARD_VIEWS.indexOf(view) > DASHBOARD_VIEWS.indexOf(dashboardView) ? "next" : "previous";
    layouts = { ...layouts, [dashboardView]: { grid, fit } };
    dashboardView = view;
    ({ grid, fit } = layouts[view]);
    showAddMenu = false;
  }

  function followLocomotion(target: DashboardView | null, auto: boolean, editing: boolean): void {
    if (target && target !== seenLocomotionView) {
      seenLocomotionView = target;
      pendingAutoView = auto ? target : null;
    }
    if (!auto) pendingAutoView = null;
    // Held back while EDIT LAYOUT is on, then applied when it ends.
    if (pendingAutoView && !editing) {
      const next = pendingAutoView;
      pendingAutoView = null;
      setDashboardView(next);
    }
  }

  async function setAutoSwitch(enabled: boolean): Promise<void> {
    dashboardAutoSwitch = enabled;
    // Turned on: follow what the player is doing right now.
    if (enabled) seenLocomotionView = null;
    try {
      const response = await fetch("/api/dashboard-views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSwitch: enabled })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      dashboardAutoSwitch = !enabled;
      notice = `AUTO · ${String(error instanceof Error ? error.message : error)}`;
    }
  }

  let cockpitAutoSaving = 0;
  async function setCockpitAutoSwitch(enabled: boolean): Promise<void> {
    cockpitAutoSwitch = enabled;
    cockpitAutoSaving += 1;
    try {
      const response = await fetch("/api/cockpit-auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSwitch: enabled })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (error) {
      cockpitAutoSwitch = !enabled;
      notice = `AUTO · ${String(error instanceof Error ? error.message : error)}`;
    } finally {
      cockpitAutoSaving -= 1;
    }
  }

  // A finger swiped sideways over the dashboard: the other view, like the cockpit's pages.
  // Touch events, not pointer events: they still report where the finger ends after the
  // browser starts scrolling (a pointer gets cancelled then, inside any scrolling card).
  function startSwipe(event: TouchEvent): void {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    swipeStart = touch && !editLayout ? { id: touch.identifier, x: touch.clientX, y: touch.clientY } : null;
  }

  function endSwipe(event: TouchEvent): void {
    const start = swipeStart;
    swipeStart = null;
    const touch = start ? [...event.changedTouches].find((item) => item.identifier === start.id) : undefined;
    if (!start || !touch) return;
    const next = stepView(dashboardView, swipeStep(touch.clientX - start.x, touch.clientY - start.y));
    if (next) setDashboardView(next);
  }

  function watchConnection(good: boolean, waitsForConnect: boolean): void {
    window.clearTimeout(offlineTimer);
    if (good) offline = false;
    else offlineTimer = window.setTimeout(() => (offline = true), offlineDelay(waitsForConnect));
  }

  function openSettings(section: SettingsSectionId | null = null): void {
    settingsSection = section ?? (logActive ? "help" : null);
    showSettings = true;
  }

  function toggleEditLayout(): void {
    editLayout = !editLayout;
    showAddMenu = false;
    cancelGridInteraction();
  }

  function connectTelemetry(): void {
    send("connect", { address });
  }

  /** SKIP or START closes WELCOME for good (show=false); SETTINGS opens it again (show=true). */
  async function setWelcome(show: boolean): Promise<void> {
    welcome = show;
    welcomeSaving += 1;
    try {
      const response = await fetch("/api/welcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !show })
      });
      if (!response.ok) console.warn(`Could not save the welcome screen setting (HTTP ${response.status}).`);
    } catch (problem) {
      console.warn("Could not save the welcome screen setting.", problem);
    } finally {
      welcomeSaving -= 1;
    }
  }

  async function saveChoice(path: string, body: unknown): Promise<void> {
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      console.warn(`Could not save a setting (${path}).`, problem);
    }
  }

  async function setTips(next: TipId[]): Promise<void> {
    tips = next;
    tipsSaving += 1;
    await saveChoice("/api/tips", { tips: next });
    tipsSaving -= 1;
  }

  async function setSessionEnd(enabled: boolean): Promise<void> {
    sessionEndEnabled = enabled;
    sessionEndSaving += 1;
    await saveChoice("/api/session-end", { enabled });
    sessionEndSaving -= 1;
  }

  /** A mission just accepted can give a wanted blueprint, or one was received: say it, on the PC's main window only. */
  function followWanted(): void {
    const found = wantedNews(missions, wantedChecked, Date.now());
    const active = new Set(missions.gameClosed ? [] : missions.missions.filter((mission) => mission.state === "active").map((mission) => mission.id));
    const kept = wantedStrips.filter((strip) => strip.received || active.has(strip.id));
    if (found.length || kept.length < wantedStrips.length) wantedStrips = [...kept, ...found];
    // The game says itself that a blueprint came.
    if (wantedSound && found.some((strip) => !strip.received)) playWantedChime();
  }

  function playWantedChime(): void {
    voicePlayer.play({ key: "wanted-blueprint", url: null, level: "info", style: "plain", twice: true, volume: 0.8 });
  }

  /** Turned on, it is heard once. */
  async function setWantedSound(enabled: boolean): Promise<void> {
    wantedSound = enabled;
    if (enabled) playWantedChime();
    wantedSoundSaving += 1;
    await saveChoice("/api/wanted-sound", { enabled });
    wantedSoundSaving -= 1;
  }

  function seeWanted(id: string): void {
    wantedStrips = wantedStrips.filter((strip) => strip.id !== id);
    logbookPage = "blueprints";
    activeTab = "logbook";
  }

  /** CLOSE: these recaps are not shown again unasked. */
  async function closeNews(): Promise<void> {
    news = [];
    try {
      const response = await fetch("/api/whats-new", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seen: RECAPS[0].version })
      });
      if (!response.ok) console.warn(`Could not save that WHAT'S NEW was seen (HTTP ${response.status}).`);
    } catch (problem) {
      console.warn("Could not save that WHAT'S NEW was seen.", problem);
    }
  }

  function disconnectTelemetry(): void {
    send("disconnect");
  }

  function toggleLog(): void {
    send(logActive ? "stop_log" : "start_log");
  }

  function addCard(card: string): void {
    if (!CARD_CATALOG[card] || !cardsFor(dashboardView).includes(card) || grid.some((item) => item.id === card)) return;
    const { w, h } = addedSize(card, dashboardView);
    changeLayout({ grid: [...grid, findFreeSpot(grid, card, w, h)] });
    showAddMenu = false;
    // Often under the others: the player must see where it went.
    void tick().then(() => {
      const added = document.getElementById(`card-${card}`);
      added?.scrollIntoView({ block: "center" });
      added?.querySelector<HTMLElement>(".drag-grip")?.focus({ preventScroll: true });
    });
  }

  function removeCard(card: string): void {
    changeLayout({ grid: grid.filter((item) => item.id !== card) });
  }

  function openDashboardFull() {
    editLayout = false;
    showAddMenu = false;
    cancelGridInteraction();
    dashboardFull = true;
    leaveDashboardFull = openFullView(closeDashboardFull);
  }

  function closeDashboardFull() {
    dashboardFull = false;
    const leave = leaveDashboardFull;
    leaveDashboardFull = null;
    leave?.();
  }

  // Leaving the dashboard tab (or losing it to its own window) leaves the full screen too.
  $: if (dashboardFull && (activeTab !== "dashboard" || shownTabDetached)) closeDashboardFull();

  /** ANIMATIONS: the order the cards power up in, top left first. */
  $: powerOrder = new Map([...shownGrid].sort((a, b) => a.y - b.y || a.x - b.x).map((item, index) => [item.id, index]));

  function cardStyle(item: GridItem): string {
    return `grid-column:${item.x + 1} / span ${item.w};grid-row:${item.y + 1} / span ${item.h}`;
  }

  function startGridInteraction(event: PointerEvent, item: GridItem, kind: GridInteraction["kind"]): void {
    if (!editLayout || event.button !== 0 || !gridElement) return;
    const target = event.target;
    if (kind === "move" && target instanceof Element && target.closest("button:not(.drag-grip)")) return;
    event.preventDefault();
    // FIT TO WINDOW: the rows are as tall as the window made them.
    const rowHeight = fitted ? parseFloat(getComputedStyle(gridElement).gridTemplateRows) || GRID_ROW_HEIGHT : GRID_ROW_HEIGHT;
    dragRowHeight = rowHeight;
    const columnWidth = (gridElement.clientWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
    gridInteraction = {
      kind,
      id: item.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      start: { ...item },
      original: grid.map((entry) => ({ ...entry })),
      columnStep: Math.max(1, columnWidth + GRID_GAP),
      rowStep: rowHeight + GRID_GAP
    };
    previewGrid = gridInteraction.original;
    if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateGridInteraction(event: PointerEvent): void {
    const active = gridInteraction;
    if (!active || active.pointerId !== event.pointerId) return;
    const columns = Math.round((event.clientX - active.startX) / active.columnStep);
    const rows = Math.round((event.clientY - active.startY) / active.rowStep);
    const moved =
      active.kind === "move"
        ? { ...active.start, x: active.start.x + columns, y: active.start.y + rows }
        : { ...active.start, w: active.start.w + columns, h: active.start.h + rows };
    previewGrid = placeItem(active.original, moved, CARD_CATALOG);
  }

  function finishGridInteraction(event: PointerEvent): void {
    const active = gridInteraction;
    if (!active || active.pointerId !== event.pointerId) return;
    const next = previewGrid;
    cancelGridInteraction();
    if (next) changeLayout({ grid: next });
  }

  function cancelGridInteraction(): void {
    gridInteraction = null;
    previewGrid = null;
    dragRowHeight = null;
  }

  /** Keyboard editing: arrows move the card, Shift+arrows resize it. */
  function moveCardWithKeyboard(event: KeyboardEvent, item: GridItem): void {
    if (!editLayout || event.target !== event.currentTarget) return;
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const [dx, dy] = delta;
    const moved = event.shiftKey
      ? { ...item, w: item.w + dx, h: item.h + dy }
      : { ...item, x: item.x + dx, y: item.y + dy };
    changeLayout({ grid: placeItem(grid, moved, CARD_CATALOG) });
  }

  function cardValues(card: string, currentValues: TelemetryValues): [string, Scalar][] {
    return Object.entries(currentValues)
      .filter(([path]) => cardForPath(path) === card && !isDrawnInVisual(card, path))
      .sort(([left], [right]) => left.localeCompare(right));
  }

  function isDrawnInVisual(card: string, path: string): boolean {
    if (card === "ship") {
      return [
        "vehicle.state.class_name",
        "vehicle.state.name",
        "vehicle.state.manufacturer",
        "vehicle.state.type",
        "vehicle.state.health",
        "vehicle.state.lights_enabled"
      ].includes(path);
    }
    if (card === "flight") {
      return [
        "vehicle.state.flight.instruments.speed",
        "vehicle.state.flight.instruments.altitude",
        "vehicle.state.flight.instruments.g_meter.current",
        "vehicle.state.flight.instruments.vertical_speed_indicator",
        "vehicle.state.flight.instruments.heading",
        "vehicle.state.flight.instruments.boost.reserves"
      ].includes(path);
    }
    if (card === "power") {
      return path.startsWith("vehicle.state.power.") || path.startsWith("vehicle.state.annunciators.");
    }
    if (card === "shields") return path.startsWith("vehicle.state.shields.level") || path.startsWith("vehicle.state.shields.faces.");
    if (card === "landing_gear") return path.endsWith(".gear") || path.endsWith(".vtol") || path.endsWith(".is_landed");
    if (card === "fuel") return FUEL_METERS.some((meter) => meter.path === path);
    if (card === "vitals") return /^actor\.vitals\.(health|oxygen|hunger|thirst)\.(current|max)$/.test(path);
    if (card === "events") return path.startsWith("events.events.");
    if (card === "other") return SHOWN_PATHS.includes(path);
    return false;
  }

  function cardForPath(path: string): string {
    if (path.startsWith("vehicle.state.flight.instruments")) return "flight";
    if (path.startsWith("vehicle.state.flight.state")) return "landing_gear";
    if (path.startsWith("vehicle.state.flight.settings")) return "flight_settings";
    if (path.startsWith("vehicle.state.shields")) return "shields";
    if (path.startsWith("vehicle.state.power") || path.startsWith("vehicle.state.annunciators") || path.startsWith("vehicle.state.doors")) return "power";
    if (path.startsWith("vehicle.state")) return "ship";
    if (path.startsWith("weapons")) return "weapons";
    if (path.startsWith("actor.vitals") || path.startsWith("actor.state")) return "vitals";
    if (path.startsWith("actor.environment")) return "environment";
    if (path.startsWith("events")) return "events";
    if (path.startsWith("force_feedback")) return "force_feedback";
    if (path.startsWith("turret")) return "turret";
    return "other";
  }

  function fieldLabel(path: string): string {
    const parts = path.split(".");
    const leaf = parts.at(-1) ?? path;
    const indicator = SYSTEM_INDICATORS.find((item) => item.path === path);
    if (indicator) return `${INDICATOR_NAMES[indicator.code] ?? indicator.label} indicator (${indicator.code})`;
    if (path.startsWith("vehicle.state.shields.faces.")) return `Shield face ${Number(leaf) + 1}`;
    if (path === "vehicle.state.shields.level") return "Shield level";
    if (PATH_LABELS[path]) return PATH_LABELS[path];
    if (path.startsWith("force_feedback.") && parts.length === 4) {
      const kind = parts[1] === "angular" ? "Rotation" : "Translation";
      return `${kind} ${parts[2].toUpperCase()} · ${FIELD_LABELS[leaf] ?? leaf}`;
    }
    if (path.startsWith("vehicle.state.flight.instruments.boost.")) {
      return `Boost · ${(FIELD_LABELS[leaf] ?? leaf.replaceAll("_", " ")).toLowerCase()}`;
    }
    const label = FIELD_LABELS[leaf] ?? leaf.replaceAll("_", " ");
    if (path.startsWith("weapons.weapons.")) return `Weapon ${Number(parts[2]) + 1} · ${label}`;
    if (path.startsWith("weapons.countermeasures.")) return `Countermeasure ${Number(parts[2]) + 1} · ${label}`;
    if (path.startsWith("events.events.")) return `Event ${Number(parts[2]) + 1} · ${label}`;
    if (parts.length > 1 && ["current", "max", "enabled", "active", "resistance", "damping"].includes(leaf)) {
      return `${FIELD_LABELS[parts.at(-2) ?? ""] ?? parts.at(-2)} · ${label}`;
    }
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function formatMetric(value: number): string {
    const rounded = Math.abs(value) < 0.005 ? 0 : value;
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(rounded);
  }

  function value(path: string, currentValues: TelemetryValues): Scalar | undefined {
    return currentValues[path];
  }
</script>

<svelte:head>
  <meta name="description" content="Local Star Citizen telemetry dashboard." />
</svelte:head>

<svelte:window
  onfocus={() => {
    if (alertsShown && usesSounds) void refreshMyVoiceLines();
  }}
  onkeydown={(event) => {
    onWindowFullscreenKey(event);
    if (event.key === "Escape") {
      if (dashboardFull) closeDashboardFull();
      showAddMenu = false;
      cancelGridInteraction();
    }
  }}
  onpointermove={updateGridInteraction}
  onpointerup={finishGridInteraction}
  onpointercancel={cancelGridInteraction}
  onpointerdown={(event) => {
    if (showAddMenu && !(event.target instanceof Element && event.target.closest(".add-wrap"))) showAddMenu = false;
  }}
/>

{#if showPhonePanel && clientMode === "pc"}
  <PhoneAccessPanel revision={phoneAccessRevision} onclose={() => (showPhonePanel = false)} />
{/if}

{#if showSettings && clientMode === "pc"}
  <SettingsPanel
    startSection={settingsSection}
    connection={connectionFields}
    {appThemeId}
    onapptheme={(id) => void setAppTheme(id)}
    shipImages={shipImagesEnabled}
    onshipimages={(enabled) => void setShipImages(enabled)}
    {update}
    {telemetrySchema}
    {streamDeck}
    {updateBlocked}
    {updateInstalling}
    {updateError}
    onupdates={(enabled) => void setUpdates(enabled)}
    oncheckupdates={() => void checkUpdates()}
    oninstallupdate={() => void installUpdate()}
    {logActive}
    {logStatus}
    logAvailable={socketConnected}
    ontogglelog={toggleLog}
    onwelcome={() => { showSettings = false; void setWelcome(true); }}
    onnews={() => { showSettings = false; news = RECAPS.slice(0, 1); }}
    {textSizeId}
    ontextsize={(id) => void setTextSize(id)}
    onmapstyle={(id) => void setMapStyle(id)}
    sessionEnd={sessionEndEnabled}
    onsessionend={(enabled) => void setSessionEnd(enabled)}
    ontips={() => void setTips([...TIP_IDS])}
    onfeedback={() => { showSettings = false; showFeedback = true; }}
    animations={animationsEnabled}
    onanimations={(enabled) => void setAnimations(enabled)}
    onclose={() => (showSettings = false)}
  />
{/if}

{#if showFeedback && clientMode === "pc"}
  <FeedbackPanel onclose={() => (showFeedback = false)} />
{/if}

{#if welcome && clientMode === "pc" && !detachedView && !showPhonePanel && !showSettings && !showFeedback}
  <WelcomeScreen
    {statusTone}
    {statusText}
    {frameCount}
    {connectionActive}
    {waitingForGame}
    phonesPaired={phoneAccess.paired}
    onconnect={connectTelemetry}
    onphone={() => (showPhonePanel = true)}
    onclose={() => void setWelcome(false)}
  />
{:else if news.length > 0 && clientMode === "pc" && !detachedView && !showPhonePanel && !showSettings && !showFeedback}
  <WhatsNewScreen recaps={news} cockpitBusy={cockpitDirty} onclose={() => void closeNews()} />
{/if}

{#if sessionEndShown && clientMode === "pc" && !detachedView}
  <SessionEndCard onlogbook={() => { sessionEndShown = false; activeTab = "logbook"; }} onclose={() => (sessionEndShown = false)} />
{/if}

{#snippet viewSwitch()}
  <div class="view-switch" role="group" aria-label="Dashboard view">
    {#each DASHBOARD_VIEWS as view (view)}
      <button
        class:active={view === dashboardView}
        aria-pressed={view === dashboardView}
        disabled={editLayout && view !== dashboardView}
        title={editLayout ? "Finish editing first" : view === "foot" ? "Only what matters on foot · swipe on a touch screen" : "Every ship card · swipe on a touch screen"}
        onclick={() => setDashboardView(view)}
      >{VIEW_NAMES[view]}</button>
    {/each}
  </div>
{/snippet}

{#snippet emblem()}
  <svg class="brand-mark" viewBox="0 0 36 36" role="img" aria-label="Citizen Telemetry emblem">
    <path d="M18 2 32 10v16L18 34 4 26V10Z" />
    <path d="m18 7 7 12-7 10-7-10Z" />
    <path d="M18 7v22M11 19h14" />
  </svg>
{/snippet}

<!-- Under the bar when there is no telemetry, and in SETTINGS → TELEMETRY. -->
{#snippet connectionFields()}
  <div class="connection-fields">
    <label>ADDRESS
      <input
        bind:value={address}
        disabled={connectionActive}
        spellcheck="false"
        onkeydown={(event) => {
          if (event.key === "Enter" && socketConnected && !connectionActive) connectTelemetry();
        }}
      />
    </label>
    {#if connectionActive}
      <button class="button" onclick={disconnectTelemetry} disabled={!socketConnected}>DISCONNECT</button>
    {:else}
      <button class="button accent-button" onclick={connectTelemetry} disabled={!socketConnected}>CONNECT</button>
      {#if waitingForGame}
        <button class="button" title="Until you press CONNECT or restart the app" onclick={disconnectTelemetry} disabled={!socketConnected}>STOP WAITING</button>
      {/if}
    {/if}
  </div>
{/snippet}

{#snippet tabMark(tab: Tab)}
  {#if tab === "alerts" && enabledSoundCount > 0}<span class="tab-count" title="Alerts turned on">{enabledSoundCount}</span>{/if}
  {#if tab === "huds" && hudWindows.open.length}<span class="tab-count" title="HUDs over the game">{hudWindows.open.length}</span>{/if}
  {#if tab === "logbook" && logbookStatus?.importing}<span class="tab-count" title="Reading past sessions">…</span>{/if}
  {#if tab === "logbook" && scmdb?.enabled}<span class={`scmdb-mark ${scmdb.status}`} title={`SCMDB: ${SCMDB_LABELS[scmdb.status].toLowerCase()}`}></span>{/if}
  {#if tab === "social" && socialStatus?.members}<span class="tab-count" title="In your party">{socialStatus.members}</span>{/if}
  {#if detachedTabs.includes(tab)}<b class="detached-mark" title="Open in its own window">⧉</b>{/if}
{/snippet}

{#snippet liveStatus()}
  <span class="status-dot"></span><span class="status-words">{statusChip(statusText)}</span>
{/snippet}

<!-- The PC's one bar: the tabs (or the name of a detached tab), then the state and the buttons. -->
{#snippet topBar()}
  <header class="top-bar">
    {@render emblem()}
    {#if detachedView}
      <h1>{TAB_NAMES[detachedView]}</h1>
    {:else}
      <div class="top-tabs" role="tablist" aria-label="Sections">
        {#each TABS as tab (tab)}
          <button
            id={`${tab}-tab`}
            class:active={activeTab === tab}
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={`${tab}-panel`}
            onclick={() => (activeTab = tab)}
          >{TAB_NAMES[tab]}{@render tabMark(tab)}</button>
        {/each}
      </div>
      {#if windowsAvailable && !shownTabDetached}
        <button
          class="button icon-only"
          disabled={activeTabDirty}
          aria-label={`Open ${TAB_NAMES[activeTab]} in its own window`}
          title={activeTabDirty ? "Save or finish editing first" : `Open ${TAB_NAMES[activeTab]} in its own window, then place it on any screen`}
          onclick={() => openTabWindow(activeTab)}
        >⧉</button>
      {/if}
    {/if}
    <span class="bar-space"></span>
    {#if gameChip}<div class="game-status" title="What the game says it is doing">{gameChip}</div>{/if}
    {#if detachedView}
      <div class="live-status" class:good={statusTone === "good"} title={statusText}>{@render liveStatus()}</div>
    {:else}
      <button class="live-status" class:good={statusTone === "good"} title={`${statusText} · click for the connection settings`} onclick={() => openSettings("telemetry")}>{@render liveStatus()}</button>
    {/if}
    {#if activeTab === "dashboard" && !shownTabDetached}
      {@render viewSwitch()}
      {#if !editLayout}
        <button
          class="button auto-button"
          class:on={dashboardAutoSwitch}
          aria-pressed={dashboardAutoSwitch}
          title="Show ON FOOT when you leave your seat and SHIP when you sit down"
          onclick={() => void setAutoSwitch(!dashboardAutoSwitch)}
        >AUTO</button>
      {/if}
      <button
        class="button"
        class:accent-button={!editLayout}
        class:edit-done={editLayout}
        aria-pressed={editLayout}
        title={editLayout ? "Finish editing" : "Edit layout: move, resize, add and remove cards"}
        onclick={toggleEditLayout}
      >{#if editLayout}✓ DONE{:else}✎<span class="wide-only">&nbsp;EDIT LAYOUT</span>{/if}</button>
      {#if !editLayout && !windowFullscreen}
        <button class="button" onclick={openDashboardFull} disabled={shownGrid.length === 0} aria-label="Full screen" title="The dashboard alone on the whole screen; Esc leaves (F11: the whole app)">⛶<span class="wide-only">&nbsp;FULL SCREEN</span></button>
      {/if}
    {/if}
    <!-- The COCKPIT has its own FULL SCREEN, beside EDIT PANELS: only its page. F11 still does the whole app. -->
    {#if windowsAvailable && (windowFullscreen || (activeTab !== "dashboard" && !cockpitShown) || shownTabDetached)}
      <button
        class="button"
        class:accent-button={windowFullscreen}
        aria-label={windowFullscreen ? "Exit full screen" : "Full screen"}
        title={windowFullscreen ? "Back to a normal window (F11 or Esc)" : "The whole app fills the screen (F11)"}
        onclick={() => void setWindowFullscreen(!windowFullscreen)}
      >{windowFullscreen ? "✕" : "⛶"}<span class="wide-only">&nbsp;{windowFullscreen ? "EXIT " : ""}FULL SCREEN</span></button>
    {/if}
    {#if !detachedView}
      <button
        class="button phone-button"
        class:active={phoneAccess.listening}
        title={phoneAccess.listening ? `Phone access is on${phoneAccess.phones ? ` · ${phoneAccess.phones} connected` : ""}` : "Use a phone on the same Wi-Fi as a second screen"}
        onclick={() => (showPhonePanel = true)}
      >PHONE{phoneAccess.listening ? ` · ${phoneAccess.phones || "ON"}` : ""}</button>
      <button
        class="button"
        aria-label="Feedback"
        title="Report a bug or share an idea, without an account"
        onclick={() => (showFeedback = true)}
      >✉<span class="wide-only">&nbsp;FEEDBACK</span></button>
      <button
        class="button"
        class:active={logActive}
        aria-label="Settings"
        title={logActive ? "Recording telemetry: stop it in SETTINGS → HELP" : "Settings: theme, connection, ship pictures, game data, updates and bug reports"}
        onclick={() => openSettings()}
      >⚙<span class="wide-only">&nbsp;SETTINGS</span>{logActive ? " · REC" : ""}</button>
    {/if}
  </header>
{/snippet}

<main class="app-shell" class:bar-shell={clientMode === "pc"} class:detached-shell={detachedView !== null} class:phone-shell={clientMode === "phone" || clientMode === "pair"}>
  {#if clientMode === "pc"}
    {@render topBar()}
  {:else if clientMode !== null}
  <header class="masthead">
    <div class="brand-lockup">
      {@render emblem()}
      <div>
        <h1>FLIGHT SYSTEMS <span>/</span> TELEMETRY</h1>
        <p>STAR CITIZEN <i>·</i> PHONE LINK <i>·</i> COCKPIT KEYBINDS</p>
      </div>
    </div>
    <div class="masthead-readouts">
      <div class="header-readout">
        <small>SHIP</small>
        <strong>{shipDisplayName(value("vehicle.state.class_name", values)) ?? "NO SIGNAL"}</strong>
      </div>
      {#if gameChip}<div class="game-status" title="What the game says it is doing">{gameChip}</div>{/if}
      <div class:good={statusTone === "good"} class:warn={statusTone !== "good"} class="live-status">
        <span class="status-dot"></span>
        <span>{statusText}</span>
      </div>
    </div>
  </header>
  {/if}

  {#if clientMode === "pair"}
    <PhonePairing onpaired={() => void startApp()} />
  {:else if clientMode === null}
    <p class="phone-loading">CONNECTING…</p>
  {:else}
  {#if isPhone}
  <div class="section-tabs phone-tabs" role="tablist" aria-label="Sections">
    <button
      id="cockpit-tab"
      class:active={activeTab === "cockpit"}
      role="tab"
      aria-selected={activeTab === "cockpit"}
      aria-controls="cockpit-panel"
      onclick={() => (activeTab = "cockpit")}
    >COCKPIT</button>
    <button
      id="dashboard-tab"
      class:active={activeTab === "dashboard"}
      role="tab"
      aria-selected={activeTab === "dashboard"}
      aria-controls="dashboard-panel"
      onclick={() => (activeTab = "dashboard")}
    >DASHBOARD</button>
    <button
      id="logbook-tab"
      class:active={activeTab === "logbook"}
      role="tab"
      aria-selected={activeTab === "logbook"}
      aria-controls="logbook-panel"
      onclick={() => (activeTab = "logbook")}
    >LOGBOOK</button>
  </div>
  {:else if !detachedView}
  {#if offline}
    <section class="update-strip offline-strip" aria-live="polite">
      <strong>NO TELEMETRY · {statusText}</strong>
      {@render connectionFields()}
    </section>
  {/if}

  {#if updateNotice && update}
    <section class="update-strip" aria-live="polite">
      <strong>⬆ {updateNotice.text}</strong>
      {#if updateError}<small class="window-error">{updateError}</small>{/if}
      {#if updateNotice.action === "install"}
        <button
          class="button accent-button"
          disabled={updateInstalling || updateBlocked}
          title={updateBlocked ? "Save or finish editing first" : "The app closes, installs the new version and opens again"}
          onclick={() => void installUpdate()}
        >{updateInstalling ? "INSTALLING…" : "INSTALL & RESTART"}</button>
      {:else}
        <a class="button" href={update.page} target="_blank" rel="noreferrer">RELEASE PAGE</a>
      {/if}
      <button class="button" disabled={updateInstalling} onclick={() => (updateDismissed = update?.latest ?? null)}>LATER</button>
    </section>
  {/if}

  {#each wantedStrips as strip (strip.id)}
    <section class="update-strip wanted-strip" class:received={strip.received} aria-live="polite">
      <i aria-hidden="true">{strip.received ? "✓" : "★"}</i>
      <div>
        <strong>{strip.title}</strong>
        {#if strip.detail}<small>{strip.detail}</small>{/if}
      </div>
      <button class="button" title="Your wanted blueprints, in the LOGBOOK" onclick={() => seeWanted(strip.id)}>SEE</button>
      <button class="button icon-only" aria-label="Close" title="Close" onclick={() => (wantedStrips = wantedStrips.filter((one) => one.id !== strip.id))}>✕</button>
    </section>
  {/each}

  {#if telemetryNotice}
    <section class="update-strip telemetry-strip" aria-live="polite">
      <strong>◆ {telemetryNotice.title}</strong>
      <span class="telemetry-strip-names" title={telemetrySchema?.unseen.join(", ")}>{telemetryNotice.names}</span>
      <small>FIND THEM UNDER “OTHER” IN ALERTS & SOUNDS AND IN THE COCKPIT’S VALUE LISTS · ⚙ SETTINGS LISTS THEM ALL</small>
      <button class="button" disabled={telemetrySeenSaving} onclick={() => void seeNewTelemetry()}>OK</button>
    </section>
  {/if}
  {/if}

  {#if clientMode === "pc" && (windowError || (isProblem(notice) && !editLayout))}
    <section class="update-strip problem-strip" aria-live="polite">
      <strong>{windowError || notice}</strong>
      <button class="button" onclick={() => { windowError = ""; notice = ""; }}>OK</button>
    </section>
  {/if}

  {#if tip}
    <section class="update-strip tip-strip">
      <strong>TIP</strong>
      <span>{TIPS[tip]}</span>
      <button class="button" onclick={() => void setTips(tips.filter((id) => id !== tip))}>GOT IT</button>
    </section>
  {/if}

  {#if shownTabDetached}
    <section class="detached-placeholder" aria-live="polite">
      <span class="detached-icon" aria-hidden="true">⧉</span>
      <h2>{TAB_NAMES[activeTab]} IS OPEN IN ITS OWN WINDOW</h2>
      <p>Move that window to any screen. Close it, or bring it back, to see this tab here again.</p>
      <div>
        <button class="button accent-button" onclick={() => openTabWindow(activeTab)}>SHOW WINDOW</button>
        <button class="button" onclick={() => closeTabWindow(activeTab)}>BRING BACK HERE</button>
      </div>
    </section>
  {:else if activeTab === "dashboard"}
    <div
      id="dashboard-panel"
      class="dashboard-tab-panel"
      class:full-view={dashboardFull}
      class:night={dashboardFull && dashboardNight}
      role="tabpanel"
      aria-labelledby="dashboard-tab"
      aria-label={dashboardFull ? "Dashboard, full screen" : undefined}
      tabindex="0"
    >
  {#if dashboardFull}
  <header class="full-view-bar">
    <button class="full-view-close" onclick={closeDashboardFull} aria-label="Leave full screen" title="Leave full screen (Esc)">✕</button>
    <strong>{VIEW_NAMES[dashboardView]}</strong>
    <nav class="full-view-dots" aria-label="Dashboard views">
      {#each DASHBOARD_VIEWS as view (view)}
        <button class="dot" class:active={view === dashboardView} aria-label={VIEW_NAMES[view]} aria-pressed={view === dashboardView} onclick={() => setDashboardView(view)}></button>
      {/each}
    </nav>
    <span class="full-view-ship">{shipDisplayName(value("vehicle.state.class_name", values)) ?? "NO SIGNAL"}</span>
    <span class="full-view-status" class:good={statusTone === "good"} class:warn={statusTone !== "good"}><span class="status-dot"></span>{statusText}</span>
    <button class="full-view-night" class:active={dashboardNight} aria-pressed={dashboardNight} onclick={() => (dashboardNight = !dashboardNight)} title="Dim the screen for playing in the dark">☾</button>
  </header>
  {:else if isPhone}
  <section class="layout-bar" aria-label="Dashboard view">
    <div class="layout-actions">
      {@render viewSwitch()}
      {#if dashboardAutoSwitch}<span class="view-auto" title="Follows you: ON FOOT out of a seat, SHIP in one">AUTO</span>{/if}
      <button class="button accent-button" onclick={openDashboardFull} disabled={shownGrid.length === 0} title="The dashboard alone on the whole screen">⛶ FULL SCREEN</button>
    </div>
  </section>
  {:else if editLayout}
  <section class="layout-bar editing" aria-label="Dashboard customization">
    <div class="layout-actions">
      <span class="choice" role="group" aria-label="Ready-made layouts">
        {#each [...Object.keys(PRESETS[dashboardView]), ...(mine[dashboardView] ? ["MINE"] : [])] as name (name)}
          <button class:active={shownPreset === name} aria-pressed={shownPreset === name} title={name === "MINE" ? "The layout you saved with SAVE AS MINE" : name === "CLASSIC" ? "Every card, as before version 2.1" : "Replaces the cards shown · UNDO brings yours back"} onclick={() => choosePreset(name)}>{name}</button>
        {/each}
      </span>
      <div class="add-wrap">
        <button
          class="button accent-button"
          aria-haspopup="true"
          aria-expanded={showAddMenu}
          onclick={() => (showAddMenu = !showAddMenu)}
        >+ ADD CARD</button>
        {#if showAddMenu}
          <div class="add-menu">
            {#if availableCards.length === 0}
              <span>ALL CARDS ARE ALREADY SHOWN</span>
            {:else}
              {#each availableCards as card (card)}
                <button onclick={() => addCard(card)}>{CARD_CATALOG[card].title}{#if CARD_CATALOG[card].number}<small>ONE NUMBER</small>{/if}</button>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
      <button class="button" disabled={undo[dashboardView].length === 0} onclick={undoLayout}>↶ UNDO</button>
      <button class="button" class:fit-on={fit} aria-pressed={fit} title="The rows share the height of the window: no empty space under the cards, no scrolling" onclick={() => changeLayout({ fit: !fit })}>FIT TO WINDOW</button>
      <button class="button" disabled={shownPreset !== null} title="Keeps this layout under MINE, beside the ready-made ones" onclick={() => saveGrid(true)}>SAVE AS MINE</button>
      <button class="button" disabled={grid.length === 0} title="Writes this layout in a file, to share it or keep a copy" onclick={exportLayout}>EXPORT</button>
      {#if layoutExported}<button class="button" title="Opens the folder of the last file exported" onclick={showLayoutFile}>SHOW FILE</button>{/if}
      <button class="button" title="Replaces the cards shown with those of a file · UNDO brings yours back" onclick={() => layoutFileInput?.click()}>IMPORT…</button>
      <input bind:this={layoutFileInput} type="file" accept=".json,application/json" hidden onchange={(event) => importLayout(event.currentTarget)} />
      <label class="ship-images-toggle" title="Download top-view ship images from FleetYards.net and keep them on this PC">
        <input type="checkbox" checked={shipImagesEnabled} onchange={(event) => setShipImages(event.currentTarget.checked)} />
        SHIP IMAGES
      </label>
    </div>
    <span class="hint" title="Keyboard, on ⠿: arrows move, Shift+arrows resize. Esc cancels a drag.">DRAG A TITLE TO MOVE, A CORNER TO RESIZE</span>
    <span class="notice">{notice}</span>
  </section>
  {/if}

    <!-- Touch: a sideways swipe shows the other view; vertical moves still scroll. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="dashboard-scroll" ontouchstart={startSwipe} ontouchend={endSwipe} ontouchcancel={() => (swipeStart = null)}>
    {#key dashboardView}
    <div class={`dashboard-view${viewEnter ? ` enter-${viewEnter}` : ""}`}>
  {#if shownGrid.length === 0}
    <div class="empty-state">NO CARDS SHOWN · {isPhone ? "ADD SOME ON THE PC" : "USE “✎ EDIT LAYOUT” THEN “+ ADD CARD”"}</div>
  {:else}
    <section
      class="dashboard-grid"
      class:editing={editLayout}
      class:interacting={gridInteraction !== null}
      class:fit={fitted}
      bind:this={gridElement}
      style={`--grid-rows:${gridRows};--grid-row-height:${dragRowHeight ?? (fitted ? FIT_ROW_HEIGHT : GRID_ROW_HEIGHT)}px;--grid-gap:${GRID_GAP}px`}
      aria-label="Telemetry dashboard"
    >
      {#if editLayout}
        <div class="grid-guides" aria-hidden="true">
          {#each Array.from({ length: GRID_COLUMNS }) as _, column}
            <span style={`grid-column:${column + 1}`}></span>
          {/each}
        </div>
      {/if}
      {#each shownGrid as item (item.id)}
        {@const cardId = item.id}
        {@const definition = CARD_CATALOG[cardId]}
        {@const flash = cardFlash[cardId === "ship_shields" ? "shields" : cardId]}
        {@const problem = problems.get(cardId)}
        <article
          class="card"
          id={`card-${cardId}`}
          aria-label={definition.title}
          class:number={definition.number}
          class:problem-warn={problem === "warn"}
          class:problem-bad={problem === "bad"}
          class:active-card={gridInteraction?.id === cardId}
          class:power-up={powerUp}
          style={`${cardStyle(item)};--power-index:${powerOrder.get(cardId) ?? 0}`}
        >
          {#if flash}
            {#key flash.n}<span class={`card-flash flash-${flash.tone}`} aria-hidden="true"></span>{/key}
          {/if}
          <!-- A hidden title comes back while editing: it holds the card's buttons. -->
          {#if editLayout || item.title !== false}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <header
            class="card-header"
            role="group"
            aria-label={definition.title}
            onpointerdown={(event) => startGridInteraction(event, item, "move")}
          >
            {#if editLayout}
              <button
                class="drag-grip"
                type="button"
                title="Drag to move · arrow keys move · Shift+arrows resize"
                aria-label={`Move or resize ${definition.title} with arrow keys and Shift+arrow keys`}
                onkeydown={(event) => moveCardWithKeyboard(event, item)}
              >⠿</button>
            {/if}
            <h2>{definition.title}</h2>
            {#if editLayout}
              <span class="card-size-badge">{item.w}×{item.h}</span>
              <button class="icon-button" popovertarget={`options-${cardId}`} title="Card options" aria-label={`Options of ${definition.title}`}>⋯</button>
              <button class="icon-button remove-button" title="Remove card" aria-label={`Remove ${definition.title}`} onclick={() => removeCard(cardId)}>×</button>
            {/if}
          </header>
          {/if}
          {#if editLayout}
            <div class="card-options" id={`options-${cardId}`} popover onbeforetoggle={placeOptions}>
              <strong>{definition.title}</strong>
              {#if definition.looks}
                <div>LOOK
                  <span class="choice" role="group" aria-label="Look">
                    {#each definition.looks as look (look.name)}
                      <button class:active={(item.look ?? null) === look.id} aria-pressed={(item.look ?? null) === look.id} onclick={() => shape(item, { look: look.id })}>{look.name}</button>
                    {/each}
                  </span>
                </div>
              {/if}
              <div title="A hidden title shows again while you edit">TITLE
                <span class="choice" role="group" aria-label="Title">
                  <button class:active={item.title !== false} aria-pressed={item.title !== false} onclick={() => shape(item, { title: true })}>SHOWN</button>
                  <button class:active={item.title === false} aria-pressed={item.title === false} onclick={() => shape(item, { title: false })}>HIDDEN</button>
                </span>
              </div>
              <button class="button" onclick={() => usualSize(item)}>USUAL SIZE</button>
            </div>
          {/if}

            <div class="card-body" class:fill={FILLING_CARDS.has(cardId)}>
              {#if cardId === "ship"}
                <ShipPanel {values} live={statusTone === "good"} shipImages={shipImagesEnabled} {shipImagesCleared} names={itemNames} specs={shipSpecs} format={formatValue} />
              {:else if cardId === "ship_shields"}
                <ShipShieldsPanel {values} live={statusTone === "good"} shipImages={shipImagesEnabled} {shipImagesCleared} names={itemNames} specs={shipSpecs} look={item.look} format={formatValue} />
              {:else if definition.number}
                <NumberCard card={cardId} {values} />
              {:else if cardId === "systems"}
                <ShipSystems {values} format={formatValue} />
              {:else if cardId === "session"}
                <SessionPanel session={logbookStatus?.session ?? null} closed={missions.gameClosed} balance={values["actor.state.uec_balance"]} />
              {:else if cardId === "flight"}
                <FlightPanel {values} specs={specsFor(shipSpecs, values["vehicle.state.class_name"])} look={item.look} />
              {:else if cardId === "shields"}
                {@const shieldLevel = shieldPercent(value("vehicle.state.shields.level", values))}
                <div class="shield-graphic" role="img" aria-label={`Shields ${shieldLevel === null ? "unknown" : `${Math.round(shieldLevel)} percent`}`}>
                  <ShieldDiagram faces={shieldFaces(values)} level={shieldLevel} hull={shieldPercent(value("vehicle.state.health", values))} shipImage={shipImageUrl(value("vehicle.state.class_name", values), shipImagesEnabled, shipImagesCleared)} />
                </div>
              {:else if cardId === "landing_gear"}
                {@const landed = value("vehicle.state.flight.state.is_landed", values)}
                <div class="gear-graphic">
                  <GearDiagram
                    gear={value("vehicle.state.flight.state.gear", values)}
                    vtol={value("vehicle.state.flight.state.vtol", values)}
                    {landed}
                  />
                </div>
              {:else if cardId === "fuel"}
                <FuelPanel {values} live={statusTone === "good"} estimate={fuelEstimate} specs={specsFor(shipSpecs, values["vehicle.state.class_name"])} look={item.look} />
              {:else if cardId === "power"}
                <PowerPanel {values} />
              {:else if cardId === "weapons"}
                <WeaponsPanel {values} ship={shipProfile.ship} names={itemNames} bind:problem={weaponsProblem} />
              {:else if cardId === "events"}
                <ActivityPanel {values} format={formatValue} />
              {:else if cardId === "missions"}
                <MissionPanel {missions} />
              {:else if cardId === "map"}
                <MapPanel {here} {missions} members={socialStatus?.members ?? null} look={item.look} moves={!editLayout} />
              {:else if cardId === "vitals"}
                <VitalsPanel {values} look={item.look} />
              {:else if cardId === "foot_status"}
                <FootStatusPanel {values} {injuries} onclear={isPhone ? undefined : clearInjury} />
              {:else if cardId === "environment"}
                <EnvironmentPanel {values} />
              {:else if cardId === "flight_settings"}
                <FlightSettingsPanel {values} />
              {/if}

              {#if !definition.number && !["weapons", "ship", "ship_shields", "systems", "session", "power", "events", "missions", "map", "fuel", "flight", "vitals", "foot_status", "environment", "flight_settings"].includes(cardId)}
                {@const rows = cardValues(cardId, values)}
                {#if rows.length || !VISUAL_CARDS.has(cardId)}
                  <div class="value-list">
                    {#each rows as [path, raw] (path)}
                      <div class="value-row" title={path}>
                        <span>{fieldLabel(path)}</span>
                        <strong>{formatValue(raw)}</strong>
                      </div>
                    {:else}
                      <p class="empty-inline">{frameCount > 0 && statusTone === "good" ? "NO DATA FOR THIS CARD" : "WAITING FOR DATA"}</p>
                    {/each}
                  </div>
                {/if}
              {/if}
            </div>
          {#if editLayout}
            <button
              class="card-resize-handle"
              type="button"
              title="Drag to resize card"
              aria-label={`Resize ${definition.title}`}
              onpointerdown={(event) => startGridInteraction(event, item, "resize")}
            ></button>
          {/if}
        </article>
      {/each}
    </section>
  {/if}
    </div>
    {/key}
    </div>
    </div>
  {:else if activeTab === "logbook"}
    <LogbookTab status={logbookStatus} canEdit={!isPhone} scmdb={isPhone ? null : scmdb} wanted={wantedBlueprints} {wantedSound} onwantedsound={(enabled) => void setWantedSound(enabled)} bind:page={logbookPage} system={hereSystem} />
  {:else if activeTab === "social" && !isPhone}
    <SocialTab status={socialStatus} shipImages={shipImagesEnabled} {shipImagesCleared} />
  {:else if activeTab === "huds" && !isPhone}
    <HudsTab
      {hudWindows}
      {values}
      live={statusTone === "good"}
      revision={externalRevisions.huds}
      fields={telemetryFields}
      enumLabels={ENUM_LABELS}
      ondirty={(dirty) => (hudDirty = dirty)}
      cardData={hudsCardData}
      {streamCard}
    />
  {:else if activeTab === "alerts"}
    <div id="alerts-panel" class="sound-alerts-panel" role="tabpanel" aria-labelledby="alerts-tab" tabindex="0">
      <header class="sound-alerts-heading">
        <div>
          <p>ONE PICKER · YOUR RULES · LOCAL AUDIO</p>
          <h2>SOUND ALERTS</h2>
          <span>Choose any telemetry field or game event, then decide when its sound should play.</span>
          <span class="voices-tool-hint">
            Want a line that is not in the VOICE list? Make it with
            <a href={VOICES_TOOL_URL} target="_blank" rel="noreferrer">CITIZEN TELEMETRY VOICES ↗</a>
            (free, same voices): it shows up under MY LINES.
          </span>
        </div>
        <div class="sound-alerts-status" class:error={soundStatusTone === "error"} aria-live="polite">
          {soundStatus}
        </div>
      </header>
      <section class="sound-profile-bar" aria-label="Sound profiles">
        <label>
          PROFILE NAME
          <input
            type="text"
            maxlength="60"
            bind:value={soundProfileName}
            aria-label="Sound profile name"
            placeholder="My flight alerts"
          />
        </label>
        <div class="sound-profile-select">
          <label for="saved-sound-profiles">SAVED PROFILES</label>
          <select
            id="saved-sound-profiles"
            value={selectedSoundProfileId}
            onchange={selectSoundProfile}
            aria-label="Saved sound profiles"
          >
            <option value="">NEW PROFILE</option>
            {#each soundProfiles as profile (profile.id)}
              <option value={profile.id}>{profile.name}</option>
            {/each}
          </select>
        </div>
        <div class="sound-profile-actions">
          <button
            class="button accent-button"
            onclick={saveSoundProfile}
            disabled={savingSoundProfile || loadingSoundProfile}
          >
            {savingSoundProfile ? "SAVING..." : "SAVE PROFILE"}
          </button>
          <button
            class="button"
            onclick={loadSoundProfile}
            disabled={!selectedSoundProfileId || savingSoundProfile || loadingSoundProfile}
          >
            {loadingSoundProfile ? "LOADING..." : "LOAD SELECTED"}
          </button>
        </div>
        <span>SAVED IN THE APP'S SAVES FOLDER · PROFILES INCLUDE ALERTS, AUDIO & VOLUME</span>
      </section>
      <section class="sound-rule-builder" aria-labelledby="custom-alert-title">
        <div class="sound-rule-builder-heading">
          <h3 id="custom-alert-title">CREATE A SOUND RULE</h3>
          <span>Choose from known telemetry fields, live stream fields, or game events.</span>
        </div>
        <div class="sound-rule-builder-fields">
          <label class="rule-field rule-name">
            <span><b>1</b> ALERT NAME</span>
            <input bind:value={customRuleName} maxlength="48" placeholder="e.g. High G warning" />
          </label>
          <div class="rule-field rule-source">
            <label for="new-rule-source"><b>2</b> WHAT TO LISTEN FOR</label>
            <SearchSelect
              id="new-rule-source"
              groups={alertSourceGroups}
              value={customRuleSourceId}
              onchange={setNewRuleSource}
              label="What to listen for"
              placeholder="Search fields and events…"
            />
            <small class="rule-hint">{sourceHint(customRuleSourceId, values)}</small>
          </div>
          {#if selectedRuleSource?.kind === "field"}
            <label class="rule-field rule-trigger">
              <span><b>3</b> TRIGGER WHEN</span>
              {#if selectedRuleSource.field.kind === "number"}
                <select bind:value={customRuleOperator}>
                  <option value="below">Value falls below</option>
                  <option value="above">Value rises above</option>
                  <option value="equals">Value reaches exactly</option>
                  <option value="changes">Any value change</option>
                </select>
              {:else}
                <select bind:value={customRuleOperator}>
                  <option value="changes">Value changes</option>
                  <option value="equals">Value becomes</option>
                </select>
              {/if}
            </label>
            {#if selectedRuleSource.field.kind === "number" && (customRuleOperator === "below" || customRuleOperator === "above" || customRuleOperator === "equals")}
              {@const bounds = thresholdBounds(selectedRuleSource.field.path)}
              <div class="rule-field rule-value">
                <span>THRESHOLD · {telemetryUnit(selectedRuleSource.field.path) || "VALUE"}</span>
                <div class="rule-threshold-inputs">
                  <input
                    type="range"
                    min={bounds.min}
                    max={bounds.max}
                    step={bounds.step}
                    bind:value={customRuleThreshold}
                    aria-label="Custom alert threshold slider"
                  />
                  <input
                    type="number"
                    min={bounds.min}
                    step={bounds.step}
                    bind:value={customRuleThreshold}
                    aria-label="Custom alert threshold value"
                  />
                </div>
              </div>
            {:else if selectedRuleSource.field.kind !== "number" && customRuleOperator === "equals"}
              <label class="rule-field rule-value">
                <span>MATCH VALUE</span>
                {#if selectedRuleSource.field.kind === "boolean"}
                  <select bind:value={customRuleExpectedValue}>
                    <option value="true">ON</option>
                    <option value="false">OFF</option>
                  </select>
                {:else}
                  <input bind:value={customRuleExpectedValue} placeholder="Enter exact value" />
                {/if}
              </label>
            {/if}
          {/if}
          <div class="rule-actions">
            <button
              class="button accent-button add-alert-button"
              onclick={addCustomSoundRule}
              disabled={!customRuleName.trim() || !selectedRuleSource}
            >+ ADD ALERT</button>
          </div>
        </div>
      </section>
      <div class="sound-alert-rules">
        {#each customSoundRules as rule (rule.id)}
          {@const ruleField = telemetryFieldForRule(rule)}
          {@const fieldKind = ruleField?.kind ?? rule.valueKind ?? "number"}
          {@const bounds = thresholdBounds(rule.fieldPath ?? "")}
          <article class="sound-alert-rule custom-sound-alert-rule">
            <div class="sound-alert-description">
              <span class="sound-alert-icon" aria-hidden="true">♪</span>
              <div>
                <h3>{rule.label}</h3>
                <p>{describeCustomRule(rule)} · {rule.fieldPath ? fieldValueLabel(rule.fieldPath) : "EVENT TRIGGER"}</p>
              </div>
            </div>
            <div class="custom-rule-settings">
              <label>
                ALERT NAME
                <input
                  type="text"
                  maxlength="48"
                  value={rule.label}
                  aria-label="Custom alert name"
                  onchange={(event) => updateCustomRuleLabel(rule, event)}
                />
              </label>
              <div class="custom-rule-source">
                <span>WHAT TO LISTEN FOR</span>
                <SearchSelect
                  groups={alertSourceGroups}
                  value={sourceOptionId(rule)}
                  onchange={(sourceId) => updateCustomRuleSource(rule, sourceId)}
                  label={`What ${rule.label} listens for`}
                  placeholder="Search fields and events…"
                />
                <small class="rule-hint">{sourceHint(sourceOptionId(rule), values)}</small>
              </div>
              {#if (rule.sourceType === "field" || !rule.sourceType) && ruleField}
                <label>
                  TRIGGER WHEN
                  <select value={rule.operator} onchange={(event) => setCustomRuleOperator(rule, event)}>
                    {#if fieldKind === "number"}
                      <option value="below">Value falls below</option>
                      <option value="above">Value rises above</option>
                      <option value="equals">Value reaches exactly</option>
                      <option value="changes">Any value change</option>
                    {:else}
                      <option value="changes">Value changes</option>
                      <option value="equals">Value becomes</option>
                    {/if}
                  </select>
                </label>
              {/if}
              {#if (rule.sourceType === "field" || !rule.sourceType) && ruleField && rule.operator !== "changes"}
                <div class="custom-rule-repeat">
                  <label class="custom-rule-repeat-toggle">
                    <input
                      type="checkbox"
                      checked={rule.repeat === true}
                      aria-label={`${rule.label} repeat sound while active`}
                      onchange={(event) => setCustomRuleRepeat(rule, event)}
                    />
                    <span>REPEAT WHILE ACTIVE</span>
                  </label>
                  {#if rule.repeat}
                    <label class="custom-rule-repeat-interval">
                      <span>EVERY</span>
                      <input
                        type="number"
                        min="1"
                        max="60"
                        step="1"
                        value={rule.repeatIntervalSeconds ?? 5}
                        aria-label={`${rule.label} repeat interval in seconds`}
                        onchange={(event) => setCustomRuleRepeatInterval(rule, event)}
                      />
                      <span>SEC</span>
                    </label>
                  {/if}
                </div>
              {/if}
            </div>
            {#if (rule.sourceType === "field" || !rule.sourceType) && fieldKind === "number" && (rule.operator === "below" || rule.operator === "above" || rule.operator === "equals")}
              <div class="sound-rule-threshold">
              <label for={`threshold-${rule.id}`}>
                ALERT {rule.operator === "above" ? "ABOVE" : rule.operator === "below" ? "BELOW" : "AT"}
                <strong>{formatMetric(rule.threshold ?? 0)}{telemetryUnit(rule.fieldPath ?? "")}</strong>
              </label>
              <input
                id={`threshold-${rule.id}`}
                type="range"
                min={bounds.min}
                max={bounds.max}
                step={bounds.step}
                value={rule.threshold ?? 0}
                aria-label={`${rule.label} threshold slider`}
                onchange={(event) => updateCustomRuleThreshold(rule, event)}
              />
              <input
                type="number"
                min={bounds.min}
                step={bounds.step}
                value={rule.threshold ?? 0}
                aria-label={`${rule.label} threshold value`}
                onchange={(event) => updateCustomRuleThreshold(rule, event)}
              />
              </div>
            {:else if (rule.sourceType === "field" || !rule.sourceType) && rule.operator === "equals" && fieldKind !== "number"}
              <label class="custom-rule-match-value">
                MATCH VALUE
                {#if fieldKind === "boolean"}
                  <select
                    value={String(rule.matchValue ?? false)}
                    aria-label={`${rule.label} matching value`}
                    onchange={(event) => updateCustomRuleMatchValue(rule, event)}
                  >
                    <option value="true">ON</option>
                    <option value="false">OFF</option>
                  </select>
                {:else}
                  <input
                    type="text"
                    value={String(rule.matchValue ?? "")}
                    aria-label={`${rule.label} matching value`}
                    onchange={(event) => updateCustomRuleMatchValue(rule, event)}
                  />
                {/if}
              </label>
            {/if}
            <label class="sound-volume-control">
              <span>VOLUME <strong>{rule.volume ?? 80}%</strong></span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={rule.volume ?? 80}
                disabled={!hasSound(rule)}
                aria-label={`${rule.label} volume`}
                onchange={(event) => setSoundVolume(rule.id, event)}
              />
            </label>
            <label class="sound-alert-toggle">
              <input
                type="checkbox"
                checked={rule.enabled}
                disabled={!hasSound(rule)}
                onchange={(event) => setSoundEnabled(rule.id, event.currentTarget.checked)}
              />
              <span>ENABLED</span>
            </label>
            <VoicePicker voice={rule.voice} label={rule.label ?? "Alert"} myLines={myVoiceLines} onchange={(voice) => setSoundVoice(rule.id, voice)} />
            <label class="sound-file-picker" title={rule.fileName ?? "Choose a local audio file"}>
              <span>{rule.fileName ?? (rule.voice ? "OR AN AUDIO FILE INSTEAD" : "CHOOSE AUDIO FILE")}</span>
              <input
                type="file"
                accept="audio/*"
                aria-label={`Choose a sound for ${rule.label}`}
                onchange={(event) => selectSound(rule.id, event)}
              />
            </label>
            <button class="button" disabled={!hasSound(rule)} onclick={() => playSound(rule.id)}>PREVIEW</button>
            <button class="button remove-sound-button" onclick={() => removeCustomRule(rule.id)}>DELETE</button>
          </article>
        {/each}
        {#each legacySoundAlerts as alert (alert.id)}
          {@const sound = savedSounds[alert.id]}
          <article class="sound-alert-rule legacy-sound-alert-rule">
            <div class="sound-alert-description">
              <span class="sound-alert-icon" aria-hidden="true">♪</span>
              <div>
                <h3>{alert.label}</h3>
                <p>Previously saved rule · create a new rule above to customize further.</p>
              </div>
            </div>
            <label class="sound-volume-control">
              <span>VOLUME <strong>{sound?.volume ?? 80}%</strong></span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={sound?.volume ?? 80}
                disabled={!hasSound(sound)}
                aria-label={`${alert.label} volume`}
                onchange={(event) => setSoundVolume(alert.id, event)}
              />
            </label>
            <label class="sound-alert-toggle">
              <input
                type="checkbox"
                checked={sound?.enabled ?? false}
                disabled={!hasSound(sound)}
                onchange={(event) => setSoundEnabled(alert.id, event.currentTarget.checked)}
              />
              <span>ENABLED</span>
            </label>
            <VoicePicker voice={sound?.voice} label={alert.label} myLines={myVoiceLines} onchange={(voice) => setSoundVoice(alert.id, voice)} />
            <label class="sound-file-picker" title={sound?.fileName ?? "Choose a local audio file"}>
              <span>{sound?.fileName ?? (sound?.voice ? "OR AN AUDIO FILE INSTEAD" : "CHOOSE AUDIO FILE")}</span>
              <input
                type="file"
                accept="audio/*"
                aria-label={`Choose a sound for ${alert.label}`}
                onchange={(event) => selectSound(alert.id, event)}
              />
            </label>
            <button class="button" disabled={!hasSound(sound)} onclick={() => playSound(alert.id)}>PREVIEW</button>
            <button class="button remove-sound-button" disabled={!hasSound(sound)} onclick={() => deleteSound(alert.id)}>REMOVE</button>
          </article>
        {/each}
        {#if !customSoundRules.length && !legacySoundAlerts.length}
          <p class="sound-alerts-empty">NO SOUND RULES YET · PICK A TELEMETRY FIELD OR EVENT ABOVE</p>
        {/if}
      </div>
      <p class="sound-alerts-footnote">
        Number fields can use threshold crossings; state fields can use changes or exact values. Low-shield alerts stay quiet in NAV mode, which turns the shields off, and while they charge again afterwards. Your current alerts and sounds are saved on this PC and come back at every launch; named profiles are in the app's saves folder (SETTINGS → HELP → YOUR FILES).
      </p>
    </div>
  {/if}
  <!-- Kept mounted so unsaved panel edits survive a tab switch. -->
  <div
    id="cockpit-panel"
    class="dashboard-tab-panel"
    style:display={activeTab === "cockpit" && !shownTabDetached ? null : "none"}
    role="tabpanel"
    aria-labelledby="cockpit-tab"
    tabindex="0"
  >
    <CockpitTab
      active={cockpitShown}
      {clientId}
      externalRevision={externalRevisions.controls}
      ondirty={(dirty) => (cockpitDirty = dirty)}
      values={cockpitValues}
      fields={telemetryFields}
      enumLabels={ENUM_LABELS}
      format={(value) => formatValue(value as Scalar | undefined)}
      remote={isPhone}
      {shipProfile}
      macro={runningMacro}
      cardData={cockpitCardData}
      autoSwitch={cockpitAutoSwitch}
      onautoswitch={setCockpitAutoSwitch}
    />
  </div>
  {/if}

  <footer class="telemetry-footer">
    <span>STREAM {statusTone === "good" ? "ACTIVE" : "WAITING"}</span>
    <i>·</i><span>{fieldCount} FIELDS</span>
    {#each performance as part (part.text.split(" ")[0])}
      <i>·</i><span
        class="performance"
        class:warn={part.warn}
        class:limit={part.limit}
        title={part.limit ? "Holds the frame rate back" : undefined}>{part.text}{part.limit ? " ▲" : ""}</span>
    {/each}
  </footer>
</main>
