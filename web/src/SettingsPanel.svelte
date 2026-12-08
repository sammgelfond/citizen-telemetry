<script lang="ts">
  import { onMount } from "svelte";
  import { APP_THEMES, type AppTheme } from "./appThemes";
  import { updateStatusText, type UpdateState } from "./updates";
  import { telemetrySchemaText, type TelemetrySchemaState } from "./telemetrySchema";
  import { parseHuds, type Hud, type HudWindowsState } from "./huds";

  /** SETTINGS (PC only): the app theme, ship pictures, the FleetYards cache, the game data read from Data.p4k, updates and the bug report file. */
  let {
    appThemeId,
    onapptheme,
    shipImages,
    onshipimages,
    update,
    telemetrySchema,
    updateBlocked,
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
    animations,
    onanimations,
    hudWindows,
    onclose
  }: {
    /** The app theme in use (appThemes.ts). */
    appThemeId: string;
    onapptheme: (id: string) => void;
    /** The player allows ship pictures. */
    shipImages: boolean;
    onshipimages: (enabled: boolean) => void;
    /** The state's `update` (app_updates.py). */
    update: UpdateState | null;
    /** The state's `telemetrySchema`: which schema decodes the stream, and what only the game knows. */
    telemetrySchema: TelemetrySchemaState | null;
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
    /** ANIMATIONS: panels, tabs, the cards powering up and flashing on game events. */
    animations: boolean;
    onanimations: (enabled: boolean) => void;
    /** The state's `hudWindows`: open HUD windows and MOVE HUDS. */
    hudWindows: HudWindowsState;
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

  // BUG REPORT: a zip for a GitHub issue (diagnostics.py), written beside the app and shown in Explorer.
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

  // HUDS: see-through windows over the game (hud_layouts.py), shown or not, and MOVE HUDS.
  let huds = $state.raw<Hud[]>([]);
  let hudBusy = $state(false);
  let hudMessage = $state("");

  async function postHuds(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function loadHuds() {
    try {
      huds = parseHuds(await request("/api/huds", "GET"));
    } catch (problem) {
      hudMessage = problem instanceof Error ? problem.message : String(problem);
    }
  }

  async function showHud(id: string, shown: boolean) {
    hudBusy = true;
    hudMessage = "";
    try {
      huds = parseHuds(await postHuds("/api/huds/shown", { id, shown }));
    } catch (problem) {
      hudMessage = problem instanceof Error ? problem.message : String(problem);
      await loadHuds();
    } finally {
      hudBusy = false;
    }
  }

  async function moveHuds(on: boolean) {
    hudBusy = true;
    hudMessage = "";
    try {
      await postHuds("/api/huds/move", { on });
    } catch (problem) {
      hudMessage = problem instanceof Error ? problem.message : String(problem);
    } finally {
      hudBusy = false;
    }
  }

  onMount(() => {
    void load();
    void loadGameData();
    void loadFolder();
    void loadHuds();
    // Closing SETTINGS ends MOVE HUDS: the HUDs let the mouse through to the game again.
    return () => {
      if (hudWindows.moving) void moveHuds(false);
    };
  });
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape") { event.preventDefault(); onclose(); } }} />

<div class="settings-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) onclose(); }}>
  <div class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <header>
      <h2 id="settings-title">SETTINGS</h2>
      <button class="icon-button" aria-label="Close" title="Close" onclick={onclose}>✕</button>
    </header>

    <section>
      <h3>THEME</h3>
      <div class="themes" role="radiogroup" aria-label="App theme">
        {#each APP_THEMES as theme (theme.id)}
          <button
            class="theme"
            class:chosen={theme.id === appThemeId}
            role="radio"
            aria-checked={theme.id === appThemeId}
            style={tileStyle(theme)}
            onclick={() => onapptheme(theme.id)}
          >
            <span class="theme-chips" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <span class="theme-name">{theme.id === appThemeId ? "✓ " : ""}{theme.label}</span>
            <span class="theme-description">{theme.description}</span>
          </button>
        {/each}
      </div>
      <p class="muted">For the whole app, on this PC and on a paired phone. Cockpit panels keep their own panel theme.</p>
    </section>

    <section>
      <h3>ANIMATIONS</h3>
      <label class="toggle">
        <input type="checkbox" checked={animations} onchange={(event) => onanimations(event.currentTarget.checked)} />
        <span>Animate panels, tabs and pages, power the cards up when the game connects and flash them on game events</span>
      </label>
      <p class="muted">On this PC and on a paired phone. Warning lights still blink when this is off, and nothing moves if Windows is set to show fewer animations.</p>
    </section>

    <section>
      <h3>HUDS</h3>
      <p class="muted">Small see-through windows that sit over the game and show values. The mouse goes through them to the game.</p>
      {#if huds.length}
        <ul class="hud-list">
          {#each huds as hud (hud.id)}
            <li>
              <label class="toggle">
                <input
                  type="checkbox"
                  checked={hud.shown}
                  disabled={hudBusy || !hudWindows.available}
                  onchange={(event) => void showHud(hud.id, event.currentTarget.checked)}
                />
                <span>Show <b>{hud.name}</b> <small>{hud.width} × {hud.height}</small></span>
              </label>
            </li>
          {/each}
        </ul>
      {/if}
      <div class="row">
        <button
          class="button"
          class:accent-button={hudWindows.moving}
          aria-pressed={hudWindows.moving}
          disabled={hudBusy || !hudWindows.available || (!hudWindows.moving && hudWindows.open.length === 0)}
          onclick={() => void moveHuds(!hudWindows.moving)}
        >{hudWindows.moving ? "✓ DONE MOVING" : "MOVE HUDS"}</button>
        {#if hudMessage}<span class="message tone-error" role="status">{hudMessage}</span>{/if}
      </div>
      <p class="muted">
        MOVE HUDS: drag each HUD where you want it, then DONE MOVING. They stay over the game only when
        Star Citizen's <b>Window Mode</b> is <b>Borderless</b>; in full screen the game covers them.
      </p>
      {#if !hudWindows.available}<p class="muted">HUD windows open only in the desktop app.</p>{/if}
    </section>

    <section>
      <h3>SHIP IMAGES</h3>
      <label class="toggle">
        <input type="checkbox" checked={shipImages} onchange={(event) => onshipimages(event.currentTarget.checked)} />
        <span>Show top-view ship pictures from FleetYards.net</span>
      </label>
      <p class="muted">Each picture is downloaded the first time you fly that ship, then kept on this PC.</p>
    </section>

    <section>
      <h3>CACHE</h3>
      <p class="muted">
        FleetYards ship pictures and model list kept on this PC:
        <b>{cache ? `${cache.images} ${cache.images === 1 ? "picture" : "pictures"} · ${size(cache.bytes)}` : "…"}</b>
      </p>
      <div class="row">
        <button class="button" disabled={busy || !cache || cache.bytes === 0} onclick={clearCache}>CLEAR CACHE</button>
        {#if message}<span class={`message tone-${tone}`} role="status">{message}</span>{/if}
      </div>
      <p class="muted">Use it when a ship shows the wrong picture or none. Everything comes back on its own the next time you fly each ship. Your panels, layout, alerts and templates are not touched.</p>
    </section>

    <section>
      <h3>UPDATES</h3>
      <p class="muted">This is version <b>{update?.current ?? "…"}</b>. <span class="update-line" role="status">{updateStatusText(update)}</span></p>
      <label class="toggle">
        <input type="checkbox" checked={update?.enabled ?? true} onchange={(event) => onupdates(event.currentTarget.checked)} />
        <span>Look for new versions and download them</span>
      </label>
      <div class="row">
        <button class="button" disabled={update?.status === "checking" || update?.status === "downloading"} onclick={oncheckupdates}>CHECK NOW</button>
        {#if update?.status === "ready"}
          <button class="button accent-button" disabled={updateInstalling || updateBlocked} title={updateBlocked ? "Save or finish editing first" : ""} onclick={oninstallupdate}>{updateInstalling ? "INSTALLING…" : `INSTALL ${update.latest} & RESTART`}</button>
        {:else if update?.status === "available"}
          <a class="button" href={update.page} target="_blank" rel="noreferrer">RELEASE PAGE</a>
        {/if}
        {#if updateError}<span class="message tone-error" role="status">{updateError}</span>{/if}
      </div>
      <p class="muted">
        {#if update && !update.packaged}
          Run from the source files: new versions are only announced. Download them yourself.
        {:else}
          The new version is downloaded from the project's GitHub page and checked, then waits for you: it is installed only when you click INSTALL & RESTART. Your settings, panels and exported files are kept.
        {/if}
        Only GitHub is asked, with nothing about you.
      </p>
    </section>

    <section>
      <h3>GAME FOLDER</h3>
      <p class="muted">Where Star Citizen is installed, for your keybinds, missions and game data. The live telemetry works without it.</p>
      {#if installs === null}
        <p class="muted"><b>…</b></p>
      {:else if installs.length === 0}
        <p class="muted"><b>Star Citizen was not found</b></p>
      {:else}
        <ul class="branches">
          {#each installs as install (install.folder)}
            <li><b>{install.branches.join(" · ")}</b> <span>{install.folder}{install.folder === chosenFolder ? " (yours)" : ""}</span></li>
          {/each}
        </ul>
      {/if}
      <input
        class="folder-input"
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
        {#if folderMessage}<span class={`message tone-${folderTone}`} role="status">{folderMessage}</span>{/if}
      </div>
      <p class="muted">The app looks in the usual places on every drive. If you installed the game somewhere else, pick the StarCitizen folder, the one that holds LIVE. AUTO forgets it.</p>
    </section>

    <section>
      <h3>WELCOME SCREEN</h3>
      <p class="muted">The first-start checks: game found, telemetry answering, phone pairing.</p>
      <div class="row">
        <button class="button" onclick={onwelcome}>SHOW WELCOME SCREEN</button>
      </div>
    </section>

    <section>
      <h3>GAME DATA</h3>
      <p class="muted">The game's default keys, mission briefs, ship and weapon names and ship specs, read from Star Citizen's Data.p4k on this PC:</p>
      {#if gameData === null}
        <p class="muted"><b>…</b></p>
      {:else if gameData.length === 0}
        <p class="muted"><b>Not read yet</b></p>
      {:else}
        <ul class="branches">
          {#each gameData as entry (entry.branch)}
            <li><b>{entry.branch}</b> <span>{describe(entry)}</span></li>
          {/each}
        </ul>
      {/if}
      <div class="row">
        <button class="button" disabled={reloading} onclick={reloadGameData}>{reloading ? "READING…" : "RELOAD GAME DATA"}</button>
        {#if gameMessage}<span class={`message tone-${gameTone}`} role="status">{gameMessage}</span>{/if}
      </div>
      <p class="muted">This is read again on its own after each game patch. Use it when a mission brief, a name or a default key looks wrong: it reads the game's files now (up to half a minute). Nothing is downloaded, and your settings are not touched.</p>
    </section>

    <section>
      <h3>TELEMETRY</h3>
      <p class="muted">The layout of the values the game sends, read from StarCitizen.exe each time the app connects: <b>{telemetrySchemaText(telemetrySchema)}</b></p>
      {#if telemetrySchema?.newFields.length}
        <ul class="branches new-fields">
          {#each telemetrySchema.newFields as field (field)}
            <li><span>{field}</span></li>
          {/each}
        </ul>
        <p class="muted">These come from a game patch. They are under “Other” in the ALERTS & SOUNDS and COCKPIT value lists, and in the telemetry logs. A card of their own needs an app update.</p>
      {/if}
    </section>

    <section>
      <h3>BUG REPORT</h3>
      <p class="muted">Something went wrong? Save a diagnostic file and attach it to your report: it tells which version you run, how the app sees the game and what went wrong in its log.</p>
      <div class="row">
        <button class="button" disabled={reportBusy} onclick={saveDiagnostic}>{reportBusy ? "SAVING…" : "SAVE DIAGNOSTIC FILE"}</button>
        <a class="button" href="https://github.com/sammgelfond/citizen-telemetry/issues/new/choose" target="_blank" rel="noreferrer">REPORT A BUG</a>
        {#if reportMessage}<span class={`message tone-${reportTone}`} role="status">{reportMessage}</span>{/if}
      </div>
      <p class="muted">The file is a zip beside the app, opened in Explorer for you. Your Windows user name, PC name, e-mail and network addresses are taken out, and your telemetry values, Game.log, layouts and phones are never in it. Nothing is sent: you choose to attach it.</p>
      <div class="row">
        <button class="button" class:active={logActive} disabled={!logAvailable} onclick={ontogglelog}>{logActive ? "STOP RECORDING" : "RECORD TELEMETRY"}</button>
        <span class="message tone-muted" role="status">{logStatus}</span>
      </div>
      <p class="muted">Writes every value the game sends, as it changes, to a file in the app's logs folder, until you stop it. It shows what the game really sends when a reading looks wrong. These files hold your own values (aUEC balance, ship, game identifiers): attach one only when asked.</p>
    </section>

    <section>
      <h3>SUPPORT THE APP</h3>
      <p class="muted">Citizen Telemetry is free and will stay free, with no paid features. If it makes your flights better, you can buy me a coffee: it helps keep the app working after every patch.</p>
      <div class="row">
        <a class="button accent-button" href="https://ko-fi.com/sammgelfond" target="_blank" rel="noreferrer">♥ SUPPORT ON KO-FI</a>
      </div>
    </section>
  </div>
</div>

<style>
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: start center;
    padding: 64px 16px 16px;
    overflow-y: auto;
    background: rgb(8 8 6 / 72%);
  }

  .settings-panel {
    display: grid;
    width: min(560px, 100%);
    gap: 16px;
    padding: 18px;
    border: 1px solid color-mix(in srgb, var(--accent) 12%, var(--edge));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h2,
  h3 {
    margin: 0;
    letter-spacing: 0.12em;
  }

  h2 {
    color: var(--accent, #e7c75f);
    font-size: 1rem;
  }

  h3 {
    font-size: 0.78rem;
  }

  section {
    display: grid;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
  }

  .muted {
    margin: 0;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.85rem;
  }

  .muted b {
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 0.8rem;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    color: color-mix(in srgb, var(--edge) 16%, color-mix(in srgb, var(--accent) 9%, var(--text)));
    cursor: pointer;
    font-size: 0.88rem;
  }

  .toggle input {
    accent-color: var(--accent);
  }

  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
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

  .folder-input {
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

  .folder-input::placeholder {
    color: color-mix(in srgb, var(--muted) 70%, transparent);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  /* A link drawn as a button: its text centred like a real button's. */
  .row a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }

  .hud-list {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hud-list small {
    color: var(--muted);
    font: 0.72rem var(--font-mono);
  }

  .message {
    font: 600 0.72rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }
</style>
