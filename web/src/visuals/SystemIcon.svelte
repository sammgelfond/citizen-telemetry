<script lang="ts">
  let { code }: { code: string } = $props();
</script>

<svg class="system-icon" viewBox="0 0 24 24" aria-hidden="true">
  {#if code === "PWR"}
    <path d="M13.5 2.5 5.5 13.5H11L10 21.5 18.5 10H13Z" />
  {:else if code === "WPN"}
    <circle cx="12" cy="12" r="6.5" />
    <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
    <circle class="dot" cx="12" cy="12" r="1.3" />
  {:else if code === "THR"}
    <path d="M7 3.5 12 8l5-4.5M7 9.5l5 4.5 5-4.5M7 15.5l5 4.5 5-4.5" />
  {:else if code === "SHLD"}
    <path d="M12 2.8 19.2 5.8V11c0 4.9-3.1 8.4-7.2 10.2C7.9 19.4 4.8 15.9 4.8 11V5.8Z" />
    <path d="m8.8 12 2.3 2.3 4.3-4.6" />
  {:else if code === "COOL"}
    <path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6" />
    <path d="m9.5 3.8 2.5 2 2.5-2M9.5 20.2l2.5-2 2.5 2" />
  {:else if code === "QDRV"}
    <ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-28 12 12)" />
    <circle class="dot" cx="12" cy="12" r="2.4" />
    <path d="M19 4.2 21 3l-.6 2.3" />
  {:else if code === "RADR"}
    <path d="M4 20A16 16 0 0 1 20 4M4 20A11 11 0 0 1 15 9M4 20a6 6 0 0 1 6-6" />
    <path d="m4 20 11-12" />
    <circle class="dot" cx="16.5" cy="12.5" r="1.3" />
  {:else if code === "PROX"}
    <circle class="dot" cx="6" cy="12" r="2" />
    <path d="M11 8a5.5 5.5 0 0 1 0 8M14.5 5a10 10 0 0 1 0 14M18 2.5a14 14 0 0 1 0 19" />
  {:else if code === "HIT"}
    <path d="M12 2.5 13.8 8.5 19.5 5.5 16 10.8 21.5 12 16 13.4 19.5 18.5 13.8 15.5 12 21.5 10.2 15.5 4.5 18.5 8 13.4 2.5 12 8 10.8 4.5 5.5 10.2 8.5Z" />
  {:else if code === "MISL"}
    <path d="M20.5 3.5c-3.4.2-6.4 1.7-8.6 4L6 13.4l4.6 4.6 5.9-5.9c2.3-2.2 3.8-5.2 4-8.6Z" />
    <path d="M8.2 15.8 4.5 19.5M6 13.4 2.5 13l2.7-2.7 3.4.4M10.6 18l.4 3.5 2.7-2.7-.4-3.4" />
  {:else}
    <circle cx="12" cy="12" r="7" />
  {/if}
</svg>

<style>
  .system-icon {
    width: 18px;
    height: 18px;
    flex: 0 0 auto;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.6;
  }

  .dot {
    fill: currentColor;
    stroke: none;
  }
</style>
