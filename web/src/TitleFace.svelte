<script lang="ts">
  import { nameScale, noteText, TITLE_SIZES, underText, type Title, type TitleChoices } from "./titles";

  /**
   * A title as it shows over the game, in an element as large as the screen (or its picture on the HUDS page). Its sizes
   * are in hundredths of the screen's width, for a screen 16 wide and 9 high.
   */
  let {
    title,
    choices,
    picture = null,
    still = false,
    unit = "min(1cqw, 1.7778cqh)"
  }: {
    title: Title;
    choices: TitleChoices;
    /** Of the PICTURE style, once drawn. */
    picture?: string | null;
    /** Without any movement; the title then stays. */
    still?: boolean;
    /** One hundredth of the screen's width. */
    unit?: string;
  } = $props();

  const style = $derived(choices.style);
  const size = $derived(TITLE_SIZES[choices.size]);
  const under = $derived(underText(title, choices));
  const note = $derived(noteText(title, choices));
  const fit = $derived(nameScale(title.name, style, size));
</script>

{#snippet lines()}
  <span class="name" class:asis={title.kind === "mission"}>{title.name}</span>
  {#if style === "cinema" && under}<i></i>{/if}
  {#if under}<span class="under">{under}</span>{/if}
  {#if note}<span class="note" class:warning={note.warning}>{note.text}</span>{/if}
{/snippet}

<!-- One letter after the other, as a typewriter does. -->
{#snippet typed(text: string, from: number)}{#each [...text] as letter, index (index)}<b style={`--at:${from + index}`}>{letter === " " ? "\u00a0" : letter}</b>{/each}{/snippet}

<div class="screen {choices.x} {choices.y}" class:mine={choices.ink === "theme"} class:still style={`--unit:${unit};--size:${size};--fit:${fit.toFixed(3)};--stay:${choices.stay}s`}>
  <div class="title {style}" role="img" aria-label={[title.name, under, note?.text].filter(Boolean).join(", ")}>
    {#if style === "report"}
      <i></i><span class="texts">{@render lines()}</span>
    {:else if style === "picture"}
      <span class="ball" class:none={!picture} class:ship={title.kind === "ship"}>{#if picture}<img src={picture} alt="" />{/if}</span><span>{@render lines()}</span>
    {:else if style === "dateline"}
      <span class="name" class:asis={title.kind === "mission"}>{@render typed(title.name, 0)}</span>
      {#if under}<span class="under">{@render typed(under, title.name.length + 6)}</span>{/if}
      {#if note}<span class="note" class:warning={note.warning}>{@render typed(note.text, title.name.length + under.length + 12)}</span>{/if}
    {:else}
      {@render lines()}
    {/if}
  </div>
</div>

<style>
  .screen {
    --ink: #fff;
    position: absolute;
    inset: 0;
    display: flex;
    padding: calc(7 * var(--unit)) calc(5 * var(--unit));
    pointer-events: none;
    font-size: calc(var(--unit) * var(--size));
  }

  .mine {
    --ink: var(--accent-bright);
  }

  .top {
    align-items: flex-start;
  }

  .middle {
    align-items: center;
  }

  .low {
    align-items: flex-end;
  }

  .left {
    justify-content: flex-start;
    text-align: left;
  }

  .center {
    justify-content: center;
    text-align: center;
  }

  .right {
    justify-content: flex-end;
    text-align: right;
  }

  .title {
    position: relative;
    isolation: isolate;
    color: var(--ink);
    text-shadow: 0 0.1em 0.5em #000c, 0 0 0.1em #000a;
    white-space: nowrap;
    animation: appear 0.7s both, leave 0.9s var(--stay) both;
  }

  /* A soft shade: white letters also read over a bright planet. */
  .title::before {
    position: absolute;
    z-index: -1;
    inset: -4em -9em;
    background: radial-gradient(closest-side, #000b, #0006 55%, transparent);
    content: "";
  }

  .name,
  .under,
  .note {
    display: block;
  }

  .name {
    line-height: 1.05;
  }

  .name,
  .under {
    text-transform: uppercase;
  }

  /* "+45,000 aUEC" */
  .name.asis {
    text-transform: none;
  }

  .note {
    opacity: 0.75;
  }

  .note.warning {
    color: var(--warning);
    opacity: 1;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  @keyframes leave {
    to {
      opacity: 0;
    }
  }

  /* --- CINEMA: wide thin letters that come together --- */
  .cinema .name {
    margin-right: -0.3em;
    font: 300 calc(5.6em * var(--fit)) Jost, sans-serif;
    letter-spacing: 0.3em;
    animation: gather 2.6s cubic-bezier(0.1, 0.7, 0.2, 1) both;
  }

  @keyframes gather {
    from {
      letter-spacing: 0.55em;
      filter: blur(0.12em);
    }
  }

  .cinema i {
    display: block;
    width: 26em;
    max-width: 100%;
    height: 0.12em;
    margin: 1.1em auto 1em;
    background: linear-gradient(90deg, transparent, var(--ink), transparent);
    animation: grow 1.6s 0.3s cubic-bezier(0.1, 0.7, 0.2, 1) both;
  }

  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }

  .left .cinema i {
    margin-left: 0;
    background: linear-gradient(90deg, var(--ink), transparent);
  }

  .right .cinema i {
    margin-right: 0;
    background: linear-gradient(270deg, var(--ink), transparent);
  }

  .cinema .under {
    margin-right: -0.42em;
    font: 400 1.45em Jost, sans-serif;
    letter-spacing: 0.42em;
    animation: appear 1s 0.9s both;
  }

  .cinema .note {
    margin-top: 0.7em;
    font: 400 1.05em Jost, sans-serif;
    letter-spacing: 0.2em;
    animation: appear-soft 1s 1.3s both;
  }

  /* --- REPORT: a bar, then the text beside it --- */
  .report {
    display: flex;
    align-items: stretch;
    gap: 1.2em;
  }

  .right .report {
    flex-direction: row-reverse;
  }

  .report i {
    width: 0.45em;
    background: var(--accent);
    animation: rise 0.5s cubic-bezier(0.1, 0.7, 0.2, 1) both;
  }

  @keyframes rise {
    from {
      transform: scaleY(0);
    }
  }

  .texts {
    display: block;
    animation: wipe 0.8s 0.25s cubic-bezier(0.1, 0.7, 0.2, 1) both;
  }

  @keyframes wipe {
    from {
      clip-path: inset(-1em 100% -1em 0);
    }
    to {
      clip-path: inset(-1em -1em -1em 0);
    }
  }

  .report .name {
    font: 700 calc(4.6em * var(--fit)) Rajdhani, sans-serif;
    letter-spacing: 0.02em;
  }

  .report .under {
    font: 600 1.75em Rajdhani, sans-serif;
    letter-spacing: 0.1em;
  }

  .report .note {
    margin-top: 0.25em;
    font: 600 1.25em Rajdhani, sans-serif;
    letter-spacing: 0.05em;
  }

  /* --- DATELINE: typed letter by letter --- */
  .dateline {
    font-family: "Share Tech Mono", monospace;
    text-align: left;
  }

  .dateline .name {
    font-size: calc(3em * var(--fit));
  }

  .dateline .under {
    margin-top: 0.4em;
    font-size: 1.55em;
  }

  .dateline .note {
    margin-top: 0.4em;
    font-size: 1.25em;
  }

  .dateline b {
    font-weight: 400;
    opacity: 0;
    animation: type 0.01s calc(var(--at) * 42ms + 0.2s) forwards;
  }

  @keyframes type {
    to {
      opacity: 1;
    }
  }

  /* --- PICTURE: the planet, the station or the ship --- */
  .picture {
    display: flex;
    align-items: center;
    gap: 1.6em;
    text-align: left;
  }

  .right .picture {
    flex-direction: row-reverse;
    text-align: right;
  }

  .ball {
    position: relative;
    flex: none;
    width: 9em;
    height: 9em;
    animation: pop 0.9s cubic-bezier(0.1, 0.8, 0.2, 1) both;
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }

  .ball img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .ball::after {
    position: absolute;
    inset: -0.5em;
    border: 0.1em solid var(--ink);
    border-radius: 50%;
    clip-path: polygon(0 0, 100% 0, 100% 30%, 0 72%);
    content: "";
    opacity: 0.55;
  }

  .ball.ship img {
    transform: rotate(90deg);
  }

  .ball.ship::after {
    inset: -1em;
    clip-path: none;
    opacity: 0.35;
  }

  .ball.none::before {
    position: absolute;
    inset: 32%;
    border: 0.18em solid var(--ink);
    content: "";
    transform: rotate(45deg);
  }

  .picture .name {
    font: 600 calc(4em * var(--fit)) "Exo 2", sans-serif;
    letter-spacing: 0.04em;
    animation: slide 0.8s 0.25s cubic-bezier(0.1, 0.7, 0.2, 1) both;
  }

  .picture .under {
    margin-top: 0.3em;
    font: 400 1.6em "Exo 2", sans-serif;
    letter-spacing: 0.16em;
    animation: slide 0.8s 0.45s both;
  }

  .picture .note {
    margin-top: 0.35em;
    font: 400 1.2em "Exo 2", sans-serif;
    animation: slide-soft 0.8s 0.6s both;
  }

  .picture .note.warning,
  .cinema .note.warning {
    --most: 1;
  }

  @keyframes slide {
    from {
      opacity: 0;
      transform: translateX(-0.5em);
    }
  }

  @keyframes slide-soft {
    from {
      opacity: 0;
      transform: translateX(-0.5em);
    }
    to {
      opacity: var(--most, 0.75);
    }
  }

  @keyframes appear-soft {
    from {
      opacity: 0;
    }
    to {
      opacity: var(--most, 0.75);
    }
  }

  .still *,
  .still .title {
    animation: none;
  }

  .still .dateline b {
    opacity: 1;
  }
</style>
