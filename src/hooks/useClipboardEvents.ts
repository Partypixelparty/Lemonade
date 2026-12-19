import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

import type { ClipboardState } from "../lib/types";

/**
 * Listens to the Rust clipboard scrubber. The WebView never touches the
 * clipboard directly – it only learns that a secret was placed there and when
 * the countdown expires.
 */
export function useClipboardEvents() {
  const [clip, setClip] = useState<ClipboardState | null>(null);

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    const register = async () => {
      const offArmed = await listen<ClipboardState>("clipboard:armed", (event) => {
        if (!disposed) setClip(event.payload);
      });
      if (disposed) {
        offArmed();
        return;
      }
      const offCleared = await listen<{ label: string; cleared: boolean; reason: string }>(
        "clipboard:cleared",
        () => {
          if (!disposed) setClip(null);
        },
      );
      if (disposed) {
        offArmed();
        offCleared();
        return;
      }
      unlisteners.push(offArmed, offCleared);
    };
    register().catch(() => {});

    return () => {
      disposed = true;
      for (const off of unlisteners) off();
    };
  }, []);

  return { clip, setClip };
}
