<script lang="ts">
  import { indexedRecords } from "./dashboard";

  /** The ACTIVITY card: the last five game events, newest first. */
  let {
    values,
    format
  }: {
    values: Record<string, string | number | boolean | null>;
    format: (value: string | number | boolean | null | undefined) => string;
  } = $props();

  const recentEvents = $derived(indexedRecords("events.events.", values).slice(-5).reverse());
</script>

<div class="activity-feed">
  {#if recentEvents.length}
    {#each recentEvents as event, index}
      <div class="activity-item">
        <span class="activity-index">{String(recentEvents.length - index).padStart(2, "0")}</span>
        <div>
          <strong>{format(event.type)}</strong>
          <small>STREAM EVENT</small>
        </div>
        <i></i>
      </div>
    {/each}
  {:else}
    <div class="activity-empty">
      <span class="activity-pulse"></span>
      <strong>STANDBY</strong>
      <small>No recent game events.</small>
    </div>
  {/if}
</div>
