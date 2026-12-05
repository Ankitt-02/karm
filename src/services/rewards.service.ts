import { getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type { RewardClaimRecord } from '@/lib/types';
import type { DbRewardClaim, DbStreakRun } from '@/types/database';

export const rewardsService = {
  async fetchRewardsState(userId: string): Promise<{
    currentCycle: number;
    cycleStreakOffset: number;
    claimedMilestoneIdsInCycle: string[];
    rewardClaimHistory: RewardClaimRecord[];
  }> {
    const [runsRes, claimsRes] = await Promise.all([
      supabase
        .from('streak_runs')
        .select('*')
        .eq('user_id', userId)
        .eq('current_status', 'active')
        .maybeSingle(),
      supabase
        .from('reward_claims')
        .select('*')
        .eq('user_id', userId)
        .order('claimed_at', { ascending: false }),
    ]);

    if (runsRes.error) throw runsRes.error;
    if (claimsRes.error) throw claimsRes.error;

    const activeRun = runsRes.data as DbStreakRun | null;
    const claims = (claimsRes.data ?? []) as DbRewardClaim[];

    const currentCycle = activeRun?.current_cycle ?? 1;
    const cycleStreakOffset = (currentCycle - 1) * 100;

    const claimedMilestoneIdsInCycle = activeRun
      ? claims
          .filter(
            (c) => c.streak_run_id === activeRun.id && c.cycle_number === currentCycle
          )
          .map((c) => `milestone-${c.milestone_days}`)
      : [];

    const rewardClaimHistory: RewardClaimRecord[] = claims.map((c) => ({
      id: c.id,
      cycle: c.cycle_number,
      milestoneId: `milestone-${c.milestone_days}`,
      streakDays: c.milestone_days,
      cycleDayNumber: c.cycle_day_number,
      title: c.reward_title,
      claimedAt: c.claimed_at,
      localDate: c.claimed_at.slice(0, 10),
    }));

    return {
      currentCycle,
      cycleStreakOffset,
      claimedMilestoneIdsInCycle,
      rewardClaimHistory,
    };
  },

  async claimMilestoneTx(milestoneDays: number): Promise<void> {
    const { error } = await supabase.rpc('claim_reward_milestone_tx', {
      p_milestone_days: milestoneDays,
      p_today: getLocalDateKey(),
    });
    if (error) throw error;
  },

  async advanceCycleTx(): Promise<void> {
    const { error } = await supabase.rpc('advance_reward_cycle_tx', {
      p_today: getLocalDateKey(),
    });
    if (error) throw error;
  },
};
