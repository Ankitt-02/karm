# KARM — Implementation & Verification Report (Phase 3 Upgrades)

**Project:** KARM (`/Users/pro/Desktop/KARM`)  
**Branch:** `feat/mission-streak-upgrades` -> `feat/tauri-macos-desktop` (`main` untouched)  
**Target Environment:** React 19 + TypeScript + Vite 6 + Tailwind v4 + Zustand + Supabase PostgreSQL + Tauri 2 (`x86_64-apple-darwin`)

---

## A. Root Cause & Fix — `+ New Mission` & `MissionModal` Bugs

### Root Causes Identified
1. **`ModalDialog.tsx` top-layer listener detachment (`open` deadlock):**
   - `ModalDialog` conditionally returned `null` when `!open`, leaving `dialogRef.current === null` on initial mount.
   - Its `close` and backdrop-pointer `useEffect` hooks omitted `open` from their dependency arrays (`[onClose]` and `[]`), so they never attached event listeners once `<dialog>` mounted when `open` became `true`.
   - Closing the modal via Escape, the `X` close button (`dialogRef.current?.close()`), or outside backdrop click closed the native `<dialog>` without invoking `onClose()` (`closeMissionModal`), leaving `useKarmStore.missionModalOpen` stuck at `true`. Subsequent clicks on `+ New Mission` (`set({ missionModalOpen: true })`) were silent no-ops. `FocusOverlay` had the same `[setFocusOverlayOpen]` dependency issue.
2. **`MissionModal.tsx` background-hydration form reset:**
   - The form reset effect depended on the `editingMission` object reference rather than `editingMissionId`, causing any background `hydrateUserData` refresh (e.g., on `window.focus` or date sync) to overwrite unsaved edits back to the previous mission title/fields before submit.

### Implemented Fixes
- Updated `src/components/ModalDialog.tsx` and `src/features/focus/FocusOverlay.tsx` so `close`, `cancel`, and fallback backdrop pointer listeners reliably bind whenever `open` is `true` and route through `onCloseRef.current()`.
- Updated `src/features/missions/MissionModal.tsx` to synchronize form fields on `[open, editingMissionId, selectedDate, defaultFocusMinutes]` via store lookup, preserving in-progress user inputs during background refreshes and keeping the form open with values intact if a Supabase mutation fails.
- Verified consecutive creation of 6 missions (`Plan First Mission` + repeated `+ New Mission` clicks), Escape/Close reopen recovery, network-error preservation, edit, delete, and reload persistence in Playwright Group A.

---

## B. Daily Recurring Missions

### Database & Server RPCs (`supabase/migrations/202612060008_recurrence_penalties_shields.sql`)
- Added `public.mission_series` (`id`, `user_id`, `title`, `description`, `category`, `is_anchor`, `duration_minutes`, `recurrence_type`, `status` [`active` | `paused` | `ended`], `start_date`, `last_generated_date`, `paused_at`, `ended_at`).
- Added `series_id`, `occurrence_date`, and `missed_at` to `public.missions` with partial unique index `uq_missions_series_occurrence_date (series_id, occurrence_date) where (series_id is not null)` preventing duplicate generation under concurrent calls.
- Implemented RLS-enforced transactional RPCs:
  - `create_recurring_mission_tx`
  - `ensure_daily_mission_occurrences_tx`
  - `update_mission_series_tx` (`this_only` vs `series_from_today`, never modifying historical completed or missed occurrences)
  - `set_mission_series_status_tx` (`active` | `paused` | `ended`, removing only strictly future pending rows while preserving historical records and XP).

### UI & Store Integration
- Added `Recurrence` selector (`Does not repeat` [default] | `Every day`) in `src/features/missions/MissionModal.tsx`, series edit-scope selector, and `Pause Recurrence` / `Resume Series` / `Stop Series` controls.
- Triggered idempotent occurrence generation on hydration (`useKarmStore.hydrateUserData`) and forward date navigation (`setSelectedDate`), with `Daily` badges in `MissionItem.tsx` and `MissionDetailModal.tsx`.

---

## C. Missed Task `-25 XP` Penalties & XP Debt Tracking

- Extended `missions.status` check constraint to include `'missed'` and hardened `guard_mission_xp_awarded()` so `'missed'` transitions are strictly server-managed via `reconcile_missed_missions_tx`.
- Added `xp_debt integer not null default 0 check (xp_debt >= 0)` to `public.user_progression` and `'missed_task_penalty'` to `xp_transactions.source_type`.
- `reconcile_missed_missions_tx` atomically finds all `pending` / `in_progress` missions with `planned_date < p_today`, marks them `'missed'`, writes an idempotent `xp_transactions` row (`idempotency_key = 'missed:' || mission.id`, `amount = 25`), debits `available_xp` down to a floor of `0`, and adds any remainder to `xp_debt` without decrementing `lifetime_xp`.
- `complete_mission_tx` locks `user_progression` and applies newly earned `+50 XP` toward `xp_debt` before crediting remaining net XP to `available_xp`, while always crediting `+50` to gross `lifetime_xp`.
- UI marks missed missions with coral styling, `"Missed"` + `"-25 XP"` badges, `Missed` workspace filter tab, XP Debt badge in `ProgressionStrip` and `ProgressionSection` XP Ledger, and preserves penalty history even if a missed mission is deleted.

---

## D. Strict Streak Reset Rule & Consistency Preservation

