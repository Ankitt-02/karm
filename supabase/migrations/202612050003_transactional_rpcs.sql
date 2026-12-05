-- KARM Transactional Server-Side RPCs — Migration 0003
-- Enforces server-truth XP, consistency streaks, accountability, rewards, and media exchange.

-- Helper: compute consecutive streak length for a user up to a given anchor date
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
  v_count integer := 0;
begin
  loop
    exit when not exists (
      select 1
      from public.qualified_days qd
      where qd.user_id = p_user_id
        and qd.qualification_date = v_cursor
    );
    v_count := v_count + 1;
    v_cursor := v_cursor - 1;
  end loop;
  return v_count;
end;
$$;

-- Helper: map fixed milestone day -> reward title
create or replace function public._reward_title_for_days(p_days integer)
returns text
language sql
immutable
as $$
  select case p_days
    when 7 then 'Pav bhaji'
    when 14 then 'Watch a movie'
    when 21 then 'Pav bhaji + movie'
    when 30 then 'Cake'
    when 45 then 'Favourite café outing'
    when 60 then 'Buy something I''ve wanted'
    when 75 then 'Personal day out'
    when 100 then 'ALL previous treats together'
    else null
  end;
$$;

-- 1. Consistency & Accountability Reconciliation RPC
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
  v_latest_qual_date date;
  v_broken_len integer;
  v_protocol_id uuid;
  v_donation_commit text;
  v_current_streak integer := 0;
  v_streak_end date;
  v_run_start date;
  v_longest_ever integer := 0;
  v_dates_to_check date[];
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Ensure progression row exists
  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  v_dates_to_check := coalesce(p_evaluate_dates, array[p_today]);

  -- Step A: Lock active streak run if one exists
  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  -- Step B: Re-evaluate anchor qualification for requested local dates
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
        if v_active_run.id is null then
          insert into public.streak_runs (user_id, started_at, current_status, longest_day, current_cycle)
          values (v_user_id, v_eval_date, 'active', 1, 1)
          returning * into v_active_run;
        end if;

        insert into public.qualified_days (
          user_id, streak_run_id, qualification_date, anchors_completed, timezone
        )
        values (v_user_id, v_active_run.id, v_eval_date, v_anchors_done, coalesce(nullif(trim(p_timezone), ''), 'UTC'))
        on conflict (user_id, qualification_date) do update
          set anchors_completed = excluded.anchors_completed;
      else
        update public.qualified_days
        set anchors_completed = v_anchors_done
        where user_id = v_user_id and qualification_date = v_eval_date;
      end if;
    else
      delete from public.qualified_days
      where user_id = v_user_id and qualification_date = v_eval_date;
    end if;
  end loop;

  -- Step C: Check if current active streak broke (neither today nor yesterday qualified)
  if exists (select 1 from public.qualified_days where user_id = v_user_id and qualification_date = p_today) then
    v_streak_end := p_today;
  elsif exists (select 1 from public.qualified_days where user_id = v_user_id and qualification_date = p_today - 1) then
    v_streak_end := p_today - 1;
  else
    v_streak_end := null;
  end if;

  if v_streak_end is not null then
    v_current_streak := public._compute_consecutive_run_length(v_user_id, v_streak_end);
  else
    v_current_streak := 0;
  end if;

  -- Re-fetch active run
  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  if v_active_run.id is not null and v_current_streak = 0 then
    -- Active run broke! Record single accountability protocol if longest_day >= 1
    select max(qualification_date) into v_latest_qual_date
    from public.qualified_days
    where streak_run_id = v_active_run.id;

    v_broken_len := greatest(v_active_run.longest_day, 0);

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
  elsif v_current_streak > 0 then
    v_run_start := v_streak_end - (v_current_streak - 1);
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

    -- Attach qualified days in this active window to the active run
    update public.qualified_days
    set streak_run_id = v_active_run.id
    where user_id = v_user_id
      and qualification_date between v_run_start and v_streak_end;
  end if;

  -- Preserve longest-ever streak in user_progression
  select coalesce(max(longest_day), 0) into v_longest_ever
  from public.streak_runs
  where user_id = v_user_id;

  update public.user_progression
  set longest_streak = greatest(longest_streak, v_longest_ever, v_current_streak)
  where user_id = v_user_id;

  return jsonb_build_object(
    'current_streak', v_current_streak,
    'longest_streak', (select longest_streak from public.user_progression where user_id = v_user_id)
  );
