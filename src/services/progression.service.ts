import { getActiveTimezone, getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type { XpTransaction } from '@/lib/types';
import type { DbQualifiedDay, DbUserProgression, DbXpTransaction } from '@/types/database';

export const progressionService = {
  async reconcileConsistency(evaluateDates?: string[]): Promise<void> {
    const { error } = await supabase.rpc('reconcile_consistency_tx', {
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
      p_evaluate_dates: evaluateDates ?? [getLocalDateKey()],
    });
    if (error) throw error;
  },

  async fetchProgression(userId: string): Promise<{
    lifetimeXp: number;
    availableXp: number;
    longestStreak: number;
    qualifiedDates: string[];
    xpTransactions: XpTransaction[];
  }> {
    const [progRes, qualRes, txRes] = await Promise.all([
      supabase
        .from('user_progression')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('qualified_days')
        .select('*')
        .eq('user_id', userId)
        .order('qualification_date', { ascending: true }),
      supabase
        .from('xp_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (progRes.error) throw progRes.error;
    if (qualRes.error) throw qualRes.error;
    if (txRes.error) throw txRes.error;

    const prog = progRes.data as DbUserProgression | null;
    const qualifiedDates = ((qualRes.data ?? []) as DbQualifiedDay[]).map(
      (q) => q.qualification_date
    );
    const xpTransactions: XpTransaction[] = ((txRes.data ?? []) as DbXpTransaction[]).map(
      (t) => ({
        id: t.id,
        type: t.transaction_type,
        amount: t.amount,
        description: t.description,
        timestamp: t.created_at,
        localDate: t.local_date,
        relatedId: t.source_id ?? undefined,
      })
    );

    return {
      lifetimeXp: prog?.lifetime_xp ?? 0,
      availableXp: prog?.available_xp ?? 0,
      longestStreak: prog?.longest_streak ?? 0,
      qualifiedDates,
      xpTransactions,
    };
  },
};
