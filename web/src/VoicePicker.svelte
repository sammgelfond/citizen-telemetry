<script lang="ts">
  import {
    MY_VOICE_PREFIX,
    myVoiceName,
    VOICE_LINES,
    VOICE_SPEAKERS,
    VOICE_STYLES,
    type MyVoiceLine,
    type VoiceChoice,
    type VoiceSpeaker,
    type VoiceStyle
  } from "./soundAlerts";

  // A rule's spoken line: OFF keeps its audio file; picking a line replaces the file.
  // MY LINES: the player's own, made with Citizen Telemetry Voices (no speaker to pick: the file has one).
  let {
    voice,
    label,
    myLines = [],
    onchange
  }: { voice: VoiceChoice | undefined; label: string; myLines?: readonly MyVoiceLine[]; onchange: (voice: VoiceChoice | null) => void } = $props();

  const mine = $derived(myVoiceName(voice?.line));
  // A line of mine that left the folder stays chosen (it plays nothing) until the player picks another.
  const missing = $derived(mine !== null && !myLines.some((line) => line.id === mine) ? mine : null);

  const groups = [...new Set(VOICE_LINES.map((line) => line.group))].map((group) => ({
    group,
    lines: VOICE_LINES.filter((line) => line.group === group)
  }));

  function pickLine(event: Event) {
    const line = (event.currentTarget as HTMLSelectElement).value;
    if (!line) return onchange(null);
    onchange({ line, speaker: voice?.speaker ?? "heart", style: voice?.style ?? "chime", ...(voice?.twice ? { twice: true } : {}) });
  }

  function pickSpeaker(event: Event) {
    if (voice) onchange({ ...voice, speaker: (event.currentTarget as HTMLSelectElement).value as VoiceSpeaker });
  }

  function pickTwice(event: Event) {
    if (!voice) return;
    const { twice: _, ...once } = voice;
    onchange((event.currentTarget as HTMLInputElement).checked ? { ...voice, twice: true } : once);
  }

  function pickStyle(event: Event) {
    if (voice) onchange({ ...voice, style: (event.currentTarget as HTMLSelectElement).value as VoiceStyle });
  }
</script>

<div class="voice-picker">
  <label>
    <span>VOICE</span>
    <select value={voice?.line ?? ""} aria-label={`${label} spoken line`} onchange={pickLine}>
      <option value="">OFF · use an audio file</option>
      {#if myLines.length || missing}
        <optgroup label="MY LINES">
          {#each myLines as line (line.id)}
            <option value={MY_VOICE_PREFIX + line.id}>"{line.text}"{line.voice ? ` · ${line.voice}` : ""}</option>
          {/each}
          {#if missing}
            <option value={MY_VOICE_PREFIX + missing}>{missing} · FILE MISSING</option>
          {/if}
        </optgroup>
      {/if}
      {#each groups as { group, lines } (group)}
        <optgroup label={group}>
          {#each lines as line (line.id)}
            <option value={line.id}>"{line.text}"</option>
          {/each}
        </optgroup>
      {/each}
    </select>
  </label>
  {#if voice}
    {#if mine === null}
    <label>
      <span>SPEAKER</span>
      <select value={voice.speaker} aria-label={`${label} speaker`} onchange={pickSpeaker}>
        {#each VOICE_SPEAKERS as speaker (speaker.id)}
          <option value={speaker.id}>{speaker.name} · {speaker.about}</option>
        {/each}
      </select>
    </label>
    {/if}
    <label>
      <span>SOUND</span>
      <select value={voice.style} aria-label={`${label} voice style`} onchange={pickStyle}>
        {#each VOICE_STYLES as style (style.id)}
          <option value={style.id}>{style.name}</option>
        {/each}
      </select>
    </label>
    <label class="voice-twice">
      <input type="checkbox" checked={voice.twice === true} aria-label={`${label} say twice`} onchange={pickTwice} />
      <span>SAY TWICE</span>
    </label>
  {/if}
</div>

