<script lang="ts">
  import { onMount, tick } from "svelte";
  import { fitBar } from "./topBar";
  import OwnerOne from "./OwnerOne.svelte";
  import OwnerThumb from "./OwnerThumb.svelte";
  import { ago, isOut, moment, nextOf, OWNER_TEXTS, today, waits, type OwnerData, type OwnerItem, type OwnerTexts, type OwnerWhole } from "./ownerTexts";

  /** The owner's page of the gallery's server (`gallery/src/page.mjs`), at `address`. `first`: its data, read already. */
  let { address, first }: { address: string; first: OwnerData } = $props();

  type View = "queue" | "gallery" | "out" | "history" | "settings";
  const VIEWS: View[] = ["queue", "gallery", "out", "history", "settings"];
  const WHATS = ["all", "panel", "hud", "dashboard", "widget", "theme"] as const;
  const WHO = ["all", "you", "robot", "players"] as const;
  /** Cards drawn at once: more of them when asked. */
  const MANY = 60;

  // svelte-ignore state_referenced_locally
  let data = $state.raw(first);
  let view = $state<View>("queue");
  let id = $state<string | null>(null);
  let what = $state<(typeof WHATS)[number]>("all");
  let who = $state<(typeof WHO)[number]>("all");
  let most = $state(false);
  let find = $state("");
  let shown = $state(MANY);
  let busy = $state(false);
  let moved = $state(false);
  let failed = $state<keyof OwnerTexts["errors"] | null>(null);
  let said = $state<{ id: string; title: string; did: keyof OwnerTexts["did"]; why: keyof OwnerTexts["reasons"] | null } | null>(null);
  let now = $state(Date.now());

  const t = $derived(OWNER_TEXTS[data.lang]);
  const lists = $derived({ queue: data.items.filter(waits), gallery: data.items.filter((one) => one.status === "online"), out: data.items.filter(isOut) });
  const one = $derived(view === "queue" ? (lists.queue.find((item) => item.id === id) ?? lists.queue[0]) : view === "gallery" || view === "out" ? lists[view].find((item) => item.id === id) : undefined);
  const found = $derived.by(() => {
    if (view !== "gallery" && view !== "out") return [];
    const words = find.trim().toLowerCase();
    return lists[view].filter((item) => !words || `${item.title} ${maker(item)}`.toLowerCase().includes(words));
  });
  const cards = $derived(found.filter((item) => what === "all" || item.what === what).sort((a, b) => (most && view === "gallery" ? b.added - a.added : 0) || b.at - a.at));
  const lines = $derived(data.log.filter((line) => who === "all" || line.who === who));

  const maker = (item: OwnerItem) => (item.ours ? t.ours : item.by || t.nobody);
  const sameMaker = (item: OwnerItem) => (item.ours || !item.by ? 0 : lists.gallery.filter((other) => !other.ours && other.by === item.by).length);

  /** The whole of each one, read once for each version. */
  const wholes = new Map<string, Promise<OwnerWhole>>();
  function load(item: OwnerItem): Promise<OwnerWhole> {
    const key = `${item.id}?v=${item.version}${item.before ? "b" : ""}`;
    const known = wholes.get(key);
    if (known) return known;
    const asked = fetch(`${address}/one/${key}`).then((answer) => (answer.ok ? (answer.json() as Promise<OwnerWhole>) : Promise.reject(new Error(String(answer.status)))));
    wholes.set(key, asked);
    // Asked again the next time.
    asked.catch(() => wholes.delete(key));
    return asked;
  }

  async function read() {
    if (busy) return;
    try {
      const answer = await fetch(`${address}/all`);
      now = Date.now();
      if (answer.ok) data = await answer.json();
      else failed = answer.status === 404 ? "address" : "other";
    } catch {
      // Offline: what is here stays, and the next button says so.
    }
  }

  /** One button. True when it was done. */
  async function press(body: { do: string; id?: string; why?: string }): Promise<boolean> {
    if (busy) return false;
    busy = true;
    failed = null;
    try {
      const answer = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const next = await answer.json();
      if (!answer.ok) failed = next.error in t.errors ? next.error : "other";
      else if (next.items) data = next;
      return answer.ok;
    } catch {
      failed = "other";
      return false;
    } finally {
      busy = false;
      now = Date.now();
      if (failed === "not-found") void read();
    }
  }

  async function answer(item: OwnerItem, does: "yes" | "no" | "delete", why?: string) {
    const before = lists.queue;
    if (!(await press({ do: does, id: item.id, why }))) return;
    const did = does === "delete" ? "delete" : does === "no" ? (item.status === "waiting" ? "no" : "gone") : !item.why ? "back" : item.status === "waiting" ? "yes" : "keep";
    said = { id: item.id, title: item.title, did, why: (why as keyof OwnerTexts["reasons"]) ?? null };
    id = view === "queue" ? nextOf(before, data.items, item.id) : null;
    scrollTo(0, 0);
  }

  async function undo() {
    if (!said) return;
    const back = said.id;
    if (!(await press({ do: "undo", id: back }))) return;
    said = null;
    if (view === "queue") id = back;
  }

  function go(to: View, item: string | null = null) {
    [view, id, said, failed, shown] = [to, item, null, null, MANY];
    void tick().then(() => scrollTo(0, 0));
  }
  function allOf(name: string) {
    go("gallery");
    [find, what] = [name, "all"];
  }
  /** Where it is now: Discord and the history open it. */
  function goTo(item: OwnerItem) {
    go(waits(item) ? "queue" : item.status === "online" ? "gallery" : "out", item.id);
  }
  function linked() {
    const item = data.items.find((other) => other.id === location.hash.slice(1));
    if (item) goTo(item);
  }

  onMount(() => {
    linked();
    const back = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", back);
    const minute = setInterval(() => (now = Date.now()), 60_000);
    return () => {
      document.removeEventListener("visibilitychange", back);
      clearInterval(minute);
    };
  });
  $effect(() => {
    document.documentElement.lang = data.lang;
  });
