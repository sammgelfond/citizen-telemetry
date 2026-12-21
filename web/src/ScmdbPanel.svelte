<script lang="ts">
  import { exportText, SCMDB_LABELS, SCMDB_URL, scmdbHint, type ScmdbExport, type ScmdbState } from "./scmdb";

  /** At the top of the LOGBOOK, PC only: the connection to scmdb.net. Offered in full while it is off, then one line. */
  let { state: scmdb }: { state: ScmdbState } = $props();

  let busy = $state(false);
  let problem = $state("");

  let exported = $state<ScmdbExport | null>(null);

  async function call(path: string, body: object, then?: (data: ScmdbExport) => void) {
    busy = true;
    problem = "";
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      then?.(data);
    } catch (reason) {
      problem = reason instanceof Error ? reason.message : String(reason);
    } finally {
      busy = false;
    }
  }

  const toggle = () => call("/api/scmdb", { enabled: !scmdb.enabled });
  const exportPast = () => call("/api/scmdb/export", {}, (done) => (exported = done));
  const showFile = () => call("/api/scmdb/show", {});
</script>

<section class="scmdb" class:offer={!scmdb.enabled} aria-label="SCMDB">
  <div class="words">
    {#if !scmdb.enabled}<h2>FOLLOW YOUR MISSIONS LIVE ON SCMDB.NET</h2>{/if}
    <h3>SCMDB <small class={scmdb.status} role="status">{SCMDB_LABELS[scmdb.status]}</small></h3>
    <p>{scmdbHint(scmdb)}</p>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#if exported}<p class="exported" role="status">{exportText(exported)}</p>{/if}
  </div>
  {#if exported}<button class="button" disabled={busy} onclick={showFile} title={exported.file}>SHOW FILE</button>{/if}
  <button class="button" disabled={busy} onclick={exportPast} title="A file for the site: the missions completed on LIVE, and their blueprints, in the logs the game still keeps">EXPORT PAST MISSIONS</button>
  <a class="button" href={SCMDB_URL} target="_blank" rel="noreferrer" title="The community's Star Citizen mission database, by Krovax">OPEN SCMDB.NET</a>
  <button class="button" class:accent-button={!scmdb.enabled} aria-pressed={scmdb.enabled} disabled={busy} onclick={toggle}>{scmdb.enabled ? "TURN OFF" : "CONNECT TO SCMDB"}</button>
</section>

<style>
  .scmdb {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    padding: 10px 12px;
    border: 1px solid var(--edge-soft);
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--background) 30%, var(--panel));
  }

  .offer {
    padding: 16px;
    border-color: color-mix(in srgb, var(--accent) 45%, var(--edge));
    border-left: 3px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }

  .offer h3 {
    display: none;
  }

  .offer .words {
    gap: 6px;
  }

  .offer .button {
    min-height: 34px;
    padding-inline: 16px;
  }

  h2 {
    margin: 0;
    color: var(--accent-bright);
    font: var(--display-weight) 0.95rem var(--font-display);
    letter-spacing: 0.08em;
  }

  .words {
    display: grid;
    flex: 1 1 300px;
    gap: 4px;
    min-width: 0;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }

  h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    color: var(--accent);
    font: 600 0.62rem var(--font-mono);
    letter-spacing: 0.1em;
  }

  small {
    color: var(--muted);
  }

  small.connected {
    color: var(--signal);
  }

  small.port,
  .problem {
    color: var(--error);
  }

  .exported {
    color: var(--signal);
  }

  p {
    margin: 0;
    color: var(--text);
    font-size: 0.78rem;
  }
</style>
