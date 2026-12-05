import { useId, useState } from 'react';
import { DatabaseZap, Download, ShieldCheck } from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { importService } from '@/services/import.service';
import { useKarmStore } from '@/store/useKarmStore';

export function LocalImportModal() {
  const open = useKarmStore((s) => s.localImportModalOpen);
  const candidate = useKarmStore((s) => s.localImportCandidate);
  const confirmLocalImport = useKarmStore((s) => s.confirmLocalImport);
  const dismissLocalImport = useKarmStore((s) => s.dismissLocalImport);

  const [includeSample, setIncludeSample] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sampleCheckboxId = useId();

  if (!open || !candidate) return null;

  const handleDownloadBackup = () => {
    importService.downloadBackup(candidate.rawJson);
  };

  const handleImport = async () => {
    setError(null);
    setImporting(true);
    try {
      await confirmLocalImport(includeSample);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import local data.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={dismissLocalImport}
      title="Import Local KARM Data"
      subtitle="We detected existing local browser data on this device. Review what will be imported into your authenticated account."
      wide
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Your Missions
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#B9E982]">
              {candidate.customMissionCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Sample Missions
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#93A0B0]">
              {candidate.sampleMissionCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              XP Ledger
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#F5F2EA]">
              {candidate.transactionCount}
            </p>
          </div>
          <div className="rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <span className="text-[11px] uppercase tracking-wider text-[#C1CAD5]">
              Reward Claims
            </span>
            <p className="font-numeric mt-1 text-xl font-semibold text-[#EBC47F]">
              {candidate.rewardClaimsCount}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#40516A] bg-[#101827] p-4 text-xs leading-relaxed text-[#C1CAD5]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B9E982]" />
            <p>
              To protect your account integrity, starter sample missions and sample balances are{' '}
              <strong className="text-[#F5F2EA]">excluded by default</strong>. This one-time import runs inside a single PostgreSQL transaction and deduplicates XP transactions automatically.
            </p>
          </div>
        </div>

        {candidate.sampleMissionCount > 0 && (
          <div className="flex items-start gap-3 rounded-lg border border-[#40516A] bg-[#24354C] p-3.5">
            <input
              id={sampleCheckboxId}
              type="checkbox"
              checked={includeSample}
              onChange={(e) => setIncludeSample(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#B9E982]"
            />
            <label htmlFor={sampleCheckboxId} className="cursor-pointer text-xs text-[#C1CAD5]">
              <span className="block font-semibold text-[#F5F2EA]">
                Also import starter sample missions & sample streak history
              </span>
              Leave unchecked if you want a clean personal ledger containing only your own custom missions.
            </label>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[#E79582]/50 bg-[#28161C] px-4 py-3 text-xs text-[#E79582]"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#40516A] pt-4">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3.5 py-2 text-xs font-medium text-[#F5F2EA] hover:bg-[#30445D]"
          >
            <Download className="h-3.5 w-3.5" />
            Download Local Backup
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={importing}
              onClick={dismissLocalImport}
              className="rounded-md border border-[#40516A] px-3.5 py-2 text-xs font-medium text-[#C1CAD5] hover:bg-[#24354C]"
            >
              Skip (Start Fresh)
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-4 py-2 text-xs font-semibold text-[#0B1220] hover:bg-[#C9F09C] disabled:opacity-50"
            >
              <DatabaseZap className="h-3.5 w-3.5" />
              {importing ? 'Importing...' : 'Import Into Account'}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
