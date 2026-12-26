import assert from "node:assert/strict";
import test from "node:test";
import { createVoicePlayer } from "../src/voicePlayer.ts";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test("a height waits for its turn only while it is true; the other lines always come", async (t) => {
  const before = { AudioContext: globalThis.AudioContext, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, before));
  const heard = [];
  // Each line's "sound" is its address; its length is in the address.
  globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => url });
  globalThis.AudioContext = class {
    state = "running";
    decodeAudioData = async (url) => url;
    createGain = () => ({ gain: {}, connect: (to) => to });
    createBufferSource = () => ({
      connect: (to) => to,
      start() {
        heard.push(this.buffer);
        setTimeout(() => this.onended(), Number(this.buffer.split("/")[1]));
      }
    });
  };
  const player = createVoicePlayer(assert.fail);
  const play = (line, ms, latest) => player.play({ key: line, url: `${line}/${ms}`, level: "info", style: "plain", twice: false, volume: 1, latest });

  play("gear", 100);
  play("50", 10, true);
  play("30", 10, true);
  play("touchdown", 10);
  await wait(900);
  assert.deepEqual(heard, ["gear/100", "30/10", "touchdown/10"], "30 took the place of 50");

  heard.length = 0;
  play("long", 1050);
  play("20", 10, true);
  play("touchdown", 10);
  await wait(1700);
  assert.deepEqual(heard, ["long/1050", "touchdown/10"], "20 came too late");
});
