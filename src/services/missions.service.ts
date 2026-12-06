import { getActiveTimezone, getLocalDateKey } from '@/lib/date';
import { supabase } from '@/lib/supabase';
import type {
  Mission,
  MissionCategory,
  MissionEditScope,
  MissionSeries,
  MissionSeriesStatus,
} from '@/lib/types';
import type { DbMission, DbMissionSeries } from '@/types/database';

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
    missedAt: row.missed_at ?? undefined,
    seriesId: row.series_id ?? undefined,
    occurrenceDate: row.occurrence_date ?? undefined,
    createdAt: row.created_at,
    isSample: false,
  };
}

function mapDbSeries(row: DbMissionSeries): MissionSeries {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category as MissionCategory,
    isAnchor: row.is_anchor,
    focusMinutes: row.duration_minutes,
    recurrenceType: row.recurrence_type,
    status: row.status,
    startDate: row.start_date,
    lastGeneratedDate: row.last_generated_date,
    pausedAt: row.paused_at ?? undefined,
    endedAt: row.ended_at ?? undefined,
    createdAt: row.created_at,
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

  async fetchSeries(userId: string): Promise<MissionSeries[]> {
    const { data, error } = await supabase
      .from('mission_series')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return ((data ?? []) as DbMissionSeries[]).map(mapDbSeries);
  },

  async ensureDailyOccurrencesTx(targetDate?: string): Promise<number> {
    const { data, error } = await supabase.rpc('ensure_daily_mission_occurrences_tx', {
      p_target_date: targetDate ?? getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
    return Number((data as { created_count?: number } | null)?.created_count ?? 0);
  },

  async reconcileMissedMissionsTx(): Promise<{
    penalizedCount: number;
    penalizedTitles: string[];
    availableXp: number;
    xpDebt: number;
  }> {
    const { data, error } = await supabase.rpc('reconcile_missed_missions_tx', {
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
    const res = data as {
      penalized_count?: number;
      penalized_titles?: string[];
      available_xp?: number;
      xp_debt?: number;
    } | null;
    return {
      penalizedCount: res?.penalized_count ?? 0,
      penalizedTitles: Array.isArray(res?.penalized_titles) ? res.penalized_titles : [],
      availableXp: res?.available_xp ?? 0,
      xpDebt: res?.xp_debt ?? 0,
    };
  },

  async createRecurringMissionTx(input: {
    title: string;
    description: string;
    category: MissionCategory;
    isAnchor: boolean;
    scheduledDate: string;
    focusMinutes: number;
    status?: 'pending' | 'in_progress';
    order: number;
  }): Promise<{ seriesId: string; mission: Mission }> {
    const { data, error } = await supabase.rpc('create_recurring_mission_tx', {
      p_title: input.title.trim(),
      p_description: input.description.trim(),
      p_category: input.category,
      p_is_anchor: input.isAnchor,
      p_scheduled_date: input.scheduledDate,
      p_duration_minutes: Math.max(5, Math.min(180, input.focusMinutes)),
      p_status: input.status === 'in_progress' ? 'in_progress' : 'pending',
      p_sort_order: input.order,
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
    const payload = data as { series_id: string; mission: DbMission };
    return {
      seriesId: payload.series_id,
      mission: mapDbMission(payload.mission),
    };
  },

  async updateMissionSeriesTx(
    missionId: string,
    scope: MissionEditScope,
    input: {
      title: string;
      description: string;
      category: MissionCategory;
      isAnchor: boolean;
      scheduledDate: string;
      focusMinutes: number;
      status?: 'pending' | 'in_progress';
    }
  ): Promise<void> {
    const { error } = await supabase.rpc('update_mission_series_tx', {
      p_mission_id: missionId,
      p_scope: scope,
      p_title: input.title.trim(),
      p_description: input.description.trim(),
      p_category: input.category,
      p_is_anchor: input.isAnchor,
      p_scheduled_date: input.scheduledDate,
      p_duration_minutes: Math.max(5, Math.min(180, input.focusMinutes)),
      p_status: input.status === 'in_progress' ? 'in_progress' : 'pending',
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
  },

  async setSeriesStatusTx(seriesId: string, status: MissionSeriesStatus): Promise<void> {
    const { error } = await supabase.rpc('set_mission_series_status_tx', {
      p_series_id: seriesId,
      p_status: status,
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;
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
    xpDebt: number;
    repaidDebt: number;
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
      xp_debt?: number;
      repaid_debt?: number;
    };
    return {
      xpAwardedNow: res.xp_awarded_now,
      lifetimeXp: res.lifetime_xp,
      availableXp: res.available_xp,
      xpDebt: res.xp_debt ?? 0,
      repaidDebt: res.repaid_debt ?? 0,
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
