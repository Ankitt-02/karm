import { useEffect, useId, useState, type FormEvent } from 'react';
import { Check, Dumbbell, HeartHandshake, ShieldAlert } from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { formatShortDate, formatTimeShort } from '@/lib/date';
import { useKarmStore } from '@/store/useKarmStore';

export function AccountabilityModal() {
  const open = useKarmStore((s) => s.accountabilityModalOpen);
  const protocol = useKarmStore((s) => s.activeAccountabilityProtocol);
  const accountabilityHistory = useKarmStore((s) => s.accountabilityHistory);

  const setAccountabilityModalOpen = useKarmStore((s) => s.setAccountabilityModalOpen);
  const togglePushupsObligation = useKarmStore((s) => s.togglePushupsObligation);
  const togglePullupsObligation = useKarmStore((s) => s.togglePullupsObligation);
  const setProtocolDonationAmount = useKarmStore((s) => s.setProtocolDonationAmount);
  const confirmDonationObligation = useKarmStore((s) => s.confirmDonationObligation);

  const [donationDraft, setDonationDraft] = useState('');
  const [editingAmount, setEditingAmount] = useState(false);
  const donationInputId = useId();

  useEffect(() => {
    if (protocol) {
      setDonationDraft(protocol.donationAmount);
      setEditingAmount(!protocol.donationAmount);
    }
  }, [protocol]);

  const handleSaveAmount = (e: FormEvent) => {
    e.preventDefault();
    if (!donationDraft.trim()) return;
    setProtocolDonationAmount(donationDraft);
    setEditingAmount(false);
  };

  if (!protocol && accountabilityHistory.length === 0) return null;

  const completedCount = protocol
    ? [
        protocol.pushupsCompletedAt,
        protocol.pullupsCompletedAt,
        protocol.donationCompletedAt,
      ].filter(Boolean).length
    : 0;

  return (
    <ModalDialog
      open={open}
      onClose={() => setAccountabilityModalOpen(false)}
      title="Consistency was broken."
      subtitle="Every commitment has a consequence. Complete your recovery protocol and begin building again."
      wide
      tone="burgundy"
    >
      <div className="space-y-6">
        {protocol ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E79582]/45 bg-[#341A23] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#E79582]" />
                <span className="text-[#F5F1E8]">
                  <strong className="font-numeric text-[#E79582]">
                    {protocol.brokenStreakLength}-day
                  </strong>{' '}
                  consistency streak ended after{' '}
                  <span className="font-numeric text-[#EBC47F]">
                    {formatShortDate(protocol.brokenAfterDate)}
                  </span>
                  . Active reward cycle reset; lifetime XP & claimed archive preserved.
                </span>
              </div>
              <span className="font-numeric font-semibold text-[#E79582]">
                {completedCount}/3 obligations
              </span>
            </div>

            <div className="space-y-3">
              {/* 01 — 20 PUSH-UPS */}
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  protocol.pushupsCompletedAt
                    ? 'border-[#B9E982]/50 bg-[#172725]'
                    : 'border-[#6E3847] bg-[#341A23]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E79582]/45 bg-[#26131A] text-[#E79582]">
                      <Dumbbell className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="font-numeric text-xs font-semibold tracking-wider text-[#E79582]">
                        01 — 20 PUSH-UPS
                      </p>
                      <p className="mt-0.5 text-xs text-[#B3BDCC]">
                        Complete 20 strict push-ups and confirm manually once finished.
                      </p>
                      {protocol.pushupsCompletedAt && (
                        <p className="font-numeric mt-1 text-[11px] text-[#B9E982]">
                          Completed {formatTimeShort(protocol.pushupsCompletedAt)}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void togglePushupsObligation()}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                      protocol.pushupsCompletedAt
                        ? 'border border-[#B9E982]/50 bg-[#B9E982] text-[#0B0D14]'
                        : 'bg-[#E79582] text-[#0B0D14] hover:bg-[#F0AA99]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {protocol.pushupsCompletedAt ? 'Completed' : 'Mark Complete'}
                  </button>
                </div>
              </div>

              {/* 02 — 10 PULL-UPS */}
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  protocol.pullupsCompletedAt
                    ? 'border-[#B9E982]/50 bg-[#172725]'
                    : 'border-[#6E3847] bg-[#341A23]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E79582]/45 bg-[#26131A] text-[#E79582]">
                      <Dumbbell className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="font-numeric text-xs font-semibold tracking-wider text-[#E79582]">
                        02 — 10 PULL-UPS
                      </p>
                      <p className="mt-0.5 text-xs text-[#B3BDCC]">
                        Complete 10 full-range pull-ups and confirm manually once finished.
                      </p>
                      {protocol.pullupsCompletedAt && (
                        <p className="font-numeric mt-1 text-[11px] text-[#B9E982]">
                          Completed {formatTimeShort(protocol.pullupsCompletedAt)}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void togglePullupsObligation()}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                      protocol.pullupsCompletedAt
                        ? 'border border-[#B9E982]/50 bg-[#B9E982] text-[#0B0D14]'
                        : 'bg-[#E79582] text-[#0B0D14] hover:bg-[#F0AA99]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {protocol.pullupsCompletedAt ? 'Completed' : 'Mark Complete'}
                  </button>
                </div>
              </div>

              {/* 03 — GIVE BACK */}
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  protocol.donationCompletedAt
                    ? 'border-[#B9E982]/50 bg-[#172725]'
                    : 'border-[#6E3847] bg-[#341A23]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#EBC47F]/45 bg-[#28161C] text-[#EBC47F]">
                      <HeartHandshake className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="font-numeric text-xs font-semibold tracking-wider text-[#EBC47F]">
                        03 — GIVE BACK
                      </p>
                      <p className="mt-0.5 text-xs text-[#C1CAD5]">
                        Make a charitable donation to people in need, then confirm manually after it has been made.
                      </p>
                      {protocol.donationAmount && !editingAmount && (
                        <p className="mt-1.5 text-xs text-[#F5F2EA]">
                          Committed amount:{' '}
                          <span className="font-numeric font-semibold text-[#EBC47F]">
                            {protocol.donationAmount}
                          </span>{' '}
                          <button
                            type="button"
                            onClick={() => setEditingAmount(true)}
                            className="ml-1.5 text-[11px] text-[#C1CAD5] underline hover:text-[#F5F2EA]"
                          >
                            Edit
                          </button>
                        </p>
                      )}
                      {protocol.donationCompletedAt && (
                        <p className="font-numeric mt-1 text-[11px] text-[#B9E982]">
                          Donation confirmed {formatTimeShort(protocol.donationCompletedAt)}
                        </p>
                      )}
                    </div>
                  </div>

                  {protocol.donationAmount && !editingAmount && (
                    <button
                      type="button"
                      onClick={confirmDonationObligation}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                        protocol.donationCompletedAt
                          ? 'border border-[#B9E982]/45 bg-[#B9E982] text-[#0B1220]'
                          : 'bg-[#EBC47F] text-[#1A141E] hover:bg-[#F3D299]'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {protocol.donationCompletedAt
                        ? 'Donation Confirmed'
                        : 'Confirm Donation Made'}
                    </button>
                  )}
                </div>

                {(!protocol.donationAmount || editingAmount) && (
                  <form
                    onSubmit={handleSaveAmount}
                    className="mt-3 flex flex-wrap items-end gap-2.5 border-t border-[#7A424E]/60 pt-3"
                  >
                    <div className="min-w-[200px] flex-1">
                      <label
                        htmlFor={donationInputId}
                        className="block text-[11px] font-semibold uppercase tracking-wider text-[#EBC47F]"
                      >
                        Specify donation amount to activate obligation
                      </label>
                      <input
                        id={donationInputId}
                        type="text"
                        required
                        value={donationDraft}
                        onChange={(e) => setDonationDraft(e.target.value)}
                        placeholder="e.g. ₹500, $25, or meal sponsorship"
                        className="mt-1.5 w-full rounded-md border border-[#7A424E] bg-[#201116] px-3 py-1.5 text-xs text-[#F5F2EA] placeholder:text-[#93A0B0]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-md bg-[#EBC47F] px-3.5 py-2 text-xs font-semibold text-[#1A141E] hover:bg-[#F3D299]"
                    >
                      Save Amount
                    </button>
                  </form>
                )}
              </div>
            </div>

            <p className="text-xs text-[#C1CAD5]">
              Your Daily Workspace remains fully available while this protocol is active. Qualify today’s Daily Anchors whenever you are ready to begin your next streak.
            </p>
          </>
        ) : (
          <p className="text-sm text-[#C1CAD5]">No active recovery obligations pending.</p>
        )}

        {accountabilityHistory.length > 0 && (
          <section className="border-t border-[#7A424E]/60 pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-[#C1CAD5]">
              Completed Recovery History
            </h2>
            <ul className="mt-2.5 divide-y divide-[#7A424E]/45">
              {accountabilityHistory.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#F5F2EA]">
                      {item.brokenStreakLength}-day streak break
                    </span>
                    <span className="ml-2 text-[#C1CAD5]">
                      · 20 push-ups · 10 pull-ups · {item.donationAmount}
                    </span>
                  </div>
                  <span className="font-numeric text-[#B9E982]">
                    Resolved {item.resolvedAt ? formatTimeShort(item.resolvedAt) : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex justify-end border-t border-[#7A424E]/60 pt-4">
          <button
            type="button"
            onClick={() => setAccountabilityModalOpen(false)}
            className="rounded-md border border-[#7A424E] bg-[#341D25] px-4 py-2 text-xs font-medium text-[#F5F2EA] hover:bg-[#42252F]"
          >
            Return to Workspace
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
