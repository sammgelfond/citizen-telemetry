<script lang="ts">
  import type { Snippet } from "svelte";

  /** The frame of an instrument: its title, a word on the right, and the glass behind it when the player keeps it. */
  let {
    title = "",
    note = "",
    tone = "",
    glass = true,
    children
  }: { title?: string; note?: string; tone?: "good" | "warn" | "bad" | ""; glass?: boolean; children: Snippet } = $props();
</script>

<section class="shell" class:glass>
  {#if title}
    <header>
      <i></i><b>{title}</b>
      {#if note}<em class={tone}>{note}</em>{/if}
    </header>
  {/if}
  <div>{@render children()}</div>
</section>

<style>
  .shell {
    display: flex;
    width: 100%;
    height: 100%;
    min-height: 0;
    flex-direction: column;
    gap: 9px;
    color: var(--text);
  }
  .glass {
    padding: 11px 14px 13px;
    border: 1px solid color-mix(in srgb, var(--accent-bright) 20%, transparent);
    border-radius: calc(5px * var(--round));
    background: linear-gradient(150deg, color-mix(in srgb, var(--panel) 84%, transparent), color-mix(in srgb, var(--panel-deep) 72%, transparent));
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--text) 7%, transparent),
      0 14px 34px #0006;
  }
  .shell > div {
    min-height: 0;
    flex: 1;
  }
  header {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  i {
    width: 3px;
    height: 11px;
    background: var(--accent);
  }
  b {
    color: var(--accent-bright);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.12em;
  }
  em {
    margin-left: auto;
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    font-style: normal;
    letter-spacing: 0.07em;
  }
  em.good {
    color: var(--signal);
  }
  em.warn {
    color: var(--warning);
  }
  em.bad {
    color: var(--error);
  }
</style>
