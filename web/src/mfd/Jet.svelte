<script lang="ts">
  import { SYSTEMS, bodyPoint, gatePoint, locate, orbitShape, systemNamed, MAP } from "../partyMap";
  import { shipLines } from "./lines";
  import { level, type Model, type State } from "./model";
  import { PAGES, type Page } from "./pages";
  import { textScale } from "../textSize";
  import { fitted, grown } from "./size";
  import { STEP, stroke, widthOf } from "./stroke";
  /** One screen of a jet: a bezel with its twenty keys, everything drawn in strokes. The keys of the top and of the bottom change its page. */
  let {
    m,
    page,
    tint,
    bare = false,
    auto = false,
    onpage
  }: {
    /** The page came by itself: said in the free place at the top. */ auto?: boolean;
    /** The glass alone: the phone has keys of its own. */ bare?: boolean;
    m: Model;
    tint: string;
    page: Page;
    onpage: (page: Page) => void;
  } = $props();
  let bw = $state(0),
    bh = $state(0);
  const k = $derived(bw && bh ? Math.min(bw / (bare ? 486 : 560), bh / (bare ? 488 : 625)) : 1),
    W = $derived(bw / k || 560),
    H = $derived(bh / k || 650);
  const X0 = $derived(bare ? 2 : 40),
    Y0 = $derived(X0),
    X1 = $derived(W - X0),
    Y1 = $derived(H - Y0),
    cx = $derived(W / 2),
    T = $derived(Y0 + (bare ? 26 : 58)),
    B = $derived(Y1 - (bare ? 16 : 54)),
    L = $derived(X0 + 14),
    R = $derived(X1 - 14);
  // TEXT SIZE: the letters grow in the same drawing, and what stands beside them makes room. `more`: 0 at NORMAL, 0.25 at LARGER.
  const more = $derived($textScale - 1),
    z = (size: number) => grown(size, $textScale),
    wide = (text: string, size: number) => widthOf(text, z(size)),
    /** The size, before it grows, at which a text holds in `room`. */
    fit = (text: string, size: number, room: number) => size * (fitted(z(size), widthOf(text, 1), room) / z(size)),
    /** How many letters hold in `room`. */
    letters = (size: number, room: number) => Math.floor((room * 6) / (STEP * z(size)));
  const kx = (i: number) => W / 2 + (i - 2) * ((W - 80) / 5.3),
    ky = (i: number) => Y0 + (H - 80) * (0.23 + 0.145 * i);
  const BOTTOM: Page[] = ["FLT", "WPN", "DEF", "FUEL", "SYS"],
    TOP: (Page | null)[] = ["NAV", "LDG", null, "MSN", "PLT"];
  let art = $state<string | null>(null);
  const top = $derived(m.top_view);
  $effect(() => {
    let wanted = true;
    void shipLines(top, "lines", tint).then((u) => wanted && (art = u));
    return () => (wanted = false);
  });
  const id = `j${Math.random().toString(36).slice(2, 8)}`;
  const pol = (r: number, deg: number, x = cx, y = 0) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return [x + r * Math.cos(a), y + r * Math.sin(a)] as const;
    },
    f = (v: number) => v.toFixed(1);
  const arc = (r: number, a: number, b: number, y: number) => {
    const [x1, y1] = pol(r, a, cx, y),
      [x2, y2] = pol(r, b, cx, y);
    return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
  };
  const wrap = (text: string, most: number, lines = 3) => {
    const out: string[] = [];
    for (const w of text.split(/\s+/)) {
      if (out.length && (out.at(-1) + " " + w).length <= most) out[out.length - 1] += " " + w;
      else out.push(w);
    }
    return out.length > lines ? [...out.slice(0, lines - 1), out[lines - 1].slice(0, most - 2) + ".."] : out;
  };
  /** The steps of a mission, line by line; with too many, those done go first. */
  const stepLines = (all: readonly { text: string; state: string }[], most: number, each: number, room: number) => {
    const lines = all.slice(0, 6).flatMap((s, n) => wrap(s.text, most, each).map((line, i) => ({ line, first: i === 0, state: s.state, key: `${n}-${i}` })));
    return (lines.length > room ? lines.filter((one) => one.state !== "completed") : lines).slice(0, room);
  };
  // FLIGHT
  const rose = $derived.by(() => {
    const cy = (T + 62 + B - 26) / 2 + 6,
      r = Math.min(W / 2 - 40 - 84, (B - 26 - T - 62) / 2 - 8),
      h = m.heading ?? 0;
    let small = "",
      big = "";
    const marks: { x: number; y: number; t: string }[] = [];
    for (let d = 0; d < 360; d += 5) {
      const a = d - h,
        long = d % 10 === 0,
        [x1, y1] = pol(r, a, cx, cy),
        [x2, y2] = pol(r - (d % 30 === 0 ? 15 : long ? 10 : 5), a, cx, cy);
      if (d % 30 === 0) {
        big += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
        const [x, y] = pol(r - 29 - more * 20, a, cx, cy);
        marks.push({ x, y, t: ({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[d] ?? String(d / 10) });
      } else small += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
    }
    return { cy, r, small, big, marks };
  });
  // DEFENCE
  const shields = $derived.by(() => {
    const cy = (T + 30 + B - 54) / 2,
      r = Math.min(W / 2 - 40 - 74, (B - 54 - T - 30) / 2 - 26),
      span = 76;
    return {
      cy,
      r,
      sides: m.sides.map((s, q) => {
        const mid = q * 90,
          on = ((s.level ?? 0) / 100) * span;
        let ticks = "",
          rest = "";
        for (let i = 0; i <= 38; i++) {
          const a = mid - span / 2 + (i * span) / 38,
            [x1, y1] = pol(r - 7, a, cx, cy),
            [x2, y2] = pol(r + 7, a, cx, cy);
          if (Math.abs(a - mid) <= on / 2) ticks += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
          else rest += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
        }
        const [tx, ty] = pol(r + (q % 2 ? 36 : 26) + more * 24, mid, cx, cy);
        return { ...s, state: level(s.level), ticks, rest, edge: arc(r + 11, mid - span / 2, mid + span / 2, cy), tx, ty };
      })
    };
  });
  const tanks = $derived.by(() => {
    const h = B - T - 100,
      parts = [
        [0.44, "HYDROGEN", m.hyd],
        [0.32, "QUANTUM", m.qt],
        [0.14, "BOOST", m.boost]
      ] as [number, string, number | null][];
    let y = T + 10;
    return parts.map(([s, name, v]) => {
      const one = { y, h: h * s, name, v };
      y += h * s + 24;
      return one;
    });
  });
  const system = $derived(systemNamed(m.trail[0] ?? m.around[0] ?? "Stanton") ?? SYSTEMS[0]),
    scale = $derived((W - 104) / MAP.width),
    at = (p: { x: number; y: number }) => ({ x: cx + (p.x - 250) * scale, y: T + 146 + (p.y - 112) * scale * 1.5 });
  const spot = (name: string | null, trail?: readonly string[]) => {
    const s = trail?.length ? locate(trail) : name ? locate([system.name, name]) : null;
    if (!s) return null;
    const body = system.bodies.find((b) => s.key.split("/")[0] === b.name);
    if (body) return at(bodyPoint(body));
    const gate = system.gates.find((g) => g.name === s.key);
    return gate ? at(gatePoint(gate)) : null;
  };
  const me = $derived(m.trail.length > 1 ? spot(null, m.trail) : null),
    goal = $derived(spot(m.goal ?? m.to));
  const gearWord = $derived(
    ({ deployed: "DOWN", retracted: "UP", deploying: "MOVING", retracting: "MOVING", absent: "NONE", unknown: "--" } as Record<string, string>)[m.gear]
  );
  const reach = $derived([20, 50, 100, 200, 500, 1000, 5000, 20000, 100000].find((v) => (m.ground ?? 0) <= v * 0.94) ?? 1e6),
    drop = $derived(Math.max(-20, Math.min(20, m.vertical)));
</script>

{#snippet t(x: number, y: number, size: number, text: string, as: "s" | "m" | "e" = "s", cls = "v")}<path
    class={`x ${cls}`}
    style={`stroke-width:${size > 30 ? 2.6 : size > 18 ? 2 : size > 14 ? 1.7 : 1.45 + more}`}
    d={stroke(text, x, y, z(size), as)}
  />{/snippet}
{#snippet box(x: number, y: number, w: number, h: number, cls = "v")}<rect class={`x ${cls}`} {x} {y} width={w} height={h} />{/snippet}
{#snippet tag(x: number, y: number, size: number, text: string, as: "s" | "m" | "e", state: State | "on")}
  {@const w = wide(text, size)}{@const left = as === "s" ? x : as === "m" ? x - w / 2 : x - w}{@const pad = 5 - more * 8}
  {#if state === "bad"}<rect class="full" x={left - 5} y={y - z(size) - pad} width={w + 10} height={z(size) + pad * 2} />{:else if state === "warn" || state === "on"}<rect
      class={`x ${state === "on" ? "sel" : "warn"}`}
      x={left - 5}
      y={y - z(size) - pad}
      width={w + 10}
      height={z(size) + pad * 2}
    />{/if}
  {@render t(x, y, size, text, as, state === "bad" ? "dark" : state === "off" ? "n2" : state === "warn" ? "warn" : state === "on" ? "sel" : "v")}
{/snippet}
{#snippet side(i: number, text: string, on: boolean | null, right = false)}{@render tag(
    right ? R - 4 : L + 4,
    ky(i) + z(12) / 2,
    12,
    text,
    right ? "e" : "s",
    on ? "on" : on === null ? "ok" : "off"
  )}{/snippet}

<div class="jet" bind:clientWidth={bw} bind:clientHeight={bh}>
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Screen, ${page}`}>
    <defs
      ><linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" stop-color="#2a2d2f" /><stop offset=".08" stop-color="#1c1e20" /><stop offset="1" stop-color="#111314" /></linearGradient
      ><radialGradient id={`${id}g`} cx=".5" cy=".45" r=".75"
        ><stop offset="0" style="stop-color:var(--glass2)" /><stop offset="1" style="stop-color:var(--glass)" /></radialGradient
      ><pattern id={`${id}h`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"
        ><path d="M0 0V7" style="stroke:var(--l);stroke-width:1.1;opacity:.7" /></pattern
      ></defs
    >
    {#if !bare}<path d={`M22 .5H${W - 22}L${W - 0.5} 22V${H - 22}L${W - 22} ${H - 0.5}H22L.5 ${H - 22}V22Z`} fill={`url(#${id}b)`} stroke="#3a3e41" />{/if}
    <rect x={X0 - 5} y={Y0 - 5} width={X1 - X0 + 10} height={Y1 - Y0 + 10} rx="22" fill="#060708" stroke="#000" /><rect
      x={X0}
      y={Y0}
      width={X1 - X0}
      height={Y1 - Y0}
      rx="18"
      fill={`url(#${id}g)`}
    />
    {#if !bare}
      {#each [[13, 13], [W - 13, 13], [13, H - 13], [W - 13, H - 13]] as [x, y] (`${x}${y}`)}<circle
          cx={x}
          cy={y}
          r="4.2"
          fill="#0a0b0c"
          stroke="#44494c"
        /><path d={`M${x - 2.4} ${y - 2.4}L${x + 2.4} ${y + 2.4}`} stroke="#5a6064" />{/each}

      {#if auto}<rect x={kx(2) - 27 - more * 16} y={Y0 + 9 - more * 12} width={54 + more * 32} height={23 + more * 12} fill="var(--sel)" /><g style="--v:var(--on)"
          >{@render t(kx(2), Y0 + 26, 13, "AUTO", "m")}</g
        >{/if}
      {#each [0, 1, 2, 3, 4] as i (i)}
        {#each [[X0 - 22.5, ky(i)], [X1 + 22.5, ky(i)]] as [x, y] (x)}<g class="cap"
            ><rect x={x - 11} y={y - 13} width="22" height="26" rx="3" /><path d={`M${x} ${y - 6}V${y + 6}`} /></g
          >{/each}
        {#each [[TOP[i], Y0 - 22.5, Y0 + 26], [BOTTOM[i], Y1 + 22.5, Y1 - 14]] as [name, y, ty] (y)}
          {#if name}<g
              class="cap key"
              class:on={page === name}
              role="button"
              tabindex="0"
              aria-label={PAGES.find((p) => p[0] === name)?.[1]}
              aria-pressed={page === name}
              onclick={() => onpage(name as Page)}
              onkeydown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onpage(name as Page);
                }
              }}
            >
              <rect class="hit" x={kx(i) - 42} y={Math.min(y as number, ty as number) - 20} width="84" height="58" /><rect
                x={kx(i) - 13}
                y={(y as number) - 11}
                width="26"
                height="22"
                rx="3"
              /><path d={`M${kx(i)} ${(y as number) - 5}V${(y as number) + 5}`} />{@render tag(
                kx(i),
                ty as number,
                13,
                name as string,
                "m",
                page === name ? "on" : "ok"
              )}</g
            >
          {:else}<g class="cap"
              ><rect x={kx(i) - 13} y={(y as number) - 11} width="26" height="22" rx="3" /><path d={`M${kx(i)} ${(y as number) - 5}V${(y as number) + 5}`} /></g
            >{/if}
        {/each}
      {/each}
    {/if}

    <g class="ink">
      {#if page === "FLT"}
        {@const bx = 112 + more * 32}{@const ground = m.whole(m.ground)}
        {@render box(L, T - 14 - more * 8, bx, 36 + more * 8)}{@render t(L + bx / 2, T + 14, 20, m.speedText, "m")}{@render t(L + 2, T + 38, 11, "SPEED M/S", "s", "l")}
        {@render box(R - bx, T - 14 - more * 8, bx, 36 + more * 8)}{@render t(R - bx / 2, T + 14, fit(ground, 20, bx - 12), ground, "m")}{@render t(R - 2, T + 38, 11, "GROUND M", "e", "l")}
        {@render box(cx - 38, rose.cy - rose.r - 46 - more * 16, 76, 32 + more * 16)}{@render t(cx, rose.cy - rose.r - 22, 18, m.headingText, "m")}<path
          class="x v"
          d={`M${cx - 7} ${rose.cy - rose.r - 14}L${cx} ${rose.cy - rose.r - 3}L${cx + 7} ${rose.cy - rose.r - 14}`}
        />
        <circle class="x l" {cx} cy={rose.cy} r={rose.r} /><path class="x l" d={rose.small} /><path
          class="x v"
          style="stroke-width:2"
          d={rose.big}
        />{#each rose.marks as n (n.t)}{@render t(n.x, n.y + z(12) / 2, 12, n.t, "m", /[NESW]/.test(n.t) ? "sel" : "v")}{/each}
        {#if art}<image href={art} x={cx - rose.r * 0.5} y={rose.cy - rose.r * 0.5} width={rose.r} height={rose.r} />{/if}
        {@render side(0, m.mode, true)}{@render side(1, "CPLD", m.aids[0][2])}{@render side(2, "CRUZ", m.aids[1][2])}{@render side(
          3,
          "LIM",
          m.aids[2][2]
        )}{@render side(4, "GSAF", m.aids[3][2])}
        {@render side(0, "ESP", m.aids[4][2], true)}{@render side(1, "PROX", m.aids[5][2], true)}{@render side(2, "GRAV", m.aids[6][2], true)}{@render side(
          3,
          "LTS",
          m.lights,
          true
        )}{@render side(4, "VTOL", m.vtol === "deployed", true)}
        {@const g = m.g.toFixed(1)}{@const most = `MAX ${m.gMax.toFixed(0)}`}{@const vs = `${m.vertical < 0 ? "↓" : "↑"}${Math.abs(m.vertical).toFixed(1)}`}{@const alt =
          m.altitude === null ? "--" : m.altitude >= 10000 ? `${Math.round(m.altitude / 1000)}K` : m.whole(m.altitude)}
        {@const mx = Math.max(L + 88, L + 26 + wide(g, 17) + 11)}{@const vx = Math.max(cx - 32, mx + wide(most, 11) + 10 + wide("V/S", 11))}{@const ax = Math.min(R - 62, R - 11 - wide(alt, 13))}
        {@render t(L + 4, B, 11, "G", "s", "l")}{@render tag(L + 26, B, 17, g, "s", level(100 - (100 * m.g) / m.gMax, 30, 12))}{@render t(mx, B, 11, most, "s", "l")}
        {@render t(vx, B, 11, "V/S", "e", "l")}{@render t(vx + 10, B, fit(vs, 17, ax - wide("ALT", 11) - vx - 22), vs)}
        {@render t(ax, B, 11, "ALT", "e", "l")}{@render t(R - 2, B, 13, alt, "e")}
      {:else if page === "WPN"}
        {@const cy = (T + 60 + B - 62) / 2}{@const s = Math.min(330, B - T - 128) * (1 - more * 0.4)}
        {@render t(cx, T + 14, fit(m.group, 17, R - L), m.group, "m")}{@render tag(cx, T + 42, 13, `${m.ready} OF ${m.used} READY`, "m", m.used && m.ready < m.used ? "warn" : "ok")}
        {#if art}<image href={art} x={cx - s / 2} y={cy - s / 2} width={s} height={s} />{/if}
        {#each m.guns.slice(0, 8) as g, i (g.index)}{@const right = i % 2 === 1}{@const y = bare
            ? T + 84 + Math.floor(i / 2) * Math.max(73, Math.min(88, (B - T - 190) / 4))
            : ky(Math.floor(i / 2)) + 2}{@const x = right ? R - 2 : L + 2}
          {@render box(right ? R - 24 : L, y - 19, 24, 24, g.used ? "v" : "n2")}{@render t(
            right ? R - 12 : L + 12,
            y - 7.5 + z(13) / 2,
            13,
            String(g.n),
            "m",
            g.used ? "v" : "n2"
          )}{@render t(right ? x - 32 : x + 32, y - 1, 13, g.size || "GUN", right ? "e" : "s", g.used ? "v" : "n2")}{@render t(
            x,
            y + 23,
            fit(g.short.slice(0, 11), 11, 124),
            g.short.slice(0, 11),
            right ? "e" : "s",
            g.used ? "l" : "n2"
          )}{@render tag(right ? x - 4 : x + 4, y + 47, 13, g.word, right ? "e" : "s", g.state === "ok" ? "on" : g.state)}
        {/each}
        {@render t(L, B - 28, 11, "DECOY", "s", "l")}{@render tag(L + 4, B, 20, String(m.decoy ?? "--"), "s", (m.decoy ?? 99) < 5 ? "warn" : "ok")}{@render t(
          R,
          B - 28,
          11,
          "NOISE",
          "e",
          "l"
        )}{@render tag(R - 4, B, 20, String(m.noise ?? "--"), "e", (m.noise ?? 99) < 2 ? "warn" : "ok")}
        {@const by = 1 + more * 0.6}{@render tag(cx - 92 * by, B - 2, 12, "GIMB", "m", m.gimbal ? "on" : "off")}{@render tag(
          cx - 24 * by,
          B - 2,
          12,
          "PREC",
          "m",
          m.sights[0].on ? "on" : "off"
        )}{@render tag(cx + 40 * by, B - 2, 12, "STAG", "m", m.sights[1].on ? "on" : "off")}{@render tag(
          cx + 98 * by,
          B - 2,
          12,
          "LAG",
          "m",
          m.sights[2].on ? "on" : "off"
        )}
      {:else if page === "DEF"}
        {@const s = shields.r * 1.5}
        {@render t(L, T, 11, "HULL", "s", "l")}{@render tag(L + 4, T + 30, 20, m.whole(m.hull), "s", level(m.hull))}{@render t(
          R,
          T,
          11,
          "SHIELD",
          "e",
          "l"
        )}{@render tag(R - 4, T + 30, 20, m.whole(m.shield), "e", level(m.shield))}
        <circle class="x n" {cx} cy={shields.cy} r={shields.r - 14} /><path
          class="x n"
          d={[45, 135, 225, 315]
            .map((a) => {
              const [x1, y1] = pol(shields.r - 14, a, cx, shields.cy),
                [x2, y2] = pol(shields.r + 14, a, cx, shields.cy);
              return `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
            })
            .join("")}
        />
        {#if art}<image href={art} x={cx - s / 2} y={shields.cy - s / 2} width={s} height={s} />{/if}
        {#each shields.sides as a (a.name)}<path class="x n" style="stroke-width:1.6" d={a.rest} /><path
            class={`x ${a.state === "ok" ? "v" : a.state === "off" ? "n" : a.state}`}
            class:blink={a.state === "bad"}
            style="stroke-width:3.2"
            d={a.ticks}
          />{@render tag(a.tx, a.ty + 7 + more * 8, 15, m.whole(a.level), "m", a.state)}{/each}
        {#each [["MISL", "MISSILE"], ["HIT", "UNDER FIRE"], ["PROX", "TOO CLOSE"]] as [code, word], i (code)}{@const lamp = m.lamp(code)}{@const x =
            cx + (i - 1) * 100}
          <g class:blink={lamp.flash}
            >{#if lamp.state === "bad" || lamp.state === "warn"}<rect
                class={lamp.state === "bad" ? "full" : "x warn"}
                x={x - 44}
                y={B - 24}
                width="88"
                height="30"
              />{:else}{@render box(x - 44, B - 24, 88, 30, "n")}{/if}{@render t(
              x,
              B - 9.5 + z(13) / 2,
              13,
              code,
              "m",
              lamp.state === "bad" ? "dark" : lamp.state === "warn" ? "warn" : "n2"
            )}</g
          ><title>{word}</title>{/each}
        {@render t(L, B - 28, 11, "DECOY", "s", "l")}{@render t(L, B, 16, String(m.decoy ?? "--"))}{@render t(R, B - 28, 11, "NOISE", "e", "l")}{@render t(
          R,
          B,
          16,
          String(m.noise ?? "--"),
          "e"
        )}
      {:else if page === "FUEL"}
        {@const tw = 176 - more * 48}{@const room = cx - tw / 2 - 20 - L}{#each tanks as k (k.name)}{@const w = tw}{@const x = cx - w / 2}{@const lv = k.y + k.h * (1 - (k.v ?? 0) / 100)}{@const st =
            k.name === "BOOST" ? level(k.v, 25, 8) : level(k.v, 30, 15)}
          {@render t(cx, k.y - 7, 11, k.name, "m", "l")}<rect {x} y={lv} width={w} height={k.y + k.h - lv} fill={`url(#${id}h)`} />{@render box(
            x,
            k.y,
            w,
            k.h
          )}<path class="x v" d={`M${x} ${f(lv)}H${x + w}M${x + w + 16} ${f(lv - 8)}L${x + w + 4} ${f(lv)}L${x + w + 16} ${f(lv + 8)}`} />
          <path class="x l" d={[0, 25, 50, 75, 100].map((p) => `M${x - 5} ${f(k.y + (k.h * (100 - p)) / 100)}h${p % 50 ? -5 : -10}`).join("")} /><rect
            class="plate"
            x={cx - 34}
            y={k.y + k.h / 2 - 16 - more * 8}
            width="68"
            height={32 + more * 8}
          />{@render tag(cx, k.y + k.h / 2 + 10, 20, m.whole(k.v), "m", st)}{/each}
        {@render t(L, tanks[0].y + 22, 11, "TIME LEFT", "s", "l")}{@render t(L, tanks[0].y + 48, fit(m.hydText, 14, room), m.hydText)}{@render t(
          R,
          tanks[1].y + 14,
          11,
          "RANGE",
          "e",
          "l"
        )}{@render t(R, tanks[1].y + 40, fit(m.range, 15, room), m.range, "e")}{#if m.rangeFull}{@render t(L, tanks[1].y + 14, 11, "FULL TANK", "s", "l")}{@render t(
            L,
            tanks[1].y + 40,
            fit(m.rangeFull, 15, room),
            m.rangeFull
          )}{/if}{@render tag(R - 4, tanks[2].y + tanks[2].h / 2 + 6, 12, m.boosting ? "ON" : "READY", "e", m.boosting ? "on" : "off")}
        {@render t(R, tanks[0].y + 22, 11, "LOW AT", "e", "l")}{@render t(R, tanks[0].y + 50, 16, "15", "e")}
        {@const to = m.to ? `TO ${m.to}` : "NO ROUTE SET"}{@const far = m.far ? `${m.far}${m.eta ? "  " + m.eta : ""}` : ""}{@const up =
          far && wide(to, 12) + wide(far, 12) + 14 > R - L ? 24 : 0}
        <path class="x n" d={`M${L} ${B - 24 - up}H${R}`} />{@render t(L, B - up, fit(to, 12, R - L), to, "s", m.to ? "v" : "l")}{@render t(R, B, 12, far, "e")}
      {:else if page === "SYS"}
        {@const row = (B - T - 66) / 15.6}
        {@render t(cx, T + 2, 17, "SYSTEMS CHECK", "m")}
        {#each m.lamps as l, i (l.code)}{@const y = T + 36 + i * row}{@render t(cx - 150 - more * 80, y, 12.5, l.code, "s")}{@render t(
            cx - 86,
            y,
            12.5,
            l.label,
            "s",
            "l"
          )}{@render tag(
            cx + 150 + more * 80,
            y,
            12.5,
            l.state === "bad" ? "FAIL" : l.state === "warn" ? "DEGD" : l.state === "off" ? "OFF" : ["PROX", "HIT", "MISL"].includes(l.code) ? "CLR" : "GO",
            "e",
            l.state
          )}{/each}
        {@const y0 = T + 36 + 10.2 * row}<path class="x n" d={`M${L} ${y0 - 16}H${R}`} />
        {#each m.power as p, i (p.short)}{@const c = i % 2}{@const y = y0 + 6 + Math.floor(i / 2) * row}{@render t(
            c ? cx + 18 : L,
            y,
            12,
            p.short,
            "s",
            "l"
          )}{@render tag(c ? R - 4 : cx - 22, y, 12, p.on === null ? "--" : p.on ? "ON" : "OFF", "e", p.on ? "ok" : p.on === null ? "off" : "warn")}{/each}
        {#each [["GEAR", gearWord], ["DOORS", m.open ? "OPEN" : "SHUT"], ["LOCK", m.locked ? "ON" : "OFF"], ["LTS", m.lights ? "ON" : "OFF"]] as [a, b], i (a)}{@const x =
            L + ((R - L) / 4) * (i + 0.5)}{@render t(x, B - 21, 11, a, "m", "l")}{@render t(x, B, 13, b, "m")}{/each}
      {:else if page === "NAV"}
        {@render t(cx, T, 15, system.name, "m")}
        {#each system.bodies as b (b.name)}{@const o = orbitShape(b.orbit)}{@const c = at({ x: o.cx, y: o.cy })}<ellipse
            class="x n"
            cx={c.x}
            cy={c.y}
            rx={o.rx * scale}
            ry={o.ry * scale * 1.5}
          />{/each}
        {@const star = at({ x: 250, y: 112 })}<path
          class="x sel"
          d={`M${star.x - 9} ${star.y}h18M${star.x} ${star.y - 9}v18M${star.x - 6} ${star.y - 6}l12 12M${star.x + 6} ${star.y - 6}l-12 12`}
        />
        {#each system.gates as g (g.name)}{@const p = at(gatePoint(g))}<path class="x l" d={`M${p.x} ${p.y - 6}l6 6l-6 6l-6 -6Z`} />{@render t(
            p.x,
            p.y + 21 + more * 10,
            9.5,
            g.name.split(" ")[0],
            "m",
            "l"
          )}{/each}
        {#each system.bodies as b (b.name)}{@const p = at(bodyPoint(b))}<circle class="x v glassy" cx={p.x} cy={p.y} r={5 + b.radius / 4} />{@render t(
            p.x,
            p.y + 11 + b.radius / 4 + 13 + more * 10,
            11,
            b.name,
            "m"
          )}{/each}
        {#if me && goal}<path class="x sel" stroke-dasharray="7 5" d={`M${me.x} ${me.y}L${goal.x} ${goal.y}`} />{/if}
        {#if goal}<path
            class="x sel"
            style="stroke-width:2"
            d={`M${goal.x - 18} ${goal.y - 10}v-8h8M${goal.x + 18} ${goal.y - 10}v-8h-8M${goal.x - 18} ${goal.y + 10}v8h8M${goal.x + 18} ${goal.y + 10}v8h-8`}
          />{/if}
        {#if me}<path class="fill" d={`M${me.x + 15} ${me.y}l12 -7v14Z`} />{@render t(me.x + 33, me.y + z(12) / 2, 12, "YOU", "s", "sel")}{/if}
        {@const y = B - 92}<path class="x n" d={`M${L} ${y - 18}H${R}M${cx} ${y - 8}V${B}`} />
        {@render t(L, y + 6, 11, "YOU ARE AT", "s", "l")}{#each wrap(m.place ?? "--", 13, 2) as line, i (i)}{@render t(
            L,
            y + 32 + more * 8 + i * (24 + more * 8),
            fit(line, 16, cx - L - 10),
            line
          )}{/each}{@const near = wrap(m.around.at(-1) ?? "", 20, 1)[0] ?? ""}{@render t(L, B, fit(near, 11, cx - L - 10), near, "s", "l")}
        {@render t(
          cx + 16,
          y + 6,
          11,
          m.travel?.phase === "traveling" ? "IN QUANTUM TO" : "ROUTE",
          "s",
          "l"
        )}{#each wrap(m.to ?? "NONE SET", 13, 2) as line, i (i)}{@render t(
            cx + 16,
            y + 32 + more * 8 + i * (24 + more * 8),
            fit(line, 16, R - cx - 16),
            line,
            "s",
            m.to ? "v" : "n2"
          )}{/each}{@const both = Math.min(1, (R - cx - 16 - 18) / (wide(m.far ?? "", 13) + wide(m.eta ?? "", 18)))}{#if m.far}{@render t(cx + 16, B, 13 * both, m.far)}{/if}{#if m.eta}{@render t(
            R,
            B,
            18 * both,
            m.eta,
            "e",
            "sel"
          )}{/if}
      {:else if page === "LDG"}
        {@const y0 = T + 66}{@const y1 = B - 58}{@const lx = L + 128}{@const rx = R - 118}{@const hy =
          y1 - (m.ground === null ? 0.8 : m.ground / reach) * (y1 - y0)}{@const vy = (y0 + y1) / 2 - (drop / 20) * ((y1 - y0) / 2)}
        {@const vs = `${m.vertical < 0 ? "↓" : "↑"}${Math.abs(m.vertical).toFixed(1)}`}{@const high = m.ground === null ? "--" : m.whole(m.ground)}{@render t(
          cx,
          T + 26,
          fit(high, 40, 2 * (R - 20 - wide(vs, 17) - cx)),
          high,
          "m"
        )}{@render t(
          cx,
          T + 48,
          11,
          m.ground === null ? "NO GROUND BELOW" : "M TO THE GROUND",
          "m",
          "l"
        )}
        <path
          class="x l"
          d={Array.from({ length: 21 }, (_, i) => `M${lx} ${f(y1 - (i * (y1 - y0)) / 20)}h${i % 5 ? 8 : 16}`).join("") + `M${lx} ${y0}V${y1}`}
        />{#each [0, 0.25, 0.5, 0.75, 1] as p (p)}{@render t(lx - 8, y1 - p * (y1 - y0) + 5 + more * 6, 11, String(Math.round(reach * p)), "e", "l")}{/each}
        <path
          class="x l"
          d={[-20, -15, -10, -5, 0, 5, 10, 15, 20].map((v) => `M${rx} ${f((y0 + y1) / 2 - (v / 20) * ((y1 - y0) / 2))}h${v % 10 ? -8 : -16}`).join("") +
            `M${rx} ${y0}V${y1}`}
        />{#each [20, 10, 0, -10, -20] as v (v)}{@render t(rx + 8, (y0 + y1) / 2 - (v / 20) * ((y1 - y0) / 2) + 5 + more * 6, 11, String(Math.abs(v)), "s", "l")}{/each}
        <path class="fill" d={`M${rx - 18} ${f(vy)}l-13 -7v14Z`} /><rect x={lx + 6} y={y1} width={rx - lx - 12} height="12" fill={`url(#${id}h)`} /><path
          class="x v"
          style="stroke-width:2.2"
          d={`M${lx} ${y1}H${rx}`}
        />
        <g transform={`translate(${cx} ${f(Math.max(y0 + 34, hy - 22))})`}
          ><path
            class="x v"
            style="stroke-width:2"
            d="M-16 0H-70V7M16 0H70V7M0 -16V-32M16 0A16 16 0 1 1 -16 0A16 16 0 1 1 16 0"
          />{#if m.gear === "deployed"}<path class="x v" d="M-40 0V20M-46 20H-34M40 0V20M34 20H46M0 16V24M-6 24H6" />{/if}</g
        >{#if m.ground !== null}<path class="x sel" stroke-dasharray="3 5" d={`M${lx + 18} ${f(hy)}H${rx - 34}`} /><path
            class="fill"
            d={`M${lx + 18} ${f(hy)}l13 -7v14Z`}
          />{/if}
        {@render t(L, T, 11, "SPEED", "s", "l")}{@render t(L, T + 26, 17, m.speedText)}{@render t(R, T - more * 8, 11, "V/S", "e", "l")}{@render tag(
          R - 4,
          T + 26 + more * 4,
          17,
          vs,
          "e",
          m.vertical < -15 ? "bad" : m.vertical < -8 ? "warn" : "ok"
        )}
        {#each [["GEAR", gearWord, m.gear === "deployed"], ["DOORS", m.open ? "OPEN" : "SHUT", !m.open], ["LTS", m.lights ? "ON" : "OFF", m.lights], ["VTOL", m.vtol === "deployed" ? "ON" : "OFF", m.vtol === "deployed"], ["LANDED", m.landed ? "YES" : "NO", m.landed]] as [a, b, on], i (a)}{@const x =
            L + ((R - L) / 5) * (i + 0.5)}{@render t(x, B - 22, 10.5, a as string, "m", "l")}{@render tag(
            x,
            B - 1,
            fit(b as string, 12, (R - L) / 5 - 12),
            b as string,
            "m",
            on ? "on" : a === "GEAR" && (m.ground ?? 999) < 100 ? "warn" : "off"
          )}{/each}
      {:else if page === "MSN"}
        {#if m.mission}{@const most = more ? 3 : 2}{@const title = wrap(m.mission.title, letters(16, R - L), most)}{@const th = 26 + more * 14}{#each title as line, i (i)}{@render t(
              L,
              T + 12 + i * th,
              16,
              line
            )}{/each}<path class="x n" d={`M${L} ${T + 12 + title.length * th}H${R}`} />
          {@const y0 = T + 66 + more * 8 + (title.length - 1) * th}{@const lh = 31 + more * 8}{@const also = m.mission.also.slice(0, 2)}{@const ya = also.length
            ? Math.max(y0 + 200 - more * 80, B - 150)
            : B - 48}
          {#each stepLines(m.mission.steps, letters(13, R - L - 30), most, Math.floor((ya - 24 - y0) / lh) + 1) as one, i (one.key)}{@const y = y0 + i * lh}
            {#if one.first}{@render box(
                L,
                y - 14,
                15,
                15,
                one.state === "completed" ? "n2" : one.state === "active" ? "sel" : "l"
              )}{#if one.state === "completed"}<path class="x v" d={`M${L + 2} ${y - 7}l4 5l8 -10`} />{/if}{/if}{@render t(
              L + 30,
              y,
              13,
              one.line,
              "s",
              one.state === "completed" ? "n2" : "v"
            )}{/each}
          {#if also.length}{@render t(L, ya, 11, "ALSO", "s", "l")}{#each also as one, i (i)}{@const line = wrap(one, Math.floor((R - L - 40) / 12.4), 1)[0]}{@render t(
                L + 30,
                ya + 26 + more * 8 + i * 27,
                fit(line, 13, R - L - 30),
                line,
                "s",
                "l"
              )}{/each}{/if}
          <path class="x n" d={`M${L} ${B - 48}H${R}`} />{@render t(L, B - 26, 11, "TIME", "s", "l")}{@render t(
            L,
            B,
            fit(m.mission.left ?? "NO LIMIT", 16, R - L - 14 - (m.mission.others ? wide(`+${m.mission.others} MORE`, 13) : 0)),
            m.mission.left ?? "NO LIMIT"
          )}{#if m.mission.others}{@render t(R, B, 13, `+${m.mission.others} MORE`, "e", "l")}{/if}
        {:else}{@render t(cx, (T + B) / 2, 17, "NO MISSION", "m", "l")}{/if}
      {:else if page === "PLT"}
        {@const row = Math.min(34, (B - T - 30) / 13)}
        {@render t(cx, T + 2, 17, "PILOT", "m")}{@render t(L, T + 44, 11, "HEART", "s", "l")}{@render t(cx - 30, T + 44, 20, m.whole(m.heart), "e")}{@render t(
          cx - 22,
          T + 44,
          11,
          "BPM",
          "s",
          "l"
        )}{@render t(cx + 40, T + 44, 11, "BODY", "s", "l")}{@render t(R - 20, T + 44, 20, m.body?.toFixed(1) ?? "--", "e")}{@render t(
          R,
          T + 44,
          11,
          "C",
          "e",
          "l"
        )}
        {#each m.vitals as [name, v], i (name)}{@const y = T + 44 + (i + 1.25) * row}{@render t(L, y, 13, name, "s", "l")}{@render box(
            L + 104,
            y - 13,
            R - L - 164 - more * 28,
            13,
            "l"
          )}<rect x={L + 104} y={y - 13} width={((R - L - 164 - more * 28) * (v ?? 0)) / 100} height="13" fill={`url(#${id}h)`} /><path
            class="x v"
            style="stroke-width:2"
            d={`M${f(L + 104 + ((R - L - 164 - more * 28) * (v ?? 0)) / 100)} ${y - 17}v21`}
          />{@render tag(R - 4, y, 15, m.whole(v), "e", level(v, 35, 15))}{/each}
        {@const y0 = T + 44 + 6 * row}<path class="x n" d={`M${L} ${y0 - 4}H${R}`} />{@render t(cx, y0 + 24, 14, "OUTSIDE", "m")}
        {#each [["TEMP", m.out === null ? "--" : `${m.out.toFixed(0)} C`], ["PRESSURE", m.press?.toFixed(2) ?? "--"], ["GRAVITY", m.grav?.toFixed(2) ?? "--"], ["RADIATION", m.rad?.toFixed(2) ?? "--"]] as [a, b], i (a)}{@const y =
            y0 + 24 + (i + 1) * row * 0.92}{@render t(L, y, 13, a, "s", "l")}{@render t(cx - 20 + more * 64, y, 15, b, "e")}{/each}
        {@const ax = cx + 14 + more * 64}{@render box(ax, y0 + 40, R - ax, 3.2 * row, "n")}{@render t((ax + R) / 2, y0 + 40 + row, 12, "AIR", "m", "l")}{@render tag(
          (ax + R) / 2,
          y0 + 40 + row * 2.2,
          17,
          m.breathe === undefined ? "--" : m.breathe ? "GOOD" : "NO AIR",
          "m",
          m.breathe === false ? "bad" : "ok"
        )}
      {/if}
    </g>
  </svg>
</div>

<style>
  .jet {
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .x {
    fill: none;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .v {
    stroke: var(--v);
  }
  .l {
    stroke: var(--l);
  }
  .n {
    stroke: var(--n);
  }
  .n2 {
    stroke: color-mix(in srgb, var(--l) 72%, var(--glass));
  }
  .sel {
    stroke: var(--sel);
  }
  .warn {
    stroke: var(--warn);
  }
  .bad {
    stroke: var(--bad);
  }
  .dark {
    stroke: var(--on);
    stroke-width: 2 !important;
  }
  .full {
    fill: var(--bad);
  }
  .fill {
    fill: var(--sel);
  }
  .glassy {
    fill: var(--glass2);
  }
  .plate {
    fill: var(--glass2);
  }
  .cap rect {
    fill: #24282b;
    stroke: #4a5054;
  }
  .cap path {
    stroke: #c9ced1;
    stroke-width: 1.6;
    fill: none;
  }
  .key {
    cursor: pointer;
    outline: none;
  }
  .cap .hit {
    fill: transparent;
    stroke: none;
  }
  .cap :global(rect.x) {
    fill: none;
    stroke: var(--sel);
  }
  .cap :global(path.v) {
    stroke: var(--v);
    stroke-width: 1.5;
  }
  .cap :global(path.sel) {
    stroke: var(--sel);
    stroke-width: 1.5;
  }
  .key:hover > rect:not(.hit) {
    fill: #3b4246;
  }
  .key:focus-visible > rect:not(.hit) {
    stroke: var(--sel);
    stroke-width: 2;
  }
  .key.on > rect:not(.hit) {
    stroke: var(--sel);
  }
  .blink {
    animation: blink 0.8s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.25;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blink {
      animation: none;
    }
  }
</style>
