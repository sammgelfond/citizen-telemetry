<script lang="ts">
  import { planet } from "./planets";

  /** A planet or a moon, on nothing, in the light it is given. Nothing until it is drawn, nor without the game's files. */
  let { name, size, light = [-0.62, -0.5, 0.55] }: { name: string; size: number; light?: readonly number[] } = $props();

  let src = $state<string | null>(null);
  /** The colour of the air, or of the dust, around those that have some. */
  const AIR: Readonly<Record<string, string>> = {
    Cellin: "#b9bcc6",
    Yela: "#a9cfe8",
    Lyria: "#c3b9e0",
    Wala: "#a8cfc0",
    Hurston: "#d8a871",
    Crusader: "#e8b7a0",
    microTech: "#9fd0f2",
    ArcCorp: "#d79a72",
    Daymar: "#d9b48a"
  };

  $effect(() => {
    let gone = false;
    void planet({ name, size, lit: { light: [...light], air: AIR[name], gas: name === "Crusader", fine: size > 400 } }).then((found) => {
      if (!gone) src = found;
    });
    return () => {
      gone = true;
    };
  });
</script>

{#if src}<img {src} alt="" draggable="false" />{/if}

<style>
  img {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
