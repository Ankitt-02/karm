import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function readEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  const result: Record<string, string> = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    result[key] = val;
  }
  return result;
}

const envLocal = readEnvLocal();
export const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL || envLocal.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  envLocal.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';
const MGMT_TOKEN = process.env.KARM_TEST_MGMT_TOKEN || '';

const PROJECT_REF = (() => {
  try {
    return new URL(SUPABASE_URL).hostname.split('.')[0];
  } catch {
    return '';
  }
})();

export function hasE2EAdminSupport(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && PROJECT_REF && MGMT_TOKEN);
}

export async function runMgmtSql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  if (!MGMT_TOKEN || !PROJECT_REF) {
    throw new Error('KARM_TEST_MGMT_TOKEN and VITE_SUPABASE_URL are required for E2E SQL setup.');
  }
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${MGMT_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
    }
  );
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase SQL error (${res.status}): ${text}`);
  }
  return text ? (JSON.parse(text) as T[]) : [];
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

export async function createConfirmedTestUser(email: string, password: string): Promise<string> {
  const rows = await runMgmtSql<{ id: string }>(`
    WITH new_user AS (
      INSERT INTO auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        recovery_token,
        email_change_token_new,
        email_change,
        is_sso_user
      )
      VALUES (
        '00000000-0000-0000-0000-000000000000',
        gen_random_uuid(),
        'authenticated',
        'authenticated',
        ${sqlLiteral(email)},
        extensions.crypt(${sqlLiteral(password)}, extensions.gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('display_name', ${sqlLiteral(email.split('@')[0])}),
        now(),
        now(),
        '',
        '',
        '',
        '',
        false
      )
      RETURNING id, email
    ),
    new_identity AS (
      INSERT INTO auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
      )
      SELECT
        gen_random_uuid(),
        id,
        jsonb_build_object('sub', id::text, 'email', email),
        'email',
        id::text,
        now(),
        now(),
        now()
      FROM new_user
    )
    SELECT id FROM new_user;
  `);

  const userId = rows[0]?.id;
  if (!userId) {
    throw new Error(`Failed to provision SQL test user for ${email}`);
  }
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  await runMgmtSql(`
    UPDATE public.profiles SET timezone = ${sqlLiteral(localTz)} WHERE id = ${sqlLiteral(userId)}::uuid;
    UPDATE public.user_settings SET timezone = ${sqlLiteral(localTz)} WHERE user_id = ${sqlLiteral(userId)}::uuid;
  `);
  return userId;
}

export async function deleteTestUserById(userId: string): Promise<void> {
  if (!userId || !MGMT_TOKEN) return;
  await runMgmtSql(`DELETE FROM auth.users WHERE id = ${sqlLiteral(userId)}::uuid;`);
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysLocal(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(y, m - 1, d + delta, 12, 0, 0, 0);
  return formatLocalDateKey(next);
}

/**
 * Seeds consecutive qualified days in the database ending at `endDateKey`
 * (used for deterministic 7d/100d reward milestone & streak-break E2E scenarios).
 */
export async function seedStreakRunAndQualifiedDays(opts: {
  userId: string;
  endDateKey: string;
  consecutiveDays: number;
  currentCycle?: number;
  xpAmount?: number;
}): Promise<string> {
  const startDateKey = addDaysLocal(opts.endDateKey, -(opts.consecutiveDays - 1));
  const cycle = opts.currentCycle ?? 1;

  const rows = await runMgmtSql<{ id: string }>(`
    DELETE FROM public.missions WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;
    DELETE FROM public.qualified_days WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;
    DELETE FROM public.reward_claims WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;
    DELETE FROM public.accountability_protocols WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;
    DELETE FROM public.streak_runs WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;

    WITH inserted_run AS (
      INSERT INTO public.streak_runs (
        user_id, started_at, current_status, longest_day, current_cycle
      )
      VALUES (
        ${sqlLiteral(opts.userId)}::uuid,
        ${sqlLiteral(startDateKey)}::date,
        'active',
        ${opts.consecutiveDays},
        ${cycle}
      )
      RETURNING id
    ),
    day_series AS (
      SELECT gs::date AS q_date
      FROM generate_series(
        ${sqlLiteral(startDateKey)}::date,
        ${sqlLiteral(opts.endDateKey)}::date,
        interval '1 day'
      ) AS gs
    )
    INSERT INTO public.qualified_days (
      user_id, streak_run_id, qualification_date, anchors_completed, timezone
    )
    SELECT
      ${sqlLiteral(opts.userId)}::uuid,
      inserted_run.id,
      day_series.q_date,
      1,
      'UTC'
    FROM inserted_run, day_series;

    UPDATE public.user_progression
    SET longest_streak = GREATEST(longest_streak, ${opts.consecutiveDays})
      ${
        typeof opts.xpAmount === 'number'
          ? `, lifetime_xp = ${opts.xpAmount}, available_xp = ${opts.xpAmount}`
          : ''
      }
    WHERE user_id = ${sqlLiteral(opts.userId)}::uuid;

    SELECT id FROM public.streak_runs
    WHERE user_id = ${sqlLiteral(opts.userId)}::uuid
      AND current_status = 'active'
    LIMIT 1;
  `);

  return rows[0]?.id ?? '';
}

export async function getUserRestClient(email: string, password: string) {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message}`);
  }
  return { client, user: data.user };
}
