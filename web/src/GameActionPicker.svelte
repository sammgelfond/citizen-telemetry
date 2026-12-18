<script lang="ts">
  import { onMount } from "svelte";
  import SearchSelect, { type SearchGroup } from "./SearchSelect.svelte";
  import { gameActionGroups, gameActionLabel, parseGameActions, type GameAction, type GameActionList } from "./cockpit";

  /**
   * GAME ACTION: the in-game action a press sends instead of the key (Star Citizen 5.0), from the
   * list the game gives once connected. NONE keeps the key alone.
   */
  let {
    value,
    onpick,
    label = "Game action"
  }: {
    value: string | null;
    onpick: (action: GameAction | null) => void;
    label?: string;
  } = $props();

  let list = $state<GameActionList | null>(null);
  let failed = $state("");

  const groups = $derived.by((): SearchGroup[] => {
    const known = list?.actions ?? [];
    const none: SearchGroup = { label: "", options: [{ value: "", label: "NONE · USE THE KEY" }] };
    // A saved action the game no longer lists stays shown, so it is not lost silently.
    const missing: SearchGroup[] = value && !known.some((item) => item.action === value)
      ? [{ label: list?.actions ? "NOT IN THE GAME'S LIST" : "SAVED", options: [{ value, label: gameActionLabel(value) }] }]
      : [];
    return [
      none,
      ...missing,
      ...gameActionGroups(known).map((group) => ({
        label: group.label,
        options: group.actions.map((item) => ({
          value: item.action,
          label: `${gameActionLabel(item.action)}${item.holdable ? " · CAN HOLD" : ""}`,
          search: `${item.action} ${item.category}`
        }))
      }))
    ];
  });

  // Asked each time the picker appears: the list comes from the game once it is connected.
  onMount(async () => {
    try {
      const response = await fetch("/api/game-actions");
      if (!response.ok) throw new Error("Could not read the game's actions.");
      list = parseGameActions(await response.json());
    } catch (error) {
      failed = error instanceof Error ? error.message : String(error);
    }
  });

  function pick(action: string) {
    if (!action) return onpick(null);
    onpick(list?.actions?.find((item) => item.action === action) ?? { action, category: "", holdable: false });
  }
</script>

<div class="game-actions">
  <SearchSelect {groups} value={value ?? ""} onchange={pick} {label} placeholder="Search game actions…" />
  {#if failed}
    <small class="problem">{failed}</small>
  {:else if list && list.actions === null}
    <small>{list.problem ?? "Connect to the game (5.0 or later) to see the actions it allows."}</small>
  {:else if list?.problem}
    <small class="problem">{list.problem}</small>
  {/if}
</div>

<style>
  .game-actions {
    display: grid;
    gap: 4px;
    min-width: 0;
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
