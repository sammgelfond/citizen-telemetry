import type { VoiceLevel, VoiceStyle } from "./soundAlerts";

/**
 * Plays spoken alert lines one at a time (two lines at once cannot be understood). A line already
 * waiting or being spoken is not queued again, so a repeating alert never piles up. COCKPIT CHIME
 * plays a two-tone chime first (its notes follow the line's level); RADIO filters the voice like a
 * helmet radio; `twice` says the line a second time (the player's choice). Without a `url`, only the chime. The files are made at an even loudness, so `volume` (0..1) is the only gain.
 */
export type VoiceRequest = {
  key: string;
  url: string | null;
  level: VoiceLevel;
  style: VoiceStyle;
  twice: boolean;
  volume: number;
  /** A height at landing, true for a moment only: it takes the place of the one waiting, and is dropped when its turn comes late. */
  latest?: boolean;
};

const CHIMES: Record<VoiceLevel, number[]> = { major: [880, 660], minor: [740, 740], info: [660, 880] };
const CHIME_GAP = 0.16;
const CHIME_LENGTH = 0.14;
const PAUSE_MS = 220;
const LATE_MS = 1000;

export function createVoicePlayer(onError: (message: string) => void) {
  let context: AudioContext | null = null;
  const buffers = new Map<string, Promise<AudioBuffer>>();
  const queue: (VoiceRequest & { asked: number })[] = [];
  const sources = new Set<AudioScheduledSourceNode>();
  let current: string | null = null;
  let generation = 0;

  function audio(): AudioContext {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    return context;
  }

  function load(url: string): Promise<AudioBuffer> {
    let buffer = buffers.get(url);
    if (!buffer) {
      buffer = fetch(url)
        .then((response) => {
          if (!response.ok) throw new Error(`${response.status} ${url}`);
          return response.arrayBuffer();
        })
        .then((data) => audio().decodeAudioData(data));
      buffer.catch(() => buffers.delete(url));
      buffers.set(url, buffer);
    }
    return buffer;
  }

  function finish(source: AudioScheduledSourceNode): Promise<void> {
    sources.add(source);
    return new Promise((done) => {
      source.onended = () => {
        sources.delete(source);
        done();
      };
    });
  }

  function chime(level: VoiceLevel, volume: number): Promise<void> {
    const ctx = audio();
    const start = ctx.currentTime + 0.02;
    const ends = CHIMES[level].map((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = frequency;
      const at = start + index * CHIME_GAP;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.3 * volume, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + CHIME_LENGTH);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(at);
      oscillator.stop(at + CHIME_LENGTH + 0.04);
      return finish(oscillator);
    });
    return Promise.all(ends).then(() => undefined);
  }

  function radio(ctx: AudioContext, input: AudioNode, volume: number): AudioNode {
    const low = ctx.createBiquadFilter();
    low.type = "highpass";
    low.frequency.value = 400;
    const high = ctx.createBiquadFilter();
    high.type = "lowpass";
    high.frequency.value = 3200;
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let index = 0; index < curve.length; index += 1) curve[index] = Math.tanh(2.2 * (index / 512 - 1));
    drive.curve = curve;
    // The short hiss of a radio opening.
    const hiss = ctx.createBufferSource();
    const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.25), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) samples[index] = (Math.random() * 2 - 1) * 0.05;
    hiss.buffer = noise;
    const hissGain = ctx.createGain();
    hissGain.gain.value = volume;
    hiss.connect(hissGain).connect(ctx.destination);
    hiss.start();
    void finish(hiss);
    return input.connect(low).connect(high).connect(drive);
  }

  function say(buffer: AudioBuffer, style: VoiceStyle, volume: number): Promise<void> {
    const ctx = audio();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const output = style === "radio" ? radio(ctx, source, volume) : source;
    output.connect(gain).connect(ctx.destination);
    const ended = finish(source);
    source.start();
    return ended;
  }

  async function speak(request: VoiceRequest, mine: number): Promise<void> {
    const buffer = request.url === null ? null : await load(request.url);
    if (mine !== generation) return;
    if (buffer && request.style === "chime") await chime(request.level, request.volume);
    if (mine !== generation) return;
    const once = () => (buffer ? say(buffer, request.style, request.volume) : chime(request.level, request.volume));
    await once();
    if (request.twice && mine === generation) {
      await new Promise((done) => setTimeout(done, PAUSE_MS));
      if (mine === generation) await once();
    }
  }

  async function pump(): Promise<void> {
    if (current !== null) return;
    let next = queue.shift();
    while (next?.latest && Date.now() - next.asked > LATE_MS) next = queue.shift();
    if (!next) return;
    current = next.key;
    const mine = generation;
    try {
      await speak(next, mine);
      await new Promise((done) => setTimeout(done, PAUSE_MS));
    } catch (error) {
      onError(String(error));
    } finally {
      if (mine === generation) current = null;
      void pump();
    }
  }

  return {
    play(request: VoiceRequest): void {
      if (current === request.key || queue.some((waiting) => waiting.key === request.key)) return;
      const waiting = request.latest ? queue.findIndex((one) => one.latest) : -1;
      if (waiting >= 0) queue.splice(waiting, 1);
      queue.push({ ...request, asked: Date.now() });
      void pump();
    },
    /** A line is being spoken, or waits for its turn. */
    get busy(): boolean {
      return current !== null || queue.length > 0;
    },
    stop(): void {
      generation += 1;
      queue.length = 0;
      current = null;
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
      sources.clear();
    }
  };
}
