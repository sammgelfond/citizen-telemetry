<script lang="ts">
  import { askAccount, KEPT, PRIVACY, type AccountStatus } from "./account";

  /** The account beside WHAT I SHARED, in the GALLERY. */
  let { account, empty, onconnect, ondelete, oncloudsave, onsaid }: {
    account: AccountStatus;
    /** Nothing was shared from this PC. */
    empty: boolean;
    onconnect: () => void;
    ondelete: () => void;
    /** Opens SETTINGS → CLOUD SAVE; null in a window without SETTINGS. */
    oncloudsave: (() => void) | null;
    /** What came of it, or why it did not work. */
    onsaid: (text: string, good: boolean) => void;
  } = $props();

  let working = $state(false);
  async function act(path: string, done = "") {
    working = true;
    try {
      await askAccount(path, {});
      if (done) onsaid(done, true);
    } catch (error) {
      onsaid(error instanceof Error ? error.message : String(error), false);
    } finally {
      working = false;
    }
  }
</script>

<div class="account">
  {#if account.waiting}
    <h3>YOUR ACCOUNT</h3>
    <div class="wait" role="status"><i></i><h2>Continue in your browser</h2></div>
    <p>Discord asks if you agree. This window follows by itself.</p>
    <div class="row"><button class="button" disabled={working} onclick={() => act("open")}>OPEN IT AGAIN</button><button class="button" disabled={working} onclick={() => act("cancel")}>CANCEL</button></div>
  {:else if !account.connected}
    <h3>YOUR ACCOUNT (OPTIONAL)</h3>
    <h2>Find your shares on any PC</h2>
    <p>{empty ? "Shared from another PC with your account? Connect, and everything comes back here." : "For now, only this PC can change or take back what you shared. Connect, and your other PCs can too."}</p>
    <button class="button accent-button go" onclick={onconnect}>CONNECT WITH DISCORD</button>
    <p class="note">The gallery works the same without an account. Nobody sees that you have one.</p>
  {:else}
    <h3>YOUR ACCOUNT</h3>
    <span class="state"><i></i>CONNECTED WITH DISCORD</span>
    <p>What you share from now on goes into your account too. The others still see only the name you type.</p>
    {#if oncloudsave}<button class="button" onclick={oncloudsave}>CLOUD SAVE: YOUR SETTINGS ON ANY PC</button>{/if}
    <div>
      <h3>WHAT WE KEEP</h3>
      <ul>{#each KEPT as one (one.text)}<li class:yes={one.yes}>{one.text}</li>{/each}</ul>
    </div>
    <div class="row">
      <button class="button" disabled={working} onclick={() => act("disconnect", "Disconnected on this PC. Your account, your saves and your shares stay as they are.")}>DISCONNECT</button>
      <a class="button" href={PRIVACY} target="_blank" rel="noreferrer">PRIVACY</a>
      <span class="grow"></span>
      <button class="button danger" disabled={working} onclick={ondelete}>DELETE MY ACCOUNT…</button>
    </div>
  {/if}
</div>

<style>
  .account {
    display: grid;
    gap: 12px;
    min-width: 0;
    padding: 14px;
    border: 1px solid var(--edge);
    border-radius: calc(7px * var(--round));
    background: var(--panel);
  }

  h2 {
    margin: 0;
    font: 700 1.25rem var(--font-ui);
    letter-spacing: 0.02em;
  }

  h3 {
    margin: 0;
    color: var(--accent);
    font: 700 0.72rem var(--font-mono);
    letter-spacing: 0.08em;
  }

  p {
    margin: 0;
    font: 0.92rem/1.5 var(--font-ui);
  }

  .note {
    color: var(--muted);
    font-size: 0.82rem;
  }

  .button {
    min-height: 34px;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }

  .go {
    padding: 12px 18px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .grow {
    flex: 1;
  }

  .danger {
    border-color: var(--error);
    color: var(--ink-error);
  }

  .state {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--ink-ok);
    font: 700 0.8rem var(--font-mono);
    letter-spacing: 0.05em;
  }

  .state i,
  .wait i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--signal);
  }

  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .wait i {
    background: var(--accent);
  }

  ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    font: 0.86rem/1.7 var(--font-ui);
  }

  li::before {
    content: "✕ ";
    color: var(--error);
    font-weight: 700;
  }

  li.yes::before {
    content: "✓ ";
    color: var(--signal);
  }
</style>
