-- KARM Least-Privilege Role Grants — Migration 0004

-- Ensure anon has zero access to personal user tables and transactional RPCs
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;

-- Grant authenticated schema usage and exact least-privilege table access
grant usage on schema public to authenticated;

grant select, update on public.profiles to authenticated;
grant select on public.user_progression to authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant select, insert, update, delete on public.missions to authenticated;
grant select on public.xp_transactions to authenticated;
grant select on public.streak_runs to authenticated;
grant select on public.qualified_days to authenticated;
grant select on public.reward_claims to authenticated;
grant select on public.accountability_protocols to authenticated;
grant select on public.accountability_obligations to authenticated;
grant select on public.media_purchases to authenticated;
grant select, insert, update, delete on public.media_sessions to authenticated;
grant select, insert, update, delete on public.focus_sessions to authenticated;

-- Grant execute on client-facing RPCs to authenticated users only
grant execute on function public.reconcile_consistency_tx(date, text, date[]) to authenticated;
grant execute on function public.complete_mission_tx(uuid, date, text) to authenticated;
grant execute on function public.reopen_mission_tx(uuid, date, text) to authenticated;
grant execute on function public.claim_reward_milestone_tx(integer, date) to authenticated;
grant execute on function public.advance_reward_cycle_tx(date) to authenticated;
grant execute on function public.update_accountability_obligation_tx(uuid, text, text, text) to authenticated;
grant execute on function public.redeem_media_time_tx(text, integer, date, timestamptz) to authenticated;
grant execute on function public.reconcile_media_wallet_tx(date) to authenticated;
grant execute on function public.control_media_session_tx(text, text, date) to authenticated;
grant execute on function public.import_local_karm_data_tx(jsonb, date, text) to authenticated;
