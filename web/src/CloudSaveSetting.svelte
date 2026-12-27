<script lang="ts">
  import { untrack } from "svelte";
  import { askAccount, MAX_SAVES, parseSaves, PRIVACY, PROBLEMS, saveDate, saveText, type AccountStatus, type CloudSave } from "./account";
  import AccountDialog from "./AccountDialog.svelte";

  /** SETTINGS → CLOUD SAVE: the settings in the player's account, to get them on another PC. */
  let { account, blocked }: { account: AccountStatus; /** Unsaved edits on screen: the restart waits for them. */ blocked: boolean } = $props();

  let busy = $state<"" | "reading" | "saving" | "restoring" | "other">("");
  let message = $state("");
  let good = $state(true);
  /** Null until they are read. */
  let saves = $state.raw<CloudSave[] | null>(null);
  let picked = $state.raw<CloudSave | null>(null);
  let dialog = $state<"connect" | "delete" | null>(null);

  async function run(what: typeof busy, work: () => Promise<string>) {
    if (busy) return;
    busy = what;
    message = "";
    try {
      message = await work();
      good = true;
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
      good = false;
    } finally {
      busy = "";
    }
  }

  function take(answer: unknown) {
    saves = parseSaves(answer) ?? saves;
    if (!saves?.some((one) => one.id === picked?.id)) picked = null;
  }
  const read = () => run("reading", async () => (take(await askAccount("saves")), ""));
  const save = () => run("saving", async () => (take(await askAccount("save", {})), "SAVED"));
  const drop = (one: CloudSave) => run("other", async () => (take(await askAccount("drop", { id: one.id })), "SAVE ERASED"));
  const call = (path: string, done = "") => run("other", async () => (await askAccount(path, {}), done));

  async function choose(input: HTMLInputElement, name: "auto" | "logbook") {
    const [on, had] = [input.checked, saves?.some((one) => one.logbook)];
    await run("other", async () => {
      take(await askAccount("choices", { [name]: on }));
      if (name === "auto") return "";
      return on ? "THE LOGBOOK WILL BE IN THE NEXT SAVE" : had ? "THE LOGBOOK IS ERASED FROM YOUR SAVES" : "";
    });
    // The app's word, also when it did not work.
    if (!good) input.checked = !on;
  }

  async function bring() {
    if (!picked || busy) return;
    const { id } = picked;
    busy = "restoring";
    message = "";
    try {
      await askAccount("get", { id }); // the window closes: the buttons stay off
    } catch (error) {
      [message, good, busy] = [error instanceof Error ? error.message : String(error), false, ""];
    }
  }

  // Connected, here or in the GALLERY.
  const connected = $derived(account.connected);
  $effect(() => {
    const on = connected;
    untrack(() => {
      [saves, picked] = [null, null];
      if (on) void read();
    });
  });
</script>

