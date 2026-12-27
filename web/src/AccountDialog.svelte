<script lang="ts">
  import { onMount } from "svelte";
  import { askAccount, PRIVACY, staysText } from "./account";
  import type { GalleryList } from "./gallery";

  /** Over the GALLERY or SETTINGS: what connecting means, or how the account is deleted. */
  let { what, onclose, ondeleted = () => {} }: { what: "connect" | "delete"; onclose: () => void; ondeleted?: (shares: "all" | "keep" | null) => void } = $props();

  let working = $state(false);
  let failed = $state("");
  /** What this account has in the gallery; null until it is known. */
  let shares = $state.raw<{ count: number; away: number } | null>(null);
  let choice = $state<"all" | "keep" | null>(null);
  let first = $state<HTMLButtonElement | null>(null);

  const said = (error: unknown) => (error instanceof Error ? error.message : String(error));

  async function readShares() {
    failed = "";
    try {
      const response = await fetch("/api/gallery", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      const mine = (data as GalleryList).mine.filter((one) => one.tied);
      shares = { count: mine.length, away: mine.filter((one) => !one.here).length };
    } catch (error) {
      failed = said(error);
    }
  }

  onMount(() => {
    first?.focus();
    if (what === "delete") void readShares();
  });

  async function act(work: () => Promise<void>) {
    working = true;
    failed = "";
    try {
      await work();
      onclose();
    } catch (error) {
      failed = said(error);
      working = false;
    }
  }

  const connect = () => act(async () => void (await askAccount("connect", {})));
  const erase = () => act(async () => {
    await askAccount("delete", { shares: choice ?? "keep" });
    ondeleted(shares?.count ? choice : null);
  });
</script>

<!-- Before SETTINGS, which closes on the same key. -->
<svelte:window onkeydowncapture={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); if (!working) onclose(); } }} />

<div class="veil" role="presentation">
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title">
    {#if what === "connect"}
      <h3 id="account-dialog-title">Connect with Discord</h3>
      <p>Your browser opens Discord, which asks if you agree. Your password stays between you and Discord: the app never sees it.</p>
      <div>
        <h4>WHAT DISCORD TELLS US</h4>
        <ul><li class="yes">Who you are: your number, your name, your picture</li><li>Not your e-mail, your servers, your friends or your messages</li></ul>
      </div>
      <div>
        <h4>WHAT WE KEEP OF IT</h4>
        <ul>
          <li class="yes">Your number only, scrambled, to know you next time</li>
          <li class="yes">With it: the list of what you shared, when you last connected, and your cloud saves if you make some</li>
          <li>Not your name nor your picture; our access to Discord is given back at once</li>
        </ul>
      </div>
      <p class="small">You must be 13 or older, or the age your country asks for if it is higher. Discord's own rules apply too.</p>
      <p class="small">You can delete your account whenever you want. More on the PRIVACY page.</p>
    {:else}
      <h3 id="account-dialog-title">Delete your account?</h3>
      <p>Everything we keep about you is erased, your cloud saves too. It cannot be undone. The settings of this PC stay as they are.</p>
      {#if shares?.count}
        <div>
          <h4>AND YOUR {shares.count === 1 ? "SHARE" : `${shares.count} SHARES`}?</h4>
          <label><input type="radio" name="account-shares" value="all" bind:group={choice} /><span>Take {shares.count === 1 ? "it" : "them"} out of the gallery too<small>Players who already added {shares.count === 1 ? "it" : "them"} keep their copy.</small></span></label>
          <label><input type="radio" name="account-shares" value="keep" bind:group={choice} /><span>Leave {shares.count === 1 ? "it" : "them"} in the gallery, without an account<small>{staysText(shares.count, shares.away)}</small></span></label>
        </div>
      {:else if !shares && !failed}<p class="small" role="status">Reading what you shared…</p>{/if}
    {/if}
    {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
    <footer>
      {#if what === "connect"}<a class="button" href={PRIVACY} target="_blank" rel="noreferrer">PRIVACY</a>{/if}
      <span class="grow"></span>
      <button class="button" bind:this={first} disabled={working} onclick={onclose}>CANCEL</button>
      {#if what === "connect"}<button class="button accent-button" disabled={working} onclick={connect}>{working ? "OPENING…" : "OPEN DISCORD"}</button>
      {:else if !shares && failed}<button class="button" onclick={readShares}>TRY AGAIN</button>
      {:else}<button class="button danger" disabled={working || !shares || (shares.count > 0 && !choice)} onclick={erase}>{working ? "DELETING…" : "DELETE MY ACCOUNT"}</button>{/if}
    </footer>
  </div>
</div>

<style>
  .veil {
    position: fixed;
    z-index: 60;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 16px;
    overflow: auto;
    background: #000a;
  }

  .dialog {
    display: grid;
    gap: 14px;
    width: min(560px, 100%);
    padding: 18px;
    border: 1px solid var(--accent);
    border-radius: calc(8px * var(--round));
    background: var(--panel);
    color: var(--text);
  }

  h3 {
    margin: 0;
    font: 700 1.3rem var(--font-ui);
  }

  h4 {
    margin: 0 0 4px;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  p {
    margin: 0;
    font: 0.92rem/1.5 var(--font-ui);
  }

  .small {
    color: var(--muted);
    font-size: 0.82rem;
  }

  .failed {
    color: var(--ink-error);
    font-weight: 600;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    font: 0.86rem/1.6 var(--font-ui);
  }

  li {
    display: flex;
    gap: 0.35em;
  }

  li::before {
    content: "✕";
    color: var(--error);
    font-weight: 700;
  }

  li.yes::before {
    content: "✓";
    color: var(--signal);
  }

  label {
    display: flex;
    align-items: start;
    gap: 9px;
    padding: 11px 12px;
    border: 1px solid var(--edge);
    border-radius: calc(6px * var(--round));
    font: 600 0.9rem var(--font-ui);
    cursor: pointer;
  }

  label + label {
    margin-top: 8px;
  }

  label:has(:checked) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  label span {
    display: grid;
    gap: 3px;
    line-height: 1.35;
  }

  label small {
    color: var(--muted);
    font: 0.82rem/1.4 var(--font-ui);
  }

  input {
    margin-top: 3px;
    accent-color: var(--accent);
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .grow {
    flex: 1;
  }

  .button {
    min-height: 34px;
    padding: 0 14px;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }

  .danger {
    border-color: var(--error);
    color: var(--ink-error);
  }
</style>
