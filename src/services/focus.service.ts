import { supabase } from '@/lib/supabase';
import type { FocusSessionHistoryItem, FocusSessionState } from '@/lib/types';
import type { DbFocusSession } from '@/types/database';

export interface ActiveFocusHydration {
  sessionId: string | null;
  elapsedBeforeResumeSeconds: number;
  focus: FocusSessionState;
}

export function computeRemainingFromDbFocus(
  row: DbFocusSession,
  nowMs: number = Date.now()
): { remainingSeconds: number; totalElapsed: number; finished: boolean } {
  const liveDelta =
    row.status === 'running' && row.last_resumed_at
      ? Math.max(0, Math.floor((nowMs - Date.parse(row.last_resumed_at)) / 1000))
      : 0;
  const totalElapsed = Math.min(row.duration_seconds, row.elapsed_seconds + liveDelta);
  const remainingSeconds = Math.max(0, row.duration_seconds - totalElapsed);
  return {
    remainingSeconds,
    totalElapsed,
    finished: remainingSeconds === 0,
  };
}

export const focusService = {
  async fetchActiveSession(
    userId: string,
    defaultFocusMinutes: number
  ): Promise<ActiveFocusHydration> {
    const { data, error } = await supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', userId)
      .in('status', ['running', 'paused'])
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    const row = data as DbFocusSession | null;
    if (!row) {
      return {
        sessionId: null,
        elapsedBeforeResumeSeconds: 0,
        focus: {
          missionId: null,
          objective: '',
          totalSeconds: defaultFocusMinutes * 60,
          remainingSeconds: defaultFocusMinutes * 60,
          isRunning: false,
          lastTickAtMs: null,
          completedPromptOpen: false,
        },
      };
    }

    const { remainingSeconds } = computeRemainingFromDbFocus(row);
    const isFinished = remainingSeconds === 0;

    return {
      sessionId: row.id,
      elapsedBeforeResumeSeconds: row.elapsed_seconds,
      focus: {
        missionId: row.mission_id,
        objective: row.objective,
        totalSeconds: row.duration_seconds,
        remainingSeconds,
        isRunning: row.status === 'running' && !isFinished,
        lastTickAtMs:
          row.status === 'running' && !isFinished && row.last_resumed_at
            ? Date.parse(row.last_resumed_at)
            : null,
        completedPromptOpen: isFinished,
      },
    };
  },

  async fetchHistory(
    userId: string,
    missionsById: Map<string, string>
  ): Promise<FocusSessionHistoryItem[]> {
    const { data, error } = await supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .limit(30);

    if (error) throw error;

    return ((data ?? []) as DbFocusSession[]).map((row) => ({
      id: row.id,
      missionId: row.mission_id,
      missionTitle: missionsById.get(row.mission_id) ?? 'Deleted or Archived Mission',
      objective: row.objective,
      durationSeconds: row.duration_seconds,
      elapsedSeconds: row.elapsed_seconds,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      status: row.status,
    }));
  },

  async startOrResumeForMission(
    userId: string,
    missionId: string,
    objective: string,
    durationSeconds: number
  ): Promise<DbFocusSession> {
    await supabase
      .from('focus_sessions')
      .update({
        status: 'cancelled',
        ended_at: new Date().toISOString(),
        last_resumed_at: null,
      })
      .eq('user_id', userId)
      .neq('mission_id', missionId)
      .in('status', ['running', 'paused']);

    const { data: existing } = await supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('mission_id', missionId)
      .in('status', ['running', 'paused'])
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    if (existing) {
      const row = existing as DbFocusSession;
      if (row.status === 'running') return row;
      const { data, error } = await supabase
        .from('focus_sessions')
        .update({
          status: 'running',
          last_resumed_at: nowIso,
          paused_at: null,
        })
        .eq('id', row.id)
        .select('*')
        .single();
      if (error) throw error;
      return data as DbFocusSession;
    }

    const { data, error } = await supabase
      .from('focus_sessions')
      .insert({
        user_id: userId,
        mission_id: missionId,
        objective,
        duration_seconds: durationSeconds,
        elapsed_seconds: 0,
        started_at: nowIso,
        last_resumed_at: nowIso,
        status: 'running',
      })
      .select('*')
      .single();

    if (error) throw error;
    return data as DbFocusSession;
  },

  async pauseSession(sessionId: string, elapsedSeconds: number): Promise<void> {
    const { error } = await supabase
      .from('focus_sessions')
      .update({
        status: 'paused',
        elapsed_seconds: elapsedSeconds,
        paused_at: new Date().toISOString(),
        last_resumed_at: null,
      })
      .eq('id', sessionId);
    if (error) throw error;
  },

  async resumeSession(sessionId: string): Promise<string> {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('focus_sessions')
      .update({
        status: 'running',
        last_resumed_at: nowIso,
        paused_at: null,
      })
      .eq('id', sessionId);
    if (error) throw error;
    return nowIso;
  },

  async stopSession(sessionId: string, elapsedSeconds: number): Promise<void> {
    const { error } = await supabase
      .from('focus_sessions')
      .update({
        status: 'cancelled',
        elapsed_seconds: elapsedSeconds,
        ended_at: new Date().toISOString(),
        last_resumed_at: null,
      })
      .eq('id', sessionId);
    if (error) throw error;
  },

  async resetSession(sessionId: string, durationSeconds: number): Promise<void> {
    const { error } = await supabase
      .from('focus_sessions')
      .update({
        status: 'paused',
        duration_seconds: durationSeconds,
        elapsed_seconds: 0,
        last_resumed_at: null,
        paused_at: new Date().toISOString(),
      })
      .eq('id', sessionId);
    if (error) throw error;
  },

  async extendSession(sessionId: string, newDurationSeconds: number): Promise<void> {
    const { error } = await supabase
      .from('focus_sessions')
      .update({
        duration_seconds: newDurationSeconds,
      })
      .eq('id', sessionId);
    if (error) throw error;
  },

  async updateObjective(sessionId: string, objective: string): Promise<void> {
    const { error } = await supabase
      .from('focus_sessions')
      .update({ objective })
      .eq('id', sessionId);
    if (error) throw error;
  },

  async finishForMission(
    userId: string,
    missionId: string,
    elapsedSeconds?: number
  ): Promise<void> {
    const payload: Record<string, unknown> = {
      status: 'completed',
      ended_at: new Date().toISOString(),
      last_resumed_at: null,
    };
    if (elapsedSeconds !== undefined) {
      payload.elapsed_seconds = elapsedSeconds;
    }
    const { error } = await supabase
      .from('focus_sessions')
      .update(payload)
      .eq('user_id', userId)
      .eq('mission_id', missionId)
      .in('status', ['running', 'paused']);
    if (error) throw error;
  },
};
