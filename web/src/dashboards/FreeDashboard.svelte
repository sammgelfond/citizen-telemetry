<script lang="ts">
  import { setContext, untrack } from "svelte";
  import { CARD_DATA, type CardData } from "../cards";
  import { fromHud, screensOf, toHud, type DashboardHud } from "../dashboards";
  import HudEditor from "../HudEditor.svelte";
  import type { Hud } from "../huds";
  import { Follow } from "../mfd/follow.svelte";
  import Phone from "../mfd/Phone.svelte";
  import type { AlertField } from "../alertRules";
  import { lookText, parseThemes, type MadeTheme } from "../themeShapes";
  import { dashboardTheme, desk } from "./desk.svelte";
  import Stack from "./Stack.svelte";
  import Stage from "./Stage.svelte";

  /** The DASHBOARD tab when one of the player's own dashboards is shown or edited. */
  let { values, data, fields, enumLabels, phone = null }: {
    values: Record<string, unknown>;
    data: CardData;
    fields: AlertField[];
    enumLabels: Record<string, string>;
    /** A phone or a tablet: whether it has the whole screen, and what leaves it or dims it. */
    phone?: { full: boolean; night: boolean; close: () => void; dim: () => void } | null;
  } = $props();

  setContext(CARD_DATA, {
    get data() {
      return data;
    }
  });

  const shown = $derived(desk.shown);

  // --- the room there is ------------------------------------------------------------------------------------------------

  let width = $state(0);
  let height = $state(0);
  let screenWidth = $state(0);
  let screenHeight = $state(0);
  /** Too small for the whole page: a phone, an upright tablet, a narrow window. A phone's own screen says it: its bars come and go. */
  const small = $derived.by(() => {
    const [w, h] = phone ? [screenWidth, screenHeight] : [width, height];
    return w > 0 && h > 0 && (w < 700 || h < 480 || h > w * 1.1);
  });
  const oneScreen = $derived(small && shown !== null && screensOf(shown).length > 0);
  $effect(() => {
    desk.bare = phone !== null && oneScreen;
  });
  $effect(() => () => {
    desk.bare = false;
  });

  // --- the theme worn while it is shown --------------------------------------------------------------------------------

  let themes = $state.raw<MadeTheme[]>([]);
  void fetch("/api/themes", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((raw) => (themes = parseThemes(raw)))
    .catch(() => {});
  /** The one picked in the editor, seen at once. */
  let editorTheme = $state<string | null>(null);
  const theme = $derived(desk.page === "edit" ? editorTheme : (shown?.theme ?? null));
  $effect(() => {
    // One the player made and deleted since: the app's own.
    const made = theme?.startsWith("theme-") ? themes.find((one) => one.id === theme) : null;
    dashboardTheme.set(made ? lookText(made) : theme?.startsWith("theme-") ? null : theme);
  });
  $effect(() => () => dashboardTheme.set(null));

  // --- SCREENS THAT CHANGE BY THEMSELVES ----------------------------------------------------------------------------------

  const follow = new Follow();
  $effect(() => {
    follow.screens = shown ? screensOf(shown).map((button) => button.id) : [];
  });
  $effect(() => {
    void shown?.id;
    untrack(() => follow.stop());
  });
  $effect(() => {
    const now = values;
    const auto = desk.page === "show" && data.live ? (shown?.auto ?? null) : null;
    untrack(() => follow.see(now, auto));
  });
  $effect(() => () => follow.stop());

  async function save(hud: Hud | DashboardHud) {
    if ("dash" in hud) await desk.keep(fromHud(hud));
  }
</script>

<svelte:window bind:innerWidth={screenWidth} bind:innerHeight={screenHeight} />

{#if desk.page === "edit" && desk.mine}
  {#key desk.mine.id}
    <HudEditor
      hud={toHud(desk.mine)}
      {values}
      {fields}
      {enumLabels}
      saving={desk.busy}
      onsave={save}
      oncancel={() => {
        desk.dirty = false;
        desk.page = "show";
      }}
      ondirty={(dirty) => (desk.dirty = dirty)}
      {themes}
      onwear={(id) => (editorTheme = id)}
    />
  {/key}
  {#if desk.message?.bad}<p class="said bad" role="alert">{desk.message.text}</p>{/if}
{:else if shown}
  <div class="free" class:on-phone={phone !== null} bind:clientWidth={width} bind:clientHeight={height}>
    {#if !width}
      <!-- Not measured yet. -->
    {:else if oneScreen}
      <Phone
        dashboard={shown}
        {values}
        {data}
        {follow}
        wide={width}
        tall={height}
        bar={phone?.full ? { close: phone.close, menu: () => (desk.menu = true), night: phone.night, dim: phone.dim } : null}
      />
    {:else if small}
      <Stack dashboard={shown} {values} live={data.live} />
    {:else}
      <Stage dashboard={shown} {values} live={data.live} {follow} />
    {/if}
    {#if shown.buttons.length === 0}<p class="none">{phone ? "EMPTY · FILL IT ON THE PC" : "EMPTY · PRESS ✎ EDIT TO ADD INSTRUMENTS"}</p>{/if}
    {#if desk.trying}
      <div class="try">
        <b>TRYING {desk.trying.name}</b>
        <button class="button" onclick={() => desk.putBack()}>← BACK</button>
        <button class="button accent-button" disabled={desk.busy || desk.full} onclick={() => void desk.take()}>+ ADD IT</button>
      </div>
    {/if}
    {#if desk.message && !desk.menu}<p class="said" class:bad={desk.message.bad} role="status">{desk.message.text}</p>{/if}
  </div>
{/if}

<style>
  .free {
    position: relative;
    min-height: 300px;
    flex: 1 1 auto;
  }
  .free > :global(:is(.stage, .deck)) {
    position: absolute;
    inset: 0;
  }
  /* Under the app's bars, the page goes on as far as the keys need. */
  @media (orientation: portrait) {
    .on-phone {
      min-height: 560px;
    }
  }
  .none {
    position: absolute;
    inset: 45% 0 auto;
    margin: 0;
    color: var(--muted);
    font: 700 0.9rem var(--font-mono);
    text-align: center;
  }
  .said {
    position: fixed;
    z-index: 70;
    top: 62px;
    left: 50%;
    margin: 0;
    padding: 10px 18px;
    border: 1px solid var(--signal);
    border-radius: calc(5px * var(--round));
    background: var(--panel);
    color: var(--text);
    font: 700 0.82rem var(--font-ui);
    transform: translateX(-50%);
  }
  .bad {
    border-color: var(--error);
  }
  .try {
    position: absolute;
    z-index: 5;
    bottom: 22px;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px 9px 18px;
    border: 1px solid var(--accent-bright);
    border-radius: calc(6px * var(--round));
    background: var(--panel);
    transform: translateX(-50%);
    white-space: nowrap;
  }
  .try b {
    margin-right: 10px;
    font: 700 0.8rem var(--font-mono);
    letter-spacing: 0.06em;
  }
</style>
