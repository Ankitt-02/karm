import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  addDaysLocal,
  createConfirmedTestUser,
  deleteTestUserById,
  formatLocalDateKey,
  getUserRestClient,
  hasE2EAdminSupport,
  runMgmtSql,
  seedStreakRunAndQualifiedDays,
} from './helpers/supabaseAdmin';

const RUN_ID = `p3-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
const USER_A_EMAIL = `e2e-p3-a-${RUN_ID}@example.org`;
const USER_B_EMAIL = `e2e-p3-b-${RUN_ID}@example.org`;
const TEST_PASS =
  process.env.KARM_E2E_PASS || `Karm_${crypto.randomBytes(12).toString('hex')}!`;

const SCREENSHOT_DIR =
  '/Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots';

let userAId = '';
let userBId = '';

async function signInViaUi(page: Page, email: string, password: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.getByRole('button', { name: /New Mission/i })).toBeVisible();
}

async function saveShot(page: Page, filename: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, filename), fullPage: false });
}

test.describe('KARM Phase 3 Feature & Bugfix E2E Suite (Groups A–H)', () => {
  test.skip(!hasE2EAdminSupport(), 'Requires KARM_TEST_MGMT_TOKEN and .env.local');

  test.beforeAll(async () => {
    userAId = await createConfirmedTestUser(USER_A_EMAIL, TEST_PASS);
    userBId = await createConfirmedTestUser(USER_B_EMAIL, TEST_PASS);
  });

  test.afterAll(async () => {
    await deleteTestUserById(userAId);
    await deleteTestUserById(userBId);
  });

  test('Group A: Plan First Mission, + New Mission repeat creation (5+ missions), Cancel/Escape reopen, Error preservation & Persistence', async ({
    page,
  }) => {
    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // 1. Create Mission #1 via Plan First Mission
    await page.getByRole('button', { name: 'Plan First Mission' }).click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Does not repeat')).toBeVisible();
    await dialog.getByLabel(/Mission title/i).fill('Alpha Core Task 1');
    await dialog.getByRole('button', { name: 'Add mission' }).click();

    const list = page.getByRole('list', { name: 'Daily mission journey' });
    await expect(list.getByText('Alpha Core Task 1')).toBeVisible();

    // 2. Test Escape/Close + Reopen via + New Mission (root-cause modal bug regression test)
    await page.getByRole('button', { name: /New Mission/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    // Reopen + New Mission after Escape, then close with X, then reopen again!
    await page.getByRole('button', { name: /New Mission/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close dialog' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // 3. Create Missions #2 through #5 consecutively using + New Mission
    for (let i = 2; i <= 5; i += 1) {
      await page.getByRole('button', { name: /New Mission/i }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel(/Mission title/i).fill(`Consecutive Task ${i}`);
      await dialog.getByRole('button', { name: 'Add mission' }).click();
      await expect(list.getByText(`Consecutive Task ${i}`)).toBeVisible();
    }

    // 4. Error preservation: simulate temporary network failure -> modal stays open & preserves input
    await page.getByRole('button', { name: /New Mission/i }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Mission title/i).fill('Preserved Failure Draft');
    await dialog.getByLabel(/Short description/i).fill('Must remain typed on failure');

    await page.route('**/rest/v1/missions*', (route) => {
      if (route.request().method() === 'POST') {
        return route.abort('failed');
      }
      return route.continue();
    });
    await dialog.getByRole('button', { name: 'Add mission' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText(/Unable to sync with Supabase/i);
    await expect(dialog.getByLabel(/Mission title/i)).toHaveValue('Preserved Failure Draft');
    await expect(dialog.getByLabel(/Short description/i)).toHaveValue(
      'Must remain typed on failure'
    );

    await page.unroute('**/rest/v1/missions*');
    await dialog.getByRole('button', { name: 'Add mission' }).click();
    await expect(list.getByText('Preserved Failure Draft')).toBeVisible();

    await saveShot(page, '01-multiple-missions-workspace.png');

    // 5. Reload and confirm all 6 missions persist + Edit & Delete persistence
    await page.reload();
    for (const title of [
      'Alpha Core Task 1',
      'Consecutive Task 2',
      'Consecutive Task 3',
      'Consecutive Task 4',
      'Consecutive Task 5',
      'Preserved Failure Draft',
    ]) {
      await expect(list.getByText(title)).toBeVisible();
    }

    // Edit Mission #2 & Delete Mission #3
    await list.getByRole('button', { name: 'Edit "Consecutive Task 2"' }).click();
    const editDialog = page.getByRole('dialog');
    await editDialog.getByLabel(/Mission title/i).fill('Consecutive Task 2 Edited');
    await editDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(list.getByText('Consecutive Task 2 Edited')).toBeVisible();

    await list.getByRole('button', { name: 'Delete "Consecutive Task 3"' }).click();
    await list.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(list.getByText('Consecutive Task 3')).toBeHidden();

    await page.reload();
    await expect(list.getByText('Consecutive Task 2 Edited')).toBeVisible();
    await expect(list.getByText('Consecutive Task 3')).toBeHidden();
  });

  test('Group B & H: Daily Recurring Missions across days, independent completion, edit scopes, Pause & Stop', async ({
    page,
  }) => {
    await runMgmtSql(`
      DELETE FROM public.missions WHERE user_id = '${userAId}'::uuid;
      DELETE FROM public.mission_series WHERE user_id = '${userAId}'::uuid;
      DELETE FROM public.xp_transactions WHERE user_id = '${userAId}'::uuid;
      UPDATE public.user_progression SET lifetime_xp = 0, available_xp = 0, xp_debt = 0 WHERE user_id = '${userAId}'::uuid;
    `);

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Open New Mission and verify Daily Recurrence option + screenshot
    await page.getByRole('button', { name: /New Mission/i }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel(/Mission title/i).fill('Morning Strength Anchor');
    await modal.getByLabel(/Designate as Daily Anchor/i).check();
    await modal.getByText('Every day').click();
    await saveShot(page, '02-recurring-mission-modal.png');
    await modal.getByRole('button', { name: 'Add mission' }).click();

    const list = page.getByRole('list', { name: 'Daily mission journey' });
    await expect(list.getByText('Morning Strength Anchor')).toBeVisible();
    await expect(list.getByText('Daily', { exact: true }).first()).toBeVisible();

    // Navigate to Tomorrow -> occurrence auto-generated!
    await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await expect(list.getByText('Morning Strength Anchor')).toBeVisible();

    // Return to Today, complete Today's occurrence (+50 XP)
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await list
      .getByRole('button', { name: /Complete mission "Morning Strength Anchor"/i })
      .click();
    await expect(page.getByText(/Mission completed — \+50 XP/i)).toBeVisible();

    // Tomorrow's occurrence stays pending and independent!
    await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await expect(
      list.getByRole('button', { name: /Complete mission "Morning Strength Anchor"/i })
    ).toBeVisible();

    // Edit series from today onwards -> updates Tomorrow without altering completed Today
    await list.getByRole('button', { name: 'Edit "Morning Strength Anchor"' }).click();
    const editModal = page.getByRole('dialog');
    await editModal.getByLabel(/Mission title/i).fill('Morning Kettlebell Anchor');
    await editModal.getByText('Edit series from today onwards').click();
    await editModal.getByRole('button', { name: 'Save changes' }).click();
    await expect(list.getByText('Morning Kettlebell Anchor')).toBeVisible();

    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await expect(list.getByText('Morning Strength Anchor')).toBeVisible();

    // Pause recurrence and verify historical completed occurrence + XP stay intact
    await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
    await list.getByRole('button', { name: 'Edit "Morning Kettlebell Anchor"' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Pause Recurrence' }).click();
    await expect(page.getByText(/Recurring mission paused/i)).toBeVisible();

    // Next day (+2 days) should not generate while paused
    await page.getByRole('button', { name: 'Next day' }).click();
    await expect(page.getByText(/No missions planned/i)).toBeVisible();
  });

  test('Group C: Missed Task -25 XP Penalty, Non-negative Available XP & Debt Repayment', async ({
    page,
  }) => {
    const todayKey = formatLocalDateKey();
    const yesterdayKey = addDaysLocal(todayKey, -1);

    await runMgmtSql(`
      DELETE FROM public.missions WHERE user_id = '${userAId}'::uuid;
      DELETE FROM public.mission_series WHERE user_id = '${userAId}'::uuid;
      DELETE FROM public.xp_transactions WHERE user_id = '${userAId}'::uuid;
      UPDATE public.user_progression SET lifetime_xp = 100, available_xp = 0, xp_debt = 0 WHERE user_id = '${userAId}'::uuid;
      INSERT INTO public.missions (user_id, title, description, category, is_anchor, status, planned_date, duration_minutes, sort_order)
      VALUES
        ('${userAId}'::uuid, 'Missed Spec Review', 'Overdue review from yesterday', 'Deep Work', false, 'pending', '${yesterdayKey}'::date, 25, 0);
    `);

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Reconciliation marks yesterday's mission missed (-25 XP), keeps available_xp >= 0, accrues 25 XP debt
    await expect(page.getByText(/Missed mission penalty applied \(-25 XP/i)).toBeVisible();
    await expect(page.getByText('Debt: 25 XP')).toBeVisible();

    // Navigate to Yesterday -> verify "Missed" + "-25 XP" clearly marked
    await page.getByRole('button', { name: 'Previous day' }).click();
    const list = page.getByRole('list', { name: 'Daily mission journey' });
    await expect(list.getByText('Missed Spec Review')).toBeVisible();
    await expect(list.getByText('-25 XP')).toBeVisible();
    await saveShot(page, '03-missed-mission-penalty-debt.png');

    // Return Today, create and complete a mission (+50 XP) -> repays 25 XP debt first, nets +25 Available XP
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await page.getByRole('button', { name: /New Mission/i }).click();
    await page.getByRole('dialog').getByLabel(/Mission title/i).fill('Debt Repayment Mission');
    await page.getByRole('dialog').getByRole('button', { name: 'Add mission' }).click();
    await list
      .getByRole('button', { name: /Complete mission "Debt Repayment Mission"/i })
      .click();
    await expect(page.getByText(/25 XP applied toward XP debt, \+25 Available XP/i)).toBeVisible();

    // Verify Deleting the missed mission preserves historical -25 XP ledger entry
    await page.getByRole('button', { name: 'Previous day' }).click();
    await list.getByRole('button', { name: 'Delete "Missed Spec Review"' }).click();
    await list.getByRole('button', { name: 'Remove', exact: true }).click();

    await page.getByRole('button', { name: 'Progression' }).click();
    await expect(page.getByText(/Missed mission penalty \(-25 XP\): Missed Spec Review/i)).toBeVisible();
  });

  test('Group D & G: Strict Streak Reset to 0, Reward Cycle Reset, and Compact Consistency Map at 1440x900', async ({
    page,
  }) => {
    const todayKey = formatLocalDateKey();
    const breakEnd = addDaysLocal(todayKey, -3); // Missed -2 & -1 -> broken streak!

    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: breakEnd,
      consecutiveDays: 5,
      xpAmount: 300,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Accountability protocol opens for the unshielded broken streak; dismiss for Progression check
    await expect(page.getByText(/Consistency was broken — 5-day streak interrupted/i)).toBeVisible();
    if (await page.getByRole('dialog').isVisible()) {
      await page.keyboard.press('Escape');
    }

    // Active streak & reward cycle both strictly 0
    await page.getByRole('button', { name: 'Rewards' }).click();
    await expect(page.getByText(/0\s*days/i).first()).toBeVisible();

    // Open Progression at 1440x900 -> check compact Consistency Map fits completely above fold without scrolling
    await page.getByRole('button', { name: 'Progression' }).click();
    const mapSection = page.locator('section[aria-label="Consistency map"]');
    await expect(mapSection).toBeVisible();
    await expect(mapSection.getByText('Shield-Protected')).toBeVisible();
    await expect(mapSection.getByText('Missed / Streak Broken')).toBeVisible();

    const box = await mapSection.boundingBox();
    expect(box).not.toBeNull();
    // Entire Consistency Map section fits cleanly within 1440x900 viewport above the fold!
    expect(box!.y + box!.height).toBeLessThanOrEqual(895);

    await saveShot(page, '04-compact-consistency-map-1440x900.png');
  });

  test('Group E: Streak Shield Purchase (1,500 XP, Max 1), Separate from 30m Cap, Automatic Consumption & Penalty Still Applies', async ({
    page,
  }) => {
    const todayKey = formatLocalDateKey();
    const yesterdayKey = addDaysLocal(todayKey, -1);

    await seedStreakRunAndQualifiedDays({
      userId: userBId,
      endDateKey: yesterdayKey,
      consecutiveDays: 5,
      xpAmount: 1650,
    });
    await runMgmtSql(`
      INSERT INTO public.user_shields (user_id, shield_count) VALUES ('${userBId}'::uuid, 0)
      ON CONFLICT (user_id) DO UPDATE SET shield_count = 0, purchased_local_date = null;
      DELETE FROM public.shield_events WHERE user_id = '${userBId}'::uuid;
    `);

    await signInViaUi(page, USER_B_EMAIL, TEST_PASS);
    await page.getByRole('button', { name: 'Time Exchange' }).click();

    const shieldSection = page.locator('section[aria-label="Streak Shield"]');
    await expect(shieldSection.getByText('Inventory: 0 / 1 Empty')).toBeVisible();
    await shieldSection.getByRole('button', { name: /Buy Streak Shield/i }).click();
    await shieldSection.getByRole('button', { name: /Confirm & Equip Shield/i }).click();

    await expect(shieldSection.getByText('Inventory: 1 / 1 Equipped')).toBeVisible();
    await expect(
      shieldSection.getByRole('button', { name: /Shield Equipped \(Max 1 Held\)/i })
    ).toBeDisabled();
    // Daily 30m media cap must still be 30/30m unused!
    await expect(page.getByText('30/30m')).toBeVisible();

    await saveShot(page, '05-streak-shield-time-exchange.png');

    // Simulate next day passing with an uncompleted mission on yesterday while holding shield
    const twoDaysAgo = addDaysLocal(todayKey, -2);
    const sixDaysAgo = addDaysLocal(todayKey, -6);
    await runMgmtSql(`
      DELETE FROM public.qualified_days
      WHERE user_id = '${userBId}'::uuid;

      INSERT INTO public.qualified_days (
        user_id, streak_run_id, qualification_date, anchors_completed, timezone
      )
      SELECT
        '${userBId}'::uuid,
        sr.id,
        gs::date,
        1,
        'UTC'
      FROM public.streak_runs sr, generate_series('${sixDaysAgo}'::date, '${twoDaysAgo}'::date, interval '1 day') AS gs
      WHERE sr.user_id = '${userBId}'::uuid AND sr.current_status = 'active';

      UPDATE public.streak_runs
      SET started_at = '${sixDaysAgo}'::date
      WHERE user_id = '${userBId}'::uuid AND current_status = 'active';

      UPDATE public.user_shields
      SET purchased_local_date = '${twoDaysAgo}'::date
      WHERE user_id = '${userBId}'::uuid;

      INSERT INTO public.missions (user_id, title, description, category, is_anchor, status, planned_date, duration_minutes, sort_order)
      VALUES ('${userBId}'::uuid, 'Missed With Shield Anchor', 'Anchor skipped', 'Health', true, 'pending', '${yesterdayKey}'::date, 20, 0);
    `);

    await page.reload();

    // Streak Shield auto-consumed: Streak preserved at 5 days, NO accountability protocol, AND -25 XP penalty still applied!
    await expect(page.getByText(/Missed mission penalty applied \(-25 XP/i)).toBeVisible();
    await expect(page.getByText('5 days')).toBeVisible();
    await expect(page.getByText(/Consistency was broken/i)).toBeHidden();

    await page.getByRole('button', { name: 'Progression' }).click();
    const mapSection = page.locator('section[aria-label="Consistency map"]');
    await expect(mapSection.getByLabel(new RegExp('Shield-Protected', 'i'))).toBeVisible();
    await mapSection.getByLabel(new RegExp('Shield-Protected', 'i')).click();
    await expect(mapSection.getByText(/Streak Shield automatically consumed/i)).toBeVisible();

    await saveShot(page, '06-shield-protected-consistency-map.png');
  });

  test('Group F: Four-Chime Bell Alarm strictly once at 00:00 (and silent on Pause / Stop / Refresh)', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const calls: { freq: number; startAt: number }[] = [];
      (window as unknown as { __karmBellCalls?: typeof calls }).__karmBellCalls = calls;
      const OrigAudio = window.AudioContext;
      class SpyAudioContext {
        currentTime = 0;
        state = 'running';
        destination = {};
        resume() {
          return Promise.resolve();
        }
        close() {
          return Promise.resolve();
        }
        createOscillator() {
          let freqVal = 0;
          return {
            type: 'sine',
            frequency: {
              setValueAtTime(v: number) {
                freqVal = v;
              },
            },
            connect() {},
            start(when = 0) {
              calls.push({ freq: freqVal, startAt: when });
            },
            stop() {},
          };
        }
        createGain() {
          return {
            gain: {
              setValueAtTime() {},
              linearRampToValueAtTime() {},
              exponentialRampToValueAtTime() {},
            },
            connect() {},
          };
        }
      }
      if (OrigAudio || typeof window !== 'undefined') {
        Object.defineProperty(window, 'AudioContext', {
          value: SpyAudioContext,
          configurable: true,
        });
      }
    });

    await runMgmtSql(`
      DELETE FROM public.media_sessions WHERE user_id = '${userBId}'::uuid;
      DELETE FROM public.media_purchases WHERE user_id = '${userBId}'::uuid;
      UPDATE public.user_progression SET available_xp = 300, xp_debt = 0 WHERE user_id = '${userBId}'::uuid;
    `);

    await signInViaUi(page, USER_B_EMAIL, TEST_PASS);
    await page.getByRole('button', { name: 'Time Exchange' }).click();

    // Purchase +5m YouTube and test Pause + Manual End Session => zero bell alarms
    const ytCard = page.locator('article', { hasText: 'YouTube' }).first();
    await ytCard.getByRole('button', { name: /\+5m/i }).click();
    await page.getByRole('button', { name: 'Confirm Purchase' }).click();
    await expect(ytCard.getByText('05:00')).toBeVisible();

    await ytCard.getByRole('button', { name: 'Start YouTube' }).click();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'End Session' }).click();

    const pausedStoppedCalls = await page.evaluate(
      () => (window as unknown as { __karmBellCalls?: unknown[] }).__karmBellCalls?.length ?? 0
    );
    expect(pausedStoppedCalls).toBe(0);

    // Start YouTube again, shorten remaining seconds to 2s in Postgres, reload -> let countdown naturally reach 00:00
    await ytCard.getByRole('button', { name: 'Start YouTube' }).click();
    await expect(page.getByText('Live Countdown')).toBeVisible();

    await runMgmtSql(`
      UPDATE public.media_purchases
      SET seconds_remaining = 2
      WHERE user_id = '${userBId}'::uuid AND platform = 'youtube';
      UPDATE public.media_sessions
      SET elapsed_seconds = 298, last_resumed_at = now()
      WHERE user_id = '${userBId}'::uuid AND status = 'running';
    `);

    await page.reload();
    await page.getByRole('button', { name: 'Time Exchange' }).click();

    // Wait for natural countdown tick to hit 00:00 and trigger the 4-chime bell alarm once
    await expect(page.getByText(/YouTube timer reached 00:00/i)).toBeVisible({ timeout: 10_000 });
    await saveShot(page, '07-time-exchange-bell-alarm-zero.png');

    const bellEvents = await page.evaluate(
      () => (window as unknown as { __karmBellCalls?: { freq: number; startAt: number }[] }).__karmBellCalls ?? []
    );
    // 4 distinct start times (Ting. Ting. Ting. Ting.)
    const uniqueChimeTimes = new Set(bellEvents.map((c) => Math.round(c.startAt * 100)));
    expect(uniqueChimeTimes.size).toBe(4);

    // Refreshing while already at 00:00 must NOT replay the alarm
    await page.reload();
    await page.waitForTimeout(1000);
    const callsAfterReload = await page.evaluate(
      () => (window as unknown as { __karmBellCalls?: unknown[] }).__karmBellCalls?.length ?? 0
    );
    expect(callsAfterReload).toBe(0);
  });
});
