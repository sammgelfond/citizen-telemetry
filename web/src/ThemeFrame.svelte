<script lang="ts">
  import { onMount } from "svelte";
  import { lookText, type Look } from "./themeShapes";

  /** A theme on the real cards of the DASHBOARD: a frame with a page of its own (ThemePreview.svelte), as a theme is put on a whole page. */
  let { look, trouble = false, shipImages = false, shipImagesCleared = 0 }: { look: Look; trouble?: boolean; shipImages?: boolean; shipImagesCleared?: number } = $props();

  /** The page is laid out as a window of this size, then scaled to its room. */
  const WIDTH = 1280;
  const HEIGHT = 780;
  let frame = $state<HTMLIFrameElement | null>(null);
  let ready = $state(false);
  let width = $state(0);

  onMount(() => {
    const listen = (event: MessageEvent) => {
      if (event.source === frame?.contentWindow && event.origin === location.origin && event.data === "look-ready") ready = true;
    };
    addEventListener("message", listen);
    return () => removeEventListener("message", listen);
  });
  $effect(() => {
    if (ready) frame?.contentWindow?.postMessage({ theme: lookText({ ...look, id: "look" }), trouble, shipImages, shipImagesCleared }, location.origin);
  });
</script>

<div bind:clientWidth={width} style={`aspect-ratio:${WIDTH}/${HEIGHT}`}>
  <iframe bind:this={frame} src="/?look" title="The theme on the dashboard" tabindex="-1" style={`width:${WIDTH}px;height:${HEIGHT}px;transform:scale(${width / WIDTH})`}></iframe>
</div>

<style>
  div {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
  }

  iframe {
    position: absolute;
    inset: 0;
    border: 0;
    pointer-events: none;
    transform-origin: 0 0;
  }
</style>
