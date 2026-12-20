<script lang="ts">
  import { onMount } from "svelte";
  import SearchSelect, { type SearchGroup } from "./SearchSelect.svelte";
  import { bindGroups, bindOption, keyText, parseGameBinds, type GameBind, type GameBinds } from "./cockpit";

  let { onpick }: { onpick: (bind: GameBind) => void } = $props();

  let binds = $state<GameBinds | null>(null);
  let loading = $state(false);
  let failed = $state("");
  /** Why the bind just picked cannot be used (mouse, unbound…). */
  let refused = $state("");

  // A searchable list: the first line is the prompt, then the player's binds, then the game's
  // groups. The search also reads the action's name, its group and its key.
  const groups = $derived.by((): SearchGroup[] => [
    { label: "", options: [{ value: "", label: loading ? "READING THE GAME KEYBINDS…" : "FROM GAME KEYBINDS…" }] },
    ...(binds
      ? bindGroups(binds).map((group) => ({
          label: group.label,
          options: group.binds.map((bind) => ({
            value: bind.action,
            label: bindOption(bind),
            search: `${bind.action} ${bind.group ?? ""} ${bind.key ? keyText(bind.key) : ""} ${bind.key?.doubleTap ? "double tap" : ""}`
          }))
        }))
      : [])
  ]);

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

  function pick(action: string) {
    const bind = binds?.actions.find((item) => item.action === action);
    if (!bind) return;
    refused = bind.key ? "" : `${bind.label}: ${bind.problem ?? "cannot be sent."}`;
    if (bind.key) onpick(bind);
  }
</script>

<div class="game-binds">
  <div class="game-binds-row">
    <div class="picker">
      <SearchSelect {groups} value="" onchange={pick} label="Use a key bound in Star Citizen" placeholder="Search actions, groups, keys…" />
    </div>
    {#if binds && binds.branches.length > 1}
      <select class="branch" aria-label="Game version" value={binds.branch} onchange={(event) => load(event.currentTarget.value)}>
        {#each binds.branches as branch (branch)}<option value={branch}>{branch}</option>{/each}
      </select>
    {/if}
  </div>
  {#if refused}
    <small class="problem">{refused}</small>
  {:else if failed || binds?.error}
    <small class="problem">{failed || binds?.error}</small>
  {:else if binds?.file && binds.defaultsSource === "game"}
    <small title={binds.file}>Your {binds.branch} keybinds, with the game's own defaults ({binds.defaultsVersion}).</small>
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

  .picker {
    flex: 1 1 auto;
    min-width: 0;
  }

  select {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    min-height: 30px;
    padding: 0 8px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--text);
    font: 600 0.7rem var(--font-mono);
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
