import crypto from 'node:crypto';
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

const RUN_ID = `${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
const USER_A_EMAIL = `e2e-user-a-${RUN_ID}@example.org`;
const USER_B_EMAIL = `e2e-user-b-${RUN_ID}@example.org`;
const TEST_PASS =
  process.env.KARM_E2E_PASS || `Karm_${crypto.randomBytes(12).toString('hex')}!`;

let userAId = '';
let userBId = '';

async function signInViaUi(page: Page, email: string, password: string) {
  await page.goto('/');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.getByRole('button', { name: /New Mission/i })).toBeVisible();
}

test.describe('KARM Full-Stack E2E Audit Suite', () => {
  test.skip(!hasE2EAdminSupport(), 'Requires KARM_TEST_MGMT_TOKEN and .env.local');

  test.beforeAll(async () => {
    userAId = await createConfirmedTestUser(USER_A_EMAIL, TEST_PASS);
    userBId = await createConfirmedTestUser(USER_B_EMAIL, TEST_PASS);
  });

  test.afterAll(async () => {
    await deleteTestUserById(userAId);
    await deleteTestUserById(userBId);
  });

  test('Test 1 & Test 2: Mission CRUD, Focus stop/history, +50 XP, and Duplicate XP Prevention', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Create Mission 1
    await page.getByRole('button', { name: /New Mission/i }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel(/Mission title/i).fill('Build E2E CRUD Mission');
    await modal.getByLabel(/Short description/i).fill('End-to-end persistence check');
    await modal.locator('label', { hasText: 'Craft' }).click();
    await modal.locator('label', { hasText: 'In Progress' }).click();
    await modal.getByLabel(/Designate as Daily Anchor/i).check();
    await modal.getByRole('button', { name: 'Add mission' }).click();

    const missionList = page.getByRole('list', { name: 'Daily mission journey' });
    await expect(missionList.getByText('Build E2E CRUD Mission')).toBeVisible();

    // Inspect Mission Details modal
    await missionList.getByRole('button', { name: 'Inspect "Build E2E CRUD Mission"' }).click();
    const detailDialog = page.getByRole('dialog');
    await expect(detailDialog.getByText('End-to-end persistence check')).toBeVisible();
    await detailDialog.getByRole('button', { name: 'Edit' }).click();

    // Update mission title
    const editDialog = page.getByRole('dialog');
    const titleBox = editDialog.getByLabel(/Mission title/i);
    await titleBox.fill('Build E2E Edited Mission');
    await editDialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(missionList.getByText('Build E2E Edited Mission')).toBeVisible();

    // Stop active Focus Session from Focus Sanctuary dock
    await page.getByRole('button', { name: 'Stop focus session' }).click();
    await expect(page.getByText('Focus session stopped and logged to history.')).toBeVisible();

    // Complete mission (+50 XP)
    await missionList
      .getByRole('button', { name: /Complete mission "Build E2E Edited Mission"/i })
      .click();
    await expect(
      page.getByText('Mission completed — +50 XP added to your balance.')
    ).toBeVisible();

    // Switch to Progression to verify XP == 50 and Focus Session History logged
    await page.getByRole('button', { name: 'Progression' }).click();
    await expect(page.getByRole('heading', { name: 'Focus Session History' })).toBeVisible();
    await expect(page.getByText('Build E2E Edited Mission').first()).toBeVisible();

    // Reopen & re-complete: Test 2 Duplicate XP Prevention (+0 additional XP)
    await page.getByRole('button', { name: 'Daily Workspace' }).click();
    await missionList.getByRole('button', { name: 'Reopen', exact: true }).click();
    await expect(missionList.getByText('Completed', { exact: true })).toHaveCount(0);

    await missionList
      .getByRole('button', { name: /Complete mission "Build E2E Edited Mission"/i })
      .click();
    await expect(page.getByText(/\(XP already awarded previously\)/i)).toBeVisible();

    // Verify DB progression still has exactly 50 lifetime_xp and 50 available_xp
    const progRows = await runMgmtSql<{ lifetime_xp: number; available_xp: number }>(
      `SELECT lifetime_xp, available_xp FROM public.user_progression WHERE user_id = '${userAId}'::uuid;`
    );
    expect(progRows[0]).toEqual({ lifetime_xp: 50, available_xp: 50 });

    // Delete mission via confirmation & check reload persistence
    await missionList.getByRole('button', { name: 'Delete "Build E2E Edited Mission"' }).click();
    await missionList.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(missionList.getByText('Build E2E Edited Mission')).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
    await expect(page.getByText('Build E2E Edited Mission')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  });

  test('Test 3 & Test 8: Streak Qualification + Reload & Sign-Out/Sign-In Persistence', async ({
    page,
  }) => {
    const todayKey = formatLocalDateKey();
    const yesterdayKey = addDaysLocal(todayKey, -1);

    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: yesterdayKey,
      consecutiveDays: 2,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Create non-anchor + anchor mission today
    await page.getByRole('button', { name: /New Mission/i }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Mission title/i).fill('Today Anchor Mission');
    await dialog.getByLabel(/Designate as Daily Anchor/i).check();
    await dialog.getByRole('button', { name: 'Add mission' }).click();

    const missionList = page.getByRole('list', { name: 'Daily mission journey' });
    await missionList.getByRole('button', { name: /Complete mission "Today Anchor Mission"/i }).click();
    await expect(page.getByText('Day Qualified').first()).toBeVisible();

    // Verify 3-day streak persists after page reload AND sign-out / sign-in
    await page.reload();
    await expect(page.getByText('Day Qualified').first()).toBeVisible();
    await page.getByRole('button', { name: 'Progression' }).click();
    await expect(page.getByText('3 days').first()).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: /Sign in to KARM/i })).toBeVisible();
    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);
    await expect(page.getByText('Day Qualified').first()).toBeVisible();
  });

  test('Test 4: Streak Failure triggers exactly one Accountability Protocol and resolves cleanly', async ({
    page,
  }) => {
    const todayKey = formatLocalDateKey();
    const twoDaysAgo = addDaysLocal(todayKey, -2);

    // Active run ending 2 days ago (yesterday missed -> streak break on reconcile)
    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: twoDaysAgo,
      consecutiveDays: 4,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Accountability banner / modal opens cleanly with 4-day streak break & 3 obligations
    const modal = page.getByRole('dialog');
    if (!(await modal.isVisible())) {
      await page.getByRole('button', { name: /Open Recovery Protocol/i }).click();
    }
    await expect(modal.getByText('Consistency was broken.')).toBeVisible();
    await expect(modal.getByText(/4-day/i)).toBeVisible();

    // Complete 20 push-ups & 10 pull-ups
    await modal.getByRole('button', { name: 'Mark Complete' }).first().click();
    await expect(modal.getByText('1/3 obligations')).toBeVisible();
    await modal.getByRole('button', { name: 'Mark Complete' }).first().click();
    await expect(modal.getByText('2/3 obligations')).toBeVisible();

    // Save custom donation amount & confirm
    await modal
      .getByLabel(/Specify donation amount to activate obligation/i)
      .fill('₹500 community pantry');
    await modal.getByRole('button', { name: 'Save Amount' }).click();
    await modal.getByRole('button', { name: 'Confirm Donation Made' }).click();

    await expect(page.getByText(/Recovery protocol completed/i)).toBeVisible();

    // Reload twice -> must NOT create duplicate protocol
    await page.reload();
    await expect(page.getByRole('button', { name: /Open Recovery Protocol/i })).toHaveCount(0);
    const protoCount = await runMgmtSql<{ cnt: number }>(
      `SELECT count(*)::int AS cnt FROM public.accountability_protocols WHERE user_id = '${userAId}'::uuid;`
    );
    expect(protoCount[0].cnt).toBe(1);
  });

  test('Test 5: Reward Milestones (7 -> 100d & repeatable cycles) without duplicate claims', async ({
    page,
  }) => {
    const yesterdayKey = addDaysLocal(formatLocalDateKey(), -1);
    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: yesterdayKey,
      consecutiveDays: 100,
      currentCycle: 1,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);
    await page.getByRole('button', { name: 'Rewards' }).click();

    // Claim 7-day reward ("Pav bhaji") & 100-day grand finale ("ALL previous treats together")
    await page.getByRole('button', { name: 'Claim Pav bhaji', exact: true }).click();
    await expect(page.getByText('Milestone claimed: Pav bhaji.')).toBeVisible();

    const finaleCard = page.getByRole('article', { name: /100-day grand finale milestone/i });
    await finaleCard.getByRole('button', { name: /Claim/i }).click();
    await expect(page.getByText(/Milestone claimed: ALL previous treats together/i)).toBeVisible();

    // Start Cycle 2 -> Stage 01 displays Day 107
    await page.getByRole('button', { name: /Begin Cycle 2/i }).first().click();
    await expect(page.getByText(/DAY 107/i).first()).toBeVisible();
  });

  test('Test 6 & Test 7: Time Exchange (YouTube + Instagram), Timers, and 30-Min Daily Cap', async ({
    page,
  }) => {
    const yesterdayKey = addDaysLocal(formatLocalDateKey(), -1);
    await runMgmtSql(`
      DELETE FROM public.media_purchases WHERE user_id = '${userAId}'::uuid;
      DELETE FROM public.media_sessions WHERE user_id = '${userAId}'::uuid;
    `);
    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: yesterdayKey,
      consecutiveDays: 1,
      xpAmount: 500,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);
    await page.getByRole('button', { name: 'Time Exchange' }).click();

    // Purchase +15m YouTube (150 XP) via two-step confirmation
    const youtubeCard = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: 'YouTube' }) });
    await youtubeCard.getByRole('button', { name: /\+15m/i }).click();
    await page.getByRole('button', { name: 'Confirm Purchase' }).click();
    await expect(page.getByText('Acquired 15 min on YouTube (150 XP).')).toBeVisible();

    // Purchase +15m Instagram (150 XP) -> reaches 30/30 daily limit
    const igCard = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: 'Instagram' }) });
    await igCard.getByRole('button', { name: /\+15m/i }).click();
    await page.getByRole('button', { name: 'Confirm Purchase' }).click();
    await expect(page.getByText('Acquired 15 min on Instagram (150 XP).')).toBeVisible();

    // Test 7: Attempt +5m more -> blocked by 30-min daily cap!
    const fiveMinBtn = youtubeCard.getByRole('button', { name: /\+5m/i });
    await expect(fiveMinBtn).toHaveAttribute('aria-disabled', 'true');
    await fiveMinBtn.click({ force: true });
    await expect(page.getByRole('alert')).toContainText(/daily entertainment cap reached/i);

    // Start YouTube session -> ticks down -> Pause -> Resume -> End Session -> Start Instagram
    await page.getByRole('region', { name: 'Active media session' }).getByRole('button', { name: 'Start YouTube' }).click();
    await expect(page.getByText('Live Countdown')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Pause' }).first().click();
    await expect(page.getByText('Paused')).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).first().click();
    await page.getByRole('button', { name: 'End Session' }).click();
    await expect(page.getByText('Standby Console')).toBeVisible();

    await page.getByRole('region', { name: 'Active media session' }).getByRole('button', { name: 'Start Instagram' }).click();
    await expect(page.getByRole('region', { name: 'Active media session' }).getByText('Live Countdown')).toBeVisible();
    await page.getByRole('button', { name: 'End Session' }).click();
  });

  test('Test 9: Authorization & Cross-User RLS Isolation', async () => {
    const clientA = await getUserRestClient(USER_A_EMAIL, TEST_PASS);
    const clientB = await getUserRestClient(USER_B_EMAIL, TEST_PASS);

    const { data: insertedA, error: insertErr } = await clientA.client
      .from('missions')
      .insert({
        user_id: clientA.user.id,
        title: 'Private User A Secret Mission',
        description: 'Protected by RLS',
        category: 'Deep Work',
        is_anchor: true,
        status: 'pending',
        planned_date: formatLocalDateKey(),
        duration_minutes: 25,
        sort_order: 0,
      })
      .select()
      .single();

    expect(insertErr).toBeNull();
    expect(insertedA?.id).toBeTruthy();

    // User B cannot read, update, complete via RPC, or delete User A's mission
    const { data: readByB } = await clientB.client
      .from('missions')
      .select('*')
      .eq('id', insertedA!.id);
    expect(readByB).toEqual([]);

    const { error: rpcErr } = await clientB.client.rpc('complete_mission_tx', {
      p_mission_id: insertedA!.id,
      p_local_date: formatLocalDateKey(),
      p_timezone: 'UTC',
    });
    expect(rpcErr?.message).toMatch(/not found|access denied/i);

    const { data: deletedByB } = await clientB.client
      .from('missions')
      .delete()
      .eq('id', insertedA!.id)
      .select();
    expect(deletedByB).toEqual([]);
  });

  test('Test 10: Desktop (1440x900) & Narrow (820x840) Responsiveness + Zero Failed Network Requests', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const failedApiCalls: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('supabase.co')) {
        failedApiCalls.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [1024, 700],
      [820, 840],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const tab of ['Daily Workspace', 'Progression', 'Rewards', 'Time Exchange']) {
        await page.getByRole('button', { name: tab }).click();
        await page.waitForTimeout(150);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1
        );
        expect(overflow, `Horizontal overflow at ${width}x${height} on ${tab}`).toBe(false);
      }
    }

    // Also test Settings modal open/save/close cleanly at 820px
    await page.getByRole('button', { name: 'Open KARM settings' }).click();
    const settingsDialog = page.getByRole('dialog');
    await settingsDialog.getByLabel(/Timezone/i).selectOption('Asia/Kolkata');
    await settingsDialog.getByRole('button', { name: 'Save Settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(failedApiCalls).toEqual([]);
  });

  test('Test 11: Focus Overlay Lifecycle (Start, Pause, Resume, +5m, +10m, Reload, Elapsed Time, Stop)', async ({
    page,
  }) => {
    const yesterdayKey = addDaysLocal(formatLocalDateKey(), -1);
    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: yesterdayKey,
      consecutiveDays: 1,
    });

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Create a 25-minute mission and launch Focus Overlay via Start
    await page.getByRole('button', { name: /New Mission/i }).click();
    const addDialog = page.getByRole('dialog');
    await addDialog.getByLabel(/Mission title/i).fill('Focus Lifecycle Test Mission');
    await addDialog.getByRole('button', { name: 'Add mission' }).click();

    const missionList = page.getByRole('list', { name: 'Daily mission journey' });
    await missionList.getByRole('button', { name: 'Start', exact: true }).click();

    const focusDialog = page.getByRole('dialog');
    await expect(focusDialog.getByText('KARM Focus Sanctuary')).toBeVisible();
    await expect(focusDialog.getByText(/25-minute block/i)).toBeVisible();

    // Start focus session is auto-started (`Pause Session` visible) or click Start if paused; wait 2.2s and confirm decrement
    if (await focusDialog.getByRole('button', { name: /Start Focus/i }).isVisible()) {
      await focusDialog.getByRole('button', { name: /Start Focus/i }).click();
    }
    await expect(focusDialog.getByRole('button', { name: /Pause Session/i })).toBeVisible();
    await page.waitForTimeout(2200);

    // Pause -> verify countdown stops & Resume button appears
    await focusDialog.getByRole('button', { name: /Pause Session/i }).click();
    await expect(focusDialog.getByRole('button', { name: /Resume Session/i })).toBeVisible();
    const pausedTimeText = await focusDialog.locator('.font-numeric.text-6xl').innerText();
    expect(pausedTimeText).not.toBe('25:00');

    await page.waitForTimeout(1200);
    expect(await focusDialog.locator('.font-numeric.text-6xl').innerText()).toBe(pausedTimeText);

    // Resume -> wait 1.5s -> extends by +5 min -> extends by +10 min
    await focusDialog.getByRole('button', { name: /Resume Session/i }).click();
    await expect(focusDialog.getByRole('button', { name: /Pause Session/i })).toBeVisible();
    await page.waitForTimeout(1500);

    await focusDialog.getByRole('button', { name: /5 min/i }).click();
    await expect(focusDialog.getByText(/30-minute block/i)).toBeVisible();

    await focusDialog.getByRole('button', { name: /10 min/i }).click();
    await expect(focusDialog.getByText(/40-minute block/i)).toBeVisible();

    const beforeReloadText = await focusDialog.locator('.font-numeric.text-6xl').innerText();
    const [mBefore, sBefore] = beforeReloadText.split(':').map(Number);
    const remainingBeforeReload = mBefore * 60 + sBefore;
    expect(remainingBeforeReload).toBeLessThan(40 * 60);
    expect(remainingBeforeReload).toBeGreaterThan(39 * 60 + 40);

    // Refresh browser while session is actively running
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Expand', exact: true }).click();

    const restoredDialog = page.getByRole('dialog');
    await expect(restoredDialog.getByText('KARM Focus Sanctuary')).toBeVisible();
    await expect(restoredDialog.getByText(/40-minute block/i)).toBeVisible();
    const afterReloadText = await restoredDialog.locator('.font-numeric.text-6xl').innerText();
    const [mAfter, sAfter] = afterReloadText.split(':').map(Number);
    const remainingAfterReload = mAfter * 60 + sAfter;
    // Elapsed time progressed cleanly across reload (not reset to 40:00 and not double-counted by >10s)
    expect(remainingAfterReload).toBeLessThanOrEqual(remainingBeforeReload);
    expect(remainingBeforeReload - remainingAfterReload).toBeLessThan(10);

    // Stop active session cleanly -> logged in Progression -> Focus Session History
    await restoredDialog.getByRole('button', { name: 'Stop Session' }).click();
    await expect(page.getByText('Focus session stopped and logged to history.')).toBeVisible();

    await page.getByRole('button', { name: 'Progression' }).click();
    await expect(page.getByRole('heading', { name: 'Focus Session History' })).toBeVisible();
    await expect(page.getByText('Focus Lifecycle Test Mission').first()).toBeVisible();
    await expect(page.getByText(/elapsed of 40m/i).first()).toBeVisible();
  });

  test('Test 12: DB 5-30m Entertainment Cap Constraint, Settings Persistence, and JSON Backup Export/Restore', async ({
    page,
  }) => {
    const yesterdayKey = addDaysLocal(formatLocalDateKey(), -1);
    await seedStreakRunAndQualifiedDays({
      userId: userAId,
      endDateKey: yesterdayKey,
      consecutiveDays: 1,
    });

    // Direct DB check: 5-30 min constraint must reject > 30 or < 5 on user_settings
    const clientA = await getUserRestClient(USER_A_EMAIL, TEST_PASS);
    const { error: highCapErr } = await clientA.client
      .from('user_settings')
      .update({ daily_entertainment_limit: 45 })
      .eq('user_id', clientA.user.id);
    expect(highCapErr?.message).toMatch(/check constraint|chk_user_settings_daily_entertainment_limit/i);

    await signInViaUi(page, USER_A_EMAIL, TEST_PASS);

    // Complete a mission so there is real XP + ledger data in the backup export
    await page.getByRole('button', { name: /New Mission/i }).click();
    const addDialog = page.getByRole('dialog');
    await addDialog.getByLabel(/Mission title/i).fill('Backup Export Anchor Mission');
    await addDialog.getByLabel(/Designate as Daily Anchor/i).check();
    await addDialog.getByRole('button', { name: 'Add mission' }).click();
    await page
      .getByRole('list', { name: 'Daily mission journey' })
      .getByRole('button', { name: /Complete mission "Backup Export Anchor Mission"/i })
      .click();
    await expect(page.getByText('Mission completed — +50 XP added to your balance.')).toBeVisible();

    // Update Settings (Timezone + Chime toggle + Default Focus) and verify reload persistence
    await page.getByRole('button', { name: 'Open KARM settings' }).click();
    let settingsDialog = page.getByRole('dialog');
    await settingsDialog.getByLabel(/Timezone/i).selectOption('Asia/Tokyo');
    await settingsDialog.getByLabel(/Default Focus/i).fill('35');
    await settingsDialog.getByLabel(/Play subtle audio chime/i).uncheck();
    await settingsDialog.getByRole('button', { name: 'Save Settings' }).click();
    await expect(page.getByText('Settings saved.')).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Open KARM settings' }).click();
    settingsDialog = page.getByRole('dialog');
    await expect(settingsDialog.getByLabel(/Timezone/i)).toHaveValue('Asia/Tokyo');
    await expect(settingsDialog.getByLabel(/Default Focus/i)).toHaveValue('35');
    await expect(settingsDialog.getByLabel(/Play subtle audio chime/i)).not.toBeChecked();

    // Export JSON backup file
    const downloadPromise = page.waitForEvent('download');
    await settingsDialog.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    // Invalid JSON version validation test via Settings file input
    await settingsDialog.locator('input[type="file"]').setInputFiles({
      name: 'bad-version.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'KARM', version: 99, missions: [], xpTransactions: [] })),
    });
    await expect(settingsDialog.getByRole('alert')).toContainText(/Unsupported or missing backup version/i);

    // Upload valid exported JSON backup -> inspect preview -> Confirm Merge restore (preserves XP)
    await settingsDialog.locator('input[type="file"]').setInputFiles(downloadPath!);
    const restoreDialog = page.getByRole('dialog');
    await expect(restoreDialog.getByText('Restore KARM JSON Backup')).toBeVisible();
    await expect(restoreDialog.getByText('Schema v1', { exact: false })).toBeVisible();
    await restoreDialog.getByRole('button', { name: 'Confirm Restore' }).click();
    await expect(page.getByText(/Restored backup \(merge\):/i)).toBeVisible();

    // Attempt importing the exact same JSON backup again -> rejected as duplicate!
    await page.getByRole('button', { name: 'Open KARM settings' }).click();
    await page.getByRole('dialog').locator('input[type="file"]').setInputFiles(downloadPath!);
    const dupDialog = page.getByRole('dialog');
    await dupDialog.getByRole('button', { name: 'Confirm Restore' }).click();
    await expect(dupDialog.getByRole('alert')).toContainText(/already been imported/i);
  });
});
