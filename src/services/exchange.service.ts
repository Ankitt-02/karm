import { getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type {
  EntertainmentPlatform,
  EntertainmentPurchase,
  EntertainmentWalletState,
  ExchangeEventRecord,
} from '@/lib/types';
import type { DbMediaPurchase, DbMediaSession } from '@/types/database';

function getNextLocalMidnightIso(): string {
  const now = new Date();
  const midnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return midnight.toISOString();
}

export const exchangeService = {
  async reconcileWalletTx(): Promise<void> {
    const { error } = await supabase.rpc('reconcile_media_wallet_tx', {
      p_local_date: getLocalDateKey(),
    });
    if (error) throw error;
  },

  async fetchWallet(
    userId: string,
    dailyLimitMinutes: number
  ): Promise<EntertainmentWalletState> {
    const todayKey = getLocalDateKey();

    await this.reconcileWalletTx();

    const [purRes, sessRes] = await Promise.all([
      supabase
        .from('media_purchases')
        .select('*')
        .eq('user_id', userId)
        .order('purchased_at', { ascending: false })
        .limit(50),
      supabase
        .from('media_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('started_at', { ascending: false })
        .limit(50),
    ]);

    if (purRes.error) throw purRes.error;
    if (sessRes.error) throw sessRes.error;

    const dbPurchases = (purRes.data ?? []) as DbMediaPurchase[];
    const dbSessions = (sessRes.data ?? []) as DbMediaSession[];

    const todayPurchases = dbPurchases.filter((p) => p.local_date === todayKey);
    const youtubeSecondsRemaining = todayPurchases
      .filter((p) => p.platform === 'youtube')
      .reduce((acc, p) => acc + p.seconds_remaining, 0);
    const instagramSecondsRemaining = todayPurchases
      .filter((p) => p.platform === 'instagram')
      .reduce((acc, p) => acc + p.seconds_remaining, 0);

    const dailyPurchasedMinutes = todayPurchases.reduce(
      (acc, p) => acc + p.minutes_purchased,
      0
    );

    const consumedSecondsToday = dbSessions
      .filter((s) => s.local_date === todayKey)
      .reduce((acc, s) => acc + s.elapsed_seconds, 0);

    const activeSession = dbSessions.find(
      (s) => s.status === 'running' || s.status === 'paused'
    );

    const purchases: EntertainmentPurchase[] = dbPurchases.map((p) => ({
      id: p.id,
      platform: p.platform,
      minutes: p.minutes_purchased,
      xpSpent: p.xp_spent,
      purchasedAt: p.purchased_at,
      localDate: p.local_date,
    }));

    const exchangeEvents: ExchangeEventRecord[] = [];
    dbPurchases.forEach((p) => {
      const label = p.platform === 'youtube' ? 'YouTube' : 'Instagram';
      exchangeEvents.push({
        id: `pur-${p.id}`,
        kind: 'purchased',
        platform: p.platform,
        seconds: p.minutes_purchased * 60,
        xpAmount: p.xp_spent,
        timestamp: p.purchased_at,
        localDate: p.local_date,
        note: `Purchased ${p.minutes_purchased}m ${label} bundle for ${p.xp_spent} XP`,
      });
      if (p.expired_seconds > 0) {
        exchangeEvents.push({
          id: `exp-${p.id}`,
          kind: 'expired',
          platform: p.platform,
          seconds: p.expired_seconds,
          timestamp: p.expires_at,
          localDate: p.local_date,
          note: `Expired unused ${label} balance at local midnight`,
        });
      }
    });

    dbSessions
      .filter((s) => s.elapsed_seconds > 0 && s.status !== 'running')
      .forEach((s) => {
        const label = s.platform === 'youtube' ? 'YouTube' : 'Instagram';
        exchangeEvents.push({
          id: `sess-${s.id}`,
          kind: 'consumed',
          platform: s.platform,
          seconds: s.elapsed_seconds,
          timestamp: s.ended_at ?? s.paused_at ?? s.started_at,
          localDate: s.local_date,
          note:
            s.status === 'expired'
              ? `Consumed ${label} session prior to midnight reset`
              : `Consumed ${label} session`,
        });
      });

    exchangeEvents.sort((a, b) => (b.timestamp > a.timestamp ? 1 : -1));

    return {
      walletDate: todayKey,
      youtubeSecondsRemaining,
      instagramSecondsRemaining,
      dailyPurchasedMinutes,
      dailyLimitMinutes,
      consumedSecondsToday,
      purchases,
      exchangeEvents,
      timer: {
        activePlatform: activeSession ? activeSession.platform : null,
        isRunning: activeSession?.status === 'running',
        lastTickAtMs:
          activeSession?.status === 'running' && activeSession.last_resumed_at
            ? Date.parse(activeSession.last_resumed_at)
            : null,
        sessionElapsedSeconds: activeSession?.elapsed_seconds ?? 0,
      },
    };
  },

  async redeemMediaTimeTx(platform: EntertainmentPlatform, minutes: number): Promise<void> {
    const { error } = await supabase.rpc('redeem_media_time_tx', {
      p_platform: platform,
      p_minutes: minutes,
      p_local_date: getLocalDateKey(),
      p_expires_at: getNextLocalMidnightIso(),
    });
    if (error) throw error;
  },

  async purchaseStreakShieldTx(): Promise<void> {
    const { error } = await supabase.rpc('purchase_streak_shield_tx', {
      p_local_date: getLocalDateKey(),
    });
    if (error) throw error;
  },

  async controlSessionTx(
    action: 'start' | 'pause' | 'resume' | 'stop',
    platform: EntertainmentPlatform | null
  ): Promise<void> {
    const { error } = await supabase.rpc('control_media_session_tx', {
      p_action: action,
      p_platform: platform ?? 'youtube',
      p_local_date: getLocalDateKey(),
    });
    if (error) throw error;
  },
};
