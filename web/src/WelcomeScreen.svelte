<script lang="ts">
  import { onMount } from "svelte";
  import { TELEMETRY_HELP_URL, gameStep, phoneStep, telemetryStep, type GameInstall, type Step } from "./welcome";

  /** WELCOME (first start, PC main window only): game found, telemetry answering, phone. SKIP or TAKE THE TOUR closes it for good. */
  let {
    statusTone,
    statusText,
    frameCount,
    connectionActive,
    waitingForGame,
    phonesPaired,
    onconnect,
    onphone,
    ontour,
    onclose
  }: {
    statusTone: string;
    statusText: string;
    frameCount: number;
    connectionActive: boolean;
    /** The app connects by itself once the game answers. */
    waitingForGame: boolean;
    phonesPaired: number;
    onconnect: () => void;
    /** Opens the PHONE panel (pairing). */
    onphone: () => void;
    /** Closes this too. */
    ontour: () => void;
    /** SKIP or Esc: never shown again unasked (SETTINGS opens it again). */
    onclose: () => void;
  } = $props();

  let installs = $state<GameInstall[] | null>(null);
  let folderBusy = $state(false);
  let folderMessage = $state("");

  const game = $derived(gameStep(installs));
  const telemetry = $derived(telemetryStep(statusTone, statusText, frameCount, connectionActive || waitingForGame));
  const phone = $derived(phoneStep(phonesPaired));

  // ANIMATIONS: a badge pops when its step turns green while the screen is open (not on opening).
  type StepName = "game" | "telemetry" | "phone";
  let pops = $state<Record<StepName, number>>({ game: 0, telemetry: 0, phone: 0 });
  let seen: Partial<Record<StepName, string>> | null = null;
  $effect(() => {
    const now: Record<StepName, string> = { game: game.state, telemetry: telemetry.state, phone: phone.state };
    const before = seen;
    seen = now;
    if (!before) return;
    for (const name of Object.keys(now) as StepName[]) {
      if (now[name] === "ok" && before[name] !== "ok") pops[name] += 1;
    }
  });

  function readFolders(raw: Record<string, unknown>) {
    const list = Array.isArray(raw.found) ? raw.found : [];
    installs = list.flatMap((item) => {
      const entry = item as Record<string, unknown> | null;
      if (!entry || typeof entry.folder !== "string" || !Array.isArray(entry.branches)) return [];
      return [{ folder: entry.folder, branches: entry.branches.filter((branch): branch is string => typeof branch === "string") }];
    });
  }

  async function call(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function browseFolder() {
    folderBusy = true;
    folderMessage = "";
    try {
      const picked = (await call("/api/game-folder/browse", {})).folder;
      if (typeof picked === "string" && picked) readFolders(await call("/api/game-folder", { folder: picked }));
    } catch (problem) {
      folderMessage = problem instanceof Error ? problem.message : String(problem);
    } finally {
      folderBusy = false;
    }
  }

  onMount(() => {
    call("/api/game-folder").then(readFolders, () => (installs = []));
  });
</script>

{#snippet badge(step: Step, pop: number)}
  {#key pop}<span class={`badge state-${step.state}`} class:pop={pop > 0} role="status">{step.state === "ok" ? "✓ " : ""}{step.text}</span>{/key}
{/snippet}

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onclose(); } }} />

