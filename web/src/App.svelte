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

  type Scalar = string | number | boolean | null;
  type SoundProfileSummary = { id: string; name: string };
  type TelemetryValues = Record<string, Scalar>;
  type IndexedRecord = Record<string, Scalar>;
  type CardSize = { columns: number; height: number };
  type ActiveCardResize = {
    cardId: string;
    pointerId: number;
    startX: number;
    startY: number;
    startColumns: number;
    startHeight: number;
    minColumns: number;
    maxColumns: number;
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

  const DEFAULT_LAYOUT = [
    "flight",
    "ship",
    "shields",
    "landing_gear",
    "fuel",
    "power",
    "weapons",
    "vitals",
    "environment",
    "flight_settings",
    "events",
    "force_feedback",
    "turret",
    "other"
  ];

  const CARD_CATALOG: Record<string, { title: string; span: number }> = {
    flight: { title: "FLIGHT & INSTRUMENTS", span: 2 },
    ship: { title: "SHIP & SYSTEMS", span: 2 },
    shields: { title: "SHIELDS", span: 1 },
    landing_gear: { title: "GEAR & VTOL", span: 1 },
    fuel: { title: "FUEL", span: 1 },
    power: { title: "POWER", span: 1 },
    weapons: { title: "WEAPONS", span: 2 },
    vitals: { title: "PILOT STATUS", span: 1 },
    environment: { title: "ENVIRONMENT", span: 1 },
    flight_settings: { title: "FLIGHT SETTINGS", span: 2 },
    events: { title: "ACTIVITY", span: 1 },
    force_feedback: { title: "FORCE FEEDBACK", span: 1 },
    turret: { title: "TURRET", span: 1 },
    other: { title: "OTHER DATA", span: 2 }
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

  const FUEL_METERS = [
    { path: "vehicle.state.flight.instruments.hydrogen_fuel", label: "HYDROGEN" },
    { path: "vehicle.state.flight.instruments.quantum_fuel", label: "QUANTUM" },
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
  let layout = [...DEFAULT_LAYOUT];
  let collapsedCards = new Set<string>();
  let wideCards = new Set<string>();
  let cardSizes: Record<string, CardSize> = {};
  let gridColumns = 4;
  let activeCardResize: ActiveCardResize | null = null;
  let address = "127.0.0.1:2942";
  let statusText = "DISCONNECTED";
  let statusTone = "warning";
  let logActive = false;
  let logStatus = "LOG INACTIVE";
  let activeTab: "dashboard" | "alerts" = "dashboard";
  let savedSounds: Record<SoundAlertId, StoredSoundAlert> = {};
  let soundStatus = "SOUNDS ARE STORED LOCALLY IN THIS BROWSER";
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
  let draggingCard: string | null = null;
  let dragTarget: string | null = null;
  let notice = "LOCAL LAYOUT";
  const playingSounds: { audio: HTMLAudioElement; url: string }[] = [];
  const repeatTimers = new Map<SoundAlertId, number>();
  let activeRepeatAlertIds = new Set<SoundAlertId>();

  $: availableCards = Object.keys(CARD_CATALOG).filter((card) => !layout.includes(card));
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
  $: legacySoundAlerts = SOUND_ALERTS.filter((alert) => Boolean(savedSounds[alert.id]?.audio));

  onMount(() => {
    loadLayout();
    loadWideCards();
    loadCardSizes();
    updateGridColumns();
    window.addEventListener("resize", updateGridColumns);
    void loadSavedSounds();
    void refreshSoundProfiles();
    connectSocket();

    return () => {
      window.removeEventListener("resize", updateGridColumns);
      stopAllRepeatingSounds();
      socket?.close();
      stopPlayingSounds();
    };
  });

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
        if (nextStatusTone === "good" && nextFrameCount > frameCount) {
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
        statusText = typeof message.statusText === "string" ? message.statusText : statusText;
        statusTone = nextStatusTone;
        logActive = message.logActive === true;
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
      stopAllRepeatingSounds();
      statusText = "LOCAL SERVER DISCONNECTED";
      statusTone = "warning";
      window.setTimeout(() => {
        if (!socketConnected) connectSocket();
      }, 1500);
    });
  }

  async function loadSavedSounds(): Promise<void> {
    try {
      const sounds = await loadSoundAlerts();
      const next: Record<SoundAlertId, StoredSoundAlert> = {};
      for (const sound of sounds) next[sound.id] = sound;
      savedSounds = next;
      const soundCount = sounds.filter((sound) => sound.audio).length;
      soundStatus = soundCount ? `${soundCount} CUSTOM SOUND(S) LOADED` : "NO CUSTOM SOUNDS ASSIGNED";
      soundStatusTone = "muted";
    } catch (error) {
      soundStatus = `SOUND STORAGE ERROR · ${String(error)}`;
      soundStatusTone = "error";
    }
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
    void saveSoundAlert(updated)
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
    void saveSoundAlert(sound)
      .then(() => setSoundStatus(`SAVED · ${file.name}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND · ${String(error)}`, true));
  }

  function setSoundEnabled(alertId: SoundAlertId, enabled: boolean): void {
    const sound = savedSounds[alertId];
    if (!sound?.audio) return;
    if (!enabled) stopRepeatingSound(alertId);
    const updated = { ...sound, enabled };
    savedSounds = { ...savedSounds, [alertId]: updated };
    void saveSoundAlert(updated)
      .then(() => setSoundStatus(`${enabled ? "ENABLED" : "DISABLED"} · ${sound.fileName}`))
      .catch((error: unknown) => setSoundStatus(`COULD NOT SAVE SOUND SETTING · ${String(error)}`, true));
  }

  function deleteSound(alertId: SoundAlertId): void {
    const sound = savedSounds[alertId];
    if (!sound) return;
    stopRepeatingSound(alertId);
    void removeSoundAlert(alertId)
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
    void saveSoundAlert(rule)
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
    void removeSoundAlert(ruleId)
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
    return `${field.label}${field.unit ? ` (${field.unit})` : ""} · ${field.path} · ${fieldValueLabel(field.path)}`;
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

  async function loadLayout(): Promise<void> {
    try {
      const response = await fetch("/api/layout");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { layout?: unknown };
      if (
        Array.isArray(data.layout) &&
        data.layout.every((card) => typeof card === "string" && card in CARD_CATALOG)
      ) {
        layout = [...new Set(data.layout as string[])];
      }
    } catch (error) {
      notice = `DEFAULT LAYOUT · ${String(error)}`;
    }
  }

  async function saveLayout(): Promise<void> {
    try {
      const response = await fetch("/api/layout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout })
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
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
    if (!CARD_CATALOG[card] || layout.includes(card)) return;
    layout = [...layout, card];
    showAddMenu = false;
    void saveLayout();
  }

  function removeCard(card: string): void {
    layout = layout.filter((item) => item !== card);
    collapsedCards.delete(card);
    collapsedCards = new Set(collapsedCards);
    void saveLayout();
  }

  function resetLayout(): void {
    layout = [...DEFAULT_LAYOUT];
    collapsedCards = new Set();
    void saveLayout();
  }

  function toggleCollapsed(card: string): void {
    const next = new Set(collapsedCards);
    if (next.has(card)) next.delete(card);
    else next.add(card);
    collapsedCards = next;
  }

  function loadWideCards(): void {
    try {
      const saved = JSON.parse(localStorage.getItem("wideCards") ?? "[]") as unknown;
      if (Array.isArray(saved) && saved.every((item) => typeof item === "string")) {
        wideCards = new Set(saved);
      }
    } catch {
      wideCards = new Set();
    }
  }

  function loadCardSizes(): void {
    try {
      const saved = JSON.parse(localStorage.getItem("cardSizes") ?? "{}") as unknown;
      if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return;
      const next: Record<string, CardSize> = {};
      for (const [cardId, value] of Object.entries(saved as Record<string, unknown>)) {
        const definition = CARD_CATALOG[cardId];
        if (typeof value !== "object" || value === null || !definition) continue;
        const size = value as Record<string, unknown>;
        if (
          typeof size.columns !== "number" ||
          !Number.isInteger(size.columns) ||
          size.columns < definition.span ||
          size.columns > 4 ||
          typeof size.height !== "number" ||
          !Number.isFinite(size.height) ||
          size.height < 0 ||
          size.height > 2000
        ) continue;
        next[cardId] = { columns: size.columns, height: size.height };
      }
      cardSizes = next;
    } catch (error) {
      cardSizes = {};
      notice = `CARD SIZE SETTINGS ERROR · ${String(error)}`;
    }
  }

  function requestedCardColumns(cardId: string): number {
    const definition = CARD_CATALOG[cardId];
    if (!definition) return 1;
    return cardSizes[cardId]?.columns ?? (wideCards.has(cardId) ? 4 : definition.span);
  }

  function saveCardSizes(): void {
    try {
      localStorage.setItem("cardSizes", JSON.stringify(cardSizes));
      notice = "CARD SIZES SAVED";
    } catch (error) {
      notice = `COULD NOT SAVE CARD SIZES · ${String(error)}`;
    }
  }

  function updateGridColumns(): void {
    gridColumns = window.matchMedia("(max-width: 720px)").matches
      ? 1
      : window.matchMedia("(max-width: 1120px)").matches
        ? 2
        : 4;
  }

  function toggleWidth(card: string): void {
    const next = new Set(wideCards);
    const definition = CARD_CATALOG[card];
    if (!definition) return;
    const currentColumns = requestedCardColumns(card);
    const targetColumns = currentColumns > definition.span ? definition.span : 4;
    if (targetColumns === 4) next.add(card);
    else next.delete(card);
    wideCards = next;
    localStorage.setItem("wideCards", JSON.stringify([...wideCards]));
    cardSizes = {
      ...cardSizes,
      [card]: { columns: targetColumns, height: cardSizes[card]?.height ?? 0 }
    };
    saveCardSizes();
  }

  function startCardResize(event: PointerEvent, cardId: string): void {
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLButtonElement) || event.button !== 0) return;
    const card = handle.closest(".card");
    const grid = card?.closest(".dashboard-grid");
    const definition = CARD_CATALOG[cardId];
    if (!card || !(grid instanceof HTMLElement) || !definition) return;

    event.preventDefault();
    event.stopPropagation();
    const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
    const columnWidth = (grid.clientWidth - gap * (gridColumns - 1)) / gridColumns;
    activeCardResize = {
      cardId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startColumns: Math.min(requestedCardColumns(cardId), gridColumns),
      startHeight: cardSizes[cardId]?.height || card.getBoundingClientRect().height,
      minColumns: Math.min(definition.span, gridColumns),
      maxColumns: gridColumns,
      columnStep: Math.max(1, columnWidth + gap)
    };
    handle.setPointerCapture(event.pointerId);
  }

  function resizeCard(event: PointerEvent, cardId: string): void {
    const resize = activeCardResize;
    if (!resize || resize.cardId !== cardId || resize.pointerId !== event.pointerId) return;
    const columns = Math.max(
      resize.minColumns,
      Math.min(
        resize.maxColumns,
        resize.startColumns + Math.round((event.clientX - resize.startX) / resize.columnStep)
      )
    );
    const height = Math.max(0, Math.round(resize.startHeight + event.clientY - resize.startY));
    cardSizes = { ...cardSizes, [cardId]: { columns, height } };
  }

  function finishCardResize(event: PointerEvent): void {
    if (!activeCardResize || activeCardResize.pointerId !== event.pointerId) return;
    activeCardResize = null;
    saveCardSizes();
  }

  function startDrag(event: DragEvent, card: string): void {
    if ((event.target as HTMLElement | null)?.closest("button")) {
      event.preventDefault();
      return;
    }
    draggingCard = card;
    event.dataTransfer?.setData("text/plain", card);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  }

  function allowDrop(event: DragEvent, target: string): void {
    event.preventDefault();
    if (draggingCard && draggingCard !== target) dragTarget = target;
  }

  function dropCard(event: DragEvent, target: string): void {
    event.preventDefault();
    const source = draggingCard ?? event.dataTransfer?.getData("text/plain");
    if (!source || source === target || !layout.includes(source) || !layout.includes(target)) {
      clearDrag();
      return;
    }
    const next = layout.filter((card) => card !== source);
    next.splice(next.indexOf(target), 0, source);
    layout = next;
    clearDrag();
    void saveLayout();
  }

  function clearDrag(): void {
    draggingCard = null;
    dragTarget = null;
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
    if (card === "landing_gear") return path.endsWith(".gear") || path.endsWith(".vtol");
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

  function deploymentLabel(path: string, label: string, currentValues: TelemetryValues): string {
    const state = value(path, currentValues);
    if (typeof state !== "string") return `${label}: UNKNOWN`;
    if (state.endsWith("_DEPLOYED")) return `${label} DEPLOYED`;
    if (state.endsWith("_RETRACTED")) return `${label} RETRACTED`;
    if (state.endsWith("_DEPLOYING") || state.endsWith("_RETRACTING")) return `${label} MOVING`;
    return `${label}: ${formatValue(state)}`;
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

  function annunciatorTone(raw: Scalar | undefined): string {
    if (raw === "ANNUNCIATOR_STATE_MAJOR_ON" || raw === "ANNUNCIATOR_STATE_MAJOR_FLASHING") return "critical";
    if (raw === "ANNUNCIATOR_STATE_MINOR_ON") return "warning";
    if (raw === "ANNUNCIATOR_STATE_OFF") return "off";
    if (raw === "ANNUNCIATOR_STATE_NOMINAL") return "nominal";
    return "unknown";
  }

  function annunciatorLabel(raw: Scalar | undefined): string {
    const tone = annunciatorTone(raw);
    if (tone === "critical") return "ALERT";
    if (tone === "warning") return "CAUTION";
    if (tone === "off") return "OFF";
    if (tone === "nominal") return "NOMINAL";
    return "N/A";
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

<main class="app-shell">
  <header class="masthead">
    <div class="brand-lockup">
      <svg class="brand-mark" viewBox="0 0 36 36" role="img" aria-label="Citizen Telemetry emblem">
        <path d="M18 2 32 10v16L18 34 4 26V10Z" />
        <path d="m18 7 7 12-7 10-7-10Z" />
        <path d="M18 7v22M11 19h14" />
      </svg>
      <div>
        <h1>FLIGHT SYSTEMS <span>/</span> TELEMETRY</h1>
        <p>STAR CITIZEN <i>·</i> LOCAL LINK <i>·</i> READ ONLY</p>
      </div>
    </div>
    <div class="masthead-readouts">
      <div class="header-readout">
        <small>SHIP</small>
        <strong>{value("vehicle.state.class_name", values) ? formatValue(value("vehicle.state.class_name", values)) : "NO SIGNAL"}</strong>
      </div>
      <div class:good={statusTone === "good"} class:warn={statusTone !== "good"} class="live-status">
        <span class="status-dot"></span>
        <span>{statusText}</span>
      </div>
      <div class="frame-readout">
        <strong>{frameCount.toLocaleString("en-US")}</strong>
        <small>FRAMES · {fieldCount} FIELDS</small>
      </div>
    </div>
  </header>

  <section class="connection-bar" aria-label="Telemetry connection">
    <label for="address">ADDRESS</label>
    <input id="address" bind:value={address} disabled={statusTone === "good"} />
    <button class="button" onclick={connectTelemetry} disabled={!socketConnected || statusTone === "good"}>CONNECT</button>
    <button class="button" onclick={disconnectTelemetry} disabled={!socketConnected || statusTone !== "good"}>DISCONNECT</button>
    <button class:active={logActive} class="button" onclick={toggleLog} disabled={!socketConnected}>
      {logActive ? "STOP LOG" : "START LOG"}
    </button>
    <span class="log-status">{logStatus}</span>
  </section>

  <div class="section-tabs" role="tablist" aria-label="Dashboard sections" tabindex="0">
    <button
      id="dashboard-tab"
      class:active={activeTab === "dashboard"}
      role="tab"
      aria-selected={activeTab === "dashboard"}
      aria-controls="dashboard-panel"
      onclick={() => (activeTab = "dashboard")}
    >DASHBOARD</button>
    <button
      id="alerts-tab"
      class:active={activeTab === "alerts"}
      role="tab"
      aria-selected={activeTab === "alerts"}
      aria-controls="alerts-panel"
      onclick={() => (activeTab = "alerts")}
    >ALERTS & SOUNDS <span>{enabledSoundCount}</span></button>
  </div>

  {#if activeTab === "dashboard"}
    <div id="dashboard-panel" class="dashboard-tab-panel" role="tabpanel" aria-labelledby="dashboard-tab" tabindex="0">
  <section class="layout-bar" aria-label="Dashboard customization">
    <div class="layout-actions">
      <div class="add-wrap">
        <button class="button accent-button" onclick={() => (showAddMenu = !showAddMenu)}>+ ADD CARD</button>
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
      <span class="hint">DRAG HEADER TO MOVE · DRAG CORNER TO RESIZE · − COLLAPSE / ↔ WIDTH · × REMOVE</span>
    </div>
    <span class="notice">{notice}</span>
  </section>

  {#if layout.length === 0}
    <div class="empty-state">NO CARDS SHOWN · USE “+ ADD CARD”</div>
  {:else}
    <section class="dashboard-grid" aria-label="Telemetry dashboard">
      {#each layout as cardId (cardId)}
        {@const definition = CARD_CATALOG[cardId]}
        {@const isCollapsed = collapsedCards.has(cardId)}
        {@const cardColumns = Math.min(cardSizes[cardId]?.columns ?? (wideCards.has(cardId) ? 4 : definition.span), gridColumns)}
        <article
          class="card span-{cardColumns}"
          style={`--card-min-height:${cardSizes[cardId]?.height ?? 0}px`}
          class:dragging={draggingCard === cardId}
          class:drop-target={dragTarget === cardId && draggingCard !== cardId}
          class:collapsed={isCollapsed}
          ondragover={(event) => allowDrop(event, cardId)}
          ondragleave={() => {
            if (dragTarget === cardId) dragTarget = null;
          }}
          ondrop={(event) => dropCard(event, cardId)}
        >
          {#if dragTarget === cardId && draggingCard !== cardId}
            <div class="drop-preview">
              <strong>DROP PREVIEW</strong>
              <span>BEFORE · {definition.title}</span>
              <small>RELEASE TO PLACE</small>
            </div>
          {/if}

          <header
            class="card-header"
            role="group"
            aria-label={`Move ${definition.title}`}
            draggable="true"
            ondragstart={(event) => startDrag(event, cardId)}
            ondragend={clearDrag}
          >
            <span class="drag-grip" aria-hidden="true">⠿</span>
            <h2>{definition.title}</h2>
            <button class="icon-button" title={isCollapsed ? "Expand card" : "Collapse card"} onclick={() => toggleCollapsed(cardId)}>
              {isCollapsed ? "+" : "−"}
            </button>
            <button class="icon-button" title={wideCards.has(cardId) ? "Narrow card" : "Widen card"} onclick={() => toggleWidth(cardId)}>
              ↔
            </button>
            <button class="icon-button remove-button" title="Remove card" onclick={() => removeCard(cardId)}>×</button>
          </header>

          {#if !isCollapsed}
            <div class="card-body">
              {#if cardId === "ship"}
                {@const hullValue = numberValue("vehicle.state.health", values)}
                {@const hull = hullValue !== null && hullValue > 0 ? percent(hullValue) : null}
                {@const shields = percent(value("vehicle.state.shields.level", values))}
                {@const shipClass = value("vehicle.state.class_name", values)}
                {@const shipName = value("vehicle.state.name", values)}
                <div class="ship-overview">
                  <div class="ship-identity">
                    <svg viewBox="0 0 150 140" role="img" aria-label="Vector ship silhouette">
                      <circle cx="75" cy="65" r="54" class="ship-orbit" />
                      <path d="m75 16 15 34 25 18-11 31-29-12-29 12-11-31 25-18Z" class="ship-hull" />
                      <path d="M75 19v68M50 50l25 13 25-13M46 99l29-12 29 12" class="ship-line" />
                      <circle cx="75" cy="116" r="4" class="ship-light" />
                    </svg>
                    <span>{shipClass ? formatValue(shipClass) : "UNKNOWN SHIP"}</span>
                    <small>IDENTIFICATION · {statusTone === "good" ? "LIVE STREAM" : "STANDBY"}</small>
                  </div>
                  <div class="ship-detail">
                    <div class="ship-name">
                      <small>PLATFORM</small>
                      <strong>{shipName ? formatValue(shipName) : "NAME NOT TRANSMITTED"}</strong>
                      <span>{visualValue("vehicle.state.manufacturer", values)} · {formatValue(value("vehicle.state.type", values))}</span>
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
                        <div class="system-tile" class:nominal={tone === "nominal"} class:warning={tone === "warning"} class:critical={tone === "critical"} class:off={tone === "off"}>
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
                <div class="shield-graphic">
                  <div class="shield-face top-face"><small>FACE 1</small><strong>{visualValue("vehicle.state.shields.faces.0", values)}</strong></div>
                  <div class="shield-face right-face"><small>FACE 2</small><strong>{visualValue("vehicle.state.shields.faces.1", values)}</strong></div>
                  <div class="shield-face bottom-face"><small>FACE 3</small><strong>{visualValue("vehicle.state.shields.faces.2", values)}</strong></div>
                  <div class="shield-face left-face"><small>FACE 4</small><strong>{visualValue("vehicle.state.shields.faces.3", values)}</strong></div>
                  <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 7 47 30 30 53 13 30Z" /></svg>
                  <span>GLOBAL {percent(value("vehicle.state.shields.level", values)) ?? "—"}{percent(value("vehicle.state.shields.level", values)) === null ? "" : "%"}</span>
                </div>
              {:else if cardId === "landing_gear"}
                <div class="gear-graphic">
                  <svg viewBox="0 0 180 110" role="img" aria-label="Landing gear vector diagram">
                    <path d="M90 10 108 45 132 58 122 73 90 61 58 73 48 58 72 45Z" class="gear-hull" />
                    <path d="M90 14v48M62 71 52 93M118 71l10 22M90 62v34" class="gear-strut" />
                    <circle cx="52" cy="96" r="5" class="gear-wheel" />
                    <circle cx="128" cy="96" r="5" class="gear-wheel" />
                    <circle cx="90" cy="98" r="5" class="gear-wheel" />
                  </svg>
                  <strong>{deploymentLabel("vehicle.state.flight.state.gear", "GEAR", values)}</strong>
                  <span>{deploymentLabel("vehicle.state.flight.state.vtol", "VTOL", values)}</span>
                </div>
              {:else if cardId === "fuel"}
                <div class="fuel-bank">
                  {#each FUEL_METERS as meter (meter.path)}
                    {@const ratio = percent(value(meter.path, values))}
                    <div class="fuel-column">
                      <div class="fuel-tube"><span style={`height:${ratio ?? 0}%`}></span></div>
                      <strong>{ratio === null ? "N/A" : `${Math.round(ratio)}%`}</strong>
                      <span>{meter.label}</span>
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
                <div class="value-list">
                  {#each cardValues(cardId, values) as [path, raw] (path)}
                    <div class="value-row" title={path}>
                      <span>{fieldLabel(path)}</span>
                      <strong>{formatValue(raw)}</strong>
                    </div>
                  {:else}
                    <p class="empty-inline">
                      {cardId === "shields" ? "SHIELD LEVELS NOT PROVIDED BY THE STREAM" : "WAITING FOR DATA"}
                    </p>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
          <button
            class="card-resize-handle"
            type="button"
            title="Drag to resize card"
            aria-label={`Resize ${definition.title}`}
            onpointerdown={(event) => startCardResize(event, cardId)}
            onpointermove={(event) => resizeCard(event, cardId)}
            onpointerup={finishCardResize}
            onpointercancel={finishCardResize}
          ></button>
        </article>
      {/each}
    </section>
  {/if}
    </div>
  {:else}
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
          <label>
            ALERT NAME
            <input bind:value={customRuleName} maxlength="48" placeholder="e.g. High G warning" />
          </label>
          <label>
            WHAT TO LISTEN FOR
            <select bind:value={customRuleSourceId} onchange={setNewRuleSource}>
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
          </label>
          {#if selectedRuleSource?.kind === "field"}
            {#if selectedRuleSource.field.kind === "number"}
              <label>
                TRIGGER WHEN
                <select bind:value={customRuleOperator}>
                  <option value="below">Value falls below</option>
                  <option value="above">Value rises above</option>
                  <option value="equals">Value reaches exactly</option>
                  <option value="changes">Any value change</option>
                </select>
              </label>
              {#if customRuleOperator === "below" || customRuleOperator === "above" || customRuleOperator === "equals"}
                <label class="sound-rule-threshold">
                  THRESHOLD · {telemetryUnit(selectedRuleSource.field.path) || "VALUE"}
                  <input
                    type="range"
                    min={thresholdBounds(selectedRuleSource.field.path).min}
                    max={thresholdBounds(selectedRuleSource.field.path).max}
                    step={thresholdBounds(selectedRuleSource.field.path).step}
                    bind:value={customRuleThreshold}
                    aria-label="Custom alert threshold slider"
                  />
                  <input
                    type="number"
                    min={thresholdBounds(selectedRuleSource.field.path).min}
                    step={thresholdBounds(selectedRuleSource.field.path).step}
                    bind:value={customRuleThreshold}
                    aria-label="Custom alert threshold value"
                  />
                </label>
              {/if}
            {:else}
              <label>
                TRIGGER WHEN
                <select bind:value={customRuleOperator}>
                  <option value="changes">Value changes</option>
                  <option value="equals">Value becomes</option>
                </select>
              </label>
              {#if customRuleOperator === "equals"}
                {#if selectedRuleSource.field.kind === "boolean"}
                  <label>
                    MATCH VALUE
                    <select bind:value={customRuleExpectedValue}>
                      <option value="true">ON</option>
                      <option value="false">OFF</option>
                    </select>
                  </label>
                {:else}
                  <label>
                    MATCH VALUE
                    <input bind:value={customRuleExpectedValue} placeholder="Enter exact value" />
                  </label>
                {/if}
              {/if}
            {/if}
          {/if}
          <button class="button add-alert-button" onclick={addCustomSoundRule}>ADD ALERT</button>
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
        Number fields can use threshold crossings; state fields can use changes or exact values. Alert settings and audio stay local; saved profiles are in config/saves.
      </p>
    </div>
  {/if}

  <footer class="telemetry-footer">
    <span>STREAM {statusTone === "good" ? "ACTIVE" : "WAITING"}</span>
    <i>·</i><span>{frameCount.toLocaleString("en-US")} FRAMES</span>
    <i>·</i><span>{fieldCount} FIELDS</span>
  </footer>
</main>
