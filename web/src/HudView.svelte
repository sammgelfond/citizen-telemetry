<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import CockpitWidget from "./CockpitWidget.svelte";
  import { formatHudValue, hudArea, parseHuds, parseHudWindows, type Hud } from "./huds";

  /**
   * One HUD window's page (`?hud=ID`, opened by hud_windows.py): the HUD's widgets on its 48×27
   * grid, over a see-through window. It only shows: no key, no sound, no editing. While MOVE HUDS
   * is on, the window takes the mouse and a drag anywhere moves it (pywebview's easy drag).
   */
  let { hudId }: { hudId: string } = $props();

  let hud = $state.raw<Hud | null>(null);
  let values = $state.raw<Record<string, unknown>>({});
  let live = $state(false);
  let moving = $state(false);
  let themeId = "";
  let hudsRevision: number | null = null;
  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const widgets = $derived((hud?.buttons ?? []).filter((button) => !button.hidden && hudArea(button) !== null));
  // Decorations first: they sit under the widgets, as on the cockpit pages.
  const ordered = $derived([...widgets.filter((button) => button.type === "decor"), ...widgets.filter((button) => button.type !== "decor")]);

  async function loadHud(): Promise<void> {
    try {
      const response = await fetch("/api/huds");
      if (!response.ok) return;
      hud = parseHuds(await response.json()).find((item) => item.id === hudId) ?? null;
    } catch {
      // the next revision or reconnection tries again
    }
  }

  function onMessage(event: MessageEvent): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(String(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    if (message.type !== "state") return;
    const next = message.values;
    if (typeof next === "object" && next !== null) values = next as Record<string, unknown>;
    live = message.statusTone === "good";
    moving = parseHudWindows(message.hudWindows).moving;
    if (typeof message.appTheme === "string" && message.appTheme !== themeId) {
      themeId = message.appTheme;
      applyAppTheme(document.documentElement, themeId);
    }
    const revision = (message.revisions as Record<string, { n?: unknown }> | undefined)?.huds?.n;
    if (typeof revision === "number" && revision !== hudsRevision) {
      const first = hudsRevision === null;
      hudsRevision = revision;
      if (!first) void loadHud();
    }
  }

  function connect(): void {
    if (stopped) return;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${protocol}//${location.host}/ws`);
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", () => {
      live = false;
      if (!stopped) retry = setTimeout(connect, 2000);
    });
  }

  onMount(() => {
    void loadHud();
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  });
</script>

{#if hud}
  <main
    class={`hud background-${hud.background}`}
    class:moving
    class:waiting={!live}
    style={`opacity:${hud.opacity / 100}`}
    aria-label={hud.name}
  >
    <div class={`grid theme-${hud.theme}`}>
      {#each ordered as button (button.id)}
        <div class="cell" style={`grid-area:${hudArea(button)}`}>
          <CockpitWidget
            {button}
            {values}
            format={formatHudValue}
            editing={false}
            keyLabel=""
            onpress={() => {}}
            onselect={() => {}}
          />
        </div>
      {/each}
    </div>
    {#if moving}
      <p class="move-hint">{hud.name} · DRAG TO MOVE</p>
    {:else if !live}
      <p class="waiting-tag">WAITING FOR THE GAME</p>
    {/if}
  </main>
{/if}

<style>
  /* The window itself is see-through: only what the HUD draws shows over the game. */
  :global(html.hud-window),
  :global(html.hud-window body) {
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: transparent;
    /* A dark colour scheme would give the page an opaque dark canvas behind everything. */
    color-scheme: normal;
  }

  .hud {
    position: relative;
    box-sizing: border-box;
    width: 100vw;
    height: 100vh;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: calc(6px * var(--round, 1));
    user-select: none;
  }

  .background-glass {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    background: color-mix(in srgb, var(--panel) 72%, transparent);
  }

  .background-solid {
    border-color: var(--edge);
    background: var(--panel);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(48, minmax(0, 1fr));
    grid-template-rows: repeat(27, minmax(0, 1fr));
    width: 100%;
    height: 100%;
  }

  .cell {
    display: grid;
    min-width: 0;
    min-height: 0;
  }

  /* No values from the game: the HUD stays, dimmed, so the player sees it is not live. */
  .waiting .grid {
    opacity: 0.45;
  }

  .moving {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
    cursor: move;
  }

  .moving .grid {
    pointer-events: none;
  }

  .move-hint,
  .waiting-tag {
    position: absolute;
    right: 6px;
    bottom: 4px;
    margin: 0;
    padding: 1px 5px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--shade, #000) 70%, transparent);
    font: 700 9px var(--font-mono);
    letter-spacing: 0.1em;
    pointer-events: none;
  }

  .move-hint {
    color: var(--accent);
  }

  .waiting-tag {
    color: var(--muted);
  }
</style>
