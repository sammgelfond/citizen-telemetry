<script lang="ts">
  import { setContext } from "svelte";
  import { PAGE, toHud, type Dashboard } from "../dashboards";
  import HudFace from "../HudFace.svelte";
  import { FOLLOW, type Follow, type FollowContext } from "../mfd/follow.svelte";
  import Backdrop from "./Backdrop.svelte";

  /** A dashboard as it shows: laid out for a wide window, then grown or shrunk with the player's. It fills its parent. */
  let {
    dashboard,
    values,
    live,
    follow = null
  }: {
    dashboard: Dashboard;
    values: Record<string, unknown>;
    /** Values are arriving from the game; otherwise the instruments are dimmed. */
    live: boolean;
    /** Its screens may change by themselves; not in a small picture of it. */
    follow?: Follow | null;
  } = $props();

  setContext<FollowContext>(FOLLOW, {
    get it() {
      return follow;
    }
  });

  let width = $state(0);
  let height = $state(0);
  const zoom = $derived(width && height ? Math.min(width / PAGE.width, height / PAGE.height) : 1);
</script>

<div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
  <Backdrop back={dashboard.back} {values} />
  {#if width}
    <div class="over" style={`width:${width / zoom}px;height:${height / zoom}px;zoom:${zoom}`}>
      <HudFace hud={toHud(dashboard)} {values} {live} tags={false} />
    </div>
  {/if}
</div>

<style>
  .stage {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .over {
    position: absolute;
    top: 0;
    left: 0;
    box-sizing: border-box;
    padding: 14px;
  }
  .stage :global(.hud) {
    border: 0;
    overflow: visible !important;
  }
  .stage :global(.ruled) {
    border: 0;
  }
  .stage :global(.cell > *) {
    overflow: visible !important;
  }
</style>
