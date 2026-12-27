<script lang="ts">
  import { appTheme, themeVariables } from "./appThemes";
  import { lookText, type Look } from "./themeShapes";

  /** A theme of the app in small, drawn from its colours alone: the bar, its band and three cards with what is well, what needs a look and a danger. */
  let { look }: { look: Look } = $props();

  const theme = $derived(appTheme(lookText({ ...look, id: "picture" })));
  const style = $derived(Object.entries(themeVariables(theme)).map(([name, value]) => `${name}:${value}`).join(";"));
  /** Its sizes are hundredths of this. Not container units: in these grids they took the browser 4 s for eight pictures. */
  let width = $state(340);
  /** Four shields around the ship, each a quarter of the ring. */
  const ARCS = [["signal", 0], ["signal", 90], ["warning", 180], ["error", 270]] as const;
  const FUEL = [["HYDROGEN", "accent", 71], ["QUANTUM", "signal", 93], ["OXYGEN", "error", 12]] as const;
</script>

<div class="picture" class:filled={look.bars === "filled"} style={`${style};--u:${width / 100}px`} bind:clientWidth={width} aria-hidden="true">
  <div class="top"><i class="mark"></i><b>DASHBOARD</b><span>COCKPIT</span><span>HUDS</span><span>LOGBOOK</span><em>LIVE</em></div>
  <i class="band"></i>
  <div class="cards">
    <div class="card">
      <h6>FLIGHT</h6>
      <div class="body"><strong>212<small>m/s</small></strong><p><span>ALTITUDE</span>3,480 m</p><p><span>G-FORCE</span>1.2 g</p><u><i style="width:64%;background:var(--accent)"></i></u></div>
    </div>
    <div class="card">
      <h6>SHIP & SHIELDS</h6>
      <div class="body ring">
        <svg viewBox="0 0 100 100">
          {#each ARCS as [token, turn] (turn)}<path d="M25 19A40 40 0 0 1 75 19" transform={`rotate(${turn} 50 50)`} style={`stroke:var(--${token})`} />{/each}
          <text x="50" y="57">84%</text>
        </svg>
      </div>
    </div>
    <div class="card">
      <h6>FUEL & AIR</h6>
      <div class="body">{#each FUEL as [name, token, level] (name)}<p><span>{name}</span><b style={`color:var(--${token})`}>{level}%</b></p><u><i style={`width:${level}%;background:var(--${token})`}></i></u>{/each}</div>
    </div>
  </div>
</div>

<style>
  .picture {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
    width: 100%;
    aspect-ratio: 1180 / 580;
    overflow: hidden;
    background: var(--pattern), var(--background);
    color: var(--text);
    font-family: var(--font-ui);
    text-align: left;
  }

  .top {
    display: flex;
    align-items: center;
    gap: calc(var(--u) * 2.4);
    height: calc(var(--u) * 7);
    padding: 0 calc(var(--u) * 2.6);
    border-bottom: 1px solid var(--edge);
    background: var(--panel);
    color: var(--muted);
    font: 700 calc(var(--u) * 1.9) var(--font-mono);
    letter-spacing: 0.04em;
  }

  .top b {
    color: var(--accent-bright);
  }

  .top em {
    margin-left: auto;
    padding: calc(var(--u) * 0.7) calc(var(--u) * 1.6);
    border: 1px solid var(--signal);
    border-radius: calc(calc(var(--u) * 2) * var(--round));
    color: var(--signal);
    font-style: normal;
  }

  .mark {
    width: calc(var(--u) * 2.6);
    height: calc(var(--u) * 2.6);
    border: calc(var(--u) * 0.35) solid var(--accent);
    transform: rotate(45deg);
  }

  .band {
    height: calc(var(--u) * 0.7);
    background: var(--stripe);
  }

  .cards {
    display: grid;
    grid-template-columns: 1fr 1.1fr 1fr;
    gap: calc(var(--u) * 1.8);
    padding: calc(var(--u) * 1.8) calc(var(--u) * 2.6) calc(var(--u) * 2.2);
  }

  .card {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(calc(var(--u) * 1.1) * var(--round));
    background: var(--panel);
  }

  h6 {
    margin: 0;
    padding: calc(var(--u) * 1.1) calc(var(--u) * 1.6);
    border-bottom: 1px solid var(--edge-soft);
    background: var(--panel-raised);
    color: var(--accent);
    font: var(--display-weight) calc(var(--u) * 2.2)/1.1 var(--font-display);
    letter-spacing: 0.06em;
  }

  .filled h6 {
    background: var(--accent);
    color: var(--background);
  }

  .body {
    display: grid;
    align-content: space-evenly;
    padding: calc(var(--u) * 0.8) calc(var(--u) * 1.8);
  }

  .ring {
    place-content: center;
  }

  svg {
    width: calc(var(--u) * 26);
    height: calc(var(--u) * 26);
  }

  path {
    fill: none;
    stroke-width: 7;
  }

  text {
    fill: var(--text);
    font: 700 17px var(--font-ui);
    text-anchor: middle;
  }

  strong {
    font: 700 calc(var(--u) * 7)/1 var(--font-ui);
  }

  small {
    margin-left: calc(var(--u) * 0.8);
    color: var(--muted);
    font-size: calc(var(--u) * 2.2);
  }

  p {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font: 700 calc(var(--u) * 2.2) var(--font-ui);
  }

  p span {
    color: var(--muted);
    font: 700 calc(var(--u) * 1.7) var(--font-mono);
  }

  u {
    display: block;
    height: calc(var(--u) * 1.1);
    overflow: hidden;
    border-radius: calc(calc(var(--u) * 0.5) * var(--round));
    background: var(--panel-deep);
  }

  u i {
    display: block;
    height: 100%;
  }
</style>
