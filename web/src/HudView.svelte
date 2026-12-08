<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import HudFace from "./HudFace.svelte";
  import { parseHuds, parseHudWindows, type Hud } from "./huds";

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

  // MOVE HUDS → the corner: the window follows (one request at a time, the newest size wins),
  // then the size is saved when the corner is let go.
  let sizing = false;
  let nextSize: { width: number; height: number; done: boolean } | null = null;

  async function sendSize(): Promise<void> {
    if (sizing) return;
    sizing = true;
    while (nextSize) {
      const { width, height, done } = nextSize;
      nextSize = null;
      try {
        await fetch("/api/huds/size", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: hudId, width, height, save: done })
        });
      } catch {
        // the window keeps its size; the saved one comes back on the next load
      }
    }
    sizing = false;
  }

  function resize(width: number, height: number, done: boolean): void {
    // A size still waiting is replaced, but a save never is.
    if (!nextSize?.done) nextSize = { width, height, done };
    void sendSize();
  }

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
  <main class="hud-window-page" aria-label={hud.name}>
    <HudFace {hud} {values} {live} {moving} onresize={resize} />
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

  .hud-window-page {
    width: 100vw;
    height: 100vh;
  }
</style>
