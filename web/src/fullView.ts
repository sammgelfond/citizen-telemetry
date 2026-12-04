/**
 * Full-screen views (the cockpit pages, the dashboard): the browser's full screen when it allows
 * it (not on iPhone, and only the window itself in the PC app), and the screen kept on.
 * Returns the function that leaves; `onleave` runs when the player leaves another way (Esc, the
 * phone's back gesture).
 */
export function openFullView(onleave: () => void, options: { landscape?: boolean } = {}): () => void {
  let closed = false;
  let wentFullscreen = false;
  let wakeLock: { release: () => Promise<void> } | null = null;

  function onFullscreenChange() {
    if (document.fullscreenElement) wentFullscreen = true;
    else if (wentFullscreen && !closed) onleave();
  }

  async function keepScreenOn() {
    try {
      const api = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      const lock = (await api?.request("screen")) ?? null;
      if (closed) void lock?.release().catch(() => {});
      else wakeLock = lock;
    } catch {
      wakeLock = null; // needs HTTPS on most phones: the screen just follows its own timeout
    }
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
