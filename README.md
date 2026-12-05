# KARM

Your actions. Your rewards.

A personal progression system for intentional living.

---

## Product Overview

KARM combines daily execution, disciplined focus tracking, streak-based milestone progression, accountability protocols, and an earned-media economy inside a single server-backed workspace:

- **Daily Mission Management:** Full create, inspect, edit, reorder, reschedule, carry-forward, complete, reopen, and confirmed delete workflows across local calendar days with status (`All`, `Pending`, `In Progress`, `Completed`), `Anchors`, and category (`Deep Work`, `Craft`, `Health`, `Learning`, `Life`) filters.
- **Focus Sessions:** Timestamp-derived countdown sanctuary with start, pause, resume, `+5 min` / `+10 min` extensions, editable objective, active-session reload recovery, stop/cancel logging, optional Web Audio completion chime, and persistent **Focus Session History**.
- **Fixed 50 XP Rewards:** Every completed mission awards exactly `+50 XP` once (`idempotency_key` + `xp_awarded` server guards prevent duplicate XP on reopen/re-complete).
- **Consistency Streaks:** A calendar day qualifies only when at least one mission is designated as a **Daily Anchor** and every Daily Anchor for that date is completed. Timezone-aware local date keys keep daily qualification and midnight rollovers accurate.
- **Eight Personal Reward Milestones:** Fixed progression stages at **7, 14, 21, 30, 45, 60, 75, and 100 consecutive days**, repeatable across 100-day cycles with duplicate-claim protection.
- **Accountability Protocols:** Breaking an active streak triggers a single recovery protocol requiring manual confirmation of 20 push-ups, 10 pull-ups, and a user-specified charitable donation commitment.
- **XP-Based Time Exchange:** Spend earned XP at `50 XP = 5 min` (`10 XP/min`) for YouTube or Instagram passes subject to a strict `5–30 min` combined daily purchase limit, persistent live countdown timers, and automatic local-midnight balance expiration.
- **Export & Backup Restoration:** Download JSON backups and restore exported archives with schema validation, duplicate-fingerprint blocking, record previews, preserved XP transaction history, and explicit confirmation for destructive replacement.

---

## Tech Stack

- **Desktop Shell:** Tauri 2 (Rust backend, native macOS window lifecycle, persistent window geometry, native desktop notifications via `tauri-plugin-notification`)
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Lucide React
- **State Management:** Zustand
- **Backend & Database:** Supabase (Auth, PostgREST, PostgreSQL with Row Level Security & transactional `SECURITY DEFINER` RPCs)
- **Testing:** Vitest, React Testing Library, jsdom, Playwright

---

## Installation

### 1. Clone the repository

```bash
git clone https://github.com/Ankitt-02/karm.git
cd karm
```

### 2. Install dependencies

```bash
npm ci
```

### 3. Configure environment variables

Copy the safe template to `.env.local` and supply your Supabase project credentials:

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

### 4. Run locally (Browser or Native macOS Desktop)

Browser preview:

```bash
npm run dev
```

Native macOS desktop app (starts Vite + Tauri 2 window together):

```bash
npm run tauri:dev
```

### 5. Build native macOS Intel (`x86_64-apple-darwin`) deliverables

Requires Rust (`rustc`/`cargo` with target `x86_64-apple-darwin`) and Xcode Command Line Tools:

```bash
npm run tauri:build:intel
```

Generated bundles are output under `src-tauri/target/x86_64-apple-darwin/release/bundle/` (and copied for distribution into `release/`):
- `KARM.app`
- `KARM_1.0.0_x64.dmg` / `KARM_x64.dmg`

**Signing & Notarization Note:** Local builds produced without an Apple Developer ID certificate are unsigned and may show a macOS Gatekeeper warning when downloaded externally (right-click -> **Open** locally for personal testing, or configure `APPLE_SIGNING_IDENTITY` / `APPLE_ID` notarization credentials before external distribution).

### 6. Run checks and build web bundle

```bash
npm run typecheck
npm test
npm run build
```

---

## Backend Setup (Supabase & PostgreSQL)

1. **Create a Supabase Project:** Provision a hosted Supabase project (or local Supabase stack via `supabase/config.toml`).
2. **Apply SQL Migrations in Order:** Execute the numbered migrations in `supabase/migrations/` sequentially against your PostgreSQL database:
   - `202612050001_initial_schema.sql` — Normalized schema for profiles, progression, settings, missions, XP ledger, streaks, reward claims, accountability, media exchange, and focus sessions
   - `202612050002_rls_and_triggers.sql` — Row Level Security policies, `updated_at` triggers, `xp_awarded` tamper guard, and new-user provisioning trigger
   - `202612050003_transactional_rpcs.sql` — Atomic transactional RPCs for missions, consistency, rewards, accountability, media wallet, and local import
   - `202612050004_grants.sql` — Least-privilege table/function grants (`anon` revoked, `authenticated` scoped)
   - `202612050005_audit_fixes.sql` — Historical date handling inside consistency reconciliation
   - `202612050006_reopen_today_fix.sql` — Prevents same-day mission reopen on a newly started run from triggering a false streak break
   - `202612050007_stabilization_and_backup_restore.sql` — Strict `5–30 min` daily entertainment constraint, persisted sound chime setting, `data_imports` audit table, and duplicate-safe JSON backup restoration RPC
3. **Configure Authentication:** Enable Email/Password authentication in Supabase Auth and configure your exact Site URL and Redirect URLs without wildcards:
   - Browser & Tauri dev: `http://127.0.0.1:5173/**`
   - Packaged macOS Tauri app (for email confirmation & password reset callbacks): `tauri://localhost`, `tauri://localhost/?reset=1`
4. **RLS Security Architecture:** Every user-owned table enables Row Level Security (`auth.uid() = user_id`), direct `missions.xp_awarded` mutation is blocked outside `SECURITY DEFINER` RPCs, and all progression/XP/claim/wallet state transitions validate `auth.uid()` server-side.

---

## Testing

| Suite | Command | Verified Coverage |
| --- | --- | --- |
| Unit & Component (Vitest) | `npm test` (`npx vitest run`) | 3 files, 25 tests passing (domain rules, local dates & timezone shifts, store locks, UI modals, workspace filters, backup validation) |
| TypeScript Check | `npm run typecheck` | `tsc --noEmit` passing cleanly |
| End-to-End (Playwright) | `npm run test:e2e` (`npx playwright test`) | 9 test specs covering Tests 1–12 (CRUD, duplicate XP guard, streak qualification, accountability, rewards 7–100d, time exchange & 30m cap, Focus Overlay lifecycle, backup export/restore, RLS isolation, responsive viewports). Requires `KARM_TEST_MGMT_TOKEN` at runtime for automated ephemeral test-user provisioning when email rate limits/confirmations apply. |
| SQL RLS Isolation | `supabase/tests/rls_isolation_test.sql` | Transactional SQL verification confirming `anon` denial, cross-user isolation, and XP idempotency |
| Production Build | `npm run build` | `tsc -b && vite build` |

---

## Security

- **No committed secrets:** `.env`, `.env.local`, `.env.*`, private keys, tokens, test reports, and local exports are excluded via `.gitignore`. Only `.env.example` (containing placeholder text) is tracked.
- **Least-privilege client configuration:** Frontend code uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`—never `service_role` keys or management API tokens.
- **Server-enforced ownership & invariants:** Row Level Security (`auth.uid() = user_id`) and transactional PostgreSQL RPCs enforce all XP awards, daily entertainment caps (`5–30 min`), reward claims, and cross-user isolation.
