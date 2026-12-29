/**
 * On a phone or a tablet, a button of the cockpit sends while the finger is on it, as a key does, and not when the finger goes
 * up, as a page does. It waits just long enough to tell a press from a swipe, which turns the page and sends nothing.
 * Each touch is one press at most: the click the browser makes of it afterwards is dropped.
 */

/** How long a finger must stay in place to press, in milliseconds: shorter is quicker, longer is safer. Lifted before, it presses at once. */
export const STAYS = 60;
/** A finger that moved more than this, in pixels, is not pressing yet: the browser decides, as on any page. */
export const MOVED = 4;
/** A click the browser still makes of a touch comes at most this long after it, in milliseconds. */
export const LATE_CLICK = 700;

type Root = Pick<HTMLElement, "addEventListener">;
/** `wait`: the press to come; undefined once it has left. */
type Finger = { button: HTMLButtonElement; x: number; y: number; wait: ReturnType<typeof setTimeout> | undefined };

/** `which`: the buttons concerned. `ready`: false while the pages slide; a finger that stops them presses nothing by itself. */
export function pressOnTouch(root: Root, which: string, ready: () => boolean): void {
  const fingers = new Map<number, Finger>();
  /** When a button was last pressed by a touch. */
  const touched = new WeakMap<Element, number>();

  function press(finger: Finger) {
    clearTimeout(finger.wait);
    finger.wait = undefined;
    touched.set(finger.button, Date.now());
    finger.button.click();
  }

  function forget(id: number) {
    clearTimeout(fingers.get(id)?.wait);
    fingers.delete(id);
  }

  root.addEventListener(
    "touchstart",
    (event) => {
      if (!ready()) return;
      for (const touch of event.changedTouches) {
        const button = (touch.target as Element).closest<HTMLButtonElement>(which);
        if (!button || button.disabled) continue;
        const id = touch.identifier;
        forget(id);
        const finger: Finger = { button, x: touch.clientX, y: touch.clientY, wait: undefined };
        // Then the next frame: the browser tells of the moves just before it, and a slow device would press before it knew of
        // a swipe. Not counted from `event.timeStamp`: a page that hears of the touch late hears of the moves late too.
        finger.wait = setTimeout(
          () =>
            requestAnimationFrame(() => {
              if (fingers.get(id) !== finger || finger.wait === undefined) return;
              if (ready()) press(finger);
              else forget(id);
            }),
          STAYS
        );
        fingers.set(id, finger);
      }
    },
    { passive: true }
  );

  root.addEventListener(
    "touchmove",
    (event) => {
      for (const touch of event.changedTouches) {
        const finger = fingers.get(touch.identifier);
        if (finger?.wait !== undefined && Math.hypot(touch.clientX - finger.x, touch.clientY - finger.y) > MOVED) forget(touch.identifier);
      }
    },
    { passive: true }
  );

  root.addEventListener(
    "touchend",
    (event) => {
      for (const touch of event.changedTouches) {
        const finger = fingers.get(touch.identifier);
        if (!finger) continue;
        fingers.delete(touch.identifier);
        if (finger.wait !== undefined) press(finger);
        else touched.set(finger.button, Date.now());
        if (event.cancelable) event.preventDefault();
      }
    },
    { passive: false }
  );

  // The browser took the finger: the page slides.
  root.addEventListener("touchcancel", (event) => {
    for (const touch of event.changedTouches) forget(touch.identifier);
  });

  // Should a browser make a click all the same: never a second press. Ours is not trusted; a keyboard's has no `detail`.
  root.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted || event.detail === 0) return;
      const button = (event.target as Element).closest(which);
      if (!button || Date.now() - (touched.get(button) ?? -Infinity) > LATE_CLICK) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true }
  );
}
