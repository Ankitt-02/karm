import { useState } from 'react';
import {
  Anchor,
  Calendar,
  Check,
  Clock,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import { MISSED_MISSION_XP_PENALTY, MISSION_XP_REWARD } from '@/lib/constants';
import { formatDurationMMSS, formatEditorialDate } from '@/lib/date';
import { useKarmStore } from '@/store/useKarmStore';

export function MissionDetailModal() {
  const inspectingMissionId = useKarmStore((s) => s.inspectingMissionId);
  const missions = useKarmStore((s) => s.missions);
  const focusHistory = useKarmStore((s) => s.focusHistory);
  const inFlightActions = useKarmStore((s) => s.inFlightActions);
  const closeMissionDetails = useKarmStore((s) => s.closeMissionDetails);
  const openEditMissionModal = useKarmStore((s) => s.openEditMissionModal);
  const startMission = useKarmStore((s) => s.startMission);
  const completeMission = useKarmStore((s) => s.completeMission);
  const reopenMission = useKarmStore((s) => s.reopenMission);
  const deleteMission = useKarmStore((s) => s.deleteMission);
  const toggleAnchor = useKarmStore((s) => s.toggleAnchor);

  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const mission = inspectingMissionId
    ? missions.find((m) => m.id === inspectingMissionId) ?? null
    : null;

  const isBusy = mission
    ? Boolean(
        inFlightActions[`complete:${mission.id}`] ||
          inFlightActions[`delete:${mission.id}`],
      )
    : false;

  const missionFocusRuns = mission
    ? focusHistory.filter((item) => item.missionId === mission.id)
    : [];

  const handleClose = () => {
    setConfirmingDelete(false);
    closeMissionDetails();
  };

  return (
    <ModalDialog
      open={Boolean(mission)}
      onClose={handleClose}
      title={mission?.title ?? 'Mission details'}
      subtitle={
        mission
          ? `${mission.category} · ${formatEditorialDate(mission.scheduledDate)}`
          : undefined
      }
      wide
    >
      {mission && (
        <div className="space-y-5">
          {/* Status & XP badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md border px-2.5 py-1 text-xs font-semibold uppercase tracking-wider ${
                mission.status === 'missed'
                  ? 'border-[#E79582]/50 bg-[#4A2029] text-[#E79582]'
                  : mission.status === 'completed'
                    ? 'border-[#B9E982]/45 bg-[#B9E982]/14 text-[#B9E982]'
                    : mission.status === 'in_progress'
                      ? 'border-[#80D8D5]/45 bg-[#80D8D5]/14 text-[#80D8D5]'
                      : 'border-[#354256] bg-[#202B3D] text-[#B3BDCC]'
              }`}
            >
              {mission.status === 'missed'
                ? 'Missed'
                : mission.status === 'in_progress'
                  ? 'In progress'
                  : mission.status === 'completed'
                    ? 'Completed'
                    : 'Pending'}
            </span>

            {mission.seriesId && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#B6A0F5]/45 bg-[#181A38] px-2.5 py-1 text-xs font-medium text-[#B6A0F5]">
                <Repeat className="h-3 w-3" />
                Daily Recurring
              </span>
            )}

            {mission.isAnchor && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#EBC47F]/45 bg-[#EBC47F]/14 px-2.5 py-1 text-xs font-medium text-[#EBC47F]">
                <Anchor className="h-3 w-3" />
                Daily Anchor
              </span>
            )}

            <span
              className={`rounded-md border px-2.5 py-1 font-numeric text-xs font-medium ${
                mission.status === 'missed'
                  ? 'border-[#E79582]/45 bg-[#26131A] text-[#E79582]'
                  : mission.xpAwarded
                    ? 'border-[#B9E982]/35 bg-[#101522] text-[#B9E982]'
                    : 'border-[#354256] bg-[#101522] text-[#B3BDCC]'
              }`}
            >
              {mission.status === 'missed'
                ? `-${MISSED_MISSION_XP_PENALTY} XP penalty applied`
                : mission.xpAwarded
                  ? `+${MISSION_XP_REWARD} XP credited`
                  : `+${MISSION_XP_REWARD} XP on completion`}
            </span>
          </div>

          {/* Description */}
          <div className="rounded-lg border border-[#354256] bg-[#101522] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8995A6]">
              Objective & Notes
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#F5F1E8]">
              {mission.description?.trim()
                ? mission.description
                : 'No description provided for this mission.'}
            </p>
          </div>

          {/* Metadata grid */}
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-[#354256] bg-[#202B3D] p-3">
              <dt className="flex items-center gap-1 text-[#8995A6]">
                <Calendar className="h-3 w-3" />
                Scheduled
              </dt>
              <dd className="mt-1 font-numeric font-medium text-[#F5F1E8]">
                {mission.scheduledDate}
              </dd>
            </div>
            <div className="rounded-lg border border-[#354256] bg-[#202B3D] p-3">
              <dt className="flex items-center gap-1 text-[#8995A6]">
                <Clock className="h-3 w-3" />
                Focus Target
              </dt>
              <dd className="mt-1 font-numeric font-medium text-[#F5F1E8]">
                {mission.focusMinutes} min
              </dd>
            </div>
            <div className="rounded-lg border border-[#354256] bg-[#202B3D] p-3">
              <dt className="text-[#8995A6]">Created</dt>
              <dd className="mt-1 font-numeric font-medium text-[#B3BDCC]">
                {new Date(mission.createdAt).toLocaleDateString()}
              </dd>
            </div>
            <div className="rounded-lg border border-[#354256] bg-[#202B3D] p-3">
              <dt className="text-[#8995A6]">Completed</dt>
              <dd className="mt-1 font-numeric font-medium text-[#B3BDCC]">
                {mission.completedAt
                  ? new Date(mission.completedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '—'}
              </dd>
            </div>
          </dl>

          {/* Focus runs for this mission */}
          <div className="rounded-lg border border-[#354256] bg-[#101522] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8995A6]">
              Focus Sessions ({missionFocusRuns.length})
            </p>
            {missionFocusRuns.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#8995A6]">
                No focus sessions recorded for this mission yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {missionFocusRuns.slice(0, 5).map((run) => (
                  <li
                    key={run.id}
                    className="flex items-center justify-between rounded border border-[#354256]/60 bg-[#171E2B] px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-[#B3BDCC]">
                      {new Date(run.startedAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="font-numeric text-[#80D8D5]">
                      {formatDurationMMSS(run.elapsedSeconds)} /{' '}
                      {Math.round(run.durationSeconds / 60)}m · {run.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Primary actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#354256] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {mission.status === 'missed' ? (
                <span className="rounded-md border border-[#E79582]/40 bg-[#26131A] px-3 py-1.5 text-xs text-[#E79582]">
                  Historical missed record — deleting does not reverse the -{MISSED_MISSION_XP_PENALTY} XP ledger penalty.
                </span>
              ) : mission.status !== 'completed' ? (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void startMission(mission.id, true);
                      handleClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#80D8D5] px-3 py-1.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#9BE4E1] disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start focus
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void completeMission(mission.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-3 py-1.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#CBEF9C] disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Complete
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    void reopenMission(mission.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#354256] bg-[#202B3D] px-3 py-1.5 text-xs font-medium text-[#F5F1E8] hover:bg-[#29374B] disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reopen mission
                </button>
              )}

              {mission.status !== 'missed' && (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      void toggleAnchor(mission.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#354256] bg-[#202B3D] px-3 py-1.5 text-xs font-medium text-[#B3BDCC] hover:bg-[#29374B] hover:text-[#F5F1E8] disabled:opacity-60"
                  >
                    <Anchor className="h-3.5 w-3.5" />
                    {mission.isAnchor ? 'Remove Anchor' : 'Set Anchor'}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const id = mission.id;
                      handleClose();
                      openEditMissionModal(id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#354256] bg-[#202B3D] px-3 py-1.5 text-xs font-medium text-[#B3BDCC] hover:bg-[#29374B] hover:text-[#F5F1E8] disabled:opacity-60"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </>
              )}
            </div>

            {confirmingDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-md border border-[#354256] bg-[#202B3D] px-2.5 py-1.5 text-xs text-[#B3BDCC] hover:bg-[#29374B]"
                >
                  Keep
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    void deleteMission(mission.id);
                    handleClose();
                  }}
                  className="rounded-md bg-[#E79582] px-3 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#EFAA99] disabled:opacity-60"
                >
                  Confirm Delete
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E79582]/40 bg-[#E79582]/12 px-3 py-1.5 text-xs font-medium text-[#E79582] hover:bg-[#E79582]/22 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
