<script lang="ts">
  import { threat, weakestSide } from "../now";
  import { annunciatorTone, shipLight } from "../visuals";
  import SystemIcon from "../visuals/SystemIcon.svelte";

  /** What is after you: the three warnings of a fight, and the side to protect. */
  let { values }: { values: Record<string, unknown> } = $props();

  const ROWS = [
    ["MISL", "MISSILE", "INCOMING"],
    ["HIT", "UNDER FIRE", "TAKING HITS"],
    ["PROX", "PROXIMITY", "TOO CLOSE"]
  ] as const;
  const lit = (code: string) => {
    const tone = annunciatorTone(shipLight(values, `vehicle.state.annunciators.${code.toLowerCase()}`));
    return tone === "critical" ? "bad" : tone === "warning" ? "warn" : "ok";
  };
  const danger = $derived(threat(values));
  const weak = $derived(weakestSide(values));
</script>

<div class="w">
  <header class:bad={danger !== null}>
    <strong>{danger ?? "ALL CLEAR"}</strong>
    {#if weak}<span>WEAKEST SIDE <b>{weak.name === "ALL" ? "NONE" : weak.name}</b></span>{/if}
  </header>
  <div class="rows">
    {#each ROWS as [code, name, on] (code)}
      {@const tone = lit(code)}
      <div class={tone}><SystemIcon {code} /><b>{name}</b><em>{tone === "ok" ? "CLEAR" : on}</em><i></i></div>
    {/each}
  </div>
</div>

<style>
  .w {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: 9px;
  }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  header strong {
    color: var(--signal);
    font: 700 1.45rem/1 var(--font-ui);
  }
  header.bad strong {
    color: var(--ink-error, var(--error));
  }
  header span {
    color: var(--muted);
    font: 600 0.58rem var(--font-mono);
    letter-spacing: 0.05em;
    white-space: nowrap;
  }
  header span b {
    color: var(--text);
  }
  .rows {
    display: grid;
    flex: 1;
    gap: 5px;
  }
  .rows > div {
    --c: var(--signal);
    display: grid;
    grid-template-columns: 22px 1fr auto 30px;
    align-items: center;
    gap: 10px;
    padding: 0 10px;
    border: 1px solid var(--edge);
    background: color-mix(in srgb, var(--panel-deep) 40%, transparent);
  }
  .rows :global(svg) {
    width: 19px;
    height: 19px;
    color: var(--c);
  }
  .rows b {
    color: var(--text);
    font: 700 0.92rem var(--font-ui);
  }
  em {
    color: var(--c);
    font: 700 0.62rem var(--font-mono);
    font-style: normal;
    letter-spacing: 0.05em;
  }
  i {
    height: 8px;
    background: repeating-linear-gradient(90deg, var(--c) 0 4px, transparent 4px 6.5px);
    opacity: 0.55;
  }
  .rows .warn {
    --c: var(--warning);
    border-color: var(--c);
  }
  .rows .bad {
    --c: var(--error);
    border-color: var(--c);
    background: color-mix(in srgb, var(--c) 24%, var(--panel));
  }
  .rows .bad :is(em, :global(svg)) {
    color: var(--text);
  }
  .rows .bad i {
    opacity: 1;
  }
</style>
