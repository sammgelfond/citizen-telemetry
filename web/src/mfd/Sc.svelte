<script lang="ts">
  import { untrack } from "svelte";
  import SystemIcon from "../visuals/SystemIcon.svelte";
  import { SYSTEMS, bodyPoint, gatePoint, locate, orbitShape, systemNamed } from "../partyMap";
  import { shipLines } from "./lines";
  import { whenShaped } from "../ships3d/holo";
  import Holo from "../ships3d/Holo.svelte";
  import { level, type Model, type State } from "./model";
  import { PAGES, type Page } from "./pages";
  import { ICONS } from "./icons";
  import { textScale } from "../textSize";
  import { fitted, grown, widthAtOne } from "./size";
  /** One screen of a Star Citizen ship: its page's name between two arrows at the bottom, every page as an icon at the top, the ship in hologram. */
  let {
    m,
    page,
    tint,
    vars,
    bare = false,
    auto = false,
    onpage
  }: {
    /** The page came by itself: said beside its name. */ auto?: boolean;
    /** Without its frame, its icons and its arrows: the phone has keys of its own. */ bare?: boolean;
    m: Model;
    tint: string;
    vars: string;
    page: Page;
    onpage: (page: Page) => void;
  } = $props();
  let bw = $state(0),
    bh = $state(0);
  const k = $derived(bw && bh ? Math.min(bw / (bare ? 430 : 480), bh / (bare ? 506 : 610)) : 1),
    W = $derived(bw / k || 500),
    H = $derived(bh / k || 640);
  const X0 = $derived(bare ? 1 : 24),
    Y0 = $derived(bare ? 1 : 26),
    X1 = $derived(W - X0),
    Y1 = $derived(H - (bare ? 1 : 24)),
    cx = $derived(W / 2),
    T = $derived(Y0 + (bare ? 18 : 46)),
    B = $derived(Y1 - (bare ? 14 : 60)),
    L = $derived(X0 + 12),
    R = $derived(X1 - 12),
    tab = $derived((X1 - X0) / PAGES.length);
  // TEXT SIZE: the letters grow in the same drawing, and what stands beside them makes room. `more`: 0 at NORMAL, 0.25 at LARGER.
  const more = $derived($textScale - 1),
    z = (size: number) => grown(size, $textScale),
    wide = (text: string, size: number) => widthAtOne(text) * z(size),
    /** A name too long loses its last words, never half of one. */
    whole = (name: string, most: number) => (name.length > most ? name.slice(0, most + 1).replace(/\s+\S*$/, "").slice(0, most) : name),
    /** The letters of a chip and of a system's light. */
    small = (text: string, room: number) => Math.max(12, fitted(z(12), widthAtOne(text), room)),
    /** The size, before it grows, at which a text holds in `room`; never smaller than NORMAL draws it. */
    fit = (text: string, size: number, room: number) => {
      const full = z(size);
      return (size * Math.max(size, fitted(full, widthAtOne(text), room))) / full;
    };
  let got = $state<boolean | null>(null),
    art = $state<string | null>(null);
  const top = $derived(m.top_view);
  $effect(() => {
    let wanted = true;
    // Only for a ship without a model.
    if (got === false) void shipLines(top, "holo", tint).then((u) => wanted && (art = u));
    else untrack(() => (art = null));
    return () => (wanted = false);
  });
  const id = `s${Math.random().toString(36).slice(2, 8)}`,
    f = (v: number) => v.toFixed(1),
    name = $derived(PAGES.find((p) => p[0] === page)![1]);
  const turn = (by: number) => onpage(PAGES[(PAGES.findIndex((p) => p[0] === page) + by + PAGES.length) % PAGES.length][0]);
  const act = (run: () => void) => ({
    onclick: run,
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        run();
      }
    }
  });
  const pol = (r: number, deg: number, x: number, y: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [x + r * Math.cos(a), y + r * Math.sin(a)] as const;
  };
  const arc = (r: number, a: number, b: number, x: number, y: number) => {
    const [x1, y1] = pol(r, a, x, y),
      [x2, y2] = pol(r, b, x, y);
    return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
  };
  const wedge = (r1: number, r2: number, a: number, b: number, x: number, y: number) => {
    const [p, q] = pol(r1, a, x, y),
      [s, t] = pol(r1, b, x, y),
      [u, v] = pol(r2, b, x, y),
      [c, d] = pol(r2, a, x, y);
    return `M${f(p)} ${f(q)}A${r1} ${r1} 0 0 1 ${f(s)} ${f(t)}L${f(u)} ${f(v)}A${r2} ${r2} 0 0 0 ${f(c)} ${f(d)}Z`;
  };
  const cut = (x: number, y: number, w: number, h: number, c = 10, where = "br") => {
    const tl = where.includes("tl") ? c : 0,
      tr = where.includes("tr") ? c : 0,
      br = where.includes("br") ? c : 0,
      bl = where.includes("bl") ? c : 0;
    return `M${x + tl} ${y}H${x + w - tr}l${tr} ${tr}V${y + h - br}l${-br} ${br}H${x + bl}l${-bl} ${-bl}V${y + tl}Z`;
  };
  const paint = (s: State) => (s === "ok" ? "var(--v)" : s === "off" ? "var(--l)" : `var(--${s})`),
    wrap = (text: string, most: number, lines = 3) => {
      const out: string[] = [];
      for (const w of text.split(/\s+/)) {
        if (out.length && (out.at(-1) + " " + w).length <= most) out[out.length - 1] += " " + w;
        else out.push(w);
      }
      return out.length > lines ? [...out.slice(0, lines - 1), out[lines - 1].slice(0, most - 1) + "…"] : out;
    };
  const system = $derived(systemNamed(m.trail[0] ?? m.around[0] ?? "Stanton") ?? SYSTEMS[0]),
    scale = $derived((W - 92) / 500),
    at = (p: { x: number; y: number }) => ({ x: cx + (p.x - 250) * scale, y: T + 132 + (p.y - 112) * scale * 1.72 });
  const spot = (one: string | null, trail?: readonly string[]) => {
    const s = trail?.length ? locate(trail) : one ? locate([system.name, one]) : null;
    if (!s) return null;
    const body = system.bodies.find((b) => s.key.split("/")[0] === b.name);
    if (body) return at(bodyPoint(body));
    const gate = system.gates.find((g) => g.name === s.key);
    return gate ? at(gatePoint(gate)) : null;
  };
  const me = $derived(m.trail.length > 1 ? spot(null, m.trail) : null),
    goal = $derived(spot(m.goal ?? m.to)),
    gearWord = $derived(
      ({ deployed: "DOWN", retracted: "UP", deploying: "MOVING", retracting: "MOVING", absent: "NONE", unknown: "--" } as Record<string, string>)[m.gear]
    );
  const reach = $derived([20, 50, 100, 200, 500, 1000, 5000, 20000, 100000].find((v) => (m.ground ?? 0) <= v * 0.94) ?? 1e6);
  const cls = $derived(m.cls);
  $effect.pre(() => {
    void cls;
    got = null;
  });
  // Drawn flat: its model may come later.
  $effect(() => (got === false && cls ? whenShaped(cls, untrack(() => m.down), () => (got = null)) : undefined));
  // Where the ship stands on this page, and how it is seen.
  const defR = $derived(Math.min((R - L) / 2 - 58, (B - T - 156) / 2 - 10, 170)),
    defY = $derived(T + defR + 40),
    fuelH = $derived(B - T - 200),
    landY = $derived(B - 108),
    landX = $derived((R - L) / 2 - 70),
    landUp = $derived((m.ground === null ? 1 : Math.min(1, m.ground / reach)) * (landY - T - 190));
  const colour = (s: State) => (s === "ok" ? hue.sel : s === "off" ? hue.n : hue[s]),
    hue = $derived(Object.fromEntries(vars.split(";").map((v) => v.split(":").map((x) => x.trim().replace(/^--/, "")))) as Record<string, string>);
  const place = $derived(
    page === "DEF"
      ? {
          x: cx - defR * 1.22,
          y: defY - defR * 1.0,
          w: defR * 2.44,
          h: defR * 2.0,
          yaw: 0,
          pitch: 34,
          zoom: 0.86,
          foot: false,
          sides: m.sides.map((s) => (s.level === null ? null : `${colour(level(s.level))}:${(s.level / 100).toFixed(2)}`))
        }
      : page === "FUEL"
        ? {
            x: L + 20,
            y: T + 46,
            w: R - L - 40,
            h: fuelH + 26,
            yaw: -32,
            pitch: 30,
            zoom: Math.min(1.12, ((R - L - 60) / (fuelH + 26)) * 0.92),
            foot: false,
            sides: null
          }
        : page === "LDG"
          ? { x: cx - landX, y: landY - landUp - landX, w: landX * 2, h: landX * 2, yaw: -34, pitch: 12, zoom: 0.8, foot: true, sides: null }
          : null
  );
