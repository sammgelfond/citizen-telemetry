<script lang="ts">
  import { getContext, untrack } from "svelte";
  import type { CardData, InstrumentName } from "../cards";
  import type { CockpitButton } from "../cockpit";
  import { pageOf, skinOf } from "../dashboards";
  import { FOLLOW, type FollowContext } from "./follow.svelte";
  import Jet from "./Jet.svelte";
  import JetBits from "./JetBits.svelte";
  import { read } from "./model";
  import type { Page } from "./pages";
  import Sc from "./Sc.svelte";
  import ScBits from "./ScBits.svelte";
  import { worn } from "./worn.svelte";

  /** An instrument made of screens ("dash-jet-screen", "dash-sc-lamps"…). The page a screen was left on is kept while it shows. */
  let { button, card, values, data }: { button: CockpitButton; card: InstrumentName; values: Record<string, unknown>; data: CardData } = $props();

  const skin = $derived(skinOf(card) ?? "jet");
  const kind = $derived(card.slice(`dash-${skin}-`.length));
  const model = $derived(read(values, data));
  const first = $derived(pageOf(button));
  let turned = $state<Page | null>(null);
  // Another page to open on (the editor): the one turned to is forgotten.
  let opened = untrack(() => first);
  $effect.pre(() => {
    if (opened === first) return;
    opened = first;
    turned = null;
  });
  const own = $derived(turned ?? first);

  // The option of a dashboard: this screen may turn to another page for a moment. A press here takes it back.
  const follow = getContext<FollowContext | undefined>(FOLLOW)?.it ?? null;
  const helping = $derived(follow && kind === "screen" && follow.target === button.id ? follow.page : null);
  const page = $derived(helping ?? own);
  $effect(() => {
    if (!follow || kind !== "screen") return;
    const [id, left] = [button.id, own];
    untrack(() => {
      if (follow.own[id] !== left) follow.own[id] = left;
    });
  });

  function choose(next: Page) {
    if (next !== page) follow?.pressed(page);
    turned = next;
  }
</script>

<div class="mfd" style={worn.look.vars}>
  {#if skin === "jet"}
    {#if kind === "screen"}<Jet m={model} {page} tint={worn.look.ship} auto={helping !== null} onpage={choose} />{:else}<JetBits m={model} kind={kind as "lamps"} />{/if}
  {:else if kind === "screen"}
    <Sc m={model} {page} tint={worn.look.ship} vars={worn.look.vars} auto={helping !== null} onpage={choose} />
  {:else}
    <ScBits m={model} kind={kind as "lamps"} tint={worn.look.ship} skin={worn.look.sel} side={button.piece?.side ?? "left"} />
  {/if}
</div>

<style>
  .mfd {
    width: 100%;
    height: 100%;
  }
</style>
