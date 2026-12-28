<script lang="ts">
  import type { CockpitButton } from "../cockpit";
  import { NUMBERS, SIDES, USUAL_NUMBERS, isScreen, pageOf, skinOf, type NumberName, type Piece } from "../dashboards";
  import { isInstrument } from "../cards";
  import { PAGES } from "../mfd/pages";

  /** The choices of the instrument picked in the editor of a dashboard: only those it has. */
  let { button, onchange }: { button: CockpitButton; onchange: (piece: Piece) => void } = $props();

  /** Those drawn on the page itself, with no panel to take away. */
  const BARE = ["place", "heading", "speed", "ground", "tactical", "ring", "body", "title", "vsi", "clock"].map((name) => `dash-${name}`);

  const card = $derived(isInstrument(button.card) ? button.card : null);
  const skin = $derived(skinOf(card));
  const sides = $derived(card ? SIDES[card] : undefined);
  const numbers = $derived(button.piece?.numbers ?? USUAL_NUMBERS);
  const set = (change: Piece) => onchange({ ...button.piece, ...change });
  /** In the order they were picked: the row keeps it. */
  const swap = (name: NumberName) => set({ numbers: numbers.includes(name) ? numbers.filter((one) => one !== name) : [...numbers, name] });
</script>

{#if isScreen(card)}
  <div class="choice">
    <span>PAGE IT OPENS ON</span>
    <div class="picks">
      {#each PAGES as [page, name] (page)}
        <button class:on={pageOf(button) === page} title={name} aria-pressed={pageOf(button) === page} onclick={() => set({ page })}>{page}</button>
      {/each}
    </div>
    <small>Pressing a name on the screen still changes its page. No key is sent to the game.</small>
  </div>
{/if}
{#if sides}
  <div class="choice">
    <span>{sides[0]}</span>
    <div class="picks">
      {#each ["left", "right"] as const as side, index (side)}
        {@const on = (button.piece?.side ?? "left") === side}
        <button class:on aria-pressed={on} onclick={() => set({ side })}>{sides[index + 1]}</button>
      {/each}
    </div>
  </div>
{/if}
{#if card && !skin && !BARE.includes(card)}
  <div class="choice">
    <span>PANEL BEHIND IT</span>
    <div class="picks">
      {#each [true, false] as glass (glass)}
        {@const on = (button.piece?.glass !== false) === glass}
        <button class:on aria-pressed={on} onclick={() => set({ glass })}>{glass ? "GLASS" : "NONE"}</button>
      {/each}
    </div>
  </div>
{/if}
{#if card === "dash-numbers"}
  <div class="choice">
    <span>NUMBERS SHOWN</span>
    <div class="picks">
      {#each NUMBERS as name (name)}
        {@const on = numbers.includes(name)}
        <button class:on aria-pressed={on} disabled={on && numbers.length === 1} onclick={() => swap(name)}>{on ? "✓ " : ""}{name}</button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .choice {
    display: grid;
    gap: 6px;
  }

  .choice > span {
    color: var(--muted);
    font: 700 0.64rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  .picks {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 9px;
    border: 1px solid var(--edge);
    border-radius: calc(3px * var(--round));
    background: transparent;
    color: var(--muted);
    font: 700 0.62rem var(--font-mono);
    cursor: pointer;
  }

  button.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, transparent);
    color: var(--text);
  }

  small {
    color: var(--muted);
    font-size: 0.72rem;
  }
</style>
