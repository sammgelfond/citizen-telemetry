<script lang="ts" module>
  import type { FeedbackKind } from "./feedback";

  /** What was typed and not sent, kept while the app runs. */
  let draft: { kind: FeedbackKind; text: string } = { kind: "bug", text: "" };
</script>

<script lang="ts">
  import { tick } from "svelte";
  import { copyText } from "./clipboard";
  import { FEEDBACK_KINDS, MAX_TEXT, MIN_TEXT, canReview, githubForm, parseMessage, textLength, type FeedbackMessage } from "./feedback";

  /** FEEDBACK (PC only): write, read what is sent, send. No GitHub account needed. */
  let { onclose }: { onclose: () => void } = $props();

  let kind = $state(draft.kind);
  let text = $state(draft.text);
  /** What SEND sends, once REVIEW was pressed. */
  let message = $state.raw<FeedbackMessage | null>(null);
  let sent = $state.raw<{ number: number | null; url: string | null } | null>(null);
  let busy = $state(false);
  let problem = $state("");
  /** SEND failed: GitHub is offered. */
  let failed = $state(false);
  let copied = $state(false);
  let area = $state<HTMLTextAreaElement | null>(null);
  let sendButton = $state<HTMLButtonElement | null>(null);
  let closeButton = $state<HTMLButtonElement | null>(null);

  const chosen = $derived(FEEDBACK_KINDS.find((entry) => entry.id === kind) ?? FEEDBACK_KINDS[0]);
  const length = $derived(textLength(text));
  const cleaned = $derived(message !== null && message.text !== text.trim());

  $effect(() => {
    draft = { kind, text };
  });

  $effect(() => {
    area?.focus();
  });

  async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function review() {
    busy = true;
    problem = "";
    failed = false;
    copied = false;
    try {
      message = parseMessage(await post("/api/feedback/preview", { kind, text }));
      if (!message) throw new Error("Your message could not be read.");
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
    await tick();
    sendButton?.focus();
  }

  async function send() {
    if (!message || busy) return;
    busy = true;
    problem = "";
    failed = false;
    try {
      const answer = await post("/api/feedback", { kind: message.kind, text: message.text });
      sent = {
        number: typeof answer.number === "number" ? answer.number : null,
        url: typeof answer.url === "string" ? answer.url : null
      };
      text = "";
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
      failed = true;
    } finally {
      busy = false;
    }
    await tick();
    closeButton?.focus();
  }

  function edit() {
    message = null;
    problem = "";
    failed = false;
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && !event.defaultPrevented && !busy) { event.preventDefault(); onclose(); } }} />

<div class="feedback-backdrop" role="presentation">
  <div class="feedback-panel" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
    <header>
      <h2 id="feedback-title">FEEDBACK</h2>
      <button class="icon-button" aria-label="Close" title="Close: your text is kept" disabled={busy} onclick={onclose}>✕</button>
    </header>

    {#if sent}
      <p class="good" role="status">Thank you! Your message was sent{sent.number === null ? "" : `: it is number ${sent.number}`}.</p>
      <p class="muted">Any answer will be on its page, which you can read without an account: keep its address to follow it.</p>
      <footer>
        <span class="space"></span>
        {#if sent.url}
          {@const url = sent.url}
          <button class="button" onclick={async () => (copied = await copyText(url))}>{copied ? "COPIED" : "COPY ITS ADDRESS"}</button>
          <a class="button" href={url} target="_blank" rel="noreferrer">SEE IT ON GITHUB</a>
        {/if}
        <button class="button accent-button" bind:this={closeButton} onclick={onclose}>CLOSE</button>
      </footer>
    {:else if message}
      <p><b>This is all that is sent.</b> It will be <b>public</b> on the project's GitHub page: anyone can read it.</p>
      <pre>{message.text}</pre>
      <p class="muted">{message.kind === "bug" ? "Bug" : "Idea"} · app {message.app} · Windows {message.windows}</p>
      {#if cleaned}<p class="muted">Names, e-mails and network addresses found in your text were replaced, for example by &lt;user&gt;.</p>{/if}
      {#if problem}<p class="error" role="alert">{problem}</p>{/if}
      <footer>
        {#if failed}
          {@const { kind: form, text: words } = message}
          <a class="button" href={githubForm(form)} target="_blank" rel="noreferrer" title="Needs a GitHub account" onclick={async () => (copied = await copyText(words))}>COPY MY TEXT AND OPEN GITHUB</a>
          {#if copied}<small role="status">COPIED: PASTE IT WITH CTRL+V</small>{/if}
        {/if}
        <span class="space"></span>
        <button class="button" disabled={busy} onclick={edit}>BACK</button>
        <button class="button accent-button" bind:this={sendButton} disabled={busy} onclick={send}>{busy ? "SENDING…" : failed ? "TRY AGAIN" : "SEND"}</button>
      </footer>
    {:else}
      <div class="kinds" role="group" aria-label="What is it about?">
        {#each FEEDBACK_KINDS as entry (entry.id)}
          <button class="button" class:accent-button={kind === entry.id} aria-pressed={kind === entry.id} onclick={() => (kind = entry.id)}>{entry.label}</button>
        {/each}
        <span class="muted">No account needed. English or French.</span>
      </div>
      <label for="feedback-text">{chosen.hint}</label>
      <textarea id="feedback-text" bind:this={area} bind:value={text} rows="9" spellcheck="true"></textarea>
      {#if problem}<p class="error" role="alert">{problem}</p>{/if}
      <footer>
        <small class:error={length > MAX_TEXT}>{length < MIN_TEXT ? `${MIN_TEXT} characters at least` : `${length} / ${MAX_TEXT}`}</small>
        <span class="space"></span>
        <button class="button accent-button" disabled={busy || !canReview(text)} title="Read what is sent before sending it" onclick={review}>REVIEW</button>
      </footer>
    {/if}
  </div>
</div>

<style>
  .feedback-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(8 8 6 / 72%);
  }

  .feedback-panel {
    display: flex;
    flex-direction: column;
    width: min(620px, 100%);
    max-height: calc(100vh - 32px);
    gap: 12px;
    padding: 20px;
    border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header,
  footer,
  .kinds {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  header {
    justify-content: space-between;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: var(--display-weight);
    letter-spacing: 0.12em;
  }

  p,
  label {
    font-size: 0.85rem;
  }

  .kinds .muted {
    margin-left: 6px;
    font-size: 0.78rem;
  }

  .muted,
  small {
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
  }

  small {
    font-size: 0.74rem;
  }

  textarea,
  pre {
    min-height: 90px;
    margin: 0;
    padding: 10px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 0.88rem/1.45 var(--font-ui);
  }

  textarea {
    resize: vertical;
  }

  /* A long message scrolls; the buttons stay in sight. */
  pre {
    overflow-y: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .good {
    color: var(--signal);
  }

  .error {
    color: var(--error);
  }

  .space {
    flex: 1;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }
</style>
