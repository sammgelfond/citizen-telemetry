<script lang="ts">
  import { untrack } from "svelte";
  import { clock } from "../dashboards/clock.svelte";
  import { shipLines } from "./lines";
  import { whenShaped } from "../ships3d/holo";
  import Holo from "../ships3d/Holo.svelte";
  import { level, type Model, type State } from "./model";
  import { textScale } from "../textSize";
  import { fitted, grown, widthAtOne } from "./size";
  /** Around the screens of a Star Citizen ship. `side`: which half of the alerts, or which gauge. */
  let {
    m,
    kind,
    tint,
    skin,
    lone = false,
    side = "left"
  }: {
    m: Model;
    tint: string;
    skin: string;
    /** The height is written elsewhere. */ lone?: boolean;
    kind: "lamps" | "gauge" | "tape" | "disc" | "core" | "keys";
    side?: string;
  } = $props();
  let bw = $state(0),
    bh = $state(0);
  const BASE: Record<string, [number, number]> = { lamps: [62, 300], gauge: [500, 84], tape: [360, 84], disc: [350, 330], core: [350, 240], keys: [1410, 84] };
  const k = $derived(bw && bh ? Math.min(bw / BASE[kind][0], bh / BASE[kind][1]) : 1),
    W = $derived(bw / k || BASE[kind][0]),
    H = $derived(bh / k || BASE[kind][1]);
  // TEXT SIZE: the letters grow in the same drawing. `more`: 0 at NORMAL, 0.25 at LARGER.
  const more = $derived($textScale - 1),
    z = (size: number) => grown(size, $textScale),
    /** A text's size, grown as far as `room` lets it; never smaller than NORMAL draws it. */
    fit = (text: string, size: number, room: number) => Math.max(size, fitted(z(size), widthAtOne(text), room));
  // The view follows the ship a little late, as a chase camera: a turn shows on the ship first.
  let got = $state<boolean | null>(null),
    seen = $state(untrack(() => m.heading ?? 0)),
    spin = $state(0),
    tilt = $state(0),
    going = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches,
    apart = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
  const cls = $derived(m.cls);
  $effect.pre(() => {
    void cls;
    got = null;
  });
  // Drawn flat: its model may come later.
  $effect(() => (got === false && cls ? whenShaped(cls, untrack(() => m.down), () => (got = null)) : undefined));
  $effect(() => {
    if (kind !== "disc") return;
    const to = m.heading;
    if (to === null) return;
    untrack(() => {
      if (calm) {
        seen = to;
        return;
      }
      if (going || Math.abs(apart(to, seen)) < 0.1) return;
      let last = performance.now();
      const step = (now: number) => {
        const by = now - last;
        const left = apart(m.heading ?? seen, seen);
        if (by < (Math.abs(left) > 4 ? 30 : 95)) return void (going = requestAnimationFrame(step));
        last = now;
        if (Math.abs(left) < 0.08) {
          going = 0;
          return;
        }
        seen = (((seen + left * (1 - Math.exp(-by / 750))) % 360) + 360) % 360;
        going = requestAnimationFrame(step);
      };
      going = requestAnimationFrame(step);
    });
  });
  $effect(() => () => cancelAnimationFrame(going));
  const lean = $derived(Math.round(Math.max(-40, Math.min(40, apart(m.heading ?? seen, seen))) * 2) / 2),
    above = $derived(Math.max(4, Math.min(34, 24 + tilt)));
  let art = $state<string | null>(null);
  const top = $derived(m.top_view);
  $effect(() => {
    let wanted = true;
    if (kind === "disc" && got === false) void shipLines(top, "holo", tint).then((u) => wanted && (art = u));
    else untrack(() => (art = null));
    return () => (wanted = false);
  });
  const id = `c${Math.random().toString(36).slice(2, 8)}`,
    f = (v: number) => v.toFixed(1),
    cut = (x: number, y: number, w: number, h: number, c = 10) => `M${x + c} ${y}H${x + w}V${y + h - c}l${-c} ${c}H${x}V${y + c}Z`;
  const keys = $derived(side === "left" ? ["PWR", "WPN", "THR", "SHLD", "COOL"] : ["QDRV", "RADR", "PROX", "HIT", "MISL"]);
  const gauge = $derived(
    side === "left"
      ? {
          name: "SPEED",
          unit: "M/S",
          text: m.speedText,
          part: Math.min(1, m.speed / m.top),
          mark: m.mode === "SCM" && m.scm ? { at: m.scm / m.top, text: `SCM ${m.scm}` } : null,
          end: String(m.top),
          low: false
        }
      : { name: "BOOST", unit: "BOOST", text: `${Math.round(m.boost)} %`, part: m.boost / 100, mark: null, end: "100", low: true }
  );
  const gearWord = $derived(
    ({ deployed: "DOWN", retracted: "UP", deploying: "MOVING", retracting: "MOVING", absent: "NONE", unknown: "--" } as Record<string, string>)[m.gear]
  );
  const states = $derived([
    ["GEAR", gearWord, m.gear === "deployed" ? "ok" : "off"],
    ["DOORS", m.open ? "OPEN" : "SHUT", m.open ? "warn" : "off"],
    ["LOCKS", m.locked ? "LOCKED" : "OPEN", m.locked ? "ok" : "off"],
    ["LIGHTS", m.lights ? "ON" : "OFF", m.lights ? "ok" : "off"],
    ["VTOL", m.vtol === "deployed" ? "ON" : "OFF", m.vtol === "deployed" ? "ok" : "off"],
    ["COUPLED", m.aids[0][2] ? "ON" : "OFF", m.aids[0][2] ? "ok" : "warn"],
    ["CRUISE", m.aids[1][2] ? "ON" : "OFF", m.aids[1][2] ? "ok" : "off"],
    ["G-SAFE", m.aids[3][2] ? "ON" : "OFF", m.aids[3][2] ? "ok" : "warn"],
    ["AIM HELP", m.aids[4][2] ? "ON" : "OFF", m.aids[4][2] ? "ok" : "off"],
    ["LIMITER", m.aids[2][2] ? "ON" : "OFF", m.aids[2][2] ? "ok" : "off"]
  ] as [string, string, State][]);
  // The compass, lying flat in front of the pilot.
  const disc = $derived.by(() => {
    const cx = W / 2,
      cy = H - 88,
      rx = Math.min(W / 2 - 28, H * 0.47),
      ry = rx * Math.sin((above * Math.PI) / 180),
      h = seen - spin;
    const at = (r: number, d: number) => {
      const a = ((d - h - 90) * Math.PI) / 180;
      return [cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)] as const;
    };
    let small = "",
      big = "";
    const names: { x: number; y: number; t: string; near: number }[] = [];
    for (let d = 0; d < 360; d += 5) {
      const [x1, y1] = at(1, d),
        [x2, y2] = at(d % 30 ? 0.955 : 0.91, d);
      if (d % 30) small += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
      else {
        big += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
        const [x, y] = at(1.13, d);
        names.push({ x, y, t: ({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[d] ?? String(d), near: (y - cy) / ry });
      }
    }
    return { cx, cy, rx, ry, small, big, names };
  });
  /** On a phone, the compass's numbers stay large enough to read. */ const least = $derived(Math.min(19, 10 / k));
  const reach = $derived([20, 50, 100, 200, 500, 1000, 5000, 20000, 100000].find((v) => (m.ground ?? 0) <= v * 0.94) ?? 1e6),
    lift = $derived((78 + (m.ground === null ? 1 : Math.min(1, m.ground / reach)) * 30) * Math.cos((above * Math.PI) / 180));
  const marks = $derived.by(() => {
    const h = m.heading ?? 0,
      out: { d: number; offset: number; major: boolean; label: string }[] = [];
    for (let d = Math.ceil((h - 40) / 2) * 2; d <= h + 40; d += 2) {
      const r = ((d % 360) + 360) % 360;
      out.push({
        d,
        offset: d - h,
        major: d % 10 === 0,
        label: d % 10 ? "" : (({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[r] ?? String(r))
      });
    }
    return out;
  });
</script>

<div class="bits" style={more ? `--more:${$textScale}` : ""} bind:clientWidth={bw} bind:clientHeight={bh}>
  <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={kind}>
    <defs
      ><pattern id={`${id}h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"
        ><path d="M0 0V5" stroke="#000" stroke-width="2" stroke-opacity=".42" /></pattern
      ><pattern id={`${id}x`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"
        ><path d="M0 0V8" style="stroke:var(--n);stroke-width:2.4;opacity:.55" /></pattern
      ><linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:var(--bar);stop-opacity:.42" /><stop offset="1" style="stop-color:var(--bar);stop-opacity:.1" /></linearGradient
      >
      <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"
        ><stop offset="0" style="stop-color:var(--sel);stop-opacity:0" /><stop offset="1" style="stop-color:var(--sel);stop-opacity:.34" /></linearGradient
      ><radialGradient id={`${id}d`}
        ><stop offset="0" style="stop-color:var(--sel);stop-opacity:.02" /><stop offset=".72" style="stop-color:var(--sel);stop-opacity:.06" /><stop
          offset="1"
          style="stop-color:var(--sel);stop-opacity:.34"
        /></radialGradient
      ></defs
    >
    {#if kind === "lamps"}
      <path d={`M8 0H${W - 8}L${W} 10V${H - 10}L${W - 8} ${H}H8L0 ${H - 10}V10Z`} fill="var(--frame)" stroke="var(--rim)" />{@const h = Math.min(
        58,
        (H - 24) / 5
      )}{@const y0 = (H - h * 5) / 2}
      {#each keys as code, i (code)}{@const l = m.lamp(code)}{@const hot = l.state === "bad" || l.state === "warn"}<g class:blink={l.flash}
          ><title>{l.label}</title><rect
            x="7"
            y={y0 + i * h + 5}
            width={W - 14}
            height={h - 10}
            rx="7"
            fill={hot ? `var(--${l.state})` : "color-mix(in srgb, var(--rim) 25%, var(--frame))"}
            stroke={hot ? `var(--${l.state})` : l.state === "off" ? "var(--n)" : "color-mix(in srgb, var(--sel) 70%, #fff)"}
            stroke-width="1.8"
          />{#if hot}<rect x="10.5" y={y0 + i * h + 8.5} width={W - 21} height={h - 17} rx="4.5" fill="none" stroke="#160500" stroke-opacity=".55" />{/if}<text
            class="key"
            x={W / 2}
            y={y0 + (i + 0.5) * h + 5 + more * 4}
            font-size={fit(code, 15, W - 19)}
            text-anchor="middle"
            fill={hot ? "#1b1000" : l.state === "off" ? "var(--l)" : "#fff"}>{code === "QDRV" ? "QTM" : code}</text
          ></g
        >{/each}
    {:else if kind === "gauge"}
      {@const left = side === "left"}{@const x0 = left ? 18 : 112}{@const w = W - 130}{@const y = 34}
      <g
        ><path d={`M${x0 - 10} 20V62l8 8H${x0 + w + 2}l8 -8V20`} fill="none" stroke="var(--sel)" stroke-opacity=".55" stroke-width="1.6" /><path
          d={`M${x0} ${y - 7}H${x0 + w}`}
          stroke="var(--v)"
          stroke-width="2"
          stroke-dasharray="3 4.4"
          stroke-opacity=".8"
        />
        <rect x={x0} {y} width={w} height="18" fill="var(--n)" opacity=".5" />{#if gauge.low}<rect
            x={x0}
            {y}
            width={w * 0.2}
            height="18"
            fill="var(--bad)"
            opacity=".32"
          />{:else if gauge.mark}<rect x={x0 + w * gauge.mark.at} {y} width={w * (1 - gauge.mark.at)} height="18" fill="var(--warn)" opacity=".16" />{/if}<rect
          x={x0}
          {y}
          width={Math.max(1, w * Math.min(gauge.part, gauge.mark?.at ?? 1))}
          height="18"
          fill={gauge.low && gauge.part < 0.2 ? "var(--bad)" : "var(--sel)"}
        />{#if gauge.mark && gauge.part > gauge.mark.at}<rect
            x={x0 + w * gauge.mark.at}
            {y}
            width={w * (gauge.part - gauge.mark.at)}
            height="18"
            fill="var(--warn)"
          />{/if}<rect x={x0} {y} width={w} height="18" fill={`url(#${id}h)`} /><path
          d={`M${f(x0 + w * gauge.part)} ${y - 4}v26`}
          stroke="var(--v)"
          stroke-width="3"
        />
        {#if gauge.mark}<path d={`M${f(x0 + w * gauge.mark.at)} ${y + 19}l-7 11h14Z`} fill="var(--warn)" /><text
            class="lab"
            x={x0 + w * gauge.mark.at + 12}
            y={y + 31}
            style="fill:var(--warn)">{gauge.mark.text}</text
          >{/if}<text class="lab" x={x0 + w} y={y + 31} text-anchor="end">{gauge.end}</text><text class="lab" x={x0} y={y + 31}>{gauge.name}</text>
        <text x={left ? W - 6 : 94} y="46" font-size={fit(gauge.text, 30, left ? 100 : 90)} text-anchor="end" fill={gauge.low && gauge.part < 0.2 ? "var(--warn)" : "var(--v)"}>{gauge.text}</text
        ><text class="lab" x={left ? W - 6 : 94} y="64" text-anchor="end">{gauge.unit}</text></g
      >
    {:else if kind === "tape"}
      {@const mid = W / 2}{@const half = W / 2 - 20}{#each marks as one (one.d)}{@const x = mid + (one.offset / 40) * half}{@const o =
          1 - Math.abs(one.offset) / 46}<path
          d={`M${f(x)} 46v${one.major ? -12 : -5}`}
          stroke="var(--v)"
          stroke-opacity={o}
          stroke-width="1.6"
        />{#if one.label}<text x={f(x)} y="26" font-size={z(15)} text-anchor="middle" fill={/[NESW]/.test(one.label) ? "var(--sel)" : "var(--v)"} opacity={o}
            >{one.label}</text
          >{/if}{/each}
      <path d={`M${mid - 9} 60L${mid} 50L${mid + 9} 60`} fill="none" stroke="var(--v)" stroke-width="2.4" /><path
        d={`M14 ${H - 8}Q${mid} ${H - 22} ${W - 14} ${H - 8}`}
        fill="none"
        stroke="var(--sel)"
        stroke-width="2.2"
        class="glow"
      /><text class="lab" x="16" y="64">{clock.text}</text>
    {:else if kind === "disc"}
      {@const d = disc}{@const s = d.rx * 1.42}
      <path
        d={`M${d.cx - 34} ${H - 14}L${d.cx - d.rx * 0.8} ${d.cy + d.ry * 0.4}H${d.cx + d.rx * 0.8}L${d.cx + 34} ${H - 14}Z`}
        fill={`url(#${id}c)`}
      /><ellipse cx={d.cx} cy={H - 13} rx="38" ry="8" fill="var(--sel)" opacity=".5" class="glow" /><ellipse
        cx={d.cx}
        cy={H - 13}
        rx="26"
        ry="5"
        fill="#fff"
        opacity=".65"
      />
      <ellipse cx={d.cx} cy={d.cy} rx={d.rx} ry={d.ry} fill={`url(#${id}d)`} stroke="var(--sel)" stroke-width="2.4" class="glow" /><path
        d={d.small}
        stroke="var(--sel)"
        stroke-width="1.4"
      /><path d={d.big} stroke="var(--v)" stroke-width="2.2" /><ellipse
        cx={d.cx}
        cy={d.cy}
        rx={d.rx * 0.6}
        ry={d.ry * 0.6}
        fill="none"
        stroke="var(--sel)"
        stroke-opacity=".35"
        stroke-dasharray="2 5"
      /><path d={`M${d.cx - d.rx * 0.88} ${d.cy}h${d.rx * 1.76}M${d.cx} ${d.cy - d.ry * 0.88}v${d.ry * 1.76}`} stroke="var(--sel)" stroke-opacity=".22" />
      {#each d.names as n (n.t)}<text
          x={f(n.x)}
          y={f(n.y + 5)}
          font-size={Math.max(z(12 + n.near * 2), least)}
          text-anchor="middle"
          fill={/[NESW]/.test(n.t) ? "var(--sel)" : "var(--v)"}
          opacity={0.72 + n.near * 0.28}>{n.t}</text
        >{/each}
      {#if m.ground !== null}<path d={`M${d.cx} ${d.cy}V${f(d.cy - lift)}`} stroke="var(--v)" stroke-dasharray="3 4" />{/if}<ellipse
        cx={d.cx}
        cy={d.cy}
        rx="22"
        ry="7"
        fill="var(--sel)"
        opacity=".4"
      />
      {#if art && got === false}<g transform={`translate(${d.cx} ${f(d.cy - lift)}) scale(1 .44)`}
          ><image href={art} x={-s / 2} y={-s / 2} width={s} height={s} /></g
        >{/if}
      {#if !lone}<text x={W - 6} y="26" font-size={z(26)} text-anchor="end" fill="var(--v)"
          >{m.ground === null ? "--" : m.ground >= 10000 ? `${Math.round(m.ground / 1000)} KM` : `${m.whole(m.ground)} M`}</text
        ><text class="lab" x={W - 6} y="43" text-anchor="end">GROUND</text>{/if}<text x="6" y="26" font-size={z(26)} fill="var(--v)">{m.headingText}°</text><text
        class="lab"
        x="6"
        y={30 + Math.max(z(13), least)}
        style={`font-size:${Math.max(z(13), least)}px`}>HEADING</text
      >
    {:else if kind === "core"}
      {@const w3 = (W - 12) / 3}{@const spot = ((m.eta ? m.to : m.place) ?? "--").toUpperCase().slice(0, 26)}{@const over =
        !!m.eta && widthAtOne(spot) * z(22) + widthAtOne(m.eta) * z(28) > W - 38}{#each ["SCM", "NAV"] as one, i (one)}<path
          d={cut(i * (W / 2 + 3), 4, W / 2 - 3, 32, 9)}
          fill={m.mode === one ? "color-mix(in srgb, var(--sel) 30%, transparent)" : "transparent"}
          stroke={m.mode === one ? "var(--sel)" : "var(--n)"}
          stroke-width="1.5"
        /><text x={W / 4 + i * (W / 2 + 3) - (i ? 3 : 0)} y="26" font-size={z(17)} text-anchor="middle" fill={m.mode === one ? "var(--v)" : "var(--l)"}>{one}</text
        >{/each}
      <path d={cut(0, 46, W, 52, 13)} fill={m.danger ? "var(--bad)" : `url(#${id}p)`} stroke={m.danger ? "none" : "var(--n)"} class:blink={m.danger} /><text
        x="14"
        y="80"
        font-size={fit(m.moment, 22, W - 28)}
        fill={m.danger ? "#160500" : "var(--v)"}>{m.moment}</text
      >{#if (m.moment.length * 13.5 + m.ship.length * 8.4) * $textScale < W - 30}<text class="lab" x={W - 12} y="78" text-anchor="end" style={m.danger ? "fill:#160500" : ""}>{m.ship}</text>{/if}
      {#each [["G-FORCE", m.g.toFixed(1), level(100 - (100 * m.g) / m.gMax, 30, 12)], ["VERTICAL", `${m.vertical > 0 ? "+" : ""}${m.vertical.toFixed(1)}`, m.vertical < -15 ? "bad" : "ok"], ["SHIELD", `${m.whole(m.shield)} %`, level(m.shield)]] as [a, b, st], i (a)}<path
          d={cut(i * (w3 + 6), 108, w3, 60, 10)}
          fill={`url(#${id}p)`}
          stroke="var(--n)"
        /><text class="lab" x={i * (w3 + 6) + 13} y="126">{a}</text><text
          x={i * (w3 + 6) + 12}
          y={154 + more * 8}
          font-size={fit(b, 24, w3 - 20)}
          fill={st === "ok" ? "var(--v)" : `var(--${st})`}>{b}</text
        >{/each}
      <path d={cut(0, 178, W, H - 182, 13)} fill="transparent" stroke="var(--n)" /><text class="lab" x="14" y="197"
        >{m.eta ? "IN QUANTUM TO" : m.around.slice(-1).join("").toUpperCase() || "PLACE"}</text
      ><text x="14" y={226 + (over ? 6 : 0)} font-size={fitted(z(22), widthAtOne(spot), W - 28)} fill="var(--v)">{spot}</text>{#if m.eta}<text
          x={W - 12}
          y={over ? 208 : 226}
          font-size={z(28)}
          text-anchor="end"
          fill="var(--sel)">{m.eta}</text
        >{:else if m.armistice}<text class="lab" x={W - 12} y="197" text-anchor="end" style="fill:var(--ok)">ARMISTICE</text>{/if}
      {#if H > 284}<path d={`M14 ${H - 42}H${W - 14}`} stroke="var(--n)" /><text class="lab" x="14" y={H - 20}
          >OUTSIDE {m.out === null ? "--" : `${m.out.toFixed(0)} °C`}</text
        ><text class="lab" x={W - 12} y={H - 20} text-anchor="end" style={m.breathe === false ? "fill:var(--bad)" : m.breathe ? "fill:var(--ok)" : ""}
          >{m.breathe === undefined ? "AIR UNKNOWN" : m.breathe ? "BREATHABLE" : "NO AIR"}</text
        >{/if}
    {:else}
      <path d={`M18 0H${W - 18}L${W} 16V${H - 8}L${W - 8} ${H}H8L0 ${H - 8}V16Z`} fill="var(--frame)" stroke="var(--rim)" /><path
        d={`M4 14L20 1.5H${W - 20}L${W - 4} 14`}
        fill="none"
        stroke="var(--sel)"
        stroke-opacity=".55"
        stroke-width="1.8"
      />{@const w = (W - 24) / states.length}
      {#each states as [a, b, st], i (a)}{@const x = 12 + i * w}<path
          d={cut(x + 4, 11, w - 8, H - 20, 9)}
          fill={st === "warn" ? "var(--warn)" : st === "ok" ? `url(#${id}p)` : "color-mix(in srgb, var(--frame) 75%, #000)"}
          stroke={st === "ok" ? "var(--sel)" : st === "warn" ? "none" : "var(--n)"}
          stroke-width="1.4"
        />{#if st === "off"}<path d={cut(x + 4, 11, w - 8, H - 20, 9)} fill={`url(#${id}x)`} />{/if}<text
          class="lab"
          x={x + w / 2}
          y={H / 2 - 6}
          text-anchor="middle"
          style={st === "warn" ? "fill:#160500" : ""}>{a}</text
        ><text x={x + w / 2} y={H / 2 + 18 + more * 8} font-size={fit(b, 19, w - 22)} text-anchor="middle" fill={st === "warn" ? "#160500" : st === "ok" ? "var(--v)" : "var(--l)"}
          >{b}</text
        >{/each}
    {/if}
  </svg>{#if kind === "disc" && got !== false}{@const d = disc}{@const side = d.rx * 2.3}
    <div
      class="ship3d"
      style={`left:${f((d.cx - side / 2) * k)}px;top:${f((d.cy - lift - side * 0.36) * k)}px;width:${f(side * k)}px;height:${f(side * 0.72 * k)}px`}
    >
      <Holo
        name={m.cls}
        down={m.down}
        tint={(m.hull ?? 100) <= 25 ? "#ff5148" : tint}
        skin={(m.hull ?? 100) <= 25 ? "#ff5148" : skin}
        yaw={lean}
        zoom={1.36}
        most={34}
        bind:spin
        bind:tilt
        bind:got
      />
    </div>{/if}
</div>

<style>
  .bits {
    position: relative;
  }
  .ship3d {
    position: absolute;
  }
  .bits {
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    font-family: Electrolize, Rajdhani, sans-serif;
  }
  .lab {
    fill: var(--l);
    font-size: calc(12.5px * var(--more, 1));
    letter-spacing: 0.06em;
  }
  .key {
    font-weight: 700;
    stroke: currentColor;
    stroke-width: 0;
  }
  .glow {
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--sel) 75%, transparent));
  }
  /* A phone or a tablet that does not keep up (pace.ts): a halo is painted again at each step. */
  :global(html.lighter) .glow {
    filter: none;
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
