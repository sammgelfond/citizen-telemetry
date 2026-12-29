<script lang="ts">
  import { onDestroy } from "svelte";
  import TitleFace from "./TitleFace.svelte";
  import {
    MAX_TITLE_SOUND_BYTES, TITLE_ACROSS, TITLE_DOWN, TITLE_INKS, TITLE_SIZES, TITLE_SOUNDS, TITLE_STAYS, TITLE_STYLES, TITLE_UNDER, titleSoundUrl,
    type Title, type TitleChoices, type TitleSize, type TitleSound
  } from "./titles";

  /** In the HUDS tab: TITLES, the name of the place reached or of the ship entered, or what was earned, a few seconds over the game. */
  let {
    choices,
    available,
    place,
    ship,
    reward,
    picture,
    soundsOn,
    onchange,
    onsee
  }: {
    choices: TitleChoices;
    /** The desktop app: it opens windows. */
    available: boolean;
    /** The examples. */
    place: Title;
    ship: Title;
    reward: Title;
    /** The example place's. */
    picture: string | null;
    /** ALERTS & SOUNDS → SOUNDS ON. */
    soundsOn: boolean;
    onchange: (next: TitleChoices) => void;
    /** Show it on the picture of the screen. */
    onsee: (title: Title, choices: TitleChoices) => void;
  } = $props();

  const SORTS = [
    { id: "cities", label: "Cities", hint: "Orison, Lorville…" },
    { id: "stations", label: "Stations", hint: "Port Tressler, Grim HEX…" },
    { id: "worlds", label: "Planets, moons and systems", hint: "at the end of a jump" },
    { id: "outposts", label: "Outposts", hint: "often, if you deliver" },
    { id: "law", label: "Say whose law it is", hint: "Law: Hurston Dynamics" }
  ] as const;
  const SHIPS = [
    { id: "ships", label: "The ship you get into", hint: "Marauder · Drake, Medium Fighter" },
    { id: "low", label: "What is low in it", hint: "Hydrogen 22 %, hull 40 %" }
  ] as const;

  const REWARDS = [
    { id: "missions", label: "A mission you complete", hint: "+45,000 aUEC · its name" },
    { id: "items", label: "The items it gives", hint: "4 MG Scrip" },
    { id: "blueprints", label: "A blueprint you receive", hint: "its name" }
  ] as const;

  let volume = $state<number | null>(null);
  let problem = $state("");
  let mine = $state("");
  let fileInput = $state<HTMLInputElement | undefined>();
  let playing: HTMLAudioElement | null = null;
  let last: Title["kind"] = "place";

  onDestroy(() => playing?.pause());

  async function ownSound(): Promise<{ name: string; data: string } | null> {
    const found = await (await fetch("/api/titles/sound")).json();
    return found && typeof found.data === "string" ? found : null;
  }

  $effect(() => {
    if (choices.sound === "mine" && !mine) void ownSound().then((found) => (mine = found?.name ?? ""), () => undefined);
  });

  /** One at a time: the one before stops. */
  async function hear(kind: Title["kind"], { sound, volume }: TitleChoices = choices): Promise<void> {
    playing?.pause();
    playing = null;
    const url = sound === "mine" ? (await ownSound().catch(() => null))?.data : titleSoundUrl(sound, kind);
    if (!url) return;
    playing = new Audio(url);
    playing.volume = volume / 100;
    await playing.play().catch((reason) => (problem = `This sound could not be played: ${reason instanceof Error ? reason.message : reason}`));
  }

  function see(kind: Title["kind"], next: TitleChoices = choices): void {
    last = kind;
    onsee(kind === "ship" ? ship : kind === "place" ? place : reward, next);
  }

  function change(part: Partial<TitleChoices>, kind = last): void {
    problem = "";
    const next = { ...choices, ...part };
    onchange(next);
    if (next.enabled) see(kind, next);
  }

  function pickSound(sound: TitleSound): void {
    if (sound === "mine") return void fileInput?.click();
    change({ sound });
    void hear(last, { ...choices, sound });
  }

  async function readFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    problem = "";
    if (file.size > MAX_TITLE_SOUND_BYTES) return void (problem = "This file is too big: 1.5 MB at most.");
    try {
      const data = await new Promise<string>((done, failed) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result));
        reader.onerror = () => failed(reader.error);
        reader.readAsDataURL(file);
      });
      const response = await fetch("/api/titles/sound", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, data }) });
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof answer.error === "string" ? answer.error : `Request failed (${response.status}).`);
      mine = file.name;
      change({ sound: "mine" });
      void hear(last, { ...choices, sound: "mine" });
    } catch (reason) {
      problem = reason instanceof Error ? reason.message : String(reason);
    }
  }
