<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import { parseLogbook } from "./logbook";
  import { streamSummary, SUMMARY_HEIGHT, SUMMARY_WIDTH, type StreamSummary } from "./streamCard";

  /** The page of a browser source for the end of the stream (`/summary`): the session in a few numbers, see-through around. */
  let summary = $state.raw<StreamSummary | null>(null);
  let width = $state(SUMMARY_WIDTH);
  let height = $state(SUMMARY_HEIGHT);
  const scale = $derived(Math.min(width / SUMMARY_WIDTH, height / SUMMARY_HEIGHT));

  onMount(() => {
    document.documentElement.classList.add("stream-card-page");
    let next: ReturnType<typeof setTimeout> | undefined;
    // The last numbers stay if the app closes: the stream is ending.
    const read = async () => {
      try {
        const response = await fetch("/summary/session");
        if (response.ok) {
          const data = (await response.json()) as Record<string, unknown>;
          applyAppTheme(document.documentElement, data.appTheme);
          summary = streamSummary(parseLogbook(data));
        }
      } catch {
        // asked again below
      }
      next = setTimeout(read, 20_000);
    };
    void read();
    return () => clearTimeout(next);
  });
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#if summary}
  <section style={`width:${SUMMARY_WIDTH}px;height:${SUMMARY_HEIGHT}px;transform:scale(${scale})`}>
    <dl>
      {#each summary.tiles as tile (tile.label)}
        <div><dd>{tile.value}</dd><dt>{tile.label}</dt></div>
      {/each}
    </dl>
    {#if summary.ships.length}<p><span>SHIPS</span> {summary.ships.join(" · ")}</p>{/if}
  </section>
{/if}

<style>
  section {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    box-sizing: border-box;
    flex-direction: column;
    justify-content: center;
    gap: 16px;
    padding: 16px 26px;
    border: 1px solid var(--edge);
    border-left: 3px solid var(--accent);
    background: color-mix(in srgb, var(--background) 88%, transparent);
    color: var(--text);
    font-family: var(--font-ui);
    transform-origin: 0 0;
  }

  dl {
    display: grid;
    margin: 0;
    grid-template-columns: repeat(4, 1fr);
  }

  dl div {
    display: flex;
    flex-direction: column;
  }

  dd {
    margin: 0;
    font-size: 50px;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
  }

  dt,
  span {
    color: var(--accent);
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 1.5px;
  }

  p {
    overflow: hidden;
    margin: 0;
    font-size: 21px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    margin-right: 8px;
  }
</style>
