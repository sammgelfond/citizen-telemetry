<script lang="ts">
  import { balanceText } from "./instruments";
  import { durationText, gainText, sessionMs, type SessionSummary } from "./logbook";

  /** MY SESSION: the session being played, from Game.log, and the balance the game sends. */
  let {
    session,
    closed,
    balance
  }: {
    session: SessionSummary | null;
    /** The game is closed: the last session. */
    closed: boolean;
    balance: unknown;
  } = $props();

  const gain = $derived(session?.gain ?? null);
  const rows = $derived([
    { name: "PLAYED", text: session ? durationText(sessionMs(session)) : "—" },
    { name: "JUMPS", text: session ? String(session.quantum) : "—" },
    { name: "MISSIONS DONE", text: session ? String(session.missions) : "—" },
    { name: "aUEC", text: balanceText(balance) ?? "—", title: gain === null ? undefined : `${gainText(gain)} in this session` }
  ]);
</script>

<div class="session" title={session && closed ? "The last session: the game is closed" : undefined}>
  {#each rows as row (row.name)}
    <div title={row.title}><span>{row.name}</span><strong>{row.text}</strong></div>
  {/each}
</div>

<style>
  .session {
    display: flex;
    min-height: 100%;
    flex-direction: column;
    justify-content: space-evenly;
    gap: 4px;
  }

  div > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  span {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.06em;
    white-space: nowrap;
  }

  strong {
    overflow: hidden;
    color: var(--text);
    font: 700 1rem var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A low card on the DASHBOARD (`card`, app.css). */
  @container card (max-height: 7.5rem) {
    .session {
      gap: 0;
    }

    strong {
      font-size: 0.85rem;
    }
  }
</style>
