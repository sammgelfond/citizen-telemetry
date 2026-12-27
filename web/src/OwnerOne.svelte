<script lang="ts">
  import { inSentence, whenShows, type Shape } from "./gallery";
  import OwnerPanel from "./OwnerPanel.svelte";
  import { ago, type OwnerItem, type OwnerTexts, type OwnerLang, type OwnerWhole } from "./ownerTexts";
  import { ENUM_LABELS } from "./valueText";

  /** One panel, HUD or widget on the owner's page: its picture, then what helps to decide. */
  let { one, t, lang, now, busy, same, load, onanswer, onmaker }: {
    one: OwnerItem; t: OwnerTexts; lang: OwnerLang; now: number; busy: boolean; /** How many of the gallery have this maker's name. */ same: number;
    load: () => Promise<OwnerWhole>; onanswer: (what: "yes" | "no" | "delete", why?: string) => void; onmaker: () => void;
  } = $props();

  let asking = $state<"refuse" | "erase" | null>(null);
  let side = $state<"now" | "before">("now");

  const yes = $derived(one.why ? (one.reported ? t.keep : t.accept) : one.status === "online" ? "" : t.back);
  const no = $derived(one.status === "waiting" ? t.refuse : one.status === "online" || one.status === "hidden" ? t.remove : "");
  const REASONS = $derived(Object.entries(t.reasons));

  function shows(panel: Shape): string {
    const { show } = panel.hud!;
    if (show.when !== "value") return t.showsWhen[show.when];
    const text = inSentence(whenShows(show, [], ENUM_LABELS));
    return text === "during a jump" ? t.showsWhen.value : lang === "en" ? text : t.showsWhen.other;
  }
</script>

<div class="side">
  <div class="order1">
    <p class="eye">{t.whats[one.what]} · {one.kind}</p>
    <h2>{one.title}</h2>
    <p class="dim under"><span class="state {one.status}">{t.states[one.status]}</span> {t.by} <b>{one.ours ? t.ours : one.by || t.nobody}</b>{#if !one.ours}{" · "}{ago(one.at, now, lang)}{/if}</p>
  </div>
  {#await load()}
    <div class="stage"><p class="page">{t.loading}</p></div>
  {:then whole}
    {#if whole.before}
      <div class="pick">
        <button class:on={side === "now"} aria-pressed={side === "now"} onclick={() => (side = "now")}>{t.now}</button>
        <button class:on={side === "before"} aria-pressed={side === "before"} onclick={() => (side = "before")}>{t.before}</button>
      </div>
    {/if}
    <div class="stage">{#key side}<OwnerPanel panel={side === "before" && whole.before ? whole.before : whole.panel} />{/key}</div>
    <div class="box">
      <h3>{t.checks}</h3>
      <ul class="checks">
        {#each whole.checks as check (check.id)}
          <li class:doubt={check.state !== "ok"}><i>{check.state === "ok" ? "✓" : "?"}</i>{t.check[check.id]}</li>
        {/each}
      </ul>
    </div>
  {:catch}
    <div class="stage"><p class="page">{t.errors.other}</p></div>
  {/await}
</div>

<div class="side act">
  {#if one.why}
    <div class="box why order0" class:bad={one.reported}>
      <h3>{one.reported ? t.reports : t.doubt}</h3>
      <ul>{#each one.why as why, index (index)}<li>{why[lang]}</li>{/each}</ul>
    </div>
  {:else if one.reason}
    <div class="box why bad order0"><h3>{t.told}</h3><ul><li>{t.reasons[one.reason]}</li></ul></div>
  {/if}

  <div class="do" class:solo={!no}>
    {#if asking === "refuse"}
      <div class="reasons">
        <p class="dim">{t.reason}</p>
        {#each REASONS as [id, text] (id)}<button class="b no" disabled={busy} onclick={() => onanswer("no", id)}>{text}</button>{/each}
        <button class="b no" disabled={busy} onclick={() => onanswer("no")}>{t.none}</button>
        <button class="b flat" onclick={() => (asking = null)}>{t.cancel}</button>
      </div>
    {:else if asking === "erase"}
      <div class="reasons">
        <p class="dim">{t.sureWhat}</p>
        <button class="b red" disabled={busy} onclick={() => onanswer("delete")}>{t.sure}</button>
        <button class="b flat" onclick={() => (asking = null)}>{t.cancel}</button>
      </div>
    {:else}
      {#if yes}<button class="b yes" disabled={busy} onclick={() => onanswer("yes")}>{yes}</button>{/if}
      <!-- Ours have no maker to tell. -->
      {#if no}<button class="b no" disabled={busy} onclick={() => (one.ours ? onanswer("no") : (asking = "refuse"))}>{one.ours ? no.replace("…", "") : no}</button>{/if}
      <button class="b flat" disabled={busy} onclick={() => (asking = "erase")}>{t.erase}</button>
    {/if}
  </div>

  {#await load() then whole}
    <div class="box">
      <h3>{t.presses}{whole.keys.length ? ` · ${whole.keys.length}` : ""}</h3>
      {#if whole.keys.length}
        <ul class="keys">
          {#each whole.keys as key, index (index)}
            <li class:risk={key.risk}><span>{key.name}{#if key.risk}<small>⚠ {key.risk[lang]}</small>{/if}</span><kbd>{[key.key, key.action && `${t.game}: ${key.action}`].filter(Boolean).join(" ")}</kbd></li>
          {/each}
        </ul>
      {:else}<p class="online nothing">{t.nothing}</p>{/if}
    </div>
    <div class="box">
      <h3>{t.facts}</h3>
      <dl class="facts">
        <dt>{t.text}</dt><dd>{one.about || "—"}</dd>
        <dt>{t.maker}</dt><dd>{one.ours ? t.ours : one.by || t.nobody}{#if same > (one.status === "online" ? 1 : 0)}{" · "}<button class="link" onclick={onmaker}>{t.others(same)}</button>{/if}</dd>
        {#if whole.panel.hud}<dt>{t.shows}</dt><dd>{shows(whole.panel)}</dd><dt>{t.size}</dt><dd>{whole.panel.hud.width} × {whole.panel.hud.height}</dd>{/if}
        <dt>{t.added}</dt><dd>{t.times(one.added)}</dd>
        <dt>{t.version}</dt><dd>{one.version + 1}</dd>
      </dl>
    </div>
  {:catch}<!-- Said beside the picture. -->{/await}
</div>
