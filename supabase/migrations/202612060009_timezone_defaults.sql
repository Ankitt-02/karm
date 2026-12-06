-- KARM Migration 0009: Respect user signup timezone metadata & set India (Asia/Kolkata) default fallback

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_tz text;
begin
  v_display_name := coalesce(new.raw_user_meta_data ->> 'display_name', '');
  v_tz := nullif(trim(coalesce(new.raw_user_meta_data ->> 'timezone', '')), '');
  if v_tz = 'Asia/Calcutta' then
    v_tz := 'Asia/Kolkata';
  end if;
  v_tz := coalesce(v_tz, 'Asia/Kolkata');

  insert into public.profiles (id, display_name, email, timezone)
  values (new.id, v_display_name, coalesce(new.email, ''), v_tz)
  on conflict (id) do nothing;

  insert into public.user_progression (user_id, lifetime_xp, available_xp, xp_debt, longest_streak)
  values (new.id, 0, 0, 0, 0)
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id, daily_entertainment_limit, default_focus_minutes, donation_commitment, timezone)
  values (new.id, 30, 25, '', v_tz)
  on conflict (user_id) do nothing;

  insert into public.user_shields (user_id, shield_count)
  values (new.id, 0)
  on conflict (user_id) do nothing;

  return new;
end;
$$;
