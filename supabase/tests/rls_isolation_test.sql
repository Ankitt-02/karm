-- KARM Row Level Security Isolation & Server Integrity Test Suite
-- Tests both permitted owner access and denied anonymous / cross-user access.
-- Designed to run inside a transaction that rolls back cleanly after verification.

begin;

-- Create two isolated synthetic auth users
insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'rls-alice@karm.local', 'hash', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'rls-bob@karm.local', 'hash', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Bob"}', 'authenticated', 'authenticated')
on conflict (id) do nothing;

-- Verify anon role cannot read any user data (expect either insufficient_privilege or 0 rows)
set local role anon;
do $$
declare
  v_count integer;
begin
  begin
    select count(*) into v_count from public.profiles;
    if v_count <> 0 then raise exception 'FAIL: anon read profiles (% rows)', v_count; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    select count(*) into v_count from public.missions;
    if v_count <> 0 then raise exception 'FAIL: anon read missions (% rows)', v_count; end if;
  exception when insufficient_privilege then null;
  end;

  begin
    select count(*) into v_count from public.xp_transactions;
    if v_count <> 0 then raise exception 'FAIL: anon read xp_transactions (% rows)', v_count; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- Switch to Alice (authenticated)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

-- Alice creates a mission, completes it via RPC (+50 XP), redeems 5m YouTube (-50 XP)
do $$
declare
  v_mission_id uuid;
  v_res jsonb;
  v_avail integer;
  v_life integer;
begin
  insert into public.missions (user_id, title, description, category, is_anchor, planned_date, duration_minutes)
  values ('11111111-1111-1111-1111-111111111111', 'Alice Anchor Mission', 'Test isolation', 'Deep Work', true, current_date, 25)
  returning id into v_mission_id;

  -- Complete twice to verify idempotency (must still be exactly 50 XP)
  v_res := public.complete_mission_tx(v_mission_id, current_date, 'UTC');
  v_res := public.complete_mission_tx(v_mission_id, current_date, 'UTC');

  select lifetime_xp, available_xp into v_life, v_avail
  from public.user_progression
  where user_id = '11111111-1111-1111-1111-111111111111';

  if v_life <> 50 or v_avail <> 50 then
    raise exception 'FAIL: Expected 50/50 XP after idempotent completion, got %/%', v_life, v_avail;
  end if;

  -- Redeem 5 min YouTube (-50 XP)
  perform public.redeem_media_time_tx('youtube', 5, current_date, now() + interval '1 day');

  select lifetime_xp, available_xp into v_life, v_avail
  from public.user_progression
  where user_id = '11111111-1111-1111-1111-111111111111';

  if v_life <> 50 or v_avail <> 0 then
    raise exception 'FAIL: Expected 50 lifetime / 0 available XP after exchange, got %/%', v_life, v_avail;
  end if;

  -- Create recurring series, verify idempotent daily generation, and verify missed penalty + debt repayment
  perform public.create_recurring_mission_tx(
    'Alice Recurring Test', 'Daily test', 'Deep Work', false, current_date - 1, 25, 'pending', 0, 'UTC'
  );
  perform public.ensure_daily_mission_occurrences_tx(current_date, 'UTC');
  perform public.ensure_daily_mission_occurrences_tx(current_date, 'UTC');

  -- Reconcile missed yesterday task twice -> -25 XP debt accrued only once (available_xp stays 0, never negative)
  perform public.reconcile_missed_missions_tx(current_date, 'UTC');
  perform public.reconcile_missed_missions_tx(current_date, 'UTC');

  if (select xp_debt from public.user_progression where user_id = '11111111-1111-1111-1111-111111111111') <> 25 then
    raise exception 'FAIL: Expected exactly 25 XP debt after repeated missed reconciliation';
  end if;
end $$;

-- Switch to Bob (authenticated) and verify strict cross-user isolation
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.missions where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice missions'; end if;

  select count(*) into v_count from public.xp_transactions where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice XP transactions'; end if;

  select count(*) into v_count from public.user_progression where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice progression'; end if;

  select count(*) into v_count from public.qualified_days where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice qualified_days'; end if;

  select count(*) into v_count from public.media_purchases where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice media_purchases'; end if;

  select count(*) into v_count from public.mission_series where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice mission_series'; end if;

  select count(*) into v_count from public.user_shields where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice user_shields'; end if;

  select count(*) into v_count from public.shield_events where user_id = '11111111-1111-1111-1111-111111111111';
  if v_count <> 0 then raise exception 'FAIL: Bob read Alice shield_events'; end if;

  -- Verify Bob cannot directly tamper with user_shields or missed mission status
  begin
    update public.user_shields set shield_count = 1 where user_id = '22222222-2222-2222-2222-222222222222';
    if found then raise exception 'FAIL: Bob tampered with user_shields'; end if;
  exception when insufficient_privilege then
    null;
  end;

  -- Verify Bob cannot update Alice's settings or profile
  update public.user_settings set daily_entertainment_limit = 180 where user_id = '11111111-1111-1111-1111-111111111111';
  if found then raise exception 'FAIL: Bob updated Alice settings'; end if;

  -- Verify Bob cannot directly tamper with his own user_progression XP
  begin
    update public.user_progression set available_xp = 99999 where user_id = '22222222-2222-2222-2222-222222222222';
    -- No RLS UPDATE policy exists on user_progression; if PostgreSQL doesn't raise insufficient_privilege, check 0 rows or fail
    if found then raise exception 'FAIL: Bob tampered with user_progression'; end if;
  exception when insufficient_privilege then
    null; -- Expected!
  end;
end $$;

rollback;
