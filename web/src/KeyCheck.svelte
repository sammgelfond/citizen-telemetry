<script lang="ts">
  import { untrack } from "svelte";
  import { parseGameBinds, type CockpitControls, type GameBinds } from "./cockpit";
  import { leftId, withMyKeys, wrongKeys, wrongKeyText } from "./keyCheck";
  import { TEMPLATES } from "./templates";

  /** Above the cockpit, in play on the PC: the buttons that press the game's default key when the player has another one. */
  let {
    controls,
    active,
    saving,
    onfix
  }: {
    /** The panels as saved, of the profile in use. */
    controls: CockpitControls;
    /** The cockpit is on screen: the keys are read again each time it comes back. */
    active: boolean;
    saving: boolean;
    onfix: (fixed: CockpitControls) => Promise<boolean>;
  } = $props();

  const SHOWN = 4;

  let binds = $state.raw<GameBinds | null>(null);
  let left = $state.raw<string[]>([]);
  let problem = $state("");

  const wrong = $derived(binds ? wrongKeys(controls, binds, TEMPLATES, left) : []);
  // The same button on two pages is said once.
  const texts = $derived([...new Set(wrong.map(wrongKeyText))]);
  const fixable = $derived(wrong.some((one) => one.to));

  async function read() {
    try {
      const [keys, saved] = await Promise.all(["/api/keybinds", "/api/key-check"].map((path) => fetch(path, { cache: "no-store" })));
      if (!keys.ok || !saved.ok) return;
      const data = await saved.json();
      left = Array.isArray(data.left) ? data.left : [];
      binds = parseGameBinds(await keys.json());
    } catch {
      // Nothing to compare with: nothing to say.
    }
  }

  $effect(() => {
    if (active) untrack(() => void read());
  });

  async function fix() {
    problem = "";
    if (binds) await onfix(withMyKeys(controls, binds, TEMPLATES, left));
  }

  async function leave() {
    problem = "";
    // Only what still differs is kept, so the list never grows for nothing.
    const still = binds ? wrongKeys(controls, binds, TEMPLATES).map(leftId) : [];
    const next = [...new Set(still)];
    try {
      const response = await fetch("/api/key-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ left: next })
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Could not save your choice.");
      left = next;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }
</script>

{#if wrong.length > 0}
  <section class="key-check" aria-live="polite">
    <div>
      <strong>{texts.length === 1 ? "A BUTTON DOES NOT PRESS YOUR KEY" : `${texts.length} BUTTONS DO NOT PRESS YOUR KEYS`}</strong>
      <span title={texts.join("\n")}>{texts.slice(0, SHOWN).join(" · ")}{texts.length > SHOWN ? ` · +${texts.length - SHOWN}` : ""}</span>
      <small>{fixable ? "You changed them in Star Citizen; these buttons still have the game's default ones." : "The app cannot press these. In EDIT PANELS, give the button another key or a GAME ACTION."}</small>
      {#if problem}<small class="problem" role="alert">{problem}</small>{/if}
    </div>
    {#if fixable}<button class="button accent-button" disabled={saving} onclick={fix}>USE MY KEYS</button>{/if}
    <button class="button" disabled={saving} title="Not asked again, unless you change the key in the game" onclick={leave}>LEAVE</button>
  </section>
{/if}

<style>
  .key-check {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 10px;
    padding: 8px 12px;
    border: 1px solid color-mix(in srgb, var(--warning) 45%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--warning) 7%, var(--panel));
  }

  div {
    display: flex;
    flex: 1 1 320px;
    min-width: 0;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 3px 12px;
  }

  strong {
    color: var(--warning);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  span {
    color: var(--text);
    font: 600 0.74rem var(--font-mono);
  }

  small {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.76rem;
  }

  small.problem {
    color: var(--error);
  }
</style>
