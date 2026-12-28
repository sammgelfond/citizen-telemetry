<script lang="ts" module>
  /** Those the editor offers by name; WHERE YOU ARE follows the player to any other. */
  const PLANETS = ["Hurston", "Crusader", "ArcCorp", "microTech", "Daymar", "Cellin", "Yela", "Lyria", "Wala", "Aberdeen", "Arial", "Magda", "Ita", "Calliope", "Clio", "Euterpe", "Monox", "Bloom", "Terminus"];
</script>

<script lang="ts">
  import { APP_THEMES } from "../appThemes";
  import { BACK_KINDS, BACK_NAMES, type DashboardSetup } from "../dashboards";
  import { VIEW_NAMES, DASHBOARD_VIEWS } from "../dashboardViews";

  /** What a dashboard has besides its instruments: what is behind them, the theme worn while it is shown, and when it is for. */
  let { setup = $bindable(), themes = [] }: { setup: DashboardSetup; /** The themes the player made. */ themes?: readonly { id: string; name: string }[] } = $props();
</script>

<div class="field">
  <span>BEHIND THE INSTRUMENTS</span>
  <div class="segmented" role="group" aria-label="Behind the instruments">
    {#each BACK_KINDS as kind (kind)}
      <button class:active={setup.back.kind === kind} aria-pressed={setup.back.kind === kind} onclick={() => (setup.back.kind = kind)}>{BACK_NAMES[kind][0]}</button>
    {/each}
  </div>
</div>
<label class="field">
  <span>THEME WHILE SHOWN</span>
  <select bind:value={setup.theme} aria-label="Theme worn while it is shown">
    <option value={null}>THE APP'S OWN</option>
    {#each APP_THEMES as theme (theme.id)}<option value={theme.id}>{theme.label}</option>{/each}
    {#each themes as theme (theme.id)}<option value={theme.id}>{theme.name.toUpperCase()}</option>{/each}
  </select>
</label>
<div class="field">
  <span>SHOWN</span>
  <div class="segmented" role="group" aria-label="Shown in a ship or on foot">
    {#each DASHBOARD_VIEWS as view (view)}
      <button class:active={setup.view === view} aria-pressed={setup.view === view} onclick={() => (setup.view = view)}>{VIEW_NAMES[view]}</button>
    {/each}
  </div>
</div>
{#if setup.back.kind === "planet"}
  <div class="planet">
    <label class="field">
      <span>PLANET</span>
      <select bind:value={setup.back.world} aria-label="Planet">
        <option value={null}>WHERE YOU ARE</option>
        {#each PLANETS as name (name)}<option value={name}>{name.toUpperCase()}</option>{/each}
      </select>
    </label>
    <label class="field"><span>SIZE</span><input type="range" min="300" max="2400" step="50" bind:value={setup.back.size} aria-label="Size of the planet" /></label>
    <label class="field"><span>ACROSS</span><input type="range" min="-20" max="120" bind:value={setup.back.x} aria-label="Planet, from left to right" /></label>
    <label class="field"><span>DOWN</span><input type="range" min="-20" max="190" bind:value={setup.back.y} aria-label="Planet, from top to bottom" /></label>
    <!-- Painted anew for each light: only once let go. -->
    <label class="field">
      <span>SUN</span>
      <input type="range" min="-1" max="1" step="0.05" value={setup.back.light[0]} aria-label="Side the sun is on"
        onchange={(event) => (setup.back.light = [Number(event.currentTarget.value), setup.back.light[1], setup.back.light[2]])} />
    </label>
    <label class="tick">
      <input type="checkbox" checked={setup.back.shade !== "none"} onchange={(event) => (setup.back.shade = event.currentTarget.checked ? "left" : "none")} />
      DARKER UNDER THE TEXT
    </label>
  </div>
{/if}

<style>
  .field {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .field > span,
  .tick {
    color: var(--muted);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .segmented {
    display: flex;
    flex-wrap: wrap;
  }

  .segmented button {
    min-height: 32px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    background: var(--panel-deep);
    color: var(--muted);
    font: 700 0.66rem var(--font-mono);
    cursor: pointer;
  }

  .segmented button + button {
    margin-left: -1px;
  }

  .segmented .active {
    position: relative;
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, var(--panel-deep));
    color: var(--text);
  }

  select {
    min-height: 32px;
    padding: 0 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 700 0.8rem var(--font-ui);
  }

  input {
    accent-color: var(--accent);
  }

  input[type="range"] {
    width: 110px;
    min-height: 32px;
    margin: 0;
  }

  .planet {
    display: flex;
    flex: 1 0 100%;
    order: 1;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 18px;
    padding-top: 10px;
    border-top: 1px solid var(--edge);
  }

  .tick {
    display: flex;
    min-height: 32px;
    align-items: center;
    gap: 8px;
    color: var(--text);
  }
</style>
