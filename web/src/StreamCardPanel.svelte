<script lang="ts">
  import type { CardData } from "./cards";
  import { copyText } from "./clipboard";
  import StreamCard from "./StreamCard.svelte";
  import { STREAM_CARD_LABELS, streamCardHint, streamCardLink, STREAM_OPTIONS, SUMMARY_HEIGHT, SUMMARY_WIDTH, summaryLink, type StreamCardState } from "./streamCard";

  /** In the HUDS tab: the card for a stream, its link for OBS, and how it looks now. */
  let { state: card, values, data }: { state: StreamCardState; values: Record<string, unknown>; data: CardData } = $props();

  let busy = $state(false);
  let problem = $state("");
  let copied = $state("");

  const enable = (enabled: boolean) => call("/api/stream-card", { enabled });

  async function call(path: string, body: Record<string, boolean>): Promise<boolean> {
    busy = true;
    problem = "";
    copied = "";
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof answer.error === "string" ? answer.error : `Request failed (${response.status}).`);
      return true;
    } catch (reason) {
      problem = reason instanceof Error ? reason.message : String(reason);
      return false;
    } finally {
      busy = false;
    }
  }

  /** The link is worth nothing while the card is off: copying it turns it on. */
  async function copy(link: string, done: string) {
    if (!card.enabled && !(await enable(true))) return;
    if (await copyText(link)) copied = done;
    else problem = `Copy this link by hand: ${link}`;
  }
</script>

<section class="stream" aria-label="Stream card">
  <div class="words">
    <h3>STREAM CARD · FOR OBS <small class={card.status} role="status">{STREAM_CARD_LABELS[card.status]}</small></h3>
    <p>{streamCardHint(card)}</p>
    {#if copied}<p class="copied" role="status">{copied}</p>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <div class="buttons">
      <button class="button" class:accent-button={!card.enabled} disabled={busy} title={streamCardLink(card)} onclick={() => void copy(streamCardLink(card), "LINK COPIED")}>COPY OBS LINK</button>
      <button class="button" disabled={busy} title="For the scene that ends your stream: time played, missions, jumps, blueprints and ships. Empty until you join the universe: Arena Commander does not count" onclick={() => void copy(summaryLink(card), `SUMMARY LINK COPIED · another Browser source, ${SUMMARY_WIDTH} × ${SUMMARY_HEIGHT}, in your last scene`)}>COPY SUMMARY LINK</button>
      {#if card.enabled}<button class="button" disabled={busy || card.status !== "connected"} title={card.status === "connected" ? "An example in OBS for 20 seconds, banners too" : "Show the scene with the card in OBS first"} onclick={() => void call("/api/stream-card/test", {})}>TEST</button>{/if}
      {#if card.enabled}<button class="button" disabled={busy} onclick={() => void enable(false)}>TURN OFF</button>{/if}
    </div>
    <div class="options">
      {#each STREAM_OPTIONS as option (option.id)}
        <label title={option.hint}>
          <input type="checkbox" checked={card.options[option.id]} disabled={busy} onchange={(event) => void call("/api/stream-card", { [option.id]: event.currentTarget.checked })} />
          {option.label}
        </label>
      {/each}
    </div>
    {#if card.options.missions}<p class="care">A mission's title can say where you are.</p>{/if}
  </div>
  <div class="preview" aria-hidden="true">
    <StreamCard {values} names={data.itemNames} specs={data.shipSpecs} shipImages={data.shipImages} shipImagesCleared={data.shipImagesCleared} />
  </div>
</section>

<style>
  .stream {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    padding: 14px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .words {
    display: grid;
    min-width: 0;
    flex: 1 1 300px;
    gap: 8px;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    color: var(--text);
    font: 600 0.62rem var(--font-mono);
  }

  label {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
  }

  .care {
    color: var(--warning);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .preview {
    max-width: 100%;
    overflow: hidden;
  }

  h3,
  p {
    margin: 0;
  }

  h3 {
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  p {
    color: var(--text);
    font-size: 0.78rem;
  }

  small {
    margin-left: 6px;
    color: var(--muted);
  }

  small.connected,
  .copied {
    color: var(--signal);
  }

  small.port,
  .problem {
    color: var(--error);
  }
</style>
