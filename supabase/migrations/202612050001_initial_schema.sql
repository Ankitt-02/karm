-- KARM PostgreSQL Schema — Migration 0001
-- Normalized schema with UUID primary keys, foreign keys, constraints, and indexes.

create extension if not exists pgcrypto;

-- 1. User profiles linked 1:1 to auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  email text not null default '',
  timezone text not null default 'UTC',
  local_import_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Authoritative server-maintained progression counters (read-only to clients via RLS)
create table if not exists public.user_progression (
  user_id uuid primary key references auth.users(id) on delete cascade,
  lifetime_xp integer not null default 0 check (lifetime_xp >= 0),
  available_xp integer not null default 0 check (available_xp >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  updated_at timestamptz not null default now()
);

-- 3. User settings
create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  daily_entertainment_limit integer not null default 30 check (daily_entertainment_limit between 5 and 180),
  default_focus_minutes integer not null default 25 check (default_focus_minutes between 5 and 180),
  donation_commitment text not null default '',
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Daily missions
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  category text not null check (category in ('Deep Work', 'Craft', 'Health', 'Learning', 'Life')),
  is_anchor boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  planned_date date not null,
  duration_minutes integer not null default 25 check (duration_minutes between 5 and 180),
  sort_order integer not null default 0,
  xp_awarded boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_missions_user_planned
  on public.missions (user_id, planned_date, sort_order);

-- 5. Immutable XP transaction ledger (server-written)
create table if not exists public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount > 0),
  transaction_type text not null check (transaction_type in ('earned', 'spent')),
  source_type text not null check (source_type in ('mission', 'media_exchange', 'local_import')),
  source_id uuid,
  idempotency_key text not null,
  description text not null,
  local_date date not null,
  created_at timestamptz not null default now(),
  constraint uq_xp_transactions_idempotency unique (user_id, idempotency_key)
);

create index if not exists idx_xp_transactions_user_created
  on public.xp_transactions (user_id, created_at desc);

-- 6. Streak runs (tracks active, broken, and historical runs)
create table if not exists public.streak_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at date not null,
  ended_at date,
  current_status text not null default 'active' check (current_status in ('active', 'broken', 'completed')),
  longest_day integer not null default 0 check (longest_day >= 0),
  current_cycle integer not null default 1 check (current_cycle >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_streak_runs_one_active_per_user
  on public.streak_runs (user_id)
  where (current_status = 'active');

create index if not exists idx_streak_runs_user_status
  on public.streak_runs (user_id, current_status, started_at desc);

-- 7. Qualified consistency days (one per user + local calendar date)
create table if not exists public.qualified_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  streak_run_id uuid not null references public.streak_runs(id) on delete cascade,
  qualification_date date not null,
  anchors_completed integer not null check (anchors_completed >= 0),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  constraint uq_qualified_days_user_date unique (user_id, qualification_date)
);

create index if not exists idx_qualified_days_user_date
  on public.qualified_days (user_id, qualification_date desc);

-- 8. Milestone reward claims (one per milestone per streak_run + cycle)
create table if not exists public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  streak_run_id uuid not null references public.streak_runs(id) on delete cascade,
  cycle_number integer not null default 1 check (cycle_number >= 1),
  milestone_days integer not null check (milestone_days in (7, 14, 21, 30, 45, 60, 75, 100)),
  cycle_day_number integer not null check (cycle_day_number >= 7),
  reward_title text not null,
  claimed_at timestamptz not null default now(),
  constraint uq_reward_claims_cycle_milestone unique (user_id, streak_run_id, cycle_number, milestone_days)
);

create index if not exists idx_reward_claims_user_claimed
  on public.reward_claims (user_id, claimed_at desc);

-- 9. Accountability protocols (at most one per broken streak_run)
create table if not exists public.accountability_protocols (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  streak_run_id uuid not null unique references public.streak_runs(id) on delete cascade,
  broken_streak_length integer not null check (broken_streak_length >= 1),
  broken_after_date date not null,
  triggered_date date not null,
  broken_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'resolved')),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_accountability_protocols_user_status
  on public.accountability_protocols (user_id, status, created_at desc);

-- 10. Individual mandatory recovery obligations per protocol
create table if not exists public.accountability_obligations (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.accountability_protocols(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  obligation_type text not null check (obligation_type in ('pushups', 'pullups', 'donation')),
  target_value integer not null default 0 check (target_value >= 0),
  completed_value integer not null default 0 check (completed_value >= 0),
  donation_amount text not null default '',
  currency text not null default '',
  status text not null default 'pending' check (status in ('pending', 'completed')),
  completed_at timestamptz,
  constraint uq_obligation_per_protocol unique (protocol_id, obligation_type)
);

-- 11. Time exchange purchases
create table if not exists public.media_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('youtube', 'instagram')),
  minutes_purchased integer not null check (minutes_purchased in (5, 10, 15, 20, 30)),
  seconds_remaining integer not null check (seconds_remaining >= 0),
  expired_seconds integer not null default 0 check (expired_seconds >= 0),
  xp_spent integer not null check (xp_spent > 0),
  local_date date not null,
  purchased_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_media_purchases_user_date
  on public.media_purchases (user_id, local_date desc, purchased_at asc);

-- 12. Persistent media timer sessions
create table if not exists public.media_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('youtube', 'instagram')),
  purchase_id uuid references public.media_purchases(id) on delete set null,
  started_at timestamptz not null default now(),
  last_resumed_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  local_date date not null,
  status text not null default 'running' check (status in ('running', 'paused', 'ended', 'expired'))
);

create index if not exists idx_media_sessions_user_status
  on public.media_sessions (user_id, status, started_at desc);

-- 13. Persistent focus timer sessions
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id uuid not null references public.missions(id) on delete cascade,
  objective text not null default '',
  duration_seconds integer not null check (duration_seconds > 0),
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  started_at timestamptz not null default now(),
  last_resumed_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  status text not null default 'running' check (status in ('running', 'paused', 'completed', 'cancelled'))
);

create index if not exists idx_focus_sessions_user_status
  on public.focus_sessions (user_id, status, started_at desc);
