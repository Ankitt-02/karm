import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DAILY_ENTERTAINMENT_LIMIT,
  FIXED_REWARD_MILESTONES,
  MINUTES_PER_EXCHANGE_UNIT,
  MISSED_MISSION_XP_PENALTY,
  MISSION_XP_REWARD,
  STREAK_SHIELD_XP_COST,
  XP_PER_FIVE_MINUTES,
  XP_PER_LEVEL,
  XP_PER_MINUTE,
} from '@/lib/constants';
import {
  addLocalDays,
  diffLocalDays,
  formatDurationMMSS,
  formatMinutesReadable,
  getActiveTimezone,
  getLocalDateKey,
  getLocalHour,
  setActiveTimezone,
} from '@/lib/date';
import { importService } from '@/services/import.service';
import { computeLevelFromXp } from '@/lib/progression';
import {
  computeCurrentStreak,
  computeCycleStreak,
  computeLongestHistoricalStreak,
  evaluateDateInQualifiedHistory,
  getMilestoneStatus,
  getNextMilestone,
  isAccountabilityComplete,
  isDateAnchorQualified,
} from '@/lib/streak';
import type { AccountabilityProtocol, Mission } from '@/lib/types';

function makeMission(overrides: Partial<Mission> = {}): Mission {
  return {
    id: 'm-1',
    title: 'Write test suite',
    description: 'Cover KARM domain rules',
    category: 'Deep Work',
    status: 'pending',
    isAnchor: false,
    scheduledDate: '2026-12-05',
    focusMinutes: 25,
    order: 0,
    xpAwarded: false,
    createdAt: '2026-12-05T08:00:00.000Z',
    ...overrides,
  };
}

describe('KARM System Rules & Constants', () => {
  it('enforces fixed XP, time exchange, and daily entertainment limit rules', () => {
    expect(MISSION_XP_REWARD).toBe(50);
    expect(XP_PER_FIVE_MINUTES).toBe(50);
    expect(MINUTES_PER_EXCHANGE_UNIT).toBe(5);
    expect(XP_PER_MINUTE).toBe(10);
    expect(DEFAULT_DAILY_ENTERTAINMENT_LIMIT).toBe(30);
  });

  it('defines exactly 8 immutable milestone thresholds from 7 to 100 days', () => {
    expect(FIXED_REWARD_MILESTONES.map((m) => m.streakDays)).toEqual([
      7, 14, 21, 30, 45, 60, 75, 100,
    ]);
    const finale = FIXED_REWARD_MILESTONES[7];
    expect(finale.bundledTreats).toHaveLength(6);
  });
});

