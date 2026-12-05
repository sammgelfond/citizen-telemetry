<script lang="ts">
  import { onMount } from "svelte";
  import { codeFromSearch } from "./phone";

  let { onpaired }: { onpaired: () => void } = $props();

  let code = $state("");
  let busy = $state(false);
  let error = $state("");

  onMount(() => {
    const fromLink = codeFromSearch(location.search);
    // Drop the code from the address bar and history: it is single-use anyway.
    if (location.search) history.replaceState(null, "", location.pathname);
    if (fromLink) {
      code = fromLink;
      void submit();
    }
  });

  async function submit() {
    const clean = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(clean)) {
      error = "Type the 6 digits shown on the PC.";
      return;
    }
    busy = true;
    error = "";
    try {
      const response = await fetch("/api/remote/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: clean })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `Pairing failed (${response.status}).`);
      onpaired();
    } catch (problem) {
      error = problem instanceof Error ? problem.message : String(problem);
      code = "";
    } finally {
      busy = false;
    }
  }
</script>

<section class="pairing" aria-labelledby="pair-title">
  <h2 id="pair-title">PAIR THIS PHONE</h2>
  <p>On the PC, open <b>PHONE</b> in Citizen Telemetry, press <b>PAIR A PHONE</b>, then type the code shown.</p>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <input
      bind:value={code}
      inputmode="numeric"
      autocomplete="one-time-code"
      maxlength="7"
      placeholder="000 000"
      aria-label="Pairing code"
      disabled={busy}
    />
    <button class="button accent-button" type="submit" disabled={busy}>{busy ? "PAIRING…" : "PAIR"}</button>
  </form>
  {#if error}<p class="problem" role="alert">{error}</p>{/if}
  <small>Nothing is sent outside your home network.</small>
</section>

<style>
  .pairing {
    display: grid;
    width: min(420px, 100%);
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    margin: 24px auto;
    padding: 20px;
    border: 1px solid color-mix(in srgb, var(--accent) 12%, var(--edge));
    background: color-mix(in srgb, var(--background) 82%, var(--panel));
  }

  h2 {
    margin: 0;
    color: var(--accent, #e7c75f);
    font-size: 1rem;
    letter-spacing: 0.12em;
  }

  p {
    margin: 0;
    color: color-mix(in srgb, var(--edge) 16%, color-mix(in srgb, var(--accent) 9%, var(--text)));
  }

  form {
    display: flex;
    gap: 10px;
  }

  input {
    width: 100%;
    min-width: 0;
    flex: 1;
    padding: 10px 12px;
    font: 700 1.6rem var(--font-mono);
    letter-spacing: 0.16em;
    text-align: center;
  }

  .problem {
    padding: 8px 10px;
    border-left: 3px solid color-mix(in srgb, var(--background) 11%, color-mix(in srgb, var(--error) 92%, var(--text)));
    background: color-mix(in srgb, var(--error) 10%, transparent);
    color: var(--ink-error);
  }

  small {
    color: color-mix(in srgb, var(--background) 41%, color-mix(in srgb, var(--accent) 16%, var(--text)));
  }
</style>
