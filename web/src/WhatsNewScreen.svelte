<script lang="ts">
  import { onMount } from "svelte";
  import type { CockpitControls } from "./cockpit";
  import { newPresets, oldPanels, roomFor, withNewPanels } from "./oldPanels";
  import { DEFAULT_PROFILE, parseProfileInfo, profileLabel } from "./profiles";
  import { TEMPLATES } from "./templates";
  import { RELEASES } from "./updates";
  import type { Recap } from "./whatsNew";

  /** WHAT'S NEW (after an update, PC main window only): the recap, and the new ready-made panels for a player who still has the old ones. */
  let {
    recaps,
    cockpitBusy,
    onclose
  }: {
    recaps: readonly Recap[];
    /** Cockpit panels are being edited here: they are not changed under the editor. */
    cockpitBusy: boolean;
    /** CLOSE or Esc: not shown again unasked (SETTINGS opens it again). */
    onclose: () => void;
  } = $props();

  type Profile = { name: string; controls: CockpitControls };
  /** The profiles with old ready-made panels. */
  let profiles = $state.raw<Profile[]>([]);
  let busy = $state(false);
  let message = $state("");
  let failed = $state(false);

  const fresh = $derived([...new Set(profiles.flatMap(({ controls }) => newPresets(controls).map((preset) => preset.title)))]);

  async function call(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await fetch(path, body === undefined
      ? { cache: "no-store" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async function readProfiles(): Promise<Profile[]> {
    const read = async (name: string) => call(`/api/controls?profile=${encodeURIComponent(name)}`);
    const first = await read(DEFAULT_PROFILE);
    const all: Profile[] = [{ name: DEFAULT_PROFILE, controls: first.controls as CockpitControls }];
    for (const name of parseProfileInfo(first).ships) all.push({ name, controls: (await read(name)).controls as CockpitControls });
    return all.filter(({ controls }) => oldPanels(controls).length > 0);
  }

  async function change(replace: boolean) {
    busy = true;
    failed = false;
    message = "";
    try {
      // Read again: a panel may have been saved in another window since this screen opened.
      const current = await readProfiles();
      if (!replace && !current.every(({ controls }) => roomFor(controls))) throw new Error("There is no room for more panels: delete some, or replace the old ones.");
      // Every old panel is in a file before anything is changed.
      if (replace) {
        for (const panel of current.flatMap(({ controls }) => oldPanels(controls))) await call("/api/panels/export", { panel });
      }
      // No X-Client-Id: the cockpit of this window reads them again too.
      for (const { name, controls } of current) await call("/api/controls", { profile: name, controls: withNewPanels(controls, replace, TEMPLATES) });
      message = replace
        ? "Done: the new panels are in your cockpit. The old ones are saved as files: EDIT PANELS → + PANEL → IMPORT FROM FILE brings one back (folder saves\\panels, in SETTINGS → HELP → YOUR FILES)."
        : "Done: the new panels are in your cockpit, after yours.";
      profiles = [];
    } catch (problem) {
      failed = true;
      message = problem instanceof Error ? problem.message : String(problem);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    // Without an answer, the recap shows alone: + PANEL has the new panels too.
    readProfiles().then((found) => (profiles = found), () => {});
  });
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && !event.defaultPrevented && !busy) { event.preventDefault(); onclose(); } }} />

<div class="news-backdrop" role="presentation">
  <div class="news-panel" role="dialog" aria-modal="true" aria-labelledby="news-title">
    <h2 id="news-title">WHAT'S NEW</h2>

    <div class="news-body">
      {#each recaps as recap (recap.version)}
        <section>
          <h3>VERSION {recap.version}</h3>
          <ul>
            {#each recap.items as item (item.name)}
              <li><b>{item.name}</b><span>{item.text}</span></li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>

    {#if profiles.length > 0 || message}
      <section class="panels" aria-label="Your cockpit panels">
        <h3>YOUR COCKPIT PANELS</h3>
        {#if profiles.length > 0}
          <p>You still have old ready-made panels:</p>
          <ul class="old">
            {#each profiles as { name, controls } (name)}
              <li><b>{profileLabel(name)}</b> {oldPanels(controls).map((panel) => panel.title).join(" · ")}</li>
            {/each}
          </ul>
          <p class="muted">
            {#if fresh.length > 0}
              REPLACE puts {fresh.join(" and ")} in their place, and saves the old ones as files first. ADD keeps them and puts the new ones after. Your other panels do not change. The new panels use the game's default keys: if you changed one, pick the button in EDIT PANELS, then FROM GAME.
            {:else}
              You already have the new ones. REPLACE takes the old ones out, and saves them as files first. Your other panels do not change.
            {/if}
          </p>
          <div class="row">
            <button class="button accent-button" disabled={busy || cockpitBusy} onclick={() => change(true)}>REPLACE THE OLD ONES</button>
            {#if fresh.length > 0}
              <button class="button" disabled={busy || cockpitBusy} onclick={() => change(false)}>ADD THE NEW ONES</button>
            {/if}
          </div>
          {#if cockpitBusy}<p class="muted">Save or finish editing your cockpit panels first.</p>{/if}
        {/if}
        {#if message}<p class={failed ? "error" : "good"} role="status">{message}</p>{/if}
      </section>
    {/if}

    <footer>
      <a class="button" href={RELEASES} target="_blank" rel="noreferrer">FULL NOTES</a>
      <button class="button" class:accent-button={profiles.length === 0} disabled={busy} onclick={onclose}>{profiles.length > 0 ? "KEEP MY PANELS AND CLOSE" : "CLOSE"}</button>
    </footer>
  </div>
</div>

<style>
  .news-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(8 8 6 / 72%);
  }

  .news-panel {
    display: flex;
    flex-direction: column;
    width: min(680px, 100%);
    max-height: calc(100vh - 32px);
    gap: 14px;
    padding: 20px;
    border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  /* The recap scrolls in a small window; the panels' question and the buttons stay in sight. */
  .news-body {
    display: grid;
    min-height: 90px;
    gap: 16px;
    padding-right: 8px;
    overflow-y: auto;
  }

  h2,
  h3,
  p {
    margin: 0;
  }

  h2,
  h3 {
    letter-spacing: 0.12em;
  }

  h2 {
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 1.05rem;
    font-weight: var(--display-weight);
  }

  h3 {
    font-size: 0.8rem;
  }

  section {
    display: grid;
    gap: 10px;
  }

  ul {
    display: grid;
    gap: 9px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .news-body li {
    display: grid;
    gap: 2px;
  }

  .news-body li b {
    color: var(--accent);
    font-size: 0.78rem;
    letter-spacing: 0.06em;
  }

  .news-body li span,
  .panels p {
    font-size: 0.85rem;
  }

  .news-body li span,
  .panels .muted {
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
  }

  .panels,
  footer {
    padding-top: 12px;
    border-top: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
  }

  .old {
    max-height: 96px;
    gap: 4px;
    overflow-y: auto;
    font: 0.78rem var(--font-mono);
  }

  .old b {
    color: var(--accent);
  }

  .panels .good {
    color: var(--signal);
  }

  .panels .error {
    color: var(--error);
  }

  .row,
  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  footer {
    justify-content: flex-end;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }
</style>
