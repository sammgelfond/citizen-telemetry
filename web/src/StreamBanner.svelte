<script lang="ts">
  import type { Banner } from "./streamCard";

  /** What just happened, above the card in the stream: it slides in, stays a few seconds, and goes. */
  let { banner, ondone }: { banner: Banner; ondone: () => void } = $props();
</script>

<div class={`banner ${banner.kind}`} onanimationend={ondone}>
  <svg viewBox="0 0 32 32" aria-hidden="true">
    {#if banner.kind === "mission"}
      <path d="M16 3 27 7v9c0 7-5 11-11 13C10 27 5 23 5 16V7Zm-5 13 4 4 7-8" />
    {:else if banner.kind === "blueprint"}
      <path d="M6 4h14l6 6v18H6ZM20 4v6h6M11 16h10M11 21h10" />
    {:else}
      <path d="M3 10h9M2 16h13M3 22h9M18 7l10 9-10 9" />
    {/if}
  </svg>
  <div>
    <p class="label">{banner.label}</p>
    <p class="title">{banner.title}</p>
  </div>
</div>

<style>
  .banner {
    --tone: var(--accent);
    display: flex;
    box-sizing: border-box;
    height: 76px;
    align-items: center;
    gap: 16px;
    padding: 0 18px 0 16px;
    border: 1px solid var(--edge);
    border-left: 3px solid var(--tone);
    background: color-mix(in srgb, var(--background) 95%, transparent);
    font-family: var(--font-ui);
    animation: pass 6s both;
  }

  .mission {
    --tone: var(--signal);
  }

  .quantum {
    --tone: var(--ink-cold);
  }

  svg {
    width: 42px;
    height: 42px;
    flex: none;
    fill: none;
    stroke: var(--tone);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2.4;
  }

  div > div {
    min-width: 0;
  }

  p {
    overflow: hidden;
    margin: 0;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .label {
    color: var(--tone);
    font-size: 14px;
    letter-spacing: 2.5px;
  }

  .title {
    margin-top: 3px;
    color: var(--text);
    font-size: 23px;
  }

  @keyframes pass {
    0%,
    100% {
      transform: translateX(102%);
    }

    7%,
    93% {
      transform: none;
    }
  }
</style>
