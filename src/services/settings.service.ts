import { supabase } from '@/lib/supabase';
import type { UserSettings } from '@/lib/types';
import type { DbProfile, DbUserSettings } from '@/types/database';

export function getDetectedTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    return tz === 'Asia/Calcutta' ? 'Asia/Kolkata' : tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

export const settingsService = {
  async fetchProfileAndSettings(userId: string): Promise<{
    profile: DbProfile | null;
    settings: UserSettings;
  }> {
    const [profRes, setRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    ]);

    if (profRes.error) throw profRes.error;
    if (setRes.error) throw setRes.error;

    const profile = profRes.data as DbProfile | null;
    const dbSettings = setRes.data as DbUserSettings | null;
    const detectedTz = getDetectedTimezone();
    const untouchedUtcDefault =
      dbSettings?.timezone === 'UTC' &&
      dbSettings.created_at === dbSettings.updated_at &&
      detectedTz !== 'UTC';
    const rawTz = untouchedUtcDefault
      ? detectedTz
      : dbSettings?.timezone || profile?.timezone || detectedTz;
    const resolvedTz = rawTz === 'Asia/Calcutta' ? 'Asia/Kolkata' : rawTz;

    return {
      profile,
      settings: {
        userName: profile?.display_name ?? '',
        defaultFocusMinutes: dbSettings?.default_focus_minutes ?? 25,
        dailyEntertainmentLimitMinutes: Math.min(
          30,
          Math.max(5, dbSettings?.daily_entertainment_limit ?? 30)
        ),
        donationCommitment: dbSettings?.donation_commitment ?? '',
        timezone: resolvedTz,
        soundChimeEnabled: dbSettings?.sound_chime_enabled ?? true,
      },
    };
  },

  async updateProfileAndSettings(
    userId: string,
    patch: Partial<UserSettings>
  ): Promise<void> {
    const tz = patch.timezone?.trim() || getDetectedTimezone();

    const profilePayload: Record<string, unknown> = { timezone: tz };
    if (patch.userName !== undefined) {
      profilePayload.display_name = patch.userName.trim();
    }

    const { error: profErr } = await supabase
      .from('profiles')
      .update(profilePayload)
      .eq('id', userId);
    if (profErr) throw profErr;

    const settingsPayload: Record<string, unknown> = { timezone: tz };
    if (patch.defaultFocusMinutes !== undefined) {
      settingsPayload.default_focus_minutes = Math.max(
        5,
        Math.min(180, patch.defaultFocusMinutes)
      );
    }
    if (patch.dailyEntertainmentLimitMinutes !== undefined) {
      // Product rule: combined daily purchase limit is capped at 30 minutes
      settingsPayload.daily_entertainment_limit = Math.max(
        5,
        Math.min(30, patch.dailyEntertainmentLimitMinutes)
      );
    }
    if (patch.donationCommitment !== undefined) {
      settingsPayload.donation_commitment = patch.donationCommitment.trim();
    }
    if (patch.soundChimeEnabled !== undefined) {
      settingsPayload.sound_chime_enabled = Boolean(patch.soundChimeEnabled);
    }

    const { error } = await supabase
      .from('user_settings')
      .update(settingsPayload)
      .eq('user_id', userId);
    if (error) throw error;
  },
};
