<script lang="ts">
  import { onDestroy } from "svelte";
  import { backupDate, backupHolds } from "./backup";

  /** SETTINGS → HELP: BACK UP everything in one file, and RESTORE one. */
  let { blocked, galleryOffered }: { /** Unsaved edits on screen: the restart waits for them. */ blocked: boolean; galleryOffered: boolean } = $props();

  type Chosen = { created: unknown; app: unknown; holds: unknown };

  let busy = $state<"" | "saving" | "reading" | "restoring">("");
  let message = $state("");
  let tone = $state<"good" | "error">("good");
  let saved = $state(false);
  let chosen = $state<Chosen | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);

  async function send(path: string, body: BodyInit = "{}", type = "application/json"): Promise<Record<string, unknown>> {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : response.status === 413 ? "This file is too large to be a backup." : `Request failed (${response.status}).`);
    return data;
  }

  async function run(what: typeof busy, work: () => Promise<void>) {
    busy = what;
    message = "";
    try {
      await work();
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
    } finally {
      busy = "";
    }
  }

  const backUp = () =>
    run("saving", async () => {
      const data = await send("/api/backup");
      message = `SAVED · ${data.file} · ${backupHolds(data.holds)}`;
      tone = "good";
      saved = true;
    });

  const showFile = () => run("", async () => void (await send("/api/backup/show")));

  function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    chosen = null;
    void run("reading", async () => {
      const { created, app, holds } = await send("/api/backup/open", file, "application/zip");
      chosen = { created, app, holds };
    });
  }

  function forget() {
    chosen = null;
    void send("/api/backup/cancel").catch(() => {}); // forgotten at the next start anyway
  }

  async function restore() {
    busy = "restoring";
    message = "";
    try {
      await send("/api/backup/restore"); // the window closes: the buttons stay off
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
      busy = "";
    }
  }

  onDestroy(() => {
    if (chosen && busy !== "restoring") forget();
  });
</script>

<div class="setting">
  <div class="setting-text">
    <span class="setting-name">Backup</span>
    <span class="setting-hint">Everything you set up, in one file: cockpit, dashboards, HUDs, alerts, voices, pictures, LOGBOOK and choices. Keep it on a USB key or in your cloud, and restore it here or on another PC. The passphrase, paired phones, the Stream Deck's key and your party are never in it.{#if galleryOffered}{" "}It does hold what makes the panels you shared yours: do not give the file to anyone.{/if}</span>
    {#if message}<span class="message" class:error={tone === "error"} role="status">{message}</span>{/if}
  </div>
  <div class="buttons">
    <button class="button accent-button" disabled={busy !== ""} onclick={backUp}>{busy === "saving" ? "SAVING…" : "BACK UP"}</button>
    {#if saved}<button class="button" disabled={busy !== ""} onclick={showFile}>SHOW FILE</button>{/if}
    <button class="button" disabled={busy !== ""} onclick={() => fileInput?.click()}>{busy === "reading" ? "READING…" : "RESTORE FROM FILE…"}</button>
    <input bind:this={fileInput} type="file" accept=".zip,application/zip" hidden onchange={(event) => choose(event.currentTarget)} />
  </div>
  {#if chosen}
    <section class="chosen" aria-label="Backup to restore">
      <strong>BACKUP OF {backupDate(chosen.created).toUpperCase()} · VERSION {chosen.app}</strong>
      <p>It holds {backupHolds(chosen.holds)}.</p>
      <p>It replaces your settings, and a copy of them is kept. Your LOGBOOK sessions and notes, pictures, voice lines and exported files of today stay too.</p>
      <div class="buttons">
        <button class="button accent-button" disabled={busy !== "" || blocked} title={blocked ? "Save or finish editing first" : "The app closes, and opens again with this backup"} onclick={restore}>{busy === "restoring" ? "RESTARTING…" : "RESTORE & RESTART"}</button>
        <button class="button" disabled={busy !== ""} onclick={forget}>CANCEL</button>
      </div>
      {#if blocked}<p class="message error">Save or finish what you are editing first.</p>{/if}
    </section>
  {/if}
</div>

<style>
  .setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px 24px;
    padding: 14px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 8%, var(--edge));
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--panel) 55%, transparent);
  }

  .setting-text {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .setting-name {
    color: var(--text);
    font: 600 0.92rem var(--font-ui);
  }

  .setting-hint,
  .chosen p {
    max-width: 68ch;
    margin: 0;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .message,
  .chosen .message {
    color: var(--signal);
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }

  .message.error {
    color: var(--error);
  }

  .setting > .buttons {
    display: grid;
    gap: 8px;
  }

  .chosen {
    display: grid;
    grid-column: 1 / -1;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }

  .chosen strong {
    color: var(--accent);
    font: 700 0.8rem var(--font-ui);
    letter-spacing: 0.06em;
  }

  .chosen .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (max-width: 760px) {
    .setting {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
