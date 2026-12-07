import keepAwakeVideo from "./keep-awake.mp4";

/**
 * The PC app's own window: its real Windows full screen (pywebview ignores the browser's, which
 * would only fill the window). App.svelte sets it in the PC app; null on the phone.
 */
export type NativeWindow = { isFullscreen: () => boolean; setFullscreen: (on: boolean) => void };
let nativeWindow: NativeWindow | null = null;

export function useNativeWindow(native: NativeWindow | null): void {
  nativeWindow = native;
}

/**
 * Full-screen views (the cockpit pages, the dashboard): the browser's full screen when it allows
 * it (not on iPhone), the window's own full screen in the PC app, and the screen kept on.
 * Returns the function that leaves; `onleave` runs when the player leaves another way (Esc, the
 * phone's back gesture).
 */
export function openFullView(onleave: () => void, options: { landscape?: boolean } = {}): () => void {
  if (nativeWindow) return openNativeFullView(nativeWindow, onleave);
  let closed = false;
  let wentFullscreen = false;
  let wakeLock: { release: () => Promise<void> } | null = null;
  let video: HTMLVideoElement | null = null;

  function onFullscreenChange() {
    if (document.fullscreenElement) wentFullscreen = true;
    else if (wentFullscreen && !closed) onleave();
  }

  async function keepScreenOn() {
    const api = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!api || !window.isSecureContext) return playKeepAwakeVideo();
    try {
      const lock = await api.request("screen");
      if (closed) void lock.release().catch(() => {});
      else wakeLock = lock;
    } catch {
      wakeLock = null;
      playKeepAwakeVideo();
    }
  }

  /**
   * The phone's link is plain HTTP, where browsers refuse the wake lock: a tiny black, silent,
   * muted video plays in a loop instead, since phones keep the screen on while a video plays. It
   * covers the screen behind the view (browsers ignore tiny or off-screen videos) but is fully
   * transparent and takes no touches. Muted, so it never stops the player's music.
   */
  function playKeepAwakeVideo() {
    if (closed) return;
    if (!video) {
      video = document.createElement("video");
      video.src = keepAwakeVideo;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("muted", "");
      video.setAttribute("aria-hidden", "true");
      video.tabIndex = -1;
      video.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;pointer-events:none;z-index:-1";
      document.body.append(video);
    }
    void video.play().catch(() => {}); // refused: the screen just follows its own timeout
  }

  function onVisibility() {
    // The browser drops the wake lock when the page is hidden; take it again on return.
    if (document.visibilityState === "visible" && !closed) void keepScreenOn();
  }

  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("visibilitychange", onVisibility);
  void (async () => {
    try {
      await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      if (options.landscape) {
        const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
        await orientation.lock?.("landscape");
      }
    } catch {
      // No full screen (iPhone) or no orientation lock: the view still fills the window.
    }
  })();
  void keepScreenOn();

  return () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    document.removeEventListener("visibilitychange", onVisibility);
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      video = null;
    }
    if (options.landscape) {
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
      } catch {
        // nothing to unlock
      }
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  };
}

/**
 * In the PC app: the window goes full screen (unless the player already put it there with F11)
 * and comes back when the view closes. Esc closes the view and only the view: the window's own
 * Esc handler sees the key as used.
 */
function openNativeFullView(native: NativeWindow, onleave: () => void): () => void {
  let closed = false;
  const wasFullscreen = native.isFullscreen();
  if (!wasFullscreen) native.setFullscreen(true);

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    onleave();
  }
  window.addEventListener("keydown", onKeydown, { capture: true });

  return () => {
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKeydown, { capture: true });
    if (!wasFullscreen) native.setFullscreen(false);
  };
}
