<script lang="ts">
  import { deploymentPhase, isMoving, type DeploymentPhase } from "../visuals";

  let { gear, vtol, landed }: { gear: unknown; vtol: unknown; landed: unknown } = $props();

  const gearPhase = $derived(deploymentPhase(gear));
  const vtolPhase = $derived(deploymentPhase(vtol));
  const gearLook = $derived(look(gearPhase));
  const vtolLook = $derived(look(vtolPhase));

  // Gear indicator lamps, laid out like the wheels seen from above: nose ahead, mains behind.
  const lamps = [
    { id: "nose", x: 80, y: 40, label: "NOSE", labelY: 62 },
    { id: "left", x: 58, y: 76, label: "LEFT", labelY: 98 },
    { id: "right", x: 102, y: 76, label: "RIGHT", labelY: 98 }
  ];
  // VTOL gauge: pivot, radius, ticks every 15° from cruise (0°) to hover (90°).
  const PIVOT = { x: 142, y: 100 };
  const RADIUS = 78;
  const ticks = [0, 15, 30, 45, 60, 75, 90].map((degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const inner = degrees % 45 === 0 ? RADIUS - 10 : RADIUS - 6;
    return {
      degrees,
      x1: PIVOT.x + Math.cos(angle) * inner,
      y1: PIVOT.y - Math.sin(angle) * inner,
      x2: PIVOT.x + Math.cos(angle) * RADIUS,
      y2: PIVOT.y - Math.sin(angle) * RADIUS
    };
  });

  type Look = "deployed" | "moving" | "retracted" | "unknown" | "absent";

  function look(phase: DeploymentPhase): Look {
    return isMoving(phase) ? "moving" : (phase as Look);
  }

  const gearText = $derived(
    {
      deployed: "DOWN · LOCKED",
      moving: gearPhase === "deploying" ? "GOING DOWN" : "GOING UP",
      retracted: "UP",
      unknown: "STATE UNKNOWN",
      absent: "NO GEAR DATA"
    }[gearLook]
  );
  const vtolText = $derived(
    {
      deployed: "HOVER",
      moving: vtolPhase === "deploying" ? "TILTING TO HOVER" : "TILTING TO CRUISE",
      retracted: "CRUISE",
      unknown: "STATE UNKNOWN",
      absent: "NO VTOL"
    }[vtolLook]
  );
  const summary = $derived(`Landing gear ${gearText.toLowerCase()}. VTOL ${vtolText.toLowerCase()}.${landed === true ? " Landed." : ""}`);
</script>

<svg
  class={`gear-panel gear-${gearLook} vtol-${vtolLook} gear-${gearPhase} vtol-${vtolPhase}`}
  viewBox="0 0 240 132"
  role="img"
  aria-label={summary}
  preserveAspectRatio="xMidYMid meet"
