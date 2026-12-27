<script lang="ts">
  import { onMount } from "svelte";
  import { applyAppTheme } from "./appThemes";
  import { motionMode } from "./motion";
  import TitleFace from "./TitleFace.svelte";
  import { titlePicture } from "./titlePicture";
  import { NO_TITLES, parseTitles, TITLE_BAND, titleSoundUrl, type Title, type TitleChoices } from "./titles";

  /**
   * The window of a title over the game (`?title`, opened by hud_windows.rs): it draws it, plays its sound, then has
   * itself closed. The window is a band of the screen: the face is laid out on the whole screen, of which this is a part.
   */
  let title = $state.raw<Title | null>(null);
  let choices = $state.raw<TitleChoices>(NO_TITLES);
  let picture = $state<string | null>(null);
  let still = $state(false);

  /** A picture that is slow to paint does not hold the name back. */
  const PICTURE_MS = 1200;
  const LEAVES_MS = 900;
  const FONTS: Record<TitleChoices["style"], string[]> = {
    cinema: ["300 20px Jost", "400 20px Jost"], report: ["700 20px Rajdhani", "600 20px Rajdhani"], dateline: ['20px "Share Tech Mono"'], picture: ['600 20px "Exo 2"', '400 20px "Exo 2"']
  };

  const wait = (ms: number) => new Promise<null>((done) => setTimeout(() => done(null), ms));

  async function play(kind: Title["kind"]): Promise<void> {
    if (choices.sound === "off" || choices.volume === 0) return;
    const url = choices.sound === "mine" ? (await (await fetch("/api/titles/sound")).json())?.data : titleSoundUrl(choices.sound, kind);
    if (typeof url !== "string") return;
    const audio = new Audio(url);
    audio.volume = choices.volume / 100;
    const over = new Promise((done) => {
      audio.onended = done;
      audio.onerror = done;
    });
    await audio.play();
    await over;
  }

  onMount(async () => {
    let number: unknown = null;
    try {
      const now = await (await fetch("/api/titles/now")).json();
      number = now.number;
      const next = now.title as Title | null;
      if (!next) return;
      applyAppTheme(document.documentElement, now.appTheme);
      choices = parseTitles(now.titles);
      still = motionMode(now.animations !== false, matchMedia("(prefers-reduced-motion: reduce)").matches) === "reduced";
      const drawn = choices.style === "picture" ? titlePicture(next, now.shipImages !== false, Number(now.shipImagesCleared) || 0).catch(() => null) : null;
      await Promise.all([...FONTS[choices.style].map((font) => document.fonts.load(font).catch(() => [])), Promise.race([drawn, wait(PICTURE_MS)])]);
      picture = drawn && (await Promise.race([drawn, wait(0)]));
      title = next;
      await Promise.all([wait(choices.stay * 1000 + LEAVES_MS), now.sound === false ? null : play(next.kind).catch(() => undefined)]);
      title = null;
    } finally {
      void fetch("/api/titles/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ number }) }).catch(() => undefined);
    }
  });

  const whole = 10000 / TITLE_BAND;
</script>

<div class="whole {choices.y}" style={`--whole:${whole}vh`}>
  {#if title}<TitleFace {title} {choices} {picture} {still} />{/if}
</div>

<style>
  :global(html.hud-window),
  :global(html.hud-window body) {
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: transparent;
    color-scheme: normal;
  }

  /* As large as the screen. */
  .whole {
    container-type: size;
    position: absolute;
    left: 0;
    width: 100vw;
    height: var(--whole);
  }

  .top {
    top: 0;
  }

  .middle {
    top: calc((100vh - var(--whole)) / 2);
  }

  .low {
    bottom: 0;
  }
</style>
