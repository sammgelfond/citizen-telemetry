<script lang="ts">
  import { onMount } from "svelte";

  type Scalar = string | number | boolean | null;
  type TelemetryValues = Record<string, Scalar>;
  type IndexedRecord = Record<string, Scalar>;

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
  let address = "127.0.0.1:2942";
  let statusText = "DISCONNECTED";
  let statusTone = "warning";
  let logActive = false;
  let logStatus = "LOG INACTIVE";
  let frameCount = 0;
  let socket: WebSocket | null = null;
  let socketConnected = false;
  let showAddMenu = false;
  let draggingCard: string | null = null;
  let dragTarget: string | null = null;
  let notice = "LOCAL LAYOUT";

  $: availableCards = Object.keys(CARD_CATALOG).filter((card) => !layout.includes(card));
  $: fieldCount = Object.keys(values).length;

  onMount(() => {
    loadLayout();
    loadWideCards();
    connectSocket();

    return () => {
      socket?.close();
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
        values = isTelemetryValues(message.values) ? message.values : {};
        statusText = typeof message.statusText === "string" ? message.statusText : statusText;
        statusTone = typeof message.statusTone === "string" ? message.statusTone : statusTone;
        logActive = message.logActive === true;
        logStatus = typeof message.logStatus === "string" ? message.logStatus : logStatus;
        frameCount = typeof message.frameCount === "number" ? message.frameCount : frameCount;
        address = typeof message.address === "string" ? message.address : address;
      } catch {
        statusText = "INVALID TELEMETRY MESSAGE";
        statusTone = "warning";
      }
    });
    socket.addEventListener("close", () => {
      socketConnected = false;
      statusText = "LOCAL SERVER DISCONNECTED";
      statusTone = "warning";
      window.setTimeout(() => {
        if (!socketConnected) connectSocket();
      }, 1500);
    });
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

  function toggleWidth(card: string): void {
    const next = new Set(wideCards);
    if (next.has(card)) next.delete(card);
    else next.add(card);
    wideCards = next;
    localStorage.setItem("wideCards", JSON.stringify([...wideCards]));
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
      <span class="hint">DRAG HEADER · − COLLAPSE / + EXPAND · ↔ WIDTH · × REMOVE</span>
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
        <article
          class="card span-{wideCards.has(cardId) ? 4 : definition.span}"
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
        </article>
      {/each}
    </section>
  {/if}

  <footer class="telemetry-footer">
    <span>STREAM {statusTone === "good" ? "ACTIVE" : "WAITING"}</span>
    <i>·</i><span>{frameCount.toLocaleString("en-US")} FRAMES</span>
    <i>·</i><span>{fieldCount} FIELDS</span>
  </footer>
</main>
