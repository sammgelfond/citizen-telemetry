<script lang="ts">
  import { untrack } from "svelte";
  import { againIn, draw, makesShapes, shipShape, type Ship3D } from "./holo";
  /** The ship in 3D. A finger or the mouse turns it, two presses put it back. It is drawn again only when something it shows changes.
   *  `got`: false when this ship has no model; `foot`: `y` is where its legs stand, not its middle. */
  let {
    name,
    down = false,
    tint,
    skin,
    body = 1,
    yaw = 0,
    pitch = 24,
    zoom = 1,
    sides = null,
    foot = false,
    most = 88,
    spin = $bindable(0),
    tilt = $bindable(0),
    got = $bindable(null)
  }: {
    name: string | null;
    down?: boolean;
    tint: string;
    skin?: string;
    body?: number;
    yaw?: number;
    pitch?: number;
    zoom?: number;
    sides?: (string | null)[] | null;
    foot?: boolean;
    /** The steepest view. */ most?: number;
    spin?: number;
    tilt?: number;
    got?: boolean | null;
  } = $props();
  let board = $state<HTMLCanvasElement>(),
    w = $state(0),
    h = $state(0),
    ship = $state.raw<Ship3D | null>(null),
    show = $state(1),
    held = $state(false);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** The first time a ship is shown, its model is downloaded and made light: a few seconds. */
  let making = $state(false);
  // Values, not the props themselves: those are read again at each message, and nothing must be drawn for that.
  const wanted = $derived(name),
    legs = $derived(down);
  /** On a phone, shown in flight while the PC makes the model on its legs: looked for again, a few times. */
  let looks = $state(0);
  $effect(() => {
    const [n, d] = [wanted, legs];
    void looks;
    if (!n) return;
    let next = 0;
    let on = true;
    let instead = false;
    const slow = window.setTimeout(() => (making = true), 900);
    void shipShape(n, d)
      .then((s) => s ?? ((instead = d) ? shipShape(n, false) : null))
      .then((s) => {
        if (!on) return;
        clearTimeout(slow);
        making = false;
        got = !!s;
        if (s && instead && !makesShapes() && untrack(() => looks) < 8) next = window.setTimeout(() => (looks += 1), againIn() + 500);
        if (s === untrack(() => ship)) return;
        ship = s;
        if (s && !calm) build();
      });
    return () => {
      on = false;
      clearTimeout(slow);
      clearTimeout(next);
      making = false;
    };
  });
  function build() {
    const t0 = performance.now();
    show = 0;
    const step = () => {
      show = Math.min(1, (performance.now() - t0) / 650);
      if (show < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const angle = $derived(Math.max(4, Math.min(most, pitch + tilt))),
    walls = $derived(sides?.join() ?? ""),
    near = $derived(zoom * Math.min(1, 0.8 / (ship?.box[0] ?? 0.8))); // a wide ship is drawn a little smaller
  let waiting = 0;
  const seen = $derived([yaw + spin, angle, near, tint, skin, body, show, walls].join("|"));
  $effect(() => {
    void seen;
    const look = untrack(() => ({ yaw: yaw + spin, pitch: angle, zoom: near, tint, skin, body, show, sides: walls ? walls.split(",").map((c) => c || null) : null })),
      s = ship,
      r = Math.min(2, devicePixelRatio || 1),
      [W, H] = [Math.round(w * r), Math.round(h * r)];
    if (!s || !board || !W || !H) return;
    const to = board;
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => {
      if (to.width !== W || to.height !== H) {
        to.width = W;
        to.height = H;
      }
      if (!draw(to, s, look)) got = false;
    });
  });
  const stand = $derived(foot && ship ? (-ship.box[1] * Math.cos((angle * Math.PI) / 180) * near * Math.min(w, h)) / 2 : 0);
  let from = [0, 0, 0, 0];
  function press(e: PointerEvent) {
    if (e.button) return;
    held = true;
    from = [e.clientX, e.clientY, spin, tilt];
    board!.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!held) return;
    spin = from[2] + (e.clientX - from[0]) * 0.6;
    tilt = Math.max(4 - pitch, Math.min(most - pitch, from[3] + (e.clientY - from[1]) * 0.4));
  }
</script>

<div class="holo" bind:clientWidth={w} bind:clientHeight={h}>
  {#if ship}<canvas
      bind:this={board}
      class:held
      style={`transform:translateY(${stand.toFixed(1)}px)`}
      aria-label="Your ship in 3D"
      title="Drag to turn it, double-click to put it back"
      onpointerdown={press}
      onpointermove={move}
      onpointerup={() => (held = false)}
      onpointercancel={() => (held = false)}
      ondblclick={() => {
        spin = 0;
        tilt = 0;
      }}
    ></canvas>{:else if making}<p>LOADING YOUR SHIP IN 3D…</p>{/if}
</div>

<style>
  .holo {
    width: 100%;
    height: 100%;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: pan-y;
  }
  .held {
    cursor: grabbing;
  }
  p {
    display: grid;
    height: 100%;
    margin: 0;
    place-content: center;
    color: var(--l, var(--muted));
    font: 400 12px Electrolize, sans-serif;
    letter-spacing: 0.08em;
    text-align: center;
  }
</style>
