<script lang="ts">
  import BarIcon from "../BarIcon.svelte";
  import type { CardData } from "../cards";
  import type { DashboardStyleId } from "../dashboardStyle";
  import DashboardsMenu from "./DashboardsMenu.svelte";
  import { desk } from "./desk.svelte";

  /** In the top bar of the DASHBOARD tab: DASHBOARDS ▾, and for one of the player's own EDIT. */
  let { style, onstyle, values, data }: {
    style: DashboardStyleId;
    onstyle: (style: DashboardStyleId) => void;
    values: Record<string, unknown>;
    data: CardData;
  } = $props();

  let menu = $state<HTMLElement>();
  const editing = $derived(desk.page === "edit");
  // Closed by what was chosen in it; the browser closes it for a click elsewhere or Esc.
  $effect(() => {
    if (!desk.menu && menu?.matches(":popover-open")) menu.hidePopover();
  });
  $effect(() => () => {
    desk.menu = false;
  });
</script>

<button
  class="button dashboards-button"
  popovertarget="dashboards-menu"
  aria-label="Dashboards"
  disabled={editing}
  title={editing ? "Finish editing first" : "ORIGINAL, BRIDGE and your own"}
><BarIcon name="dashboards" /><span class="name">&nbsp;DASHBOARDS ▾</span></button>
<div class="menu" id="dashboards-menu" popover bind:this={menu} ontoggle={(event) => (desk.menu = event.newState === "open")}>
  {#if desk.menu}<DashboardsMenu {style} {onstyle} {values} {data} />{/if}
</div>
{#if desk.page === "show" && desk.shown && !desk.trying}
  <button class="button accent-button" data-tour="layout" title="Change its instruments, their place and what is behind them" onclick={() => (desk.page = "edit")}><BarIcon name="edit" /><span class="wide-only">&nbsp;EDIT</span></button>
{/if}

<style>
  .menu {
    position: fixed;
    inset: 52px 14px auto auto;
    box-sizing: border-box;
    width: min(640px, calc(100vw - 28px));
    max-height: calc(100vh - 66px);
    margin: 0;
    padding: 14px;
    overflow: auto;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel-raised);
    box-shadow: 0 24px 60px #000b;
    color: var(--text);
  }
  .menu:popover-open {
    display: grid;
    gap: 12px;
  }
</style>
