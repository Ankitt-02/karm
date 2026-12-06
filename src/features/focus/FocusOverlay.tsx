import { useEffect, useId, useRef } from 'react';
import { Anchor, CheckCircle2, Pause, Play, Plus, RotateCcw, Square, X } from 'lucide-react';
import { MISSION_XP_REWARD } from '@/lib/constants';
import { formatDurationMMSS } from '@/lib/date';
import { useKarmStore } from '@/store/useKarmStore';

export function FocusOverlay() {
  const open = useKarmStore((s) => s.focusOverlayOpen);
  const focus = useKarmStore((s) => s.focus);
  const missions = useKarmStore((s) => s.missions);

  const setFocusOverlayOpen = useKarmStore((s) => s.setFocusOverlayOpen);
  const toggleFocusRunning = useKarmStore((s) => s.toggleFocusRunning);
  const stopFocusSession = useKarmStore((s) => s.stopFocusSession);
  const resetFocusTimer = useKarmStore((s) => s.resetFocusTimer);
  const extendFocusTimer = useKarmStore((s) => s.extendFocusTimer);
  const setFocusObjective = useKarmStore((s) => s.setFocusObjective);
  const completeMission = useKarmStore((s) => s.completeMission);
  const dismissFocusCompletionPrompt = useKarmStore((s) => s.dismissFocusCompletionPrompt);
  const inFlightActions = useKarmStore((s) => s.inFlightActions);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const objectiveId = useId();

  const mission = focus.missionId
    ? missions.find((m) => m.id === focus.missionId) ?? null
    : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && mission && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if ((!open || !mission) && dialog.open) {
      dialog.close();
    }
  }, [open, mission]);

  useEffect(() => {
    if (!open || !mission) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
      setFocusOverlayOpen(false);
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      if (dialog.open) {
        dialog.close();
      } else {
        setFocusOverlayOpen(false);
      }
    };
    dialog.addEventListener('close', onClose);
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('close', onClose);
      dialog.removeEventListener('cancel', onCancel);
    };
  }, [open, mission, setFocusOverlayOpen]);

  if (!open || !mission) return null;

  const progress =
    focus.totalSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((focus.totalSeconds - focus.remainingSeconds) / focus.totalSeconds) * 100
          )
        )
      : 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="dialog-wide overflow-hidden border-[#354256] bg-[#0B0D14] text-[#F5F1E8]"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex flex-col bg-[#0B0D14] px-6 py-6 text-[#F5F1E8] sm:px-8 sm:py-8">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-[#40516A] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#B9E982]" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B9E982]">
              KARM Focus Sanctuary
            </span>
            {mission.isAnchor && (
              <span className="inline-flex items-center gap-1 rounded bg-[#B9E982] px-2 py-0.5 text-[11px] font-semibold text-[#0B1220]">
                <Anchor className="h-2.5 w-2.5" />
                Daily Anchor
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Minimize focus sanctuary"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#1B2940] px-2.5 py-1 text-xs text-[#C1CAD5] transition-colors hover:bg-[#24354C] hover:text-[#F5F2EA]"
          >
            <X className="h-3.5 w-3.5" />
            Minimize
          </button>
        </div>

        {/* Mission Title & Objective */}
        <div className="mt-6 space-y-4">
          <div>
            <span className="rounded bg-[#24354C] px-2.5 py-0.5 text-[11px] font-medium text-[#C1CAD5]">
              {mission.category}
            </span>
            <h1
              id={titleId}
              className="font-editorial mt-2.5 text-2xl leading-tight text-[#F5F2EA] sm:text-3xl"
            >
              {mission.title}
            </h1>
          </div>

          <div>
            <label
              htmlFor={objectiveId}
              className="block text-[11px] font-medium uppercase tracking-wider text-[#C1CAD5]"
            >
              Session objective
            </label>
            <input
              id={objectiveId}
              type="text"
              value={focus.objective}
              onChange={(e) => setFocusObjective(e.target.value)}
              placeholder="Define your singular goal for this focus block..."
              className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#1B2940] px-3.5 py-2 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
            />
          </div>
        </div>

        {/* Countdown Display */}
        <div className="my-8 flex flex-col items-center justify-center rounded-xl border border-[#40516A] bg-[#1B2940] px-6 py-8">
          <div className="font-numeric text-6xl font-semibold tracking-tight text-[#F5F2EA] sm:text-7xl">
            {formatDurationMMSS(focus.remainingSeconds)}
          </div>

          <div className="mt-5 h-2 w-full max-w-sm overflow-hidden rounded-full bg-[#101827]">
            <div
              className="h-full rounded-full bg-[#B9E982] transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>

          <p className="mt-2.5 font-numeric text-xs text-[#C1CAD5]">
            {Math.round(progress)}% of {Math.round(focus.totalSeconds / 60)}-minute block
          </p>

          {/* Timer Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={toggleFocusRunning}
              className="inline-flex items-center gap-2 rounded-md bg-[#F5F2EA] px-5 py-2.5 text-sm font-semibold text-[#0B1220] transition-colors hover:bg-[#C1CAD5]"
            >
              {focus.isRunning ? (
                <>
                  <Pause className="h-4 w-4" />
                  Pause Session
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  {focus.remainingSeconds < focus.totalSeconds ? 'Resume Session' : 'Start Focus'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => extendFocusTimer(5)}
              className="inline-flex items-center gap-1 rounded-md border border-[#40516A] bg-[#24354C] px-3.5 py-2.5 font-numeric text-xs text-[#F5F2EA] transition-colors hover:bg-[#30445D]"
            >
              <Plus className="h-3.5 w-3.5" />
              5 min
            </button>

            <button
              type="button"
              onClick={() => extendFocusTimer(10)}
              className="inline-flex items-center gap-1 rounded-md border border-[#40516A] bg-[#24354C] px-3.5 py-2.5 font-numeric text-xs text-[#F5F2EA] transition-colors hover:bg-[#30445D]"
            >
              <Plus className="h-3.5 w-3.5" />
              10 min
            </button>

            <button
              type="button"
              onClick={() => void resetFocusTimer()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#40516A] bg-[#24354C] px-3.5 py-2.5 text-xs text-[#F5F2EA] transition-colors hover:bg-[#30445D]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={() => void stopFocusSession()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E79582]/45 bg-[#26131A] px-3.5 py-2.5 text-xs font-medium text-[#E79582] transition-colors hover:bg-[#3A1C26]"
            >
              <Square className="h-3.5 w-3.5" />
              Stop Session
            </button>
          </div>
        </div>

        {/* Session Ended Confirmation */}
        {focus.completedPromptOpen && (
          <div
            role="status"
            className="mb-5 rounded-lg border border-[#B9E982]/55 bg-[#24354C] p-4 text-sm"
          >
            <p className="font-medium text-[#F5F2EA]">
              Focus timer finished. Did you complete this mission?
            </p>
            <p className="mt-1 text-xs text-[#C1CAD5]">
              KARM never auto-completes work—confirm below to claim +{MISSION_XP_REWARD} XP, or add more time to continue.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => completeMission(mission.id)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-3.5 py-1.5 text-xs font-semibold text-[#0B1220] hover:bg-[#C9F09C]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm & Complete (+{MISSION_XP_REWARD} XP)
              </button>
              <button
                type="button"
                onClick={() => extendFocusTimer(10)}
                className="rounded-md border border-[#40516A] bg-[#1B2940] px-3 py-1.5 text-xs text-[#F5F2EA] hover:bg-[#30445D]"
              >
                Add 10 min
              </button>
              <button
                type="button"
                onClick={dismissFocusCompletionPrompt}
                className="rounded-md px-3 py-1.5 text-xs text-[#C1CAD5] hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Explicit Mission Completion Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#40516A] pt-4">
          <p className="text-xs text-[#C1CAD5]">
            Completed mission awards{' '}
            <span className="font-numeric font-semibold text-[#B9E982]">
              +{MISSION_XP_REWARD} XP
            </span>
            .
          </p>
          <button
            type="button"
            disabled={Boolean(inFlightActions[`complete:${mission.id}`])}
            onClick={() => void completeMission(mission.id)}
            className="inline-flex items-center gap-2 rounded-md bg-[#B9E982] px-4 py-2 text-xs font-semibold text-[#0B1220] transition-colors hover:bg-[#C9F09C] disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            Complete Mission (+{MISSION_XP_REWARD} XP)
          </button>
        </div>
      </div>
    </dialog>
  );
}
