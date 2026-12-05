-- KARM Audit Fix — Migration 0006
-- Reopening a mission completed today on a run that started today should not trigger a broken streak / accountability protocol.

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

  insert into public.user_progression (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  v_dates_to_check := coalesce(p_evaluate_dates, array[p_today]);

  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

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
          user_id, streak_run_id, qualification_date, anchors_completed, timezone
        )
        values (v_user_id, v_hist_run_id, v_eval_date, v_anchors_done, coalesce(nullif(trim(p_timezone), ''), 'UTC'))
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

  select * into v_active_run
  from public.streak_runs
  where user_id = v_user_id and current_status = 'active'
  for update;

  if v_active_run.id is not null and v_current_streak = 0 then
    if v_active_run.started_at >= p_today then
      delete from public.streak_runs where id = v_active_run.id;
    else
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
    'longest_streak', (select longest_streak from public.user_progression where user_id = v_user_id)
  );
end;
$$;