{#snippet said()}
  {#if message}<span class="message" class:error={!good} role="status">{message}</span>{/if}
{/snippet}

{#if account.waiting}
  <div class="setting">
    <div class="setting-text">
      <span class="setting-name" role="status">Continue in your browser</span>
      <span class="setting-hint">Discord asks if you agree. This window follows by itself.</span>
      {@render said()}
    </div>
    <div class="buttons">
      <button class="button" disabled={busy !== ""} onclick={() => call("open")}>OPEN IT AGAIN</button>
      <button class="button" disabled={busy !== ""} onclick={() => call("cancel")}>CANCEL</button>
    </div>
  </div>
{:else if !connected}
  <div class="setting">
    <div class="setting-text">
      <span class="setting-name">Your settings on any PC</span>
      <span class="setting-hint">Connect, save your settings here, and get them on your other PC. Optional: without it, everything stays on this PC, as today.</span>
      {#if account.problem}<span class="message error" role="status">{PROBLEMS[account.problem].title} Nothing was changed.</span>{:else}{@render said()}{/if}
    </div>
    <button class="button accent-button" onclick={() => (dialog = "connect")}>{account.problem ? PROBLEMS[account.problem].again : "CONNECT WITH DISCORD"}</button>
  </div>
{:else}
  <div class="setting">
    <div class="setting-text">
      <span class="state"><i></i>CONNECTED WITH DISCORD</span>
      <span class="setting-hint">The same account as in the GALLERY.</span>
    </div>
    <div class="buttons">
      <button class="button" disabled={busy !== ""} onclick={() => call("disconnect", "Disconnected on this PC. Your account, your saves and your shares stay as they are.")}>DISCONNECT</button>
      <button class="button danger" disabled={busy !== ""} onclick={() => (dialog = "delete")}>DELETE MY ACCOUNT…</button>
    </div>
  </div>
  <div class="setting">
    <div class="setting-text">
      <span class="setting-name">Save my settings</span>
      <span class="setting-hint">{saves?.length ? `Last save: ${saveDate(saves[0].at, Date.now())}. The ${MAX_SAVES} last ones are kept.` : saves ? `No save yet. The ${MAX_SAVES} last ones will be kept.` : `The ${MAX_SAVES} last saves are kept.`}</span>
      {@render said()}
    </div>
    <button class="button accent-button" disabled={busy !== ""} onclick={save}>{busy === "saving" ? "SAVING…" : "SAVE NOW"}</button>
  </div>
  <div class="setting block">
    <div class="setting-text">
      <span class="setting-name">My saves{saves ? ` · ${saves.length} of ${MAX_SAVES}` : ""}</span>
      {#if !saves}<span class="setting-hint">{busy === "reading" ? "Reading them…" : "They cannot be read now."}</span>{:else if !saves.length}<span class="setting-hint">Nothing yet: SAVE NOW makes the first one.</span>{/if}
    </div>
    {#if saves?.length}
      <ul class="saves">
        {#each saves as one, index (one.id)}
          {@const day = saveDate(one.at, Date.now())}
          <li>
            <span>{day}</span><small>{saveText(one)}</small><span class="grow"></span>
            <button class="button" class:accent-button={index === 0 && !one.here} disabled={busy !== ""} onclick={() => (picked = one)}>GET IT HERE</button>
            <button class="button" disabled={busy !== ""} title="Erase this save" aria-label={`Erase the save of ${day}`} onclick={() => drop(one)}>✕</button>
          </li>
        {/each}
      </ul>
    {:else if !saves && !busy}<button class="button again" onclick={read}>TRY AGAIN</button>{/if}
    {#if picked}
      <section class="chosen" aria-label="Save to get">
        <strong>SAVE OF {saveDate(picked.at, Date.now()).toUpperCase()}</strong>
        <p>It replaces the settings of this PC, and a copy of them is kept. {picked.logbook ? "Its LOGBOOK is added to the one here: nothing is lost. " : ""}Your pictures and voice lines stay as they are; a picture that is not on this PC is left empty.</p>
        <div class="buttons">
          <button class="button accent-button" disabled={busy !== "" || blocked} title={blocked ? "Save or finish editing first" : "The app closes, and opens again with this save"} onclick={bring}>{busy === "restoring" ? "RESTARTING…" : "GET IT & RESTART"}</button>
          <button class="button" disabled={busy !== ""} onclick={() => (picked = null)}>CANCEL</button>
        </div>
        {#if blocked}<p class="message error">Save or finish what you are editing first.</p>{/if}
      </section>
    {/if}
  </div>
  <label class="setting">
    <span class="setting-text">
      <span class="setting-name">Save by itself</span>
      <span class="setting-hint">When you close the app, if something changed. Nothing is ever put on a PC by itself: you choose, with GET IT HERE.</span>
    </span>
    <input class="switch" type="checkbox" checked={account.auto} disabled={busy !== ""} onchange={(event) => choose(event.currentTarget, "auto")} />
  </label>
  <label class="setting">
    <span class="setting-text">
      <span class="setting-name">LOGBOOK too</span>
      <span class="setting-hint">It says when you played, your missions and your notes. Off, it stays on this PC, and it is erased from your saves.</span>
    </span>
    <input class="switch" type="checkbox" checked={account.logbook} disabled={busy !== ""} onchange={(event) => choose(event.currentTarget, "logbook")} />
  </label>
{/if}

<div class="setting block">
  <div class="setting-text">
    <span class="setting-name">What is saved</span>
    <span class="setting-hint">Only this, and only for you: no other player can see it. Kept in the European Union.</span>
  </div>
  <div class="lists">
    <ul>
      <li class="yes">Your cockpit panels and your templates</li>
      <li class="yes">Your HUDs</li>
      <li class="yes">Your dashboards</li>
      <li class="yes">The blueprints you want, those you craft, and those from scmdb.net</li>
      <li class="yes">Your alerts with their sound files, your themes and your other choices</li>
    </ul>
    <ul>
      <li>Your pictures, your voice lines and the sound file of your TITLES, never</li>
      <li>Your passphrase, paired phones, Stream Deck key</li>
      <li>Your player name and your party</li>
      <li class:yes={connected && account.logbook}>Your LOGBOOK{connected && account.logbook ? "" : ", unless you turn it on"}</li>
    </ul>
  </div>
  <p class="note">Pictures, voice lines and that sound stay on this PC: BACK UP, in HELP, puts them in a file of yours.</p>
  <a class="button again" href={PRIVACY} target="_blank" rel="noreferrer">PRIVACY</a>
</div>

{#if dialog}
  <AccountDialog what={dialog} onclose={() => (dialog = null)} ondeleted={(shares) => {
    [message, good] = [`Your account is deleted.${shares === "all" ? " Your shares are out of the gallery." : shares === "keep" ? " Your shares stay in the gallery." : ""}`, true];
  }} />
{/if}

<style>
  .setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 10px 24px;
    padding: 14px 16px;
    border: 1px solid color-mix(in srgb, var(--accent) 8%, var(--edge));
    border-radius: calc(5px * var(--round));
    background: color-mix(in srgb, var(--panel) 55%, transparent);
  }

  .setting.block {
    grid-template-columns: minmax(0, 1fr);
  }

  label.setting {
    cursor: pointer;
  }

  .setting-text {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .setting-name {
    color: var(--text);
    font: 600 0.92rem var(--font-ui);
  }

  .setting-hint,
  .chosen p {
    max-width: 68ch;
    margin: 0;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .note {
    margin: 0;
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.4;
  }

  .message,
  .chosen .message {
    color: var(--ink-ok);
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }

  .message.error,
  .chosen .message.error {
    color: var(--ink-error);
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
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
    font: 700 0.78rem var(--font-mono);
    letter-spacing: 0.05em;
  }

  .state i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--signal);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .saves li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    min-height: 44px;
    border-top: 1px solid var(--edge-soft);
    font: 600 0.86rem var(--font-ui);
  }

  .saves li:first-child {
    border-top: 0;
  }

  .saves small {
    color: var(--muted);
    font: 600 0.72rem var(--font-mono);
  }

  .grow {
    flex: 1;
  }

  a.button {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }

  .again {
    justify-self: start;
  }

  .chosen {
    display: grid;
    gap: 8px;
    padding: 12px 14px;
    border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--edge));
    border-radius: calc(4px * var(--round));
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
  }

  .chosen strong {
    color: var(--accent);
    font: 700 0.8rem var(--font-ui);
    letter-spacing: 0.06em;
  }

  .lists {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 24px;
    font: 0.84rem/1.6 var(--font-ui);
  }

  .lists li {
    display: flex;
    gap: 0.35em;
  }

  .lists li::before {
    content: "✕";
    color: var(--error);
    font-weight: 700;
  }

  .lists li.yes::before {
    content: "✓";
    color: var(--signal);
  }

  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 40px;
    height: 22px;
    margin: 0;
    border: 1px solid var(--edge);
    border-radius: calc(11px * var(--round));
    background: var(--panel-deep);
    cursor: pointer;
  }

  .switch::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 14px;
    height: 14px;
    border-radius: calc(7px * var(--round));
    background: var(--muted);
  }

  .switch:checked {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 28%, var(--panel-deep));
  }

  .switch:checked::after {
    background: var(--accent);
    transform: translateX(18px);
  }

  .switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  @media (max-width: 760px) {
    .setting,
    .lists {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
