import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Download, FileUp, LogOut, RefreshCw, Upload, Volume2 } from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { getLocalDateKey } from '@/lib/date';
import { importService } from '@/services/import.service';
import { useKarmStore } from '@/store/useKarmStore';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function SettingsModal() {
  const open = useKarmStore((s) => s.settingsOpen);
  const settings = useKarmStore((s) => s.settings);
  const authUser = useKarmStore((s) => s.authUser);

  const setSettingsOpen = useKarmStore((s) => s.setSettingsOpen);
  const updateSettings = useKarmStore((s) => s.updateSettings);
  const hydrateUserData = useKarmStore((s) => s.hydrateUserData);
  const openLocalImportModal = useKarmStore((s) => s.openLocalImportModal);
  const openBackupRestoreModal = useKarmStore((s) => s.openBackupRestoreModal);
  const signOut = useKarmStore((s) => s.signOut);

  const [userName, setUserName] = useState(settings.userName);
  const [defaultFocusMinutes, setDefaultFocusMinutes] = useState(
    settings.defaultFocusMinutes
  );
  const [dailyLimitMinutes, setDailyLimitMinutes] = useState(
    settings.dailyEntertainmentLimitMinutes
  );
  const [timezone, setTimezone] = useState(settings.timezone);
  const [donationCommitment, setDonationCommitment] = useState(
    settings.donationCommitment
  );
  const [soundChimeEnabled, setSoundChimeEnabled] = useState(
    settings.soundChimeEnabled
  );
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const focusId = useId();
  const limitId = useId();
  const timezoneId = useId();
  const chimeId = useId();
  const donationId = useId();

  const timezoneOptions = useMemo(() => {
    const set = new Set(COMMON_TIMEZONES);
    if (settings.timezone) set.add(settings.timezone);
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (localTz) set.add(localTz);
    } catch {
      // Ignore if Intl fails
    }
    return Array.from(set);
  }, [settings.timezone]);

  useEffect(() => {
    if (!open) return;
    setUserName(settings.userName);
    setDefaultFocusMinutes(settings.defaultFocusMinutes);
    setDailyLimitMinutes(settings.dailyEntertainmentLimitMinutes);
    setTimezone(settings.timezone);
    setDonationCommitment(settings.donationCommitment);
    setSoundChimeEnabled(settings.soundChimeEnabled);
    setRestoreError(null);
  }, [open, settings]);

  const handleExportJson = () => {
    const state = useKarmStore.getState();
    const payload = importService.buildExportPayload({
      accountEmail: state.authUser?.email ?? null,
      settings: state.settings,
      lifetimeXp: state.lifetimeXp,
      availableXp: state.availableXp,
      longestStreak: state.longestStreak,
      qualifiedDates: state.qualifiedDates,
      missions: state.missions,
      xpTransactions: state.xpTransactions,
      rewardClaimHistory: state.rewardClaimHistory,
      accountabilityHistory: state.accountabilityHistory,
      focusHistory: state.focusHistory,
      wallet: state.wallet,
      currentCycle: state.currentCycle,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karm-export-${getLocalDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleBackupFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    try {
      const text = await file.text();
      const inspection = await importService.parseAndValidateBackupJson(text);
      setSettingsOpen(false);
      openBackupRestoreModal(inspection);
    } catch (err) {
      setRestoreError(
        err instanceof Error ? err.message : 'Unable to validate JSON backup file.'
      );
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings({
        userName: userName.trim(),
        defaultFocusMinutes: Math.max(5, Math.min(180, defaultFocusMinutes || 25)),
        dailyEntertainmentLimitMinutes: Math.max(5, Math.min(30, dailyLimitMinutes || 30)),
        timezone,
        donationCommitment: donationCommitment.trim(),
        soundChimeEnabled,
      });
      setSettingsOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => setSettingsOpen(false)}
      title="KARM Settings"
      subtitle="Personalize your daily workspace, focus cadence, and accountability commitment."
      wide
    >
      <form onSubmit={handleSave} className="space-y-6">
        <section className="space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-[#B9E982]">
            Workspace Preferences
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={nameId} className="block text-xs font-medium text-[#C1CAD5]">
                Preferred Name
              </label>
              <input
                id={nameId}
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Optional"
                className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0]"
              />
            </div>

            <div>
              <label htmlFor={timezoneId} className="block text-xs font-medium text-[#C1CAD5]">
                Timezone
              </label>
              <select
                id={timezoneId}
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 text-sm text-[#F5F2EA]"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={focusId} className="block text-xs font-medium text-[#C1CAD5]">
                Default Focus (min)
              </label>
              <input
                id={focusId}
                type="number"
                min={5}
                max={180}
                step={5}
                value={defaultFocusMinutes}
                onChange={(e) => setDefaultFocusMinutes(Number(e.target.value) || 25)}
                className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 font-numeric text-sm text-[#F5F2EA]"
              />
            </div>

            <div>
              <label htmlFor={limitId} className="block text-xs font-medium text-[#C1CAD5]">
                Daily Media Cap (5–30 min)
              </label>
              <input
                id={limitId}
                type="number"
                min={5}
                max={30}
                step={5}
                value={dailyLimitMinutes}
                onChange={(e) => setDailyLimitMinutes(Number(e.target.value) || 30)}
                className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 font-numeric text-sm text-[#F5F2EA]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-[#40516A] bg-[#101827] px-3.5 py-2.5 text-xs">
            <input
              id={chimeId}
              type="checkbox"
              checked={soundChimeEnabled}
              onChange={(e) => setSoundChimeEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#B9E982]"
            />
            <label htmlFor={chimeId} className="flex cursor-pointer items-center gap-2 text-[#F5F2EA]">
              <Volume2 className="h-3.5 w-3.5 text-[#B9E982]" />
              Play subtle audio chime when focus or entertainment timers finish
            </label>
          </div>
        </section>

        <section className="space-y-3 border-t border-[#40516A] pt-5">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-[#EBC47F]">
              Accountability Give-Back Commitment
            </h2>
            <p className="mt-1 text-xs text-[#C1CAD5]">
              Pre-specify the charitable donation amount for Obligation 03 if a streak breaks. If left blank, KARM will ask you to specify an amount when a recovery protocol starts.
            </p>
          </div>
          <div>
            <label htmlFor={donationId} className="block text-xs font-medium text-[#C1CAD5]">
              Charitable Donation Amount
            </label>
            <input
              id={donationId}
              type="text"
              value={donationCommitment}
              onChange={(e) => setDonationCommitment(e.target.value)}
              placeholder="e.g. ₹500 to local shelter or $25 food bank"
              className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0]"
            />
          </div>
        </section>

        <section className="space-y-3 border-t border-[#40516A] pt-5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-[#80D8D5]">
            Authenticated Account & Sync
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#40516A] bg-[#101827] px-4 py-3 text-xs">
            <div>
              <span className="block text-[#93A0B0]">Signed in as</span>
              <span className="font-medium text-[#F5F2EA]">
                {authUser?.email ?? 'Authenticated User'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3 py-1.5 font-medium text-[#F5F2EA] hover:bg-[#30445D]"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Upload KARM JSON backup file"
                onChange={(e) => void handleBackupFileSelect(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3 py-1.5 font-medium text-[#F5F2EA] hover:bg-[#30445D]"
              >
                <FileUp className="h-3.5 w-3.5" />
                Restore JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  openLocalImportModal();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3 py-1.5 font-medium text-[#F5F2EA] hover:bg-[#30445D]"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Local
              </button>
              {authUser && (
                <button
                  type="button"
                  onClick={() => void hydrateUserData(authUser, false)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3 py-1.5 font-medium text-[#F5F2EA] hover:bg-[#30445D]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync Now
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  void signOut();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E79582]/45 bg-[#28161C] px-3 py-1.5 font-medium text-[#E79582] hover:bg-[#341D25]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          </div>
          {restoreError && (
            <div
              role="alert"
              className="rounded-lg border border-[#E79582]/50 bg-[#28161C] px-4 py-2.5 text-xs text-[#E79582]"
            >
              {restoreError}
            </div>
          )}
          <p className="text-xs text-[#93A0B0]">
            All missions, XP transactions, streaks, accountability records, and reward archives are stored per account in PostgreSQL with Row Level Security. Milestone rewards are fixed system rules.
          </p>
        </section>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#40516A] pt-4">
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="rounded-md border border-[#40516A] bg-[#24354C] px-4 py-2 text-sm font-medium text-[#C1CAD5] hover:bg-[#30445D]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#B9E982] px-5 py-2 text-sm font-semibold text-[#0B1220] hover:bg-[#C9F09C] disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
