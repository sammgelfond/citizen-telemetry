<script lang="ts">
  import { onMount } from "svelte";

  /** SETTINGS (PC only): ship pictures and the FleetYards cache. */
  let {
    shipImages,
    onshipimages,
    onclose
  }: {
    /** The player allows ship pictures. */
    shipImages: boolean;
    onshipimages: (enabled: boolean) => void;
    onclose: () => void;
  } = $props();

  type CacheInfo = { images: number; bytes: number };

  let cache = $state<CacheInfo | null>(null);
  let busy = $state(false);
  let message = $state("");
  let tone = $state<"muted" | "good" | "error">("muted");

  function readInfo(raw: unknown): CacheInfo | null {
    if (!raw || typeof raw !== "object") return null;
    const { images, bytes } = raw as Record<string, unknown>;
    return typeof images === "number" && typeof bytes === "number" ? { images, bytes } : null;
  }

  function size(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function request(path: string, method: "GET" | "POST"): Promise<Record<string, unknown>> {
    const response = await fetch(path, method === "POST" ? { method, headers: { "Content-Type": "application/json" }, body: "{}" } : undefined);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function load() {
    try {
      cache = readInfo(await request("/api/ship-images/cache", "GET"));
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
    }
  }

  async function clearCache() {
    busy = true;
    message = "";
    try {
      const data = await request("/api/ship-images/cache/clear", "POST");
      const freed = readInfo(data.freed);
      cache = readInfo(data);
      message = `CACHE CLEARED · ${size(freed?.bytes ?? 0)} FREED`;
      tone = "good";
    } catch (problem) {
      message = problem instanceof Error ? problem.message : String(problem);
      tone = "error";
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape") onclose(); }} />

<div class="settings-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) onclose(); }}>
  <div class="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <header>
      <h2 id="settings-title">SETTINGS</h2>
      <button class="icon-button" aria-label="Close" title="Close" onclick={onclose}>✕</button>
    </header>

    <section>
      <h3>SHIP IMAGES</h3>
      <label class="toggle">
        <input type="checkbox" checked={shipImages} onchange={(event) => onshipimages(event.currentTarget.checked)} />
        <span>Show top-view ship pictures from FleetYards.net</span>
      </label>
      <p class="muted">Each picture is downloaded the first time you fly that ship, then kept on this PC.</p>
    </section>

    <section>
      <h3>CACHE</h3>
      <p class="muted">
        FleetYards ship pictures and model list kept on this PC:
        <b>{cache ? `${cache.images} ${cache.images === 1 ? "picture" : "pictures"} · ${size(cache.bytes)}` : "…"}</b>
      </p>
      <div class="row">
        <button class="button" disabled={busy || !cache || cache.bytes === 0} onclick={clearCache}>CLEAR CACHE</button>
        {#if message}<span class={`message tone-${tone}`} role="status">{message}</span>{/if}
      </div>
      <p class="muted">Use it when a ship shows the wrong picture or none. Everything comes back on its own the next time you fly each ship. Your panels, layout, alerts and templates are not touched.</p>
    </section>
  </div>
</div>

<style>
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: start center;
    padding: 64px 16px 16px;
    overflow-y: auto;
    background: rgb(8 8 6 / 72%);
  }

  .settings-panel {
    display: grid;
    width: min(560px, 100%);
    gap: 16px;
    padding: 18px;
    border: 1px solid #4c4a3e;
    background: #15150f;
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  h2,
  h3 {
    margin: 0;
    letter-spacing: 0.12em;
  }

  h2 {
    color: var(--accent, #e7c75f);
    font-size: 1rem;
  }

  h3 {
    font-size: 0.78rem;
  }

  section {
    display: grid;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid #36352c;
  }

  .muted {
    margin: 0;
    color: #a5a394;
    font-size: 0.85rem;
  }

  .muted b {
    color: var(--text);
    font-family: "Cascadia Code", Consolas, monospace;
    font-size: 0.8rem;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    color: #c9c7b8;
    cursor: pointer;
    font-size: 0.88rem;
  }

  .toggle input {
    accent-color: var(--accent);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .message {
    font: 600 0.72rem "Cascadia Code", Consolas, monospace;
    letter-spacing: 0.06em;
  }

  .tone-muted { color: var(--muted); }
  .tone-good { color: var(--signal); }
  .tone-error { color: var(--error); }
</style>
