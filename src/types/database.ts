export type DbMissionCategory = 'Deep Work' | 'Craft' | 'Health' | 'Learning' | 'Life';
export type DbMissionStatus = 'pending' | 'in_progress' | 'completed';
export type DbPlatform = 'youtube' | 'instagram';

export interface DbProfile {
  id: string;
  display_name: string;
  email: string;
  timezone: string;
  local_import_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbUserProgression {
  user_id: string;
  lifetime_xp: number;
  available_xp: number;
  longest_streak: number;
  updated_at: string;
}

export interface DbUserSettings {
  id: string;
  user_id: string;
  daily_entertainment_limit: number;
  default_focus_minutes: number;
  donation_commitment: string;
  timezone: string;
  sound_chime_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DbMission {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: DbMissionCategory;
  is_anchor: boolean;
  status: DbMissionStatus;
  planned_date: string; // YYYY-MM-DD
  duration_minutes: number;
  sort_order: number;
  xp_awarded: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DbXpTransaction {
  id: string;
  user_id: string;
  amount: number;
  transaction_type: 'earned' | 'spent';
  source_type: 'mission' | 'media_exchange' | 'local_import';
  source_id: string | null;
  idempotency_key: string;
  description: string;
  local_date: string;
  created_at: string;
}

export interface DbStreakRun {
  id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  current_status: 'active' | 'broken' | 'completed';
  longest_day: number;
  current_cycle: number;
  created_at: string;
  updated_at: string;
}

export interface DbQualifiedDay {
  id: string;
  user_id: string;
  streak_run_id: string;
  qualification_date: string;
  anchors_completed: number;
  timezone: string;
  created_at: string;
}

export interface DbRewardClaim {
  id: string;
  user_id: string;
  streak_run_id: string;
  cycle_number: number;
  milestone_days: number;
  cycle_day_number: number;
  reward_title: string;
  claimed_at: string;
}

export interface DbAccountabilityProtocol {
  id: string;
  user_id: string;
  streak_run_id: string;
  broken_streak_length: number;
  broken_after_date: string;
  triggered_date: string;
  broken_at: string;
  status: 'pending' | 'resolved';
  resolved_at: string | null;
  created_at: string;
}

export interface DbAccountabilityObligation {
  id: string;
  protocol_id: string;
  user_id: string;
  obligation_type: 'pushups' | 'pullups' | 'donation';
  target_value: number;
  completed_value: number;
  donation_amount: string;
  currency: string;
  status: 'pending' | 'completed';
  completed_at: string | null;
}

export interface DbMediaPurchase {
  id: string;
  user_id: string;
  platform: DbPlatform;
  minutes_purchased: number;
  seconds_remaining: number;
  expired_seconds: number;
  xp_spent: number;
  local_date: string;
  purchased_at: string;
  expires_at: string;
}

export interface DbMediaSession {
  id: string;
  user_id: string;
  platform: DbPlatform;
  purchase_id: string | null;
  started_at: string;
  last_resumed_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  elapsed_seconds: number;
  local_date: string;
  status: 'running' | 'paused' | 'ended' | 'expired';
}

export interface DbFocusSession {
  id: string;
  user_id: string;
  mission_id: string;
  objective: string;
  duration_seconds: number;
  elapsed_seconds: number;
  started_at: string;
  last_resumed_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  status: 'running' | 'paused' | 'completed' | 'cancelled';
}