</script>

{#snippet t(x: number, y: number, size: number, text: string, as: "start" | "middle" | "end" = "start", color = "var(--v)")}<text
    {x}
    {y}
    font-size={z(size)}
    text-anchor={as}
    fill={color}>{text}</text
  >{/snippet}
{#snippet lab(x: number, y: number, text: string, as: "start" | "middle" | "end" = "start")}<text class="lab" {x} {y} text-anchor={as}>{text}</text>{/snippet}
{#snippet panel(x: number, y: number, w: number, h: number, where = "br", c = 10)}<path
    d={cut(x, y, w, h, c, where)}
    fill={`url(#${id}p)`}
    stroke="var(--n)"
  />{/snippet}
{#snippet value(x: number, y: number, w: number, title: string, text: string, state: State = "ok", right = false)}<text
    class="lab"
    x={right ? x + w : x}
    {y}
    text-anchor={right ? "end" : "start"}>{title}</text
  ><path
    d={right ? cut(x, y + 7, w, 32, 11, "bl") : cut(x, y + 7, w, 32, 11, "br")}
    fill="color-mix(in srgb, var(--bar) 34%, transparent)"
    stroke="var(--sel)"
    stroke-width="1.3"
  />{@render t(right ? x + w - 9 : x + 9, y + 30 + more * 5, fit(text, 19, w - 16), text, right ? "end" : "start", paint(state))}{/snippet}
{#snippet bars(x: number, y: number, h: number, v: number | null, state: State, right = false)}{@const n = Math.floor(
    h / 7
  )}{#each Array(n) as _, i (i)}{@const on = (n - i - 0.5) / n <= (v ?? 0) / 100}<rect
      {x}
      y={y + i * 7}
      width="13"
      height="4.4"
      fill={on ? (state === "ok" ? "var(--sel)" : `var(--${state})`) : "var(--n)"}
      opacity={on ? 1 : 0.7}
    />{/each}{#each [0, 25, 50, 75, 100] as p (p)}<path
      d={`M${right ? x - 4 : x + 17} ${f(y + (n * 7 - 3) * (1 - p / 100))}h${right ? -6 : 6}`}
      stroke="var(--l)"
    />{/each}{/snippet}
{#snippet chip(x: number, y: number, w: number, text: string, on: boolean, state: State = "ok")}<path
    d={cut(x, y, w, 24, 6, "tlbr")}
    fill={on ? (state === "ok" ? "color-mix(in srgb, var(--sel) 26%, transparent)" : `var(--${state})`) : "transparent"}
    stroke={on ? (state === "ok" ? "var(--sel)" : `var(--${state})`) : "var(--n)"}
  /><text class="chip" x={x + w / 2} y={y + 16.5 + more * 4} font-size={small(text, w - 8)} text-anchor="middle" fill={on ? (state === "ok" ? "var(--v)" : "#140a00") : "var(--l)"}>{text}</text
  >{/snippet}

<div class="sc" class:bare style={more ? `--more:${$textScale}` : ""} bind:clientWidth={bw} bind:clientHeight={bh}>
  {#if !bare}
    <svg class="lit" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={`M0 34L26 6H${W - 26}L${W} 34V${H - 16}L${W - 14} ${H}H14L0 ${H - 16}Z`} fill={`url(#${id}b)`} stroke="var(--rim)" /><path
        d={`M4 31L27 7H${W - 27}L${W - 4} 31`}
        fill="none"
        stroke={`url(#${id}top)`}
        stroke-width="2.6"
        class="glow"
      />
      {#each [[X0 - 12, Y0 + 14, 0], [X1 + 12, Y0 + 14, 1], [X0 - 12, Y1 - 6, 2], [X1 + 12, Y1 - 6, 3]] as [x, y, q] (q)}{#each [0, 1, 2, 3, 4] as i (i)}<circle
            cx={x}
            cy={y + (q < 2 ? i : -i) * 5}
            r="1.1"
            fill="var(--sel)"
            opacity={0.75 - i * 0.12}
          />{/each}{/each}
    </svg>
  {/if}
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Screen, ${name}`}>
    <defs>
      <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:color-mix(in srgb, var(--rim) 80%, #000)" /><stop offset=".05" style="stop-color:var(--frame)" /><stop offset="1" style="stop-color:color-mix(in srgb, var(--frame) 60%, #000)" /></linearGradient
      ><radialGradient id={`${id}g`} cx=".5" cy=".42" r=".8"
        ><stop offset="0" style="stop-color:var(--glass2)" /><stop offset=".55" style="stop-color:var(--glass)" /><stop
          offset="1"
          style="stop-color:var(--deep)"
        /></radialGradient
      >
      <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:var(--bar);stop-opacity:.36" /><stop offset="1" style="stop-color:var(--bar);stop-opacity:.08" /></linearGradient
      ><linearGradient id={`${id}top`}
        ><stop offset="0" style="stop-color:var(--sel);stop-opacity:.15" /><stop offset=".2" style="stop-color:var(--sel)" /><stop
          offset=".62"
          style="stop-color:var(--sel);stop-opacity:.45"
        /><stop offset=".64" style="stop-color:var(--v)" /><stop offset=".84" style="stop-color:var(--v)" /><stop
          offset=".86"
          style="stop-color:var(--sel);stop-opacity:.45"
        /><stop offset="1" style="stop-color:var(--sel);stop-opacity:.15" /></linearGradient
      >
      <pattern id={`${id}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-55)"
        ><path d="M0 0V6" style="stroke:var(--sel);stroke-width:1.6;opacity:.5" /></pattern
      ><pattern id={`${id}s`} width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 .5H3" stroke="#000" stroke-opacity=".17" /></pattern></defs
    >
    <path d={cut(X0, Y0, X1 - X0, Y1 - Y0, 12, "tltrblbr")} fill={`url(#${id}g)`} stroke="#000" stroke-width="2" />

    {#if !bare}
      {#each PAGES as [p, long], i (p)}<g
          class="tab"
          class:on={p === page}
          role="button"
          tabindex="0"
          aria-label={long}
          aria-pressed={p === page}
          {...act(() => onpage(p))}
          ><title>{long}</title><rect class="hit" x={X0 + i * tab} y={Y0 - 20} width={tab} height="66" /><rect
            x={X0 + i * tab}
            y={Y0}
            width={tab}
            height="32"
          /><path class="i" transform={`translate(${X0 + (i + 0.5) * tab - 9} ${Y0 + 7}) scale(.75)`} d={ICONS[p]} />{#if p === page}<path
              d={`M${X0 + i * tab + 8} ${Y0 + 32}h${tab - 16}`}
              stroke="var(--sel)"
              stroke-width="2.4"
            />{/if}</g
        >{/each}<path d={`M${X0} ${Y0 + 32.5}H${X1}`} stroke="var(--n)" />
    {/if}

    {#if page === "DEF"}
      {@const pw = 90}{@const r = defR}{@const cy = defY}
      {@render t(cx, T + 10, fit(m.group, 17, 2 * (cx - L + 6 - pw) - 22), m.group, "middle")}
      {#if got === false}<circle {cx} {cy} r={r + 4} fill="var(--deep)" opacity=".55" />{#each m.sides as s, q (s.name)}{@const st = level(
            s.level
          )}{@const mid = q * 90}{@const c = st === "ok" ? "var(--sel)" : st === "off" ? "var(--n)" : `var(--${st})`}<g class:blink={st === "bad"}
            ><path d={wedge(r, r * 0.6, mid - 40, mid + 40, cx, cy)} fill={c} opacity={0.05 + ((s.level ?? 0) / 100) * 0.2} /><path
              d={arc(r, mid - (40 * (s.level ?? 0)) / 100, mid + (40 * (s.level ?? 0)) / 100, cx, cy)}
              fill="none"
              stroke={st === "ok" ? "var(--v)" : c}
              stroke-width="3"
            /></g
          >{/each}{#if art}<image class="ship" href={art} x={cx - r * 0.86} y={cy - r * 0.86} width={r * 1.72} height={r * 1.72} />{/if}
      {:else}<ellipse
          {cx}
          cy={cy + r * 0.3}
          rx={r * 1.02}
          ry={r * 0.57}
          fill="var(--sel)"
          fill-opacity=".05"
          stroke="var(--sel)"
          stroke-opacity=".28"
          stroke-dasharray="2 5"
        />{/if}
      {#each [[cx, cy - r * 0.9, "middle"], [cx + r * 1.13, cy + r * 0.62, "end"], [cx, cy + r * 1.07, "middle"], [cx - r * 1.13, cy + r * 0.62, "start"]] as [x, y, as], q (q)}{@const s =
          m.sides[q]}{@const st = level(s?.level ?? null)}<g class:blink={st === "bad"}
          ><text class="halo" {x} {y} font-size={z(17)} text-anchor={as as "end"} fill={paint(st)}>{m.whole(s?.level ?? null)} %</text></g
        >{/each}
      {@render panel(L - 6, T - 6, pw, 150, "br", 26)}{@render lab(L + 4, T + 12, "HULL")}<rect
        x={L + 4}
        y={T + 21}
        width={pw - 22}
        height="6"
        fill="var(--n)"
      /><rect
        x={L + 4}
        y={T + 21}
        width={((pw - 22) * (m.hull ?? 0)) / 100}
        height="6"
        fill={level(m.hull) === "ok" ? "var(--ok)" : paint(level(m.hull))}
      />{@render t(L + 4, T + 52, 22, `${m.whole(m.hull)}%`, "start", paint(level(m.hull)))}<path
        d={`M${L + 4} ${T + 68}h34`}
        stroke="var(--sel)"
        stroke-width="1.6"
      />{@render t(L + 4, T + 90, 14, "GIMBAL", "start", m.gimbal ? "var(--v)" : "var(--n2)")}{@render t(
        L + 4,
        T + 113,
        fit(m.sights[0].short.slice(0, 9), 14, pw - 10),
        m.sights[0].short.slice(0, 9),
        "start",
        m.sights[0].on ? "var(--v)" : "var(--n2)"
      )}
      {@render panel(R - pw + 6, T - 6, pw, 150, "bl", 26)}{@render lab(R - 4, T + 12, "DECOY", "end")}{@render t(
        R - 4,
        T + 40,
        22,
        String(m.decoy ?? "--"),
        "end",
        (m.decoy ?? 99) < 5 ? "var(--warn)" : "var(--v)"
      )}<path d={`M${R - 38} ${T + 56}h34`} stroke="var(--sel)" stroke-width="1.6" />{@render lab(R - 4, T + 78, "NOISE", "end")}{@render t(
        R - 4,
        T + 104,
        22,
        String(m.noise ?? "--"),
        "end",
        (m.noise ?? 99) < 2 ? "var(--warn)" : "var(--v)"
      )}
      {@const gy = Math.max(cy + r + 30, B - 122)}{@const gw = (R - L + 8) / 3}
      {#each m.guns.slice(0, 6) as g, i (g.index)}{@const x = L - 4 + (i % 3) * gw}{@const y = gy + 20 + Math.floor(i / 3) * 34}<circle
          cx={x + 11}
          cy={y - 5}
          r="6.5"
          fill="none"
          stroke={g.used ? "var(--v)" : "var(--n2)"}
          stroke-width="1.4"
        /><path d={`M${x + 11} ${y - 16}V${y + 6}`} stroke={g.used ? "var(--v)" : "var(--n2)"} stroke-width="1.4" />{@render t(
          x + 25,
          y,
          fit(`${g.size || "GUN"} ${g.word}`, 14, gw - 42),
          `${g.size || "GUN"} ${g.word}`,
          "start",
          g.used ? paint(g.state) : "var(--n2)"
        )}<path d={`M${x} ${y + 9.5}h${gw - 14}`} stroke={g.used ? (g.state === "ok" ? "var(--sel)" : paint(g.state)) : "var(--n)"} stroke-width="1.6" />{/each}
      {#each [["MISL", "MISSILE"], ["HIT", "UNDER FIRE"], ["PROX", "TOO CLOSE"]] as [code, word], i (code)}{@const lamp = m.lamp(code)}{@const hot =
          lamp.state === "bad" || lamp.state === "warn"}<g class:blink={lamp.flash}
          ><path
            d={cut(L - 4 + i * gw, B - 34, gw - 8, 34, 9, i === 0 ? "bl" : i === 2 ? "br" : "")}
            fill={hot ? `var(--${lamp.state})` : "transparent"}
            stroke={hot ? "none" : "var(--n)"}
          />{@render t(L - 4 + i * gw + (gw - 8) / 2, B - 12 + more * 5, fit(word, 13.5, gw - 18), word, "middle", hot ? "#160500" : "var(--n2)")}</g
        >{/each}
    {:else if page === "WPN"}
      <path d={cut(L - 4, T - 6, R - L + 8, 44, 14, "br")} fill={`url(#${id}h)`} opacity=".55" /><path
        d={cut(L - 4, T - 6, R - L + 8, 44, 14, "br")}
        fill="color-mix(in srgb, var(--bar) 55%, transparent)"
        stroke="var(--sel)"
      />{@render t(L + 10, T + 22, fit(m.group, 19, R - L - 34 - wide(`${m.ready} / ${m.used} READY`, 17)), m.group)}{@render t(
        R - 14,
        T + 22,
        17,
        `${m.ready} / ${m.used} READY`,
        "end",
        m.ready < m.used ? "var(--warn)" : "var(--v)"
      )}
      {@const rh = Math.min(44, (B - T - 196) / Math.max(4, Math.min(8, m.guns.length)))}{@const y0 = T + 66}{@render lab(L, y0, "GUN")}{@render lab(
        R - 118,
        y0,
        "SIZE",
        "end"
      )}{@render lab(R - 4, y0, "STATE", "end")}
      {#each m.guns.slice(0, 8) as g, i (g.index)}{@const y = y0 + 8 + i * rh}<path
          d={cut(L - 4, y, R - L + 8, rh - 5, 7, "br")}
          fill={g.used ? `url(#${id}p)` : "transparent"}
          stroke="var(--n)"
        /><rect x={L - 4} {y} width="4" height={rh - 5} fill={g.used ? (g.state === "ok" ? "var(--sel)" : paint(g.state)) : "var(--n)"} />{@render t(
          L + 9,
          y + rh / 2 + 3,
          15,
          String(g.n),
          "start",
          "var(--l)"
        )}{@const label = whole(g.label.replace(/^\S+-\d+\w*\s/, ""), 26)}{@render t(L + 30, y + rh / 2 + 3, (15.5 * fitted(z(15.5), widthAtOne(label), R - L - 188)) / z(15.5), label, "start", g.used ? "var(--v)" : "var(--n2)")}{@render t(
          R - 118,
          y + rh / 2 + 3,
          15,
          g.size || "--",
          "end",
          g.used ? "var(--v)" : "var(--n2)"
        )}{@render t(
          R - 6,
          y + rh / 2 + 3,
          15,
          g.word === "RDY" ? "READY" : g.word,
          "end",
          g.used ? (g.state === "ok" ? "var(--ok)" : paint(g.state)) : "var(--n2)"
        )}{/each}
      {@const y1 = B - 104}{@const w2 = (R - L - 6) / 2}{@render value(
        L - 4,
        y1,
        w2,
        "DECOY",
        String(m.decoy ?? "--"),
        (m.decoy ?? 99) < 5 ? "warn" : "ok"
      )}{@render value(R + 4 - w2, y1, w2, "NOISE", String(m.noise ?? "--"), (m.noise ?? 99) < 2 ? "warn" : "ok", true)}
      {#each Array(Math.min(48, m.decoy ?? 0)) as _, i (i)}<rect
          x={L + 46 + more * 56 + (i % 24) * ((w2 - 60 - more * 56) / 24)}
          y={y1 + 14 + Math.floor(i / 24) * 10}
          width="2.6"
          height="7"
          fill="var(--sel)"
        />{/each}{#each Array(Math.min(24, m.noise ?? 0)) as _, i (i)}<rect
          x={R + 14 - w2 + i * (9 - more * 8)}
          y={y1 + 18}
          width="5"
          height="10"
          fill="var(--sel)"
        />{/each}
      {#each [["GIMBAL", m.gimbal], ["PRECISION", m.sights[0].on], ["STAGGER", m.sights[1].on], ["LAG PIP", m.sights[2].on], ["FADE", m.sights[4].on]] as [a, on], i (a)}{@const w =
          (R - L + 8) / 5}{@render chip(L - 4 + i * w, B - 40, w - 5, a as string, on as boolean)}{/each}
    {:else if page === "FUEL"}
      {@const w = 128}{@const by = T + 62}{@const bh2 = B - T - 200}{@const s = Math.min(R - L - 84, bh2 + 60)}
      {@render value(L - 4, T + 2, w, "HYDROGEN", `${m.whole(m.hyd)} %`, level(m.hyd, 30, 15))}{@render value(
        R + 4 - w,
        T + 2,
        w,
        "QUANTUM FUEL",
        `${m.whole(m.qt)} %`,
        level(m.qt, 30, 15),
        true
      )}
      {@render bars(L - 4, by, bh2, m.hyd, level(m.hyd, 30, 15))}{@render bars(R - 9, by, bh2, m.qt, level(m.qt, 30, 15), true)}
      {#if art && got === false}<image class="ship" href={art} x={cx - s / 2} y={by + bh2 / 2 - s / 2 - 8} width={s} height={s} />{/if}
      {@render value(L - 4, B - 118, w + 24, "TIME LEFT", m.hydText)}{@render value(R + 4 - w - 24, B - 118, w + 24, "RANGE", m.range, "ok", true)}
      {@render lab(L - 4, B - 58, m.boosting ? "BOOST · ON" : "BOOST")}{@render t(
        R + 4,
        B - 56,
        15,
        `${m.whole(m.boost)} %`,
        "end",
        paint(level(m.boost, 25, 8))
      )}{#each Array(40) as _, i (i)}{@const cw = (R - L + 8) / 40}<rect
          x={L - 4 + i * cw}
          y={B - 49}
          width={cw - 2.4}
          height="11"
          fill={(i + 0.5) / 40 <= m.boost / 100 ? (i < 6 ? "var(--warn)" : "var(--sel)") : "var(--n)"}
        />{/each}
      {@const to = m.to ? `TO ${m.to.toUpperCase()}` : "NO ROUTE SET"}{@const far = m.far ? `${m.far}${m.eta ? " · " + m.eta : ""}` : ""}{@render t(
        L - 4,
        B - 4,
        fit(to, 15, R - L - 4 - wide(far, 15)),
        to,
        "start",
        m.to ? "var(--v)" : "var(--l)"
      )}{@render t(R + 4, B - 4, 15, far, "end")}
    {:else if page === "FLT"}
      {@const r = Math.min(122, (R - L) / 2 - 100)}{@const cy = T + r + 26}{@const part = Math.min(1, m.speed / m.top)}{@const limit =
        m.scm && m.mode === "SCM" ? Math.min(1, m.scm / m.top) : null}
      <circle {cx} {cy} r={r + 14} fill="var(--deep)" opacity=".5" />{#each Array(55) as _, i (i)}{@const a = -135 + i * 5}{@const [x1, y1] = pol(
          r + 5,
          a,
          cx,
          cy
        )}{@const [x2, y2] = pol(r - (i % 9 ? 5 : 12), a, cx, cy)}<path
          d={`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`}
          stroke={i / 54 <= part ? "var(--v)" : i / 54 > 0.9 ? "var(--bad)" : "var(--n)"}
          stroke-width={i % 9 ? 2.6 : 3.4}
        />{/each}
      {#if limit !== null}{@const [x1, y1] = pol(r + 9, -135 + limit * 270, cx, cy)}{@const [x2, y2] = pol(r + 20, -140 + limit * 270, cx, cy)}{@const [
          x3,
          y3
        ] = pol(r + 20, -130 + limit * 270, cx, cy)}<path d={`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}Z`} fill="var(--warn)" />{@const [lx, ly] =
          pol(r + 34, -135 + limit * 270, cx, cy)}{@render t(lx, ly + 3, 12.5, String(m.scm), "middle", "var(--warn)")}{/if}
      {@render t(cx, cy + 14, 52, m.speedText, "middle")}{@render lab(cx, cy + 34, "M/S", "middle")}{@render chip(
        cx - 32,
        cy - 62,
        64,
        m.mode,
        true
      )}{@render lab(cx, cy + r + 1, `MAX ${m.top}`, "middle")}
      {@const vy = cy + r + 40}{@const w = (R - L + 8 - 16) / 3}{@render value(L - 4, vy, w, "HEADING", `${m.headingText}°`)}{@render value(
        cx - w / 2,
        vy,
        w,
        "GROUND",
        m.ground === null ? "--" : `${m.whole(m.ground)} M`
      )}{@render value(
        R + 4 - w,
        vy,
        w,
        "ALTITUDE",
        m.altitude === null ? "--" : m.altitude > 99999 ? `${Math.round(m.altitude / 1000)} KM` : `${m.whole(m.altitude)} M`,
        "ok",
        true
      )}
      {@render lab(L - 4, T + 6, "G-FORCE")}{@render t(
        L - 4,
        T + 34,
        24,
        m.g.toFixed(1),
        "start",
        paint(level(100 - (100 * m.g) / m.gMax, 30, 12))
      )}{@render lab(L - 4, T + 52, `MAX ${m.gMax.toFixed(0)}`)}{@render lab(R + 4, T + 6, "VERTICAL", "end")}{@render t(
        R + 4,
        T + 34,
        24,
        `${m.vertical > 0 ? "+" : ""}${m.vertical.toFixed(1)}`,
        "end",
        m.vertical < -15 ? "var(--bad)" : "var(--v)"
      )}{@render lab(R + 4, T + 52, "M/S", "end")}
      {@const ay = vy + 54}{@const aw =
        (R - L + 8) / 2}{#each [...m.aids, ["LTS", "LIGHTS", m.lights] as [string, string, boolean]] as [code, label, on], i (code)}{@const x =
          L - 4 + (i % 2) * aw}{@const step = Math.min(34, (B - ay + 4) / 4)}{@const bh3 = Math.min(26, step - 3)}{@const y =
          ay + Math.floor(i / 2) * step}<path d={cut(x, y, aw - 7, bh3, 7, "br")} fill={on ? `url(#${id}p)` : "transparent"} stroke="var(--n)" /><rect
          x={x + 7}
          y={y + bh3 / 2 - 6}
          width="12"
          height="12"
          fill={on ? "var(--ok)" : "transparent"}
          stroke={on ? "var(--ok)" : "var(--n2)"}
        />{@render t(x + 29, y + bh3 / 2 + 5 + more * 4, fit(label, 14, aw - 54 - wide("OFF", 13)), label, "start", on ? "var(--v)" : "var(--n2)")}{@render t(
          x + aw - 17,
          y + bh3 / 2 + 5 + more * 4,
          13,
          on ? "ON" : "OFF",
          "end",
          on ? "var(--ok)" : "var(--n2)"
        )}{/each}
    {:else if page === "SYS"}
      {@const w = (R - L + 8) / 5}{@const h = 84}{#each m.lamps as l, i (l.code)}{@const x = L - 4 + (i % 5) * w}{@const y =
          T - 4 + Math.floor(i / 5) * h}{@const hot = l.state === "bad" || l.state === "warn"}<g class:blink={l.flash}
          ><path d={cut(x, y, w - 6, h - 7, 10, "tlbr")} fill={hot ? `var(--${l.state})` : `url(#${id}p)`} stroke={hot ? "none" : "var(--n)"} /><g
            class="sys"
            transform={`translate(${x + (w - 6) / 2 - 14} ${y + 9})`}
            style={`color:${hot ? "#160500" : l.state === "off" ? "var(--n2)" : "var(--sel)"}`}
            ><svg width="28" height="28"><SystemIcon code={l.code} /></svg></g
          ><text class="chip" x={x + (w - 6) / 2} y={y + 52} font-size={small(l.label, w - 12)} text-anchor="middle" fill={hot ? "#160500" : "var(--v)"}>{l.label.replace(".", "")}</text><text
            class="lab"
            x={x + (w - 6) / 2}
            y={y + 68}
            text-anchor="middle"
            style={hot ? "fill:#160500" : ""}
            >{l.state === "bad"
              ? "FAILURE"
              : l.state === "warn"
                ? "CAUTION"
                : l.state === "off"
                  ? "OFF"
                  : ["PROX", "HIT", "MISL"].includes(l.code)
                    ? "CLEAR"
                    : "GOOD"}</text
          ></g
        >{/each}
      {@const y0 = T + 2 * h + 14}{@render t(L - 4, y0 + 8, 15, "POWER")}<path d={`M${L + 62 + more * 56} ${y0 + 3}H${R + 4}`} stroke="var(--n)" />{@const rh = Math.min(
        34,
        (B - y0 - 72) / 5
      )}{@const aw = (R - L + 8) / 2}
      {#each m.power as p, i (p.short)}{@const x = L - 4 + (i % 2) * aw}{@const y = y0 + 20 + Math.floor(i / 2) * rh}{@render t(
          x + 4,
          y + 17 + more * 4,
          fit(p.label, 14, aw - 64),
          p.label,
          "start",
          p.on ? "var(--v)" : "var(--l)"
        )}<rect
          x={x + aw - 54}
          y={y + 5}
          width="38"
          height="15"
          fill={p.on ? "color-mix(in srgb, var(--ok) 26%, transparent)" : "transparent"}
          stroke={p.on ? "var(--ok)" : p.on === null ? "var(--n)" : "var(--warn)"}
        /><rect x={x + aw - (p.on ? 34 : 52)} y={y + 7} width="16" height="11" fill={p.on ? "var(--ok)" : p.on === null ? "var(--n)" : "var(--warn)"} />{/each}
      {@const w4 =
        (R - L + 8) /
        4}{#each [["GEAR", gearWord], ["DOORS", m.open ? "OPEN" : "SHUT"], ["LOCKS", m.locked ? "ON" : "OFF"], ["LIGHTS", m.lights ? "ON" : "OFF"]] as [a, b], i (a)}{@render panel(
          L - 4 + i * w4,
          B - 42,
          w4 - 6,
          42,
          "br",
          9
        )}{@render lab(L + 4 + i * w4, B - 27, a)}{@render t(L + 4 + i * w4, B - 9 + more * 6, fit(b, 15, w4 - 18), b)}{/each}
    {:else if page === "NAV"}
      {#each system.bodies as b (b.name)}{@const o = orbitShape(b.orbit)}{@const c = at({ x: o.cx, y: o.cy })}<ellipse
          cx={c.x}
          cy={c.y}
          rx={o.rx * scale}
          ry={o.ry * scale * 1.72}
          fill="none"
          stroke="var(--sel)"
          stroke-opacity=".3"
          stroke-width="1.2"
        />{/each}
      {@const star = at({ x: 250, y: 112 })}<circle cx={star.x} cy={star.y} r="26" fill="var(--sel)" opacity=".12" /><circle
        cx={star.x}
        cy={star.y}
        r="8"
        fill="var(--v)"
      /><path d={`M${star.x - 20} ${star.y}h40M${star.x} ${star.y - 20}v40`} stroke="var(--v)" stroke-opacity=".6" />
      {#each system.gates as g (g.name)}{@const p = at(gatePoint(g))}<path
          d={`M${p.x} ${p.y - 6}l6 6l-6 6l-6 -6Z`}
          fill="none"
          stroke="var(--l)"
          stroke-width="1.4"
        /><text class="lab small" x={p.x} y={p.y + 19 + more * 8} text-anchor="middle">{g.name.split(" ")[0].toUpperCase()}</text>{/each}
      {#if me && goal}<path d={`M${me.x} ${me.y}L${goal.x} ${goal.y}`} stroke="var(--v)" stroke-width="1.6" stroke-dasharray="7 5" />{/if}
      {#each system.bodies as b (b.name)}{@const p = at(bodyPoint(b))}{@const br = 6 + b.radius / 3}<circle
          cx={p.x}
          cy={p.y}
          r={br}
          fill="var(--glass2)"
          stroke="var(--sel)"
          stroke-width="1.5"
        /><path d={arc(br - 3, 200, 320, p.x, p.y)} stroke="var(--sel)" stroke-opacity=".55" fill="none" /><text
          class="halo"
          x={p.x}
          y={p.y + br + (goal && Math.abs(goal.x - p.x) < 1 ? 30 : 16) + more * 8}
          font-size={z(13)}
          text-anchor="middle"
          fill="var(--v)">{b.name.toUpperCase()}</text
        >{/each}
      {#if goal}<path
          d={`M${goal.x - 22} ${goal.y - 12}v-10h10M${goal.x + 22} ${goal.y - 12}v-10h-10M${goal.x - 22} ${goal.y + 12}v10h10M${goal.x + 22} ${goal.y + 12}v10h-10`}
          fill="none"
          stroke="var(--v)"
          stroke-width="2"
        />{/if}
      {#if me}<path d={`M${me.x + 17} ${me.y}l12 -7v14Z`} fill="var(--warn)" />{@render t(me.x + 34, me.y + 5, 13, "YOU", "start", "var(--warn)")}{/if}
      {@const y = B - 128}{@const w = (R - L) / 2}{@render panel(L - 4, y, w, 128, "bl", 14)}{@render panel(R + 4 - w, y, w, 128, "br", 14)}{@render lab(
        L + 8,
        y + 20,
        "YOU ARE AT"
      )}{@const here = wrap((m.place ?? "--").toUpperCase(), 15, 1)[0]}{@const there = wrap((m.to ?? "None set").toUpperCase(), 15, 1)[0]}{@render t(L + 8, y + 50, fit(here, 20, w - 20), here)}{@render lab(
        L + 8,
        y + 74,
        m.around.slice(-1).join("").toUpperCase()
      )}<path d={`M${L + 8} ${y + 88}h${w - 30}`} stroke="var(--n)" />{@render lab(L + 8, y + 112, `CRIMESTAT ${m.crime ?? "--"}`)}{#if m.armistice}<text
          class="lab"
          x={L + w - 18}
          y={y + 112}
          text-anchor="end"
          style="fill:var(--ok)">ARMISTICE</text
        >{/if}
      {@render lab(R + 16 - w, y + 20, m.travel?.phase === "traveling" ? "IN QUANTUM TO" : "ROUTE")}{@render t(
        R + 16 - w,
        y + 50,
        fit(there, 20, w - 20),
        there,
        "start",
        m.to ? "var(--v)" : "var(--n2)"
      )}{#if m.eta}{@render t(R - 8, y + 114, fit(m.eta, 28, w - 30 - widthAtOne("ARRIVAL") * 13.5 * $textScale), m.eta, "end", "var(--sel)")}{/if}{#if m.far}{@render lab(R + 16 - w, y + 74, `${m.far} LEFT`)}<path
          d={`M${R + 16 - w} ${y + 88}h${w - 30}`}
          stroke="var(--n)"
        />{@render lab(R + 16 - w, y + 112, more ? "ARRIVAL" : "ARRIVAL IN")}{/if}
    {:else if page === "LDG"}
      {@const cy = landY}{@const rx = landX}{@const up = landUp}{@const flat = got === false ? 0.34 : 0.21}{@const s = rx * 1.3}
      {@render t(cx, T + 34 + more * 8, 50, m.ground === null ? "--" : m.whole(m.ground), "middle")}{@render lab(
        cx,
        T + 54 + more * 8,
        m.ground === null ? "NO GROUND BELOW" : "METRES TO THE GROUND",
        "middle"
      )}
      {#each [1, 0.72, 0.42] as q (q)}<ellipse
          {cx}
          {cy}
          rx={rx * q}
          ry={rx * q * flat}
          fill={q === 1 ? "color-mix(in srgb, var(--sel) 9%, transparent)" : "none"}
          stroke="var(--sel)"
          stroke-opacity={0.9 - q * 0.45}
          stroke-width="1.4"
        />{/each}<path d={`M${cx - rx} ${cy}h${rx * 2}M${cx} ${cy - rx * flat}v${rx * flat * 2}`} stroke="var(--sel)" stroke-opacity=".3" />
      {#if m.ground !== null}<path d={`M${cx} ${f(cy - up)}V${cy}`} stroke="var(--v)" stroke-dasharray="3 4" />{/if}<ellipse
        {cx}
        {cy}
        rx="26"
        ry="8"
        fill="var(--sel)"
        opacity=".35"
      />
      {#if art && got === false}<g transform={`translate(${cx} ${f(cy - up - 34)}) scale(1 .4)`}
          ><image class="ship" href={art} x={-s / 2} y={-s / 2} width={s} height={s} /></g
        >{/if}
      {@render lab(L - 4, T + 6, "SPEED")}{@render t(L - 4, T + 32, 24, m.speedText)}{@render lab(R + 4, T + 6, "VERTICAL", "end")}{@render t(
        R + 4,
        T + 32,
        24,
        `${m.vertical > 0 ? "+" : ""}${m.vertical.toFixed(1)}`,
        "end",
        m.vertical < -15 ? "var(--bad)" : m.vertical < -8 ? "var(--warn)" : "var(--v)"
      )}
      {@const sy = T + 74}{@const sh = cy - sy}{#each [20, 10, 0, -10, -20] as v (v)}{@const y = sy + sh / 2 - (v / 20) * (sh / 2)}<path
          d={`M${R + 4} ${f(y)}h${v % 20 ? -12 : -18}`}
          stroke="var(--l)"
        />{@render lab(R - 20, y + 4, String(Math.abs(v)), "end")}{/each}<path d={`M${R + 4} ${sy}V${cy}`} stroke="var(--n)" /><path
        d={`M${R + 2} ${f(sy + sh / 2 - (Math.max(-20, Math.min(20, m.vertical)) / 20) * (sh / 2))}l-13 -7v14Z`}
        fill="var(--v)"
      />
      {#each [1, 0.75, 0.5, 0.25, 0] as p (p)}<path d={`M${L - 4} ${f(cy - p * sh)}h${p % 0.5 ? 12 : 18}`} stroke="var(--l)" />{@render lab(
          L + 20,
          cy - p * sh + 4,
          String(Math.round(reach * p))
        )}{/each}<path d={`M${L - 4} ${sy}V${cy}`} stroke="var(--n)" />{#if m.ground !== null}<path
          d={`M${L - 2} ${f(cy - (m.ground / reach) * sh)}l13 -7v14Z`}
          fill="var(--v)"
        />{/if}
      {@const w5 =
        (R - L + 8) /
        4}{#each [["GEAR", gearWord, m.gear === "deployed"], ["DOORS", m.open ? "OPEN" : "SHUT", !m.open], ["LIGHTS", m.lights ? "ON" : "OFF", m.lights], ["VTOL", m.vtol === "deployed" ? "ON" : "OFF", m.vtol === "deployed"]] as [a, b, on], i (a)}{@const alert =
          a === "GEAR" && !on && (m.ground ?? 999) < 100}<path
          d={cut(L - 4 + i * w5, B - 48, w5 - 6, 48, 10, "br")}
          fill={alert ? "var(--warn)" : on ? `url(#${id}p)` : "transparent"}
          stroke={alert ? "none" : "var(--n)"}
        /><text class="lab" x={L + 5 + i * w5} y={B - 31} style={alert ? "fill:#160500" : ""}>{a}</text>{@render t(
          L + 5 + i * w5,
          B - 11 + more * 8,
          fit(b as string, 17, w5 - 18),
          b as string,
          "start",
          alert ? "#160500" : on ? "var(--ok)" : "var(--n2)"
        )}{/each}
    {:else if page === "MSN"}
      {#if m.mission}{@const title = wrap(m.mission.title, 30, 2)}<path
          d={cut(L - 4, T - 6, R - L + 8, 22 + title.length * 24, 14, "br")}
          fill="color-mix(in srgb, var(--bar) 45%, transparent)"
          stroke="var(--sel)"
        />{#each title as line, i (i)}{@render t(L + 10, T + 18 + i * 24, fit(line, 18, R - L - 22), line)}{/each}
        {@const y0 = T + 48 + title.length * 24}{@const lines = m.mission.steps
          .slice(0, 6)
          .flatMap((s, n) => wrap(s.text, 36, 2).map((line, i) => ({ line, first: i === 0, state: s.state, key: `${n}-${i}` })))}<path
          d={`M${L + 10} ${y0 - 6}V${y0 - 6 + lines.findLastIndex((l) => l.first) * 32}`}
          stroke="var(--n)"
          stroke-width="1.6"
        />
        {#each lines as one, i (one.key)}{@const y = y0 + i * 32}{#if one.first}<path
              d={`M${L + 10} ${y - 15}l9 9l-9 9l-9 -9Z`}
              fill={one.state === "completed" ? "var(--ok)" : "var(--glass)"}
              stroke={one.state === "completed" ? "var(--ok)" : "var(--sel)"}
              stroke-width="1.8"
            />{/if}{@render t(L + 32, y, fit(one.line, 15.5, R - L - 30), one.line, "start", one.state === "completed" ? "var(--l)" : "var(--v)")}{/each}
        {#if m.mission.also.length}{@const ya = Math.max(y0 + 196, B - 140)}{@render lab(L - 4, ya, "ALSO")}<path
            d={`M${L + 38 + more * 40} ${ya - 4}H${R + 4}`}
            stroke="var(--n)"
          />{#each m.mission.also.slice(0, 2) as one, i (i)}{@const line = wrap(one, 36, 1)[0]}{@render t(L + 32, ya + 28 + i * 27, fit(line, 15, R - L - 30), line, "start", "var(--l)")}{/each}{/if}
        {@render value(L - 4, B - 40, 200, "TIME", (m.mission.left ?? "NO LIMIT").replace(/^ENDS IN /i, ""))}{#if m.mission.others}{@render t(
            R + 4,
            B - 8,
            15,
            `+ ${m.mission.others} OTHER${m.mission.others > 1 ? "S" : ""}`,
            "end",
            "var(--l)"
          )}{/if}
      {:else}{@render t(cx, (T + B) / 2, 20, "NO MISSION", "middle", "var(--l)")}{/if}
    {:else}
      {@const r = 44}{@const gap = (R - L + 8) / 4}{#each m.vitals as [n, v], i (n)}{@const x = L - 4 + gap * (i + 0.5)}{@const y = T + 54}{@const st = level(
          v,
          35,
          15
        )}<circle cx={x} cy={y} {r} fill="var(--deep)" fill-opacity=".5" stroke="var(--n)" stroke-width="5" /><circle
          cx={x}
          cy={y}
          {r}
          fill="none"
          stroke={st === "ok" ? "var(--sel)" : paint(st)}
          stroke-width="5"
          pathLength="100"
          stroke-dasharray={`${v ?? 0} 100`}
          transform={`rotate(-90 ${x} ${y})`}
        />{@render t(x, y + 8, 23, m.whole(v), "middle", paint(st))}{@render lab(x, y + r + 22, n, "middle")}{/each}
      {@const y0 = T + 138}{@const w = (R - L) / 2}{@render panel(L - 4, y0, w, 92, "bl", 14)}{@render panel(R + 4 - w, y0, w, 92, "br", 14)}{@render lab(
        L + 8,
        y0 + 20,
        "HEART"
      )}{@render t(L + 8, y0 + 62, 38, m.whole(m.heart))}{@render lab(L + 84 + more * 32, y0 + 60, "BPM")}<path
        class="pulse"
        d={`M${L + 8} ${y0 + 78}h52l6 -10l8 18l7 -14l5 6H${L + w - 22}`}
        fill="none"
        stroke="var(--ok)"
        stroke-width="1.6"
      />{@render lab(R + 16 - w, y0 + 20, "BODY")}{@render t(R + 16 - w, y0 + 62, 38, m.body?.toFixed(1) ?? "--")}{@render lab(R + 108 - w + more * 48, y0 + 60, "°C")}
      {@const y1 = y0 + 116}{@render t(L - 4, y1 + 8, 15, "OUTSIDE")}<path
        d={`M${L + 82 + more * 72} ${y1 + 3}H${R + 4}`}
        stroke="var(--n)"
      />{#each [["TEMPERATURE", m.out === null ? "--" : `${m.out.toFixed(0)} °C`], ["PRESSURE", m.press?.toFixed(2) ?? "--"], ["GRAVITY", m.grav?.toFixed(2) ?? "--"], ["RADIATION", m.rad?.toFixed(2) ?? "--"]] as [a, b], i (a)}{@render value(
          L - 4 + (i % 2) * (w + 8),
          y1 + 34 + Math.floor(i / 2) * 62,
          w,
          a,
          b,
          "ok",
          i % 2 === 1
        )}{/each}
      <path
        d={cut(L - 4, B - 38, R - L + 8, 38, 12, "br")}
        fill={m.breathe === false ? "var(--bad)" : "color-mix(in srgb, var(--ok) 14%, transparent)"}
        stroke={m.breathe === false ? "none" : "var(--ok)"}
      />{@render t(
        cx,
        B - 13 + more * 6,
        17,
        m.breathe === undefined ? "AIR UNKNOWN" : m.breathe ? "YOU CAN BREATHE HERE" : "NO AIR: KEEP YOUR HELMET",
        "middle",
        m.breathe === false ? "#160500" : "var(--v)"
      )}
    {/if}

    {#if !bare}
      <g class="foot"
        ><path d={`M${X0} ${Y1 - 42}H${X1}V${Y1 - 12}l-12 12H${X0 + 12}l-12 -12Z`} fill="var(--bar)" fill-opacity=".85" /><path
          d={`M${X0 + 86} ${Y1 - 42}H${X1 - 86}V${Y1}H${X0 + 86}Z`}
          fill={`url(#${id}h)`}
          opacity=".32"
        />
        {#each [[X0 + 6, -1, "‹"], [X1 - 82, 1, "›"]] as [x, by, sign] (sign)}<g
            class="go"
            role="button"
            tabindex="0"
            aria-label={by === 1 ? "Next page" : "Page before"}
            {...act(() => turn(by as number))}
            ><rect class="hit" x={(x as number) - (by === 1 ? 24 : 10)} y={Y1 - 50} width="110" height="72" /><rect
              {x}
              y={Y1 - 36}
              width="76"
              height="28"
            /><path d={by === 1 ? `M${(x as number) + 34} ${Y1 - 29}l8 7l-8 7` : `M${(x as number) + 42} ${Y1 - 29}l-8 7l8 7`} /></g
          >{/each}{#if auto}<path d={`M${X0 + 94} ${Y1 - 36}h52v28h-52Z`} fill="var(--sel)" /><text
            x={X0 + 120}
            y={Y1 - 16.5}
            font-size={Math.min(z(15), 17)}
            text-anchor="middle"
            fill="#021016">AUTO</text
          >{/if}<text class="name" x={auto ? cx + 28 + more * 16 : cx} y={Y1 - 15 + more * 6} text-anchor="middle">{name}</text></g
      >
    {/if}
    <path d={cut(X0, Y0, X1 - X0, Y1 - Y0, 12, "tltrblbr")} fill={`url(#${id}s)`} pointer-events="none" />
  </svg>{#if place && got !== false}{#key page}<div
        class="ship3d"
        style={`left:${f(place.x * k)}px;top:${f(place.y * k)}px;width:${f(place.w * k)}px;height:${f(place.h * k)}px`}
      >
        <Holo
          name={m.cls}
          down={m.down}
          tint={level(m.hull) === "bad" ? hue.bad : tint}
          skin={level(m.hull) === "bad" ? hue.bad : hue.sel}
          yaw={place.yaw}
          pitch={place.pitch}
          zoom={place.zoom}
          foot={place.foot}
          sides={place.sides}
          bind:got
        />
      </div>{/key}{/if}
</div>

<style>
  .sc {
    position: relative;
  }
  .ship3d {
    position: absolute;
  }
  .bare .lab {
    font-size: calc(13.5px * (0.4 + 0.6 * var(--more, 1)));
  }
  .bare .ship3d {
    pointer-events: none;
  }
  svg .hit.hit.hit {
    fill: transparent;
    stroke: none;
  }
  .sc {
    width: 100%;
    height: 100%;
    --n2: color-mix(in srgb, var(--l) 74%, var(--glass));
  }
  .sc > svg {
    display: block;
    width: 100%;
    height: 100%;
    font-family: Electrolize, Rajdhani, sans-serif;
  }
  text {
    letter-spacing: 0.02em;
  }
  .lab {
    fill: var(--l);
    font-size: calc(12px * var(--more, 1));
    letter-spacing: 0.06em;
  }
  .small {
    font-size: calc(10.5px * var(--more, 1));
  }
  .chip {
    letter-spacing: 0.02em;
  }
  /* What shines and does not move, on a layer of its own: a halo in the same drawing is painted again at each message. */
  .lit {
    position: absolute;
    inset: 0;
    will-change: transform;
  }
  .lit + svg {
    position: relative;
  }
  .glow {
    filter: drop-shadow(0 0 5px color-mix(in srgb, var(--sel) 80%, transparent));
  }
  /* On a phone or a tablet that does not keep up: pace.ts. */
  :global(html.lighter) .glow {
    filter: none;
  }
  .halo {
    paint-order: stroke;
    stroke: var(--deep);
    stroke-width: 4px;
    stroke-opacity: 0.85;
    stroke-linejoin: round;
  }
  .tab {
    cursor: pointer;
    outline: none;
  }
  .tab rect {
    fill: transparent;
  }
  .tab .i {
    fill: none;
    stroke: var(--l);
    stroke-width: 1.9;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .tab.on rect {
    fill: color-mix(in srgb, var(--sel) 20%, transparent);
  }
  .tab.on .i {
    stroke: var(--v);
  }
  .tab:hover rect,
  .tab:focus-visible rect {
    fill: color-mix(in srgb, var(--sel) 30%, transparent);
  }
  .go {
    cursor: pointer;
    outline: none;
  }
  .go rect {
    fill: color-mix(in srgb, var(--sel) 20%, transparent);
    stroke: color-mix(in srgb, var(--sel) 60%, transparent);
  }
  .go path {
    fill: none;
    stroke: var(--v);
    stroke-width: 2.2;
  }
  .go:hover rect,
  .go:focus-visible rect {
    fill: color-mix(in srgb, var(--sel) 45%, transparent);
  }
  .name {
    fill: var(--v);
    font-size: calc(18px * var(--more, 1));
    letter-spacing: 0.05em;
  }
  .sys :global(svg) {
    width: 28px;
    height: 28px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .sys :global(.dot) {
    fill: currentColor;
  }
  .blink {
    animation: blink 0.8s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.4;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .blink {
      animation: none;
    }
  }
</style>
