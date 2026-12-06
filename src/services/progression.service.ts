import { STREAK_SHIELD_MAX_INVENTORY } from '@/lib/constants';
import { getActiveTimezone, getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type { ShieldEventRecord, StreakShieldState, XpTransaction } from '@/lib/types';
import type {
  DbQualifiedDay,
  DbShieldEvent,
  DbUserProgression,
  DbUserShield,
  DbXpTransaction,
} from '@/types/database';

export const progressionService = {
  async reconcileConsistency(evaluateDates?: string[]): Promise<{
    shieldConsumed: boolean;
  }> {
    const { data, error } = await supabase.rpc('reconcile_consistency_tx', {
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
      p_evaluate_dates: evaluateDates ?? [getLocalDateKey()],
    });
    if (error) throw error;
    const payload = data as { shield_consumed?: boolean } | null;
    return {
      shieldConsumed: Boolean(payload?.shield_consumed),
    };
  },

  async fetchProgression(userId: string): Promise<{
    lifetimeXp: number;
    availableXp: number;
    xpDebt: number;
    longestStreak: number;
    qualifiedDates: string[];
    shieldedDates: string[];
    xpTransactions: XpTransaction[];
    shield: StreakShieldState;
  }> {
    const [progRes, qualRes, txRes, shieldRes, shieldEventsRes] = await Promise.all([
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
      supabase
        .from('user_shields')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle(),
      supabase
        .from('shield_events')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    if (progRes.error) throw progRes.error;
    if (qualRes.error) throw qualRes.error;
    if (txRes.error) throw txRes.error;
    if (shieldRes.error) throw shieldRes.error;
    if (shieldEventsRes.error) throw shieldEventsRes.error;

    const prog = progRes.data as DbUserProgression | null;
    const allDays = (qualRes.data ?? []) as DbQualifiedDay[];
    const qualifiedDates = allDays
      .filter((q) => q.qualification_status !== 'shielded')
      .map((q) => q.qualification_date);
    const shieldedDates = allDays
      .filter((q) => q.qualification_status === 'shielded')
      .map((q) => q.qualification_date);

    const xpTransactions: XpTransaction[] = ((txRes.data ?? []) as DbXpTransaction[]).map(
      (t) => ({
        id: t.id,
        type: t.transaction_type,
        sourceType: t.source_type,
        amount: t.amount,
        description: t.description,
        timestamp: t.created_at,
        localDate: t.local_date,
        relatedId: t.source_id ?? undefined,
      })
    );

    const shieldRow = shieldRes.data as DbUserShield | null;
    const shieldEvents: ShieldEventRecord[] = ((shieldEventsRes.data ?? []) as DbShieldEvent[]).map(
      (ev) => ({
        id: ev.id,
        eventType: ev.event_type,
        xpCost: ev.xp_cost,
        protectedDate: ev.protected_date ?? undefined,
        note: ev.note,
        timestamp: ev.created_at,
      })
    );

    return {
      lifetimeXp: prog?.lifetime_xp ?? 0,
      availableXp: prog?.available_xp ?? 0,
      xpDebt: prog?.xp_debt ?? 0,
      longestStreak: prog?.longest_streak ?? 0,
      qualifiedDates,
      shieldedDates,
      xpTransactions,
      shield: {
        shieldCount: shieldRow?.shield_count ?? 0,
        maxShields: STREAK_SHIELD_MAX_INVENTORY,
        purchasedLocalDate: shieldRow?.purchased_local_date ?? undefined,
        lastPurchasedAt: shieldRow?.last_purchased_at ?? undefined,
        lastConsumedAt: shieldRow?.last_consumed_at ?? undefined,
        lastProtectedDate: shieldRow?.last_protected_date ?? undefined,
        events: shieldEvents,
      },
    };
  },
};
