import { useEffect, useId, useState } from 'react';
import { AlertTriangle, FileJson, ShieldCheck } from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { useKarmStore } from '@/store/useKarmStore';

function formatErr(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return 'Failed to restore JSON backup.';
}

export function BackupRestoreModal() {
  const open = useKarmStore((s) => s.backupRestoreModalOpen);
  const candidate = useKarmStore((s) => s.backupRestoreCandidate);
  const confirmBackupRestore = useKarmStore((s) => s.confirmBackupRestore);
  const dismissBackupRestore = useKarmStore((s) => s.dismissBackupRestore);

  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const replaceCheckboxId = useId();

  useEffect(() => {
    if (!open) return;
    setMode('merge');
    setReplaceConfirmed(false);
    setError(null);
    setRestoring(false);
  }, [open, candidate?.backupHash]);

  if (!open || !candidate) return null;

  const canConfirm = !restoring && (mode === 'merge' || replaceConfirmed);

  const handleRestore = async () => {
    if (!canConfirm) return;
    setError(null);
    setRestoring(true);
    try {
      await confirmBackupRestore(mode);
    } catch (err) {
      setError(formatErr(err));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={dismissBackupRestore}
      title="Restore KARM JSON Backup"
      subtitle={`Schema v${candidate.version} · Fingerprint ${candidate.backupHash.slice(0, 12)}`}
      wide
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Missions
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#B9E982]">
              {candidate.missions.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              XP Ledger
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#F5F2EA]">
              {candidate.xpTransactions.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Qualified Days
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#80D8D5]">
              {candidate.qualifiedDates.length}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Reward Claims
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#EBC47F]">
              {candidate.rewardClaimHistory.length}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#40516A] bg-[#101827] px-4 py-3 text-xs text-[#C1CAD5]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Source:{' '}
              <strong className="text-[#F5F2EA]">
                {candidate.accountEmail ?? 'Exported JSON Backup'}
              </strong>
            </span>
            {candidate.exportedAt && (
              <span className="font-numeric text-[#8995A6]">
                Exported {new Date(candidate.exportedAt).toLocaleString()}
              </span>
            )}
          </div>
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-semibold uppercase tracking-wider text-[#C1CAD5]">
            Restore Strategy
          </legend>

          <label
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-xs transition-colors ${
              mode === 'merge'
                ? 'border-[#B9E982] bg-[#202B3D] text-[#F5F2EA]'
                : 'border-[#40516A] bg-[#171E2B] text-[#C1CAD5]'
            }`}
          >
            <input
              type="radio"
              name="backup-restore-mode"
              value="merge"
              checked={mode === 'merge'}
              onChange={() => {
                setMode('merge');
                setReplaceConfirmed(false);
              }}
              className="mt-0.5 accent-[#B9E982]"
            />
            <div>
              <span className="block font-semibold text-[#B9E982]">
                Merge safely (keep existing account data)
              </span>
              <span className="mt-0.5 block text-[#B3BDCC]">
                Adds missing missions, qualified days, and reward claims while deduplicating and preserving your full XP transaction ledger.
              </span>
            </div>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 text-xs transition-colors ${
              mode === 'replace'
                ? 'border-[#E79582] bg-[#26131A] text-[#F5F2EA]'
                : 'border-[#40516A] bg-[#171E2B] text-[#C1CAD5]'
            }`}
          >
            <input
              type="radio"
              name="backup-restore-mode"
              value="replace"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
              className="mt-0.5 accent-[#E79582]"
            />
            <div>
              <span className="block font-semibold text-[#E79582]">
                Replace workspace missions, streaks & settings
              </span>
              <span className="mt-0.5 block text-[#B3BDCC]">
                Clears your current missions, qualified days, reward claims, and settings before loading the backup. XP transaction history remains preserved and deduplicated.
              </span>
            </div>
          </label>
        </fieldset>

        {mode === 'replace' && (
          <div className="flex items-start gap-3 rounded-lg border border-[#E79582]/55 bg-[#26131A] p-3.5 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E79582]" />
            <div className="flex items-start gap-2.5">
              <input
                id={replaceCheckboxId}
                type="checkbox"
                checked={replaceConfirmed}
                onChange={(e) => setReplaceConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#E79582]"
              />
              <label htmlFor={replaceCheckboxId} className="cursor-pointer text-[#F5F2EA]">
                I explicitly confirm overwriting my existing workspace missions, streak history, and settings with this backup.
              </label>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-lg border border-[#40516A] bg-[#101827] px-4 py-3 text-xs text-[#C1CAD5]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B9E982]" />
          <span>
            Duplicate imports of the exact same backup fingerprint are blocked automatically on the server, and XP balances are recalculated deterministically from the immutable ledger.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#E79582]/50 bg-[#28161C] px-4 py-3 text-xs text-[#E79582]"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[#40516A] pt-4">
          <button
            type="button"
            disabled={restoring}
            onClick={dismissBackupRestore}
            className="rounded-md border border-[#40516A] bg-[#24354C] px-4 py-2 text-xs font-medium text-[#C1CAD5] hover:bg-[#30445D] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => void handleRestore()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-4 py-2 text-xs font-semibold text-[#0B1220] hover:bg-[#C9F09C] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileJson className="h-3.5 w-3.5" />
            {restoring ? 'Restoring...' : 'Confirm Restore'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
