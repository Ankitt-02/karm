-- KARM Post-Integration Stabilization — Migration 0007
-- 1) Strictly enforce 5-30 minute daily entertainment limit across schema and RPCs
-- 2) Persist sound_chime_enabled in user_settings
-- 3) Add data_imports tracking + restore_karm_backup_tx RPC for validated, duplicate-safe JSON backup restoration

-- Clamp any existing out-of-range user_settings rows before tightening constraint
update public.user_settings
set daily_entertainment_limit = greatest(5, least(30, daily_entertainment_limit))
where daily_entertainment_limit < 5 or daily_entertainment_limit > 30;

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.user_settings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%daily_entertainment_limit%'
  loop
    execute format('alter table public.user_settings drop constraint if exists %I', v_con.conname);
  end loop;
end;
$$;

alter table public.user_settings
  add constraint chk_user_settings_daily_entertainment_limit
  check (daily_entertainment_limit between 5 and 30);

alter table public.user_settings
  add column if not exists sound_chime_enabled boolean not null default true;

-- Update redeem_media_time_tx to strictly enforce 5-30 min limit at RPC layer
create or replace function public.redeem_media_time_tx(
  p_platform text,
  p_minutes integer,
  p_local_date date,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_xp_cost integer;
  v_prog public.user_progression%rowtype;
  v_daily_limit integer;
  v_purchased_today integer;
  v_purchase_id uuid;
  v_plat_label text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_platform not in ('youtube', 'instagram') then
    raise exception 'Invalid platform';
  end if;

  if p_minutes not in (5, 10, 15, 20, 30) then
    raise exception 'Unsupported redemption package';
  end if;

  v_xp_cost := p_minutes * 10;
  v_plat_label := case when p_platform = 'youtube' then 'YouTube' else 'Instagram' end;

  select * into v_prog
  from public.user_progression
  where user_id = v_user_id
  for update;

  if not found then
    raise exception 'Progression profile not found';
  end if;

  if v_prog.available_xp < v_xp_cost then
    raise exception 'Insufficient available XP. Need % XP, have % XP.', v_xp_cost, v_prog.available_xp;
  end if;

  select daily_entertainment_limit into v_daily_limit
  from public.user_settings
  where user_id = v_user_id;
  v_daily_limit := greatest(5, least(30, coalesce(v_daily_limit, 30)));

  select coalesce(sum(minutes_purchased), 0) into v_purchased_today
  from public.media_purchases
  where user_id = v_user_id and local_date = p_local_date;

  if v_purchased_today + p_minutes > v_daily_limit then
    raise exception 'Exceeds daily limit. % minutes remaining today.', greatest(0, v_daily_limit - v_purchased_today);
  end if;

  update public.user_progression
  set available_xp = available_xp - v_xp_cost
  where user_id = v_user_id;

  insert into public.media_purchases (
    user_id, platform, minutes_purchased, seconds_remaining, xp_spent, local_date, expires_at
  )
  values (
    v_user_id, p_platform, p_minutes, p_minutes * 60, v_xp_cost, p_local_date, p_expires_at
  )
  returning id into v_purchase_id;

  insert into public.xp_transactions (
    user_id, amount, transaction_type, source_type, source_id, idempotency_key, description, local_date
  )
  values (
    v_user_id,
    v_xp_cost,
    'spent',
    'media_exchange',
    v_purchase_id,
    'media:' || v_purchase_id::text,
    v_plat_label || ' time purchased: ' || p_minutes || ' min (-' || v_xp_cost || ' XP)',
    p_local_date
  );

  return jsonb_build_object(
    'purchase_id', v_purchase_id,
    'available_xp', v_prog.available_xp - v_xp_cost,
    'purchased_today', v_purchased_today + p_minutes
  );
end;
$$;

-- Update import_local_karm_data_tx to clamp daily_entertainment_limit strictly to 5-30
create or replace function public.import_local_karm_data_tx(
  p_payload jsonb,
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
  v_profile public.profiles%rowtype;
  v_m jsonb;
  v_tx jsonb;
  v_qdate text;
  v_claim jsonb;
  v_run_id uuid;
  v_imported_missions integer := 0;
  v_imported_tx integer := 0;
  v_imported_dates integer := 0;
  v_total_earned integer := 0;
  v_total_spent integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('karm.internal_rpc', 'true', true);

  select * into v_profile
  from public.profiles
  where id = v_user_id
  for update;

  if v_profile.local_import_completed_at is not null then
    raise exception 'Local data has already been imported into this account';
  end if;

  if p_payload ? 'settings' then
    update public.user_settings
    set daily_entertainment_limit = greatest(5, least(30, coalesce((p_payload -> 'settings' ->> 'dailyEntertainmentLimitMinutes')::integer, 30))),
        default_focus_minutes = greatest(5, least(180, coalesce((p_payload -> 'settings' ->> 'defaultFocusMinutes')::integer, 25))),
        donation_commitment = coalesce(p_payload -> 'settings' ->> 'donationCommitment', ''),
        sound_chime_enabled = coalesce((p_payload -> 'settings' ->> 'soundChimeEnabled')::boolean, true),
        timezone = coalesce(nullif(trim(p_timezone), ''), 'UTC')
    where user_id = v_user_id;

    if coalesce(p_payload -> 'settings' ->> 'userName', '') <> '' then
      update public.profiles
      set display_name = p_payload -> 'settings' ->> 'userName',
          timezone = coalesce(nullif(trim(p_timezone), ''), 'UTC')
      where id = v_user_id;
    end if;
  end if;

  for v_m in select * from jsonb_array_elements(coalesce(p_payload -> 'missions', '[]'::jsonb)) loop
    insert into public.missions (
      user_id, title, description, category, is_anchor, status, planned_date, duration_minutes, sort_order, xp_awarded, completed_at
    )
    values (
      v_user_id,
      coalesce(nullif(trim(v_m ->> 'title'), ''), 'Imported Mission'),
      coalesce(v_m ->> 'description', ''),
      case when (v_m ->> 'category') in ('Deep Work','Craft','Health','Learning','Life') then v_m ->> 'category' else 'Deep Work' end,
      coalesce((v_m ->> 'isAnchor')::boolean, false),
      case when (v_m ->> 'status') in ('pending','in_progress','completed') then v_m ->> 'status' else 'pending' end,
      (v_m ->> 'scheduledDate')::date,
      greatest(5, least(180, coalesce((v_m ->> 'focusMinutes')::integer, 25))),
      coalesce((v_m ->> 'order')::integer, 0),
      coalesce((v_m ->> 'xpAwarded')::boolean, false),
      case when coalesce(v_m ->> 'completedAt', '') <> '' then (v_m ->> 'completedAt')::timestamptz else null end
    );
    v_imported_missions := v_imported_missions + 1;
  end loop;

  for v_tx in select * from jsonb_array_elements(coalesce(p_payload -> 'xpTransactions', '[]'::jsonb)) loop
    insert into public.xp_transactions (
      user_id, amount, transaction_type, source_type, idempotency_key, description, local_date, created_at
    )
    values (
      v_user_id,
      greatest(1, coalesce((v_tx ->> 'amount')::integer, 50)),
      case when (v_tx ->> 'type') = 'spent' then 'spent' else 'earned' end,
      'local_import',
      'import:' || coalesce(v_tx ->> 'id', gen_random_uuid()::text),
      coalesce(v_tx ->> 'description', 'Imported XP transaction'),
      coalesce((v_tx ->> 'localDate')::date, p_today),
      coalesce((v_tx ->> 'timestamp')::timestamptz, now())
    )
    on conflict (user_id, idempotency_key) do nothing;
    v_imported_tx := v_imported_tx + 1;
  end loop;

  if jsonb_array_length(coalesce(p_payload -> 'qualifiedDates', '[]'::jsonb)) > 0 then
    select id into v_run_id from public.streak_runs where user_id = v_user_id and current_status = 'active';
    if v_run_id is null then
      insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
      values (v_user_id, p_today, 'active', 0, greatest(1, coalesce((p_payload ->> 'currentCycle')::integer, 1)))
      returning id into v_run_id;
    end if;

    for v_qdate in select jsonb_array_elements_text(p_payload -> 'qualifiedDates') loop
      insert into public.qualified_days (
        user_id, streak_run_id, qualification_date, anchors_completed, timezone
      )
      values (v_user_id, v_run_id, v_qdate::date, 1, coalesce(nullif(trim(p_timezone), ''), 'UTC'))
      on conflict (user_id, qualification_date) do nothing;
      v_imported_dates := v_imported_dates + 1;
    end loop;
  end if;

  if jsonb_array_length(coalesce(p_payload -> 'rewardClaimHistory', '[]'::jsonb)) > 0 then
    if v_run_id is null then
      insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
      values (v_user_id, p_today, 'broken', 0, 1)
      returning id into v_run_id;
    end if;

    for v_claim in select * from jsonb_array_elements(p_payload -> 'rewardClaimHistory') loop
      if coalesce((v_claim ->> 'streakDays')::integer, 0) in (7,14,21,30,45,60,75,100) then
        insert into public.reward_claims (
          user_id, streak_run_id, cycle_number, milestone_days, cycle_day_number, reward_title, claimed_at
        )
        values (
          v_user_id,
          v_run_id,
          greatest(1, coalesce((v_claim ->> 'cycle')::integer, 1)),
          (v_claim ->> 'streakDays')::integer,
          greatest(7, coalesce((v_claim ->> 'cycleDayNumber')::integer, (v_claim ->> 'streakDays')::integer)),
          coalesce(v_claim ->> 'title', public._reward_title_for_days((v_claim ->> 'streakDays')::integer)),
          coalesce((v_claim ->> 'claimedAt')::timestamptz, now())
        )
        on conflict (user_id, streak_run_id, cycle_number, milestone_days) do nothing;
      end if;
    end loop;
  end if;

  select
    coalesce(sum(amount) filter (where transaction_type = 'earned'), 0),
    coalesce(sum(amount) filter (where transaction_type = 'spent'), 0)
  into v_total_earned, v_total_spent
  from public.xp_transactions
  where user_id = v_user_id;

  update public.user_progression
  set lifetime_xp = v_total_earned,
      available_xp = greatest(0, v_total_earned - v_total_spent),
      longest_streak = greatest(longest_streak, coalesce((p_payload ->> 'longestStreak')::integer, 0))
  where user_id = v_user_id;

  update public.profiles
  set local_import_completed_at = now()
  where id = v_user_id;

  perform public.reconcile_consistency_tx(p_today, p_timezone, array[p_today]);

  return jsonb_build_object(
    'imported_missions', v_imported_missions,
    'imported_transactions', v_imported_tx,
    'imported_qualified_days', v_imported_dates
  );
end;
$$;

-- Table to audit and prevent duplicate JSON backup restores
create table if not exists public.data_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  backup_hash text not null,
  backup_version integer not null,
  restore_mode text not null check (restore_mode in ('merge', 'replace')),
  summary jsonb not null default '{}'::jsonb,
  imported_at timestamptz not null default now(),
  constraint uq_data_imports_user_hash unique (user_id, backup_hash)
);

alter table public.data_imports enable row level security;

drop policy if exists "data_imports_select_own" on public.data_imports;
create policy "data_imports_select_own" on public.data_imports
  for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.data_imports from anon;
grant select on public.data_imports to authenticated;

-- Duplicate-safe JSON Backup Restoration RPC (preserves XP transaction history)
create or replace function public.restore_karm_backup_tx(
  p_payload jsonb,
  p_backup_hash text,
  p_backup_version integer,
  p_mode text,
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
  v_m jsonb;
  v_tx jsonb;
  v_qdate text;
  v_claim jsonb;
  v_run_id uuid;
  v_imported_missions integer := 0;
  v_imported_tx integer := 0;
  v_imported_dates integer := 0;
  v_imported_claims integer := 0;
  v_total_earned integer := 0;
  v_total_spent integer := 0;
  v_tx_id text;
  v_tx_rel text;
  v_tx_row_id uuid;
  v_eff_tz text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_mode not in ('merge', 'replace') then
    raise exception 'Invalid restore mode';
  end if;

  if coalesce(trim(p_backup_hash), '') = '' then
    raise exception 'Missing backup fingerprint';
  end if;

  if p_backup_version not in (1, 2) then
    raise exception 'Unsupported backup version: %', p_backup_version;
  end if;

  if exists (
    select 1 from public.data_imports
    where user_id = v_user_id and backup_hash = p_backup_hash
  ) then
    raise exception 'This backup file has already been imported into your account.';
  end if;

  perform set_config('karm.internal_rpc', 'true', true);

  v_eff_tz := coalesce(nullif(trim(p_payload -> 'settings' ->> 'timezone'), ''), nullif(trim(p_timezone), ''), 'UTC');

  if p_mode = 'replace' then
    -- Explicit user-confirmed replacement of non-ledger workspace state; XP transactions are preserved.
    delete from public.focus_sessions where user_id = v_user_id;
    delete from public.missions where user_id = v_user_id;
    delete from public.qualified_days where user_id = v_user_id;
    delete from public.reward_claims where user_id = v_user_id;
    delete from public.accountability_protocols where user_id = v_user_id;
    delete from public.streak_runs where user_id = v_user_id;
  end if;

  if (p_payload ? 'settings') and (p_mode = 'replace') then
    update public.user_settings
    set daily_entertainment_limit = greatest(5, least(30, coalesce((p_payload -> 'settings' ->> 'dailyEntertainmentLimitMinutes')::integer, 30))),
        default_focus_minutes = greatest(5, least(180, coalesce((p_payload -> 'settings' ->> 'defaultFocusMinutes')::integer, 25))),
        donation_commitment = coalesce(p_payload -> 'settings' ->> 'donationCommitment', ''),
        sound_chime_enabled = coalesce((p_payload -> 'settings' ->> 'soundChimeEnabled')::boolean, true),
        timezone = v_eff_tz
    where user_id = v_user_id;

    if coalesce(p_payload -> 'settings' ->> 'userName', '') <> '' then
      update public.profiles
      set display_name = p_payload -> 'settings' ->> 'userName',
          timezone = v_eff_tz
      where id = v_user_id;
    end if;
  end if;

  for v_m in select * from jsonb_array_elements(coalesce(p_payload -> 'missions', '[]'::jsonb)) loop
    if not exists (
      select 1 from public.missions
      where user_id = v_user_id
        and title = coalesce(nullif(trim(v_m ->> 'title'), ''), 'Imported Mission')
        and planned_date = (v_m ->> 'scheduledDate')::date
    ) then
      insert into public.missions (
        user_id, title, description, category, is_anchor, status, planned_date, duration_minutes, sort_order, xp_awarded, completed_at
      )
      values (
        v_user_id,
        coalesce(nullif(trim(v_m ->> 'title'), ''), 'Imported Mission'),
        coalesce(v_m ->> 'description', ''),
        case when (v_m ->> 'category') in ('Deep Work','Craft','Health','Learning','Life') then v_m ->> 'category' else 'Deep Work' end,
        coalesce((v_m ->> 'isAnchor')::boolean, false),
        case when (v_m ->> 'status') in ('pending','in_progress','completed') then v_m ->> 'status' else 'pending' end,
        (v_m ->> 'scheduledDate')::date,
        greatest(5, least(180, coalesce((v_m ->> 'focusMinutes')::integer, 25))),
        coalesce((v_m ->> 'order')::integer, 0),
        coalesce((v_m ->> 'xpAwarded')::boolean, false),
        case when coalesce(v_m ->> 'completedAt', '') <> '' then (v_m ->> 'completedAt')::timestamptz else null end
      );
      v_imported_missions := v_imported_missions + 1;
    end if;
  end loop;

  -- Preserve XP ledger history cleanly and prevent duplicate credits across restores
  for v_tx in select * from jsonb_array_elements(coalesce(p_payload -> 'xpTransactions', '[]'::jsonb)) loop
    v_tx_id := coalesce(nullif(trim(v_tx ->> 'id'), ''), md5(v_tx::text));
    v_tx_rel := nullif(trim(coalesce(v_tx ->> 'relatedId', '')), '');

    if not exists (
      select 1 from public.xp_transactions
      where user_id = v_user_id
        and (
          id::text = v_tx_id
          or idempotency_key = 'backup:' || v_tx_id
          or idempotency_key = 'import:' || v_tx_id
          or (v_tx_rel is not null and source_id::text = v_tx_rel)
        )
    ) then
      insert into public.xp_transactions (
        user_id, amount, transaction_type, source_type, idempotency_key, description, local_date, created_at
      )
      values (
        v_user_id,
        greatest(1, coalesce((v_tx ->> 'amount')::integer, 50)),
        case when (v_tx ->> 'type') = 'spent' then 'spent' else 'earned' end,
        'local_import',
        'backup:' || v_tx_id,
        coalesce(v_tx ->> 'description', 'Restored XP transaction'),
        coalesce((v_tx ->> 'localDate')::date, p_today),
        coalesce((v_tx ->> 'timestamp')::timestamptz, now())
      )
      on conflict (user_id, idempotency_key) do nothing
      returning id into v_tx_row_id;

      if v_tx_row_id is not null then
        v_imported_tx := v_imported_tx + 1;
      end if;
    end if;
  end loop;

  if jsonb_array_length(coalesce(p_payload -> 'qualifiedDates', '[]'::jsonb)) > 0 then
    select id into v_run_id from public.streak_runs where user_id = v_user_id and current_status = 'active';
    if v_run_id is null then
      insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
      values (v_user_id, p_today, 'active', 0, greatest(1, coalesce((p_payload ->> 'currentCycle')::integer, 1)))
      returning id into v_run_id;
    end if;

    for v_qdate in select jsonb_array_elements_text(p_payload -> 'qualifiedDates') loop
      insert into public.qualified_days (
        user_id, streak_run_id, qualification_date, anchors_completed, timezone
      )
      values (v_user_id, v_run_id, v_qdate::date, 1, v_eff_tz)
      on conflict (user_id, qualification_date) do nothing;
      if found then
        v_imported_dates := v_imported_dates + 1;
      end if;
    end loop;
  end if;

  if jsonb_array_length(coalesce(p_payload -> 'rewardClaimHistory', '[]'::jsonb)) > 0 then
    if v_run_id is null then
      select id into v_run_id from public.streak_runs where user_id = v_user_id and current_status = 'active';
    end if;
    if v_run_id is null then
      insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
      values (v_user_id, p_today, 'broken', 0, 1)
      returning id into v_run_id;
    end if;

    for v_claim in select * from jsonb_array_elements(p_payload -> 'rewardClaimHistory') loop
      if coalesce((v_claim ->> 'streakDays')::integer, 0) in (7,14,21,30,45,60,75,100) then
        insert into public.reward_claims (
          user_id, streak_run_id, cycle_number, milestone_days, cycle_day_number, reward_title, claimed_at
        )
        values (
          v_user_id,
          v_run_id,
          greatest(1, coalesce((v_claim ->> 'cycle')::integer, 1)),
          (v_claim ->> 'streakDays')::integer,
          greatest(7, coalesce((v_claim ->> 'cycleDayNumber')::integer, (v_claim ->> 'streakDays')::integer)),
          coalesce(v_claim ->> 'title', public._reward_title_for_days((v_claim ->> 'streakDays')::integer)),
          coalesce((v_claim ->> 'claimedAt')::timestamptz, now())
        )
        on conflict (user_id, streak_run_id, cycle_number, milestone_days) do nothing;
        if found then
          v_imported_claims := v_imported_claims + 1;
        end if;
      end if;
    end loop;
  end if;

  select
    coalesce(sum(amount) filter (where transaction_type = 'earned'), 0),
    coalesce(sum(amount) filter (where transaction_type = 'spent'), 0)
  into v_total_earned, v_total_spent
  from public.xp_transactions
  where user_id = v_user_id;

  update public.user_progression
  set lifetime_xp = v_total_earned,
      available_xp = greatest(0, v_total_earned - v_total_spent),
      longest_streak = greatest(longest_streak, coalesce((p_payload ->> 'longestStreak')::integer, 0))
  where user_id = v_user_id;

  perform public.reconcile_consistency_tx(p_today, v_eff_tz, array[p_today]);

  insert into public.data_imports (
    user_id, backup_hash, backup_version, restore_mode, summary
  )
  values (
    v_user_id,
    p_backup_hash,
    p_backup_version,
    p_mode,
    jsonb_build_object(
      'missions', v_imported_missions,
      'transactions', v_imported_tx,
      'qualified_days', v_imported_dates,
      'reward_claims', v_imported_claims
    )
  );

  return jsonb_build_object(
    'imported_missions', v_imported_missions,
    'imported_transactions', v_imported_tx,
    'imported_qualified_days', v_imported_dates,
    'imported_reward_claims', v_imported_claims
  );
end;
$$;

revoke all on function public.restore_karm_backup_tx(jsonb, text, integer, text, date, text) from public;
revoke all on function public.restore_karm_backup_tx(jsonb, text, integer, text, date, text) from anon;
grant execute on function public.restore_karm_backup_tx(jsonb, text, integer, text, date, text) to authenticated;