<div class="welcome-backdrop" role="presentation">
  <div class="welcome-panel" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
    <header>
      <h2 id="welcome-title">WELCOME TO CITIZEN TELEMETRY</h2>
      <p>Three quick checks, then a tour of the app, even without the game. You can skip both: they are also in SETTINGS.</p>
    </header>

    <ol>
      <li>
        <div class="step-head"><h3><i>1</i> GAME</h3>{@render badge(game, pops.game)}</div>
        {#if game.state === "ok" && installs}
          <ul class="installs">
            {#each installs as install (install.folder)}
              <li><b>{install.branches.join(" · ")}</b> <span>{install.folder}</span></li>
            {/each}
          </ul>
          <p class="muted">Your keybinds, missions, LOGBOOK and the game's names are read from here (read only).</p>
        {:else if game.state === "todo"}
          <p class="muted">Star Citizen is not in the usual places. Pick the StarCitizen folder, the one that holds LIVE. The live telemetry works without it.</p>
          <div class="row">
            <button class="button" disabled={folderBusy} onclick={browseFolder}>BROWSE…</button>
            {#if folderMessage}<span class="error" role="status">{folderMessage}</span>{/if}
          </div>
        {/if}
      </li>

      <li>
        <div class="step-head"><h3><i>2</i> TELEMETRY</h3>{@render badge(telemetry, pops.telemetry)}</div>
        {#if telemetry.state !== "ok"}
          <p class="muted">Turn on the game's telemetry, start Star Citizen and spawn your character: the app connects by itself. The values arrive once you are in the game. Since Star Citizen 5.0 the game asks apps for a passphrase: the app reads it from the game's settings, so there is nothing to copy.</p>
          <div class="row">
            <button class="button accent-button" disabled={connectionActive} onclick={onconnect}>{connectionActive ? "CONNECTING…" : "CONNECT"}</button>
            <a class="button" href={TELEMETRY_HELP_URL} target="_blank" rel="noreferrer">HOW TO TURN IT ON</a>
          </div>
        {:else}
          <p class="muted">The game is talking to the app: the DASHBOARD is live.</p>
        {/if}
      </li>

      <li>
        <div class="step-head"><h3><i>3</i> PHONE</h3>{@render badge(phone, pops.phone)}</div>
        <p class="muted">Use a phone or tablet on the same Wi-Fi as a second screen or a touch cockpit. Pairing takes a code shown here.</p>
        <div class="row">
          <button class="button" onclick={onphone}>{phonesPaired > 0 ? "PHONE SETTINGS" : "PAIR A PHONE"}</button>
        </div>
      </li>
    </ol>

    <footer>
      <button class="button" onclick={onclose}>SKIP</button>
      <button class="button accent-button" onclick={ontour}>TAKE THE TOUR</button>
    </footer>
  </div>
</div>

<style>
  .welcome-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: start center;
    padding: 64px 16px 16px;
    overflow-y: auto;
    background: rgb(8 8 6 / 72%);
  }

  .welcome-panel {
    display: grid;
    width: min(600px, 100%);
    gap: 16px;
    padding: 20px;
    border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header {
    display: grid;
    gap: 6px;
  }

  h2,
  h3 {
    margin: 0;
    letter-spacing: 0.12em;
  }

  h2 {
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: var(--display-weight);
  }

  header p,
  .muted {
    margin: 0;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.85rem;
  }

  ol {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  ol > li {
    display: grid;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
  }

  .step-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8rem;
  }

  h3 i {
    display: grid;
    width: 1.5em;
    height: 1.5em;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-radius: 50%;
    color: var(--accent);
    font-style: normal;
    font-size: 0.72rem;
  }

  .badge {
    display: inline-block;
    max-width: 100%;
    padding: 2px 8px;
    border: 1px solid currentColor;
    border-radius: calc(3px * var(--round));
    font: 0.72rem var(--font-mono);
    letter-spacing: 0.06em;
    overflow-wrap: anywhere;
  }

  .state-ok {
    color: var(--signal);
  }

  /* ANIMATIONS: a step that just turned green. */
  :global(:root[data-motion="full"]) .badge.pop {
    animation: badge-pop 460ms cubic-bezier(0.2, 1.4, 0.4, 1);
  }

  @keyframes badge-pop {
    from { opacity: 0.3; transform: scale(1.3); }
  }

  .state-wait,
  .state-optional {
    color: var(--muted);
  }

  .state-todo {
    color: var(--warning);
  }

  .installs {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
    font: 0.78rem var(--font-mono);
  }

  .installs b {
    color: var(--accent);
  }

  .installs span {
    color: var(--text);
    overflow-wrap: anywhere;
  }

  .row,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  footer {
    justify-content: flex-end;
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
  }

  .error {
    color: var(--error);
    font-size: 0.8rem;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }
</style>
