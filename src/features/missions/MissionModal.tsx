import { useEffect, useId, useState, type FormEvent } from 'react';
import { Anchor, PauseCircle, PlayCircle, Repeat, StopCircle } from 'lucide-react';
import { ModalDialog } from '@/components/ModalDialog';
import {
  MISSED_MISSION_XP_PENALTY,
  MISSION_CATEGORIES,
  MISSION_XP_REWARD,
} from '@/lib/constants';
import { getLocalDateKey } from '@/lib/date';
import type { MissionCategory, MissionEditScope, RecurrenceType } from '@/lib/types';
import { useKarmStore } from '@/store/useKarmStore';

export function MissionModal() {
  const open = useKarmStore((s) => s.missionModalOpen);
  const editingMissionId = useKarmStore((s) => s.editingMissionId);
  const missions = useKarmStore((s) => s.missions);
  const missionSeries = useKarmStore((s) => s.missionSeries);
  const selectedDate = useKarmStore((s) => s.selectedDate);
  const defaultFocusMinutes = useKarmStore((s) => s.settings.defaultFocusMinutes);
  const closeMissionModal = useKarmStore((s) => s.closeMissionModal);
  const addMission = useKarmStore((s) => s.addMission);
  const updateMission = useKarmStore((s) => s.updateMission);
  const setSeriesStatus = useKarmStore((s) => s.setSeriesStatus);

  const editingMission = editingMissionId
    ? missions.find((m) => m.id === editingMissionId) ?? null
    : null;
  const linkedSeries = editingMission?.seriesId
    ? missionSeries.find((s) => s.id === editingMission.seriesId) ?? null
    : null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<MissionCategory>('Deep Work');
  const [isAnchor, setIsAnchor] = useState(false);
  const [status, setStatus] = useState<'pending' | 'in_progress'>('pending');
  const [scheduledDate, setScheduledDate] = useState(selectedDate);
  const [focusMinutes, setFocusMinutes] = useState(defaultFocusMinutes);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [editScope, setEditScope] = useState<MissionEditScope>('this_only');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const titleId = useId();
  const descId = useId();
  const dateId = useId();
  const focusId = useId();
  const anchorId = useId();

  useEffect(() => {
    if (!open) return;
    const currentEditing = editingMissionId
      ? useKarmStore.getState().missions.find((m) => m.id === editingMissionId) ?? null
      : null;
    setError('');
    setSaving(false);
    if (currentEditing) {
      setTitle(currentEditing.title);
      setDescription(currentEditing.description);
      setCategory(currentEditing.category);
      setIsAnchor(currentEditing.isAnchor);
      setStatus(currentEditing.status === 'in_progress' ? 'in_progress' : 'pending');
      setScheduledDate(currentEditing.scheduledDate);
      setFocusMinutes(currentEditing.focusMinutes);
      setRecurrence(currentEditing.seriesId ? 'daily' : 'none');
      setEditScope('this_only');
    } else {
      setTitle('');
      setDescription('');
      setCategory('Deep Work');
      setIsAnchor(false);
      setStatus('pending');
      setScheduledDate(selectedDate || getLocalDateKey());
      setFocusMinutes(defaultFocusMinutes);
      setRecurrence('none');
      setEditScope('this_only');
    }
  }, [open, editingMissionId, selectedDate, defaultFocusMinutes]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError('Please enter a clear mission title.');
      return;
    }

    const safeFocusMinutes = Math.min(180, Math.max(5, Math.round(focusMinutes || defaultFocusMinutes)));
    setSaving(true);
    try {
      const ok = editingMission
        ? await updateMission(editingMission.id, {
            title,
            description,
            category,
            isAnchor,
            scheduledDate,
            focusMinutes: safeFocusMinutes,
            ...(editingMission.status !== 'completed' ? { status } : {}),
            ...(editingMission.seriesId ? { editScope } : {}),
          })
        : await addMission({
            title,
            description,
            category,
            isAnchor,
            scheduledDate,
            focusMinutes: safeFocusMinutes,
            status,
            recurrence,
          });
      if (ok !== false) {
        closeMissionModal();
      } else {
        setError('Unable to sync with Supabase right now. Check connection and try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSeriesControl = async (nextStatus: 'active' | 'paused' | 'ended') => {
    if (!linkedSeries || saving) return;
    setSaving(true);
    try {
      const ok = await setSeriesStatus(linkedSeries.id, nextStatus);
      if (ok) {
        closeMissionModal();
      } else {
        setError('Unable to update recurring schedule right now.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={closeMissionModal}
      title={editingMission ? 'Edit mission' : 'New daily mission'}
      subtitle={`Every completed mission awards exactly +${MISSION_XP_REWARD} XP.`}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label
            htmlFor={titleId}
            className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
          >
            Mission title <span aria-hidden="true">*</span>
          </label>
          <input
            id={titleId}
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g. Complete quarterly architecture brief"
            className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3.5 py-2.5 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
          />
          {error && (
            <p role="alert" className="mt-1.5 text-xs text-[#E79582]">
              {error}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor={descId}
            className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
          >
            Short description / objective
          </label>
          <textarea
            id={descId}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does completion look like?"
            className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3.5 py-2 text-sm text-[#F5F2EA] placeholder:text-[#93A0B0] focus:border-[#B9E982]"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium uppercase tracking-wider text-[#C1CAD5]">
            Category
          </legend>
          <div className="flex flex-wrap gap-2">
            {MISSION_CATEGORIES.map((cat) => {
              const checked = category === cat;
              return (
                <label
                  key={cat}
                  className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    checked
                      ? 'border-[#B9E982] bg-[#B9E982] font-semibold text-[#0B1220]'
                      : 'border-[#40516A] bg-[#24354C] text-[#C1CAD5] hover:bg-[#30445D] hover:text-[#F5F2EA]'
                  }`}
                >
                  <input
                    type="radio"
                    name="mission-category"
                    value={cat}
                    checked={checked}
                    onChange={() => setCategory(cat)}
                    className="visually-hidden"
                  />
                  {cat}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={dateId}
              className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
            >
              Scheduled day
            </label>
            <input
              id={dateId}
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 font-numeric text-sm text-[#F5F2EA]"
            />
          </div>
          <div>
            <label
              htmlFor={focusId}
              className="block text-xs font-medium uppercase tracking-wider text-[#C1CAD5]"
            >
              Focus session length (min)
            </label>
            <input
              id={focusId}
              type="number"
              min={5}
              max={180}
              step={5}
              value={focusMinutes}
              onChange={(e) => setFocusMinutes(Number(e.target.value) || 25)}
              className="mt-1.5 w-full rounded-md border border-[#40516A] bg-[#101827] px-3 py-2 font-numeric text-sm text-[#F5F2EA]"
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium uppercase tracking-wider text-[#C1CAD5]">
            Mission status
          </legend>
          {editingMission?.status === 'completed' ? (
            <p className="rounded-md border border-[#B9E982]/35 bg-[#101827] px-3 py-2 text-xs text-[#B9E982]">
              Completed — use Reopen on the workspace card if you want to return this mission to Pending.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'pending', label: 'Pending' },
                { id: 'in_progress', label: 'In Progress' },
              ] as const).map((option) => {
                const checked = status === option.id;
                return (
                  <label
                    key={option.id}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      checked
                        ? 'border-[#80D8D5] bg-[#80D8D5]/18 font-semibold text-[#80D8D5]'
                        : 'border-[#40516A] bg-[#24354C] text-[#C1CAD5] hover:bg-[#30445D] hover:text-[#F5F2EA]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mission-status"
                      value={option.id}
                      checked={checked}
                      onChange={() => setStatus(option.id)}
                      className="visually-hidden"
                    />
                    {option.label}
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <div className="rounded-md border border-[#B9E982]/35 bg-[#24354C] p-3">
          <div className="flex items-start gap-3">
            <input
              id={anchorId}
              type="checkbox"
              checked={isAnchor}
              onChange={(e) => setIsAnchor(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#B9E982]"
            />
            <label htmlFor={anchorId} className="cursor-pointer">
              <span className="flex items-center gap-1.5 text-sm font-medium text-[#F5F2EA]">
                <Anchor className="h-3.5 w-3.5 text-[#B9E982]" />
                Designate as Daily Anchor
              </span>
              <span className="mt-0.5 block text-xs text-[#C1CAD5]">
                Your day qualifies for streak consistency only when every daily anchor is completed.
              </span>
            </label>
          </div>
        </div>

        {!editingMission ? (
          <fieldset className="space-y-1.5 rounded-md border border-[#40516A] bg-[#101827] p-3">
            <legend className="px-1 text-xs font-medium uppercase tracking-wider text-[#C1CAD5]">
              Recurrence
            </legend>
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'none', label: 'Does not repeat' },
                { id: 'daily', label: 'Every day' },
              ] as const).map((option) => {
                const checked = recurrence === option.id;
                return (
                  <label
                    key={option.id}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      checked
                        ? 'border-[#B6A0F5] bg-[#B6A0F5]/20 font-semibold text-[#F5F2EA]'
                        : 'border-[#40516A] bg-[#1B2940] text-[#C1CAD5] hover:bg-[#24354C]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mission-recurrence"
                      value={option.id}
                      checked={checked}
                      onChange={() => setRecurrence(option.id)}
                      className="visually-hidden"
                    />
                    <span className="inline-flex items-center gap-1.5">
                      {option.id === 'daily' && <Repeat className="h-3 w-3 text-[#B6A0F5]" />}
                      {option.label}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-[#93A0B0]">
              {recurrence === 'daily'
                ? `Generates an independent daily instance starting on ${scheduledDate}. Completing earns +${MISSION_XP_REWARD} XP; missing a scheduled day incurs -${MISSED_MISSION_XP_PENALTY} XP.`
                : 'Runs once on the scheduled date.'}
            </p>
          </fieldset>
        ) : editingMission.seriesId ? (
          <div className="space-y-3 rounded-md border border-[#B6A0F5]/40 bg-[#181A38] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B6A0F5]">
                <Repeat className="h-3.5 w-3.5" />
                Daily Recurring Series ({linkedSeries?.status ?? 'active'})
              </span>
              {linkedSeries && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {linkedSeries.status === 'active' ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSeriesControl('paused')}
                      className="inline-flex items-center gap-1 rounded border border-[#EBC47F]/45 bg-[#262119] px-2.5 py-1 text-[11px] font-medium text-[#EBC47F] hover:bg-[#352C1F]"
                    >
                      <PauseCircle className="h-3 w-3" />
                      Pause Recurrence
                    </button>
                  ) : linkedSeries.status === 'paused' ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSeriesControl('active')}
                      className="inline-flex items-center gap-1 rounded border border-[#B9E982]/45 bg-[#162C27] px-2.5 py-1 text-[11px] font-medium text-[#B9E982] hover:bg-[#1E3B33]"
                    >
                      <PlayCircle className="h-3 w-3" />
                      Resume Series
                    </button>
                  ) : null}
                  {linkedSeries.status !== 'ended' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSeriesControl('ended')}
                      className="inline-flex items-center gap-1 rounded border border-[#E79582]/45 bg-[#26131A] px-2.5 py-1 text-[11px] font-medium text-[#E79582] hover:bg-[#361A24]"
                    >
                      <StopCircle className="h-3 w-3" />
                      Stop Series
                    </button>
                  )}
                </div>
              )}
            </div>

            <fieldset className="space-y-1.5">
              <legend className="text-[11px] font-medium uppercase tracking-wider text-[#C1CAD5]">
                Apply changes to
              </legend>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: 'this_only', label: 'Edit only this occurrence' },
                  { id: 'series_from_today', label: 'Edit series from today onwards' },
                ] as const).map((opt) => (
                  <label
                    key={opt.id}
                    className={`cursor-pointer rounded border px-2.5 py-1.5 text-xs font-medium ${
                      editScope === opt.id
                        ? 'border-[#B6A0F5] bg-[#B6A0F5]/20 text-[#F5F2EA]'
                        : 'border-[#40516A] bg-[#101827] text-[#C1CAD5]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="edit-scope"
                      value={opt.id}
                      checked={editScope === opt.id}
                      onChange={() => setEditScope(opt.id)}
                      className="visually-hidden"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-[#93A0B0]">
                Historical completed or missed occurrences and XP ledger entries always stay unchanged.
              </p>
            </fieldset>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2.5 border-t border-[#40516A] pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={closeMissionModal}
            className="rounded-md border border-[#40516A] bg-[#24354C] px-4 py-2 text-sm font-medium text-[#C1CAD5] transition-colors hover:bg-[#30445D] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[#B9E982] px-4 py-2 text-sm font-semibold text-[#0B1220] transition-colors hover:bg-[#C9F09C] disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : editingMission
                ? 'Save changes'
                : 'Add mission'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