</script>

<svelte:window onhashchange={linked} />

{#snippet languages(en: string, fr: string)}
  <div class="pick">
    <button class:on={data.lang === "en"} aria-pressed={data.lang === "en"} onclick={() => press({ do: "lang:en" })}>{en}</button>
    <button class:on={data.lang === "fr"} aria-pressed={data.lang === "fr"} onclick={() => press({ do: "lang:fr" })}>{fr}</button>
  </div>
{/snippet}

{#snippet numbers()}
  <div class="nums">{#each today(data.log, now) as count, index (index)}<div class="box"><b>{count}</b><span>{t.nums[index]}</span></div>{/each}</div>
{/snippet}

{#snippet whole(item: OwnerItem)}
  {#key `${item.id} ${item.version}`}
    <OwnerOne one={item} {t} lang={data.lang} {now} {busy} same={sameMaker(item)} load={() => load(item)} onanswer={(does, why) => answer(item, does, why)}
      onmaker={() => allOf(item.by ?? "")} />
  {/key}
{/snippet}

{#snippet part(key: "sends" | "gallery", on: boolean, name: string, text: string)}
  <div class="box">
    <div class="line"><h3>{name}</h3><span class="state {on ? 'online' : 'refused'}">{on ? t.on : t.off}</span></div>
    <p class="dim">{text}</p>
    <button class="b {on ? 'red' : 'yes'}" disabled={busy} onclick={() => press({ do: `${key}-${on ? "off" : "on"}` })}>{on ? t.stop : t.start}</button>
  </div>
{/snippet}

<div class="owner-page">
  <header class="top-bar" use:fitBar>
    <svg class="brand-mark" viewBox="0 0 36 36" aria-hidden="true"><path d="M18 2 32 10v16L18 34 4 26V10Z" /><path d="m18 7 7 12-7 10-7-10Z" /><path d="M18 7v22M11 19h14" /></svg>
    <h1 class="name"><small>GALLERY</small>{t.title}</h1>
    <nav class="top-tabs">
      {#each VIEWS as one (one)}
        <button class:active={view === one} aria-current={view === one ? "page" : undefined} onclick={() => go(one)}>{t[one]}{#if one === "queue" || one === "gallery" || one === "out"}<span class="n" class:hot={one === "queue" && lists.queue.length > 0}>{lists[one].length}</span>{/if}</button>
      {/each}
    </nav>
    <span class="grow"></span>
    <div class="lamp" class:off={!data.open || !data.sends}><i></i><span>{!data.open ? t.allOff : !data.sends ? t.sendsOff : t.running}</span></div>
    {@render languages("EN", "FR")}
  </header>

  {#if !data.open || !data.sends}
    <div class="toast off"><span>{data.open ? t.sendsOff : t.allOff}</span><span class="grow"></span><button class="b" disabled={busy} onclick={() => press({ do: data.open ? "sends-on" : "gallery-on" })}>{t.start}</button></div>
  {/if}
  {#if failed}<div class="toast off" role="alert"><span>{t.errors[failed]}</span></div>{/if}
  {#if said}
    <div class="toast" role="status">
      <span><b>{said.title}</b> {t.did[said.did]}{#if said.why}{" "}{t.reads} “{t.reasons[said.why]}”{/if}</span><span class="grow"></span>
      {#if data.undo === said.id}<button class="b" disabled={busy} onclick={undo}>{t.undo}</button>{/if}
    </div>
  {/if}

  {#if view === "queue"}
    {#if one}
      <div class="desk">
        <div class="queue">
          {#each lists.queue as item (item.id)}
            <button class:on={item === one} aria-pressed={item === one} onclick={() => [id, said, failed] = [item.id, null, null]}>
              <OwnerThumb load={() => load(item)} />
              <span><b>{item.title}</b><small>{t.whats[item.what]} · {ago(item.at, now, data.lang)}</small><small class="warn">{item.reported ? t.reported(item.reports) : item.why?.[0]?.[data.lang]}</small></span>
            </button>
          {/each}
        </div>
        {@render whole(one)}
      </div>
    {:else}
      <div class="clear box"><b>✓ {t.clear}</b><p class="dim">{t.clearWhat}</p></div>
      {@render numbers()}
    {/if}
  {:else if view === "gallery" || view === "out"}
    {#if one}
      <div class="back"><button class="b" onclick={() => [id, said] = [null, null]}>{t.list}</button></div>
      <div class="desk two">{@render whole(one)}</div>
    {:else}
      <div class="tools">
        <div class="pick">
          {#each WHATS as kind (kind)}<button class:on={what === kind} aria-pressed={what === kind} onclick={() => [what, shown] = [kind, MANY]}>{kind === "all" ? t.all : t.many[kind]} · {kind === "all" ? found.length : found.filter((item) => item.what === kind).length}</button>{/each}
        </div>
        <input type="search" placeholder={t.find} aria-label={t.find} bind:value={find} />
        <span class="grow"></span>
        {#if view === "gallery"}
          <div class="pick">
            <button class:on={!most} aria-pressed={!most} onclick={() => (most = false)}>{t.newest}</button>
            <button class:on={most} aria-pressed={most} onclick={() => (most = true)}>{t.most}</button>
          </div>
        {/if}
      </div>
      {#if view === "out"}<p class="dim">{t.outWhat}</p>{/if}
      <div class="cards">
        {#each cards.slice(0, shown) as item (item.id)}
          <article class="card">
            <button class="open" aria-label="{t.open} {item.title}" onclick={() => go(view, item.id)}><OwnerThumb load={() => load(item)} /></button>
            <div class="in">
              <b>{item.title}</b>
              <p class="dim">{maker(item)} · {view === "out" && !item.ours ? ago(item.at, now, data.lang) : (item.added ? `${t.added.toLowerCase()} ${t.times(item.added)}` : t.never)}</p>
              <div><span class="tag gold">{t.whats[item.what]}</span><span class="tag">{item.kind}</span>{#each item.risks as risk (risk)}<span class="tag red">{t.risk[risk as keyof OwnerTexts["risk"]] ?? risk}</span>{/each}</div>
              {#if item.reason}<p class="dim">{t.reasons[item.reason]}</p>{/if}
            </div>
            <div class="foot">
              {#if view === "out"}<button class="b" disabled={busy} aria-label="{t.back} {item.title}" onclick={() => answer(item, "yes")}>{t.back}</button>{/if}
              <button class="b" aria-label="{t.open} {item.title}" onclick={() => go(view, item.id)}>{t.open}</button>
            </div>
          </article>
        {/each}
      </div>
      {#if cards.length > shown}<div class="back"><button class="b" onclick={() => (shown += MANY)}>{t.more}</button></div>{/if}
      {#if !cards.length}<div class="clear box"><p class="dim">{t.empty}</p></div>{/if}
    {/if}
  {:else if view === "history"}
    {@render numbers()}
    <div class="tools"><div class="pick">{#each WHO as name (name)}<button class:on={who === name} aria-pressed={who === name} onclick={() => (who = name)}>{name === "all" ? t.all : t.who[name]}</button>{/each}</div></div>
    <div class="box">
      <ul class="log">
        {#each lines as line, index (index)}
          {@const item = line.id ? data.items.find((other) => other.id === line.id) : undefined}
          <li>
            <time datetime={new Date(line.at).toISOString()}>{moment(line.at, now, data.lang)}</time>
            <span class="who {line.who}">{t.who[line.who]}</span>
            <span>{#if line.title}<b>{line.title}</b>{" · "}{/if}{t.log[line.did as keyof OwnerTexts["log"]] ?? line.did}{line.why.length ? `${data.lang === "fr" ? " :" : ":"} ${line.why.map((why) => why[data.lang]).join(" ")}` : ""}</span>
            {#if item}<button class="b" aria-label="{t.open} {item.title}" onclick={() => goTo(item)}>{t.open}</button>{/if}
          </li>
        {:else}<li><span class="dim">{t.empty}</span></li>{/each}
      </ul>
    </div>
    <p class="dim end">{t.kept}</p>
  {:else}
    <div class="sets">
      {@render part("sends", data.sends, t.sends, t.sendsWhat)}
      {@render part("gallery", data.open, t.whole, t.wholeWhat)}
      <div class="box"><h3>{t.lang}</h3><p class="dim">{t.langWhat}</p>{@render languages("ENGLISH", "FRANÇAIS")}</div>
      <div class="box">
        <h3>{t.address}</h3>
        <p class="dim">{t.addressWhat}</p>
        {#if moved}<b class="online">✓ {t.moved}</b>{:else}<button class="b" disabled={busy} onclick={async () => (moved = await press({ do: "move" }))}>{t.move}</button>{/if}
      </div>
    </div>
    <p class="dim end">{t.minutes}</p>
  {/if}
</div>
