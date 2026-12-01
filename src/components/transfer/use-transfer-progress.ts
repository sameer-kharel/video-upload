"use client";

import { useEffect, useState } from "react";
import type { TransferTracker } from "@/lib/transfer";

export type TransferView = {
  percent: number;
  bytes: number;
  /** Bytes per second, averaged over the last few seconds (0 while measuring). */
  speed: number;
  /** Seconds left, or null while measuring. */
  secondsLeft: number | null;
  /** Seconds until a server-requested pause ends, or 0. */
  pausedFor: number;
};

const EMPTY: TransferView = { percent: 0, bytes: 0, speed: 0, secondsLeft: null, pausedFor: 0 };

/** Ten times a second, eases the shown progress toward the tracker's estimate. Never goes backwards. */
export function useTransferProgress(tracker: TransferTracker | null, active: boolean): TransferView {
  const [state, setState] = useState<{ tracker: TransferTracker | null; view: TransferView }>({
    tracker: null,
    view: EMPTY,
  });

  useEffect(() => {
    if (!tracker || !active) return;
    let shown = tracker.confirmed;
    const history: { t: number; bytes: number }[] = [];
    const tick = () => {
      const now = performance.now();
      const target = tracker.estimate(now);
      // Ease toward the estimate; catch up faster when far behind (e.g. several parts just finished).
      const gap = target - shown;
      shown = Math.max(shown, shown + gap * (gap > tracker.total * 0.1 ? 0.5 : 0.3));
      history.push({ t: now, bytes: shown });
      while (history.length > 1 && history[0].t < now - 4000) history.shift();
      const oldest = history[0];
      const seconds = (now - oldest.t) / 1000;
      const speed = seconds >= 1 ? (shown - oldest.bytes) / seconds : 0;
      setState({
        tracker,
        view: {
          percent: tracker.total > 0 ? Math.min(100, Math.floor((shown / tracker.total) * 100)) : 0,
          bytes: shown,
          speed,
          secondsLeft: speed > 0 ? (tracker.total - shown) / speed : null,
          pausedFor: Math.max(0, Math.ceil((tracker.pausedUntil - now) / 1000)),
        },
      });
    };
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [tracker, active]);

  // A new transfer starts from zero, not from the previous one's numbers.
  return state.tracker === tracker ? state.view : EMPTY;
}
