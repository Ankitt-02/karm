import { createSampleState } from './sampleData';
import type { KarmPersistedState } from './types';

export const KARM_STORAGE_KEY = 'karm_os_state_v1';

/**
 * Abstracted persistence interface so a future backend adapter (e.g. Supabase)
 * can replace LocalStorage without modifying any UI or store logic.
 */
export interface KarmRepository {
  load(): KarmPersistedState;
  save(state: KarmPersistedState): void;
  clear(): void;
}

class LocalStorageKarmRepository implements KarmRepository {
  load(): KarmPersistedState {
    if (typeof window === 'undefined') {
      return createSampleState();
    }
    try {
      const raw = window.localStorage.getItem(KARM_STORAGE_KEY);
      if (!raw) {
        const initial = createSampleState();
        this.save(initial);
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<KarmPersistedState> & Record<string, unknown>;
      const fallback = createSampleState();

      // Migrate v1 -> v2 cleanly: drop removed Compact mode & custom milestone definitions
      const migratedWallet = {
        ...fallback.wallet,
        ...(parsed.wallet ?? {}),
        consumedSecondsToday: parsed.wallet?.consumedSecondsToday ?? 0,
        exchangeEvents: parsed.wallet?.exchangeEvents ?? fallback.wallet.exchangeEvents,
        timer: {
          ...fallback.wallet.timer,
          ...(parsed.wallet?.timer ?? {}),
          sessionElapsedSeconds: parsed.wallet?.timer?.sessionElapsedSeconds ?? 0,
        },
      };

      return {
        ...fallback,
        ...parsed,
        version: 2,
        lastTrackedStreak: parsed.lastTrackedStreak ?? fallback.lastTrackedStreak,
        lastTrackedStreakEndDate:
          parsed.lastTrackedStreakEndDate ?? fallback.lastTrackedStreakEndDate,
        activeAccountabilityProtocol: parsed.activeAccountabilityProtocol ?? null,
        accountabilityHistory: parsed.accountabilityHistory ?? [],
        wallet: migratedWallet,
        focus: {
          ...fallback.focus,
          ...(parsed.focus ?? {}),
        },
        settings: {
          ...fallback.settings,
          ...(parsed.settings ?? {}),
          donationCommitment: parsed.settings?.donationCommitment ?? '',
        },
      };
    } catch {
      const initial = createSampleState();
      this.save(initial);
      return initial;
    }
  }

  save(state: KarmPersistedState): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(KARM_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  clear(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(KARM_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export const karmRepository: KarmRepository = new LocalStorageKarmRepository();