end;
$$;

-- 2. Atomic Mission Completion (+50 XP, Idempotent, Evaluates Consistency)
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
      update public.user_progression
      set lifetime_xp = lifetime_xp + 50,
          available_xp = available_xp + 50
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
    'consistency', v_consistency
  );
end;
$$;

-- 3. Claim Fixed Reward Milestone (No XP awarded, 1 claim per milestone per cycle per streak_run)
create or replace function public.claim_reward_milestone_tx(
  p_milestone_days integer,
  p_today date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_run public.streak_runs%rowtype;
  v_current_streak integer;
  v_cycle_streak integer;
  v_title text;
  v_cycle_day integer;
  v_claim_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_title := public._reward_title_for_days(p_milestone_days);
  if v_title is null then
    raise exception 'Invalid milestone day threshold';
  end if;

  perform public.reconcile_consistency_tx(p_today, 'UTC', array[p_today]);

  select * into v_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  if not found then
    raise exception 'No active streak run found';
  end if;

  v_current_streak := v_run.longest_day;
  v_cycle_streak := greatest(0, v_current_streak - ((v_run.current_cycle - 1) * 100));

  if v_cycle_streak < p_milestone_days then
    raise exception 'Milestone threshold not yet reached in current cycle';
  end if;

  v_cycle_day := ((v_run.current_cycle - 1) * 100) + p_milestone_days;

  insert into public.reward_claims (
    user_id, streak_run_id, cycle_number, milestone_days, cycle_day_number, reward_title
  )
  values (
    v_user_id, v_run.id, v_run.current_cycle, p_milestone_days, v_cycle_day, v_title
  )
  returning id into v_claim_id;

  return jsonb_build_object(
    'claim_id', v_claim_id,
    'cycle_number', v_run.current_cycle,
    'cycle_day_number', v_cycle_day,
    'reward_title', v_title
  );
end;
$$;

-- 4. Advance into Next 100-Day Reward Cycle (preserving overall streak)
create or replace function public.advance_reward_cycle_tx(p_today date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_run public.streak_runs%rowtype;
  v_cycle_streak integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform public.reconcile_consistency_tx(p_today, 'UTC', array[p_today]);

  select * into v_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  if not found then
    raise exception 'No active streak run';
  end if;

  v_cycle_streak := greatest(0, v_run.longest_day - ((v_run.current_cycle - 1) * 100));
  if v_cycle_streak < 100 and not exists (
    select 1 from public.reward_claims
    where user_id = v_user_id
      and streak_run_id = v_run.id
      and cycle_number = v_run.current_cycle
      and milestone_days = 100
  ) then
    raise exception 'Complete 100 days in the current cycle before advancing';
  end if;

  update public.streak_runs
  set current_cycle = current_cycle + 1
  where id = v_run.id
  returning * into v_run;

  return jsonb_build_object('current_cycle', v_run.current_cycle);
end;
$$;

-- 5. Accountability Obligation Update (Manual confirmation & donation commitment)
create or replace function public.update_accountability_obligation_tx(
  p_protocol_id uuid,
  p_obligation_type text,
  p_action text,
  p_donation_amount text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_protocol public.accountability_protocols%rowtype;
  v_ob public.accountability_obligations%rowtype;
  v_all_done boolean;
  v_trimmed_amount text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_protocol
  from public.accountability_protocols
  where id = p_protocol_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Accountability protocol not found';
  end if;

  select * into v_ob
  from public.accountability_obligations
  where protocol_id = p_protocol_id and obligation_type = p_obligation_type
  for update;

  if not found then
    raise exception 'Obligation not found';
  end if;

  if p_action = 'set_donation_amount' and p_obligation_type = 'donation' then
    v_trimmed_amount := trim(coalesce(p_donation_amount, ''));
    if v_trimmed_amount = '' then
      raise exception 'Donation amount cannot be empty';
    end if;
    update public.accountability_obligations
    set donation_amount = v_trimmed_amount
    where id = v_ob.id;

    update public.user_settings
    set donation_commitment = v_trimmed_amount
    where user_id = v_user_id;
  elsif p_action = 'toggle' then
    if p_obligation_type = 'donation' and trim(v_ob.donation_amount) = '' then
      raise exception 'Specify a charitable donation amount before confirming';
    end if;

    if v_ob.status = 'completed' then
      update public.accountability_obligations
      set status = 'pending',
          completed_value = 0,
          completed_at = null
      where id = v_ob.id;
    else
      update public.accountability_obligations
      set status = 'completed',
          completed_value = target_value,
          completed_at = now()
      where id = v_ob.id;
    end if;
  else
    raise exception 'Unsupported obligation action';
  end if;

  select not exists (
    select 1 from public.accountability_obligations
    where protocol_id = p_protocol_id and status <> 'completed'
  ) into v_all_done;

  if v_all_done then
    update public.accountability_protocols
    set status = 'resolved',
        resolved_at = now()
    where id = p_protocol_id;
  else
    update public.accountability_protocols
    set status = 'pending',
        resolved_at = null
    where id = p_protocol_id;
  end if;

  return jsonb_build_object('protocol_resolved', v_all_done);
end;
$$;

-- 6. Atomic Media Redemption (50 XP = 5 min; 30 min daily cap)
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
  v_daily_limit := coalesce(v_daily_limit, 30);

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

-- 7. Reconcile Media Wallet (Midnight expiration & active session elapsed deduction)
create or replace function public.reconcile_media_wallet_tx(
  p_local_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_sess public.media_sessions%rowtype;
  v_elapsed_delta integer;
  v_rem_to_deduct integer;
  v_pur record;
  v_deducted integer;
  v_total_deducted integer := 0;
  v_yt_rem integer;
  v_ig_rem integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  -- Step 1: Flush elapsed seconds for any currently running session
  select * into v_sess
  from public.media_sessions
  where user_id = v_user_id and status = 'running'
  order by started_at desc
  limit 1
  for update;

  if found and v_sess.last_resumed_at is not null then
    v_elapsed_delta := greatest(0, floor(extract(epoch from (now() - v_sess.last_resumed_at)))::integer);
    if v_elapsed_delta > 0 then
      v_rem_to_deduct := v_elapsed_delta;
      for v_pur in
        select id, seconds_remaining
        from public.media_purchases
        where user_id = v_user_id
          and platform = v_sess.platform
          and local_date = v_sess.local_date
          and seconds_remaining > 0
        order by purchased_at asc
        for update
      loop
        exit when v_rem_to_deduct <= 0;
        v_deducted := least(v_pur.seconds_remaining, v_rem_to_deduct);
        update public.media_purchases
        set seconds_remaining = seconds_remaining - v_deducted
        where id = v_pur.id;
        v_rem_to_deduct := v_rem_to_deduct - v_deducted;
        v_total_deducted := v_total_deducted + v_deducted;
      end loop;

      update public.media_sessions
      set elapsed_seconds = elapsed_seconds + v_total_deducted,
          last_resumed_at = v_sess.last_resumed_at + make_interval(secs => v_elapsed_delta)
      where id = v_sess.id;
    end if;

    -- Check if platform balance hit 0 or crossed local midnight
    select coalesce(sum(seconds_remaining), 0) into v_yt_rem
    from public.media_purchases
    where user_id = v_user_id and platform = v_sess.platform and local_date = v_sess.local_date;

    if v_yt_rem <= 0 or v_sess.local_date < p_local_date then
      update public.media_sessions
      set status = case when v_sess.local_date < p_local_date then 'expired' else 'ended' end,
          ended_at = now(),
          last_resumed_at = null
      where id = v_sess.id;
    end if;
  end if;

  -- Step 2: Expire any remaining seconds from prior calendar dates (local midnight expiry)
  update public.media_purchases
  set expired_seconds = expired_seconds + seconds_remaining,
      seconds_remaining = 0
  where user_id = v_user_id
    and local_date < p_local_date
    and seconds_remaining > 0;

  update public.media_sessions
  set status = 'expired',
      ended_at = coalesce(ended_at, now()),
      last_resumed_at = null
  where user_id = v_user_id
    and local_date < p_local_date
    and status in ('running', 'paused');

  select
    coalesce(sum(seconds_remaining) filter (where platform = 'youtube' and local_date = p_local_date), 0),
    coalesce(sum(seconds_remaining) filter (where platform = 'instagram' and local_date = p_local_date), 0)
  into v_yt_rem, v_ig_rem
  from public.media_purchases
  where user_id = v_user_id;

  return jsonb_build_object(
    'youtube_seconds', v_yt_rem,
    'instagram_seconds', v_ig_rem
  );
end;
$$;

-- 8. Control Media Session (start / pause / resume / stop)
create or replace function public.control_media_session_tx(
  p_action text,
  p_platform text,
  p_local_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_sess public.media_sessions%rowtype;
  v_avail integer;
  v_pur_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  perform public.reconcile_media_wallet_tx(p_local_date);

  if p_action = 'start' then
    if p_platform not in ('youtube', 'instagram') then
      raise exception 'Invalid platform';
    end if;

    -- Stop any existing active/paused session first
    update public.media_sessions
    set status = 'ended',
        ended_at = now(),
        last_resumed_at = null
    where user_id = v_user_id and status in ('running', 'paused');

    select coalesce(sum(seconds_remaining), 0), (array_agg(id order by purchased_at asc))[1]
    into v_avail, v_pur_id
    from public.media_purchases
    where user_id = v_user_id
      and platform = p_platform
      and local_date = p_local_date
      and seconds_remaining > 0;

    if v_avail <= 0 then
      raise exception 'No earned balance remaining for %', p_platform;
    end if;

    insert into public.media_sessions (
      user_id, platform, purchase_id, started_at, last_resumed_at, local_date, status
    )
    values (
      v_user_id, p_platform, v_pur_id, now(), now(), p_local_date, 'running'
    )
    returning * into v_sess;

  elsif p_action = 'pause' then
    update public.media_sessions
    set status = 'paused',
        paused_at = now(),
        last_resumed_at = null
    where user_id = v_user_id and status = 'running'
    returning * into v_sess;

  elsif p_action = 'resume' then
    select * into v_sess
    from public.media_sessions
    where user_id = v_user_id and status = 'paused'
    order by started_at desc
    limit 1
    for update;

    if found then
      select coalesce(sum(seconds_remaining), 0) into v_avail
      from public.media_purchases
      where user_id = v_user_id and platform = v_sess.platform and local_date = p_local_date;

      if v_avail > 0 then
        update public.media_sessions
        set status = 'running',
            last_resumed_at = now(),
            paused_at = null
        where id = v_sess.id
        returning * into v_sess;
      end if;
    end if;

  elsif p_action = 'stop' then
    update public.media_sessions
    set status = 'ended',
        ended_at = now(),
        last_resumed_at = null
    where user_id = v_user_id and status in ('running', 'paused')
    returning * into v_sess;
  else
    raise exception 'Invalid media session action';
  end if;

  return jsonb_build_object(
    'session_id', v_sess.id,
    'status', v_sess.status,
    'platform', v_sess.platform,
    'elapsed_seconds', coalesce(v_sess.elapsed_seconds, 0)
  );
end;
$$;

-- 9. One-Time Idempotent LocalStorage Import RPC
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

  -- Import user settings if provided
  if p_payload ? 'settings' then
    update public.user_settings
    set daily_entertainment_limit = greatest(5, least(180, coalesce((p_payload -> 'settings' ->> 'dailyEntertainmentLimitMinutes')::integer, 30))),
        default_focus_minutes = greatest(5, least(180, coalesce((p_payload -> 'settings' ->> 'defaultFocusMinutes')::integer, 25))),
        donation_commitment = coalesce(p_payload -> 'settings' ->> 'donationCommitment', ''),
        timezone = coalesce(nullif(trim(p_timezone), ''), 'UTC')
    where user_id = v_user_id;

    if coalesce(p_payload -> 'settings' ->> 'userName', '') <> '' then
      update public.profiles
      set display_name = p_payload -> 'settings' ->> 'userName',
          timezone = coalesce(nullif(trim(p_timezone), ''), 'UTC')
      where id = v_user_id;
    end if;
  end if;

  -- Import missions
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

  -- Import XP transactions (deduped by idempotency_key)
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

  -- Import qualified dates into an active/historical streak_run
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

  -- Import reward claim archive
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

  -- Reconcile progression XP deterministically from authoritative ledger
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

-- 10. Atomic Reopen Mission (preserves xp_awarded = true, re-evaluates consistency)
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

  select * into v_mission
  from public.missions
  where id = p_mission_id and user_id = v_user_id
  for update;

  if not found then
    raise exception 'Mission not found or access denied';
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