>
  <!-- GEAR -->
  <text class="caption" x="8" y="11">GEAR</text>
  {#if landed === true}
    <g class="landed-badge">
      <rect x="66" y="3" width="50" height="11" rx="2" />
      <text x="91" y="11.2">LANDED</text>
    </g>
  {/if}

  <g class="lever">
    <rect class="slot" x="15" y="20" width="12" height="84" rx="6" />
    <text class="detent" x="34" y="25">UP</text>
    <text class="detent" x="34" y="104">DN</text>
    <g class="handle">
      <circle class="knob" cx="21" cy="30" r="9.5" />
      <circle class="hub" cx="21" cy="30" r="3.2" />
      <path class="spokes" d="M21 21.5V26.8M21 33.2V38.5M12.5 30H17.8M24.2 30H29.5" />
    </g>
  </g>

  {#each lamps as lamp (lamp.id)}
    <g class="lamp">
      <circle class="lamp-glow" cx={lamp.x} cy={lamp.y} r="13" />
      <circle class="lamp-bezel" cx={lamp.x} cy={lamp.y} r="10.5" />
      <circle class="lamp-lens" cx={lamp.x} cy={lamp.y} r="7.5" />
    </g>
    <text class="lamp-label" x={lamp.x} y={lamp.labelY}>{lamp.label}</text>
  {/each}

  <text class="state gear-text" x="64" y="124">{gearText}</text>

  <path class="divider" d="M124 6V126" />

  <!-- VTOL -->
  <text class="caption" x="132" y="11">VTOL</text>
  <path class="arc-track" d={`M${PIVOT.x + RADIUS} ${PIVOT.y}A${RADIUS} ${RADIUS} 0 0 0 ${PIVOT.x} ${PIVOT.y - RADIUS}`} />
  {#each ticks as tick (tick.degrees)}
    <path class="tick" class:major={tick.degrees % 45 === 0} d={`M${tick.x1} ${tick.y1}L${tick.x2} ${tick.y2}`} />
  {/each}
  <text class="gauge-label" x={PIVOT.x + 8} y={PIVOT.y - RADIUS + 18}>HOVER</text>
  <text class="gauge-label end" x={PIVOT.x + RADIUS + 3} y={PIVOT.y + 11}>CRUISE</text>

  {#if vtolLook !== "absent"}
  <g class="needle">
    <path class="needle-line" d={`M${PIVOT.x} ${PIVOT.y}H${PIVOT.x + RADIUS - 22}`} />
    <rect class="nacelle" x={PIVOT.x + RADIUS - 30} y={PIVOT.y - 5} width="20" height="10" rx="5" />
    <path class="exhaust" d={`M${PIVOT.x + RADIUS - 8} ${PIVOT.y}h7`} />
  </g>
  {/if}
  <circle class="pivot" cx={PIVOT.x} cy={PIVOT.y} r="4" />

  <text class="state vtol-text" x="186" y="124">{vtolText}</text>
</svg>

<style>
  .gear-panel {
    display: block;
    width: 100%;
    height: 100%;
    max-height: 100%;
    overflow: visible;
  }

  text {
    font-family: var(--font-mono);
    font-weight: 700;
  }

  .caption {
    fill: var(--muted);
    font-size: 7.5px;
    letter-spacing: 0.12em;
  }

  .divider {
    stroke: var(--edge);
    stroke-dasharray: 2 3;
  }

  .state {
    fill: var(--accent-bright);
    font-size: 8.5px;
    letter-spacing: 0.06em;
    text-anchor: middle;
  }

  .landed-badge rect {
    fill: color-mix(in srgb, var(--signal) 12%, transparent);
    stroke: var(--signal);
    stroke-width: 0.8;
  }

  .landed-badge text {
    fill: var(--signal);
    font-size: 6.5px;
    letter-spacing: 0.1em;
    text-anchor: middle;
  }

  /* Gear lever: a wheel-shaped knob, up or down in its slot. */
  .slot {
    fill: var(--background);
    stroke: var(--edge);
    stroke-width: 1.2;
  }

  .detent {
    fill: var(--muted);
    font-size: 6.5px;
  }

  .handle {
    transition: transform 0.9s ease;
  }

  .knob {
    fill: color-mix(in srgb, var(--background) 41%, var(--edge));
    stroke: var(--accent);
    stroke-width: 2;
  }

  .hub {
    fill: var(--accent);
  }

  .spokes {
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-width: 1.3;
  }

  .gear-deployed .handle {
    transform: translateY(62px);
  }

  .gear-deployed .knob,
  .gear-deployed .spokes {
    stroke: var(--signal);
  }

  .gear-deployed .hub {
    fill: var(--signal);
  }

  /*
   * While moving, the lever goes once toward where the gear is heading and waits there: down
   * when deploying, up when retracting. Its resting transform is already the target, so nothing
   * jumps when the game reports the end.
   */
  .gear-deploying .handle {
    transform: translateY(62px);
    animation: lever-down 2.5s ease-in-out both;
  }

  .gear-retracting .handle {
    transform: none;
    animation: lever-up 2.5s ease-in-out both;
  }

  .gear-moving .knob,
  .gear-moving .spokes {
    stroke: var(--warning);
  }

  .gear-moving .hub {
    fill: var(--warning);
  }

  /* Indicator lamps: three greens when down, amber while moving, dark when up. */
  .lamp-bezel {
    fill: var(--background);
    stroke: color-mix(in srgb, var(--background) 72%, color-mix(in srgb, var(--accent) 46%, var(--text)));
    stroke-width: 1.4;
  }

  .lamp-lens {
    fill: color-mix(in srgb, var(--background) 57%, var(--edge));
    stroke: var(--edge);
    stroke-width: 1;
    transition: fill 0.3s ease;
  }

  .lamp-glow {
    fill: none;
    opacity: 0;
    transition: opacity 0.3s ease;
  }

  .lamp-label {
    fill: var(--muted);
    font-size: 6px;
    letter-spacing: 0.08em;
    text-anchor: middle;
  }

  .gear-deployed .lamp-lens {
    fill: var(--signal);
    stroke: #b9f0d6;
  }

  .gear-deployed .lamp-glow {
    fill: color-mix(in srgb, var(--signal) 25%, transparent);
    opacity: 1;
  }

  .gear-deployed .gear-text {
    fill: var(--signal);
  }

  .gear-moving .lamp-lens {
    fill: var(--warning);
    stroke: #f5d39b;
    animation: lamp-blink 0.8s steps(2, jump-none) infinite;
  }

  .gear-moving .gear-text,
  .vtol-moving .vtol-text {
    fill: var(--warning);
  }

  .gear-unknown .lamp-lens {
    stroke: var(--muted);
    stroke-dasharray: 2 2;
  }

  .gear-absent .lamp,
  .gear-absent .lever,
  .vtol-absent .pivot,
  .vtol-absent .gauge-label,
  .vtol-absent .arc-track,
  .vtol-absent .tick {
    opacity: 0.35;
  }

  .gear-absent .gear-text,
  .gear-unknown .gear-text,
  .vtol-absent .vtol-text,
  .vtol-unknown .vtol-text {
    fill: var(--muted);
  }

  /* VTOL tilt gauge: the needle and nacelle turn from cruise (flat) to hover (up). */
  .arc-track {
    fill: none;
    stroke: var(--edge);
    stroke-width: 6;
    stroke-linecap: round;
  }

  .tick {
    stroke: color-mix(in srgb, var(--background) 55%, color-mix(in srgb, var(--accent) 51%, var(--text)));
    stroke-width: 1;
  }

  .tick.major {
    stroke: var(--accent);
    stroke-width: 1.6;
  }

  .gauge-label {
    fill: var(--muted);
    font-size: 6.5px;
    letter-spacing: 0.08em;
  }

  .gauge-label.end {
    text-anchor: end;
  }

  .needle {
    transform-box: view-box;
    transform-origin: 142px 100px;
    transition: transform 0.9s ease;
  }

  .needle-line {
    stroke: var(--accent-bright);
    stroke-linecap: round;
    stroke-width: 2;
  }

  .nacelle {
    fill: color-mix(in srgb, var(--background) 41%, var(--edge));
    stroke: var(--accent);
    stroke-width: 1.6;
  }

  .exhaust {
    stroke: var(--signal);
    stroke-dasharray: 2 2;
    stroke-linecap: round;
    stroke-width: 2;
    opacity: 0;
    transition: opacity 0.4s ease;
  }

  .pivot {
    fill: var(--background);
    stroke: var(--accent-bright);
    stroke-width: 1.6;
  }

  .vtol-deployed .needle {
    transform: rotate(-90deg);
  }

  .vtol-deployed .nacelle,
  .vtol-deployed .needle-line {
    stroke: var(--signal);
  }

  .vtol-deployed .exhaust {
    opacity: 1;
  }

  .vtol-deployed .vtol-text {
    fill: var(--signal);
  }

  /* Same for the nacelles: once toward hover when deploying, toward cruise when retracting. */
  .vtol-deploying .needle {
    transform: rotate(-90deg);
    animation: tilt-to-hover 2.5s ease-in-out both;
  }

  .vtol-retracting .needle {
    transform: none;
    animation: tilt-to-cruise 2.5s ease-in-out both;
  }

  .vtol-moving .nacelle,
  .vtol-moving .needle-line {
    stroke: var(--warning);
  }

  @keyframes lever-down {
    from { transform: none; }
    to { transform: translateY(62px); }
  }

  @keyframes lever-up {
    from { transform: translateY(62px); }
    to { transform: none; }
  }

  @keyframes tilt-to-hover {
    from { transform: rotate(0deg); }
    to { transform: rotate(-90deg); }
  }

  @keyframes tilt-to-cruise {
    from { transform: rotate(-90deg); }
    to { transform: rotate(0deg); }
  }

  @keyframes lamp-blink {
    to { opacity: 0.3; }
  }

  @media (prefers-reduced-motion: reduce) {
    .handle,
    .needle {
      transition: none;
    }

    .gear-moving .handle,
    .vtol-moving .needle {
      animation: none;
    }

    .gear-moving .lamp-lens {
      animation: none;
    }
  }
</style>
