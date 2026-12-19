import { useEffect, useRef } from "react";

/**
 * Locks the vault after `minutes` of inactivity (keyboard, mouse, wheel,
 * scroll, touch). Any activity restarts the countdown. The timer lives in the
 * WebView and calls the Rust `vault_lock` command.
 */
export function useIdleLock(
  enabled: boolean,
  minutes: number,
  onIdle: () => boolean | Promise<boolean> | void,
) {
  const callback = useRef(onIdle);
  callback.current = onIdle;

  useEffect(() => {
    if (!enabled) return;
    const delay = Math.max(1, minutes) * 60_000;
    let disposed = false;
    let timer = 0;

    const arm = (waitMs: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const result = await callback.current();
        if (!disposed && result === false) {
          // Locking failed (e.g. transient sidecar error): retry shortly even if
          // the user stays away from the keyboard.
          arm(Math.min(delay, 30_000));
        }
      }, waitMs);
    };

    arm(delay);

    const reset = () => {
      arm(delay);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "pointerdown",
      "keydown",
      "wheel",
      "scroll",
      "touchstart",
      "focus",
    ];
    for (const name of events) {
      window.addEventListener(name, reset, { passive: true, capture: true });
    }
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      for (const name of events) {
        window.removeEventListener(name, reset, { capture: true });
      }
    };
  }, [enabled, minutes]);
}
