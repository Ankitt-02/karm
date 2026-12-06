-- KARM Phase 3 Migration 0008
-- 1. Daily recurring mission series & idempotent occurrence generation
-- 2. Missed mission -25 XP penalties with XP debt tracking (non-negative available_xp)
-- 3. Streak Shield (1,500 XP, max 1 inventory) & automatic missed-day protection
-- 4. Strict streak reset on unshielded broken runs preserving historical map, lifetime XP, and past rewards

-- =====================================================================
-- 1. Recurring Mission Series & Missions Table Extensions
-- =====================================================================

create table if not exists public.mission_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  category text not null check (category in ('Deep Work', 'Craft', 'Health', 'Learning', 'Life')),
  is_anchor boolean not null default false,
  duration_minutes integer not null default 25 check (duration_minutes between 5 and 180),
  recurrence_type text not null default 'daily' check (recurrence_type in ('daily')),
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  start_date date not null,
  last_generated_date date,
  paused_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mission_series_user_status
  on public.mission_series (user_id, status, start_date);

drop trigger if exists trg_mission_series_updated_at on public.mission_series;
create trigger trg_mission_series_updated_at
  before update on public.mission_series
  for each row execute function public.set_updated_at();

alter table public.mission_series enable row level security;

drop policy if exists "mission_series_select_own" on public.mission_series;
create policy "mission_series_select_own" on public.mission_series
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "mission_series_insert_own" on public.mission_series;
create policy "mission_series_insert_own" on public.mission_series
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "mission_series_update_own" on public.mission_series;
create policy "mission_series_update_own" on public.mission_series
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "mission_series_delete_own" on public.mission_series;
create policy "mission_series_delete_own" on public.mission_series
  for delete to authenticated
  using (auth.uid() = user_id);

-- Extend public.missions for recurring occurrences & missed status
alter table public.missions
  add column if not exists series_id uuid references public.mission_series(id) on delete set null,
  add column if not exists occurrence_date date,
  add column if not exists missed_at timestamptz;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.missions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.missions drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.missions
  add constraint missions_status_check
  check (status in ('pending', 'in_progress', 'completed', 'missed'));

create unique index if not exists uq_missions_series_occurrence_date
  on public.missions (series_id, occurrence_date)
  where (series_id is not null);

create index if not exists idx_missions_user_status_date
  on public.missions (user_id, status, planned_date);

-- Harden guard trigger so clients cannot forge xp_awarded, completed, or missed transitions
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
    new.missed_at := null;
    if new.status in ('completed', 'missed') then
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
    if new.status = 'missed' and old.status <> 'missed' then
      raise exception 'Missed status is server-managed via reconcile_missed_missions_tx';
    end if;
    if old.status = 'missed' and new.status <> 'missed' then
      raise exception 'Missed missions cannot be reopened or completed after deadline';
    end if;
    return new;
  end if;

  return new;
end;
$$;

-- =====================================================================
-- 2. XP Debt Tracking & Extended XP Ledger Source Types
-- =====================================================================

