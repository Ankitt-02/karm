import { getActiveTimezone, getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type { Mission, MissionCategory } from '@/lib/types';
import type { DbMission } from '@/types/database';

function mapDbMission(row: DbMission): Mission {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category as MissionCategory,
    status: row.status,
    isAnchor: row.is_anchor,
    scheduledDate: row.planned_date,
    focusMinutes: row.duration_minutes,
    order: row.sort_order,
    xpAwarded: row.xp_awarded,
    completedAt: row.completed_at ?? undefined,
    createdAt: row.created_at,
    isSample: false,
  };
}

export const missionsService = {
  async fetchAll(userId: string): Promise<Mission[]> {
    const { data, error } = await supabase
      .from('missions')
      .select('*')
      .eq('user_id', userId)
      .order('planned_date', { ascending: true })
      .order('sort_order', { ascending: true });

    if (error) throw error;
    return ((data ?? []) as DbMission[]).map(mapDbMission);
  },

  async createMission(
    userId: string,
    input: {
      title: string;
      description: string;
      category: MissionCategory;
      isAnchor: boolean;
      scheduledDate: string;
      focusMinutes: number;
      status?: 'pending' | 'in_progress';
      order: number;
    }
  ): Promise<Mission> {
    const { data, error } = await supabase
      .from('missions')
      .insert({
        user_id: userId,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category,
        is_anchor: input.isAnchor,
        status: input.status === 'in_progress' ? 'in_progress' : 'pending',
        planned_date: input.scheduledDate,
        duration_minutes: Math.max(5, Math.min(180, input.focusMinutes)),
        sort_order: input.order,
      })
      .select('*')
      .single();

    if (error) throw error;

    // Reconcile anchor consistency for that date if marked as anchor
    if (input.isAnchor) {
      await supabase.rpc('reconcile_consistency_tx', {
        p_today: getLocalDateKey(),
        p_timezone: getActiveTimezone(),
        p_evaluate_dates: [input.scheduledDate],
      });
    }

    return mapDbMission(data as DbMission);
  },

  async updateMission(
    missionId: string,
    patch: {
      title?: string;
      description?: string;
      category?: MissionCategory;
      isAnchor?: boolean;
      scheduledDate?: string;
      focusMinutes?: number;
      status?: 'pending' | 'in_progress';
      order?: number;
    },
    affectedDates: string[]
  ): Promise<Mission> {
    const updatePayload: Record<string, unknown> = {};
    if (patch.title !== undefined) updatePayload.title = patch.title.trim();
    if (patch.description !== undefined) updatePayload.description = patch.description.trim();
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.isAnchor !== undefined) updatePayload.is_anchor = patch.isAnchor;
    if (patch.scheduledDate !== undefined) updatePayload.planned_date = patch.scheduledDate;
    if (patch.focusMinutes !== undefined) {
      updatePayload.duration_minutes = Math.max(5, Math.min(180, patch.focusMinutes));
    }
    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.order !== undefined) updatePayload.sort_order = patch.order;

    const { data, error } = await supabase
      .from('missions')
      .update(updatePayload)
      .eq('id', missionId)
      .select('*')
      .single();

    if (error) throw error;

    if (affectedDates.length > 0) {
      await supabase.rpc('reconcile_consistency_tx', {
        p_today: getLocalDateKey(),
        p_timezone: getActiveTimezone(),
        p_evaluate_dates: Array.from(new Set(affectedDates)),
      });
    }

    return mapDbMission(data as DbMission);
  },

  async deleteMission(missionId: string, affectedDate: string): Promise<void> {
    const { error } = await supabase.from('missions').delete().eq('id', missionId);
    if (error) throw error;

    await supabase.rpc('reconcile_consistency_tx', {
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
      p_evaluate_dates: [affectedDate],
    });
  },

  async reorderMissions(orderedIds: string[]): Promise<void> {
    await Promise.all(
      orderedIds.map((id, idx) =>
        supabase.from('missions').update({ sort_order: idx }).eq('id', id)
      )
    );
  },

  async completeMissionTx(missionId: string): Promise<{
    xpAwardedNow: boolean;
    lifetimeXp: number;
    availableXp: number;
  }> {
    const { data, error } = await supabase.rpc('complete_mission_tx', {
      p_mission_id: missionId,
      p_local_date: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
    const res = data as {
      xp_awarded_now: boolean;
      lifetime_xp: number;
      available_xp: number;
    };
    return {
      xpAwardedNow: res.xp_awarded_now,
      lifetimeXp: res.lifetime_xp,
      availableXp: res.available_xp,
    };
  },

  async reopenMissionTx(missionId: string): Promise<void> {
    const { error } = await supabase.rpc('reopen_mission_tx', {
      p_mission_id: missionId,
      p_local_date: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
  },
};
