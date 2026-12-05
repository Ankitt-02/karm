import { useEffect, useState } from 'react';
import { getLocalDateKey } from '@/lib/date';
import { useKarmStore } from '@/store/useKarmStore';

/**
 * Provides a live Date synced to local wall-clock seconds,
 * and triggers midnight rollover reconciliation when the local calendar date changes.
 */
export function useLiveClock(): Date {
  const [now, setNow] = useState<Date>(() => new Date());
  const reconcileDayRollover = useKarmStore((s) => s.reconcileDayRollover);

  useEffect(() => {
    let lastDateKey = getLocalDateKey(new Date());

    const checkRollover = () => {
      const current = new Date();
      setNow(current);
      const key = getLocalDateKey(current);
      if (key !== lastDateKey) {
        lastDateKey = key;
        reconcileDayRollover(current);
      }
    };

    const interval = window.setInterval(checkRollover, 1000);
    const onFocus = () => {
      reconcileDayRollover(new Date());
      setNow(new Date());
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [reconcileDayRollover]);

  return now;
}

/**
 * Drives both the Focus Session timer and the Entertainment Wallet countdown timer
 * using real elapsed-millisecond deltas every 250ms while either is running.
 */
export function useActiveTimers(): void {
  const focusRunning = useKarmStore((s) => s.focus.isRunning);
  const entRunning = useKarmStore((s) => s.wallet.timer.isRunning);
  const tickFocusTimer = useKarmStore((s) => s.tickFocusTimer);
  const tickEntertainmentTimer = useKarmStore((s) => s.tickEntertainmentTimer);

  useEffect(() => {
    if (!focusRunning && !entRunning) return;

    const tick = () => {
      const nowMs = Date.now();
      if (focusRunning) tickFocusTimer(nowMs);
      if (entRunning) tickEntertainmentTimer(nowMs);
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [focusRunning, entRunning, tickFocusTimer, tickEntertainmentTimer]);
}