- `reconcile_consistency_tx` enforces strict break/reset behavior: if an active `streak_run` lapses without Streak Shield coverage, it marks `streak_runs.current_status = 'broken'`, resets active streak and active reward cycle progress to `0` (`current_cycle = 1` on next Day 1 restart), and issues 1 `accountability_protocols` entry (`20 pushups`, `10 pullups`, `donation`).
- Preserved intact across breaks: `lifetime_xp`, historical `reward_claims` records, and all historical `qualified_days` heatmap entries.

---

## E. Streak Shield (Time Exchange Protection Item)

- Created `public.user_shields` (`shield_count between 0 and 1`, `purchased_local_date`, `last_purchased_at`, `last_consumed_at`, `last_protected_date`) and `public.shield_events` (`purchased` | `consumed`), plus `qualification_status` (`qualified` | `shielded`) on `public.qualified_days`.
- Implemented `purchase_streak_shield_tx` (`1,500 XP`, max inventory `1`, non-refundable, separate from the `5–30 min` daily media limit, ledger source `'streak_shield_purchase'`).
- Updated `reconcile_consistency_tx` and `streak.ts` (`computeCurrentStreak`, `computeLongestHistoricalStreak`) so an equipped Streak Shield purchased on or before the missed day automatically protects 1 missed anchor day without triggering Accountability Protocol, while still enforcing `-25 XP` missed-mission penalties and preventing retroactive restoration of an already-broken streak.
- Added dedicated **STREAK SHIELD** section in `src/features/time-exchange/TimeExchangeSection.tsx` with shield inventory badge, `1,500 XP` price, rule breakdown, two-step confirmation, disabled states when owned or XP is insufficient, and purchase/consumption event log.

---

## F. Time Exchange Four-Chime Bell Alarm (`00:00`)

- Added local Web Audio synthesizer `src/lib/sound.ts` (`playEntertainmentEndBell()`), generating 4 crisp bell-like strikes (`Ting. Ting. Ting. Ting.` across `0s`, `0.36s`, `0.72s`, `1.08s`) with zero external network audio dependencies.
- Wired into `useKarmStore.tickEntertainmentTimer` to trigger strictly once per completed active session (`entTimerCompletedChimeKey` guard) when transitioning to `00:00`, respecting `settings.soundChimeEnabled`, paired with `sendDesktopNotification` and `statusBanner`, and remaining completely silent on Pause, Stop/End Session, or page refresh while already depleted.

---

## G. Compact Consistency Map Redesign (`1440×900`)

- Replaced stretched fluid `aspect-square` grid cells in `src/features/progression/ProgressionSection.tsx` with fixed compact `16px–18px` square cells (`h-4 w-4 sm:h-[18px] sm:w-[18px]`) arranged beside the date inspector card in a two-column split layout.
- Displays all 4 required states clearly (`Qualified`, `Shield-Protected`, `Missed / Streak Broken`, `Future / Unqualified`) with hover and click inspection showing date, completion status, anchor counts, missed mission list, and Streak Shield consumption notes.
- Verified via Playwright bounding-box check that the entire Consistency Map fits cleanly within the `1440×900` viewport without scrolling (`box.y + box.height <= 895`).

---

## H. Verification Summary & Artifacts

| Check Suite | Command | Outcome | Notes |
| --- | --- | --- | --- |
| **TypeScript Check** | `npm run typecheck` | **Passed** (`exit 0`) | Strict `tsc --noEmit`, 0 errors |
| **Unit, Store & Component Tests** | `npx vitest run` | **31 / 31 Passed** (3 files) | `karmCore.test.ts` (13), `storeGuards.test.ts` (9), `components.test.tsx` (9) |
| **PostgreSQL RLS & RPC Isolation** | `supabase/tests/rls_isolation_test.sql` | **Passed** (`HTTP 201`) | Cross-user isolation, anon denial, recurrence/penalty/shield tamper guards |
| **Playwright E2E Audit + Phase 3** | `npx playwright test --reporter=list` | **15 / 15 Passed** (2 specs) | `karm.spec.ts` (9), `phase3_upgrades.spec.ts` (6 covering Groups A–H) |
| **Production Build** | `npm run build` | **Passed** (`exit 0`) | `tsc -b && vite build` (dist generated cleanly in 4.94s) |

### Visual Evidence (Playwright Screenshots)
- Workspace 6 consecutive missions: [01-multiple-missions-workspace.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/01-multiple-missions-workspace.png)
- New Daily Recurring Mission Modal: [02-recurring-mission-modal.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/02-recurring-mission-modal.png)
- Missed Task `-25 XP` Penalty & Debt Tracking: [03-missed-mission-penalty-debt.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/03-missed-mission-penalty-debt.png)
- Compact Consistency Map at `1440×900`: [04-compact-consistency-map-1440x900.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/04-compact-consistency-map-1440x900.png)
- Streak Shield Inventory in Time Exchange: [05-streak-shield-time-exchange.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/05-streak-shield-time-exchange.png)
- Shield-Protected Consistency Map State: [06-shield-protected-consistency-map.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/06-shield-protected-consistency-map.png)
- Entertainment Timer at `00:00` + Bell Alarm Triggered: [07-time-exchange-bell-alarm-zero.png](file:///Users/pro/.gemini/antigravity/brain/97246c4f-c8c4-4fed-8459-54bdd4fa5e3e/screenshots/07-time-exchange-bell-alarm-zero.png)
