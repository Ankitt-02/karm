import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Anchor,
  ArrowDown,
  ArrowUp,
  CalendarArrowUp,
  Check,
  Eye,
  GripVertical,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { MISSED_MISSION_XP_PENALTY, MISSION_XP_REWARD } from '@/lib/constants';
import { addLocalDays, formatShortDate } from '@/lib/date';
import type { Mission } from '@/lib/types';

interface MissionItemProps {
  mission: Mission;
  index: number;
  total: number;
  isDragging?: boolean;
  isBusy?: boolean;
  onStartFocus: (id: string) => void;
  onComplete: (id: string) => void;
  onReopen: (id: string) => void;
  onEdit: (id: string) => void;
  onInspect: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleAnchor: (id: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onReschedule: (id: string, newDateKey: string) => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

export function MissionItem({
  mission,
  index,
  total,
  isDragging = false,
  isBusy = false,
  onStartFocus,
  onComplete,
  onReopen,
  onEdit,
  onInspect,
  onDelete,
  onToggleAnchor,
  onMoveUp,
  onMoveDown,
  onReschedule,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: MissionItemProps) {
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [customDate, setCustomDate] = useState(() => addLocalDays(mission.scheduledDate, 1));

  const isActive = mission.status === 'in_progress';
  const isCompleted = mission.status === 'completed';
  const isMissed = mission.status === 'missed';
  const tomorrowKey = addLocalDays(mission.scheduledDate, 1);

  return (
    <motion.li
      layout="position"
      transition={{ duration: 0.18, ease: 'easeOut' }}
      draggable={!isMissed}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group relative rounded-xl border transition-colors ${
        isDragging ? 'opacity-60' : 'opacity-100'
      } ${
        isMissed
          ? 'border-[#E79582]/55 bg-[#221218] text-[#B3BDCC]'
          : isActive
            ? 'border-[#B9E982] border-l-4 bg-[#202B3D] text-[#F5F1E8]'
            : isCompleted
              ? 'border-[#354256]/50 bg-[#121620] text-[#8995A6]'
              : 'border-[#354256] bg-[#171E2B] text-[#F5F1E8] hover:border-[#4B5E7A] hover:bg-[#1C2535]'
      }`}
    >
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-1 hidden items-center text-[#8995A6]/70 sm:flex">
            <GripVertical className="h-4 w-4 cursor-grab" aria-hidden="true" />
          </div>

          <button
            type="button"
            disabled={isBusy || isMissed}
            onClick={() => (isCompleted ? onReopen(mission.id) : onComplete(mission.id))}
            aria-label={
              isMissed
                ? `Mission "${mission.title}" missed`
                : isCompleted
                  ? `Reopen mission "${mission.title}"`
                  : `Complete mission "${mission.title}" for +${MISSION_XP_REWARD} XP`
            }
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors disabled:opacity-50 ${
              isMissed
                ? 'cursor-not-allowed border-[#E79582]/70 bg-[#4A2029] text-[#E79582]'
                : isCompleted
                  ? 'border-[#B9E982]/70 bg-[#B9E982]/80 text-[#0B0D14]'
                  : isActive
                    ? 'border-[#B9E982] bg-transparent text-[#B9E982] hover:bg-[#B9E982]/15'
                    : 'border-[#8995A6] bg-transparent text-transparent hover:border-[#B9E982]'
            }`}
          >
            {isMissed ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium tracking-wide ${
                  isActive
                    ? 'bg-[#29374B] text-[#F5F1E8]'
                    : isCompleted
                      ? 'bg-[#171E2B] text-[#8995A6]'
                      : 'bg-[#202B3D] text-[#B3BDCC]'
                }`}
              >
                {mission.category}
              </span>

              {mission.isAnchor && (
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                    isActive
                      ? 'bg-[#B9E982] text-[#0B0D14]'
                      : isCompleted
                        ? 'bg-[#171E2B] text-[#B9E982]/75'
                        : 'border border-[#B9E982]/40 bg-[#202B3D] text-[#B9E982]'
                  }`}
                >
                  <Anchor className="h-2.5 w-2.5" />
                  Daily Anchor
                </span>
              )}

              {mission.seriesId && (
                <span className="inline-flex items-center gap-1 rounded border border-[#B6A0F5]/40 bg-[#181A38] px-2 py-0.5 text-[11px] font-medium text-[#B6A0F5]">
                  <Repeat className="h-2.5 w-2.5" />
                  Daily
                </span>
              )}

              {isActive && (
                <span className="inline-flex items-center gap-1.5 rounded border border-[#B9E982]/45 bg-[#0B0D14]/70 px-2 py-0.5 text-[11px] font-semibold text-[#B9E982]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#B9E982]" aria-hidden="true" />
                  In Progress
                </span>
              )}

              {isCompleted && (
                <span className="text-[11px] font-medium text-[#B9E982]/80">Completed</span>
              )}

              {isMissed && (
                <span className="inline-flex items-center gap-1 rounded border border-[#E79582]/50 bg-[#4A2029] px-2 py-0.5 text-[11px] font-semibold text-[#E79582]">
                  Missed
                </span>
              )}

              <span
                className={`shrink-0 whitespace-nowrap font-numeric text-[11px] font-semibold ${
                  isMissed
                    ? 'text-[#E79582]'
                    : isActive
                      ? 'text-[#B9E982]'
                      : isCompleted
                        ? 'text-[#8995A6]'
                        : 'text-[#EBC47F]'
                }`}
              >
                {isMissed ? `-${MISSED_MISSION_XP_PENALTY} XP` : `+${MISSION_XP_REWARD} XP`}
              </span>
            </div>

            <h3 className="mt-1.5">
              <button
                type="button"
                onClick={() => onInspect(mission.id)}
                className={`text-left text-[15px] font-medium leading-snug transition-colors hover:underline ${
                  isCompleted
                    ? 'text-[#8995A6] line-through decoration-[#8995A6]/50'
                    : 'text-[#F5F1E8]'
                }`}
              >
                {mission.title}
              </button>
            </h3>

            {mission.description && (
              <p
                className={`mt-1 text-sm leading-relaxed ${
                  isCompleted ? 'text-[#8995A6]/80' : 'text-[#B3BDCC]'
                }`}
              >
                {mission.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 sm:pt-0.5">
          {isMissed ? (
            <span className="rounded border border-[#E79582]/35 bg-[#2B151D] px-2.5 py-1 text-[11px] font-medium text-[#E79582]">
              Deadline passed
            </span>
          ) : !isCompleted ? (
            <>
              <button
                type="button"
                onClick={() => onStartFocus(mission.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#B9E982] text-[#0B0D14] hover:bg-[#C9F09C]'
                    : 'bg-[#29374B] text-[#F5F1E8] hover:bg-[#35465F]'
                }`}
              >
                <Play className="h-3 w-3 fill-current" />
                {isActive ? 'Open Focus' : 'Start'}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onComplete(mission.id)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  isActive
                    ? 'border-[#B9E982]/45 text-[#F5F1E8] hover:bg-[#29374B]'
                    : 'border-[#354256] text-[#F5F1E8] hover:bg-[#202B3D]'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                Complete
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onReopen(mission.id)}
              className="inline-flex items-center gap-1 rounded-md border border-[#354256] px-2.5 py-1.5 text-xs font-medium text-[#B3BDCC] transition-colors hover:bg-[#202B3D] hover:text-[#F5F1E8] disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reopen
            </button>
          )}

          <div className="flex items-center gap-0.5 pl-1">
            {!isMissed && (
              <button
                type="button"
                onClick={() => onToggleAnchor(mission.id)}
                aria-label={
                  mission.isAnchor
                    ? `Remove Daily Anchor from "${mission.title}"`
                    : `Mark "${mission.title}" as Daily Anchor`
                }
                aria-pressed={mission.isAnchor}
                className={`rounded p-1.5 transition-colors ${
                  mission.isAnchor
                    ? 'text-[#B9E982] hover:bg-[#29374B]'
                    : 'text-[#8995A6] hover:bg-[#29374B] hover:text-[#F5F1E8]'
                }`}
              >
                <Anchor className="h-3.5 w-3.5" />
              </button>
            )}

            {!isCompleted && !isMissed && (
              <button
                type="button"
                onClick={() => setRescheduleOpen((v) => !v)}
                aria-label={`Reschedule "${mission.title}" to another day`}
                aria-expanded={rescheduleOpen}
                className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8]"
              >
                <CalendarArrowUp className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onMoveUp}
              disabled={index === 0}
              aria-label={`Move "${mission.title}" up`}
              className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8] disabled:opacity-25"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={index === total - 1}
              aria-label={`Move "${mission.title}" down`}
              className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8] disabled:opacity-25"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onInspect(mission.id)}
              aria-label={`Inspect "${mission.title}"`}
              className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8]"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>

            {!isMissed && (
              <button
                type="button"
                onClick={() => onEdit(mission.id)}
                aria-label={`Edit "${mission.title}"`}
                className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}

            {confirmDelete ? (
              <div className="ml-1 flex items-center gap-1 rounded border border-[#E79582]/50 bg-[#26131A] px-1.5 py-0.5 text-[#F5F1E8]">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDelete(mission.id)}
                  className="text-[11px] font-semibold text-[#E79582] hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
                <span className="text-[#8995A6]">/</span>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[11px] text-[#B3BDCC] hover:underline"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label={`Delete "${mission.title}"`}
                className="rounded p-1.5 text-[#8995A6] transition-colors hover:bg-[#26131A] hover:text-[#E79582]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {rescheduleOpen && !isCompleted && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#354256] bg-[#101522] px-5 py-2.5 text-xs text-[#F5F1E8]">
          <span className="text-[#B3BDCC]">Move this mission to another day:</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onReschedule(mission.id, tomorrowKey);
                setRescheduleOpen(false);
              }}
              className="rounded border border-[#354256] bg-[#202B3D] px-2.5 py-1 font-medium text-[#F5F1E8] hover:bg-[#29374B]"
            >
              Tomorrow ({formatShortDate(tomorrowKey)})
            </button>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Choose reschedule date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="rounded border border-[#354256] bg-[#171E2B] px-2 py-1 font-numeric text-xs text-[#F5F1E8]"
              />
              <button
                type="button"
                onClick={() => {
                  if (customDate) {
                    onReschedule(mission.id, customDate);
                    setRescheduleOpen(false);
                  }
                }}
                className="rounded bg-[#B9E982] px-2.5 py-1 font-semibold text-[#0B0D14] hover:bg-[#C9F09C]"
              >
                Move
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.li>
  );
}
