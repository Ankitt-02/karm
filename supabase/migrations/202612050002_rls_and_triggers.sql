-- KARM Row Level Security & Integrity Triggers — Migration 0002

-- Generic updated_at timestamp trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_progression_updated_at on public.user_progression;
create trigger trg_user_progression_updated_at
  before update on public.user_progression
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_missions_updated_at on public.missions;
create trigger trg_missions_updated_at
  before update on public.missions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_streak_runs_updated_at on public.streak_runs;
create trigger trg_streak_runs_updated_at
  before update on public.streak_runs
  for each row execute function public.set_updated_at();

-- Prevent client tampering of missions.xp_awarded outside internal RPCs
create or replace function public.guard_mission_xp_awarded()
returns trigger
language plpgsql
as $$
begin
  if current_setting('karm.internal_rpc', true) = 'true' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.xp_awarded := false;
    if new.status = 'completed' then
      new.status := 'pending';
      new.completed_at := null;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.xp_awarded is distinct from old.xp_awarded then
      raise exception 'xp_awarded is server-managed via complete_mission_tx';
    end if;
    if new.status = 'completed' and old.status <> 'completed' then
      raise exception 'Missions must be completed via complete_mission_tx';
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_mission_xp_awarded on public.missions;
create trigger trg_guard_mission_xp_awarded
  before insert or update on public.missions
  for each row execute function public.guard_mission_xp_awarded();

-- Auto-provision profile, progression, and settings on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(new.raw_user_meta_data ->> 'display_name', '');

  insert into public.profiles (id, display_name, email, timezone)
  values (new.id, v_display_name, coalesce(new.email, ''), 'UTC')
  on conflict (id) do nothing;

  insert into public.user_progression (user_id, lifetime_xp, available_xp, longest_streak)
  values (new.id, 0, 0, 0)
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id, daily_entertainment_limit, default_focus_minutes, donation_commitment, timezone)
  values (new.id, 30, 25, '', 'UTC')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable Row Level Security on every user-owned table
alter table public.profiles enable row level security;
alter table public.user_progression enable row level security;
alter table public.user_settings enable row level security;
alter table public.missions enable row level security;
alter table public.xp_transactions enable row level security;
alter table public.streak_runs enable row level security;
alter table public.qualified_days enable row level security;
alter table public.reward_claims enable row level security;
alter table public.accountability_protocols enable row level security;
alter table public.accountability_obligations enable row level security;
alter table public.media_purchases enable row level security;
alter table public.media_sessions enable row level security;
alter table public.focus_sessions enable row level security;

-- profiles: authenticated owner can read and update profile metadata
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- user_progression: read-only for owner; mutated solely via SECURITY DEFINER RPCs
drop policy if exists "user_progression_select_own" on public.user_progression;
create policy "user_progression_select_own" on public.user_progression
  for select to authenticated
  using (auth.uid() = user_id);

-- user_settings: owner CRUD
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own" on public.user_settings
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own" on public.user_settings
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own" on public.user_settings
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- missions: owner CRUD (protected by xp_awarded trigger)
drop policy if exists "missions_select_own" on public.missions;
create policy "missions_select_own" on public.missions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "missions_insert_own" on public.missions;
create policy "missions_insert_own" on public.missions
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "missions_update_own" on public.missions;
create policy "missions_update_own" on public.missions
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "missions_delete_own" on public.missions;
create policy "missions_delete_own" on public.missions
  for delete to authenticated
  using (auth.uid() = user_id);

-- xp_transactions: read-only for owner; mutated solely via RPCs
drop policy if exists "xp_transactions_select_own" on public.xp_transactions;
create policy "xp_transactions_select_own" on public.xp_transactions
  for select to authenticated
  using (auth.uid() = user_id);

-- streak_runs: read-only for owner; mutated solely via consistency RPC
drop policy if exists "streak_runs_select_own" on public.streak_runs;
create policy "streak_runs_select_own" on public.streak_runs
  for select to authenticated
  using (auth.uid() = user_id);

-- qualified_days: read-only for owner; mutated solely via consistency RPC
drop policy if exists "qualified_days_select_own" on public.qualified_days;
create policy "qualified_days_select_own" on public.qualified_days
  for select to authenticated
  using (auth.uid() = user_id);

-- reward_claims: read-only for owner; mutated solely via reward claim RPC
drop policy if exists "reward_claims_select_own" on public.reward_claims;
create policy "reward_claims_select_own" on public.reward_claims
  for select to authenticated
  using (auth.uid() = user_id);

-- accountability_protocols & obligations: read-only for owner; mutated via accountability RPC
drop policy if exists "accountability_protocols_select_own" on public.accountability_protocols;
create policy "accountability_protocols_select_own" on public.accountability_protocols
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "accountability_obligations_select_own" on public.accountability_obligations;
create policy "accountability_obligations_select_own" on public.accountability_obligations
  for select to authenticated
  using (auth.uid() = user_id);

-- media_purchases: read-only for owner; mutated via exchange RPC
drop policy if exists "media_purchases_select_own" on public.media_purchases;
create policy "media_purchases_select_own" on public.media_purchases
  for select to authenticated
  using (auth.uid() = user_id);

-- media_sessions: owner CRUD + server RPC synchronization
drop policy if exists "media_sessions_select_own" on public.media_sessions;
create policy "media_sessions_select_own" on public.media_sessions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "media_sessions_insert_own" on public.media_sessions;
create policy "media_sessions_insert_own" on public.media_sessions
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "media_sessions_update_own" on public.media_sessions;
create policy "media_sessions_update_own" on public.media_sessions
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "media_sessions_delete_own" on public.media_sessions;
create policy "media_sessions_delete_own" on public.media_sessions
  for delete to authenticated
  using (auth.uid() = user_id);

-- focus_sessions: owner CRUD
drop policy if exists "focus_sessions_select_own" on public.focus_sessions;
create policy "focus_sessions_select_own" on public.focus_sessions
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "focus_sessions_insert_own" on public.focus_sessions;
create policy "focus_sessions_insert_own" on public.focus_sessions
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "focus_sessions_update_own" on public.focus_sessions;
create policy "focus_sessions_update_own" on public.focus_sessions
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "focus_sessions_delete_own" on public.focus_sessions;
create policy "focus_sessions_delete_own" on public.focus_sessions
  for delete to authenticated
  using (auth.uid() = user_id);
