<script lang="ts">
  import { untrack } from "svelte";
  import { BACK_AFTER, BACK_IN, backAt, nearest } from "./back";
  import { againIn, draw, makesShapes, shipShape, type Ship3D } from "./holo";
  /** The ship in 3D. A finger or the mouse turns it; let go, it comes back by itself, or at once with two presses.
   *  It is drawn again only when something it shows changes: lighter while it moves, in full once it rests.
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
  /** Turned again this soon after the last time, it moves. */
  const RESTS = 180;
  let waiting = 0,
    rests = 0,
    last = 0,
    was = [0, 0],
    /** In a frame already: drawn in that one, not the next. */ atOnce = false;
  const seen = $derived([yaw + spin, angle, near, tint, skin, body, show, walls].join("|"));
  $effect(() => {
    void seen;
    const look = untrack(() => ({ yaw: yaw + spin, pitch: angle, zoom: near, tint, skin, body, show, sides: walls ? walls.split(",").map((c) => c || null) : null })),
      s = ship,
      r = Math.min(2, devicePixelRatio || 1),
      [W, H] = [Math.round(w * r), Math.round(h * r)];
    if (!s || !board || !W || !H) return;
    const to = board;
    const paint = (moves: boolean) => {
      if (to.width !== W || to.height !== H) {
        to.width = W;
        to.height = H;
      }
      if (!draw(to, s, look, moves)) got = false;
    };
    const frame = (now: number) => {
      const turned = look.yaw !== was[0] || look.pitch !== was[1];
      was = [look.yaw, look.pitch];
      // Turned by hand; or by its flight, on a device that does not keep up (pace.ts). Its shields alone do not count.
      const moves = held || coming !== 0 || (turned && now - last < RESTS && document.documentElement.classList.contains("lighter"));
      if (turned) last = now;
      paint(moves);
      if (moves) rests = window.setTimeout(() => paint(false), RESTS);
    };
    cancelAnimationFrame(waiting);
    clearTimeout(rests);
    if (atOnce) untrack(() => frame(performance.now()));
    else waiting = requestAnimationFrame(frame);
    atOnce = false;
  });
  $effect(() => () => {
    cancelAnimationFrame(waiting);
    clearTimeout(rests);
    stay();
  });
  const stand = $derived(foot && ship ? (-ship.box[1] * Math.cos((angle * Math.PI) / 180) * near * Math.min(w, h)) / 2 : 0);
  let from = [0, 0, 0, 0],
    finger = -1,
    at = [0, 0],
    turning = 0,
    leaving = 0,
    coming = 0;
  /** It no longer comes back. */
  function stay() {
    clearTimeout(leaving);
    cancelAnimationFrame(coming);
    cancelAnimationFrame(turning);
    coming = turning = 0;
  }
  function comeBack() {
    stay();
    const [s0, t0] = [nearest(spin), tilt];
    if (calm || (!s0 && !t0)) {
      spin = tilt = 0;
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const left = backAt((now - start) / BACK_IN);
      atOnce = true;
      spin = s0 * left;
      tilt = t0 * left;
      coming = left ? requestAnimationFrame(step) : 0;
    };
    coming = requestAnimationFrame(step);
  }
  function press(e: PointerEvent) {
    if (e.button || held) return;
    stay();
    held = true;
    finger = e.pointerId;
    from = [e.clientX, e.clientY, spin, tilt];
    at = [e.clientX, e.clientY];
    board!.setPointerCapture(e.pointerId);
  }
  function turn() {
    turning = 0;
    atOnce = true;
    spin = from[2] + (at[0] - from[0]) * 0.6;
    tilt = Math.max(4 - pitch, Math.min(most - pitch, from[3] + (at[1] - from[1]) * 0.4));
  }
  function move(e: PointerEvent) {
    if (!held || e.pointerId !== finger) return;
    at = [e.clientX, e.clientY];
    // Once a frame, however often the finger tells.
    turning ||= requestAnimationFrame(turn);
  }
  function letGo(e: PointerEvent) {
    if (!held || e.pointerId !== finger) return;
    held = false;
    if (turning) {
      cancelAnimationFrame(turning);
      turn();
    }
    leaving = window.setTimeout(comeBack, BACK_AFTER);
  }
</script>

<div class="holo" bind:clientWidth={w} bind:clientHeight={h}>
  {#if ship}<canvas
      bind:this={board}
      class:held
      style={`transform:translateY(${stand.toFixed(1)}px)`}
      aria-label="Your ship in 3D"
      title="Drag to turn it: it comes back by itself"
      onpointerdown={press}
      onpointermove={move}
      onpointerup={letGo}
      onpointercancel={letGo}
      ondblclick={comeBack}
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
    /* A finger on the ship turns it, never the page. */
    touch-action: none;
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
