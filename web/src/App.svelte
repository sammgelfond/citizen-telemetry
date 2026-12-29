<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    createSoundProfileData,
    detectSoundAlerts,
    hasSound,
    isSoundAlertConditionActive,
    loadSoundAlerts,
    parseSoundProfileData,
    refusedText,
    removeSoundAlert,
    replaceSoundAlerts,
    saveSoundAlert,
    isMyVoiceLines,
    soundName,
    voiceLine,
    type MyVoiceLine,
    voiceUrl,
    type VoiceChoice,
    type SoundAlertId,
    type StoredSoundAlert,
    type TelemetryValueKind
  } from "./soundAlerts";
  import { createShieldWatch } from "./shieldWatch";
  import { newestOnly } from "./pace";
  import { createVoicePlayer } from "./voicePlayer";
  import { createLandingWatch, LANDED, NO_LANDING_CALLS, parseLandingCalls, type LandingCall, type LandingCalls } from "./landingCalls";
  import AlertsTab from "./AlertsTab.svelte";
  import { telemetryUnit, type AlertField } from "./alertRules";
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
    presetsFor,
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
    shipImageUrl
  } from "./visuals";
  import CockpitTab from "./CockpitTab.svelte";
  import PhoneAccessPanel from "./PhoneAccessPanel.svelte";
  import FeedbackPanel from "./FeedbackPanel.svelte";
  import SettingsPanel from "./SettingsPanel.svelte";
  import type { SettingsSectionId } from "./settingsSections";
  import SessionEndCard from "./SessionEndCard.svelte";
  import { parseTips, TIP_IDS, TIPS, type TipId } from "./tips";
  import TourGuide from "./TourGuide.svelte";
  import WelcomeScreen from "./WelcomeScreen.svelte";
  import { RECAPS, unseenRecaps, type Recap } from "./whatsNew";
  import WhatsNewScreen from "./WhatsNewScreen.svelte";
  import { applyAppTheme, appTheme, themeText, DEFAULT_APP_THEME } from "./appThemes";
  import { wornBase } from "./themeMaker";
  import { lookText, type MadeTheme } from "./themeShapes";
  import ThemeMaker from "./ThemeMaker.svelte";
  import { themeTrial } from "./themeTrial";
  import { WIDE_QUERY, dashboardStyleOf, storedDashboardStyle, storeDashboardStyle, type DashboardStyleId } from "./dashboardStyle";
  import { cardStatus, type CardStatus } from "./cardStatus";
  import { nowProblem } from "./now";
  import FlightBand from "./FlightBand.svelte";
  import NowPanel from "./NowPanel.svelte";
  import SystemsPowerPanel from "./SystemsPowerPanel.svelte";
  import PilotAirPanel from "./PilotAirPanel.svelte";
  import BodyPanel from "./BodyPanel.svelte";
  import { mapStyle, mapStyleOf, type MapStyleId } from "./mapStyle";
  import { applyTextSize, storedOwnTextSize, storeOwnTextSize, TEXT_SIZES, textScale, textSize, type TextSizeId } from "./textSize";
  import { holdsIn } from "./holdsIn";
  import { cardFlashes, motionMode, type CardFlash, type FlashTone } from "./motion";
  import { parseAccount, type AccountStatus } from "./account";
  import type { What } from "./gallery";
  import { NO_HUD_WINDOWS, parseHudWindows, type HudWindowsState } from "./huds";
  import PhonePairing from "./PhonePairing.svelte";
  import { restoredNotice, type RestoredNotice } from "./backup";
  import { damagedNotices, parseDamaged, type DamagedNotice } from "./damaged";
  import BarIcon from "./BarIcon.svelte";
  import { fitBar, isProblem, offlineDelay, statusChip } from "./topBar";
  import { parseShipProfile, type ShipProfileState } from "./profiles";
  import { parseRunningMacro, type RunningMacro } from "./cockpit";
  import { FuelTracker, hydrogenLeft, parseHydrogenUse, parseQuantumUse, quantumRange, type FuelEstimate } from "./fuel";
  import { holdFullscreen, openFullView, useNativeWindow } from "./fullView";
  import { keepScreenOn, needsSoundVideo } from "./keepAwake";
  import KeepScreenOn from "./KeepScreenOn.svelte";
  import PhoneReload from "./PhoneReload.svelte";
  import { PHONE_TABS, pageStepByKey, phoneTabByKey, type PhoneTab } from "./phoneTabs";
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
  import { HYDROGEN_PATH, POWER_SYSTEMS, FUEL_METERS } from "./dashboard";
  import { browserTooOld, pageChanged, clientModeFrom, isPcHost, parsePhoneAccess, type ClientMode, type PhoneAccessState } from "./phone";
  import {
    changedElsewhere,
    fullscreenKey,
    isWindowFullscreen,
    newClientId,
    parseDetachedView,
    parseRevisions,
    parseTabs,
    mainTabs,
    TAB_NAMES,
    windowId,
    type MainTab,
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
  import BlueprintsTab from "./BlueprintsTab.svelte";
  import LogbookTab from "./LogbookTab.svelte";
  import SocialTab from "./SocialTab.svelte";
  import GalleryView from "./GalleryView.svelte";
  import HudsTab from "./HudsTab.svelte";
  import { parseLogbookStatus, type LogbookStatus } from "./logbook";
  import { linkButton, parseScmdb, type LinkStep, type ScmdbState } from "./scmdb";
  import TradePanel from "./TradePanel.svelte";
  import TradeTab, { showFuel, showRuns } from "./TradeTab.svelte";
  import { NO_BOOK, makeBook, parseTraded, pricesOf, soldNews, sumOf, type Book, type Load, type Traded } from "./runs";
  import { fuelAdvice, lowTanks, parseLists, parseTradeStatus, shipNamed, tankLevel, tooFar, type FuelKind, type Lists, type TradeStatus } from "./trade";
  import { parseStreamDeck, type StreamDeckState } from "./streamDeck";
  import { parseStreamCard, type StreamCardState } from "./streamCard";
  import { parseSocialStatus, type SocialStatus } from "./social";
  import FuelPanel from "./FuelPanel.svelte";
  import PowerPanel from "./PowerPanel.svelte";
  import ActivityPanel from "./ActivityPanel.svelte";
  import MapPanel from "./MapPanel.svelte";
  import DashboardsBar from "./dashboards/DashboardsBar.svelte";
  import DashboardsSheet from "./dashboards/DashboardsSheet.svelte";
  import { dashboardTheme, desk, deskBare, deskDirty, deskHeld, deskOpen, deskPage } from "./dashboards/desk.svelte";
  import { warm } from "./ships3d/holo";
  import FreeDashboard from "./dashboards/FreeDashboard.svelte";
  import { worn } from "./mfd/worn.svelte";
  import MissionPanel from "./MissionPanel.svelte";
  import { NOWHERE, parseHere, type Here } from "./whereabouts";
  import { parseInjuries, type BodyPart, type Injury } from "./injuries";
  import { NO_MISSIONS, parseMissions, wantedNews, type MissionsState, type WantedNews } from "./missions";
  import { gameStatus, performanceParts, shipReadout, SHOWN_PATHS } from "./gameState";
  import { gameName, parseItemNames, type ItemNames } from "./weapons";
  import { createRewardWatch } from "./rewardTitles";
  import { createTitleWatch, NO_TITLES, parseTitles, type Title, type TitleChoices } from "./titles";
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
  type TelemetryField = AlertField;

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
  const FILLING_CARDS = new Set(["flight_band", "now", "systems_power", "pilot_air", "body", "flight", "fuel", "power", "vitals", "environment", "systems"]);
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
  let fuelEstimate: FuelEstimate = { hydrogenMinutes: null, hydrogen: null, range: null };
  /** STYLE: which of the two dashboards; it changes only once its layouts are here. A small phone keeps ORIGINAL. */
  let dashboardStyle: DashboardStyleId = storedDashboardStyle();
  let wantedStyle = dashboardStyle;
  let dashboardStyleSaving = 0;
  /** SHIP or ON FOOT. `grid` and `fit` are always the shown view's layout; `layouts` keeps both. */
  let dashboardView: DashboardView = "ship";
  let layouts: Record<DashboardView, Layout> = standardLayouts(dashboardStyle);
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
  $: worn.wear(applyAppTheme(document.documentElement, $themeTrial?.text ?? $dashboardTheme ?? appThemeId).colors);
  let trialProblem = "";
  let trialKeeping = false;
  async function keepTrial(): Promise<void> {
    const trial = $themeTrial;
    if (!trial || trialKeeping) return;
    trialKeeping = true;
    trialProblem = "";
    const done = await trial.keep();
    trialKeeping = false;
    if ("worn" in done) showAppTheme(done.worn);
    // The player may be trying another one by now.
    if ($themeTrial !== trial) return;
    if ("error" in done) trialProblem = done.error;
    else themeTrial.set(null);
  }
  /** SETTINGS → ANIMATIONS (the state's `animations`), kept on this device to start in it. */
  let animationsEnabled = storedAnimations();
  let animationsSaving = 0;
  /** SETTINGS → TEXT SIZE (the state's `textSize`): the phone's page follows the PC, unless a size is chosen on it. */
  let textSizeId: TextSizeId = "normal";
  let pcTextSize: TextSizeId = "normal";
  let ownTextSize = storedOwnTextSize();
  /** The menu of Aa: not a popover, which the oldest browsers this page accepts do not know. */
  let ownTextOpen = false;
  let ownTextMenu: HTMLElement | undefined;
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
  /** The settings files that were damaged when the app started; null once the player read it. */
  let damaged: DamagedNotice[] | null = [];
  /** How the backup restored at this start ended; `restoredRead` once the player read it. */
  let restored: RestoredNotice | null = null;
  let restoredRead = false;
  // A detached window shows a single tab (from ?window=); the main window shows them all.
  const detachedView: Tab | null = parseDetachedView(location.search);
  const clientId = newClientId();
  let activeTab: MainTab = detachedView ?? "dashboard";
  let windowsAvailable = false;
  // This window's real Windows full screen (F11), PC app only; the state message confirms it.
  let windowFullscreen = false;
  // null while asking the server who we are; "phone" is a paired phone on the home Wi-Fi.
  let clientMode: ClientMode | null = null;
  let phoneAccess: PhoneAccessState = parsePhoneAccess(null);
  let phoneAccessRevision = 0;
  const oldBrowser = browserTooOld((property, value) => CSS.supports(property, value));
  let showPhonePanel = false;
  let shipImagesEnabled = true;
  /** When the PC last cleared its picture cache: part of the picture URL. */
  let shipImagesCleared = 0;
  let showSettings = false;
  let showFeedback = false;
  /** THEME MAKER: the theme to change, null for a new one; null while it is closed. */
  let themeMaker: { theme: MadeTheme | null } | null = null;
  /** The category SETTINGS opens on, when a button asks for one. */
  let settingsSection: SettingsSectionId | null = null;
  /** WELCOME: the first-start screen (the state's `welcome`), PC main window only. */
  let welcome = false;
  let welcomeSaving = 0;
  /** THE TOUR: the tab to go back to at its end; null while it is closed. PC main window only. */
  let tourFrom: MainTab | null = null;
  /** WHAT'S NEW: the recaps shown (none: closed), PC main window only. The state says once which version was seen last. */
  let news: readonly Recap[] = [];
  let newsKnown = false;
  /** TIPS: the tabs whose tip was not closed yet. */
  let tips: TipId[] = [];
  let wantedBlueprints: string[] = [];
  let wantedSound = true;
  let wantedSoundSaving = 0;
  // SOUNDS OFF: no alert nor chime plays by itself.
  let soundsOn = true;
  let soundsOnSaving = 0;
  let landingCalls: LandingCalls = NO_LANDING_CALLS;
  let landingCallsSaving = 0;
  let titles: TitleChoices = NO_TITLES;
  let titlesSaving = 0;
  /** The missions just accepted that can give a wanted blueprint, until closed or ended, and the wanted ones just
   * received, until closed; then all those looked at. */
  let wantedStrips: WantedNews[] = [];
  const wantedChecked = new Set<string>();
  let logbookPage: "sessions" | "stats" = "sessions";
  let blueprintsPage: "get" | "craft" = "get";
  /** Where the guide of LINK WITH SCMDB was left. */
  let linkStep: LinkStep = null;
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
  let externalRevisions: Record<RevisionKey, number> = { grid: 0, sounds: 0, controls: 0, huds: 0, crafting: 0, dashboards: 0 };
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
  let trade: TradeStatus | null = null;
  let tradeLists: Lists | null = null;
  // MY RUNS: what was bought and sold, and the sale just made.
  let traded: Traded | null = null;
  let runBook: Book = NO_BOOK;
  let sale: { id: string; at: number; news: ReturnType<typeof soldNews> } | null = null;
  // The jump whose "not enough fuel" the player closed.
  let farClosed: string | null = null;
  // Tanks nearly empty, and those whose strip the player closed: told again once filled and low again.
  let tanksLow: FuelKind[] = [];
  let tanksClosed: FuelKind[] = [];
  let streamDeck: StreamDeckState | null = null;
  let streamCard: StreamCardState | null = null;
  /** The app has the GALLERY: not yet in the builds for players (gallery.rs). */
  let galleryOffered = false;
  let account: AccountStatus | null = null;
  /** Kept mounted: the GALLERY adds panels through it. */
  let cockpitTab: CockpitTab | undefined;
  /** The HUD the GALLERY sends the player to, for the HUDS tab to show. */
  let hudToSee: { id: string; added?: string } | null = null;
  $: if (activeTab !== "huds") hudToSee = null;
  /** A window with one tab only shows what is in it. */
  const canSeeShared = (what: What): boolean =>
    detachedView ? what !== "theme" && detachedView === ({ hud: "huds", dashboard: "dashboard" }[what as string] ?? "cockpit") : what !== "dashboard" || !(detachedTabs as MainTab[]).includes("dashboard");
  /** What the GALLERY's tab opens on, for a button that leads there; `times`: it may be open already, on something else. */
  let galleryAt: { first: What | null; share: string | null; back: string | null; from: MainTab; times: number } = { first: null, share: null, back: null, from: "dashboard", times: 0 };
  function openGallery(first: What | null, back: string | null = null, share: string | null = null): void {
    galleryAt = { first, share, back, from: activeTab === "gallery" ? galleryAt.from : activeTab, times: galleryAt.times + 1 };
    activeTab = "gallery";
  }
  $: desk.gallery = galleryOffered && !detachedView && !isPhone ? (share) => openGallery("dashboard", "DASHBOARD", share) : null;
  function openTab(tab: MainTab): void {
    if (tab !== "gallery") activeTab = tab;
    else if (activeTab !== tab) openGallery(null);
  }
  function seeSharedHud(id: string, added?: string): void {
    activeTab = "huds";
    hudToSee = { id, added };
  }
  function seeShared(what: What, id: string, added?: string): void {
    if (what === "theme") return openSettings("appearance");
    if (what === "dashboard") {
      activeTab = "dashboard";
      return void desk.see(id);
    }
    cockpitTab?.see(what, id, added);
    activeTab = "cockpit";
  }
  let socialStatus: SocialStatus | null = null;
  /** Where the player is, for the MAP cards. */
  let here: Here = NOWHERE;
  let telemetrySeenSaving = false;
  let updateInstalling = false;
  let updateError = "";
  let windowError = "";
  let savedSounds: Record<SoundAlertId, StoredSoundAlert> = {};
  /** Alerts of the file that this version cannot use: they go back in it at each save. */
  let refusedSounds: object[] = [];
  let soundsReady = false;
  /** The file could not be read at all: the page only says so, and nothing is saved over it. */
  let soundsUnread = false;
  const SOUNDS_RETRY = 10_000;
  let soundSyncTimer: number | undefined;
  let soundSync: Promise<void> = Promise.resolve();
  let soundStatus = "LOADING SAVED ALERTS…";
  let soundStatusTone = "muted";
  let soundProfiles: SoundProfileSummary[] = [];
  let selectedSoundProfileId = "";
  let savingSoundProfile = false;
  let loadingSoundProfile = false;
  let frameCount = 0;
  let socket: WebSocket | null = null;
  let socketConnected = false;
  let showAddMenu = false;
  let notice = "LOCAL LAYOUT";
  const playingSounds: { audio: HTMLAudioElement; url: string }[] = [];
  const voicePlayer = createVoicePlayer((message) => setSoundStatus(`COULD NOT PLAY VOICE · ${message}`, true));
  const repeatTimers = new Map<SoundAlertId, number>();
  let activeRepeatAlertIds = new Set<SoundAlertId>();
  // When each alert last played by itself. Only the main window plays them: it tells the page open in its own window.
  let alertsPlayed: Record<SoundAlertId, number> = {};
  const playedChannel = new BroadcastChannel("alerts-played");
  playedChannel.onmessage = ({ data }) => {
    if (detachedView) {
      if (data !== "ask") alertsPlayed = data;
    } else if (data === "ask") playedChannel.postMessage(alertsPlayed);
  };
  // NAV mode turns the shields off: the low-shield alerts wait.
  const shieldWatch = createShieldWatch();
  const landingWatch = createLandingWatch();
  const titleWatch = createTitleWatch();
  const rewardWatch = createRewardWatch();

  $: availableCards = cardsFor(dashboardView).filter((card) => !grid.some((item) => item.id === card));
  $: placedCards = cardsFor(dashboardView).filter((card) => !availableCards.includes(card));
  // AUTO follows the player only when what they do changes, so a manual switch holds until then.
  $: followLocomotion(viewForLocomotion(values["actor.state.locomotion"]), dashboardAutoSwitch, editLayout || $deskHeld);
  // One of the player's own dashboards takes the place of the cards.
  $: desk.view = dashboardView;
  $: freeShown = activeTab === "dashboard" && !shownTabDetached && $deskOpen;
  /** A phone or a tablet that starts on another tab gets ready to draw the ship, once its page is quiet. */
  let shipWarmed = false;
  $: if (isPhone && $deskOpen && !freeShown && !shipWarmed) {
    shipWarmed = true;
    window.setTimeout(warm, 2500);
  }
  // DOM order follows the committed grid so cards are not re-inserted mid-drag.
  $: gridOrder = [...grid].sort((left, right) => left.y - right.y || left.x - right.x).map((item) => item.id);
  $: orderedGrid = gridOrder
    .map((id) => (previewGrid ?? grid).find((item) => item.id === id))
    .filter((item): item is GridItem => item !== undefined);
  // A tablet held upright and a phone lying down show the cards two by two (a phone held upright stacks them in one column).
  $: shownGrid = (upright || (isPhone && !wide)) && !editLayout ? portraitGrid(orderedGrid) : orderedGrid;
  // FULL SCREEN always fills the screen.
  $: fitted = fit && !dashboardFull && gridInteraction === null;
  $: gridRows = Math.max(1, bottomRow(shownGrid) + (editLayout && !fitted ? EDIT_SPARE_ROWS : 0));
  $: shownPreset = presetShown(dashboardView, { grid, fit }, mine[dashboardView], dashboardStyle);
  $: problems =
    statusTone === "good" && !editLayout
      ? new Map(shownGrid.map((item) => [item.id, item.id === "now" ? nowProblem(values) : cardProblem(item.id, values, weaponsProblem, item.look)]))
      : new Map<string, Problem>();
  // BRIDGE says in a card's title how it stands.
  $: statuses =
    statusTone === "good" && !editLayout && dashboardStyle === "bridge"
      ? new Map(shownGrid.map((item) => [item.id, cardStatus(item.id, values, { missions, injuries, fuel: fuelEstimate, here, now: Date.now() })]))
      : new Map<string, CardStatus | null>();
  $: fieldCount = Object.keys(values).length;
  // From the game's `game` frame (PTU and later): nothing in LIVE.
  $: gameChip = gameStatus(values);
  $: shipNow = shipReadout(values, statusTone === "good");
  $: performance = performanceParts(values);
  $: enabledSoundCount = Object.values(savedSounds).filter((sound) => sound.enabled && hasSound(sound)).length;
  $: customSoundRules = Object.values(savedSounds).filter(
    (sound): sound is StoredSoundAlert & { custom: true } => sound.custom === true
  );
  // The field list changes only when a field appears or changes kind, not with every value:
  // the alert pickers and the cockpit's pickers are built from it.
  let telemetryFields: TelemetryField[] = [];
  let telemetryFieldsKey = "";
  // A phone has no pickers.
  $: if (!isPhone) refreshTelemetryFields(values, customSoundRules);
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
  // The hidden cockpit stays mounted (unsaved edits) but does not follow the stream.
  $: cockpitShown = activeTab === "cockpit" && !shownTabDetached;
  let cockpitValues: TelemetryValues = {};
  $: if (cockpitShown) cockpitValues = values;
  // The previews of the HUDS and GALLERY tabs draw cards too: same data, only while it is shown.
  let hudsCardData: CardData = { ...cardDataNow(), ship: null };
  $: if ((activeTab === "huds" || activeTab === "gallery") && !shownTabDetached) {
    void [statusTone, fuelEstimate, shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, socialStatus];
    hudsCardData = { ...cardDataNow(), ship: shipProfile.ship };
  }
  let freeCardData: CardData = { ...cardDataNow(), ship: null };
  $: if (activeTab === "dashboard" && !shownTabDetached) {
    void [statusTone, fuelEstimate, shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, socialStatus, logbookStatus];
    freeCardData = { ...cardDataNow(), ship: shipProfile.ship };
  }
  let cockpitCardData = cardDataNow();
  $: if (cockpitShown) {
    void [statusTone, fuelEstimate, shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, socialStatus];
    cockpitCardData = cardDataNow();
  }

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
    desk.clientId = clientId;
    desk.turnTo = setDashboardView;
    desk.phone = clientMode === "phone";
    if (clientMode === "phone") {
      // A phone shows the dashboard and the cockpit buttons; everything else stays on the PC.
      if (!wide) wantedStyle = "original";
      activeTab = location.hash === "#dashboard" ? "dashboard" : location.hash === "#logbook" ? "logbook" : location.hash === "#blueprints" ? "blueprints" : location.hash === "#trade" ? "trade" : "cockpit";
      void loadGrid();
      void loadDashboards();
      connectSocket();
      return;
    }
    if (!detachedView) {
      if (location.hash === "#alerts") activeTab = "alerts";
      if (location.hash === "#cockpit") activeTab = "cockpit";
      if (location.hash === "#logbook") activeTab = "logbook";
      if (location.hash === "#blueprints") activeTab = "blueprints";
      if (location.hash === "#huds") activeTab = "huds";
      if (location.hash === "#gallery") activeTab = "gallery";
      if (location.hash === "#social") activeTab = "social";
      if (location.hash === "#trade") activeTab = "trade";
    }
    // A detached window only loads what its tab needs, so it never saves anything else.
    if (!detachedView || detachedView === "dashboard") void loadGrid();
    void loadDashboards();
    if (usesSounds) {
      void loadSavedSounds();
      void refreshSoundProfiles();
    }
    if (detachedView === "alerts") playedChannel.postMessage("ask");
    connectSocket();
  }

  /** Portrait and wider than a phone: a tablet held upright. */
  const UPRIGHT_QUERY = "(orientation: portrait) and (min-width: 721px)";
  let upright = window.matchMedia(UPRIGHT_QUERY).matches;
  /** The phone's page follows the PC's ORIGINAL or BRIDGE while its screen is wide. */
  let wide = window.matchMedia(WIDE_QUERY).matches;
  let pcStyle: DashboardStyleId | null = null;

  function followStyle() {
    if (pcStyle !== null) showDashboardStyle(isPhone && !wide ? "original" : pcStyle);
  }

  onMount(() => {
    void startApp();
    const uprightMedia = window.matchMedia(UPRIGHT_QUERY);
    const onTurn = () => (upright = uprightMedia.matches);
    uprightMedia.addEventListener("change", onTurn);
    const wideMedia = window.matchMedia(WIDE_QUERY);
    const onWide = () => {
      wide = wideMedia.matches;
      if (isPhone) followStyle();
    };
    wideMedia.addEventListener("change", onWide);
    const motionMedia = window.matchMedia(REDUCED_MOTION_QUERY);
    const onMotion = () => (reducedBySystem = motionMedia.matches);
    motionMedia.addEventListener("change", onMotion);

    return () => {
      uprightMedia.removeEventListener("change", onTurn);
      wideMedia.removeEventListener("change", onWide);
      motionMedia.removeEventListener("change", onMotion);
      window.clearTimeout(powerUpTimer);
      letScreenSleep?.();
      stopAllRepeatingSounds();
      socket?.close();
      stopPlayingSounds();
      playedChannel.close();
    };
  });

  $: isPhone = clientMode === "phone";

  // A phone or tablet is a second screen: it stays on while the page is linked to the PC, and may
  // sleep once the PC is gone (a full-screen view keeps it on by itself).
  let letScreenSleep: (() => void) | null = null;
  $: if (isPhone && socketConnected) letScreenSleep ??= keepScreenOn();
  else {
    letScreenSleep?.();
    letScreenSleep = null;
  }

  // TRADE: UEX's lists stay on the PC, read by the page only while something shows them.
  $: tradeOn = trade?.enabled === true;
  $: if (trade && !tradeOn) tradeLists = null;
  $: tanksWatched = tradeOn && !detachedView && statusTone === "good";
  $: followTanks(values, tanksWatched);
  $: tankShown = !tanksWatched ? null : tanksLow.filter((kind) => !tanksClosed.includes(kind) && tankLevel(values, kind) !== null).sort((a, b) => tankLevel(values, a)! - tankLevel(values, b)!)[0] ?? null;
  $: tankStrip = tankShown && fuelAdvice(tradeLists, tankShown, tankLevel(values, tankShown)!, here);
  $: tradeShown =
    tradeOn && !shownTabDetached && (activeTab === "trade" || tankShown !== null || farJump !== null || (activeTab === "dashboard" && shownGrid.some((item) => item.id === "trade")));
  $: void loadTrade(tradeShown ? trade!.revision : null);
  $: tradeShip = tradeLists && shipNamed(tradeLists, gameName(itemNames, values["vehicle.state.class_name"])?.name);
  // The game sends it as text.
  $: tradeBalance = values["actor.state.uec_balance"] == null || Number.isNaN(Number(values["actor.state.uec_balance"])) ? null : Number(values["actor.state.uec_balance"]);
  $: tradeShipName = gameName(itemNames, values["vehicle.state.class_name"])?.name ?? null;

  // MY RUNS: read again when something was bought or sold.
  $: void loadRuns(logbookStatus?.trades ?? null);
  $: runBook = traded ? makeBook(traded.trades, pricesOf(tradeLists, traded.names)) : NO_BOOK;
  $: sessionSince = logbookStatus?.session ? Date.parse(logbookStatus.session.started) : null;
  $: tellSale(runBook);

  let runsAsked: number | null = null;
  let runsTimer = 0;
  let runsWait = 0;
  async function loadRuns(revision: number | null, again = false): Promise<void> {
    if (revision === null || (revision === runsAsked && !again)) return;
    runsAsked = revision;
    window.clearTimeout(runsTimer);
    let read: Traded | null = null;
    try {
      const response = await fetch("/api/runs", { cache: "no-store" });
      read = response.ok ? parseTraded(await response.json()) : null;
    } catch {
      // asked again below
    }
    if (revision !== runsAsked) return;
    if (read && differs(traded, read)) traded = read;
    // The goods' names are still being read, or the app did not answer: less and less often, should it never end.
    runsWait = again ? Math.min(runsWait * 2, 5 * 60_000) : 5_000;
    if (!read || read.reading) runsTimer = window.setTimeout(() => void loadRuns(runsAsked, true), runsWait);
  }

  /** A sale is told once its money came, or at once when the game does not say the balance. Never an old one. */
  const SALE_NEW = 2 * 60_000;
  const SALE_SHOWN = 45_000;
  let saleTimer = 0;
  let saleTold = "";
  function tellSale(book: Book): void {
    const run = book.runs[0];
    if (!run || !traded || detachedView || Date.now() - run.at > SALE_NEW || !(run.sure || tradeBalance === null)) return;
    const told = `${run.id}/${run.at}`;
    if (told === saleTold || (traded.reading && !traded.names[run.good])) return;
    saleTold = told;
    sale = { id: run.id, at: run.at, news: soldNews(run, traded.names[run.good] ?? "goods") };
    window.clearTimeout(saleTimer);
    saleTimer = window.setTimeout(() => (sale = null), SALE_SHOWN);
  }

  function seeRuns(): void {
    sale = null;
    showRuns();
    activeTab = "trade";
  }

  /** What went wrong, or null. */
  async function setGone(loads: Load[], gone: boolean): Promise<string | null> {
    const trades = loads.flatMap((load) => load.trades.map(({ session, key }) => ({ session, at: key })));
    try {
      const response = await fetch("/api/runs/gone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gone, trades }) });
      return response.ok ? null : await responseErrorMessage(response);
    } catch {
      return "The app does not answer.";
    }
  }

  // A jump being prepared that the quantum tank is too short for.
  $: farJump = detachedView || statusTone !== "good" || !fuelEstimate.range ? null : tooFar(tradeLists, fuelEstimate.range, here, values["vehicle.state.quantum_travel.remaining_distance_m"]);
  $: if (here.jump?.phase !== "aligning") farClosed = null;

  function followTanks(current: TelemetryValues, watched: boolean): void {
    const specs = specsFor(shipSpecs, current["vehicle.state.class_name"]);
    // A small ship without a quantum tank is not out of fuel.
    const next = watched ? lowTanks(current, tanksLow).filter((kind) => !specs || specs[kind] !== null) : tanksLow;
    if (differs(tanksLow, next)) tanksLow = next;
    if (tanksClosed.some((kind) => !next.includes(kind))) tanksClosed = tanksClosed.filter((kind) => next.includes(kind));
  }

  /** Asking also makes the PC read UEX again when its lists are old: once in a while as long as they are shown. */
  let tradeAsked: number | null = null;
  let tradeTimer = 0;
  async function loadTrade(revision: number | null, again = false): Promise<void> {
    if (revision === tradeAsked && !again) return;
    tradeAsked = revision;
    window.clearTimeout(tradeTimer);
    if (revision === null) return;
    tradeTimer = window.setTimeout(() => void loadTrade(tradeAsked, true), 10 * 60_000);
    try {
      const response = await fetch("/api/trade", { cache: "no-store" });
      const lists = response.ok ? parseLists(await response.json()) : null;
      if (lists && tradeOn) tradeLists = lists;
    } catch {
      // The last lists stay; asked again later.
    }
  }

  /** What went wrong, or null. */
  async function setTrade(enabled: boolean): Promise<string | null> {
    try {
      const response = await fetch("/api/trade/enable", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }) });
      return response.ok ? null : await responseErrorMessage(response);
    } catch {
      return "The app does not answer.";
    }
  }

  function seeFuel(kind: FuelKind): void {
    showFuel(kind);
    activeTab = "trade";
  }
  /** The values shown are the last ones received: the game sends nothing more, or the app is cut from it. */
  $: oldValues = statusTone !== "good" && frameCount > 0;
  $: document.documentElement.toggleAttribute("data-old-values", oldValues);
  // A game that is only stuck (a long loading) goes on by itself: the page does not move for it.
  $: watchConnection(statusTone === "good" || (oldValues && connectionActive), socketConnected && !connectionActive && !waitingForGame);
  $: usesSounds = !isPhone && (!detachedView || detachedView === "alerts");
  $: shownTabDetached = !detachedView && !isPhone && (detachedTabs as MainTab[]).includes(activeTab);
  $: activeTabDirty =
    (activeTab === "cockpit" && cockpitDirty) ||
    (activeTab === "huds" && hudDirty) ||
    (activeTab === "dashboard" && (editLayout || $deskDirty));

  function applyRevisions(raw: unknown): void {
    const result = changedElsewhere(knownRevisions, parseRevisions(raw), clientId);
    knownRevisions = result.known;
    for (const key of result.changed) {
      if (key === "grid" && !editLayout && (!detachedView || detachedView === "dashboard")) void loadGrid();
      if (key === "dashboards" && desk.page !== "edit") void loadDashboards();
      if (key === "sounds" && usesSounds) void loadSavedSounds();
      if (key === "controls" || key === "huds" || key === "crafting") {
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
      event.defaultPrevented || (event.key === "Escape" && (dashboardFull || showAddMenu || showSettings || showFeedback || themeMaker !== null || welcome || tourFrom !== null || news.length > 0 || gridInteraction !== null || document.querySelector(":popover-open") !== null));
    const want = fullscreenKey(event.key, usedElsewhere, windowFullscreen);
    if (want === null) return;
    event.preventDefault();
    void setWindowFullscreen(want);
  }

  async function openTabWindow(tab: MainTab): Promise<void> {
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

  function followTextSize(): void {
    const id = (isPhone && ownTextSize) || pcTextSize;
    if (id !== textSizeId) showTextSize(id);
  }

  function leaveOwnText(event: Event): void {
    if (event instanceof KeyboardEvent ? event.key === "Escape" : !ownTextMenu?.contains(event.target as Node)) ownTextOpen = false;
  }

  function setOwnTextSize(id: TextSizeId | null): void {
    ownTextSize = id;
    storeOwnTextSize(id);
    followTextSize();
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
      return themeText(localStorage.getItem("app-theme"));
    } catch {
      return DEFAULT_APP_THEME;
    }
  }

  /** Its id, or the text of one of the player's own. */
  function showAppTheme(id: string): void {
    appThemeId = themeText(id);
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
        body: JSON.stringify({ theme: appTheme(appThemeId).id })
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
  $: tip = clientMode === "pc" && !shownTabDetached && tourFrom === null ? (tips.find((id) => id === activeTab) ?? null) : null;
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
  $: updateBlocked = cockpitDirty || hudDirty || editLayout || $deskDirty;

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

  async function closeTabWindow(tab: MainTab): Promise<void> {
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

  /** The phone's page was connected once: the next time, the PC may run another version. */
  let metPc = false;
  let reloading = false;
  /** The PC serves a newer page than this one: UPDATE on the ↻ button. */
  let pageUpdated = false;

  function reloadPage(): void {
    history.replaceState(null, "", `#${activeTab}`);
    location.reload();
  }

  /** Is this page still the PC's? With `follow` (the PC app came back), takes the new one, once no LOGBOOK note is half written. */
  async function lookForNewPage(follow: boolean): Promise<void> {
    try {
      const response = await fetch("/", { cache: "no-store" });
      if (!response.ok) return;
      pageUpdated = pageChanged(await response.text(), document.head.innerHTML);
    } catch {
      return; // Not reachable again: the next connection asks.
    }
    if (!follow || !pageUpdated || reloading) return;
    reloading = true;
    while (document.querySelector('[data-unsaved="true"]')) await new Promise((resolve) => setTimeout(resolve, 2000));
    reloading = false;
    reloadPage();
  }

  const phoneStates = newestOnly(showState, (light) => document.documentElement.classList.toggle("lighter", light));

  /** Everything the page shows, from the PC. */
  function showState(event: MessageEvent): void {
    try {
      const message = JSON.parse(String(event.data)) as Record<string, unknown>;
      if (message.type !== "state") return;
      const nextValues = isTelemetryValues(message.values) ? message.values : {};
      const nextFrameCount = typeof message.frameCount === "number" ? message.frameCount : frameCount;
      const nextStatusTone = typeof message.statusTone === "string" ? message.statusTone : statusTone;
      // Before the alerts: the first message already says whether they may play.
      if (soundsOnSaving === 0) showSoundsOn(message.alertSounds !== false);
      const nextLandingCalls = parseLandingCalls(message.landingCalls);
      if (landingCallsSaving === 0 && differs(landingCalls, nextLandingCalls)) landingCalls = nextLandingCalls;
      // Alert sounds only play from the main window on the PC, never twice.
      if (detachedView || isPhone) {
        // no alert playback here
      } else if (nextStatusTone === "good" && nextFrameCount > frameCount) {
        shieldWatch.update(nextValues);
        const landingCall = landingWatch.update(nextValues, landingCalls.heights);
        if (landingCall && landingCalls.enabled && soundsOn && !saidByAlert(landingCall.line)) sayLanding(landingCall);
        if (soundsOn && !loadingSoundProfile) {
          const soundRules = Object.values(savedSounds);
          updateRepeatingAlerts(nextValues, soundRules);
          for (const alertId of detectSoundAlerts(values, nextValues, soundRules)) {
            const sound = savedSounds[alertId];
            if (
              sound?.enabled &&
              !shieldWatch.quiet(sound) &&
              !(sound.repeat && isSoundAlertConditionActive(nextValues, sound))
            ) soundAlert(alertId);
          }
        }
      } else if (nextStatusTone !== "good") {
        stopAllRepeatingSounds();
      }
      // ANIMATIONS: the cards power up when values start arriving (again).
      const frameArrived = nextStatusTone === "good" && nextFrameCount > frameCount;
      if (nextStatusTone !== "good" && message.connectionActive !== true) streamLive = false;
      else if (frameArrived && !streamLive) {
        streamLive = true;
        startPowerUp();
      }
      const previousValues = values;
      values = nextValues;
      if (nextStatusTone === "good") {
        fuelTracker.update(Date.now(), nextValues["vehicle.state.class_name"], nextValues[HYDROGEN_PATH]);
      }
      const nextShipSpecs = parseShipSpecs(message.shipSpecs);
      if (differs(shipSpecs, nextShipSpecs)) shipSpecs = nextShipSpecs;
      const nextFuel = {
        hydrogenMinutes: fuelTracker.hydrogenMinutes(),
        hydrogen: nextStatusTone === "good" ? hydrogenLeft(nextValues, nextShipSpecs, parseHydrogenUse(message.hydrogenUse)) : fuelEstimate.hydrogen,
        range: nextStatusTone === "good" ? quantumRange(nextValues, nextShipSpecs, parseQuantumUse(message.quantumUse)) : fuelEstimate.range
      };
      if (differs(fuelEstimate, nextFuel)) fuelEstimate = nextFuel;
      statusText = typeof message.statusText === "string" ? message.statusText : statusText;
      statusTone = nextStatusTone;
      logActive = message.logActive === true;
      connectionActive = message.connectionActive === true;
      waitingForGame = message.waitingForGame === true;
      windowsAvailable = message.windowsAvailable === true;
      galleryOffered = message.gallery === true;
      const nextAccount = parseAccount(message.account);
      if (differs(account, nextAccount)) account = nextAccount;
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
      const nextTrade = parseTradeStatus(message.trade);
      if (differs(trade, nextTrade)) trade = nextTrade;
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
      const nextDamaged = damaged && damagedNotices(parseDamaged(message.damagedSettings));
      if (differs(damaged, nextDamaged)) damaged = nextDamaged;
      const nextRestored = restoredRead ? null : restoredNotice(message.restored);
      if (differs(restored, nextRestored)) restored = nextRestored;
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
      if (textSizeSaving === 0) {
        pcTextSize = textSize(message.textSize);
        followTextSize();
      }
      if (mapStyleSaving === 0) mapStyle.set(mapStyleOf(message.mapStyle));
      if (dashboardStyleSaving === 0) {
        pcStyle = dashboardStyleOf(message.dashboardStyle);
        followStyle();
      }
      if (typeof message.appTheme === "string" && message.appTheme !== appThemeId && appThemeSaving === 0) showAppTheme(message.appTheme);
      shipImagesCleared = typeof message.shipImagesCleared === "number" ? message.shipImagesCleared : 0;
      if (!isPhone && !detachedView) makeShape(message.shapeWanted);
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
      const nextTitles = parseTitles(message.titles);
      if (titlesSaving === 0 && differs(titles, nextTitles)) titles = nextTitles;
      // From the main window only, like the alerts, whose voices it waits for.
      if (detachedView || isPhone) {
        // no title here
      } else if (nextStatusTone !== "good") {
        titleWatch.reset();
        rewardWatch.reset();
      } else if (frameArrived) {
        const status = gameStatus(nextValues);
        const away = status === "MAIN MENU" || status === "LOADING";
        if (away) rewardWatch.reset();
        const earned = away ? [] : rewardWatch.update({ missions: nextMissions, balance: nextValues["actor.state.uec_balance"] }, titles, Date.now());
        const facts = { values: nextValues, here: nextHere, placeKind: message.placeKind, names: parseItemNames(message.itemNames), specs: nextShipSpecs, away, earned };
        const title = titleWatch.update(facts, titles, Date.now(), voicePlayer.busy || playingSounds.length > 0 || status !== null);
        if (title) void showTitle(title);
      }
      const nextInjuries = parseInjuries(message.injuries);
      if (differs(injuries, nextInjuries)) injuries = nextInjuries;
      const nextItemNames = parseItemNames(message.itemNames);
      if (differs(itemNames, nextItemNames)) itemNames = nextItemNames;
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
  }

  function connectSocket(): void {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${location.host}/ws`);
    socket.addEventListener("open", () => {
      socketConnected = true;
      if (isPhone) void lookForNewPage(metPc);
      metPc = true;
    });
    // A phone or a tablet takes the newest one, as often as it can: pace.ts.
    socket.addEventListener("message", (event) => (isPhone ? phoneStates.give(event) : showState(event)));
    socket.addEventListener("close", () => {
      phoneStates.forget();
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
    let refused: object[] = [];
    try {
      const response = await fetch("/api/sound-alerts");
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const payload = (await response.json()) as { profile?: unknown };
      if (payload.profile) {
        ({ alerts: sounds, refused } = parseSoundProfileData(payload.profile));
        await replaceSoundAlerts(sounds);
      } else {
        sounds = await loadSoundAlerts();
        if (sounds.length) queueSoundSync();
      }
    } catch (error) {
      soundsReady = false;
      soundsUnread = true;
      setSoundStatus(`COULD NOT LOAD SAVED ALERTS · ${String(error instanceof Error ? error.message : error)}`, true);
      window.setTimeout(() => void loadSavedSounds(), SOUNDS_RETRY);
      return;
    }
    const next: Record<SoundAlertId, StoredSoundAlert> = {};
    for (const sound of sounds) next[sound.id] = sound;
    savedSounds = next;
    refusedSounds = refused;
    soundsReady = true;
    soundsUnread = false;
    const soundCount = sounds.filter(hasSound).length;
    const loaded = soundCount || refused.length ? `${soundCount} ${soundCount === 1 ? "ALERT" : "ALERTS"} LOADED` : "";
    setSoundStatus(loaded + refusedText(refused.length), refused.length > 0);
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
      const profile = await createSoundProfileData("Current alerts", Object.values(savedSounds), refusedSounds);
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

  /** With a name: a new profile. Without: over the one chosen. */
  async function saveSoundProfile(newName?: string): Promise<void> {
    const chosen = soundProfiles.find((profile) => profile.id === selectedSoundProfileId);
    const name = newName ?? chosen?.name;
    if (!name) return;
    try {
      if (newName === undefined && !window.confirm(`Update the saved profile "${name}"?`)) return;
      savingSoundProfile = true;
      const profile = await createSoundProfileData(name, Object.values(savedSounds), refusedSounds);
      const response = await fetch("/api/sound-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: newName === undefined ? selectedSoundProfileId : undefined,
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
      refusedSounds = profile.refused;
      queueSoundSync();
      setSoundStatus(`PROFILE LOADED · ${profile.name}${refusedText(profile.refused.length)}`, profile.refused.length > 0);
    } catch (error) {
      setSoundStatus(`COULD NOT LOAD PROFILE · ${String(error)}`, true);
    } finally {
      loadingSoundProfile = false;
    }
  }

  function selectSound(alertId: SoundAlertId, file: File): void {
    if (file.type && !file.type.startsWith("audio/")) {
      setSoundStatus("PLEASE CHOOSE AN AUDIO FILE", true);
      return;
    }

    const sound: StoredSoundAlert = {
      ...savedSounds[alertId],
      id: alertId,
      fileName: file.name,
      audio: file,
      enabled: enabledWithSound(alertId)
    };
    delete sound.voice;
    savedSounds = { ...savedSounds, [alertId]: sound };
    void storeSound(sound)
      .then(() => setSoundStatus(`SAVED · ${file.name}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND · ${String(error)}`, true));
  }

  /** The first sound turns an alert on; another one leaves its switch as it is. */
  function enabledWithSound(alertId: SoundAlertId): boolean {
    const sound = savedSounds[alertId];
    return !hasSound(sound) || sound.enabled;
  }

  /** A spoken line replaces the audio file. */
  function setSoundVoice(alertId: SoundAlertId, voice: VoiceChoice): void {
    const updated: StoredSoundAlert = { ...savedSounds[alertId], id: alertId, voice, enabled: enabledWithSound(alertId) };
    delete updated.audio;
    delete updated.fileName;
    persistSoundRule(updated, `VOICE SAVED · ${soundName(updated, myVoiceLines)}`);
    playSound(updated);
  }

  function showSoundsOn(on: boolean): void {
    if (on === soundsOn) return;
    soundsOn = on;
    if (on) return;
    stopAllRepeatingSounds();
    stopPlayingSounds();
  }

  async function setSoundsOn(on: boolean): Promise<void> {
    showSoundsOn(on);
    soundsOnSaving += 1;
    await saveChoice("/api/alert-sounds", { enabled: on });
    soundsOnSaving -= 1;
  }

  /** An alert that plays by itself, not one the player listens to. */
  function soundAlert(alertId: SoundAlertId): void {
    if (!hasSound(savedSounds[alertId])) return;
    alertsPlayed = { ...alertsPlayed, [alertId]: Date.now() };
    playedChannel.postMessage(alertsPlayed);
    playSound(savedSounds[alertId]);
  }

  async function setLandingCalls(next: LandingCalls): Promise<void> {
    landingCalls = next;
    landingCallsSaving += 1;
    await saveChoice("/api/landing-calls", next);
    landingCallsSaving -= 1;
  }

  async function setTitles(next: TitleChoices): Promise<void> {
    titles = next;
    titlesSaving += 1;
    await saveChoice("/api/titles", next);
    titlesSaving -= 1;
  }

  async function showTitle(title: Title): Promise<void> {
    try {
      await postUpdates("/api/titles/show", { title });
    } catch (problem) {
      notice = `TITLES · ${problem instanceof Error ? problem.message : String(problem)}`;
    }
  }

  /** The player's own TOUCHDOWN alert already says it. */
  function saidByAlert(line: string): boolean {
    return line === "touchdown" && Object.values(savedSounds).some((rule) => rule.fieldPath === LANDED && rule.enabled && hasSound(rule));
  }

  function sayLanding({ line, warning }: LandingCall, latest = line.startsWith("height-")): void {
    voicePlayer.play({
      key: `landing-${line}`,
      url: voiceUrl({ line, speaker: landingCalls.speaker }),
      level: voiceLine(line)?.level ?? "info",
      // The chime before each height would make it late.
      style: landingCalls.style === "chime" && !warning ? "plain" : landingCalls.style,
      twice: false,
      volume: landingCalls.volume / 100,
      latest
    });
  }

  /** LISTEN: the end of a landing, one line after the other. */
  function listenToLanding(): void {
    sayLanding({ line: "check-gear", warning: true });
    for (const height of landingCalls.heights.slice(-3)) sayLanding({ line: `height-${height}`, warning: false }, false);
    sayLanding({ line: "touchdown", warning: false }, false);
  }

  function playSound(sound: StoredSoundAlert): void {
    if (sound.voice) {
      voicePlayer.play({
        key: sound.id,
        url: voiceUrl(sound.voice),
        level: voiceLine(sound.voice.line)?.level ?? "info",
        style: sound.voice.style,
        twice: sound.voice.twice === true,
        volume: (sound.volume ?? 80) / 100
      });
      setSoundStatus(`PLAYING · ${soundName(sound, myVoiceLines)}`);
      return;
    }
    if (!sound.audio) return;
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
      soundAlert(alertId);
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
      soundAlert(rule.id);
      scheduleSoundRepeat(rule.id);
    }
  }

  function persistSoundRule(rule: StoredSoundAlert, successMessage: string): void {
    // Its timer starts again with what was changed.
    stopRepeatingSound(rule.id);
    savedSounds = { ...savedSounds, [rule.id]: rule };
    void storeSound(rule)
      .then(() => setSoundStatus(successMessage))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE ALERT · ${String(error)}`, true));
  }

  function deleteSound(ruleId: SoundAlertId): void {
    stopRepeatingSound(ruleId);
    void deleteStoredSound(ruleId)
      .then(() => {
        const next = { ...savedSounds };
        delete next[ruleId];
        savedSounds = next;
        setSoundStatus("ALERT DELETED");
      })
      .catch((error: unknown) => setSoundStatus(`COULD NOT REMOVE ALERT · ${String(error)}`, true));
  }

  /** What the cockpit's dashboard cards need besides the values. */
  function cardDataNow() {
    return { live: statusTone === "good", fuelEstimate, shipImages: shipImagesEnabled, shipImagesCleared, missions, injuries, itemNames, shipSpecs, here, members: socialStatus?.members ?? null, session: logbookStatus?.session ?? null };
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

  function standardLayouts(style: DashboardStyleId): Record<DashboardView, Layout> {
    return { ship: presetLayout("ship", "STANDARD", style), foot: presetLayout("foot", "STANDARD", style) };
  }

  /** The saved layout of a view and the player's own preset; null for the one never saved. */
  async function fetchLayout(view: DashboardView, style: DashboardStyleId): Promise<{ saved: Layout | null; mine: Layout | null }> {
    const response = await fetch(`/api/grid?view=${view}&style=${style}`);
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

  /** Both views of the wanted style; each fills its own slot, and `grid` follows the view shown. */
  async function loadGrid(): Promise<void> {
    const style = wantedStyle;
    const standard = standardLayouts(style);
    let next = { layouts: standard, mine: { ship: null, foot: null } as Record<DashboardView, Layout | null>, notice: "" };
    try {
      const [ship, foot] = await Promise.all([fetchLayout("ship", style), fetchLayout("foot", style)]);
      const older = ship.saved || style !== "original" ? null : await loadLegacyLayout();
      next = {
        layouts: { ship: ship.saved ?? older ?? standard.ship, foot: foot.saved ?? standard.foot },
        mine: { ship: ship.mine, foot: foot.mine },
        notice: ship.saved || foot.saved ? "LAYOUT LOADED" : ""
      };
    } catch (error) {
      notice = `DEFAULT LAYOUT · ${String(error)}`;
      // The same style again (a change made elsewhere): what is shown is better than nothing.
      if (style === dashboardStyle) return;
    }
    if (style !== wantedStyle) return; // another one was chosen meanwhile
    dashboardStyle = style;
    ({ layouts, mine } = next);
    undo = { ship: [], foot: [] };
    ({ grid, fit } = layouts[dashboardView]);
    if (next.notice) notice = next.notice;
  }

  /** The player's own dashboards, in the window that has the DASHBOARD tab. */
  async function loadDashboards(): Promise<void> {
    if (!detachedView || detachedView === "dashboard") await desk.load();
  }

  /** A phone waits for its ship in 3D (ship_images.rs): this page makes it, and tries again later when it could not. */
  let shapeAsked = "";
  function makeShape(wanted: unknown): void {
    const { ship, down } = (wanted ?? {}) as { ship?: unknown; down?: unknown };
    const asked = typeof ship === "string" ? `${ship} ${down === true}` : "";
    if (asked === shapeAsked) return;
    shapeAsked = asked;
    if (typeof ship !== "string") return;
    void import("./ships3d/holo")
      .then(({ shipShape }) => shipShape(ship, down === true))
      .catch(() => null)
      .then((made) => {
        if (!made) window.setTimeout(() => (shapeAsked = ""), 5 * 60_000);
      });
  }

  /** Shows a style: its layouts are read first, so the cards of one never show in the other. */
  function showDashboardStyle(id: DashboardStyleId): void {
    if (id === wantedStyle) return;
    wantedStyle = id;
    storeDashboardStyle(id);
    // Chosen in another window while this one was being edited: every change is saved already.
    if (editLayout) toggleEditLayout();
    if (!detachedView || detachedView === "dashboard") void loadGrid();
  }

  async function setDashboardStyle(id: DashboardStyleId): Promise<void> {
    showDashboardStyle(id);
    dashboardStyleSaving += 1;
    try {
      const response = await fetch("/api/dashboard-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: id })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
    } catch (problem) {
      notice = `STYLE · ${String(problem instanceof Error ? problem.message : problem)}`;
    } finally {
      dashboardStyleSaving -= 1;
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
      const response = await fetch(`/api/grid?view=${view}&style=${dashboardStyle}${asMine ? "&mine=1" : ""}`, {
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
    if (name !== "MINE") changeLayout(presetLayout(dashboardView, name, dashboardStyle));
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
    if (view === dashboardView || editLayout || gridInteraction !== null || desk.page === "edit") return;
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

  function startTour(): void {
    showSettings = false;
    tourFrom = activeTab;
  }

  /** Seen to its end, it said what the TIPS say. */
  function closeTour(finished: boolean): void {
    if (tourFrom) openTab(tourFrom);
    tourFrom = null;
    if (finished && tips.length) void setTips([]);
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
    if (wantedSound && soundsOn && found.some((strip) => !strip.received)) playWantedChime();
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

  function seeBlueprints(): void {
    blueprintsPage = "get";
    activeTab = "blueprints";
  }

  function seeWanted(id: string): void {
    wantedStrips = wantedStrips.filter((strip) => strip.id !== id);
    seeBlueprints();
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
    leaveDashboardFull = openFullView(quitDashboardFull);
  }

  /** The player leaves it: ✕, Esc, or the phone's back gesture. */
  function quitDashboardFull() {
    keepPhoneFull(false);
    closeDashboardFull();
  }

  function closeDashboardFull() {
    dashboardFull = false;
    const leave = leaveDashboardFull;
    leaveDashboardFull = null;
    leave?.();
  }

  // Leaving the dashboard tab (or losing it to its own window) leaves the full screen too.
  $: if (dashboardFull && (activeTab !== "dashboard" || shownTabDetached)) closeDashboardFull();

  /** The phone's page: FULL SCREEN goes on from tab to tab, until the player leaves it. */
  let phoneFull = false;
  let cockpitFull = false;
  /** COCKPIT has pages to show alone: not while its panels are edited. */
  let cockpitCanFull = false;
  let browserFull = document.fullscreenElement !== null;

  /** The phone's FULL SCREEN, at the same place on every tab: LOGBOOK, BLUEPRINTS and TRADE show their usual page in it. */
  function pressPhoneFull() {
    if (activeTab === "cockpit") cockpitTab?.setFull(true);
    else if (activeTab === "dashboard") openDashboardFull();
    else if (browserFull) void document.exitFullscreen().catch(() => {});
    else {
      keepPhoneFull(true);
      void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => keepPhoneFull(false));
    }
  }

  function keepPhoneFull(on: boolean) {
    phoneFull = on;
    holdFullscreen(on);
  }

  function onCockpitFull(on: boolean) {
    cockpitFull = on;
    if (!on) keepPhoneFull(false);
  }

  function showPhoneTab(tab: PhoneTab) {
    if (tab === activeTab) return;
    const full = activeTab === "cockpit" ? cockpitFull : phoneFull || dashboardFull;
    keepPhoneFull(full);
    activeTab = tab;
    if (tab === "cockpit" && cockpitFull !== full) cockpitTab?.setFull(full);
    if (tab === "dashboard" && full && ($deskOpen || shownGrid.length > 0)) openDashboardFull();
  }

  /** On another PC's keyboard, ← → change the tab and ↑ ↓ the cockpit's page. A field, a list or a slider keeps its arrows. */
  function onPhoneKey(event: KeyboardEvent) {
    if (!isPhone || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable], [role=slider], [role=listbox], [role=menu], [role=dialog][aria-modal=true]")) return;
    const step = pageStepByKey(event.key);
    if (step !== 0) {
      if (activeTab === "cockpit" && cockpitTab?.turnPage(step)) event.preventDefault();
      return;
    }
    const tab = phoneTabByKey(activeTab, event.key);
    if (!tab) return;
    event.preventDefault();
    const onTabs = document.activeElement?.closest(".phone-tabs, .full-tabs") != null;
    showPhoneTab(tab);
    if (onTabs) void tick().then(() => document.querySelector<HTMLElement>(".full-tabs .active, .phone-tabs .active")?.focus());
  }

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
    onPhoneKey(event);
    if (event.key === "Escape") {
      if (dashboardFull) quitDashboardFull();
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

<svelte:document
  onpointerdown={ownTextOpen ? leaveOwnText : undefined}
  onkeydown={ownTextOpen ? leaveOwnText : undefined}
  onvisibilitychange={() => {
    // Safari pauses a page out of sight: the PC may have been updated meanwhile.
    if (isPhone && document.visibilityState === "visible") void lookForNewPage(false);
  }}
  onfullscreenchange={() => {
    browserFull = document.fullscreenElement !== null;
    // Left from a tab without a full-screen view of its own.
    if (phoneFull && !document.fullscreenElement) keepPhoneFull(false);
  }}
/>

{#snippet sheetTop()}
  <nav class="full-tabs in-sheet" aria-label="Sections">
    {#each PHONE_TABS as tab (tab)}
      <button class:active={activeTab === tab} aria-current={activeTab === tab ? "page" : undefined} onclick={() => { desk.menu = false; showPhoneTab(tab); }}>{TAB_NAMES[tab]}</button>
    {/each}
  </nav>
  {@render viewSwitch()}
{/snippet}

{#snippet fullTabs()}
  <nav class="full-tabs" aria-label="Sections">
    {#each PHONE_TABS as tab (tab)}
      <button class:active={activeTab === tab} aria-current={activeTab === tab ? "page" : undefined} onclick={() => showPhoneTab(tab)}>{TAB_NAMES[tab]}</button>
    {/each}
  </nav>
{/snippet}

{#if showPhonePanel && clientMode === "pc"}
  <PhoneAccessPanel revision={phoneAccessRevision} onclose={() => (showPhonePanel = false)} />
{/if}

{#if themeMaker && clientMode === "pc"}
  <ThemeMaker
    theme={themeMaker.theme}
    look={wornBase(appThemeId)}
    shipImages={shipImagesEnabled}
    {shipImagesCleared}
    onsaved={(theme) => { themeMaker = null; void setAppTheme(lookText(theme)); openSettings("appearance"); }}
    onclose={() => { themeMaker = null; openSettings("appearance"); }}
  />
{/if}

{#if showSettings && clientMode === "pc"}
  <SettingsPanel
    startSection={settingsSection}
    connection={connectionFields}
    {appThemeId}
    onapptheme={(id) => void setAppTheme(id)}
    shipImages={shipImagesEnabled}
    onshipimages={(enabled) => void setShipImages(enabled)}
    {trade}
    ontrade={setTrade}
    {update}
    {telemetrySchema}
    {streamDeck}
    {updateBlocked}
    {galleryOffered}
    {account}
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
    ontour={startTour}
    onnews={() => { showSettings = false; news = RECAPS.slice(0, 1); }}
    {textSizeId}
    ontextsize={(id) => void setTextSize(id)}
    onmapstyle={(id) => void setMapStyle(id)}
    dashboardStyle={wantedStyle}
    ondashboardstyle={(id) => void setDashboardStyle(id)}
    sessionEnd={sessionEndEnabled}
    onsessionend={(enabled) => void setSessionEnd(enabled)}
    ontips={() => void setTips([...TIP_IDS])}
    onfeedback={() => { showSettings = false; showFeedback = true; }}
    animations={animationsEnabled}
    onanimations={(enabled) => void setAnimations(enabled)}
    onclose={() => (showSettings = false)}
    onmaketheme={(theme) => { showSettings = false; themeMaker = { theme }; }}
    onthemegallery={galleryOffered && !detachedView ? (share) => { showSettings = false; openGallery("theme", null, share); } : null}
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
    ontour={() => { void setWelcome(false); startTour(); }}
    onclose={() => void setWelcome(false)}
  />
{:else if tourFrom !== null && clientMode === "pc" && !detachedView}
  <TourGuide gallery={galleryOffered} onopen={openTab} onclose={closeTour} />
{:else if news.length > 0 && clientMode === "pc" && !detachedView && !showPhonePanel && !showSettings && !showFeedback}
  <WhatsNewScreen recaps={news} cockpitBusy={cockpitDirty} onclose={() => void closeNews()} />
{/if}

{#if sessionEndShown && clientMode === "pc" && !detachedView}
  <SessionEndCard trade={sessionSince === null ? null : sumOf(runBook.runs.filter((run) => run.at >= sessionSince))} onlogbook={() => { sessionEndShown = false; activeTab = "logbook"; }} onclose={() => (sessionEndShown = false)} />
{/if}

{#snippet viewSwitch()}
  <div class="view-switch" role="group" aria-label="Dashboard view">
    {#each DASHBOARD_VIEWS as view (view)}
      <button
        class:active={view === dashboardView}
        aria-pressed={view === dashboardView}
        disabled={(editLayout || $deskPage === "edit") && view !== dashboardView}
        title={editLayout || $deskPage === "edit" ? "Finish editing first" : view === "foot" ? "Only what matters on foot · swipe on a touch screen" : "Every ship card · swipe on a touch screen"}
        onclick={() => { desk.leave(); setDashboardView(view); }}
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

{#snippet tabMark(tab: MainTab)}
  {#if tab === "alerts" && !soundsOn}<span class="tab-count" title="SOUNDS OFF: no alert plays">OFF</span>{:else if tab === "alerts" && enabledSoundCount > 0}<span class="tab-count" title="Alerts turned on">{enabledSoundCount}</span>{/if}
  {#if tab === "huds" && hudWindows.open.length}<span class="tab-count" title="HUDs over the game">{hudWindows.open.length}</span>{/if}
  {#if tab === "logbook" && logbookStatus?.importing}<span class="tab-count" title="Reading past sessions">…</span>{/if}
  {#if tab === "blueprints" && scmdb && (scmdb.enabled || scmdb.sync?.enabled)}{@const link = linkButton(scmdb, linkStep)}<i class={`link-mark ${link.tone}`} title={`SCMDB: ${link.title}`}></i>{/if}
  {#if tab === "social" && socialStatus?.members}<span class="tab-count" title="In your party">{socialStatus.members}</span>{/if}
  {#if tab !== "gallery" && detachedTabs.includes(tab)}<b class="detached-mark" title="Open in its own window">⧉</b>{/if}
{/snippet}

{#snippet justSold()}
  {#if sale}
    <section class={["update-strip", "wanted-strip", sale.news.loss ? "fuel-strip" : "received"]} aria-live="polite">
      <i aria-hidden="true">{sale.news.loss ? "▼" : "✓"}</i>
      <div>
        <strong><span class="sale-gain">{sale.news.gain}</span> · {sale.news.load}</strong>
        <small>{sale.news.detail}</small>
      </div>
      <button class="button" title="Every run you made, in TRADE" onclick={seeRuns}>MY RUNS</button>
      <button class="button icon-only" aria-label="Close" title="Close" onclick={() => (sale = null)}>✕</button>
    </section>
  {/if}
{/snippet}

{#snippet lowFuel()}
  {#if farJump && farJump.to !== farClosed}
    {@const to = farJump.to}
    <section class="update-strip wanted-strip fuel-strip" aria-live="polite">
      <i aria-hidden="true">▼</i>
      <div>
        <strong>{farJump.title}</strong>
        <small>{farJump.detail}</small>
      </div>
      {#if tradeOn}<button class="button" title="Every place that sells it, in TRADE" onclick={() => seeFuel("quantum")}>SEE</button>{/if}
      <button class="button icon-only" aria-label="Close" title="Close, for this jump" onclick={() => (farClosed = to)}>✕</button>
    </section>
  {/if}
  {#if tankShown && tankStrip}
    {@const kind = tankShown}
    <section class="update-strip wanted-strip fuel-strip" aria-live="polite">
      <i aria-hidden="true">▼</i>
      <div>
        <strong>{tankStrip.title}</strong>
        {#if tankStrip.detail}<small>{tankStrip.detail}</small>{/if}
      </div>
      <button class="button" title="Every place that sells it, in TRADE" onclick={() => seeFuel(kind)}>SEE</button>
      <button class="button icon-only" aria-label="Close" title="Close, until this tank is filled" onclick={() => (tanksClosed = [...tanksClosed, kind])}>✕</button>
    </section>
  {/if}
{/snippet}

{#snippet liveStatus()}
  <span class="status-dot"></span><span class="status-words">{statusChip(statusText)}</span>
{/snippet}

<!-- The PC's one bar: the tabs (or the name of a detached tab), then the state and the buttons. -->
{#snippet topBar()}
  <header class="top-bar" use:fitBar>
    {@render emblem()}
    {#if detachedView}
      <h1>{TAB_NAMES[detachedView]}</h1>
    {:else}
      <div class="top-tabs" role="tablist" aria-label="Sections">
        {#each mainTabs(galleryOffered) as tab (tab)}
          <button
            id={`${tab}-tab`}
            class:active={activeTab === tab}
            role="tab"
            aria-selected={activeTab === tab}
            aria-controls={`${tab}-panel`}
            onclick={() => openTab(tab)}
          >{#if tab === "alerts"}<span>ALERTS<span class="tab-more">{" & SOUNDS"}</span></span>{:else}{TAB_NAMES[tab]}{/if}{@render tabMark(tab)}</button>
        {/each}
      </div>
      {#if windowsAvailable && !shownTabDetached && activeTab !== "gallery"}
        {@const tab = activeTab}
        <button
          class="button icon-only"
          disabled={activeTabDirty}
          aria-label={`Open ${TAB_NAMES[activeTab]} in its own window`}
          title={activeTabDirty ? "Save or finish editing first" : `Open ${TAB_NAMES[activeTab]} in its own window, then place it on any screen`}
          onclick={() => openTabWindow(tab)}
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
        <DashboardsBar style={wantedStyle} onstyle={(id) => { if (id !== wantedStyle) void setDashboardStyle(id); }} {values} data={freeCardData} />
      {/if}
      {#if !freeShown}
        <button
          class="button"
          class:accent-button={!editLayout}
          class:edit-done={editLayout}
          data-tour="layout"
          aria-pressed={editLayout}
          title={editLayout ? "Finish editing" : "Edit layout: move, resize, add and remove cards"}
          onclick={toggleEditLayout}
        >{#if editLayout}✓ DONE{:else}<BarIcon name="edit" /><span class="wide-only">&nbsp;EDIT LAYOUT</span>{/if}</button>
      {/if}
      {#if !editLayout && !windowFullscreen && (!freeShown || $deskPage === "show")}
        <button class="button full-button" onclick={openDashboardFull} disabled={!freeShown && shownGrid.length === 0} aria-label="Full screen" title="The dashboard alone on the whole screen; Esc leaves (F11: the whole app)"><BarIcon name="full" /><span class="wide-only">&nbsp;FULL SCREEN</span></button>
      {/if}
    {/if}
    <!-- On the COCKPIT too, only its page. F11 still does the whole app: both buttons are there then, a window often opens so. -->
    {#if cockpitShown && cockpitCanFull}
      <button class="button" onclick={() => cockpitTab?.setFull(true)} aria-label={windowFullscreen ? "Panels only" : "Full screen"} title="The panels alone on the whole screen; Esc leaves (F11: the whole app)"><BarIcon name="full" /><span class="wide-only">&nbsp;{windowFullscreen ? "PANELS ONLY" : "FULL SCREEN"}</span></button>
    {/if}
    {#if windowsAvailable && (windowFullscreen || (activeTab !== "dashboard" && !cockpitShown) || shownTabDetached)}
      <button
        class="button"
        class:accent-button={windowFullscreen}
        aria-label={windowFullscreen ? "Exit full screen" : "Full screen"}
        title={windowFullscreen ? "Back to a normal window (F11 or Esc)" : "The whole app fills the screen (F11)"}
        onclick={() => void setWindowFullscreen(!windowFullscreen)}
      ><BarIcon name={windowFullscreen ? "leave" : "full"} /><span class="wide-only">&nbsp;{windowFullscreen ? "EXIT " : ""}FULL SCREEN</span></button>
    {/if}
    {#if !detachedView}
      <button
        class="button phone-button"
        data-tour="phone"
        class:active={phoneAccess.listening}
        title={phoneAccess.listening ? `Phone access is on${phoneAccess.phones ? ` · ${phoneAccess.phones} connected` : ""}` : "Use a phone on the same Wi-Fi as a second screen"}
        onclick={() => (showPhonePanel = true)}
      >PHONE{phoneAccess.listening ? ` · ${phoneAccess.phones || "ON"}` : ""}</button>
      <button
        class="button feedback-button"
        aria-label="Feedback"
        title="Report a bug or share an idea, without an account"
        onclick={() => (showFeedback = true)}
      ><BarIcon name="feedback" /><span class="wide-only">&nbsp;FEEDBACK</span></button>
      <button
        class="button settings-button"
        class:active={logActive}
        aria-label="Settings"
        data-tour="settings"
        title={logActive ? "Recording telemetry: stop it in SETTINGS → HELP" : "Settings: theme, connection, ship pictures, game data, updates and bug reports"}
        onclick={() => openSettings()}
      ><BarIcon name="settings" /><span class="wide-only">&nbsp;SETTINGS</span>{logActive ? " · REC" : ""}</button>
    {/if}
  </header>
{/snippet}

{#if $themeTrial}
  <div class="trial-bar" role="status">
    <span>You are trying <b>{$themeTrial.title}</b>{$themeTrial.by ? `, by ${$themeTrial.by}` : ""}.{trialProblem ? ` ${trialProblem}` : ""}</span>
    <button class="button accent-button" disabled={trialKeeping} onclick={() => void keepTrial()}>KEEP IT</button>
    <button class="button" onclick={() => { trialProblem = ""; themeTrial.set(null); }}>PUT MINE BACK</button>
  </div>
{/if}

<main inert={tourFrom !== null} class="app-shell" class:bar-shell={clientMode === "pc"} class:detached-shell={detachedView !== null} class:phone-shell={clientMode === "phone" || clientMode === "pair"}>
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
        <small>{shipNow.title}</small>
        <strong>{shipNow.text}</strong>
      </div>
      {#if gameChip}<div class="game-status" title="What the game says it is doing">{gameChip}</div>{/if}
      <div class:good={statusTone === "good"} class:warn={statusTone !== "good"} class="live-status">
        <span class="status-dot"></span>
        <span>{wide ? statusText : statusChip(statusText)}</span>
      </div>
      {#if isPhone}
        <div class="phone-tools">
          {#if needsSoundVideo(navigator.vendor)}<KeepScreenOn linked={socketConnected} />{/if}
          {#if activeTab === "cockpit" || activeTab === "dashboard" || document.fullscreenEnabled}
            {@const leaves = browserFull && activeTab !== "cockpit" && activeTab !== "dashboard"}
            <button
              class="full-tool"
              disabled={activeTab === "cockpit" ? !cockpitCanFull : activeTab === "dashboard" && !freeShown && shownGrid.length === 0}
              aria-label={leaves ? "Exit full screen" : "Full screen"}
              title={leaves ? "Back to a normal page (Esc)" : activeTab === "cockpit" ? "The panels alone on the whole screen" : activeTab === "dashboard" ? "The dashboard alone on the whole screen" : "This page on the whole screen"}
              onclick={pressPhoneFull}
            >
              <BarIcon name={leaves ? "leave" : "full"} />
              {#if wide}{leaves ? "EXIT FULL SCREEN" : "FULL SCREEN"}{/if}
            </button>
          {/if}
          <PhoneReload updated={pageUpdated} onreload={reloadPage} />
          <div class="own-text-size" bind:this={ownTextMenu}>
            <button class="aa" class:own={ownTextSize} aria-expanded={ownTextOpen} aria-label="Text size on this device" onclick={() => (ownTextOpen = !ownTextOpen)}><small>A</small>A</button>
            {#if ownTextOpen}
              <div class="aa-menu" role="group" aria-label="Text size on this device">
                <p>TEXT SIZE · THIS DEVICE</p>
                <div>
                  {#each TEXT_SIZES as size (size.id)}
                    <button aria-pressed={ownTextSize === size.id} onclick={() => setOwnTextSize(size.id)}><b style={`font-size:${size.pixels * 1.4 - 4}px`}>A</b>{size.label}</button>
                  {/each}
                </div>
                <button aria-pressed={ownTextSize === null} onclick={() => setOwnTextSize(null)}>SAME AS PC</button>
              </div>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </header>
  {/if}

  {#if oldBrowser && (clientMode === "phone" || clientMode === "pair")}
    <section class="update-strip offline-strip">
      <strong>THIS BROWSER IS TOO OLD · THE SHIP AND THE GAUGES ARE MISSING</strong>
      <span>Update it, or open this page in a recent Chrome, Edge or Firefox.</span>
    </section>
  {/if}
  {#if clientMode === "pair"}
    <PhonePairing onpaired={() => void startApp()} />
  {:else if clientMode === null}
    <p class="phone-loading">CONNECTING…</p>
  {:else}
  {#if isPhone}
  <div class="section-tabs phone-tabs" role="tablist" aria-label="Sections">
    {#each PHONE_TABS as tab (tab)}
      <button
        id={`${tab}-tab`}
        class:active={activeTab === tab}
        role="tab"
        aria-selected={activeTab === tab}
        aria-controls={`${tab}-panel`}
        onclick={() => showPhoneTab(tab)}
      >{TAB_NAMES[tab]}</button>
    {/each}
  </div>
  {@render justSold()}
  {@render lowFuel()}
  {:else if !detachedView}
  {#if offline}
    <section class="update-strip offline-strip" aria-live="polite">
      <strong>NO TELEMETRY · {statusText}</strong>
      {@render connectionFields()}
    </section>
  {/if}

  {#if clientMode === "pc" && detachedView === null && restored}
    <section class={["update-strip", "damaged-strip", restored.good ? "wanted-strip received" : "offline-strip"]} aria-live="polite">
      <div>
        <strong>{restored.good ? "✓" : "⚠"} {restored.title}</strong>
        <small>{restored.detail}</small>
      </div>
      <button class="button" onclick={() => { restoredRead = true; restored = null; }}>OK</button>
    </section>
  {/if}

  {#if clientMode === "pc" && damaged?.length}
    <section class="update-strip offline-strip damaged-strip" aria-live="polite">
      <div>
        {#each damaged as { title, detail } (title)}
          <strong>⚠ {title}</strong>
          <small>{detail}</small>
        {/each}
      </div>
      <button class="button" onclick={() => (damaged = null)}>OK</button>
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
      <button class="button" title="Your wanted blueprints, in BLUEPRINTS" onclick={() => seeWanted(strip.id)}>SEE</button>
      <button class="button icon-only" aria-label="Close" title="Close" onclick={() => (wantedStrips = wantedStrips.filter((one) => one.id !== strip.id))}>✕</button>
    </section>
  {/each}

  {@render justSold()}
  {@render lowFuel()}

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
      class:bare={freeShown && $deskBare}
      class:night={dashboardFull && dashboardNight}
      role="tabpanel"
      aria-labelledby="dashboard-tab"
      aria-label={dashboardFull ? "Dashboard, full screen" : undefined}
      tabindex="0"
    >
  {#if isPhone}
    <DashboardsSheet {values} data={freeCardData} top={dashboardFull ? sheetTop : undefined} />
  {/if}
  {#if dashboardFull && freeShown && $deskBare}
    <!-- Its first line has all this. -->
  {:else if dashboardFull}
  <header class="full-view-bar">
    <button class="full-view-close" onclick={quitDashboardFull} aria-label="Leave full screen" title="Leave full screen (Esc)">✕</button>
    <strong>{VIEW_NAMES[dashboardView]}</strong>
    <nav class="full-view-dots" aria-label="Dashboard views">
      {#each DASHBOARD_VIEWS as view (view)}
        <button class="dot" class:active={view === dashboardView} aria-label={VIEW_NAMES[view]} aria-pressed={view === dashboardView} onclick={() => setDashboardView(view)}></button>
      {/each}
    </nav>
    {#if isPhone}
      {@render fullTabs()}
      <button class="full-view-night" aria-label="Dashboards" aria-haspopup="dialog" onclick={() => (desk.menu = true)}>▦</button>
    {/if}
    <span class="full-view-ship">{shipNow.text}</span>
    <span class="full-view-status" class:good={statusTone === "good"} class:warn={statusTone !== "good"}><span class="status-dot"></span>{statusText}</span>
    <button class="full-view-night" class:active={dashboardNight} aria-pressed={dashboardNight} onclick={() => (dashboardNight = !dashboardNight)} title="Dim the screen for playing in the dark">☾</button>
  </header>
  {:else if isPhone}
  <section class="layout-bar" aria-label="Dashboard view">
    <div class="layout-actions">
      {@render viewSwitch()}
      {#if dashboardAutoSwitch}<span class="view-auto" title="Follows you: ON FOOT out of a seat, SHIP in one">AUTO</span>{/if}
      <button class="button" aria-haspopup="dialog" onclick={() => (desk.menu = true)}>DASHBOARDS ▾</button>
    </div>
  </section>
  {:else if editLayout}
  <section class="layout-bar editing" aria-label="Dashboard customization">
    <div class="layout-actions">
      <span class="choice" role="group" aria-label="Ready-made layouts">
        {#each [...Object.keys(presetsFor(dashboardStyle)[dashboardView]), ...(mine[dashboardView] ? ["MINE"] : [])] as name (name)}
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
            <div>
              <strong>TO ADD</strong>
              {#each availableCards as card (card)}
                <button onclick={() => addCard(card)}>{CARD_CATALOG[card].title}{#if CARD_CATALOG[card].number}<small>ONE NUMBER</small>{/if}</button>
              {:else}
                <span>NONE LEFT</span>
              {/each}
            </div>
            <div>
              <strong>ALREADY SHOWN</strong>
              {#each placedCards as card (card)}
                <span><i aria-hidden="true">✓</i> {CARD_CATALOG[card].title}</span>
              {:else}
                <span>NONE</span>
              {/each}
            </div>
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
      <label class="ship-images-toggle" title="Download ship pictures from FleetYards.net and keep them on this PC">
        <input type="checkbox" checked={shipImagesEnabled} onchange={(event) => setShipImages(event.currentTarget.checked)} />
        SHIP IMAGES
      </label>
    </div>
    <span class="hint" title="Keyboard, on ⠿: arrows move, Shift+arrows resize. Esc cancels a drag.">DRAG A TITLE TO MOVE, A CORNER TO RESIZE</span>
    <span class="notice">{notice}</span>
  </section>
  {/if}

    {#if freeShown}
    <div class="dashboard-scroll free-dashboard" class:edge={$deskPage === "show"}>
      <FreeDashboard
        {values}
        data={freeCardData}
        fields={telemetryFields}
        enumLabels={ENUM_LABELS}
        phone={isPhone ? { full: dashboardFull, night: dashboardNight, close: quitDashboardFull, dim: () => (dashboardNight = !dashboardNight) } : null}
      />
    </div>
    {:else}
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
            {#if statuses.get(cardId)}
              {@const status = statuses.get(cardId)}
              <span class={`card-status ${status?.tone}`}>{status?.text}</span>
            {/if}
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

            <div class="card-body" class:fill={FILLING_CARDS.has(cardId)} class:flush={cardId === "flight_band"} use:holdsIn={$textScale}>
              {#if cardId === "flight_band"}
                <FlightBand {values} specs={specsFor(shipSpecs, values["vehicle.state.class_name"])} />
              {:else if cardId === "now"}
                <NowPanel {values} {missions} session={logbookStatus?.session ?? null} />
              {:else if cardId === "systems_power"}
                <SystemsPowerPanel {values} format={formatValue} />
              {:else if cardId === "pilot_air"}
                <PilotAirPanel {values} />
              {:else if cardId === "body"}
                <BodyPanel {values} {injuries} onclear={isPhone ? undefined : clearInjury} />
              {:else if cardId === "ship"}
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
                <FuelPanel {values} live={statusTone === "good"} estimate={fuelEstimate} specs={specsFor(shipSpecs, values["vehicle.state.class_name"])} look={item.look} footer={dashboardStyle === "original"} />
              {:else if cardId === "power"}
                <PowerPanel {values} />
              {:else if cardId === "weapons"}
                <WeaponsPanel {values} ship={shipProfile.ship} names={itemNames} look={item.look} bind:problem={weaponsProblem} />
              {:else if cardId === "events"}
                <ActivityPanel {values} format={formatValue} />
              {:else if cardId === "missions"}
                <MissionPanel {missions} />
              {:else if cardId === "map"}
                <MapPanel {here} {missions} members={socialStatus?.members ?? null} look={item.look} moves={!editLayout} />
              {:else if cardId === "trade"}
                <TradePanel status={trade} lists={tradeLists} {here} ship={tradeShip} balance={tradeBalance} range={fuelEstimate.range} book={runBook} names={traded?.names ?? {}} />
              {:else if cardId === "vitals"}
                <VitalsPanel {values} look={item.look} />
              {:else if cardId === "foot_status"}
                <FootStatusPanel {values} {injuries} onclear={isPhone ? undefined : clearInjury} />
              {:else if cardId === "environment"}
                <EnvironmentPanel {values} />
              {:else if cardId === "flight_settings"}
                <FlightSettingsPanel {values} />
              {/if}

              {#if !definition.number && !["flight_band", "now", "systems_power", "pilot_air", "body", "weapons", "ship", "ship_shields", "systems", "session", "power", "events", "missions", "map", "trade", "fuel", "flight", "vitals", "foot_status", "environment", "flight_settings"].includes(cardId)}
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
    {/if}
    </div>
  {:else if activeTab === "logbook"}
    <LogbookTab status={logbookStatus} bind:page={logbookPage} onblueprints={detachedView ? null : seeBlueprints} told={scmdb?.enabled === true} />
  {:else if activeTab === "blueprints"}
    <BlueprintsTab status={logbookStatus} canEdit={!isPhone} scmdb={isPhone ? null : scmdb} wanted={wantedBlueprints} {wantedSound} onwantedsound={(enabled) => void setWantedSound(enabled)} bind:page={blueprintsPage} bind:linkStep system={hereSystem} revision={externalRevisions.crafting} {clientId} />
  {:else if activeTab === "trade"}
    <TradeTab status={trade} lists={tradeLists} {here} ship={tradeShip} balance={tradeBalance} range={fuelEstimate.range} shipName={tradeShipName} {traded} book={runBook} since={sessionSince} shipImages={shipImagesEnabled} {shipImagesCleared} remote={isPhone} onenable={setTrade} ongone={setGone} />
  {:else if activeTab === "social" && !isPhone}
    <SocialTab status={socialStatus} shipImages={shipImagesEnabled} {shipImagesCleared} />
  {:else if activeTab === "gallery" && galleryOffered && cockpitTab}
    <div id="gallery-panel" class="dashboard-tab-panel" role="tabpanel" aria-labelledby="gallery-tab" tabindex="0">
      {#key galleryAt.times}
        <GalleryView
          first={galleryAt.first}
          toShare={galleryAt.share}
          cockpit={cockpitTab.shelf}
          {account}
          oncloudsave={() => openSettings("cloud-save")}
          hudsAvailable={hudWindows.available}
          here={hudsCardData.here}
          format={(value) => formatValue(value as Scalar | undefined)}
          fields={telemetryFields}
          enumLabels={ENUM_LABELS}
          back={galleryAt.back}
          cansee={canSeeShared}
          onsee={(what, id, added) => (what === "hud" ? seeSharedHud(id, added) : seeShared(what, id, added))}
          ontry={canSeeShared("dashboard")
            ? (dashboard, keep) => {
                desk.try(dashboard, { back: () => (activeTab = "gallery"), keep });
                activeTab = "dashboard";
              }
            : null}
          onclose={() => (activeTab = galleryAt.from)}
        />
      {/key}
    </div>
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
      {titles}
      ontitles={(next) => void setTitles(next)}
      {soundsOn}
      see={hudToSee}
      format={(value) => formatValue(value as Scalar | undefined)}
      cockpit={cockpitTab?.shelf ?? null}
      {account}
      oncloudsave={detachedView ? null : () => openSettings("cloud-save")}
      cansee={canSeeShared}
      onsee={seeShared}
      ongallery={galleryOffered && !detachedView ? openGallery : null}
    />
  {:else if activeTab === "alerts"}
    <div id="alerts-panel" class="dashboard-tab-panel" role="tabpanel" aria-labelledby="alerts-tab" tabindex="0">
      <AlertsTab
        alerts={Object.values(savedSounds)}
        fields={telemetryFields}
        {values}
        live={statusTone === "good"}
        words={{ field: fieldLabel, value: (raw) => formatValue(raw as Scalar | undefined) }}
        myLines={myVoiceLines}
        {soundsOn}
        played={alertsPlayed}
        status={soundStatus}
        problem={soundStatusTone === "error"}
        unread={soundsUnread}
        landing={landingCalls}
        onlanding={(next) => void setLandingCalls(next)}
        onlistenlanding={listenToLanding}
        profiles={soundProfiles}
        profileId={selectedSoundProfileId}
        busy={savingSoundProfile || loadingSoundProfile}
        onsoundson={(on) => void setSoundsOn(on)}
        onsave={persistSoundRule}
        ondelete={deleteSound}
        onplay={playSound}
        onvoice={setSoundVoice}
        onfile={selectSound}
        onprofile={(id) => (selectedSoundProfileId = id)}
        onloadprofile={() => void loadSoundProfile()}
        onsaveprofile={(name) => void saveSoundProfile(name)}
      />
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
      bind:this={cockpitTab}
      active={cockpitShown}
      {clientId}
      externalRevision={externalRevisions.controls}
      ondirty={(dirty) => (cockpitDirty = dirty)}
      values={cockpitValues}
      fields={telemetryFields}
      enumLabels={ENUM_LABELS}
      format={(value) => formatValue(value as Scalar | undefined)}
      remote={isPhone}
      {galleryOffered}
      {account}
      oncloudsave={detachedView ? null : () => openSettings("cloud-save")}
      hudsAvailable={hudWindows.available}
      cansee={canSeeShared}
      onseehud={seeSharedHud}
      onseetheme={() => openSettings("appearance")}
      ongallery={galleryOffered && !detachedView ? openGallery : null}
      {shipProfile}
      macro={runningMacro}
      cardData={cockpitCardData}
      autoSwitch={cockpitAutoSwitch}
      onautoswitch={setCockpitAutoSwitch}
      fullTabs={isPhone ? fullTabs : undefined}
      onfull={onCockpitFull}
      oncanfull={(can) => (cockpitCanFull = can)}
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
