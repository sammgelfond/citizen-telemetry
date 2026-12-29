<script lang="ts" module>
  import { SvelteMap } from "svelte/reactivity";

  /** The most decoys and noise seen on each ship: the game does not say how many it takes. */
  const most = new SvelteMap<string, number>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { countermeasureAmount, groupWeapons, nextPeak, recordsAt, type ItemNames, type WeaponGroup } from "../weapons";

  /** The guns one by one, and what is left of the decoys and of the noise. */
  let { values, names = {} }: { values: Record<string, unknown>; names?: ItemNames } = $props();

  const groups = $derived(groupWeapons(recordsAt("weapons.weapons.", values), names));
  const left = $derived(recordsAt("weapons.countermeasures.", values));
  const locked = $derived(values["weapons.settings.gimbals_locked"] === true);
  const ship = $derived(String(values["vehicle.state.class_name"] ?? ""));
  const DECOYS = "COUNTERMEASURE_TYPE_DECOY";
  const NOISE = "COUNTERMEASURE_TYPE_NOISE";
  const counters = $derived(
    [
      { name: "DECOYS", kind: DECOYS, marks: 48 },
      { name: "NOISE", kind: NOISE, marks: 6 }
    ].map((counter) => ({ ...counter, amount: countermeasureAmount(left, counter.kind), most: most.get(`${ship} ${counter.kind}`) ?? 0 }))
  );
  $effect(() => {
    for (const { kind, amount } of counters) {
      const key = `${ship} ${kind}`;
      const peak = untrack(() => nextPeak(most.get(key) ?? null, amount));
      if (peak !== null) most.set(key, peak);
    }
  });
  const about = ({ name }: WeaponGroup) => [name?.size && `SIZE ${name.size.replace(/\D/g, "")}`, name?.maker].filter(Boolean).join(" · ");
</script>

<div class="r">
  <header><span>{String(values["weapons.preset_name"] ?? "")}</span><i class:warn={!locked}>GIMBALS {locked ? "LOCKED" : "FREE"}</i></header>
  {#each groups as group (group.key)}
    <div class="gun" class:out={group.active === 0}>
      <svg viewBox="0 0 64 22" aria-hidden="true">
        <path d="M2 8h15v-3h17v3h6v1.5h20v3H40V14h-6v3H22l-3 3h-7l2-3H2z" /><path class="d" d="M20 5v12M26 5v12M44 9.5v3M50 9.5v3" />
      </svg>
      <div><strong>{group.label}</strong><small>{about(group)}</small></div>
      <div class="lamps">
        {#each Array(group.count) as _, i (i)}<b class:on={i < group.ready}></b>{/each}
      </div>
      <em>{group.active ? `${group.ready}/${group.count}` : "—"}</em>
    </div>
  {/each}
  <div class="cm">
    {#each counters as counter (counter.kind)}
      <div class:noise={counter.kind === NOISE}>
        <span>{counter.name}</span><strong>{counter.amount ?? "—"}</strong>
        <div class="marks" class:big={counter.kind === NOISE}>
          {#each Array(counter.marks) as _, i (i)}<b class:on={(i + 0.5) / counter.marks <= (counter.amount ?? 0) / (counter.most || 1)}></b>{/each}
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .r {
    display: flex;
    height: 100%;
    flex-direction: column;
    gap: 0;
  }
  header {
    padding-bottom: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--text);
    font: 700 0.88rem var(--font-ui);
  }
  header i {
    padding: 2px 7px;
    border: 1px solid var(--signal);
    border-radius: 2px;
    color: var(--signal);
    font: 700 0.58rem var(--font-mono);
    font-style: normal;
  }
  header .warn {
    border-color: var(--warning);
    color: var(--warning);
  }
  .gun {
    flex: 0 1 62px;
    display: grid;
    grid-template-columns: 58px minmax(0, 1fr) auto 1.875rem;
    align-items: center;
    gap: 10px;
    padding: 7px 0;
    border-top: 1px solid var(--edge-soft);
  }
  .gun svg {
    width: 58px;
  }
  .gun path {
    fill: color-mix(in srgb, var(--accent) 26%, transparent);
    stroke: var(--accent-bright);
    stroke-width: 1;
    stroke-linejoin: round;
  }
  .gun .d {
    fill: none;
    stroke-width: 0.7;
  }
  .gun strong {
    display: block;
    overflow: hidden;
    color: var(--text);
    font: 700 0.95rem/1.1 var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .gun small,
  span {
    color: var(--muted);
    font: 600 0.6rem var(--font-mono);
    letter-spacing: 0.05em;
    white-space: nowrap;
  }
  .lamps {
    display: grid;
    grid-auto-flow: column;
    grid-template-rows: repeat(2, 7px);
    gap: 3px;
  }
  .lamps b {
    width: 13px;
    border: 1px solid var(--muted);
  }
  .lamps .on {
    border-color: var(--signal);
    background: var(--signal);
  }
  .gun em {
    color: var(--signal);
    font: 700 1rem var(--font-ui);
    font-style: normal;
    text-align: right;
  }
  .out {
    opacity: 0.5;
  }
  .out em {
    color: var(--muted);
  }
  .cm {
    flex: 1;
    align-content: center;
    display: grid;
    grid-template-columns: 3fr 1fr;
    gap: 14px;
    padding-top: 8px;
    border-top: 1px solid var(--edge-soft);
  }
  .cm > div {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 5px;
  }
  .cm strong {
    color: var(--text);
    font: 700 1.25rem/1 var(--font-ui);
  }
  .marks {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: repeat(24, 1fr);
    gap: 3px 2px;
  }
  .marks b {
    height: 9px;
    background: color-mix(in srgb, var(--accent) 20%, transparent);
  }
  .marks .on {
    background: var(--accent);
  }
  .marks.big {
    grid-template-columns: repeat(3, 1fr);
  }
</style>