describe('Local Date & Time Formatting', () => {
  it('performs local calendar day arithmetic without UTC drift', () => {
    expect(addLocalDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addLocalDays('2024-02-28', 1)).toBe('2024-02-29'); // leap year
    expect(addLocalDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(diffLocalDays('2026-12-01', '2026-12-05')).toBe(4);
    expect(getLocalDateKey(new Date(2026, 11, 5, 23, 59, 59))).toBe('2026-12-05');
  });

  it('formats countdown clocks and readable durations', () => {
    expect(formatDurationMMSS(0)).toBe('00:00');
    expect(formatDurationMMSS(305)).toBe('05:05');
    expect(formatDurationMMSS(-12)).toBe('00:00');
    expect(formatMinutesReadable(45)).toBe('45s');
    expect(formatMinutesReadable(300)).toBe('5m');
    expect(formatMinutesReadable(305)).toBe('5m 05s');
  });
});

describe('Level & XP Progression', () => {
  it('computes levels and titles accurately across boundaries', () => {
    expect(XP_PER_LEVEL).toBe(250);
    expect(computeLevelFromXp(0)).toEqual({
      level: 1,
      title: 'Initiate',
      xpIntoLevel: 0,
      xpForNextLevel: 250,
      progressPercent: 0,
    });
    expect(computeLevelFromXp(250)).toEqual({
      level: 2,
      title: 'Apprentice',
      xpIntoLevel: 0,
      xpForNextLevel: 250,
      progressPercent: 0,
    });
    expect(computeLevelFromXp(375).progressPercent).toBe(50);
    expect(computeLevelFromXp(-10).level).toBe(1);
  });
});

describe('Daily Anchor Qualification & Streaks', () => {
  const dateKey = '2026-12-05';

  it('requires at least one daily anchor AND all anchors completed', () => {
    const nonAnchorCompleted = [
      makeMission({ id: '1', isAnchor: false, status: 'completed', scheduledDate: dateKey }),
    ];
    expect(isDateAnchorQualified(nonAnchorCompleted, dateKey)).toBe(false);

    const mixedAnchors = [
      makeMission({ id: '1', isAnchor: true, status: 'completed', scheduledDate: dateKey }),
      makeMission({ id: '2', isAnchor: true, status: 'pending', scheduledDate: dateKey }),
    ];
    expect(isDateAnchorQualified(mixedAnchors, dateKey)).toBe(false);

    const allAnchorsDone = [
      makeMission({ id: '1', isAnchor: true, status: 'completed', scheduledDate: dateKey }),
      makeMission({ id: '2', isAnchor: true, status: 'completed', scheduledDate: dateKey }),
      makeMission({ id: '3', isAnchor: false, status: 'pending', scheduledDate: dateKey }),
    ];
    expect(isDateAnchorQualified(allAnchorsDone, dateKey)).toBe(true);
  });

  it('never double-counts a date when re-evaluated', () => {
    const missions = [
      makeMission({ id: '1', isAnchor: true, status: 'completed', scheduledDate: dateKey }),
    ];
    const once = evaluateDateInQualifiedHistory([], missions, dateKey);
    const twice = evaluateDateInQualifiedHistory(once, missions, dateKey);
    expect(once).toEqual([dateKey]);
    expect(twice).toEqual([dateKey]);

    const reopened = [
      makeMission({ id: '1', isAnchor: true, status: 'pending', scheduledDate: dateKey }),
    ];
    expect(evaluateDateInQualifiedHistory(twice, reopened, dateKey)).toEqual([]);
  });

  it('computes active streak from today or yesterday and resets when broken', () => {
    const qualified = ['2026-12-02', '2026-12-03', '2026-12-04'];
    // Today (Dec 5) not qualified yet, but Dec 4 is qualified -> active streak 3
    expect(computeCurrentStreak(qualified, '2026-12-05')).toBe(3);
    // Once Dec 5 qualifies -> active streak 4
    expect(computeCurrentStreak([...qualified, '2026-12-05'], '2026-12-05')).toBe(4);
    // On Dec 6 without Dec 5 -> streak broken -> 0
    expect(computeCurrentStreak(qualified, '2026-12-06')).toBe(0);

    expect(
      computeLongestHistoricalStreak(['2026-11-01', '2026-11-02', '2026-12-02', '2026-12-03', '2026-12-04'])
    ).toBe(3);
  });
});

describe('Reward Cycles & Milestones', () => {
  it('supports repeatable 100-day cycle offsets and status transitions', () => {
    expect(computeCycleStreak(107, 100)).toBe(7);
    expect(computeCycleStreak(4, 100)).toBe(4); // Streak broke and restarted

    const m7 = FIXED_REWARD_MILESTONES[0];

    expect(getMilestoneStatus(m7, 6, [])).toBe('locked');
    expect(getMilestoneStatus(m7, 7, [])).toBe('unlocked');
    expect(getMilestoneStatus(m7, 7, ['milestone-7'])).toBe('claimed');

    expect(getNextMilestone(FIXED_REWARD_MILESTONES, 7, [])?.id).toBe('milestone-14');
    expect(getNextMilestone(FIXED_REWARD_MILESTONES, 100, FIXED_REWARD_MILESTONES.map((m) => m.id))).toBeNull();
  });
});

describe('Accountability Protocol Completion', () => {
  it('requires pushups, pullups, and a non-empty user-specified donation confirmation', () => {
    const base: AccountabilityProtocol = {
      id: 'p-1',
      brokenStreakLength: 4,
      brokenAfterDate: '2026-12-03',
      triggeredDate: '2026-12-05',
      createdAt: '2026-12-05T00:00:00.000Z',
      pushupsCompletedAt: '2026-12-05T09:00:00.000Z',
      pullupsCompletedAt: '2026-12-05T09:10:00.000Z',
      donationAmount: '',
      donationCompletedAt: null,
      resolvedAt: null,
    };

    expect(isAccountabilityComplete(base)).toBe(false);
    expect(
      isAccountabilityComplete({
        ...base,
        donationAmount: '   ',
        donationCompletedAt: '2026-12-05T09:15:00.000Z',
      })
    ).toBe(false);

    expect(
      isAccountabilityComplete({
        ...base,
        donationAmount: '₹500',
        donationCompletedAt: '2026-12-05T09:15:00.000Z',
      })
    ).toBe(true);
  });
});

describe('Timezone Date Calculations & JSON Backup Validation', () => {
  it('computes calendar dates and hours accurately according to configured IANA timezone', () => {
    const boundaryUtc = new Date('2026-12-05T20:00:00.000Z');
    setActiveTimezone('America/Los_Angeles');
    expect(getActiveTimezone()).toBe('America/Los_Angeles');
    expect(getLocalDateKey(boundaryUtc)).toBe('2026-12-05');
    expect(getLocalHour(boundaryUtc)).toBe(12);

    setActiveTimezone('Asia/Tokyo');
    expect(getActiveTimezone()).toBe('Asia/Tokyo');
    expect(getLocalDateKey(boundaryUtc)).toBe('2026-12-06');
    expect(getLocalHour(boundaryUtc)).toBe(5);

    setActiveTimezone(undefined);
  });

  it('validates exported backup JSON structure, schema version, and deterministic fingerprint', async () => {
    await expect(importService.parseAndValidateBackupJson('not json')).rejects.toThrow(
      /Invalid JSON file/i
    );
    await expect(
      importService.parseAndValidateBackupJson(JSON.stringify({ version: 99, missions: [], xpTransactions: [] }))
    ).rejects.toThrow(/Unsupported or missing backup version/i);
    await expect(
      importService.parseAndValidateBackupJson(
        JSON.stringify({
          app: 'KARM',
          version: 1,
          missions: [{ title: 'Bad date', scheduledDate: '12-05-2026' }],
          xpTransactions: [],
        })
      )
    ).rejects.toThrow(/invalid scheduledDate/i);

    const validJson = JSON.stringify({
      app: 'KARM',
      version: 1,
      exportedAt: '2026-12-05T15:00:00.000Z',
      missions: [
        {
          id: 'm-1',
          title: 'Valid Backup Mission',
          description: 'Clean export',
          category: 'Deep Work',
          status: 'completed',
          isAnchor: true,
          scheduledDate: '2026-12-05',
          focusMinutes: 25,
          xpAwarded: true,
        },
      ],
      xpTransactions: [
        {
          id: 'tx-1',
          type: 'earned',
          amount: 50,
          description: 'Mission completed: Valid Backup Mission',
          timestamp: '2026-12-05T15:00:00.000Z',
          localDate: '2026-12-05',
        },
      ],
      qualifiedDates: ['2026-12-05'],
      rewardClaimHistory: [],
    });

    const parsedA = await importService.parseAndValidateBackupJson(validJson);
    const parsedB = await importService.parseAndValidateBackupJson(validJson);
    expect(parsedA.version).toBe(1);
    expect(parsedA.missions).toHaveLength(1);
    expect(parsedA.xpTransactions).toHaveLength(1);
    expect(parsedA.backupHash).toBe(parsedB.backupHash);
  });
});

describe('Streak Shield Continuity & Phase 3 Constants', () => {
  it('preserves active streak continuity across a shield-protected day without adding extra day count', () => {
    const qualified = ['2026-12-01', '2026-12-02', '2026-12-04'];
    const shielded = ['2026-12-03'];
    expect(computeCurrentStreak(qualified, '2026-12-04', shielded)).toBe(3);
    expect(computeCurrentStreak(qualified, '2026-12-05', shielded)).toBe(3);
    expect(computeCurrentStreak(qualified, '2026-12-06', shielded)).toBe(0);
    expect(computeLongestHistoricalStreak(qualified, shielded)).toBe(3);
    expect(MISSED_MISSION_XP_PENALTY).toBe(25);
    expect(STREAK_SHIELD_XP_COST).toBe(1500);
  });
});
