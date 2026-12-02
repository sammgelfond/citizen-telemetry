<script lang="ts">
  import { onMount } from "svelte";
  import {
    createSoundProfileData,
    detectSoundAlerts,
    isSoundAlertConditionActive,
    loadSoundAlerts,
    parseSoundProfileData,
    removeSoundAlert,
    replaceSoundAlerts,
    saveSoundAlert,
    SOUND_ALERTS,
    type SoundAlertId,
    type SoundAlertSourceType,
    type StoredSoundAlert,
    type TelemetryValueKind,
    type ThresholdOperator
  } from "./soundAlerts";
  import {
    GRID_COLUMNS,
    bottomRow,
    clampItem,
    findFreeSpot,
    gridFromOrder,
    isGridItem,
    placeItem,
    type GridItem,
    type GridLimits
  } from "./gridLayout";
  import {
    annunciatorFlashing,
    annunciatorLabel,
    annunciatorTone,
    shieldFaces,
    shieldPercent,
    shipDisplayName,
    shipImageUrl
  } from "./visuals";
  import AutomationsTab from "./AutomationsTab.svelte";
  import { parseLog, type LogEntry } from "./automations";
  import CockpitTab from "./CockpitTab.svelte";
  import PhoneAccessPanel from "./PhoneAccessPanel.svelte";
  import PhonePairing from "./PhonePairing.svelte";
  import { parseShipProfile, type ShipProfileState } from "./profiles";
  import { parseRunningMacro, type RunningMacro } from "./cockpit";
  import { FuelTracker, formatJumps, formatMinutes, type FuelEstimate } from "./fuel";
  import { clientModeFrom, isPcHost, parsePhoneAccess, type ClientMode, type PhoneAccessState } from "./phone";
  import {
    changedElsewhere,
    newClientId,
    parseDetachedView,
    parseRevisions,
    parseTabs,
    TAB_NAMES,
    type RevisionKey,
    type Tab
  } from "./windowing";
  import GearDiagram from "./visuals/GearDiagram.svelte";
  import ShieldDiagram from "./visuals/ShieldDiagram.svelte";
  import SystemIcon from "./visuals/SystemIcon.svelte";
  import VehicleSilhouette from "./visuals/VehicleSilhouette.svelte";

  type Scalar = string | number | boolean | null;
  type SoundProfileSummary = { id: string; name: string };
  type TelemetryValues = Record<string, Scalar>;
  type IndexedRecord = Record<string, Scalar>;
  type GridInteraction = {
    kind: "move" | "resize";
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    start: GridItem;
    original: GridItem[];
    columnStep: number;
  };
  type TelemetryField = {
    path: string;
    label: string;
    unit: string;
    kind: TelemetryValueKind;
    value: Scalar | undefined;
  };
  type AlertSourceOption =
    | { id: string; label: string; kind: "field"; field: TelemetryField }
    | { id: string; label: string; kind: "event"; sourceType: Exclude<SoundAlertSourceType, "field"> };

  const CARD_CATALOG: Record<string, { title: string } & GridLimits> = {
    flight: { title: "FLIGHT & INSTRUMENTS", minW: 4, minH: 7 },
    ship: { title: "SHIP & SYSTEMS", minW: 5, minH: 8 },
    shields: { title: "SHIELDS", minW: 3, minH: 6 },
    landing_gear: { title: "GEAR & VTOL", minW: 2, minH: 5 },
    fuel: { title: "FUEL", minW: 2, minH: 6 },
    power: { title: "POWER", minW: 3, minH: 6 },
    weapons: { title: "WEAPONS", minW: 3, minH: 6 },
    vitals: { title: "PILOT STATUS", minW: 3, minH: 5 },
    environment: { title: "ENVIRONMENT", minW: 2, minH: 3 },
    flight_settings: { title: "FLIGHT SETTINGS", minW: 3, minH: 3 },
    events: { title: "ACTIVITY", minW: 2, minH: 4 },
    force_feedback: { title: "FORCE FEEDBACK", minW: 2, minH: 3 },
    turret: { title: "TURRET", minW: 2, minH: 3 },
    other: { title: "OTHER DATA", minW: 2, minH: 3 }
  };

  /** Grid geometry: 12 columns, rows of GRID_ROW_HEIGHT px separated by GRID_GAP px. */
  const GRID_ROW_HEIGHT = 24;
  const GRID_GAP = 8;
  const EDIT_SPARE_ROWS = 8;

  const DEFAULT_GRID: GridItem[] = [
    { id: "flight", x: 0, y: 0, w: 6, h: 10 },
    { id: "ship", x: 6, y: 0, w: 6, h: 10 },
    { id: "shields", x: 0, y: 10, w: 3, h: 9 },
    { id: "landing_gear", x: 3, y: 10, w: 3, h: 9 },
    { id: "fuel", x: 6, y: 10, w: 3, h: 9 },
    { id: "power", x: 9, y: 10, w: 3, h: 9 },
    { id: "weapons", x: 0, y: 19, w: 6, h: 11 },
    { id: "vitals", x: 6, y: 19, w: 3, h: 11 },
    { id: "environment", x: 9, y: 19, w: 3, h: 11 },
    { id: "flight_settings", x: 0, y: 30, w: 6, h: 10 },
    { id: "events", x: 6, y: 30, w: 3, h: 10 },
    { id: "force_feedback", x: 9, y: 30, w: 3, h: 10 },
    { id: "turret", x: 0, y: 40, w: 3, h: 8 },
    { id: "other", x: 3, y: 40, w: 9, h: 8 }
  ];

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

  const SYSTEM_INDICATORS = [
    { path: "vehicle.state.annunciators.pwr", code: "PWR", label: "POWER" },
    { path: "vehicle.state.annunciators.wpn", code: "WPN", label: "WEAPONS" },
    { path: "vehicle.state.annunciators.thr", code: "THR", label: "THRUST" },
    { path: "vehicle.state.annunciators.shld", code: "SHLD", label: "SHIELDS" },
    { path: "vehicle.state.annunciators.cool", code: "COOL", label: "COOLING" },
    { path: "vehicle.state.annunciators.qdrv", code: "QDRV", label: "QUANTUM" },
    { path: "vehicle.state.annunciators.radr", code: "RADR", label: "RADAR" },
    { path: "vehicle.state.annunciators.prox", code: "PROX", label: "PROX." },
    { path: "vehicle.state.annunciators.hit", code: "HIT", label: "IMPACT" },
    { path: "vehicle.state.annunciators.misl", code: "MISL", label: "MISSILE" }
  ];

  const POWER_SYSTEMS = [
    { path: "vehicle.state.power.powerplants", label: "Power plants" },
    { path: "vehicle.state.power.engines", label: "Engines" },
    { path: "vehicle.state.power.weapons", label: "Weapons" },
    { path: "vehicle.state.power.coolers", label: "Coolers" },
    { path: "vehicle.state.power.life_support", label: "Life support" },
    { path: "vehicle.state.power.sensors", label: "Sensors" },
    { path: "vehicle.state.power.shield_emitters", label: "Shield emitters" },
    { path: "vehicle.state.power.shield_generators", label: "Shield generators" },
    { path: "vehicle.state.power.gravity_generators", label: "Gravity generators" }
  ];

  const VISUAL_CARDS = new Set(["flight", "shields", "landing_gear", "vitals"]);

  const HYDROGEN_PATH = "vehicle.state.flight.instruments.hydrogen_fuel";
  const QUANTUM_PATH = "vehicle.state.flight.instruments.quantum_fuel";
  const FUEL_METERS = [
    { path: HYDROGEN_PATH, label: "HYDROGEN" },
    { path: QUANTUM_PATH, label: "QUANTUM" },
    { path: "vehicle.state.flight.instruments.boost.reserves", label: "BOOST" }
  ];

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

  const ENUM_LABELS: Record<string, string> = {
    VEHICLE_TYPE_SPACESHIP: "Spaceship",
    VEHICLE_TYPE_GROUND: "Ground vehicle",
    VEHICLE_TYPE_GRAVLEV: "Gravlev",
    VEHICLE_TYPE_BOAT: "Boat",
    VEHICLE_TYPE_UNSPECIFIED: "Unspecified",
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED: "Retracted",
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING: "Deploying",
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED: "Deployed",
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING: "Retracting",
    VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED: "Unspecified",
    VEHICLE_MASTER_MODE_NAVIGATION: "Navigation",
    VEHICLE_MASTER_MODE_SCM: "SCM",
    VEHICLE_MASTER_MODE_STEALTH: "Stealth",
    VEHICLE_MASTER_MODE_UNSPECIFIED: "Unspecified",
    ACTOR_LOCOMOTION_STATE_ON_FOOT: "On foot",
    ACTOR_LOCOMOTION_STATE_EVA: "EVA",
    ACTOR_LOCOMOTION_STATE_SEATED: "Seated",
    ACTOR_LOCOMOTION_STATE_UNSPECIFIED: "Unspecified",
    ACTOR_CREW_ROLE_PILOT: "Pilot",
    ACTOR_CREW_ROLE_GUNNER: "Gunner",
    ACTOR_CREW_ROLE_CREW: "Crew",
    ACTOR_CREW_ROLE_UNSPECIFIED: "Unspecified",
    DOOR_OPEN_STATE_OPENED: "Open",
    DOOR_OPEN_STATE_CLOSED: "Closed",
    DOOR_LOCK_STATE_UNLOCKED: "Unlocked",
    DOOR_LOCK_STATE_LOCKED: "Locked",
    ANNUNCIATOR_STATE_NOMINAL: "Normal",
    ANNUNCIATOR_STATE_OFF: "Off",
    ANNUNCIATOR_STATE_MINOR_FLASHING: "Minor alert flashing",
    ANNUNCIATOR_STATE_MINOR_ON: "Minor alert",
    ANNUNCIATOR_STATE_MAJOR_ON: "Major alert",
    ANNUNCIATOR_STATE_MAJOR_FLASHING: "Major alert flashing",
    ANNUNCIATOR_STATE_UNSPECIFIED: "Unspecified",
    COUNTERMEASURE_TYPE_DECOY: "Decoy",
    COUNTERMEASURE_TYPE_NOISE: "Noise",
    COUNTERMEASURE_TYPE_UNSPECIFIED: "Unspecified",
    GAME_EVENT_TYPE_ACTOR_SPAWN: "Spawn",
    GAME_EVENT_TYPE_ACTOR_DEAD: "Death",
    GAME_EVENT_TYPE_ACTOR_ENTER_SEAT: "Entered seat",
    GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT: "Left seat",
    GAME_EVENT_TYPE_ACTOR_RESPAWN: "Respawn",
    GAME_EVENT_TYPE_ACTOR_DOWNED: "Downed",
    GAME_EVENT_TYPE_UNSPECIFIED: "Unspecified"
  };

  let values: TelemetryValues = {};
  const fuelTracker = new FuelTracker();
  let fuelEstimate: FuelEstimate = fuelTracker.estimate();
  let grid: GridItem[] = DEFAULT_GRID.map((item) => ({ ...item }));
  let previewGrid: GridItem[] | null = null;
  let gridInteraction: GridInteraction | null = null;
  let editLayout = false;
  let gridElement: HTMLElement | null = null;
  let address = "127.0.0.1:2942";
  let statusText = "DISCONNECTED";
  let statusTone = "warning";
  let logActive = false;
  let connectionActive = false;
  let logStatus = "LOG INACTIVE";
  // A detached window shows a single tab (from ?window=); the main window shows them all.
  const detachedView: Tab | null = parseDetachedView(location.search);
  const clientId = newClientId();
  let activeTab: Tab = detachedView ?? "dashboard";
  let windowsAvailable = false;
  // null while asking the server who we are; "phone" is a paired phone on the home Wi-Fi.
  let clientMode: ClientMode | null = null;
  let phoneAccess: PhoneAccessState = parsePhoneAccess(null);
  let phoneAccessRevision = 0;
  let showPhonePanel = false;
  let shipImagesEnabled = true;
  let shipProfile: ShipProfileState = parseShipProfile(null);
  let runningMacro: RunningMacro | null = null;
  let detachedTabs: Tab[] = [];
  let knownRevisions: Partial<Record<RevisionKey, number>> = {};
  let externalRevisions: Record<RevisionKey, number> = { grid: 0, sounds: 0, controls: 0, automations: 0 };
  let cockpitDirty = false;
  let automationsDirty = false;
  let windowError = "";
  let automationsArmed = false;
  let automationMet: Record<string, boolean> = {};
  let automationLog: LogEntry[] = [];
  let automationError: string | null = null;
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
  let customRuleFilter = "";
  let frameCount = 0;
  let socket: WebSocket | null = null;
  let socketConnected = false;
  let showAddMenu = false;
  let notice = "LOCAL LAYOUT";
  const playingSounds: { audio: HTMLAudioElement; url: string }[] = [];
  const repeatTimers = new Map<SoundAlertId, number>();
  let activeRepeatAlertIds = new Set<SoundAlertId>();

  $: availableCards = Object.keys(CARD_CATALOG).filter((card) => !grid.some((item) => item.id === card));
  // DOM order follows the committed grid so cards are not re-inserted mid-drag.
  $: gridOrder = [...grid].sort((left, right) => left.y - right.y || left.x - right.x).map((item) => item.id);
  $: shownGrid = gridOrder
    .map((id) => (previewGrid ?? grid).find((item) => item.id === id))
    .filter((item): item is GridItem => item !== undefined);
  $: gridRows = Math.max(1, bottomRow(shownGrid) + (editLayout ? EDIT_SPARE_ROWS : 0));
  $: fieldCount = Object.keys(values).length;
  $: enabledSoundCount = Object.values(savedSounds).filter((sound) => sound.enabled && sound.audio).length;
  $: customSoundRules = Object.values(savedSounds).filter(
    (sound): sound is StoredSoundAlert & { custom: true } => sound.custom === true
  );
  $: telemetryFields = getTelemetryFields(values, customSoundRules);
  $: alertSourceOptions = getAlertSourceOptions(telemetryFields);
  $: selectedRuleSource = alertSourceOptions.find((source) => source.id === customRuleSourceId);
  $: numericFields = telemetryFields.filter((field) => field.kind === "number");
  $: booleanFields = telemetryFields.filter((field) => field.kind === "boolean");
  $: stringFields = telemetryFields.filter((field) => field.kind === "string");
  $: filteredNumericFields = numericFields.filter((field) => matchesFieldFilter(field, customRuleFilter, customRuleSourceId));
  $: filteredBooleanFields = booleanFields.filter((field) => matchesFieldFilter(field, customRuleFilter, customRuleSourceId));
  $: filteredStringFields = stringFields.filter((field) => matchesFieldFilter(field, customRuleFilter, customRuleSourceId));
  $: filteredEventSources = EVENT_ALERT_SOURCES.filter(
    (source) =>
      !customRuleFilter.trim() ||
      source.id === customRuleSourceId ||
      source.label.toLowerCase().includes(customRuleFilter.trim().toLowerCase())
  );
  $: legacySoundAlerts = SOUND_ALERTS.filter((alert) => Boolean(savedSounds[alert.id]?.audio));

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
      activeTab = location.hash === "#dashboard" ? "dashboard" : "cockpit";
      void loadGrid();
      connectSocket();
      return;
    }
    if (!detachedView) {
      if (location.hash === "#alerts") activeTab = "alerts";
      if (location.hash === "#cockpit") activeTab = "cockpit";
      if (location.hash === "#automations") activeTab = "automations";
    }
    // A detached window only loads what its tab needs, so it never saves anything else.
    if (!detachedView || detachedView === "dashboard") void loadGrid();
    if (usesSounds) {
      void loadSavedSounds();
      void refreshSoundProfiles();
    }
    connectSocket();
  }

  onMount(() => {
    void startApp();

    return () => {
      stopAllRepeatingSounds();
      socket?.close();
      stopPlayingSounds();
    };
  });

  $: isPhone = clientMode === "phone";
  $: usesSounds = !isPhone && (!detachedView || detachedView === "alerts");
  $: shownTabDetached = !detachedView && !isPhone && detachedTabs.includes(activeTab);
  $: activeTabDirty =
    (activeTab === "cockpit" && cockpitDirty) ||
    (activeTab === "automations" && automationsDirty) ||
    (activeTab === "dashboard" && editLayout);

  function applyRevisions(raw: unknown): void {
    const result = changedElsewhere(knownRevisions, parseRevisions(raw), clientId);
    knownRevisions = result.known;
    for (const key of result.changed) {
      if (key === "grid" && !editLayout && (!detachedView || detachedView === "dashboard")) void loadGrid();
      if (key === "sounds" && usesSounds) void loadSavedSounds();
      if (key === "controls" || key === "automations") {
        externalRevisions = { ...externalRevisions, [key]: externalRevisions[key] + 1 };
      }
    }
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
          if (!loadingSoundProfile) {
            const soundRules = Object.values(savedSounds);
            updateRepeatingAlerts(nextValues, soundRules);
            for (const alertId of detectSoundAlerts(values, nextValues, soundRules)) {
              const sound = savedSounds[alertId];
              if (
                sound?.enabled &&
                !(sound.repeat && isSoundAlertConditionActive(nextValues, sound))
              ) playSound(alertId);
            }
          }
        } else if (nextStatusTone !== "good") {
          stopAllRepeatingSounds();
        }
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
        automationsArmed = message.automationsArmed === true;
        automationMet =
          typeof message.automationMet === "object" && message.automationMet !== null
            ? (message.automationMet as Record<string, boolean>)
            : {};
        automationLog = parseLog(message.automationLog);
        automationError = typeof message.automationError === "string" ? message.automationError : null;
        windowsAvailable = message.windowsAvailable === true;
        detachedTabs = parseTabs(message.detachedTabs);
        shipImagesEnabled = message.shipImages !== false;
        shipProfile = parseShipProfile(message.shipProfile);
        runningMacro = parseRunningMacro(message.macro);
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
    const soundCount = sounds.filter((sound) => sound.audio).length;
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
      .then(() => setSoundStatus(`VOLUME SAVED · ${sound.label ?? sound.fileName ?? alertId} · ${volume}%`))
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
    savedSounds = { ...savedSounds, [alertId]: sound };
    void storeSound(sound)
      .then(() => setSoundStatus(`SAVED · ${file.name}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND · ${String(error)}`, true));
  }

  function setSoundEnabled(alertId: SoundAlertId, enabled: boolean): void {
    const sound = savedSounds[alertId];
    if (!sound?.audio) return;
    if (!enabled) stopRepeatingSound(alertId);
    const updated = { ...sound, enabled };
    savedSounds = { ...savedSounds, [alertId]: updated };
    void storeSound(updated)
      .then(() => setSoundStatus(`${enabled ? "ENABLED" : "DISABLED"} · ${sound.fileName}`))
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
    if (!sound?.enabled || !sound.audio || !sound.repeat || !activeRepeatAlertIds.has(alertId)) return;
    const intervalSeconds = sound.repeatIntervalSeconds ?? 5;
    const timer = window.setTimeout(() => {
      repeatTimers.delete(alertId);
      const currentSound = savedSounds[alertId];
      if (!activeRepeatAlertIds.has(alertId)) return;
      if (!currentSound?.enabled || !currentSound.audio || !currentSound.repeat) {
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
        Boolean(rule.audio) &&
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

  function setNewRuleSource(event: Event): void {
    const select = event.currentTarget;
    if (!(select instanceof HTMLSelectElement)) return;
    customRuleSourceId = select.value;
    const source = alertSourceOptions.find((option) => option.id === select.value);
    if (source?.kind !== "field") return;
    if (source.field.kind === "number") {
      customRuleOperator = telemetryUnit(source.field.path) === "%" ? "below" : "above";
      customRuleThreshold = suggestedThreshold(source.field.path);
      return;
    }
    customRuleOperator = "changes";
    customRuleExpectedValue = typeof source.field.value === "boolean" ? String(source.field.value) : String(source.field.value ?? "");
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

  function updateCustomRuleSource(rule: StoredSoundAlert & { custom: true }, event: Event): void {
    const select = event.currentTarget;
    if (!(select instanceof HTMLSelectElement)) return;
    const source = alertSourceOptions.find((option) => option.id === select.value);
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

  function getTelemetryFields(
    currentValues: TelemetryValues,
    savedRules: readonly StoredSoundAlert[]
  ): TelemetryField[] {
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

    return [...kinds.entries()]
      .map(([path, kind]) => ({
        path,
        label: fieldLabel(path),
        unit: telemetryUnit(path),
        kind,
        value: currentValues[path]
      }))
      .sort((left, right) => left.label.localeCompare(right.label) || left.path.localeCompare(right.path));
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

  function thresholdBounds(path: string): { min: number; max: number; step: number } {
    const unit = telemetryUnit(path);
    if (unit === "%") return { min: 0, max: 100, step: 1 };
    if (unit === "G") return { min: 0, max: 100, step: 0.1 };
    if (unit === "m") return { min: -100000, max: 100000, step: 1 };
    const current = values[path];
    const scale = Math.max(100, typeof current === "number" ? Math.ceil(Math.abs(current) * 2) : 1000);
    return { min: -scale, max: scale, step: 0.1 };
  }

  function suggestedThreshold(path: string): number {
    const unit = telemetryUnit(path);
    if (unit === "%") return 25;
    if (unit === "G") return 1;
    if (unit === "m") return 100;
    const value = values[path];
    return typeof value === "number" ? value : 0;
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

  function matchesFieldFilter(field: TelemetryField, filter: string, selectedId: string): boolean {
    const query = filter.trim().toLowerCase();
    if (!query || `field:${field.path}` === selectedId) return true;
    return field.label.toLowerCase().includes(query) || field.path.toLowerCase().includes(query);
  }

  function fieldValueLabel(path: string): string {
    const value = values[path];
    if (value === undefined || value === null) return "WAITING FOR DATA";
    if (typeof value !== "number") return formatValue(value);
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

  async function loadGrid(): Promise<void> {
    try {
      const response = await fetch("/api/grid");
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      const data = (await response.json()) as { grid?: unknown };
      if (Array.isArray(data.grid)) {
        const saved = data.grid.filter(isGridItem).filter((item) => item.id in CARD_CATALOG);
        grid = saved.map((item) => clampItem(item, CARD_CATALOG));
        notice = "LAYOUT LOADED";
        return;
      }
      await loadLegacyLayout();
    } catch (error) {
      notice = `DEFAULT LAYOUT · ${String(error)}`;
    }
  }

  /** Older versions saved only the card order; turn it into grid positions. */
  async function loadLegacyLayout(): Promise<void> {
    const response = await fetch("/api/layout");
    if (!response.ok) return;
    const data = (await response.json()) as { layout?: unknown };
    if (!Array.isArray(data.layout)) return;
    const order = data.layout.filter((card): card is string => typeof card === "string" && card in CARD_CATALOG);
    const isDefaultOrder =
      order.length === DEFAULT_GRID.length && order.every((card, index) => card === DEFAULT_GRID[index].id);
    if (!isDefaultOrder) grid = gridFromOrder(order, DEFAULT_GRID, CARD_CATALOG);
  }

  async function saveGrid(): Promise<void> {
    try {
      const response = await fetch("/api/grid", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Id": clientId },
        body: JSON.stringify({ grid })
      });
      if (!response.ok) throw new Error(await responseErrorMessage(response));
      notice = "LAYOUT SAVED";
    } catch (error) {
      notice = `SAVE ERROR · ${String(error)}`;
    }
  }

  function connectTelemetry(): void {
    send("connect", { address });
  }

  function disconnectTelemetry(): void {
    send("disconnect");
  }

  function toggleLog(): void {
    send(logActive ? "stop_log" : "start_log");
  }

  function addCard(card: string): void {
    if (!CARD_CATALOG[card] || grid.some((item) => item.id === card)) return;
    const preferred = DEFAULT_GRID.find((item) => item.id === card);
    const limits = CARD_CATALOG[card];
    grid = [...grid, findFreeSpot(grid, card, preferred?.w ?? limits.minW, preferred?.h ?? limits.minH)];
    showAddMenu = false;
    void saveGrid();
  }

  function removeCard(card: string): void {
    grid = grid.filter((item) => item.id !== card);
    void saveGrid();
  }

  async function resetLayout(): Promise<void> {
    if (!window.confirm("Reset card positions, sizes and visibility to the default layout?")) return;
    grid = DEFAULT_GRID.map((item) => ({ ...item }));
    await saveGrid();
  }

  function cardStyle(item: GridItem): string {
    return `grid-column:${item.x + 1} / span ${item.w};grid-row:${item.y + 1} / span ${item.h}`;
  }

  function startGridInteraction(event: PointerEvent, item: GridItem, kind: GridInteraction["kind"]): void {
    if (!editLayout || event.button !== 0 || !gridElement) return;
    const target = event.target;
    if (kind === "move" && target instanceof Element && target.closest("button:not(.drag-grip)")) return;
    event.preventDefault();
    const columnWidth = (gridElement.clientWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
    gridInteraction = {
      kind,
      id: item.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      start: { ...item },
      original: grid.map((entry) => ({ ...entry })),
      columnStep: Math.max(1, columnWidth + GRID_GAP)
    };
    previewGrid = gridInteraction.original;
    if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateGridInteraction(event: PointerEvent): void {
    const active = gridInteraction;
    if (!active || active.pointerId !== event.pointerId) return;
    const columns = Math.round((event.clientX - active.startX) / active.columnStep);
    const rows = Math.round((event.clientY - active.startY) / (GRID_ROW_HEIGHT + GRID_GAP));
    const moved =
      active.kind === "move"
        ? { ...active.start, x: active.start.x + columns, y: active.start.y + rows }
        : { ...active.start, w: active.start.w + columns, h: active.start.h + rows };
    previewGrid = placeItem(active.original, moved, CARD_CATALOG);
  }

  function finishGridInteraction(event: PointerEvent): void {
    const active = gridInteraction;
    if (!active || active.pointerId !== event.pointerId) return;
    const changed = JSON.stringify(previewGrid) !== JSON.stringify(active.original);
    if (previewGrid) grid = previewGrid;
    gridInteraction = null;
    previewGrid = null;
    if (changed) void saveGrid();
  }

  function cancelGridInteraction(): void {
    gridInteraction = null;
    previewGrid = null;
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
    const next = placeItem(grid, moved, CARD_CATALOG);
    if (JSON.stringify(next) === JSON.stringify(grid)) return;
    grid = next;
    void saveGrid();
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

  function formatValue(value: Scalar | undefined): string {
    if (value === undefined || value === null) return "— NOT TRANSMITTED —";
    if (typeof value === "boolean") return value ? "ON" : "OFF";
    if (typeof value === "number") {
      return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(value);
    }
    return ENUM_LABELS[value] ?? value;
  }

  function formatMetric(value: number): string {
    const rounded = Math.abs(value) < 0.005 ? 0 : value;
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(rounded);
  }

  function value(path: string, currentValues: TelemetryValues): Scalar | undefined {
    return currentValues[path];
  }

  function percent(raw: Scalar | undefined): number | null {
    if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
    const normalized = Math.abs(raw) <= 1 ? raw * 100 : raw;
    return Math.max(0, Math.min(100, normalized));
  }

  function visualValue(path: string, currentValues: TelemetryValues): string {
    const raw = value(path, currentValues);
    return raw === undefined || raw === null ? "—" : formatValue(raw);
  }

  function indexedRecords(prefix: string, currentValues: TelemetryValues): IndexedRecord[] {
    const records = new Map<number, IndexedRecord>();
    for (const [path, raw] of Object.entries(currentValues)) {
      if (!path.startsWith(prefix)) continue;
      const [indexText, ...rest] = path.slice(prefix.length).split(".");
      const index = Number(indexText);
      if (!Number.isInteger(index) || rest.length === 0) continue;
      const record = records.get(index) ?? {};
      record[rest.join(".")] = raw;
      records.set(index, record);
    }
    return [...records.entries()].sort(([left], [right]) => left - right).map(([, record]) => record);
  }

  function countermeasureTotal(type: string, currentValues: TelemetryValues): string {
    const amounts = indexedRecords("weapons.countermeasures.", currentValues)
      .filter((record) => record.type === type)
      .map((record) => record.amount)
      .filter((amount): amount is number => typeof amount === "number");
    return amounts.length ? String(amounts.reduce((sum, amount) => sum + amount, 0)) : "--";
  }

  function numberValue(path: string, currentValues: TelemetryValues): number | null {
    const raw = value(path, currentValues);
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  }

  function gaugePercent(raw: number | null, maximum: number): number {
    if (raw === null || maximum <= 0) return 0;
    return Math.max(0, Math.min(100, (raw / maximum) * 100));
  }

  function gaugeAngle(raw: number | null, maximum: number): number {
    return -90 + gaugePercent(raw, maximum) * 1.8;
  }

  function onlinePowerSystems(currentValues: TelemetryValues): number {
    return POWER_SYSTEMS.filter((system) => value(system.path, currentValues) === true).length;
  }

  function weaponStatus(record: IndexedRecord): { text: string; tone: string } {
    if (record.contained_in_preset === false) return { text: "NOT CONFIGURED", tone: "muted" };
    if (record.ready_to_fire === true) return { text: "READY", tone: "good" };
    if (record.is_powered === false) return { text: "POWERED OFF", tone: "muted" };
    if (record.is_powered === true) return { text: "STANDBY", tone: "warn" };
    return { text: "UNKNOWN", tone: "muted" };
  }
</script>

<svelte:head>
  <meta name="description" content="Local Star Citizen telemetry dashboard." />
</svelte:head>

<svelte:window
  onkeydown={(event) => {
    if (event.key === "Escape") {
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

<main class="app-shell" class:detached-shell={detachedView !== null} class:phone-shell={clientMode === "phone" || clientMode === "pair"}>
  <header class="masthead">
    <div class="brand-lockup">
      <svg class="brand-mark" viewBox="0 0 36 36" role="img" aria-label="Citizen Telemetry emblem">
        <path d="M18 2 32 10v16L18 34 4 26V10Z" />
        <path d="m18 7 7 12-7 10-7-10Z" />
        <path d="M18 7v22M11 19h14" />
      </svg>
      <div>
        {#if detachedView}
          <h1>{TAB_NAMES[detachedView]} <span>/</span> TELEMETRY</h1>
        {:else}
          <h1>FLIGHT SYSTEMS <span>/</span> TELEMETRY</h1>
        {/if}
        <p>STAR CITIZEN <i>·</i> {isPhone ? "PHONE LINK" : "LOCAL LINK"} <i>·</i> COCKPIT KEYBINDS{#if phoneAccess.listening && clientMode === "pc" && !detachedView} <button class="phone-badge" onclick={() => (showPhonePanel = true)}>PHONE ACCESS ON{phoneAccess.phones ? ` · ${phoneAccess.phones} CONNECTED` : ""}</button>{/if}{#if automationsArmed} <button class="armed-badge" onclick={() => { if (!detachedView) activeTab = "automations"; }}>AUTOMATIONS ARMED</button>{/if}</p>
      </div>
    </div>
    <div class="masthead-readouts">
      <div class="header-readout">
        <small>SHIP</small>
        <strong>{shipDisplayName(value("vehicle.state.class_name", values)) ?? "NO SIGNAL"}</strong>
      </div>
      <div class:good={statusTone === "good"} class:warn={statusTone !== "good"} class="live-status">
        <span class="status-dot"></span>
        <span>{statusText}</span>
      </div>
    </div>
  </header>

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
  </div>
  {:else if !detachedView}
  <section class="connection-bar" aria-label="Telemetry connection">
    <label for="address">ADDRESS</label>
    <input
      id="address"
      bind:value={address}
      disabled={connectionActive}
      spellcheck="false"
      onkeydown={(event) => {
        if (event.key === "Enter" && socketConnected && !connectionActive) connectTelemetry();
      }}
    />
    <button class="button" onclick={connectTelemetry} disabled={!socketConnected || connectionActive}>CONNECT</button>
    <button class="button" onclick={disconnectTelemetry} disabled={!socketConnected || !connectionActive}>DISCONNECT</button>
    <button class:active={logActive} class="button" onclick={toggleLog} disabled={!socketConnected}>
      {logActive ? "STOP LOG" : "START LOG"}
    </button>
    <span class="log-status">{logStatus}</span>
    <button
      class="button phone-button"
      class:active={phoneAccess.listening}
      title="Use a phone on the same Wi-Fi as a second screen"
      onclick={() => (showPhonePanel = true)}
    >PHONE{phoneAccess.listening ? " · ON" : ""}</button>
  </section>

  <div class="section-tabs" role="tablist" aria-label="Dashboard sections" tabindex="0">
    <button
      id="dashboard-tab"
      class:active={activeTab === "dashboard"}
      role="tab"
      aria-selected={activeTab === "dashboard"}
      aria-controls="dashboard-panel"
      onclick={() => (activeTab = "dashboard")}
    >DASHBOARD{#if detachedTabs.includes("dashboard")} <b class="detached-mark" title="Open in its own window">⧉</b>{/if}</button>
    <button
      id="alerts-tab"
      class:active={activeTab === "alerts"}
      role="tab"
      aria-selected={activeTab === "alerts"}
      aria-controls="alerts-panel"
      onclick={() => (activeTab = "alerts")}
    >ALERTS & SOUNDS <span>{enabledSoundCount}</span>{#if detachedTabs.includes("alerts")} <b class="detached-mark" title="Open in its own window">⧉</b>{/if}</button>
    <button
      id="cockpit-tab"
      class:active={activeTab === "cockpit"}
      role="tab"
      aria-selected={activeTab === "cockpit"}
      aria-controls="cockpit-panel"
      onclick={() => (activeTab = "cockpit")}
    >COCKPIT{#if detachedTabs.includes("cockpit")} <b class="detached-mark" title="Open in its own window">⧉</b>{/if}</button>
    <button
      id="automations-tab"
      class:active={activeTab === "automations"}
      role="tab"
      aria-selected={activeTab === "automations"}
      aria-controls="automations-panel"
      onclick={() => (activeTab = "automations")}
    >AUTOMATIONS{#if automationsArmed} <span class="armed-dot">ARMED</span>{/if}{#if detachedTabs.includes("automations")} <b class="detached-mark" title="Open in its own window">⧉</b>{/if}</button>
    {#if windowsAvailable}
      <div class="window-actions">
        {#if windowError}<small class="window-error">{windowError}</small>{/if}
        {#if !shownTabDetached}
          <button
            class="detach-button"
            disabled={activeTabDirty}
            title={activeTabDirty ? "Save or finish editing first" : "Open this tab in its own window, then place it on any screen"}
            onclick={() => openTabWindow(activeTab)}
          >⧉ OPEN {TAB_NAMES[activeTab]} IN NEW WINDOW</button>
        {/if}
      </div>
    {/if}
  </div>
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
    <div id="dashboard-panel" class="dashboard-tab-panel" role="tabpanel" aria-labelledby="dashboard-tab" tabindex="0">
  {#if !isPhone}
  <section class="layout-bar" class:editing={editLayout} aria-label="Dashboard customization">
    <div class="layout-actions">
      <button
        class="button"
        class:accent-button={!editLayout}
        class:edit-done={editLayout}
        aria-pressed={editLayout}
        onclick={() => {
          editLayout = !editLayout;
          showAddMenu = false;
          cancelGridInteraction();
        }}
      >{editLayout ? "✓ DONE" : "✎ EDIT LAYOUT"}</button>
      {#if editLayout}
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
                {#each availableCards as card}
                  <button onclick={() => addCard(card)}>{CARD_CATALOG[card].title}</button>
                {/each}
              {/if}
            </div>
          {/if}
        </div>
        <button class="button" onclick={resetLayout}>RESET</button>
        <label class="ship-images-toggle" title="Download top-view ship images from FleetYards.net and keep them on this PC">
          <input type="checkbox" checked={shipImagesEnabled} onchange={(event) => setShipImages(event.currentTarget.checked)} />
          SHIP IMAGES · FLEETYARDS.NET
        </label>
        <span class="hint">DRAG A TITLE BAR TO MOVE · DRAG THE CORNER TO RESIZE · KEYBOARD: ARROWS MOVE, SHIFT+ARROWS RESIZE · ESC CANCELS</span>
      {/if}
    </div>
    <span class="notice">{notice}</span>
  </section>
  {/if}

  {#if shownGrid.length === 0}
    <div class="empty-state">NO CARDS SHOWN · USE “✎ EDIT LAYOUT” THEN “+ ADD CARD”</div>
  {:else}
    <section
      class="dashboard-grid"
      class:editing={editLayout}
      class:interacting={gridInteraction !== null}
      bind:this={gridElement}
      style={`--grid-rows:${gridRows};--grid-row-height:${GRID_ROW_HEIGHT}px;--grid-gap:${GRID_GAP}px`}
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
        <article
          class="card"
          class:active-card={gridInteraction?.id === cardId}
          style={cardStyle(item)}
        >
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
              <button class="icon-button remove-button" title="Remove card" onclick={() => removeCard(cardId)}>×</button>
            {/if}
          </header>

            <div class="card-body">
              {#if cardId === "ship"}
                {@const hullValue = numberValue("vehicle.state.health", values)}
                {@const hull = hullValue !== null && hullValue > 0 ? percent(hullValue) : null}
                {@const shields = percent(value("vehicle.state.shields.level", values))}
                {@const shipClass = value("vehicle.state.class_name", values)}
                {@const shipName = value("vehicle.state.name", values)}
                <div class="ship-overview">
                  <div class="ship-identity">
                    <VehicleSilhouette type={value("vehicle.state.type", values)} live={statusTone === "good"} shipImage={shipImageUrl(shipClass, shipImagesEnabled)} />
                    <span>{shipDisplayName(shipClass) ?? "UNKNOWN SHIP"}</span>
                    <small>IDENTIFICATION · {statusTone === "good" ? "LIVE STREAM" : "STANDBY"}</small>
                  </div>
                  <div class="ship-detail">
                    <div class="ship-name">
                      <small>PLATFORM</small>
                      <strong>{shipDisplayName(shipName) ?? "NAME NOT TRANSMITTED"}</strong>
                      <span>{[value("vehicle.state.manufacturer", values), value("vehicle.state.type", values)].filter((part) => part !== undefined && part !== null && part !== "").map((part) => formatValue(part)).join(" · ") || "—"}</span>
                    </div>
                    <div class="ship-bars">
                      <div class="ship-bar-row">
                        <span>HULL</span>
                        <div class="ship-bar"><span class:unknown={hull === null} style={`width:${hull ?? 0}%`}></span></div>
                        <strong>{hull === null ? "N/A" : `${Math.round(hull)}%`}</strong>
                      </div>
                      <div class="ship-bar-row">
                        <span>SHIELDS</span>
                        <div class="ship-bar"><span class:unknown={shields === null} style={`width:${shields ?? 0}%`}></span></div>
                        <strong>{shields === null ? "N/A" : `${Math.round(shields)}%`}</strong>
                      </div>
                    </div>
                    <div class="ship-tags">
                      <span class:good={value("vehicle.state.power.powerplants", values) === true}>
                        <i></i> POWER PLANT {value("vehicle.state.power.powerplants", values) === true ? "ONLINE" : "INACTIVE"}
                      </span>
                      <span class:good={value("vehicle.state.power.engines", values) === true}>
                        <i></i> ENGINES {value("vehicle.state.power.engines", values) === true ? "ONLINE" : "INACTIVE"}
                      </span>
                      <span class:good={value("vehicle.state.lights_enabled", values) === true}>
                        <i></i> LIGHTS {value("vehicle.state.lights_enabled", values) === true ? "ON" : "OFF"}
                      </span>
                      <span>{visualValue("vehicle.state.flight.state.gear", values)}</span>
                    </div>
                    <div class="ship-systems" aria-label="System indicators">
                      {#each SYSTEM_INDICATORS as indicator (indicator.code)}
                        {@const signal = value(indicator.path, values)}
                        {@const tone = annunciatorTone(signal)}
                        <div
                          class="system-tile"
                          class:nominal={tone === "nominal"}
                          class:warning={tone === "warning"}
                          class:critical={tone === "critical"}
                          class:off={tone === "off"}
                          class:flashing={annunciatorFlashing(signal)}
                          title={`${indicator.label} · ${formatValue(signal)}`}
                        >
                          <SystemIcon code={indicator.code} />
                          <strong>{indicator.code}</strong>
                          <span>{indicator.label}</span>
                          <small>{annunciatorLabel(signal)}</small>
                        </div>
                      {/each}
                    </div>
                  </div>
                </div>
              {:else if cardId === "flight"}
                {@const speed = numberValue("vehicle.state.flight.instruments.speed", values)}
                {@const verticalSpeed = numberValue("vehicle.state.flight.instruments.vertical_speed_indicator", values)}
                {@const gForce = numberValue("vehicle.state.flight.instruments.g_meter.current", values)}
                <div class="flight-display">
                  <div class="speed-gauge">
                    <div class="instrument-kicker">SPEED · SCM</div>
                    <svg viewBox="0 0 180 120" role="img" aria-label="Speed gauge">
                      <path d="M18 98 A72 72 0 0 1 162 98" class="gauge-track" />
                      <path d="M18 98 A72 72 0 0 1 162 98" pathLength="100" class="gauge-value" style={`stroke-dasharray:${gaugePercent(speed, 900)} 100`} />
                      <g transform={`rotate(${gaugeAngle(speed, 900)} 90 98)`}>
                        <line x1="90" y1="98" x2="90" y2="39" class="gauge-needle" />
                      </g>
                      <circle cx="90" cy="98" r="4" class="gauge-hub" />
                      <text x="90" y="77" class="gauge-number">{speed === null ? "—" : formatMetric(speed)}</text>
                      <text x="90" y="91" class="gauge-unit">M/S</text>
                    </svg>
                    <div class="gauge-scale"><span>0</span><span>300</span><span>600</span><span>900</span></div>
                  </div>
                  <div class="flight-readouts">
                    <div class="flight-readout">
                      <span>VERTICAL SPEED</span>
                      <strong>{verticalSpeed === null ? "—" : formatMetric(verticalSpeed)} <small>m/s</small></strong>
                      <div class="readout-track"><span class:negative={verticalSpeed !== null && verticalSpeed < 0} style={`width:${gaugePercent(verticalSpeed === null ? null : Math.abs(verticalSpeed), 300)}%`}></span></div>
                    </div>
                    <div class="flight-readout">
                      <span>G-FORCE</span>
                      <strong>{gForce === null ? "—" : formatMetric(gForce)} <small>g</small></strong>
                      <div class="readout-track"><span style={`width:${gaugePercent(gForce, 12)}%`}></span></div>
                    </div>
                    <div class="flight-readout">
                      <span>ALTITUDE</span>
                      <strong>{visualValue("vehicle.state.flight.instruments.altitude", values)} <small>m</small></strong>
                      <div class="readout-track"><span style={`width:${gaugePercent(numberValue("vehicle.state.flight.instruments.altitude", values), 20000)}%`}></span></div>
                    </div>
                    <div class="flight-readout">
                      <span>HEADING</span>
                      <strong>{visualValue("vehicle.state.flight.instruments.heading", values)} <small>°</small></strong>
                      <div class="heading-ticks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
                    </div>
                  </div>
                </div>
                <div class="flight-status-strip">
                  <span class:offline={statusTone !== "good"}><i></i> {statusTone === "good" ? "LIVE LINK" : "LINK STANDBY"}</span>
                  <span>PROPULSION <strong>{value("vehicle.state.power.engines", values) === true ? "ONLINE" : "N/A"}</strong></span>
                  <span>BOOST <strong>{visualValue("vehicle.state.flight.instruments.boost.reserves", values)}</strong></span>
                </div>
              {:else if cardId === "shields"}
                {@const shieldLevel = shieldPercent(value("vehicle.state.shields.level", values))}
                <div class="shield-graphic" role="img" aria-label={`Shields ${shieldLevel === null ? "unknown" : `${Math.round(shieldLevel)} percent`}`}>
                  <ShieldDiagram faces={shieldFaces(values)} level={shieldLevel} shipImage={shipImageUrl(value("vehicle.state.class_name", values), shipImagesEnabled)} />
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
                <div class="fuel-bank">
                  {#each FUEL_METERS as meter (meter.path)}
                    {@const ratio = percent(value(meter.path, values))}
                    <div class="fuel-column">
                      <div class="fuel-tube"><span style={`height:${ratio ?? 0}%`}></span></div>
                      <strong>{ratio === null ? "N/A" : `${Math.round(ratio)}%`}</strong>
                      <span>{meter.label}</span>
                      {#if meter.path === HYDROGEN_PATH}
                        <em class="fuel-estimate" title="Time left at the burn rate of the last 90 seconds">{formatMinutes(fuelEstimate.hydrogenMinutes)}</em>
                      {:else if meter.path === QUANTUM_PATH}
                        <em class="fuel-estimate" title={fuelEstimate.lastJumpUse === null ? "Shown after your first quantum jump" : `Jumps left like the last one (${Math.round(fuelEstimate.lastJumpUse * 100)}% of the tank)`}>{formatJumps(fuelEstimate.quantumJumps)}</em>
                      {:else}
                        <em class="fuel-estimate" aria-hidden="true">&nbsp;</em>
                      {/if}
                    </div>
                  {/each}
                </div>
                <div class="fuel-footer"><span>FUEL RESERVES</span><i></i><strong>{statusTone === "good" ? "LIVE" : "STANDBY"}</strong></div>
              {:else if cardId === "power"}
                {@const powerOnline = onlinePowerSystems(values)}
                <div class="power-overview">
                  <strong>{powerOnline}<small>/{POWER_SYSTEMS.length}</small></strong>
                  <span>SYSTEMS ONLINE</span>
                  <i></i>
                </div>
                <div class="power-grid">
                  {#each POWER_SYSTEMS as system (system.path)}
                    {@const enabled = value(system.path, values)}
                    <div class="power-node" class:enabled={enabled === true} class:disabled={enabled === false}>
                      <i></i>
                      <span>{system.label}</span>
                      <strong>{enabled === true ? "ON" : enabled === false ? "OFF" : "N/A"}</strong>
                    </div>
                  {/each}
                </div>
              {:else if cardId === "weapons"}
                {@const weapons = indexedRecords("weapons.weapons.", values)}
                {@const contained = weapons.filter((weapon) => typeof weapon.contained_in_preset === "boolean")}
                {@const configuredCount = contained.length === weapons.length ? contained.filter((weapon) => weapon.contained_in_preset).length : null}
                {@const gimbals = value("weapons.settings.gimbals_locked", values)}
                {@const extraSettings = cardValues(cardId, values).filter(([path]) => path.startsWith("weapons.settings.") && !path.endsWith(".gimbals_locked"))}
                {@const presetName = value("weapons.preset_name", values)}
                <div class="weapons-summary">
                  <div class="configured-count">
                    <strong>{weapons.length ? (configuredCount === null ? weapons.length : `${configuredCount}/${weapons.length}`) : "—"}</strong>
                    <small>{configuredCount === null ? "WEAPONS DETECTED" : "CONFIGURED"}</small>
                  </div>
                  <div class="gimbal-chip" class:good={gimbals === true} class:warn={gimbals === false}>
                    {gimbals === true ? "GIMBALS LOCKED" : gimbals === false ? "GIMBALS FREE" : "GIMBALS —"}
                  </div>
                  <div class="countermeasure">
                    <strong>{countermeasureTotal("COUNTERMEASURE_TYPE_DECOY", values)}</strong>                    <small>DECOYS</small>
                  </div>
                  <div class="countermeasure">
                    <strong>{countermeasureTotal("COUNTERMEASURE_TYPE_NOISE", values)}</strong>                    <small>NOISE</small>
                  </div>
                </div>
                {#if presetName}
                  <div class="preset-line">PRESET {formatValue(value("weapons.preset_index", values))} · {formatValue(presetName)}</div>
                {/if}
                <div class="weapon-list">
                  {#if weapons.length === 0}
                    <p class="empty-inline">NO WEAPONS REPORTED</p>
                  {:else}
                    {#each weapons as weapon, index}
                      {@const weaponState = weaponStatus(weapon)}
                      <div class="weapon-row">
                        <span class="weapon-light" class:good={weaponState.tone === "good"} class:warn={weaponState.tone === "warn"}></span>
                        <span class="weapon-name">{typeof weapon.name === "string" && weapon.name ? weapon.name : `WEAPON ${index + 1}`}</span>
                        <strong class={`weapon-state ${weaponState.tone}`}>{weaponState.text}</strong>
                      </div>
                    {/each}
                  {/if}
                </div>
                {#if extraSettings.length}
                  <div class="settings-grid">
                    {#each extraSettings as [path, setting]}
                      <div><span>{fieldLabel(path)}</span><strong>{formatValue(setting)}</strong></div>
                    {/each}
                  </div>
                {/if}
                <p class="weapon-note">AMMO COUNTS AND FIRING HISTORY NOT PROVIDED BY THE GAME</p>
              {:else if cardId === "events"}
                {@const recentEvents = indexedRecords("events.events.", values).slice(-5).reverse()}
                <div class="activity-feed">
                  {#if recentEvents.length}
                    {#each recentEvents as event, index}
                      <div class="activity-item">
                        <span class="activity-index">{String(recentEvents.length - index).padStart(2, "0")}</span>
                        <div>
                          <strong>{formatValue(event.type)}</strong>
                          <small>STREAM EVENT</small>
                        </div>
                        <i></i>
                      </div>
                    {/each}
                  {:else}
                    <div class="activity-empty">
                      <span class="activity-pulse"></span>
                      <strong>STANDBY</strong>
                      <small>No recent game events.</small>
                    </div>
                  {/if}
                </div>
              {:else if cardId === "vitals"}
                <div class="vital-meters">
                  {#each ["health", "oxygen", "hunger", "thirst"] as metric}
                    {@const current = value(`actor.vitals.${metric}.current`, values)}
                    {@const maximum = value(`actor.vitals.${metric}.max`, values)}
                    {@const ratio = typeof current === "number" ? (typeof maximum === "number" && maximum > 0 ? Math.max(0, Math.min(100, current / maximum * 100)) : percent(current)) : null}
                    <div class="vital-meter">
                      <div class="ring" class:low={ratio !== null && ratio < 25} style={`--progress:${ratio ?? 0}%`}>
                        <strong>{ratio === null ? "—" : `${Math.round(ratio)}%`}</strong>
                      </div>
                      <small>{FIELD_LABELS[metric]?.toUpperCase() ?? metric.toUpperCase()}</small>
                    </div>
                  {/each}
                </div>
              {/if}

              {#if cardId !== "weapons" && cardId !== "ship" && cardId !== "power" && cardId !== "events" && cardId !== "fuel"}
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
  {:else if activeTab === "alerts"}
    <div id="alerts-panel" class="sound-alerts-panel" role="tabpanel" aria-labelledby="alerts-tab" tabindex="0">
      <header class="sound-alerts-heading">
        <div>
          <p>ONE PICKER · YOUR RULES · LOCAL AUDIO</p>
          <h2>SOUND ALERTS</h2>
          <span>Choose any telemetry field or game event, then decide when its sound should play.</span>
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
        <span>SAVED IN CONFIG/SAVES · PROFILES INCLUDE ALERTS, AUDIO & VOLUME</span>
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
            <div class="rule-source-inputs">
              <input
                type="search"
                bind:value={customRuleFilter}
                placeholder="Filter fields…"
                aria-label="Filter telemetry fields"
              />
              <select id="new-rule-source" bind:value={customRuleSourceId} onchange={setNewRuleSource}>
                {#if filteredNumericFields.length}
                  <optgroup label="NUMBERS">
                    {#each filteredNumericFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                {/if}
                {#if filteredBooleanFields.length}
                  <optgroup label="ON / OFF">
                    {#each filteredBooleanFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                {/if}
                {#if filteredStringFields.length}
                  <optgroup label="STATES / TEXT">
                    {#each filteredStringFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                {/if}
                {#if filteredEventSources.length}
                  <optgroup label="GAME EVENTS">
                    {#each filteredEventSources as source (source.id)}
                      <option value={source.id}>{source.label}</option>
                    {/each}
                  </optgroup>
                {/if}
              </select>
            </div>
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
              <label>
                WHAT TO LISTEN FOR
                <select value={sourceOptionId(rule)} onchange={(event) => updateCustomRuleSource(rule, event)}>
                  <optgroup label="NUMERIC TELEMETRY">
                    {#each numericFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="BOOLEAN TELEMETRY">
                    {#each booleanFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="STATE / TEXT TELEMETRY">
                    {#each stringFields as field (field.path)}
                      <option value={`field:${field.path}`}>{fieldOptionLabel(field)}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="GAME EVENTS">
                    {#each EVENT_ALERT_SOURCES as source (source.id)}
                      <option value={source.id}>{source.label}</option>
                    {/each}
                  </optgroup>
                </select>
                <small class="rule-hint">{sourceHint(sourceOptionId(rule), values)}</small>
              </label>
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
                disabled={!rule.audio}
                aria-label={`${rule.label} volume`}
                onchange={(event) => setSoundVolume(rule.id, event)}
              />
            </label>
            <label class="sound-alert-toggle">
              <input
                type="checkbox"
                checked={rule.enabled}
                disabled={!rule.audio}
                onchange={(event) => setSoundEnabled(rule.id, event.currentTarget.checked)}
              />
              <span>ENABLED</span>
            </label>
            <label class="sound-file-picker" title={rule.fileName ?? "Choose a local audio file"}>
              <span>{rule.fileName ?? "CHOOSE AUDIO FILE"}</span>
              <input
                type="file"
                accept="audio/*"
                aria-label={`Choose a sound for ${rule.label}`}
                onchange={(event) => selectSound(rule.id, event)}
              />
            </label>
            <button class="button" disabled={!rule.audio} onclick={() => playSound(rule.id)}>PREVIEW</button>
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
                disabled={!sound?.audio}
                aria-label={`${alert.label} volume`}
                onchange={(event) => setSoundVolume(alert.id, event)}
              />
            </label>
            <label class="sound-alert-toggle">
              <input
                type="checkbox"
                checked={sound?.enabled ?? false}
                disabled={!sound?.audio}
                onchange={(event) => setSoundEnabled(alert.id, event.currentTarget.checked)}
              />
              <span>ENABLED</span>
            </label>
            <label class="sound-file-picker" title={sound?.fileName ?? "Choose a local audio file"}>
              <span>{sound?.fileName ?? "CHOOSE AUDIO FILE"}</span>
              <input
                type="file"
                accept="audio/*"
                aria-label={`Choose a sound for ${alert.label}`}
                onchange={(event) => selectSound(alert.id, event)}
              />
            </label>
            <button class="button" disabled={!sound?.audio} onclick={() => playSound(alert.id)}>PREVIEW</button>
            <button class="button remove-sound-button" disabled={!sound?.audio} onclick={() => deleteSound(alert.id)}>REMOVE</button>
          </article>
        {/each}
        {#if !customSoundRules.length && !legacySoundAlerts.length}
          <p class="sound-alerts-empty">NO SOUND RULES YET · PICK A TELEMETRY FIELD OR EVENT ABOVE</p>
        {/if}
      </div>
      <p class="sound-alerts-footnote">
        Number fields can use threshold crossings; state fields can use changes or exact values. Your current alerts and sounds are saved on this PC and come back at every launch; named profiles are in config/saves.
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
      active={activeTab === "cockpit" && !shownTabDetached}
      {clientId}
      externalRevision={externalRevisions.controls}
      ondirty={(dirty) => (cockpitDirty = dirty)}
      {values}
      fields={telemetryFields}
      enumLabels={ENUM_LABELS}
      format={(value) => formatValue(value as Scalar | undefined)}
      remote={isPhone}
      {shipProfile}
      macro={runningMacro}
    />
  </div>
  {#if !isPhone}
  <div
    id="automations-panel"
    class="dashboard-tab-panel"
    style:display={activeTab === "automations" && !shownTabDetached ? null : "none"}
    role="tabpanel"
    aria-labelledby="automations-tab"
    tabindex="0"
  >
    <AutomationsTab
      active={activeTab === "automations" && !shownTabDetached}
      {clientId}
      externalRevision={externalRevisions.automations}
      ondirty={(dirty) => (automationsDirty = dirty)}
      {values}
      fields={telemetryFields}
      enumLabels={ENUM_LABELS}
      format={(value) => formatValue(value as Scalar | undefined)}
      {fieldLabel}
      armed={automationsArmed}
      met={automationMet}
      log={automationLog}
      serverError={automationError}
      {shipProfile}
    />
  </div>
  {/if}
  {/if}

  <footer class="telemetry-footer">
    <span>STREAM {statusTone === "good" ? "ACTIVE" : "WAITING"}</span>
    <i>·</i><span>{fieldCount} FIELDS</span>
  </footer>
</main>
