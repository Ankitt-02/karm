import { addLocalDays, diffLocalDays } from './date';
import type { AccountabilityProtocol, Mission, RewardMilestoneDefinition } from './types';

/**
 * Deduplicate and chronologically sort local YYYY-MM-DD date keys.
 */
export function normalizeQualifiedDates(dates: string[]): string[] {
  return Array.from(new Set(dates)).sort();
}

/**
 * A day qualifies as consistent ONLY when:
 * 1) There is at least 1 mission marked as a Daily Anchor for that date, AND
 * 2) Every Daily Anchor for that date is completed.
 */
export function isDateAnchorQualified(missions: Mission[], dateKey: string): boolean {
  const anchors = missions.filter((m) => m.scheduledDate === dateKey && m.isAnchor);
  if (anchors.length === 0) return false;
  return anchors.every((m) => m.status === 'completed');
}

/**
 * Updates qualifiedDates for a single calendar date based on its anchor completion state.
 * Never counts the same date twice.
 */
export function evaluateDateInQualifiedHistory(
  existingQualifiedDates: string[],
  missions: Mission[],
  targetDateKey: string
): string[] {
  const normalized = normalizeQualifiedDates(existingQualifiedDates);
  const qualifies = isDateAnchorQualified(missions, targetDateKey);
  if (qualifies) {
    return normalizeQualifiedDates([...normalized, targetDateKey]);
  }
  return normalized.filter((d) => d !== targetDateKey);
}

/**
 * Computes the active streak relative to `todayKey`.
 */
export function computeCurrentStreak(qualifiedDates: string[], todayKey: string): number {
  const set = new Set(qualifiedDates);
  const yesterdayKey = addLocalDays(todayKey, -1);

  let cursor: string | null = null;
  if (set.has(todayKey)) {
    cursor = todayKey;
  } else if (set.has(yesterdayKey)) {
    cursor = yesterdayKey;
  } else {
    return 0;
  }

  let streak = 0;
  while (cursor && set.has(cursor)) {
    streak += 1;
    cursor = addLocalDays(cursor, -1);
  }
  return streak;
}

/**
 * Returns the most recent qualified date in the active streak (todayKey or yesterdayKey),
 * or null if currentStreak === 0.
 */
export function getActiveStreakEndDate(qualifiedDates: string[], todayKey: string): string | null {
  const set = new Set(qualifiedDates);
  if (set.has(todayKey)) return todayKey;
  const yesterdayKey = addLocalDays(todayKey, -1);
  if (set.has(yesterdayKey)) return yesterdayKey;
  return null;
}

/**
 * Computes the longest consecutive streak across all historical qualified dates.
 */
export function computeLongestHistoricalStreak(qualifiedDates: string[]): number {
  const sorted = normalizeQualifiedDates(qualifiedDates);
  if (sorted.length === 0) return 0;

  let longest = 1;
  let running = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = diffLocalDays(sorted[i - 1], sorted[i]);
    if (gap === 1) {
      running += 1;
      if (running > longest) longest = running;
    } else if (gap > 1) {
      running = 1;
    }
  }
  return longest;
}

/**
 * Computes streak progress within the active 100-day reward cycle.
 */
export function computeCycleStreak(currentStreak: number, cycleStreakOffset: number): number {
  if (currentStreak < cycleStreakOffset) return currentStreak;
  return Math.max(0, currentStreak - cycleStreakOffset);
}

export type MilestoneStatus = 'locked' | 'unlocked' | 'claimed';

export function getMilestoneStatus(
  milestone: RewardMilestoneDefinition,
  cycleStreak: number,
  claimedIdsInCycle: string[]
): MilestoneStatus {
  if (claimedIdsInCycle.includes(milestone.id)) return 'claimed';
  if (cycleStreak >= milestone.streakDays) return 'unlocked';
  return 'locked';
}

export function getNextMilestone(
  milestones: readonly RewardMilestoneDefinition[],
  cycleStreak: number,
  claimedIdsInCycle: string[]
): RewardMilestoneDefinition | null {
  const sorted = [...milestones].sort((a, b) => a.streakDays - b.streakDays);
  const nextUnclaimed = sorted.find(
    (m) => !claimedIdsInCycle.includes(m.id) && cycleStreak < m.streakDays
  );
  if (nextUnclaimed) return nextUnclaimed;
  const readyToClaim = sorted.find(
    (m) => !claimedIdsInCycle.includes(m.id) && cycleStreak >= m.streakDays
  );
  return readyToClaim ?? null;
}

export function isAccountabilityComplete(protocol: AccountabilityProtocol): boolean {
  return Boolean(
    protocol.pushupsCompletedAt &&
      protocol.pullupsCompletedAt &&
      protocol.donationAmount.trim() &&
      protocol.donationCompletedAt
  );
}
