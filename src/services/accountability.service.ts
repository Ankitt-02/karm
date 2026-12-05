import { supabase } from '@/lib/supabase';
import type { AccountabilityProtocol } from '@/lib/types';
import type { DbAccountabilityObligation, DbAccountabilityProtocol } from '@/types/database';

function mapProtocol(
  p: DbAccountabilityProtocol,
  obligations: DbAccountabilityObligation[]
): AccountabilityProtocol {
  const pushups = obligations.find((o) => o.obligation_type === 'pushups');
  const pullups = obligations.find((o) => o.obligation_type === 'pullups');
  const donation = obligations.find((o) => o.obligation_type === 'donation');

  return {
    id: p.id,
    brokenStreakLength: p.broken_streak_length,
    brokenAfterDate: p.broken_after_date,
    triggeredDate: p.triggered_date,
    createdAt: p.created_at,
    pushupsCompletedAt: pushups?.status === 'completed' ? pushups.completed_at : null,
    pullupsCompletedAt: pullups?.status === 'completed' ? pullups.completed_at : null,
    donationAmount: donation?.donation_amount ?? '',
    donationCompletedAt: donation?.status === 'completed' ? donation.completed_at : null,
    resolvedAt: p.resolved_at,
  };
}

export const accountabilityService = {
  async fetchAccountabilityState(userId: string): Promise<{
    activeProtocol: AccountabilityProtocol | null;
    history: AccountabilityProtocol[];
  }> {
    const [protRes, obRes] = await Promise.all([
      supabase
        .from('accountability_protocols')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      supabase
        .from('accountability_obligations')
        .select('*')
        .eq('user_id', userId),
    ]);

    if (protRes.error) throw protRes.error;
    if (obRes.error) throw obRes.error;

    const protocols = (protRes.data ?? []) as DbAccountabilityProtocol[];
    const obligations = (obRes.data ?? []) as DbAccountabilityObligation[];

    const mapped = protocols.map((p) =>
      mapProtocol(
        p,
        obligations.filter((o) => o.protocol_id === p.id)
      )
    );

    const activeProtocol = mapped.find((p) => p.resolvedAt === null) ?? null;
    const history = mapped.filter((p) => p.resolvedAt !== null);

    return { activeProtocol, history };
  },

  async updateObligationTx(
    protocolId: string,
    obligationType: 'pushups' | 'pullups' | 'donation',
    action: 'toggle' | 'set_donation_amount',
    donationAmount?: string
  ): Promise<{ protocolResolved: boolean }> {
    const { data, error } = await supabase.rpc('update_accountability_obligation_tx', {
      p_protocol_id: protocolId,
      p_obligation_type: obligationType,
      p_action: action,
      p_donation_amount: donationAmount ?? null,
    });
    if (error) throw error;
    const res = data as { protocol_resolved: boolean };
    return { protocolResolved: res.protocol_resolved };
  },
};
