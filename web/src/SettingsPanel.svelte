<script lang="ts" module>
  import type { SettingsSectionId } from "./settingsSections";

  /** The category shown last, kept while the app runs. */
  let lastSection: SettingsSectionId = "appearance";
</script>

<script lang="ts">
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import { APP_THEMES, appTheme, type AppTheme } from "./appThemes";
  import { lookText, MAX_THEMES, parseThemes, type MadeTheme } from "./themeShapes";
  import type { TradeStatus } from "./trade";
  import type { AccountStatus } from "./account";
  import BackupSetting from "./BackupSetting.svelte";
  import CloudSaveSetting from "./CloudSaveSetting.svelte";
  import { updateStatusText, type UpdateState } from "./updates";
  import { telemetrySchemaText, type TelemetrySchemaState } from "./telemetrySchema";
  import { DASHBOARD_STYLES, type DashboardStyleId } from "./dashboardStyle";
  import { MAP_STYLES, mapStyle, type MapStyleId } from "./mapStyle";
  import { TEXT_SIZES, type TextSizeId } from "./textSize";
  import { sectionBadge, sectionsWith, stepSection } from "./settingsSections";
  import { STREAM_DECK_LABELS, streamDeckHint, type StreamDeckState } from "./streamDeck";

  /** SETTINGS (PC only): a category list on the left (settingsSections.ts), one category's settings on the right. */
  let {
    startSection = null,
    connection,
    appThemeId,
    onapptheme,
    onmaketheme,
    onthemegallery = null,
    shipImages,
    onshipimages,
    trade,
    ontrade,
    update,
    telemetrySchema,
    streamDeck,
    updateBlocked,
    galleryOffered,
    account,
    updateInstalling,
    updateError,
    onupdates,
    oncheckupdates,
    oninstallupdate,
    logActive,
    logStatus,
    logAvailable,
    ontogglelog,
    onwelcome,
    ontour,
    onnews,
    textSizeId,
    ontextsize,
    onmapstyle,
    dashboardStyle,
    ondashboardstyle,
    animations,
    onanimations,
    sessionEnd,
    onsessionend,
    ontips,
    onfeedback,
    onclose
  }: {
    /** This app has the GALLERY. */
    galleryOffered: boolean;
    /** The state's `account`, with the GALLERY only. */
    account: AccountStatus | null;
    /** Opens on this category instead of the last one shown (HELP while recording telemetry). */
    startSection?: SettingsSectionId | null;
    /** The address, CONNECT and DISCONNECT. */
    connection: Snippet;
    /** The app theme in use (appThemes.ts). */
    appThemeId: string;
    onapptheme: (id: string) => void;
    /** Opens the THEME MAKER, on one of the player's own or on a new one (null). */
    onmaketheme: (theme: MadeTheme | null) => void;
    /** Opens the GALLERY on the themes, or to share one of the player's own; null in an app or a window without it. */
    onthemegallery?: ((share: string | null) => void) | null;
    /** The player allows ship pictures. */
    shipImages: boolean;
    onshipimages: (enabled: boolean) => void;
    /** The state's `trade`; `ontrade` answers what went wrong. */
    trade: TradeStatus | null;
    ontrade: (enabled: boolean) => Promise<string | null>;
    /** The state's `update` (app_updates.py). */
    update: UpdateState | null;
    /** The state's `telemetrySchema`: which schema decodes the stream, and what only the game knows. */
    telemetrySchema: TelemetrySchemaState | null;
    /** The state's `streamDeck`: whether its plugin may connect, and does. */
    streamDeck: StreamDeckState | null;
    /** Unsaved edits on screen: INSTALL waits for them. */
    updateBlocked: boolean;
    updateInstalling: boolean;
    updateError: string;
    onupdates: (enabled: boolean) => void;
    oncheckupdates: () => void;
    oninstallupdate: () => void;
    /** RECORD TELEMETRY: the values the game sends, written to logs/telemetry-*.jsonl. */
    logActive: boolean;
    logStatus: string;
    /** The window is connected to the app (the server starts and stops the recording). */
    logAvailable: boolean;
    ontogglelog: () => void;
    /** Opens the WELCOME screen (first-start checks) again. */
    onwelcome: () => void;
    /** Starts THE TOUR of the tabs. */
    ontour: () => void;
    /** Opens WHAT'S NEW, the recap of the last version, again. */
    onnews: () => void;
    textSizeId: TextSizeId;
    ontextsize: (id: TextSizeId) => void;
    onmapstyle: (id: MapStyleId) => void;
    dashboardStyle: DashboardStyleId;
    ondashboardstyle: (id: DashboardStyleId) => void;
    /** ANIMATIONS: panels, tabs, the cards powering up and flashing on game events. */
    animations: boolean;
    onanimations: (enabled: boolean) => void;
    /** The summary when the game quits. */
    sessionEnd: boolean;
    onsessionend: (enabled: boolean) => void;
    /** Shows the tips of the tabs again. */
    ontips: () => void;
    /** Opens the FEEDBACK window. */
    onfeedback: () => void;
    onclose: () => void;
  } = $props();

  type CacheInfo = { images: number; bytes: number };

  /** A theme's own colours and title font, for its tile (values from appThemes.ts only). */
  function tileStyle(theme: AppTheme): string {
    const { colors } = theme;
    return [
      `--t-background: ${colors.background}`,
      `--t-panel: ${colors.panel}`,
      `--t-edge: ${colors.edge}`,
      `--t-accent: ${colors.accent}`,
      `--t-signal: ${colors.signal}`,
      `--t-warning: ${colors.warning}`,
      `--t-error: ${colors.error}`,
      `--t-text: ${colors.text}`,
      `--t-muted: ${colors.muted}`,
      `--t-font: ${theme.fontDisplay}`,
      `--t-round: ${theme.round}`
    ].join("; ");
  }

  /** The player's own themes, read when the window opens. */
  let ownThemes = $state.raw<MadeTheme[]>([]);
  let themeProblem = $state("");
  /** The one that asks before it is deleted. */
  let deleting = $state<string | null>(null);
  const wornId = $derived(appTheme(appThemeId).id);

  async function askThemes(path: string, body?: unknown): Promise<void> {
    themeProblem = "";
    try {
      const response = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      ownThemes = parseThemes(data);
    } catch (error) {
      themeProblem = error instanceof Error ? error.message : String(error);
    }
  }
  $effect(() => void askThemes("/api/themes"));

  let cache = $state<CacheInfo | null>(null);
  let busy = $state(false);
  let message = $state("");
  let tone = $state<"muted" | "good" | "error">("muted");

  function readInfo(raw: unknown): CacheInfo | null {
    if (!raw || typeof raw !== "object") return null;
    const { images, bytes } = raw as Record<string, unknown>;
    return typeof images === "number" && typeof bytes === "number" ? { images, bytes } : null;
  }

  function size(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function request(path: string, method: "GET" | "POST"): Promise<Record<string, unknown>> {
    const response = await fetch(path, method === "POST" ? { method, headers: { "Content-Type": "application/json" }, body: "{}" } : undefined);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function load() {
    try {
      cache = readInfo(await request("/api/ship-images/cache", "GET"));
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
    }
  }

  async function clearCache() {
    busy = true;
    message = "";
    try {
      const data = await request("/api/ship-images/cache/clear", "POST");
      const freed = readInfo(data.freed);
      cache = readInfo(data);
      message = `CACHE CLEARED · ${size(freed?.bytes ?? 0)} FREED`;
      tone = "good";
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
    } finally {
      busy = false;
    }
  }

  // GAME DATA: the default keys and mission briefs read from each branch's Data.p4k.
  type GameBranch = { branch: string; version: string | null; keys: number | null; missions: number | null; names: number | null; specs: number | null; error?: string | null };
  let gameData = $state<GameBranch[] | null>(null);
  let reloading = $state(false);
  let gameMessage = $state("");
  let gameTone = $state<"muted" | "good" | "error">("muted");

  function readBranches(raw: unknown): GameBranch[] {
    const list = (raw as { branches?: unknown } | null)?.branches;
    if (!Array.isArray(list)) return [];
    return list.flatMap((item) => {
      const entry = item as Record<string, unknown> | null;
      if (!entry || typeof entry.branch !== "string") return [];
      const count = (value: unknown) => (typeof value === "number" ? value : null);
      return [{
        branch: entry.branch,
        version: typeof entry.version === "string" ? entry.version : null,
        keys: count(entry.keys),
        missions: count(entry.missions),
        names: count(entry.names),
        specs: count(entry.specs),
        error: typeof entry.error === "string" ? entry.error : null
      }];
    });
  }

  const describe = (entry: GameBranch) =>
    [
      entry.version ?? "version unknown",
      entry.keys !== null ? `${entry.keys.toLocaleString("en-US")} default keys` : null,
      entry.missions !== null ? `${entry.missions.toLocaleString("en-US")} mission briefs` : null,
      entry.names !== null ? `${entry.names.toLocaleString("en-US")} ship and item names` : null,
      entry.specs !== null ? `${entry.specs.toLocaleString("en-US")} ship specs` : null
    ].filter(Boolean).join(" · ");

  async function loadGameData() {
    try {
      gameData = readBranches(await request("/api/game-data", "GET"));
    } catch (problem) {
      gameMessage = problem instanceof Error ? problem.message : String(problem);
      gameTone = "error";
    }
  }

  async function reloadGameData() {
    reloading = true;
    gameMessage = "READING THE GAME FILES…";
    gameTone = "muted";
    try {
      const results = readBranches(await request("/api/game-data/reload", "POST"));
      const failed = results.filter((entry) => entry.error);
      gameMessage = failed.length ? failed.map((entry) => `${entry.branch}: ${entry.error}`).join(" ") : "GAME DATA RELOADED";
      gameTone = failed.length ? "error" : "good";
    } catch (problem) {
      gameMessage = problem instanceof Error ? problem.message : String(problem);
      gameTone = "error";
    } finally {
      reloading = false;
      await loadGameData();
    }
  }

  // GAME FOLDER: where Star Citizen is installed, when it is not in the usual places.
  type GameInstall = { folder: string; branches: string[] };
  let chosenFolder = $state<string | null>(null);
  let installs = $state<GameInstall[] | null>(null);
  let folderInput = $state("");
  let folderBusy = $state(false);
  let folderMessage = $state("");
  let folderTone = $state<"muted" | "good" | "error">("muted");

  function readFolders(raw: Record<string, unknown>) {
    chosenFolder = typeof raw.chosen === "string" ? raw.chosen : null;
    const list = Array.isArray(raw.found) ? raw.found : [];
    installs = list.flatMap((item) => {
      const entry = item as Record<string, unknown> | null;
      if (!entry || typeof entry.folder !== "string" || !Array.isArray(entry.branches)) return [];
      return [{ folder: entry.folder, branches: entry.branches.filter((branch): branch is string => typeof branch === "string") }];
    });
  }

  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function loadFolder() {
    try {
      readFolders(await request("/api/game-folder", "GET"));
      folderInput = chosenFolder ?? "";
    } catch (problem) {
      folderMessage = problem instanceof Error ? problem.message : String(problem);
      folderTone = "error";
    }
  }

  async function saveFolder(folder: string | null) {
    folderBusy = true;
    folderMessage = "";
    try {
      readFolders(await post("/api/game-folder", { folder }));
      folderInput = chosenFolder ?? "";
      folderMessage = chosenFolder ? "FOLDER SAVED" : "SEARCHING EVERY DRIVE";
      folderTone = "good";
      void loadGameData();
    } catch (problem) {
      folderMessage = problem instanceof Error ? problem.message : String(problem);
      folderTone = "error";
    } finally {
      folderBusy = false;
    }
  }

  async function browseFolder() {
    folderBusy = true;
    folderMessage = "";
    try {
      const picked = (await post("/api/game-folder/browse", {})).folder;
      folderBusy = false;
      if (typeof picked === "string" && picked) await saveFolder(picked);
    } catch (problem) {
      folderMessage = problem instanceof Error ? problem.message : String(problem);
      folderTone = "error";
    } finally {
      folderBusy = false;
    }
  }

  let tradeError = $state("");

  // START WITH WINDOWS: Windows' own list is the setting, so it is asked each time SETTINGS opens.
  let startWithWindows = $state<boolean | null>(null);
  let startBusy = $state(false);
  let startError = $state("");

  async function loadStart() {
    try {
      startWithWindows = (await request("/api/start-with-windows", "GET")).enabled === true;
    } catch (problem) {
      startError = problem instanceof Error ? problem.message : String(problem);
    }
  }

  async function saveStart(enabled: boolean) {
    startBusy = true;
    startError = "";
    startWithWindows = enabled;
    try {
      await post("/api/start-with-windows", { enabled });
    } catch (problem) {
      startWithWindows = !enabled;
      startError = problem instanceof Error ? problem.message : String(problem);
    } finally {
      startBusy = false;
    }
  }

  // STREAM DECK: on, the plugin may connect to this app. The switch follows the state.
  let deckBusy = $state(false);
  let deckError = $state("");

  async function saveDeck(input: HTMLInputElement) {
    deckBusy = true;
    deckError = "";
    try {
      await post("/api/stream-deck", { enabled: input.checked });
    } catch (problem) {
      input.checked = !input.checked;
      deckError = problem instanceof Error ? problem.message : String(problem);
    } finally {
      deckBusy = false;
    }
  }

  let pluginBusy = $state(false);
  let pluginMessage = $state("");
  let pluginTone = $state<"good" | "error">("good");

  async function installPlugin() {
    pluginBusy = true;
    pluginMessage = "";
    try {
      await request("/api/stream-deck/install", "POST");
      pluginMessage = "ACCEPT IT IN THE STREAM DECK SOFTWARE";
      pluginTone = "good";
    } catch (problem) {
      pluginMessage = problem instanceof Error ? problem.message : String(problem);
      pluginTone = "error";
    } finally {
      pluginBusy = false;
    }
  }

  // TELEMETRY → PASSPHRASE (Star Citizen 5.0): read from the game's settings, or typed here. The server never
  // sends the passphrase back, only where it comes from.
  type PassphraseSource = { source: "typed" | "game" | null; branch: string | null };
  let passphrase = $state<PassphraseSource | null>(null);
  let passphraseInput = $state("");
  let passphraseBusy = $state(false);
  let passphraseMessage = $state("");
  let passphraseTone = $state<"muted" | "good" | "error">("muted");

  function readPassphrase(raw: Record<string, unknown>): PassphraseSource {
    const source = raw.source === "typed" || raw.source === "game" ? raw.source : null;
    return { source, branch: typeof raw.branch === "string" ? raw.branch : null };
  }

  const passphraseText = (state: PassphraseSource | null) =>
    state === null ? "…"
    : state.source === "typed" ? "Typed by you"
    : state.source === "game" ? `Read from the game's settings${state.branch ? ` (${state.branch})` : ""}`
    : "Not found in the game's settings";

  async function loadPassphrase() {
    try {
      passphrase = readPassphrase(await request("/api/telemetry-passphrase", "GET"));
    } catch (problem) {
      passphraseMessage = problem instanceof Error ? problem.message : String(problem);
      passphraseTone = "error";
    }
  }

  async function savePassphrase(value: string | null) {
    passphraseBusy = true;
    passphraseMessage = "";
    try {
      passphrase = readPassphrase(await post("/api/telemetry-passphrase", { passphrase: value }));
      passphraseInput = "";
      passphraseMessage = value ? "PASSPHRASE SAVED · CONNECT AGAIN" : "USING THE GAME'S";
      passphraseTone = "good";
    } catch (problem) {
      passphraseMessage = problem instanceof Error ? problem.message : String(problem);
      passphraseTone = "error";
    } finally {
      passphraseBusy = false;
    }
  }

  // DIAGNOSTIC FILE: a zip for a GitHub issue (diagnostics.rs), written in the app's logs folder and shown in Explorer.
  let reportBusy = $state(false);
  let reportMessage = $state("");
  let reportTone = $state<"muted" | "good" | "error">("muted");

  async function saveDiagnostic() {
    reportBusy = true;
    reportMessage = "";
    try {
      const file = (await request("/api/diagnostics", "POST")).file;
      reportMessage = typeof file === "string" ? `SAVED · logs\\diagnostics\\${file}` : "SAVED";
      reportTone = "good";
    } catch (problem) {
      reportMessage = problem instanceof Error ? problem.message : String(problem);
      reportTone = "error";
    } finally {
      reportBusy = false;
    }
  }

  // YOUR FILES: the folder with the settings, exports and logs, in Explorer.
  let filesMessage = $state("");

  async function openFolder() {
    filesMessage = "";
    try {
      await request("/api/settings-folder/open", "POST");
    } catch (problem) {
      filesMessage = problem instanceof Error ? problem.message : String(problem);
    }
  }

  // The category shown (the one asked for only when SETTINGS opens), remembered for the next time.
  let section = $state<SettingsSectionId>(untrack(() => startSection) ?? lastSection);
  $effect(() => {
    lastSection = section;
  });
  const sections = $derived(sectionsWith(account !== null));
  const shown = $derived(sections.find((entry) => entry.id === section) ?? sections[0]);
  let tabs: Record<string, HTMLButtonElement> = {};
  let pane = $state<HTMLElement | null>(null);

  function pick(id: SettingsSectionId) {
    section = id;
    if (pane) pane.scrollTop = 0;
  }

  async function onListKey(event: KeyboardEvent) {
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    pick(stepSection(section, step, sections));
    await tick();
    tabs[section]?.focus();
  }

  onMount(() => {
    tabs[section]?.focus();
    void load();
    void loadGameData();
    void loadFolder();
    void loadPassphrase();
    void loadStart();
  });
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape") { event.preventDefault(); onclose(); } }} />

{#snippet status(text: string, tone: string)}
  {#if text}<span class={`message tone-${tone}`} role="status">{text}</span>{/if}
{/snippet}

<div class="settings-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) onclose(); }}>
  <div class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <nav class="settings-nav">
      <h2 id="settings-title">⚙ SETTINGS</h2>
      <div class="settings-tabs" role="tablist" aria-label="Settings categories" aria-orientation="vertical" tabindex="-1" onkeydown={onListKey}>
        {#each sections as entry (entry.id)}
          {@const badge = sectionBadge(entry.id, { updateReady: update?.status === "ready", recording: logActive })}
          <button
            bind:this={tabs[entry.id]}
            class="settings-tab"
            class:chosen={entry.id === section}
            role="tab"
            id={`settings-tab-${entry.id}`}
            aria-selected={entry.id === section}
            aria-controls="settings-pane"
            tabindex={entry.id === section ? 0 : -1}
            onclick={() => pick(entry.id)}
          >
            <span class="tab-label">{entry.label}</span>
            <span class="tab-hint">{entry.hint}</span>
            {#if badge === "dot"}<i class="badge-dot" title="A new version is ready"></i>{/if}
            {#if badge === "rec"}<i class="badge-rec" title="Recording telemetry">REC</i>{/if}
          </button>
        {/each}
      </div>
      <p class="nav-version">CITIZEN TELEMETRY {update?.current ?? ""}</p>
    </nav>

    <div class="settings-main">
      <header>
        <div>
          <h3>{shown.label}</h3>
          <p>{shown.hint}</p>
        </div>
        <button class="icon-button" aria-label="Close" title="Close (Esc)" onclick={onclose}>✕</button>
      </header>

      <div class="settings-pane" id="settings-pane" role="tabpanel" aria-labelledby={`settings-tab-${section}`} bind:this={pane}>
        {#if section === "appearance"}
          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Theme</span>
              <span class="setting-hint">For the whole app, on this PC and on a paired phone. Cockpit panels keep their own panel theme.</span>
            </div>
            <div class="themes" role="radiogroup" aria-label="App theme">
              {#each APP_THEMES as theme (theme.id)}
                <button
                  class="theme"
                  class:chosen={theme.id === wornId}
                  role="radio"
                  aria-checked={theme.id === wornId}
                  style={tileStyle(theme)}
                  onclick={() => onapptheme(theme.id)}
                >
                  <span class="theme-chips" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
                  <span class="theme-name">{theme.id === wornId ? "✓ " : ""}{theme.label}</span>
                  <span class="theme-description">{theme.description}</span>
                </button>
              {/each}
            </div>
            <span class="setting-name">Your themes</span>
            <div class="themes">
              {#each ownThemes as theme (theme.id)}
                <div class="own">
                  <button class="theme" class:chosen={theme.id === wornId} aria-pressed={theme.id === wornId} style={tileStyle(appTheme(lookText(theme)))} onclick={() => onapptheme(lookText(theme))}>
                    <span class="theme-chips" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
                    <span class="theme-name">{theme.id === wornId ? "✓ " : ""}{theme.name}</span>
                  </button>
                  <div class="own-row">
                    {#if deleting === theme.id}
                      <button class="button" onclick={() => { deleting = null; void askThemes("/api/themes/delete", { id: theme.id }); }}>DELETE IT</button>
                      <button class="button" onclick={() => (deleting = null)}>KEEP IT</button>
                    {:else}
                      <button class="button" aria-label={`Change ${theme.name}`} onclick={() => onmaketheme(theme)}>EDIT</button>
                      {#if onthemegallery}<button class="button" aria-label={`Share ${theme.name}`} onclick={() => onthemegallery(theme.id)}>SHARE</button>{/if}
                      <button class="button" aria-label={`Delete ${theme.name}`} onclick={() => (deleting = theme.id)}>DELETE</button>
                    {/if}
                  </div>
                </div>
              {/each}
              <button class="theme new" disabled={ownThemes.length >= MAX_THEMES} title={ownThemes.length >= MAX_THEMES ? `You have ${MAX_THEMES} themes, the most there can be` : undefined} onclick={() => onmaketheme(null)}>
                <span class="theme-name">+ MAKE YOURS</span>
                <span class="theme-description">Your own colours, seen live on the dashboard.</span>
              </button>
              {#if onthemegallery}
                <button class="theme new" onclick={() => onthemegallery(null)}>
                  <span class="theme-name">★ FROM THE GALLERY</span>
                  <span class="theme-description">Themes ready to wear: ours, and those of other players.</span>
                </button>
              {/if}
            </div>
            {@render status(themeProblem, "error")}
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Text size</span>
              <span class="setting-hint">For the app's windows, and for a phone or tablet left on SAME AS PC (Aa, at the top of its page). Cards may need more room: make them taller in EDIT LAYOUT. Cockpit panels and HUDs keep the SIZE chosen in their editor.</span>
            </div>
            <span class="choice" role="radiogroup" aria-label="Text size">
              {#each TEXT_SIZES as size (size.id)}
                <button role="radio" aria-checked={size.id === textSizeId} class:active={size.id === textSizeId} onclick={() => ontextsize(size.id)}>{size.label}</button>
              {/each}
            </span>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Dashboard style</span>
              <span class="setting-hint">BRIDGE has the flight in a band on top and a card that follows the moment. Each style keeps its own layout: yours stays as it is. A tablet or another PC follows; a small phone shows ORIGINAL.</span>
            </div>
            <span class="choice" role="radiogroup" aria-label="Dashboard style">
              {#each DASHBOARD_STYLES as style (style.id)}
                <button role="radio" aria-checked={style.id === dashboardStyle} class:active={style.id === dashboardStyle} onclick={() => ondashboardstyle(style.id)}>{style.label}</button>
              {/each}
            </span>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Map style</span>
              <span class="setting-hint">For every map: the MAP cards, the cockpit, the HUDs and SOCIAL. NIGHT SKY has the colours of the theme, STAR MAP looks like the game's own.</span>
            </div>
            <span class="choice" role="radiogroup" aria-label="Map style">
              {#each MAP_STYLES as style (style.id)}
                <button role="radio" aria-checked={style.id === $mapStyle} class:active={style.id === $mapStyle} onclick={() => onmapstyle(style.id)}>{style.label}</button>
              {/each}
            </span>
          </div>

          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Animations</span>
              <span class="setting-hint">Panels, tabs and pages move, cards power up when the game connects and flash on game events. Warning lights always blink, and nothing moves if Windows asks for fewer animations.</span>
            </span>
            <input class="switch" type="checkbox" checked={animations} onchange={(event) => onanimations(event.currentTarget.checked)} />
          </label>
        {:else if section === "game"}
          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Game folder</span>
              <span class="setting-hint">Where Star Citizen is installed, for your keybinds, missions and game data. The live telemetry works without it.</span>
            </div>
            {#if installs === null}
              <p class="value">…</p>
            {:else if installs.length === 0}
              <p class="value">Star Citizen was not found</p>
            {:else}
              <ul class="branches">
                {#each installs as install (install.folder)}
                  <li><b>{install.branches.join(" · ")}</b> <span>{install.folder}{install.folder === chosenFolder ? " (yours)" : ""}</span></li>
                {/each}
              </ul>
            {/if}
            <input
              class="text-input"
              type="text"
              spellcheck="false"
              aria-label="Star Citizen folder"
              placeholder="C:\Program Files\Roberts Space Industries\StarCitizen"
              bind:value={folderInput}
              onkeydown={(event) => { if (event.key === "Enter" && folderInput.trim()) void saveFolder(folderInput); }}
            />
            <div class="row">
              <button class="button" disabled={folderBusy} onclick={browseFolder}>BROWSE…</button>
              <button class="button" disabled={folderBusy || !folderInput.trim() || folderInput.trim() === chosenFolder} onclick={() => saveFolder(folderInput)}>USE THIS FOLDER</button>
              {#if chosenFolder}<button class="button" disabled={folderBusy} onclick={() => saveFolder(null)}>AUTO</button>{/if}
              {@render status(folderMessage, folderTone)}
            </div>
            <p class="note">The app looks in the usual places on every drive. If the game is elsewhere, pick the StarCitizen folder, the one that holds LIVE. AUTO forgets it.</p>
          </div>

          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Game data</span>
              <span class="setting-hint">Default keys, mission briefs, ship and weapon names and ship specs, read from the game's Data.p4k on this PC. Read again on its own after each patch.</span>
            </div>
            {#if gameData === null}
              <p class="value">…</p>
            {:else if gameData.length === 0}
              <p class="value">Not read yet</p>
            {:else}
              <ul class="branches">
                {#each gameData as entry (entry.branch)}
                  <li><b>{entry.branch}</b> <span>{describe(entry)}</span></li>
                {/each}
              </ul>
            {/if}
            <div class="row">
              <button class="button" disabled={reloading} onclick={reloadGameData}>{reloading ? "READING…" : "RELOAD GAME DATA"}</button>
              {@render status(gameMessage, gameTone)}
            </div>
            <p class="note">Use it when a mission brief, a name or a default key looks wrong (up to half a minute). Nothing is downloaded, and your settings are not touched.</p>
          </div>

          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Session summary</span>
              <span class="setting-hint">When you quit the game: time played, missions, jumps and aUEC, in a corner of the app. Never over the game.</span>
            </span>
            <input class="switch" type="checkbox" checked={sessionEnd} onchange={(event) => onsessionend(event.currentTarget.checked)} />
          </label>

          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Start with Windows</span>
              <span class="setting-hint">Opens the app when you sign in to Windows. Closing its window still closes it: nothing stays in the background.</span>
              {@render status(startError, "error")}
            </span>
            <input class="switch" type="checkbox" checked={startWithWindows ?? false} disabled={startWithWindows === null || startBusy} onchange={(event) => saveStart(event.currentTarget.checked)} />
          </label>

          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Prices from UEX</span>
              <span class="setting-hint">For TRADE: downloads the public price lists of <a href="https://uexcorp.space" target="_blank" rel="noreferrer">uexcorp.space</a>, every half hour at most and only while you look at them. Your name, your ship and your place are never sent to it. Off until you turn it on.</span>
              {@render status(tradeError, "error")}
            </span>
            <input class="switch" type="checkbox" checked={trade?.enabled ?? false} disabled={!trade} onchange={async (event) => { const input = event.currentTarget; tradeError = (await ontrade(input.checked)) ?? ""; if (tradeError) input.checked = trade?.enabled ?? false; }} />
          </label>
        {:else if section === "telemetry"}
          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Connection</span>
              <span class="setting-hint">Where the game sends its telemetry. The app connects by itself when the game starts, and again when it comes back. DISCONNECT stops that until you press CONNECT or restart the app.</span>
            </div>
            {@render connection()}
          </div>

          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Telemetry layout</span>
              <span class="setting-hint">The layout of the values the game sends, read from StarCitizen.exe each time the app connects.</span>
            </div>
            <p class="value">{telemetrySchemaText(telemetrySchema)}</p>
            {#if telemetrySchema?.newFields.length}
              <ul class="branches new-fields">
                {#each telemetrySchema.newFields as field (field)}
                  <li><span>{field}</span></li>
                {/each}
              </ul>
              <p class="note">These come from a game patch. They are under “Other” in the ALERTS & SOUNDS and COCKPIT value lists, and in the telemetry logs. A card of their own needs an app update.</p>
            {/if}
          </div>

          <div class="setting block">
            <div class="setting-text">
              <span class="setting-name">Passphrase</span>
              <span class="setting-hint">Star Citizen 5.0 and later. The game makes it when Game Telemetry is on (Options → Comms, FOIP, VR &amp; Head Tracking, at the very bottom); the app reads it at each connection, so you never copy it.</span>
            </div>
            <p class="value">{passphraseText(passphrase)}</p>
            <input
              class="text-input"
              type="password"
              autocomplete="off"
              spellcheck="false"
              aria-label="Game Telemetry Passphrase"
              placeholder="Paste the game's passphrase here only if the app cannot read it"
              maxlength="128"
              bind:value={passphraseInput}
              onkeydown={(event) => { if (event.key === "Enter" && passphraseInput.trim()) void savePassphrase(passphraseInput); }}
            />
            <div class="row">
              <button class="button" disabled={passphraseBusy || !passphraseInput.trim()} onclick={() => savePassphrase(passphraseInput)}>USE THIS PASSPHRASE</button>
              {#if passphrase?.source === "typed"}<button class="button" disabled={passphraseBusy} onclick={() => savePassphrase(null)}>AUTO</button>{/if}
              {@render status(passphraseMessage, passphraseTone)}
            </div>
            <p class="note">After REGENERATE in the game, the app tries again on its own; press CONNECT if it still cannot. Keep Local Services Access on Local Only: the phone goes through this PC. AUTO forgets a passphrase typed here.</p>
          </div>
        {:else if section === "ship-images"}
          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Ship pictures</span>
              <span class="setting-hint">Pictures from FleetYards.net: a top view of the ship you fly, and photos of the ships in TRADE. Each one is downloaded the first time it is shown, then kept on this PC.</span>
            </span>
            <input class="switch" type="checkbox" checked={shipImages} onchange={(event) => onshipimages(event.currentTarget.checked)} />
          </label>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Cache</span>
              <span class="setting-hint">Pictures and model list kept on this PC: <b>{cache ? `${cache.images} ${cache.images === 1 ? "picture" : "pictures"} · ${size(cache.bytes)}` : "…"}</b>. Clear it when a ship shows the wrong picture or none; everything comes back the next time you fly each ship. Your panels, layout, alerts and templates are not touched.</span>
              {@render status(message, tone)}
            </div>
            <button class="button" disabled={busy || !cache || cache.bytes === 0} onclick={clearCache}>CLEAR CACHE</button>
          </div>
        {:else if section === "stream-deck"}
          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Stream Deck <b>{streamDeck ? STREAM_DECK_LABELS[streamDeck.status] : "…"}</b></span>
              <span class="setting-hint" role="status">{streamDeck ? streamDeckHint(streamDeck) : ""}</span>
              {@render status(deckError, "error")}
            </span>
            <input class="switch" type="checkbox" checked={streamDeck?.enabled ?? false} disabled={!streamDeck || deckBusy} onchange={(event) => saveDeck(event.currentTarget)} />
          </label>

          {#if streamDeck?.enabled}
            <div class="setting">
              <div class="setting-text">
                <span class="setting-name">Plugin</span>
                <span class="setting-hint">It comes with the app. The Stream Deck software opens and asks you before it installs it.</span>
                {@render status(pluginMessage, pluginTone)}
              </div>
              <div class="row end">
                <button class="button" class:accent-button={streamDeck.status !== "connected" || streamDeck.outdated} disabled={pluginBusy} onclick={installPlugin}>
                  {streamDeck.outdated ? "UPDATE THE PLUGIN" : streamDeck.status === "connected" ? "INSTALL AGAIN" : "INSTALL THE PLUGIN"}
                </button>
                <a class="button" href="https://www.elgato.com/downloads" target="_blank" rel="noreferrer">GET THE STREAM DECK SOFTWARE</a>
              </div>
            </div>
          {/if}

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">How it works</span>
              <span class="setting-hint">The keys are the buttons of your COCKPIT, for the ship you fly: change one there, its key follows. One press of a key is one press of its button, only while the game is in front. Only the plugin on this PC can connect.</span>
            </div>
          </div>
        {:else if section === "cloud-save"}
          {#if account}<CloudSaveSetting {account} blocked={updateBlocked} />{/if}
        {:else if section === "updates"}
          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Version <b>{update?.current ?? "…"}</b></span>
              <span class="setting-hint" role="status">{updateStatusText(update)}</span>
              {@render status(updateError, "error")}
            </div>
            <div class="row end">
              <button class="button" disabled={update?.status === "checking" || update?.status === "downloading"} onclick={oncheckupdates}>CHECK NOW</button>
              {#if update?.status === "ready"}
                <button class="button accent-button" disabled={updateInstalling || updateBlocked} title={updateBlocked ? "Save or finish editing first" : ""} onclick={oninstallupdate}>{updateInstalling ? "INSTALLING…" : `INSTALL ${update.latest} & RESTART`}</button>
              {:else if update?.status === "available"}
                <a class="button" href={update.page} target="_blank" rel="noreferrer">RELEASE PAGE</a>
              {/if}
            </div>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">What's new</span>
              <span class="setting-hint">What the last big version changed, and its new ready-made cockpit panels if you still have the old ones.</span>
            </div>
            <button class="button" onclick={onnews}>SHOW WHAT'S NEW</button>
          </div>

          <label class="setting">
            <span class="setting-text">
              <span class="setting-name">Automatic updates</span>
              <span class="setting-hint">
                {#if update && !update.packaged}
                  Run from the source files: new versions are only announced. Download them yourself.
                {:else}
                  Look for new versions and download them. A new version waits for you: it is installed only when you click INSTALL & RESTART, and your settings, panels and files are kept.
                {/if}
                Only GitHub is asked, with nothing about you.
              </span>
            </span>
            <input class="switch" type="checkbox" checked={update?.enabled ?? true} onchange={(event) => onupdates(event.currentTarget.checked)} />
          </label>
        {:else}
          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Welcome screen</span>
              <span class="setting-hint">The first-start checks: game found, telemetry answering, phone pairing.</span>
            </div>
            <button class="button" onclick={onwelcome}>SHOW WELCOME SCREEN</button>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Tour of the app</span>
              <span class="setting-hint">What each tab is for, one after the other, in the app itself.</span>
            </div>
            <button class="button" disabled={updateBlocked} title={updateBlocked ? "Save or finish editing first" : ""} onclick={ontour}>TAKE THE TOUR</button>
          </div>

          <BackupSetting blocked={updateBlocked} {galleryOffered} />

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Tips</span>
              <span class="setting-hint">One line the first time you open COCKPIT, HUDS and LOGBOOK.</span>
            </div>
            <button class="button" onclick={ontips}>SHOW THE TIPS AGAIN</button>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Feedback</span>
              <span class="setting-hint">Report a bug or share an idea from here, without an account. You read what is sent before it leaves.</span>
            </div>
            <button class="button accent-button" onclick={onfeedback}>GIVE FEEDBACK</button>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Diagnostic file</span>
              <span class="setting-hint">For a bug that is hard to explain: save this file and attach it to a report on GitHub (needs an account). It holds your version, how the app sees the game and its log. Your user name, PC name, e-mail and addresses are taken out; telemetry values, Game.log, layouts and phones are never in it. The file stays on your PC until you attach it.</span>
              {@render status(reportMessage, reportTone)}
            </div>
            <div class="row end">
              <button class="button" disabled={reportBusy} onclick={saveDiagnostic}>{reportBusy ? "SAVING…" : "SAVE DIAGNOSTIC FILE"}</button>
              <a class="button" href="https://github.com/sammgelfond/citizen-telemetry/issues/new/choose" target="_blank" rel="noreferrer">REPORT ON GITHUB</a>
            </div>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Your files</span>
              <span class="setting-hint">Your settings, what you export (saves) and the logs. Updates and uninstalling leave them alone.</span>
              {@render status(filesMessage, "error")}
            </div>
            <button class="button" onclick={openFolder}>OPEN FOLDER</button>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Record telemetry</span>
              <span class="setting-hint">Writes every value the game sends to the app's logs folder until you stop it, to show what the game really sends. These files hold your own values (aUEC balance, ship, game ids): attach one only when asked.</span>
              {#if logStatus}<span class="message tone-muted" role="status">{logStatus}</span>{/if}
            </div>
            <button class="button" class:active={logActive} disabled={!logAvailable} onclick={ontogglelog}>{logActive ? "STOP RECORDING" : "RECORD TELEMETRY"}</button>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Recommended: StarStrings</span>
              <span class="setting-hint">Clearer texts in the game, by MrKraken: missions that give blueprints, hauling routes, component grades. This only opens its page: the app installs nothing. A community project, not endorsed by CIG, to use at your own discretion.</span>
            </div>
            <a class="button" href="https://github.com/MrKraken/StarStrings" target="_blank" rel="noreferrer">OPEN ITS PAGE</a>
          </div>

          <div class="setting">
            <div class="setting-text">
              <span class="setting-name">Support the app</span>
              <span class="setting-hint">Citizen Telemetry is free and will stay free, with no paid features. If it makes your flights better, a coffee helps keep it working after every patch. It goes to sammgelfond, the app's developer: Cloud Imperium Games and Roberts Space Industries neither collect nor endorse donations.</span>
            </div>
            <a class="button accent-button" href="https://ko-fi.com/sammgelfond" target="_blank" rel="noreferrer">♥ SUPPORT ON KO-FI</a>
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgb(8 8 6 / 72%);
  }

  .settings-panel {
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    width: min(1100px, 100%);
    height: min(720px, 100%);
    min-height: 0;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, var(--accent) 14%, var(--edge));
    border-radius: calc(6px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  /* The category list. */
  .settings-nav {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    padding: 18px 10px 14px;
    border-right: 1px solid color-mix(in srgb, var(--accent) 10%, var(--edge));
    background: color-mix(in srgb, var(--panel-deep) 70%, var(--background));
  }

  h2 {
    margin: 0;
    padding: 0 10px;
    color: var(--accent);
    font: 700 0.95rem var(--font-display);
    letter-spacing: 0.14em;
  }

  .settings-tabs {
    display: grid;
    align-content: start;
    gap: 2px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .settings-tab {
    position: relative;
    display: grid;
    gap: 2px;
    padding: 9px 12px 9px 14px;
    border: 1px solid transparent;
    border-radius: calc(4px * var(--round));
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }

  .settings-tab::before {
    content: "";
    position: absolute;
    top: 8px;
    bottom: 8px;
    left: 0;
    width: 3px;
    border-radius: 2px;
    background: transparent;
  }

  .settings-tab:hover {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }

  .settings-tab.chosen {
    border-color: color-mix(in srgb, var(--accent) 22%, var(--edge));
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }

  .settings-tab.chosen::before {
    background: var(--accent);
  }

  .settings-tab:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .tab-label {
    font: 700 0.78rem var(--font-ui);
    letter-spacing: 0.12em;
  }

  .settings-tab.chosen .tab-label {
    color: var(--accent);
  }

  .tab-hint {
    color: var(--muted);
    font-size: 0.72rem;
  }

  .badge-dot {
    position: absolute;
    top: 11px;
    right: 12px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--signal);
  }

  .badge-rec {
    position: absolute;
    top: 9px;
    right: 10px;
    padding: 1px 5px;
    border-radius: calc(3px * var(--round));
    background: var(--error);
    color: var(--background);
    font: 700 0.6rem var(--font-mono);
    font-style: normal;
    letter-spacing: 0.08em;
  }

  .nav-version {
    margin: 0;
    padding: 0 10px;
    color: var(--muted);
    font: 0.66rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  /* The category shown. */
  .settings-main {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 18px 22px 14px;
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 10%, var(--edge));
  }

  header h3 {
    margin: 0;
    color: var(--text);
    font: 700 1.05rem var(--font-display);
    letter-spacing: 0.12em;
  }

  header p {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .settings-pane {
    display: grid;
    align-content: start;
    gap: 10px;
    min-height: 0;
    padding: 16px 22px 22px;
    overflow-y: auto;
  }

  /* One setting: what it is on the left, its control on the right (or below, for a block). */
  .setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px 24px;
    padding: 14px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 8%, var(--edge));
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--panel) 55%, transparent);
  }

  label.setting {
    cursor: pointer;
  }

  .setting.block {
    grid-template-columns: minmax(0, 1fr);
  }

  .setting-text {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .setting-name {
    color: var(--text);
    font: 600 0.92rem var(--font-ui);
  }

  .setting-name b,
  .setting-hint a {
    color: inherit;
  }

  .setting-hint b {
    color: var(--text);
    font: 600 0.8rem var(--font-mono);
  }

  .setting-hint,
  .note {
    max-width: 68ch;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .note {
    margin: 0;
    color: var(--muted);
    font-size: 0.76rem;
  }

  .value {
    margin: 0;
    color: var(--text);
    font: 600 0.8rem var(--font-mono);
  }

  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 40px;
    height: 22px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: calc(11px * var(--round));
    background: var(--panel-deep);
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
  }

  .switch::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 14px;
    height: 14px;
    border-radius: calc(7px * var(--round));
    background: var(--muted);
    transition: transform 0.15s, background 0.15s;
  }

  .switch:checked {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 28%, var(--panel-deep));
  }

  .switch:checked::after {
    background: var(--accent);
    transform: translateX(18px);
  }

  .switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 8px;
  }

  .theme {
    display: grid;
    align-content: start;
    gap: 5px;
    min-width: 0;
    padding: 9px 10px 10px;
    border: 1px solid var(--t-edge);
    border-radius: calc(5px * var(--t-round));
    background: linear-gradient(180deg, var(--t-panel), var(--t-background));
    color: var(--t-text);
    text-align: left;
    cursor: pointer;
  }

  .theme:hover {
    border-color: var(--t-accent);
  }

  .theme.chosen {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .own {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 5px;
    min-width: 0;
  }

  .own-row {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    gap: 5px;
  }

  .own-row .button {
    min-width: 0;
    padding-inline: 2px;
    font-size: 0.6rem;
  }

  .theme.new {
    --t-font: var(--font-ui);
    --t-round: var(--round);
    --t-accent: var(--accent-bright);
    --t-muted: var(--muted);
    border: 1px dashed var(--accent);
    background: none;
  }

  .theme.new:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .theme-chips {
    display: flex;
    gap: 4px;
  }

  .theme-chips i {
    width: 18px;
    height: 5px;
    border-radius: calc(2px * var(--t-round));
    background: var(--t-accent);
  }

  .theme-chips i:nth-child(2) { background: var(--t-signal); }
  .theme-chips i:nth-child(3) { background: var(--t-warning); }
  .theme-chips i:nth-child(4) { background: var(--t-error); }

  .theme-name {
    color: var(--t-accent);
    font: 700 0.92rem/1.1 var(--t-font);
    letter-spacing: 0.08em;
  }

  .theme-description {
    color: var(--t-muted);
    font-size: 0.74rem;
    line-height: 1.3;
  }

  .branches {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    font: 0.78rem var(--font-mono);
  }

  .branches b {
    color: var(--accent);
  }

  .branches span {
    color: var(--text);
  }

  .text-input {
    width: 100%;
    min-width: 0;
    min-height: 32px;
    padding: 5px 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 0.8rem var(--font-mono);
  }

  .text-input::placeholder {
    color: color-mix(in srgb, var(--muted) 70%, transparent);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  .row.end {
    justify-content: flex-end;
  }

  /* A link drawn as a button: its text centred like a real button's. */
  a.button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }

  .message {
    font: 600 0.72rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }

  /* A small window: the categories become a row of chips above the settings. */
  @media (max-width: 760px) {
    .settings-backdrop {
      padding: 10px;
    }

    .settings-panel {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      height: 100%;
    }

    .settings-nav {
      gap: 10px;
      padding: 12px 10px 10px;
      border-right: 0;
      border-bottom: 1px solid color-mix(in srgb, var(--accent) 10%, var(--edge));
    }

    .settings-tabs {
      display: flex;
      overflow-x: auto;
      overflow-y: hidden;
    }

    .settings-tab {
      flex: none;
      padding: 7px 12px;
    }

    .settings-tab::before,
    .tab-hint,
    .nav-version {
      display: none;
    }

    .badge-dot,
    .badge-rec {
      position: static;
      justify-self: start;
    }

    .setting {
      grid-template-columns: minmax(0, 1fr);
    }

    .row.end {
      justify-content: flex-start;
    }
  }
</style>