</script>

{#snippet pick(label: string, list: readonly { id: string; label: string }[], value: string, set: (id: string) => void)}
  <div class="pick" role="group" aria-label={label}>
    {#each list as one (one.id)}<button class:on={one.id === value} aria-pressed={one.id === value} onclick={() => set(one.id)}>{one.label}</button>{/each}
  </div>
{/snippet}

{#snippet ticks(list: readonly { id: keyof TitleChoices; label: string; hint: string }[], kind: Title["kind"])}
  <div class="ticks">
    {#each list as { id, label, hint } (id)}
      <label><input type="checkbox" checked={choices[id] === true} onchange={(event) => change({ [id]: event.currentTarget.checked }, kind)} />{label}<small>{hint}</small></label>
    {/each}
  </div>
{/snippet}

<section class="titles" aria-label="Titles">
  <header>
    <input class="switch" type="checkbox" role="switch" checked={choices.enabled} disabled={!available} aria-label="Show the titles over the game" onchange={(event) => change({ enabled: event.currentTarget.checked })} />
    <h3>TITLES</h3>
    {#if choices.enabled}
      <button class="button" title="Show the title of a place on the picture of your screen" onclick={() => { see("place"); void hear("place"); }}>▶ PLACE</button>
      <button class="button" title="Show the title of a ship on the picture of your screen" onclick={() => { see("ship"); void hear("ship"); }}>▶ SHIP</button>
      <button class="button" title="Show the title of a completed mission on the picture of your screen" onclick={() => { see("mission"); void hear("mission"); }}>▶ REWARD</button>
    {/if}
  </header>
  <div class="inside">
    <p>The name of the place you reach or of the ship you get into, and what you have just earned, a few seconds over the game.{#if !available}{" "}Only in the desktop app.{/if}</p>
    {#if choices.enabled}
      <div class="styles" role="group" aria-label="Style">
        {#each TITLE_STYLES as style (style.id)}
          <button class:on={choices.style === style.id} aria-pressed={choices.style === style.id} onclick={() => change({ style: style.id, x: style.x, y: style.y })}>
            <span class="tile hud-scene" aria-hidden="true">
              <TitleFace title={place} choices={{ ...choices, style: style.id, x: style.x, y: "middle", size: "m", under: "planet", law: false }} {picture} still unit="2.1cqw" />
            </span>
            {style.label}
          </button>
        {/each}
      </div>

      <div class="row">
        <div class="field">
          <span>WHERE</span>
          <div class="nine" role="group" aria-label="Where on the screen">
            {#each TITLE_DOWN as y (y)}
              {#each TITLE_ACROSS as x (x)}
                <button class:on={choices.x === x && choices.y === y} aria-pressed={choices.x === x && choices.y === y} aria-label={`${y === "low" ? "bottom" : y} ${x}`} title={`${y === "low" ? "bottom" : y} ${x}`} onclick={() => change({ x, y })}></button>
              {/each}
            {/each}
          </div>
        </div>
        <div class="field">
          <span>SIZE</span>
          {@render pick("Size", Object.keys(TITLE_SIZES).map((id) => ({ id, label: id.toUpperCase() })), choices.size, (size) => change({ size: size as TitleSize }))}
        </div>
        <div class="field">
          <span>STAYS</span>
          {@render pick("Stays", TITLE_STAYS.map((stay) => ({ id: String(stay), label: `${stay} S` })), String(choices.stay), (stay) => change({ stay: Number(stay) }))}
        </div>
        <div class="field">
          <span>COLOUR</span>
          {@render pick("Colour", TITLE_INKS, choices.ink, (ink) => change({ ink: ink as TitleChoices["ink"] }))}
        </div>
      </div>

      <div class="field">
        <span>SOUND · ONE FOR SHIPS, ONE FOR THE REST</span>
        {@render pick("Sound", TITLE_SOUNDS, choices.sound, (sound) => pickSound(sound as TitleSound))}
        <input bind:this={fileInput} type="file" accept="audio/*" hidden onchange={readFile} />
        {#if choices.sound !== "off"}
          <label class="volume">
            VOLUME
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={volume ?? choices.volume}
              oninput={(event) => (volume = event.currentTarget.valueAsNumber)}
              onchange={(event) => { const next = event.currentTarget.valueAsNumber; volume = null; onchange({ ...choices, volume: next }); void hear(last, { ...choices, volume: next }); }}
            />
            <b>{volume ?? choices.volume}%</b>
            {#if choices.sound === "mine" && mine}<em title={mine}>{mine}</em>{/if}
          </label>
          {#if !soundsOn}<p class="care">SOUNDS OFF in ALERTS & SOUNDS: the titles are silent too.</p>{/if}
        {/if}
        {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      </div>

      <div class="field">
        <span>UNDER THE NAME</span>
        {@render pick("Under the name", TITLE_UNDER, choices.under, (under) => change({ under: under as TitleChoices["under"] }))}
      </div>
      <div class="field"><span>PLACES</span>{@render ticks(SORTS, "place")}</div>
      <div class="field"><span>SHIPS</span>{@render ticks(SHIPS, "ship")}</div>
      <div class="field"><span>REWARDS</span>{@render ticks(REWARDS, "mission")}</div>
      <p>A ship shows each time you sit in it. The same place waits 10 minutes before it comes back. If you stream your whole screen, your viewers see where you are and what you earn.</p>
    {/if}
  </div>
</section>

<style>
  .titles {
    min-width: 0;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
  }

  header {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 42px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--edge);
    border-radius: calc(5px * var(--round)) calc(5px * var(--round)) 0 0;
    background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 5%, var(--panel-raised)), var(--panel));
  }

  h3 {
    margin: 0 auto 0 0;
    color: var(--accent);
    font: var(--display-weight) 0.82rem var(--font-display);
    letter-spacing: 0.1em;
  }

  header .button {
    padding-inline: 10px;
  }

  .inside {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 12px;
  }

  p {
    margin: 0;
    color: var(--muted);
    font: 0.78rem/1.45 var(--font-ui);
  }

  .care {
    color: var(--warning);
  }

  .problem {
    color: var(--error);
  }

  .switch {
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: 10px;
    appearance: none;
    background: var(--panel-deep);
    cursor: pointer;
  }

  .switch::after {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--muted);
    content: "";
  }

  .switch:checked {
    border-color: var(--ink-good-edge);
    background: color-mix(in srgb, var(--signal) 20%, transparent);
  }

  .switch:checked::after {
    left: 19px;
    background: var(--signal);
  }

  .switch:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .styles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .styles > button {
    display: grid;
    overflow: hidden;
    padding: 0 0 7px;
    border: 1px solid var(--edge);
    border-radius: calc(5px * var(--round));
    background: none;
    color: var(--muted);
    cursor: pointer;
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
    text-align: center;
  }

  .styles > button.on {
    border-color: var(--accent);
    color: var(--accent-bright);
    outline: 1px solid var(--accent);
  }

  .tile {
    position: relative;
    display: block;
    overflow: hidden;
    margin-bottom: 7px;
    aspect-ratio: 16 / 7;
    container-type: size;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 16px;
  }

  .field {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: 6px;
  }

  .field > span {
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .nine {
    display: grid;
    grid-template-columns: repeat(3, 34px);
    gap: 3px;
    padding: 4px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
  }

  .nine button {
    height: 19px;
    padding: 0;
    border: 1px solid var(--edge);
    border-radius: calc(2px * var(--round));
    background: none;
    cursor: pointer;
  }

  .nine button.on {
    border-color: var(--accent);
    background: var(--accent);
  }

  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .pick button {
    padding: 6px 9px;
    border: 1px solid var(--edge);
    border-radius: calc(4px * var(--round));
    background: var(--panel-deep);
    color: var(--muted);
    cursor: pointer;
    font: 700 0.68rem var(--font-mono);
    letter-spacing: 0.04em;
  }

  .pick button:hover {
    color: var(--text);
  }

  .pick button.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, var(--panel-deep));
    color: var(--accent-bright);
  }

  .volume {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    color: var(--muted);
    font: 700 0.68rem var(--font-mono);
  }

  .volume input {
    width: 130px;
    flex: none;
    accent-color: var(--accent);
  }

  .volume b {
    min-width: 40px;
    color: var(--text);
  }

  .volume em {
    overflow: hidden;
    min-width: 0;
    font-style: normal;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ticks {
    display: grid;
    width: 100%;
  }

  .ticks label {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 32px;
    border-top: 1px solid var(--edge-soft);
    cursor: pointer;
    font: 600 0.84rem var(--font-ui);
  }

  .ticks label:first-child {
    border-top: 0;
  }

  .ticks input {
    margin: 0;
    accent-color: var(--accent);
  }

  .ticks small {
    margin-left: auto;
    color: var(--muted);
    font: 0.74rem var(--font-ui);
    text-align: right;
  }

  button:focus-visible,
  .switch:focus-visible {
    outline: 2px solid var(--accent-bright);
    outline-offset: 2px;
  }
</style>