alter table public.user_progression
  add column if not exists xp_debt integer not null default 0 check (xp_debt >= 0);

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.xp_transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%source_type%'
  loop
    execute format('alter table public.xp_transactions drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.xp_transactions
  add constraint xp_transactions_source_type_check
  check (source_type in ('mission', 'media_exchange', 'local_import', 'missed_task_penalty', 'streak_shield_purchase'));

-- =====================================================================
-- 3. Streak Shields & Shielded Consistency Days
-- =====================================================================

create table if not exists public.user_shields (
  user_id uuid primary key references auth.users(id) on delete cascade,
  shield_count integer not null default 0 check (shield_count between 0 and 1),
  purchased_local_date date,
  last_purchased_at timestamptz,
  last_consumed_at timestamptz,
  last_protected_date date,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_shields_updated_at on public.user_shields;
create trigger trg_user_shields_updated_at
  before update on public.user_shields
  for each row execute function public.set_updated_at();

alter table public.user_shields enable row level security;

drop policy if exists "user_shields_select_own" on public.user_shields;
create policy "user_shields_select_own" on public.user_shields
  for select to authenticated
  using (auth.uid() = user_id);

create table if not exists public.shield_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('purchased', 'consumed')),
  xp_cost integer not null default 0 check (xp_cost >= 0),
  protected_date date,
  streak_run_id uuid references public.streak_runs(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_shield_events_user_created
  on public.shield_events (user_id, created_at desc);

alter table public.shield_events enable row level security;

drop policy if exists "shield_events_select_own" on public.shield_events;
create policy "shield_events_select_own" on public.shield_events
  for select to authenticated
  using (auth.uid() = user_id);

alter table public.qualified_days
  add column if not exists qualification_status text not null default 'qualified';

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.qualified_days'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%qualification_status%'
  loop
    execute format('alter table public.qualified_days drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.qualified_days
  add constraint qualified_days_status_check
  check (qualification_status in ('qualified', 'shielded'));

-- Update handle_new_user to provision user_shields as well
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

  insert into public.user_progression (user_id, lifetime_xp, available_xp, xp_debt, longest_streak)
  values (new.id, 0, 0, 0, 0)
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id, daily_entertainment_limit, default_focus_minutes, donation_commitment, timezone)
  values (new.id, 30, 25, '', 'UTC')
  on conflict (user_id) do nothing;

  insert into public.user_shields (user_id, shield_count)
  values (new.id, 0)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- Backfill user_shields for existing users
insert into public.user_shields (user_id, shield_count)
select id, 0 from auth.users
on conflict (user_id) do nothing;

-- =====================================================================
-- 4. Consistency Helpers & Updated Streak Reconciliation (With Shields)
-- =====================================================================

-- Counts actual 'qualified' days in the contiguous run ending at p_anchor_date
-- (shielded days bridge continuity without inflating qualified day count)
create or replace function public._compute_consecutive_run_length(
  p_user_id uuid,
  p_anchor_date date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cursor date := p_anchor_date;
  v_status text;
  v_count integer := 0;
begin
  loop
    select qd.qualification_status into v_status
    from public.qualified_days qd
    where qd.user_id = p_user_id
      and qd.qualification_date = v_cursor;

    exit when not found;

    if v_status = 'qualified' then
      v_count := v_count + 1;
    end if;
    v_cursor := v_cursor - 1;
  end loop;
  return v_count;
end;
$$;

-- Counts total calendar days (both qualified + shielded) in the contiguous span
create or replace function public._compute_contiguous_span_length(
  p_user_id uuid,
  p_anchor_date date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cursor date := p_anchor_date;
  v_span integer := 0;
begin
  loop
    exit when not exists (
      select 1
      from public.qualified_days qd
      where qd.user_id = p_user_id
        and qd.qualification_date = v_cursor
    );
    v_span := v_span + 1;
    v_cursor := v_cursor - 1;
  end loop;
  return v_span;
end;
$$;

-- Updated reconcile_consistency_tx supporting Streak Shield auto-consumption & strict reset
create or replace function public.reconcile_consistency_tx(
  p_today date,
  p_timezone text default 'UTC',
  p_evaluate_dates date[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_eval_date date;
  v_anchors_total integer;
  v_anchors_done integer;
  v_active_run public.streak_runs%rowtype;
  v_hist_run_id uuid;
  v_latest_qual_date date;
  v_latest_before_today date;
  v_protect_date date;
  v_shield public.user_shields%rowtype;
  v_shield_consumed boolean := false;
  v_broken_len integer;
  v_protocol_id uuid;
  v_donation_commit text;
  v_current_streak integer := 0;
  v_span_length integer := 0;
  v_streak_end date;
  v_run_start date;
  v_longest_ever integer := 0;
  v_dates_to_check date[];
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  insert into public.user_shields (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  v_dates_to_check := coalesce(p_evaluate_dates, array[p_today]);

  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  -- Step 1: Evaluate explicitly requested calendar dates from anchor mission status
  foreach v_eval_date in array v_dates_to_check loop
    select
      count(*) filter (where is_anchor),
      count(*) filter (where is_anchor and status = 'completed')
    into v_anchors_total, v_anchors_done
    from public.missions
    where user_id = v_user_id
      and planned_date = v_eval_date;

    if v_anchors_total > 0 and v_anchors_done = v_anchors_total then
      if not exists (
        select 1 from public.qualified_days
        where user_id = v_user_id and qualification_date = v_eval_date
      ) then
        if v_eval_date >= (p_today - 1) then
          if v_active_run.id is null then
            insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
            values (v_user_id, v_eval_date, 'active', 1, 1)
            returning * into v_active_run;
          end if;
          v_hist_run_id := v_active_run.id;
        else
          insert into public.streak_runs (user_id, started_at, ended_at, current_status, longest_day, current_cycle)
          values (v_user_id, v_eval_date, v_eval_date, 'completed', 1, 1)
          returning id into v_hist_run_id;
        end if;

        insert into public.qualified_days (
          user_id, streak_run_id, qualification_date, anchors_completed, timezone, qualification_status
        )
        values (v_user_id, v_hist_run_id, v_eval_date, v_anchors_done, coalesce(nullif(trim(p_timezone), ''), 'UTC'), 'qualified')
        on conflict (user_id, qualification_date) do update
          set anchors_completed = excluded.anchors_completed,
              qualification_status = 'qualified';
      else
        update public.qualified_days
        set anchors_completed = v_anchors_done,
            qualification_status = 'qualified'
        where user_id = v_user_id and qualification_date = v_eval_date;
      end if;
    else
      delete from public.qualified_days
      where user_id = v_user_id
        and qualification_date = v_eval_date
        and qualification_status <> 'shielded';
    end if;
  end loop;

  -- Step 2: Automatic Streak Shield check if an active run missed yesterday without qualification
  if v_active_run.id is not null and v_active_run.longest_day >= 1 then
    if not exists (
      select 1 from public.qualified_days
      where user_id = v_user_id and qualification_date = p_today - 1
    ) then
      select max(qualification_date) into v_latest_before_today
      from public.qualified_days
      where user_id = v_user_id and qualification_date < (p_today - 1);

      if v_latest_before_today is not null and v_latest_before_today < (p_today - 1) then
        v_protect_date := v_latest_before_today + 1;

        select * into v_shield
        from public.user_shields
        where user_id = v_user_id
        for update;

        -- Must have been owned on or before the missed day (cannot retroactively protect)
        if found
           and v_shield.shield_count = 1
           and coalesce(v_shield.purchased_local_date, v_protect_date) <= v_protect_date then
          update public.user_shields
          set shield_count = 0,
              purchased_local_date = null,
              last_consumed_at = now(),
              last_protected_date = v_protect_date
          where user_id = v_user_id;

          insert into public.shield_events (
            user_id, event_type, xp_cost, protected_date, streak_run_id, note
          )
          values (
            v_user_id,
            'consumed',
            0,
            v_protect_date,
            v_active_run.id,
            'Streak Shield automatically protected streak for missed day ' || v_protect_date::text
          );

          insert into public.qualified_days (
            user_id, streak_run_id, qualification_date, anchors_completed, timezone, qualification_status
          )
          values (
            v_user_id,
            v_active_run.id,
            v_protect_date,
            0,
            coalesce(nullif(trim(p_timezone), ''), 'UTC'),
            'shielded'
          )
          on conflict (user_id, qualification_date) do nothing;

          v_shield_consumed := true;
        end if;
      end if;
    end if;
  end if;

  -- Step 3: Determine active streak tail and break unshielded lapsed runs
  if exists (select 1 from public.qualified_days where user_id = v_user_id and qualification_date = p_today) then
    v_streak_end := p_today;
  elsif exists (select 1 from public.qualified_days where user_id = v_user_id and qualification_date = p_today - 1) then
    v_streak_end := p_today - 1;
  else
    v_streak_end := null;
  end if;

  if v_streak_end is not null then
    v_current_streak := public._compute_consecutive_run_length(v_user_id, v_streak_end);
    v_span_length := public._compute_contiguous_span_length(v_user_id, v_streak_end);
  else
    v_current_streak := 0;
    v_span_length := 0;
  end if;

  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  if v_active_run.id is not null and v_current_streak = 0 then
    if v_active_run.started_at >= p_today then
      -- Active run started today and had its today anchor reopened -> no broken streak penalty
      delete from public.streak_runs where id = v_active_run.id;
    else
      select max(qualification_date) into v_latest_qual_date
      from public.qualified_days
      where streak_run_id = v_active_run.id;

      v_broken_len := greatest(v_active_run.longest_day, 0);

      -- Strict streak reset: break active run (new active run starts from Day 1 / Cycle 1 next time)
      update public.streak_runs
      set current_status = 'broken',
          ended_at = coalesce(v_latest_qual_date, p_today - 1)
      where id = v_active_run.id;

      if v_broken_len >= 1 then
        select donation_commitment into v_donation_commit
        from public.user_settings
        where user_id = v_user_id;

        insert into public.accountability_protocols (
          user_id, streak_run_id, broken_streak_length, broken_after_date, triggered_date, status
        )
        values (
          v_user_id,
          v_active_run.id,
          v_broken_len,
          coalesce(v_latest_qual_date, p_today - 1),
          p_today,
          'pending'
        )
        on conflict (streak_run_id) do nothing
        returning id into v_protocol_id;

        if v_protocol_id is not null then
          insert into public.accountability_obligations (protocol_id, user_id, obligation_type, target_value)
          values
            (v_protocol_id, v_user_id, 'pushups', 20),
            (v_protocol_id, v_user_id, 'pullups', 10)
          on conflict (protocol_id, obligation_type) do nothing;

          insert into public.accountability_obligations (protocol_id, user_id, obligation_type, target_value, donation_amount)
          values (v_protocol_id, v_user_id, 'donation', 1, coalesce(trim(v_donation_commit), ''))
          on conflict (protocol_id, obligation_type) do nothing;
        end if;
      end if;
    end if;
  elsif v_current_streak > 0 then
    v_run_start := v_streak_end - greatest(0, v_span_length - 1);
    if v_active_run.id is null then
      insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
      values (v_user_id, v_run_start, 'active', v_current_streak, 1)
      returning * into v_active_run;
    else
      update public.streak_runs
      set started_at = v_run_start,
          longest_day = greatest(longest_day, v_current_streak)
      where id = v_active_run.id;
    end if;

    update public.qualified_days
    set streak_run_id = v_active_run.id
    where user_id = v_user_id
      and qualification_date between v_run_start and v_streak_end;
  end if;

  select coalesce(max(longest_day), 0) into v_longest_ever
  from public.streak_runs
  where user_id = v_user_id;

  update public.user_progression
  set longest_streak = greatest(longest_streak, v_longest_ever, v_current_streak)
  where user_id = v_user_id;

  return jsonb_build_object(
    'current_streak', v_current_streak,
    'longest_streak', (select longest_streak from public.user_progression where user_id = v_user_id),
    'shield_consumed', v_shield_consumed
  );
end;
$$;

-- =====================================================================
-- 5. Complete / Reopen Mission (XP Debt Repayment + Missed Guard)
-- =====================================================================

create or replace function public.complete_mission_tx(
  p_mission_id uuid,
  p_local_date date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mission public.missions%rowtype;
  v_tx_id uuid;
  v_xp_awarded_now boolean := false;
  v_prog public.user_progression%rowtype;
  v_repaid integer := 0;
  v_net_available integer := 0;
  v_consistency jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('karm.internal_rpc', 'true', true);

  select * into v_mission
  from public.missions
  where id = p_mission_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Mission not found or access denied';
  end if;

  if v_mission.status = 'missed' then
    raise exception 'Missed missions cannot be completed after their scheduled day';
  end if;

  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  select * into v_prog
  from public.user_progression
  where user_id = v_user_id
  for update;

  if not v_mission.xp_awarded then
    insert into public.xp_transactions (
      user_id, amount, transaction_type, source_type, source_id, idempotency_key, description, local_date
    )
    values (
      v_user_id,
      50,
      'earned',
      'mission',
      v_mission.id,
      'mission:' || v_mission.id::text,
      'Mission completed: ' || v_mission.title,
      p_local_date
    )
    on conflict (user_id, idempotency_key) do nothing
    returning id into v_tx_id;

    if v_tx_id is not null then
      v_xp_awarded_now := true;
      v_repaid := least(v_prog.xp_debt, 50);
      v_net_available := 50 - v_repaid;

      update public.user_progression
      set lifetime_xp = lifetime_xp + 50,
          xp_debt = xp_debt - v_repaid,
          available_xp = available_xp + v_net_available
      where user_id = v_user_id;
    end if;
  end if;

  update public.missions
  set status = 'completed',
      xp_awarded = true,
      completed_at = coalesce(completed_at, now())
  where id = v_mission.id;

  v_consistency := public.reconcile_consistency_tx(
    p_local_date,
    p_timezone,
    array[v_mission.planned_date, p_local_date]
  );

  select * into v_prog
  from public.user_progression
  where user_id = v_user_id;

  return jsonb_build_object(
    'xp_awarded_now', v_xp_awarded_now,
    'lifetime_xp', v_prog.lifetime_xp,
    'available_xp', v_prog.available_xp,
    'xp_debt', v_prog.xp_debt,
    'repaid_debt', v_repaid,
    'consistency', v_consistency
  );
end;
$$;

create or replace function public.reopen_mission_tx(
  p_mission_id uuid,
  p_local_date date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mission public.missions%rowtype;
  v_consistency jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('karm.internal_rpc', 'true', true);

  select * into v_mission
  from public.missions
  where id = p_mission_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Mission not found or access denied';
  end if;

  if v_mission.status = 'missed' then
    raise exception 'Missed missions cannot be reopened';
  end if;

  update public.missions
  set status = 'pending'
  where id = v_mission.id;

  v_consistency := public.reconcile_consistency_tx(
    p_local_date,
    p_timezone,
    array[v_mission.planned_date, p_local_date]
  );

  return jsonb_build_object(
    'mission_id', v_mission.id,
    'consistency', v_consistency
  );
end;
$$;

-- =====================================================================
-- 6. Missed Mission Reconciliation (-25 XP Idempotent Penalty + XP Debt)
-- =====================================================================

create or replace function public.reconcile_missed_missions_tx(
  p_today date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_prog public.user_progression%rowtype;
  v_mission public.missions%rowtype;
  v_tx_id uuid;
  v_from_avail integer;
  v_added_debt integer;
  v_penalized_count integer := 0;
  v_penalized_titles text[] := '{}';
  v_affected_dates date[] := array[p_today];
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('karm.internal_rpc', 'true', true);

  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  select * into v_prog
  from public.user_progression
  where user_id = v_user_id
  for update;

  for v_mission in
    select *
    from public.missions
    where user_id = v_user_id
      and planned_date < p_today
      and status in ('pending', 'in_progress')
    order by planned_date asc, sort_order asc
    for update
  loop
    update public.missions
    set status = 'missed',
        missed_at = coalesce(missed_at, now())
    where id = v_mission.id;

    insert into public.xp_transactions (
      user_id, amount, transaction_type, source_type, source_id, idempotency_key, description, local_date
    )
    values (
      v_user_id,
      25,
      'spent',
      'missed_task_penalty',
      v_mission.id,
      'missed:' || v_mission.id::text,
      'Missed mission penalty (-25 XP): ' || v_mission.title,
      v_mission.planned_date
    )
    on conflict (user_id, idempotency_key) do nothing
    returning id into v_tx_id;

    if v_tx_id is not null then
      v_from_avail := least(v_prog.available_xp, 25);
      v_added_debt := 25 - v_from_avail;

      v_prog.available_xp := v_prog.available_xp - v_from_avail;
      v_prog.xp_debt := v_prog.xp_debt + v_added_debt;
      v_penalized_count := v_penalized_count + 1;
      v_penalized_titles := array_append(v_penalized_titles, v_mission.title);
    end if;

    v_affected_dates := array_append(v_affected_dates, v_mission.planned_date);
  end loop;

  update public.user_progression
  set available_xp = v_prog.available_xp,
      xp_debt = v_prog.xp_debt
  where user_id = v_user_id;

  perform public.reconcile_consistency_tx(p_today, p_timezone, v_affected_dates);

  return jsonb_build_object(
    'penalized_count', v_penalized_count,
    'penalized_titles', to_jsonb(v_penalized_titles),
    'available_xp', v_prog.available_xp,
    'xp_debt', v_prog.xp_debt
  );
end;
$$;

-- =====================================================================
-- 7. Recurring Mission Generation & Management RPCs
-- =====================================================================

create or replace function public.ensure_daily_mission_occurrences_tx(
  p_target_date date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_series public.mission_series%rowtype;
  v_cursor date;
  v_next_order integer;
  v_inserted_id uuid;
  v_created_count integer := 0;
  v_eval_dates date[] := array[p_target_date];
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  for v_series in
    select *
    from public.mission_series
    where user_id = v_user_id
      and status = 'active'
      and start_date <= p_target_date
      and (last_generated_date is null or last_generated_date < p_target_date)
    order by created_at asc
    for update
  loop
    v_cursor := greatest(
      v_series.start_date,
      coalesce(v_series.last_generated_date + 1, v_series.start_date)
    );

    -- Safety horizon: at most 90 days in one catchup loop
    if v_cursor < (p_target_date - 90) then
      v_cursor := p_target_date - 90;
    end if;

    while v_cursor <= p_target_date loop
      select coalesce(max(sort_order), -1) + 1 into v_next_order
      from public.missions
      where user_id = v_user_id and planned_date = v_cursor;

      insert into public.missions (
        user_id, series_id, occurrence_date, title, description, category,
        is_anchor, status, planned_date, duration_minutes, sort_order
      )
      values (
        v_user_id, v_series.id, v_cursor, v_series.title, v_series.description, v_series.category,
        v_series.is_anchor, 'pending', v_cursor, v_series.duration_minutes, v_next_order
      )
      on conflict (series_id, occurrence_date) where (series_id is not null) do nothing
      returning id into v_inserted_id;

      if v_inserted_id is not null then
        v_created_count := v_created_count + 1;
        v_eval_dates := array_append(v_eval_dates, v_cursor);
      end if;

      v_cursor := v_cursor + 1;
    end loop;

    update public.mission_series
    set last_generated_date = greatest(coalesce(last_generated_date, p_target_date), p_target_date)
    where id = v_series.id;
  end loop;

  if v_created_count > 0 then
    perform public.reconcile_consistency_tx(p_target_date, p_timezone, v_eval_dates);
  end if;

  return jsonb_build_object('created_count', v_created_count);
end;
$$;

create or replace function public.create_recurring_mission_tx(
  p_title text,
  p_description text,
  p_category text,
  p_is_anchor boolean,
  p_scheduled_date date,
  p_duration_minutes integer,
  p_status text default 'pending',
  p_sort_order integer default 0,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trimmed_title text := trim(coalesce(p_title, ''));
  v_safe_duration integer := greatest(5, least(180, coalesce(p_duration_minutes, 25)));
  v_safe_status text := case when p_status = 'in_progress' then 'in_progress' else 'pending' end;
  v_series public.mission_series%rowtype;
  v_mission public.missions%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_trimmed_title) = 0 then
    raise exception 'Mission title is required';
  end if;

  insert into public.mission_series (
    user_id, title, description, category, is_anchor, duration_minutes,
    recurrence_type, status, start_date, last_generated_date
  )
  values (
    v_user_id, v_trimmed_title, trim(coalesce(p_description, '')), p_category,
    coalesce(p_is_anchor, false), v_safe_duration, 'daily', 'active',
    p_scheduled_date, p_scheduled_date
  )
  returning * into v_series;

  insert into public.missions (
    user_id, series_id, occurrence_date, title, description, category,
    is_anchor, status, planned_date, duration_minutes, sort_order
  )
  values (
    v_user_id, v_series.id, p_scheduled_date, v_series.title, v_series.description, v_series.category,
    v_series.is_anchor, v_safe_status, p_scheduled_date, v_series.duration_minutes, coalesce(p_sort_order, 0)
  )
  returning * into v_mission;

  if v_mission.is_anchor then
    perform public.reconcile_consistency_tx(p_scheduled_date, p_timezone, array[p_scheduled_date]);
  end if;

  return jsonb_build_object(
    'series_id', v_series.id,
    'mission', row_to_json(v_mission)
  );
end;
$$;

create or replace function public.update_mission_series_tx(
  p_mission_id uuid,
  p_scope text,
  p_title text,
  p_description text,
  p_category text,
  p_is_anchor boolean,
  p_scheduled_date date,
  p_duration_minutes integer,
  p_status text default 'pending',
  p_today date default current_date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mission public.missions%rowtype;
  v_trimmed_title text := trim(coalesce(p_title, ''));
  v_safe_duration integer := greatest(5, least(180, coalesce(p_duration_minutes, 25)));
  v_eval_dates date[] := array[p_today];
  v_rec record;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_scope not in ('this_only', 'series_from_today') then
    raise exception 'Invalid edit scope';
  end if;

  if char_length(v_trimmed_title) = 0 then
    raise exception 'Mission title is required';
  end if;

  select * into v_mission
  from public.missions
  where id = p_mission_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Mission not found';
  end if;

  if v_mission.status = 'missed' then
    raise exception 'Missed missions cannot be modified after penalty application';
  end if;

  v_eval_dates := array_append(v_eval_dates, v_mission.planned_date);
  v_eval_dates := array_append(v_eval_dates, p_scheduled_date);

  if p_scope = 'this_only' or v_mission.series_id is null then
    update public.missions
    set title = v_trimmed_title,
        description = trim(coalesce(p_description, '')),
        category = p_category,
        is_anchor = coalesce(p_is_anchor, false),
        planned_date = case when v_mission.status = 'completed' then v_mission.planned_date else p_scheduled_date end,
        duration_minutes = v_safe_duration,
        status = case
          when v_mission.status = 'completed' then 'completed'
          when p_status = 'in_progress' then 'in_progress'
          else 'pending'
        end
    where id = v_mission.id;
  else
    -- Update recurring template AND future / today incomplete occurrences without touching historical completed/missed rows
    update public.mission_series
    set title = v_trimmed_title,
        description = trim(coalesce(p_description, '')),
        category = p_category,
        is_anchor = coalesce(p_is_anchor, false),
        duration_minutes = v_safe_duration
    where id = v_mission.series_id and user_id = v_user_id;

    for v_rec in
      select id, planned_date
      from public.missions
      where series_id = v_mission.series_id
        and user_id = v_user_id
        and status in ('pending', 'in_progress')
        and (planned_date >= p_today or id = v_mission.id)
    loop
      v_eval_dates := array_append(v_eval_dates, v_rec.planned_date);
      update public.missions
      set title = v_trimmed_title,
          description = trim(coalesce(p_description, '')),
          category = p_category,
          is_anchor = coalesce(p_is_anchor, false),
          duration_minutes = v_safe_duration,
          status = case
            when id = v_mission.id and p_status = 'in_progress' then 'in_progress'
            when id = v_mission.id and p_status = 'pending' then 'pending'
            else status
          end
      where id = v_rec.id;
    end loop;
  end if;

  perform public.reconcile_consistency_tx(p_today, p_timezone, v_eval_dates);

  return jsonb_build_object('updated', true);
end;
$$;

create or replace function public.set_mission_series_status_tx(
  p_series_id uuid,
  p_status text,
  p_today date,
  p_timezone text default 'UTC'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_series public.mission_series%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_status not in ('active', 'paused', 'ended') then
    raise exception 'Invalid series status';
  end if;

  select * into v_series
  from public.mission_series
  where id = p_series_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Recurring series not found';
  end if;

  if p_status = 'paused' then
    update public.mission_series
    set status = 'paused',
        paused_at = now()
    where id = v_series.id;

    -- Remove strictly future unstarted pending occurrences while keeping today & past intact
    delete from public.missions
    where series_id = v_series.id
      and user_id = v_user_id
      and planned_date > p_today
      and status in ('pending', 'in_progress');
  elsif p_status = 'ended' then
    update public.mission_series
    set status = 'ended',
        ended_at = coalesce(ended_at, now())
    where id = v_series.id;

    delete from public.missions
    where series_id = v_series.id
      and user_id = v_user_id
      and planned_date > p_today
      and status in ('pending', 'in_progress');
  else
    -- Resume: advance last_generated_date to yesterday so paused gap days are not marked missed
    update public.mission_series
    set status = 'active',
        paused_at = null,
        ended_at = null,
        last_generated_date = greatest(coalesce(last_generated_date, p_today - 1), p_today - 1)
    where id = v_series.id;

    perform public.ensure_daily_mission_occurrences_tx(p_today, p_timezone);
  end if;

  return jsonb_build_object('series_id', v_series.id, 'status', p_status);
end;
$$;

-- =====================================================================
-- 8. Purchase Streak Shield RPC (1,500 XP, Max 1, No Refunds, Separate from 30m Media Cap)
-- =====================================================================

create or replace function public.purchase_streak_shield_tx(
  p_local_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cost constant integer := 1500;
  v_prog public.user_progression%rowtype;
  v_shield public.user_shields%rowtype;
  v_event_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  insert into public.user_shields (user_id, shield_count) values (v_user_id, 0)
  on conflict (user_id) do nothing;

  select * into v_shield
  from public.user_shields
  where user_id = v_user_id
  for update;

  if v_shield.shield_count >= 1 then
    raise exception 'You already own the maximum of 1 Streak Shield.';
  end if;

  select * into v_prog
  from public.user_progression
  where user_id = v_user_id
  for update;

  if v_prog.available_xp < v_cost then
    raise exception 'Insufficient available XP. Streak Shield costs 1,500 XP (you have % XP).', v_prog.available_xp;
  end if;

  update public.user_progression
  set available_xp = available_xp - v_cost
  where user_id = v_user_id;

  update public.user_shields
  set shield_count = 1,
      purchased_local_date = p_local_date,
      last_purchased_at = now()
  where user_id = v_user_id;

  insert into public.shield_events (
    user_id, event_type, xp_cost, protected_date, note
  )
  values (
    v_user_id,
    'purchased',
    v_cost,
    null,
    'Purchased Streak Shield for 1,500 XP'
  )
  returning id into v_event_id;

  insert into public.xp_transactions (
    user_id, amount, transaction_type, source_type, source_id, idempotency_key, description, local_date
  )
  values (
    v_user_id,
    v_cost,
    'spent',
    'streak_shield_purchase',
    v_event_id,
    'shield:' || v_event_id::text,
    'Streak Shield purchased (-1,500 XP)',
    p_local_date
  );

  return jsonb_build_object(
    'shield_count', 1,
    'available_xp', v_prog.available_xp - v_cost,
    'event_id', v_event_id
  );
end;
$$;

-- =====================================================================
-- 9. Least-Privilege Grants for New Tables & Functions
-- =====================================================================

revoke all on table public.mission_series from anon;
revoke all on table public.user_shields from anon;
revoke all on table public.shield_events from anon;

grant select, insert, update, delete on public.mission_series to authenticated;
grant select on public.user_shields to authenticated;
grant select on public.shield_events to authenticated;

grant execute on function public.reconcile_missed_missions_tx(date, text) to authenticated;
grant execute on function public.ensure_daily_mission_occurrences_tx(date, text) to authenticated;
grant execute on function public.create_recurring_mission_tx(text, text, text, boolean, date, integer, text, integer, text) to authenticated;
grant execute on function public.update_mission_series_tx(uuid, text, text, text, text, boolean, date, integer, text, date, text) to authenticated;
grant execute on function public.set_mission_series_status_tx(uuid, text, date, text) to authenticated;
grant execute on function public.purchase_streak_shield_tx(date) to authenticated;
