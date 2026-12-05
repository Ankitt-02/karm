import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';

const {
  createMissionMock,
  completeMissionTxMock,
  purchaseEntertainmentTxMock,
  startMediaSessionMock,
  stopFocusMock,
  updateSettingsMock,
} = vi.hoisted(() => ({
  createMissionMock: vi.fn(),
  completeMissionTxMock: vi.fn(),
  purchaseEntertainmentTxMock: vi.fn(),
  startMediaSessionMock: vi.fn(),
  stopFocusMock: vi.fn(),
  updateSettingsMock: vi.fn(),
}));

vi.mock('@/services/auth.service', () => ({
  authService: {
    getSession: vi.fn().mockResolvedValue(null),
    onAuthStateChange: vi.fn(() => () => {}),
    signOut: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/services/missions.service', () => ({
  missionsService: {
    fetchAll: vi.fn().mockResolvedValue([]),
    createMission: createMissionMock,
    updateMission: vi.fn(),
    deleteMission: vi.fn().mockResolvedValue(undefined),
    reorderDay: vi.fn().mockResolvedValue(undefined),
    carryForwardOverdue: vi.fn().mockResolvedValue(undefined),
    completeMissionTx: completeMissionTxMock,
    reopenMissionTx: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/services/progression.service', () => ({
  progressionService: {
    reconcileConsistency: vi.fn().mockResolvedValue(undefined),
    fetchProgression: vi.fn().mockResolvedValue({
      lifetimeXp: 0,
      availableXp: 0,
      longestStreak: 0,
      xpTransactions: [],
      qualifiedDates: [],
    }),
  },
}));

vi.mock('@/services/rewards.service', () => ({
  rewardsService: {
    fetchRewardsState: vi.fn().mockResolvedValue({
      currentCycle: 1,
      cycleStreakOffset: 0,
      claimedMilestoneIdsInCycle: [],
      rewardClaimHistory: [],
    }),
    claimMilestoneTx: vi.fn(),
    startNextCycle: vi.fn(),
  },
}));

vi.mock('@/services/accountability.service', () => ({
  accountabilityService: {
    fetchAccountabilityState: vi.fn().mockResolvedValue({
      activeProtocol: null,
      history: [],
    }),
    updateProtocolObligation: vi.fn(),
    resolveProtocol: vi.fn(),
  },
}));

vi.mock('@/services/exchange.service', () => ({
  exchangeService: {
    fetchWalletState: vi.fn().mockResolvedValue({
      walletDate: '2026-12-05',
      youtubeSecondsRemaining: 0,
      instagramSecondsRemaining: 0,
      dailyPurchasedMinutes: 0,
      dailyLimitMinutes: 30,
      consumedSecondsToday: 0,
      purchases: [],
      exchangeEvents: [],
      timer: {
        activePlatform: null,
        isRunning: false,
        lastTickAtMs: null,
        sessionElapsedSeconds: 0,
      },
    }),
    purchaseEntertainmentTx: purchaseEntertainmentTxMock,
    startMediaSession: startMediaSessionMock,
    pauseMediaSession: vi.fn(),
    resumeMediaSession: vi.fn(),
    syncRunningMediaSession: vi.fn(),
    stopMediaSession: vi.fn(),
  },
}));

vi.mock('@/services/focus.service', () => ({
  focusService: {
    fetchActiveSession: vi.fn().mockResolvedValue(null),
    fetchHistory: vi.fn().mockResolvedValue([]),
    startOrResumeForMission: vi.fn(),
    pauseSession: vi.fn(),
    updateSessionRemaining: vi.fn(),
    finishForMission: vi.fn(),
    stopSession: stopFocusMock,
  },
}));

vi.mock('@/services/settings.service', () => ({
  getDetectedTimezone: vi.fn(() => 'UTC'),
  settingsService: {
    fetchProfileAndSettings: vi.fn().mockResolvedValue({
      hasSampleBannerDismissed: true,
      settings: {
        userName: 'Member',
        defaultFocusMinutes: 25,
        dailyEntertainmentLimitMinutes: 30,
        donationCommitment: '',
        timezone: 'UTC',
        soundChimeEnabled: true,
      },
    }),
    updateProfileAndSettings: updateSettingsMock,
  },
}));

import { useKarmStore } from '@/store/useKarmStore';

const mockUser = {
  id: 'user-1',
  email: 'user@example.org',
} as User;

describe('useKarmStore Action Guards & Business Rules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useKarmStore.setState({
      authStatus: 'authenticated',
      authUser: mockUser,
      inFlightActions: {},
      availableXp: 100,
      lifetimeXp: 100,
      wallet: {
        walletDate: '2026-12-05',
        youtubeSecondsRemaining: 300,
        instagramSecondsRemaining: 0,
        dailyPurchasedMinutes: 25,
        dailyLimitMinutes: 30,
        consumedSecondsToday: 0,
        purchases: [],
        exchangeEvents: [],
        timer: {
          activePlatform: null,
          isRunning: false,
          lastTickAtMs: null,
          sessionElapsedSeconds: 0,
        },
      },
      focus: {
        missionId: 'm-1',
        objective: 'Deep focus',
        totalSeconds: 1500,
        remainingSeconds: 1200,
        isRunning: true,
        lastTickAtMs: Date.now(),
        completedPromptOpen: false,
      },
      activeFocusSessionId: 'fs-1',
      missions: [
        {
          id: 'm-1',
          title: 'Build feature',
          description: '',
          category: 'Deep Work',
          status: 'in_progress',
          isAnchor: true,
          scheduledDate: '2026-12-05',
          focusMinutes: 25,
          order: 0,
          xpAwarded: false,
          createdAt: '2026-12-05T08:00:00.000Z',
        },
      ],
    });
  });

  it('prevents concurrent duplicate completeMission calls for the same mission', async () => {
    let resolveRpc!: (val: { awardedXp: number; alreadyAwarded: boolean }) => void;
    completeMissionTxMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRpc = resolve;
        })
    );

    const p1 = useKarmStore.getState().completeMission('m-1');
    const p2 = useKarmStore.getState().completeMission('m-1');

    expect(completeMissionTxMock).toHaveBeenCalledTimes(1);
    resolveRpc({ awardedXp: 50, alreadyAwarded: false });
    await Promise.all([p1, p2]);
  });

  it('rejects entertainment purchase exceeding the 30-min daily cap without calling RPC', async () => {
    const res = await useKarmStore.getState().purchaseEntertainmentMinutes('youtube', 10);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/exceeds daily limit/i);
    expect(purchaseEntertainmentTxMock).not.toHaveBeenCalled();
  });

  it('rejects entertainment purchase when available XP is insufficient', async () => {
    useKarmStore.setState({
      availableXp: 30,
      wallet: {
        ...useKarmStore.getState().wallet,
        dailyPurchasedMinutes: 0,
      },
    });
    const res = await useKarmStore.getState().purchaseEntertainmentMinutes('instagram', 5);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/need 50 xp/i);
    expect(purchaseEntertainmentTxMock).not.toHaveBeenCalled();
  });

  it('stops active focus session cleanly via stopFocusSession', async () => {
    stopFocusMock.mockResolvedValue(undefined);
    await useKarmStore.getState().stopFocusSession();

    expect(stopFocusMock).toHaveBeenCalledWith('fs-1', 300);
    const state = useKarmStore.getState();
    expect(state.activeFocusSessionId).toBeNull();
    expect(state.focus.missionId).toBeNull();
    expect(state.focus.isRunning).toBe(false);
  });

  it('clamps daily entertainment limit strictly to 5..30 min in updateSettings', async () => {
    updateSettingsMock.mockResolvedValue(undefined);
    await useKarmStore.getState().updateSettings({
      dailyEntertainmentLimitMinutes: 90,
      soundChimeEnabled: false,
      timezone: 'Asia/Tokyo',
    });
    expect(useKarmStore.getState().settings.dailyEntertainmentLimitMinutes).toBe(30);
    expect(useKarmStore.getState().settings.soundChimeEnabled).toBe(false);
    expect(useKarmStore.getState().settings.timezone).toBe('Asia/Tokyo');
    expect(updateSettingsMock).toHaveBeenCalledWith('user-1', {
      dailyEntertainmentLimitMinutes: 30,
      soundChimeEnabled: false,
      timezone: 'Asia/Tokyo',
    });
  });

  it('tracks focus elapsed time accurately without double-counting resumed base elapsed seconds', () => {
    const resumeAtMs = Date.now() - 10_000;
    useKarmStore.setState({
      focusElapsedBaseSeconds: 0,
      focus: {
        missionId: 'm-1',
        objective: 'Deep work',
        totalSeconds: 1500,
        remainingSeconds: 1490,
        isRunning: true,
        lastTickAtMs: resumeAtMs,
        completedPromptOpen: false,
      },
    });

    useKarmStore.getState().tickFocusTimer(resumeAtMs + 12_000);
    expect(useKarmStore.getState().focus.remainingSeconds).toBe(1488);
  });

  it('flags networkOffline and returns false when addMission hits a Supabase connectivity error', async () => {
    createMissionMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const ok = await useKarmStore.getState().addMission({
      title: 'Offline draft mission',
      description: 'Should not vanish',
      category: 'Deep Work',
      isAnchor: false,
      scheduledDate: '2026-12-05',
      focusMinutes: 25,
    });
    expect(ok).toBe(false);
    expect(useKarmStore.getState().networkOffline).toBe(true);
    expect(useKarmStore.getState().syncError).toMatch(/unable to reach supabase/i);
  });
});
