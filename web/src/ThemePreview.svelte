<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import { cardProblem, type Problem } from "./cardProblems";
  import ShipSystems from "./cards/ShipSystems.svelte";
  import { CARD_CATALOG, PRESETS } from "./dashboardCards";
  import EnvironmentPanel from "./EnvironmentPanel.svelte";
  import FlightPanel from "./FlightPanel.svelte";
  import FuelPanel from "./FuelPanel.svelte";
  import { PANEL_VALUES, sampleCardData, TROUBLE_VALUES, WELL_VALUES } from "./hudSample";
  import MissionPanel from "./MissionPanel.svelte";
  import PowerPanel from "./PowerPanel.svelte";
  import SessionPanel from "./SessionPanel.svelte";
  import ShipShieldsPanel from "./ShipShieldsPanel.svelte";
  import { fitBar } from "./topBar";
  import { formatValue } from "./valueText";
  import GearDiagram from "./visuals/GearDiagram.svelte";
  import VitalsPanel from "./VitalsPanel.svelte";
  import WeaponsPanel from "./WeaponsPanel.svelte";

  /**
   * The page in the THEME MAKER's frame (`?look`): the app's bar and the real cards of the DASHBOARD, with made-up values, in
   * the theme the maker sends. A page of its own, as a theme is put on a whole page. Nothing in it answers.
   */
  let trouble = $state(false);
  let shipImages = $state(false);
  let shipImagesCleared = $state(0);
  let weaponsProblem = $state<Problem>(null);
  const values = $derived({ ...PANEL_VALUES, ...(trouble ? TROUBLE_VALUES : WELL_VALUES) }) as unknown as Record<string, string | number | boolean | null>;

  const { grid } = PRESETS.ship.STANDARD;
  const rows = Math.max(...grid.map((item) => item.y + item.h));
  const { missions } = sampleCardData({});
  const now = Date.now();
  const session = { started: new Date(now - 6_120_000).toISOString(), ended: new Date(now).toISOString(), quantum: 6, missions: 3, gain: 48_500 };
  const FILLING = new Set(["flight", "fuel", "power", "vitals", "environment", "systems"]);
  const TABS = ["DASHBOARD", "ALERTS & SOUNDS", "COCKPIT", "HUDS", "GALLERY", "LOGBOOK", "BLUEPRINTS", "TRADE", "SOCIAL"];

  onMount(() => {
    const listen = (event: MessageEvent) => {
      if (event.origin !== location.origin || typeof event.data?.theme !== "string") return;
      applyAppTheme(document.documentElement, event.data.theme);
      trouble = event.data.trouble === true;
      shipImages = event.data.shipImages === true;
      shipImagesCleared = Number(event.data.shipImagesCleared) || 0;
    };
    addEventListener("message", listen);
    parent.postMessage("look-ready", location.origin);
    return () => removeEventListener("message", listen);
  });
</script>

<main class="app-shell bar-shell" inert>
  <header class="top-bar" use:fitBar>
    <svg class="brand-mark" viewBox="0 0 36 36" aria-hidden="true">
      <path d="M18 2 32 10v16L18 34 4 26V10Z" />
      <path d="m18 7 7 12-7 10-7-10Z" />
      <path d="M18 7v22M11 19h14" />
    </svg>
    <div class="top-tabs">
      {#each TABS as tab, at (tab)}<button class:active={at === 0}>{tab}</button>{/each}
    </div>
    <span class="bar-space"></span>
    <div class="live-status good"><span class="status-dot"></span><span class="status-words">LIVE</span></div>
    <button class="button accent-button">EDIT LAYOUT</button>
    <button class="button">SETTINGS</button>
  </header>
  <div class="dashboard-tab-panel">
    <section class="dashboard-grid fit" style={`--grid-rows:${rows};--grid-row-height:22px;--grid-gap:8px`}>
      {#each grid as { id, x, y, w, h, look } (id)}
        {@const problem = cardProblem(id, values, weaponsProblem, look)}
        <article class="card" class:problem-warn={problem === "warn"} class:problem-bad={problem === "bad"} style={`grid-column:${x + 1} / span ${w};grid-row:${y + 1} / span ${h}`}>
          <header class="card-header"><h2>{CARD_CATALOG[id].title}</h2></header>
          <div class="card-body" class:fill={FILLING.has(id)}>
            {#if id === "flight"}
              <FlightPanel {values} />
            {:else if id === "ship_shields"}
              <ShipShieldsPanel {values} live={true} {shipImages} {shipImagesCleared} format={formatValue} />
            {:else if id === "weapons"}
              <WeaponsPanel {values} ship="DRAK_Cutlass_Black" bind:problem={weaponsProblem} />
            {:else if id === "fuel"}
              <FuelPanel {values} live={true} estimate={{ hydrogenMinutes: trouble ? 6 : 52, hydrogen: null, range: null }} />
            {:else if id === "power"}
              <PowerPanel {values} />
            {:else if id === "vitals"}
              <VitalsPanel {values} />
            {:else if id === "environment"}
              <EnvironmentPanel {values} />
            {:else if id === "systems"}
              <ShipSystems {values} format={formatValue} />
            {:else if id === "landing_gear"}
              <div class="gear-graphic"><GearDiagram gear={values["vehicle.state.flight.state.gear"]} vtol={values["vehicle.state.flight.state.vtol"]} landed={false} /></div>
            {:else if id === "missions"}
              <MissionPanel {missions} brief={false} />
            {:else if id === "session"}
              <SessionPanel {session} closed={false} balance={1_284_500} />
            {/if}
          </div>
        </article>
      {/each}
    </section>
  </div>
</main>

<style>
  :global(html.look-page body) {
    overflow: hidden;
  }
</style>
