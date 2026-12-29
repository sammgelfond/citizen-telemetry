<script lang="ts">
  import { onMount, setContext } from "svelte";
  import { CARD_DATA, NO_CARD_DATA, type CardData } from "./cards";
  import { HYDROGEN_PATH } from "./dashboard";
  import { FuelTracker, hydrogenLeft, parseHydrogenUse, parseQuantumUse, quantumRange } from "./fuel";
  import { parseInjuries } from "./injuries";
  import { parseMissions } from "./missions";
  import { parseShipProfile } from "./profiles";
  import { parseShipSpecs } from "./shipSpecs";
  import { parseSocialStatus } from "./social";
  import { parseItemNames } from "./weapons";
  import { parseHere } from "./whereabouts";
  import { applyAppTheme } from "./appThemes";
  import { mapStyle, mapStyleOf } from "./mapStyle";
  import { worn } from "./mfd/worn.svelte";
  import HudFace from "./HudFace.svelte";
  import { hudVisible, parseHuds, parseHudWindows, type Hud } from "./huds";

  /**
   * One HUD window's page (`?hud=ID`, opened by hud_windows.py): the HUD's widgets on its 48×27
   * grid, over a see-through window. It only shows: no key, no sound, no editing. While MOVE HUDS
   * is on, the window takes the mouse and a drag anywhere but its corner moves it (startDrag).
   */
  let { hudId }: { hudId: string } = $props();

  let hud = $state.raw<Hud | null>(null);
  let values = $state.raw<Record<string, unknown>>({});
  let live = $state(false);
  let moving = $state(false);
  /** The HUD key (or the tab's button) hid every HUD for now. */
  let off = $state(false);
  // What dashboard cards need besides the values, from the same state message as the main window.
  let cardData = $state.raw<CardData>(NO_CARD_DATA);
  const fuelTracker = new FuelTracker();
  setContext(CARD_DATA, {
    get data(): CardData {
      return cardData;
    }
  });

  /** Replaced only when it changed: a new object 20 times a second would redraw every card. */
  function updateCardData(message: Record<string, unknown>, next: Record<string, unknown>): void {
    if (live) {
      fuelTracker.update(Date.now(), next["vehicle.state.class_name"], next[HYDROGEN_PATH]);
    }
    const shipSpecs = parseShipSpecs(message.shipSpecs);
    const data: CardData = {
      live,
      fuelEstimate: { hydrogenMinutes: fuelTracker.hydrogenMinutes(), hydrogen: hydrogenLeft(next, shipSpecs, parseHydrogenUse(message.hydrogenUse)), range: quantumRange(next, shipSpecs, parseQuantumUse(message.quantumUse)) },
      shipImages: message.shipImages !== false,
      shipImagesCleared: typeof message.shipImagesCleared === "number" ? message.shipImagesCleared : 0,
      ship: parseShipProfile(message.shipProfile).ship,
      missions: parseMissions(message.missions),
      injuries: parseInjuries(message.injuries),
      itemNames: parseItemNames(message.itemNames),
      shipSpecs,
      here: parseHere(message.here),
      members: parseSocialStatus(message.social)?.members ?? null,
      session: null
    };
    if (JSON.stringify(data) !== JSON.stringify(cardData)) cardData = data;
  }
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

  /** The mouse went down during MOVE HUDS: the server has Windows drag this window. */
  function startDrag(event: PointerEvent): void {
    if (!moving || event.button !== 0 || (event.target as Element).closest("button")) return;
    void fetch("/api/huds/drag", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: hudId })
    }).catch(() => undefined);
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
    const windows = parseHudWindows(message.hudWindows);
    moving = windows.moving;
    off = windows.off;
    if (typeof next === "object" && next !== null) updateCardData(message, next as Record<string, unknown>);
    mapStyle.set(mapStyleOf(message.mapStyle));
    if (typeof message.appTheme === "string" && message.appTheme !== themeId) {
      themeId = message.appTheme;
      worn.wear(applyAppTheme(document.documentElement, themeId).colors);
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

<!-- Its show condition false: nothing is drawn (the window stays, see-through), except during
     MOVE HUDS, so that it can be placed. -->
{#if hud && (moving || (!off && hudVisible(hud.show, values)))}
  <main class="hud-window-page" aria-label={hud.name} onpointerdown={startDrag}>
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
