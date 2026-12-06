import { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  DAILY_MOTIVATIONAL_LINES,
  MISSION_CATEGORIES,
  MISSION_XP_REWARD,
} from '@/lib/constants';
import type { MissionCategory, MissionStatus } from '@/lib/types';
import {
  addLocalDays,
  formatDurationMMSS,
  formatEditorialDate,
  formatShortDate,
  getContextualGreeting,
  getLocalDateKey,
  getLocalHour,
} from '@/lib/date';
import { computeCurrentStreak, isDateAnchorQualified } from '@/lib/streak';
import { useKarmStore } from '@/store/useKarmStore';
import { MissionItem } from './MissionItem';

export function DailyWorkspace() {
  const missions = useKarmStore((s) => s.missions);
  const selectedDate = useKarmStore((s) => s.selectedDate);
  const qualifiedDates = useKarmStore((s) => s.qualifiedDates);
  const shieldedDates = useKarmStore((s) => s.shieldedDates);
  const focus = useKarmStore((s) => s.focus);
  const settings = useKarmStore((s) => s.settings);

  const setSelectedDate = useKarmStore((s) => s.setSelectedDate);
  const openCreateMissionModal = useKarmStore((s) => s.openCreateMissionModal);
  const openEditMissionModal = useKarmStore((s) => s.openEditMissionModal);
  const openMissionDetails = useKarmStore((s) => s.openMissionDetails);
  const inFlightActions = useKarmStore((s) => s.inFlightActions);
  const deleteMission = useKarmStore((s) => s.deleteMission);
  const toggleAnchor = useKarmStore((s) => s.toggleAnchor);
  const startMission = useKarmStore((s) => s.startMission);
  const completeMission = useKarmStore((s) => s.completeMission);
  const reopenMission = useKarmStore((s) => s.reopenMission);
  const reorderMissions = useKarmStore((s) => s.reorderMissions);
  const rescheduleMission = useKarmStore((s) => s.rescheduleMission);
  const carryForwardOverdueMissions = useKarmStore((s) => s.carryForwardOverdueMissions);
  const toggleFocusRunning = useKarmStore((s) => s.toggleFocusRunning);
  const stopFocusSession = useKarmStore((s) => s.stopFocusSession);
  const resetFocusTimer = useKarmStore((s) => s.resetFocusTimer);
  const setFocusOverlayOpen = useKarmStore((s) => s.setFocusOverlayOpen);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | MissionStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MissionCategory>('all');
  const [anchorsOnly, setAnchorsOnly] = useState(false);

  const todayKey = getLocalDateKey();
  const yesterdayKey = addLocalDays(todayKey, -1);
  const tomorrowKey = addLocalDays(todayKey, 1);

  const dayMissions = useMemo(() => {
    return missions
      .filter((m) => m.scheduledDate === selectedDate)
      .sort((a, b) => a.order - b.order);
  }, [missions, selectedDate]);

  const filteredMissions = useMemo(() => {
    return dayMissions.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (anchorsOnly && !m.isAnchor) return false;
      return true;
    });
  }, [dayMissions, statusFilter, categoryFilter, anchorsOnly]);

  const overdueMissions = useMemo(
    () =>
      missions.filter(
        (m) =>
          m.scheduledDate < todayKey &&
          (m.status === 'pending' || m.status === 'in_progress')
      ),
    [missions, todayKey]
  );

  const completedCount = dayMissions.filter((m) => m.status === 'completed').length;
  const totalCount = dayMissions.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const dayAnchors = dayMissions.filter((m) => m.isAnchor);
  const completedAnchors = dayAnchors.filter((m) => m.status === 'completed').length;
  const dayQualified = isDateAnchorQualified(missions, selectedDate);
  const currentStreak = computeCurrentStreak(qualifiedDates, todayKey, shieldedDates);

  const focusedMission = focus.missionId
    ? missions.find((m) => m.id === focus.missionId) ?? null
    : null;
  const focusProgressPct =
    focus.totalSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((focus.totalSeconds - focus.remainingSeconds) / focus.totalSeconds) * 100
            )
          )
        )
      : 0;

  const hour = getLocalHour(new Date());
  const greeting = getContextualGreeting(hour, settings.userName);
  const quoteIndex =
    selectedDate.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
    DAILY_MOTIVATIONAL_LINES.length;
  const motivationalLine = DAILY_MOTIVATIONAL_LINES[quoteIndex];

  const handleMove = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= dayMissions.length) return;
    const ordered = dayMissions.map((m) => m.id);
    const [moved] = ordered.splice(index, 1);
    ordered.splice(targetIndex, 0, moved);
    void reorderMissions(selectedDate, ordered);
  };

  const handleDropOn = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const ordered = dayMissions.map((m) => m.id);
    const fromIdx = ordered.indexOf(draggedId);
    const toIdx = ordered.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);
    void reorderMissions(selectedDate, ordered);
    setDraggedId(null);
  };

  const dayLabel =
    selectedDate === todayKey
      ? 'Today'
      : selectedDate === yesterdayKey
        ? 'Yesterday'
        : selectedDate === tomorrowKey
          ? 'Tomorrow'
          : formatShortDate(selectedDate);

  return (
    <div className="space-y-7">
      {/* Editorial Hero Bar — Deep Slate (#171E2B) with Elevated Telemetry (#202B3D) */}
      <section className="rounded-xl border border-[#354256] border-l-4 border-l-[#B9E982] bg-[#171E2B] p-6 sm:p-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-2.5 lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#B9E982]">
              {greeting} {formatEditorialDate(selectedDate)}
            </p>
            <h1 className="font-editorial text-4xl font-normal tracking-[-0.02em] text-[#F5F1E8] sm:text-[3.25rem] sm:leading-[1.06]">
              YOUR DAY IS YOURS.
            </h1>
            <p className="text-base text-[#B3BDCC]">
              Make progress today. <span className="text-[#8995A6]">{motivationalLine}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
            <div className="rounded-xl border border-[#354256] bg-[#202B3D] p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B3BDCC]">
                  {dayLabel}’s Progress
                </span>
                <span className="font-numeric text-sm font-semibold text-[#F5F1E8]">
                  {completedCount}/{totalCount}
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#0B0D14]">
                <div
                  className="h-full rounded-full bg-[#B9E982] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="font-numeric text-[#B3BDCC]">{progressPct}% complete</span>
                <span className="font-numeric font-semibold text-[#B9E982]">
                  +{completedCount * MISSION_XP_REWARD} XP
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#354256] bg-[#202B3D] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B3BDCC]">
                  Anchor Status
                </span>
                <Anchor className="h-3.5 w-3.5 text-[#B9E982]" />
              </div>
              <p className="font-numeric mt-2 text-2xl font-semibold text-[#F5F1E8]">
                {completedAnchors}
                <span className="text-sm font-normal text-[#8995A6]"> / {dayAnchors.length}</span>
              </p>
              <p className="mt-1 text-xs font-medium text-[#B9E982]">
                {dayQualified
                  ? 'Day Qualified'
                  : dayAnchors.length === 0
                    ? 'No anchors assigned'
                    : 'Complete all to qualify'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Overdue Unfinished Carryover Banner */}
      {overdueMissions.length > 0 && selectedDate === todayKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EBC47F]/45 bg-[#202B3D] px-5 py-3 text-sm">
          <span className="text-[#F5F1E8]">
            You have{' '}
            <strong className="font-numeric font-semibold text-[#EBC47F]">
              {overdueMissions.length}
            </strong>{' '}
            unfinished mission{overdueMissions.length > 1 ? 's' : ''} from earlier days.
          </span>
          <button
            type="button"
            onClick={() => void carryForwardOverdueMissions()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#EBC47F] px-3.5 py-1.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299]"
          >
            Move to Today
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Expansive 12-Col Desktop Split (8 cols Journey / 4 cols Focus & Anchors) */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#354256] bg-[#171E2B] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-md border border-[#354256] bg-[#101522] p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedDate(addLocalDays(selectedDate, -1))}
                  aria-label="Previous day"
                  className="rounded p-1.5 text-[#B3BDCC] transition-colors hover:bg-[#202B3D] hover:text-[#F5F1E8]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayKey)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedDate === todayKey
                      ? 'bg-[#29374B] text-[#F5F1E8]'
                      : 'text-[#B3BDCC] hover:bg-[#202B3D] hover:text-[#F5F1E8]'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(tomorrowKey)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedDate === tomorrowKey
                      ? 'bg-[#29374B] text-[#F5F1E8]'
                      : 'text-[#B3BDCC] hover:bg-[#202B3D] hover:text-[#F5F1E8]'
                  }`}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(addLocalDays(selectedDate, 1))}
                  aria-label="Next day"
                  className="rounded p-1.5 text-[#B3BDCC] transition-colors hover:bg-[#202B3D] hover:text-[#F5F1E8]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <label className="relative inline-flex items-center">
                <span className="visually-hidden">Jump to date</span>
                <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#B3BDCC]" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  className="rounded-md border border-[#354256] bg-[#101522] py-1.5 pl-8 pr-2.5 font-numeric text-xs text-[#F5F1E8]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-[#354256] bg-[#101522] p-0.5 text-xs">
                {([
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'missed', label: 'Missed' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded px-2.5 py-1 transition-colors ${
                      statusFilter === tab.id
                        ? 'bg-[#202B3D] font-semibold text-[#F5F1E8]'
                        : 'text-[#8995A6] hover:text-[#F5F1E8]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                aria-pressed={anchorsOnly}
                onClick={() => setAnchorsOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  anchorsOnly
                    ? 'border-[#B9E982]/60 bg-[#B9E982]/16 text-[#B9E982]'
                    : 'border-[#354256] bg-[#101522] text-[#B3BDCC] hover:text-[#F5F1E8]'
                }`}
              >
                <Anchor className="h-3 w-3" />
                Anchors
              </button>

              <label className="inline-flex items-center">
                <span className="visually-hidden">Filter by category</span>
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'all' | MissionCategory)}
                  className="rounded-md border border-[#354256] bg-[#101522] px-2.5 py-1.5 text-xs text-[#F5F1E8]"
                >
                  <option value="all">All categories</option>
                  {MISSION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={openCreateMissionModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-3.5 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#C9F09C]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Mission
              </button>
            </div>
          </div>

          {filteredMissions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#354256] bg-[#171E2B]/70 px-6 py-14 text-center">
              <p className="font-editorial text-2xl text-[#F5F1E8]">
                {dayMissions.length === 0
                  ? `No missions planned for ${dayLabel.toLowerCase()}.`
                  : 'No missions match this filter.'}
              </p>
              <p className="mt-1.5 text-sm text-[#B3BDCC]">
                {dayMissions.length === 0
                  ? 'Define intentional missions and mark your non-negotiables as Daily Anchors.'
                  : 'Reset status, anchor, or category filters to view every mission for this day.'}
              </p>
              {dayMissions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setCategoryFilter('all');
                    setAnchorsOnly(false);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-[#354256] bg-[#202B3D] px-3.5 py-1.5 text-xs font-medium text-[#F5F1E8] hover:bg-[#29374B]"
                >
                  Clear filters
                </button>
              )}
              {dayMissions.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateMissionModal}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[#B9E982] px-4 py-2 text-xs font-semibold text-[#0B0D14] hover:bg-[#C9F09C]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Plan First Mission
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-3" aria-label="Daily mission journey">
              {filteredMissions.map((mission) => {
                const fullIndex = dayMissions.findIndex((m) => m.id === mission.id);
                return (
                  <MissionItem
                    key={mission.id}
                    mission={mission}
                    index={fullIndex}
                    total={dayMissions.length}
                    isDragging={draggedId === mission.id}
                    isBusy={Boolean(
                      inFlightActions[`complete:${mission.id}`] ||
                        inFlightActions[`delete:${mission.id}`]
                    )}
                    onStartFocus={(id) => void startMission(id, true)}
                    onComplete={(id) => void completeMission(id)}
                    onReopen={(id) => void reopenMission(id)}
                    onEdit={openEditMissionModal}
                    onInspect={openMissionDetails}
                    onDelete={(id) => void deleteMission(id)}
                    onToggleAnchor={(id) => void toggleAnchor(id)}
                    onMoveUp={() => handleMove(fullIndex, -1)}
                    onMoveDown={() => handleMove(fullIndex, 1)}
                    onReschedule={(id, d) => void rescheduleMission(id, d)}
                    onDragStart={() => setDraggedId(mission.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropOn(mission.id)}
                    onDragEnd={() => setDraggedId(null)}
                  />
                );
              })}
            </ul>
          )}
        </div>

        {/* Right: Elevated Dock (4 cols) */}
        <aside className="min-w-0 space-y-5 lg:col-span-4" aria-label="Workspace context">
          {/* Active Focus Card — Elevated Surface (#202B3D) */}
          <section className="rounded-xl border border-[#B9E982]/45 bg-[#202B3D] p-5 text-[#F5F1E8]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#B9E982]">
                Focus Sanctuary
              </span>
              {focusedMission && (
                <button
                  type="button"
                  onClick={() => setFocusOverlayOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-[#354256] bg-[#171E2B] px-2.5 py-1 text-[11px] font-medium text-[#F5F1E8] transition-colors hover:bg-[#29374B]"
                >
                  <Maximize2 className="h-3 w-3" />
                  Expand
                </button>
              )}
            </div>

            {focusedMission ? (
              <div className="mt-3 space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl leading-snug text-[#F5F1E8]">
                    {focusedMission.title}
                  </h2>
                  {focus.objective &&
                    focus.objective.trim() !== focusedMission.title.trim() && (
                      <p className="mt-1 text-xs leading-relaxed text-[#B3BDCC]">
                        {focus.objective}
                      </p>
                    )}
                </div>

                <div className="flex items-baseline justify-between rounded-lg border border-[#354256] bg-[#0B0D14] px-4 py-3.5">
                  <span className="font-numeric text-4xl font-semibold tracking-tight text-[#F5F1E8]">
                    {formatDurationMMSS(focus.remainingSeconds)}
                  </span>
                  <span className="font-numeric text-xs font-medium text-[#B9E982]">
                    {focusProgressPct}% elapsed
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0B0D14]">
                  <div
                    className="h-full rounded-full bg-[#B9E982] transition-all duration-300"
                    style={{ width: `${focusProgressPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleFocusRunning()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#F5F1E8] px-3 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#B3BDCC]"
                  >
                    {focus.isRunning ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {focus.remainingSeconds < focus.totalSeconds ? 'Resume' : 'Start Timer'}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void resetFocusTimer()}
                    aria-label="Reset focus timer"
                    className="rounded-md border border-[#354256] bg-[#171E2B] p-2 text-[#B3BDCC] transition-colors hover:bg-[#29374B] hover:text-[#F5F1E8]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void stopFocusSession()}
                    aria-label="Stop focus session"
                    className="rounded-md border border-[#E79582]/40 bg-[#26131A] p-2 text-[#E79582] transition-colors hover:bg-[#3A1C26]"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void completeMission(focusedMission.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#B9E982] px-3 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#C9F09C]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Complete Mission (+{MISSION_XP_REWARD} XP)
                </button>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <p className="text-sm leading-relaxed text-[#B3BDCC]">
                  Select <strong className="text-[#F5F1E8]">Start</strong> on any mission to launch a dedicated focus block.
                </p>
                <p className="text-xs text-[#8995A6]">
                  Completing a timer never auto-completes a mission—you confirm when the work is done.
                </p>
              </div>
            )}
          </section>

          {/* Daily Anchors Protocol Card */}
          <section className="rounded-xl border border-[#354256] bg-[#171E2B] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Anchor className="h-4 w-4 text-[#B9E982]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#F5F1E8]">
                  Daily Anchors
                </h2>
              </div>
              <span
                className={`rounded px-2 py-0.5 font-numeric text-[11px] font-semibold ${
                  dayQualified
                    ? 'bg-[#B9E982] text-[#0B0D14]'
                    : 'bg-[#202B3D] text-[#B3BDCC]'
                }`}
              >
                {dayQualified ? 'Day Qualified' : `${completedAnchors}/${dayAnchors.length} Complete`}
              </span>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[#B3BDCC]">
              {dayAnchors.length === 0
                ? 'Designate at least one mission as a Daily Anchor. A day qualifies only when every anchor is complete.'
                : dayQualified
                  ? `${dayLabel} is qualified. Your consistency streak stands at ${currentStreak} day${currentStreak === 1 ? '' : 's'}.`
                  : `Complete all ${dayAnchors.length} anchor mission${dayAnchors.length > 1 ? 's' : ''} to qualify ${dayLabel.toLowerCase()} and protect your streak.`}
            </p>

            {dayAnchors.length > 0 && (
              <ul className="mt-3.5 space-y-2 border-t border-[#354256]/70 pt-3.5">
                {dayAnchors.map((anchor) => {
                  const done = anchor.status === 'completed';
                  return (
                    <li key={anchor.id} className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          void (done ? reopenMission(anchor.id) : completeMission(anchor.id))
                        }
                        className="flex min-w-0 items-center gap-2 text-left hover:text-[#F5F1E8]"
                      >
                        <span
                          className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                            done ? 'bg-[#B9E982]' : 'border border-[#8995A6]'
                          }`}
                        />
                        <span
                          className={`truncate ${
                            done ? 'text-[#8995A6] line-through' : 'font-medium text-[#F5F1E8]'
                          }`}
                        >
                          {anchor.title}
                        </span>
                      </button>
                      <span
                        className={`shrink-0 font-numeric text-[11px] ${
                          done ? 'text-[#B9E982]' : 'text-[#8995A6]'
                        }`}
                      >
                        {done ? 'Done' : 'Pending'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Economy Principle */}
          <section className="rounded-xl border border-[#354256] bg-[#171E2B] p-4 text-xs text-[#B3BDCC]">
            <div className="flex items-center gap-2 font-semibold text-[#F5F1E8]">
              <Sparkles className="h-3.5 w-3.5 text-[#EBC47F]" />
              <span>KARM Economy Principle</span>
            </div>
            <p className="mt-1.5 leading-relaxed">
              Every completed mission yields{' '}
              <span className="font-numeric font-semibold text-[#B9E982]">
                +{MISSION_XP_REWARD} XP
              </span>
              —no multipliers. Exchange{' '}
              <span className="font-numeric font-semibold text-[#EBC47F]">50 XP</span> for{' '}
              <span className="font-numeric font-semibold text-[#80D8D5]">5 min</span> of earned media.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
