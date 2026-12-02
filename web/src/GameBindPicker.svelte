<script lang="ts">
  import { onMount } from "svelte";
  import { bindOption, parseGameBinds, type GameBind, type GameBinds } from "./cockpit";

  let { onpick }: { onpick: (bind: GameBind) => void } = $props();

  let binds = $state<GameBinds | null>(null);
  let loading = $state(false);
  let failed = $state("");

  const yours = $derived(binds?.actions.filter((bind) => bind.source === "yours") ?? []);
  const defaults = $derived(binds?.actions.filter((bind) => bind.source === "default") ?? []);

  // Read the file again each time the picker appears: binds changed in the game show up.
  onMount(() => {
    void load(null);
  });

  async function load(branch: string | null) {
    loading = true;
    failed = "";
    try {
      const response = await fetch(branch ? `/api/keybinds?branch=${encodeURIComponent(branch)}` : "/api/keybinds");
      if (!response.ok) throw new Error("Could not read the game keybinds.");
      binds = parseGameBinds(await response.json());
    } catch (error) {
      failed = error instanceof Error ? error.message : String(error);
    } finally {
      loading = false;
    }
  }

  function pick(event: Event & { currentTarget: HTMLSelectElement }) {
    const bind = binds?.actions.find((item) => item.action === event.currentTarget.value);
    event.currentTarget.value = "";
    if (bind?.key) onpick(bind);
  }
</script>

<div class="game-binds">
  <div class="game-binds-row">
    <select aria-label="Use a key bound in Star Citizen" onchange={pick} disabled={loading || !binds}>
      <option value="">{loading ? "READING THE GAME KEYBINDS…" : "FROM GAME KEYBINDS…"}</option>
      {#if yours.length}
        <optgroup label="YOUR BINDS">
          {#each yours as bind (bind.action)}
            <option value={bind.action} disabled={!bind.key}>{bindOption(bind)}</option>
          {/each}
        </optgroup>
      {/if}
      {#if defaults.length}
        <optgroup label={`GAME DEFAULTS · ${binds?.defaultsVersion} · CHECK IN GAME`}>
          {#each defaults as bind (bind.action)}
            <option value={bind.action} disabled={!bind.key}>{bindOption(bind)}</option>
          {/each}
        </optgroup>
      {/if}
    </select>
    {#if binds && binds.branches.length > 1}
      <select class="branch" aria-label="Game version" value={binds.branch} onchange={(event) => load(event.currentTarget.value)}>
        {#each binds.branches as branch (branch)}<option value={branch}>{branch}</option>{/each}
      </select>
    {/if}
  </div>
  {#if failed || binds?.error}
    <small class="problem">{failed || binds?.error}</small>
  {:else if binds?.file}
    <small title={binds.file}>Read from your {binds.branch} keybinds. Defaults may change with patches: check in Options → Keybindings.</small>
  {/if}
</div>

<style>
  .game-binds {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .game-binds-row {
    display: flex;
    gap: 6px;
    min-width: 0;
  }

  select {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    min-height: 30px;
    padding: 0 8px;
    border: 1px solid var(--edge);
    border-radius: 4px;
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.7rem "Cascadia Code", Consolas, monospace;
    text-overflow: ellipsis;
  }

  select.branch {
    flex: 0 0 auto;
    width: auto;
  }

  small {
    margin: 0;
    color: var(--muted);
    font-size: 0.74rem;
  }

  small.problem {
    color: var(--warning);
  }
</style>
