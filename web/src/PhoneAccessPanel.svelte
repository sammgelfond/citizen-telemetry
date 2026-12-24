<script lang="ts">
  import { onMount } from "svelte";
  import qrcode from "qrcode-generator";
  import { pairingUrl, qrPath, type RemoteInfo, parseRemoteInfo } from "./phone";

  let { onclose, revision = 0 }: { onclose: () => void; /** Bumps when the state stream reports a change. */ revision?: number } = $props();

  let info = $state<RemoteInfo | null>(null);
  let address = $state("");
  let busy = $state(false);
  let error = $state("");
  let secondsLeft = $state(0);
  let timer: number | undefined;

  const url = $derived(info?.pairing && address ? pairingUrl(address, info.port, info.pairing.code) : "");
  const qr = $derived.by(() => {
    if (!url) return null;
    const code = qrcode(0, "M");
    code.addData(url);
    code.make();
    const size = code.getModuleCount();
    return { size, path: qrPath(size, (row, col) => code.isDark(row, col)) };
  });

  onMount(() => {
    void load();
    timer = window.setInterval(() => {
      if (secondsLeft > 0) secondsLeft -= 1;
    }, 1000);
    return () => window.clearInterval(timer);
  });

  // A phone paired or the access changed elsewhere: refresh the list.
  let seen = 0;
  $effect(() => {
    const value = revision;
    if (value === seen) return;
    seen = value;
    void load();
  });

  function take(raw: unknown) {
    const next = parseRemoteInfo(raw);
    if (!next) throw new Error("Unexpected answer from the app.");
    info = next;
    if (!next.addresses.includes(address)) address = next.addresses[0] ?? "";
    secondsLeft = next.pairing?.expiresIn ?? 0;
  }

  async function call(path: string, body?: unknown) {
    busy = true;
    error = "";
    try {
      const response = await fetch(path, body === undefined ? undefined : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status}).`);
      take(data);
    } catch (problem) {
      error = problem instanceof Error ? problem.message : String(problem);
    } finally {
      busy = false;
    }
  }

  const load = () => call("/api/remote");
  const setEnabled = (enabled: boolean) => call("/api/remote/enable", { enabled });
  const newCode = () => call("/api/remote/code", {});
  const revoke = (id: string) => call("/api/remote/revoke", { id });

  function pairedDate(seconds: number): string {
    return seconds ? new Date(seconds * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
  }
</script>

<div class="phone-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) onclose(); }}>
  <div class="phone-panel" role="dialog" aria-modal="true" aria-labelledby="phone-title">
    <header>
      <div>
        <h2 id="phone-title">PHONE ACCESS</h2>
        <p>Use your phone (Android or iPhone) on the same Wi-Fi as a second screen for telemetry and cockpit buttons.</p>
      </div>
      <button class="icon-button" aria-label="Close" title="Close" onclick={onclose}>✕</button>
    </header>

    {#if info}
      <div class="switch-row">
        <button
          class="button"
          class:accent-button={!info.enabled}
          disabled={busy}
          onclick={() => setEnabled(!info?.enabled)}
        >{info.enabled ? "TURN OFF" : "TURN ON"}</button>
        <span class:on={info.listening} class="state">
          {#if info.listening}ON · LISTENING ON PORT {info.port}{:else if info.enabled}ON · NOT LISTENING{:else}OFF · NOTHING IS OPEN TO THE NETWORK{/if}
        </span>
      </div>

      {#if info.error}<p class="problem">{info.error}</p>{/if}

      {#if info.listening}
        {#if info.addresses.length === 0}
          <p class="problem">This PC has no home-network address. Connect it to your router (Wi-Fi or cable) and reopen this panel.</p>
        {:else}
          {#if info.addresses.length > 1}
            <label class="address-pick">
              <span>PC ADDRESS</span>
              <select bind:value={address}>
                {#each info.addresses as option (option)}<option value={option}>{option}</option>{/each}
              </select>
              <small>Pick the one on your home Wi-Fi (usually 192.168…). Others may be a VPN.</small>
            </label>
          {/if}

          <section class="pairing">
            {#if info.pairing && secondsLeft > 0 && qr}
              <svg class="qr" viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} role="img" aria-label="QR code to pair a phone">
                <rect x="-4" y="-4" width={qr.size + 8} height={qr.size + 8} fill="#fff" />
                <path d={qr.path} fill="#000" shape-rendering="crispEdges" />
              </svg>
              <div class="pairing-text">
                <ol>
                  <li>Scan the code with the phone's camera, or open <b class="url">http://{address}:{info.port}</b> in Chrome.</li>
                  <li>If asked, type this code:</li>
                </ol>
                <strong class="code">{info.pairing.code.slice(0, 3)} {info.pairing.code.slice(3)}</strong>
                <small>Works once · expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</small>
                <button class="button" disabled={busy} onclick={newCode}>NEW CODE</button>
              </div>
            {:else}
              <div class="pairing-text">
                <p>To add a phone, show a pairing code. It works once, for 5 minutes.</p>
                <button class="button accent-button" disabled={busy} onclick={newCode}>PAIR A PHONE</button>
              </div>
            {/if}
          </section>
        {/if}
      {/if}

      <section class="devices">
        <h3>PAIRED PHONES <span>{info.devices.length}</span></h3>
        {#if info.devices.length === 0}
          <p class="muted">None yet.</p>
        {:else}
          <ul>
            {#each info.devices as device (device.id)}
              <li>
                <span>{device.name}</span>
                <small>{pairedDate(device.paired)}</small>
                <button class="button danger-button" disabled={busy} onclick={() => revoke(device.id)}>REMOVE</button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <details class="help">
        <summary>The phone cannot connect?</summary>
        <ul>
          <li>The phone and the PC must be on the same Wi-Fi (not mobile data, not a guest network).</li>
          <li>When Windows asks, allow Citizen Telemetry on <b>private networks</b>. In Windows settings, the Wi-Fi network profile must be <b>Private</b>, not Public.</li>
          <li>Pause any VPN on the phone.</li>
          <li>Buttons only press keys while Star Citizen is the active window on the PC.</li>
        </ul>
      </details>
    {:else if error}
      <p class="problem">{error}</p>
    {:else}
      <p class="muted">Loading…</p>
    {/if}

    {#if info && error}<p class="problem">{error}</p>{/if}
  </div>
</div>

<style>
  .phone-backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: start center;
    padding: 64px 16px 16px;
    overflow-y: auto;
    background: rgb(8 8 6 / 72%);
  }

  .phone-panel {
    display: grid;
    width: min(620px, 100%);
    gap: 14px;
    padding: 18px;
    border: 1px solid color-mix(in srgb, var(--accent) 12%, var(--edge));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
    box-shadow: 0 18px 48px rgb(0 0 0 / 55%);
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  h2,
  h3 {
    margin: 0;
    letter-spacing: 0.12em;
  }

  h2 {
    color: var(--accent, #e7c75f);
    font-size: 1rem;
  }

  h3 {
    font-size: 0.78rem;
  }

  h3 span {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
  }

  header p,
  .muted {
    margin: 4px 0 0;
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.85rem;
  }

  .switch-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .state {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
    font: 600 0.72rem var(--font-mono);
    letter-spacing: 0.06em;
  }

  .state.on {
    color: var(--ink-ok);
  }

  .problem {
    margin: 0;
    padding: 8px 10px;
    border-left: 3px solid color-mix(in srgb, var(--background) 11%, color-mix(in srgb, var(--error) 92%, var(--text)));
    background: color-mix(in srgb, var(--error) 10%, transparent);
    color: var(--ink-error);
    font-size: 0.85rem;
  }

  .address-pick {
    display: grid;
    gap: 4px;
  }

  .address-pick span {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
    font-size: 0.7rem;
    letter-spacing: 0.1em;
  }

  .address-pick select {
    width: max-content;
  }

  .address-pick small {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
  }

  .pairing {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 18px;
    padding: 14px;
    border: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
    background: color-mix(in srgb, var(--panel) 71%, var(--panel-deep));
  }

  .qr {
    width: 188px;
    height: 188px;
    flex: none;
  }

  .pairing-text {
    display: grid;
    min-width: 0;
    flex: 1 1 240px;
    justify-items: start;
    gap: 8px;
  }

  .pairing-text p,
  ol {
    margin: 0;
    color: color-mix(in srgb, var(--edge) 16%, color-mix(in srgb, var(--accent) 9%, var(--text)));
    font-size: 0.86rem;
  }

  ol {
    display: grid;
    gap: 4px;
    padding-left: 18px;
  }

  .url {
    color: var(--ink-bright);
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }

  .code {
    color: var(--accent, #e7c75f);
    font: 700 2rem var(--font-mono);
    letter-spacing: 0.12em;
  }

  .pairing-text small {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
  }

  .devices {
    display: grid;
    gap: 8px;
  }

  .devices ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .devices li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border: 1px solid color-mix(in srgb, var(--background) 36%, color-mix(in srgb, var(--accent) 11%, var(--edge)));
  }

  .devices li span {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .devices li small {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
  }

  .danger-button {
    border-color: color-mix(in srgb, var(--error) 49%, var(--panel));
    color: var(--ink-error);
  }

  .help {
    color: color-mix(in srgb, var(--background) 31%, color-mix(in srgb, var(--accent-bright) 16%, var(--text)));
    font-size: 0.84rem;
  }

  .help summary {
    cursor: pointer;
    color: color-mix(in srgb, var(--edge) 16%, color-mix(in srgb, var(--accent) 9%, var(--text)));
  }

  .help ul {
    display: grid;
    gap: 4px;
    margin: 8px 0 0;
    padding-left: 18px;
  }
</style>
