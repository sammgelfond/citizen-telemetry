import { keepScreenOn } from "./keepAwake";

/**
 * The PC app's own window: its real Windows full screen (pywebview ignores the browser's, which
 * would only fill the window). App.svelte sets it in the PC app; null on the phone.
 */
export type NativeWindow = { isFullscreen: () => boolean; setFullscreen: (on: boolean) => void };
let nativeWindow: NativeWindow | null = null;

export function useNativeWindow(native: NativeWindow | null): void {
  nativeWindow = native;
}

/** The browser's full screen outlives the view: the player goes from tab to tab in it. */
let fullscreenHeld = false;

export function holdFullscreen(on: boolean): void {
  fullscreenHeld = on;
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
  let wentFullscreen = document.fullscreenElement !== null;

  function onFullscreenChange() {
    if (document.fullscreenElement) wentFullscreen = true;
    else if (wentFullscreen && !closed) onleave();
  }

  document.addEventListener("fullscreenchange", onFullscreenChange);
  void (async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      if (options.landscape) {
        const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
        await orientation.lock?.("landscape");
      }
    } catch {
      // No full screen (iPhone) or no orientation lock: the view still fills the window.
    }
  })();
  const letScreenSleep = keepScreenOn();

  return () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    letScreenSleep();
    if (options.landscape) {
      try {
        (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
      } catch {
        // nothing to unlock
      }
    }
    if (document.fullscreenElement && !fullscreenHeld) void document.exitFullscreen().catch(() => {});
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
