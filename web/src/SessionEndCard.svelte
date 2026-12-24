<script lang="ts">
  import { onMount } from "svelte";
  import { copyText } from "./clipboard";
  import { durationText, gainText, missionCounts, parseLogbook, sessionText, worthTelling, type Logbook } from "./logbook";
  import type { Sum } from "./runs";
  import { shipDisplayName } from "./visuals";

  /** The game has just quit (PC main window): the session in short, in a corner. It never takes the focus. */
  let {
    trade,
    onlogbook,
    onclose
  }: {
    /** What the trade runs of this session gave; null when unknown. */
    trade: Sum | null;
    /** Opens the LOGBOOK tab. */
    onlogbook: () => void;
    onclose: () => void;
  } = $props();

  let logbook = $state.raw<Logbook | null>(null);
  let copied = $state("");

  // The log followed is still the one of the game that quit.
  const session = $derived(logbook?.sessions.find((one) => one.live) ?? null);
  const shipName = (ship: string) => logbook?.names[ship] ?? shipDisplayName(ship) ?? ship;

  const rows = $derived.by(() => {
    if (!session) return [];
    const missions = missionCounts(session.missions);
    // Still active in the log: cut short by the end of the game.
    const dropped = missions.failed + missions.abandoned + missions.interrupted + missions.active;
    return [
      { name: "PLAYED", text: durationText(session.playedMs) },
      ...(trade?.runs ? [{ name: "TRADE RUNS", text: `${trade.runs} · ${gainText(Math.round(trade.gain))}` }] : []),
      { name: "MISSIONS DONE", text: `${missions.completed}${dropped ? ` · ${dropped} not finished` : ""}` },
      ...(session.blueprints.length ? [{ name: "BLUEPRINTS", text: String(session.blueprints.length) }] : []),
      { name: "QUANTUM JUMPS", text: String(session.quantum) },
      ...(session.lost.length ? [{ name: "SHIPS LOST", text: String(session.lost.length) }] : []),
      ...(session.gain === null ? [] : [{ name: "aUEC", text: gainText(session.gain) }])
    ];
  });

  async function copy() {
    if (session) copied = (await copyText(sessionText(session, "discord", shipName))) ? "COPIED: PASTE IT WITH CTRL+V" : "COULD NOT COPY";
  }

  onMount(() => {
    fetch("/api/logbook")
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        logbook = parseLogbook(await response.json());
        if (!session || !worthTelling(session)) onclose();
      })
      .catch((problem) => {
        console.warn("The session could not be read.", problem);
        onclose();
      });
  });
</script>

{#if session}
  <section class="session-end" aria-label="Your last session" aria-live="polite">
    <header>
      <h2>SESSION OVER</h2>
      <button class="icon-button" aria-label="Close" title="Close" onclick={onclose}>✕</button>
    </header>
    {#if session.ships.length}<p>{session.ships.map(shipName).join(" · ")}</p>{/if}
    <dl>
      {#each rows as row (row.name)}
        <div><dt>{row.name}</dt><dd>{row.text}</dd></div>
      {/each}
    </dl>
    <footer>
      <button class="button accent-button" onclick={copy}>COPY FOR DISCORD</button>
      <button class="button" onclick={onlogbook}>OPEN LOGBOOK</button>
    </footer>
    <small role="status">{copied || "Turn this off in SETTINGS → GAME."}</small>
  </section>
{/if}

<style>
  .session-end {
    position: fixed;
    z-index: 40;
    right: 16px;
    bottom: 16px;
    display: grid;
    width: min(340px, calc(100vw - 32px));
    gap: 10px;
    padding: 14px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 70%, var(--panel));
    box-shadow: 0 14px 40px rgb(0 0 0 / 55%);
  }

  header,
  dl div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }

  h2 {
    margin: 0;
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: var(--display-weight);
    letter-spacing: 0.12em;
  }

  p {
    display: -webkit-box;
    overflow: hidden;
    margin: 0;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 0.85rem;
  }

  dl {
    display: grid;
    gap: 5px;
    margin: 0;
  }

  dt {
    color: var(--muted);
    font: 600 0.66rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  dd {
    margin: 0;
    font: 700 0.95rem var(--font-ui);
    font-variant-numeric: tabular-nums;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  small {
    color: var(--muted);
    font-size: 0.74rem;
  }
</style>
