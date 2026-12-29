<script lang="ts" module>
  import type { CardName as Name, InstrumentName } from "../cards";

  const DRAWN: readonly (Name | InstrumentName | null)[] = ["flight", "ship-shields", "ship-systems"];
  export const isDrawn = (card: Name | InstrumentName | null): card is Name => DRAWN.includes(card);
</script>

<script lang="ts">
  import type { CardData, CardName } from "../cards";
  import { read } from "../mfd/model";
  import Flight from "./Flight.svelte";
  import Ship from "./Ship.svelte";
  import type { Skin } from "./skin";
  import Systems from "./Systems.svelte";

  /** The cards drawn again for these looks (isDrawn); the others keep their drawing, in its colours and letters. */
  let {
    card,
    skin,
    values,
    data,
    flat,
    zones,
    onzone
  }: {
    card: CardName;
    skin: Skin;
    values: Record<string, unknown>;
    data: CardData;
    /** In a HUD: the ship stays flat, nothing in 3D over the game. */
    flat: boolean;
    zones: Record<string, { title: string; disabled: boolean }>;
    onzone: (id: string) => void;
  } = $props();
  const m = $derived(read(values, data));
</script>

<div class="skin-face">
  {#if card === "flight"}<Flight {m} {skin} />{:else if card === "ship-shields"}<Ship {m} {skin} {flat} />{:else}<Systems {m} {skin} {zones} {onzone} />{/if}
</div>
