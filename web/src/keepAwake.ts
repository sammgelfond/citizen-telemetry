import { writable } from "svelte/store";

import soundVideo from "./keep-awake-sound.mp4?inline";
import keepAwakeVideo from "./keep-awake.mp4";

/**
 * Safari, and every browser of an iPhone or iPad: they let the screen sleep during a muted or looping video. Only one
 * with a sound track keeps it on, and it must start from a touch: hence KEEP SCREEN ON, off by default.
 */
export function needsSoundVideo(vendor: string): boolean {
  return vendor.startsWith("Apple");
}

const SOUND_KEY = "keep-screen-on";
const apple = typeof navigator !== "undefined" && needsSoundVideo(navigator.vendor ?? "");
let withSound = apple && localStorage.getItem(SOUND_KEY) === "on";

/** The video with a sound track plays: the screen stays on. */
export const soundVideoPlays = writable(false);

export function keepsWithSound(): boolean {
  return withSound;
}

/** KEEP SCREEN ON, from a touch. */
export function keepWithSound(on: boolean): void {
  withSound = on;
  if (on) localStorage.setItem(SOUND_KEY, "on");
  else localStorage.removeItem(SOUND_KEY);
  if (!stopKeeping) return;
  stopKeeping();
  stopKeeping = startKeeping();
}

/** Safari's own setting (16.4 and later): "ambient" plays beside the player's music instead of stopping it. */
function besideMusic(on: boolean): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = on ? "ambient" : "auto";
}

/** Who wants the screen on right now: the phone's page, a full-screen view, or both. */
let holders = 0;
let stopKeeping: (() => void) | null = null;

/** Keeps the screen on until the returned function is called; several may ask at once. */
export function keepScreenOn(): () => void {
  holders += 1;
  stopKeeping ??= startKeeping();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holders -= 1;
    if (holders > 0) return;
    stopKeeping?.();
    stopKeeping = null;
  };
}

function startKeeping(): () => void {
  let closed = false;
  let wakeLock: { release: () => Promise<void> } | null = null;
  let video: HTMLVideoElement | null = null;

  async function keepOn() {
    const api = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!api || !window.isSecureContext) return playVideo();
    try {
      const lock = await api.request("screen");
      if (closed) void lock.release().catch(() => {});
      else wakeLock = lock;
    } catch {
      wakeLock = null;
      playVideo();
    }
  }

  /**
   * The phone's link is plain HTTP, where browsers refuse the wake lock: a tiny black, silent,
   * muted video plays in a loop instead, since phones keep the screen on while a video plays. It
   * covers the screen behind the page (browsers ignore tiny or off-screen videos) but is fully
   * transparent and takes no touches. Muted, so it never stops the player's music.
   */
  function playVideo() {
    if (closed || (apple && !withSound)) return;
    if (!video) {
      video = document.createElement("video");
      if (withSound) addSound(video);
      else {
        video.src = keepAwakeVideo;
        video.muted = true;
        video.loop = true;
        video.setAttribute("muted", "");
      }
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("aria-hidden", "true");
      video.tabIndex = -1;
      video.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;pointer-events:none;z-index:-1";
      document.body.append(video);
    }
    void video.play().catch(() => {}); // refused (a battery saver): the next touch tries again
  }

  /** A minute of silence, sent back before its end: a loop would not count. */
  function addSound(video: HTMLVideoElement) {
    besideMusic(true);
    video.src = soundVideo;
    video.addEventListener("timeupdate", () => {
      if (video.currentTime > 50) video.currentTime = 1;
    });
    video.addEventListener("playing", () => soundVideoPlays.set(!closed));
    video.addEventListener("pause", () => soundVideoPlays.set(false));
  }

  function onVisibility() {
    // The browser drops the wake lock when the page is hidden; take it again on return.
    if (document.visibilityState === "visible") void keepOn();
  }

  function onTouch() {
    if (video?.paused) playVideo();
  }

  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("click", onTouch, { capture: true });
  document.addEventListener("touchend", onTouch, { capture: true });
  void keepOn();

  return () => {
    closed = true;
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("click", onTouch, { capture: true });
    document.removeEventListener("touchend", onTouch, { capture: true });
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      video = null;
    }
    if (apple) {
      soundVideoPlays.set(false);
      besideMusic(false);
    }
  };
}
