import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  History,
  Shield,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { MISSED_MISSION_XP_PENALTY, MISSION_CATEGORIES, MISSION_XP_REWARD } from '@/lib/constants';
import {
  addLocalDays,
  formatDurationMMSS,
  formatEditorialDate,
  formatShortDate,
  formatTimeShort,
  getLocalDateKey,
  localDateKeyToDate,
} from '@/lib/date';
import { computeLevelFromXp } from '@/lib/progression';
import { computeCurrentStreak, isDateAnchorQualified } from '@/lib/streak';
import { useKarmStore } from '@/store/useKarmStore';

export function ProgressionSection() {
  const lifetimeXp = useKarmStore((s) => s.lifetimeXp);
  const availableXp = useKarmStore((s) => s.availableXp);
  const xpDebt = useKarmStore((s) => s.xpDebt);
  const longestStreak = useKarmStore((s) => s.longestStreak);
  const qualifiedDates = useKarmStore((s) => s.qualifiedDates);
  const shieldedDates = useKarmStore((s) => s.shieldedDates);
  const shield = useKarmStore((s) => s.shield);
  const missions = useKarmStore((s) => s.missions);
  const xpTransactions = useKarmStore((s) => s.xpTransactions);
  const focusHistory = useKarmStore((s) => s.focusHistory);
  const activeProtocol = useKarmStore((s) => s.activeAccountabilityProtocol);
  const accountabilityHistory = useKarmStore((s) => s.accountabilityHistory);
  const setActiveSection = useKarmStore((s) => s.setActiveSection);
  const openMissionDetails = useKarmStore((s) => s.openMissionDetails);

  const todayKey = getLocalDateKey();
  const [selectedMapDate, setSelectedMapDate] = useState<string>(todayKey);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'earned' | 'spent'>('all');

  const currentStreak = computeCurrentStreak(qualifiedDates, todayKey, shieldedDates);
  const todayQualified = isDateAnchorQualified(missions, todayKey);
  const levelInfo = computeLevelFromXp(lifetimeXp);
  const spentXp = Math.max(0, lifetimeXp - availableXp);

  const heatmapWeeks = useMemo(() => {
    const qualifiedSet = new Set(qualifiedDates);
    const shieldedSet = new Set(shieldedDates);
    const brokenDatesSet = new Set<string>();
    if (activeProtocol) brokenDatesSet.add(activeProtocol.triggeredDate);
    accountabilityHistory.forEach((p) => brokenDatesSet.add(p.triggeredDate));

    const todayObj = localDateKeyToDate(todayKey);
    const todayWeekdayMon0 = (todayObj.getDay() + 6) % 7;
    const startOffset = -(11 * 7 + todayWeekdayMon0);

    const weeks: {
      weekLabel: string;
      days: {
        dateKey: string;
        qualified: boolean;
        shielded: boolean;
        streakBreak: boolean;
        isToday: boolean;
        isFuture: boolean;
      }[];
    }[] = [];

    for (let w = 0; w < 12; w += 1) {
      const days = [];
      let weekLabel = '';
      for (let d = 0; d < 7; d += 1) {
        const offset = startOffset + w * 7 + d;
        const dateKey = addLocalDays(todayKey, offset);
        if (d === 0) weekLabel = formatShortDate(dateKey);
        days.push({
          dateKey,
          qualified: qualifiedSet.has(dateKey),
          shielded: shieldedSet.has(dateKey),
          streakBreak: brokenDatesSet.has(dateKey),
          isToday: dateKey === todayKey,
          isFuture: dateKey > todayKey,
        });
      }
      weeks.push({ weekLabel, days });
    }
    return weeks;
  }, [qualifiedDates, shieldedDates, activeProtocol, accountabilityHistory, todayKey]);

  const selectedDayDetails = useMemo(() => {
    const dayMissions = missions.filter((m) => m.scheduledDate === selectedMapDate);
    const completed = dayMissions.filter((m) => m.status === 'completed');
    const missed = dayMissions.filter((m) => m.status === 'missed');
    const anchors = dayMissions.filter((m) => m.isAnchor);
    const anchorsDone = anchors.filter((m) => m.status === 'completed').length;
    const isQualified = qualifiedDates.includes(selectedMapDate);
    const isShielded = shieldedDates.includes(selectedMapDate);
    const isBreak =
      activeProtocol?.triggeredDate === selectedMapDate ||
      accountabilityHistory.some((p) => p.triggeredDate === selectedMapDate);
    const xpDay = xpTransactions
      .filter((t) => t.localDate === selectedMapDate && t.type === 'earned')
      .reduce((sum, t) => sum + t.amount, 0);

    return {
      totalMissions: dayMissions.length,
      completedMissions: completed.length,
      missedMissions: missed,
      totalAnchors: anchors.length,
      anchorsDone,
      isQualified,
      isShielded,
      isBreak,
      xpDay,
    };
  }, [
    missions,
    qualifiedDates,
    shieldedDates,
    activeProtocol,
    accountabilityHistory,
    xpTransactions,
    selectedMapDate,
  ]);

  const stats = useMemo(() => {
    const totalMissions = missions.length;
    const completedMissions = missions.filter((m) => m.status === 'completed').length;
    const anchorMissions = missions.filter((m) => m.isAnchor);
    const completedAnchors = anchorMissions.filter((m) => m.status === 'completed').length;
    const completionRate =
      totalMissions > 0 ? Math.round((completedMissions / totalMissions) * 100) : 0;

    const byCategory = MISSION_CATEGORIES.map((cat) => {
      const catMissions = missions.filter((m) => m.category === cat);
      const done = catMissions.filter((m) => m.status === 'completed').length;
      const pct = catMissions.length > 0 ? Math.round((done / catMissions.length) * 100) : 0;
      return {
        category: cat,
        total: catMissions.length,
        completed: done,
        pct,
      };
    });

    const recentCompleted = missions
      .filter((m) => m.status === 'completed' && m.completedAt)
      .sort((a, b) => (b.completedAt! > a.completedAt! ? 1 : -1))
      .slice(0, 6);

    return {
      totalMissions,
      completedMissions,
      totalAnchors: anchorMissions.length,
      completedAnchors,
      completionRate,
      byCategory,
      recentCompleted,
    };
  }, [missions]);

  const filteredTransactions = useMemo(() => {
    if (ledgerFilter === 'all') return xpTransactions;
    return xpTransactions.filter((tx) => tx.type === ledgerFilter);
  }, [xpTransactions, ledgerFilter]);

  const brokenCount = accountabilityHistory.length + (activeProtocol ? 1 : 0);

  return (
    <div className="space-y-8">
      {/* SECTION A — PROGRESSION HERO (Deep Indigo #181A38 × Soft Violet #B6A0F5 × Electric Sage #B9E982) */}
      <section
        aria-label="Progression hero"
        className="rounded-xl border border-[#484A85] border-l-4 border-l-[#B6A0F5] bg-[#181A38] p-6 sm:p-8"
      >
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Level Crest & Progression Bar */}
          <div className="space-y-5 lg:col-span-6">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-[#B6A0F5] bg-[#262957] font-numeric text-2xl font-bold text-[#B6A0F5]">
                {levelInfo.level}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#B6A0F5]">
                  Level {levelInfo.level} · {levelInfo.title}
                </p>
                <h1 className="font-editorial text-3xl font-normal tracking-tight text-[#F5F1E8] sm:text-4xl">
                  Personal Growth Record
                </h1>
              </div>
            </div>

            <p className="max-w-xl text-sm leading-relaxed text-[#B3BDCC]">
              Every completed mission permanently advances your level and lifetime XP. Daily anchor consistency builds long-term momentum.
            </p>

            {/* Violet Level Bar */}
            <div className="rounded-xl border border-[#484A85] bg-[#101229] p-4">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-[#B6A0F5]">
                  Progress to Level {levelInfo.level + 1}
                </span>
                <span className="font-numeric font-semibold text-[#F5F1E8]">
                  {levelInfo.xpIntoLevel} / {levelInfo.xpForNextLevel} XP ({levelInfo.progressPercent}%)
                </span>
              </div>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#22254D]">
                <div
                  className="h-full rounded-full bg-[#B6A0F5] transition-all duration-500"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
              <p className="mt-2 font-numeric text-[11px] text-[#8995A6]">
                {levelInfo.xpForNextLevel - levelInfo.xpIntoLevel} XP remaining until next rank
              </p>
            </div>
          </div>

          {/* 2x2 Elevated Indigo KPI Blocks */}
          <div className="grid grid-cols-2 gap-4 lg:col-span-6">
            <div className="rounded-xl border border-[#484A85] bg-[#22254D] p-5">
              <div className="flex items-center justify-between text-xs text-[#B3BDCC]">
                <span>Lifetime XP</span>
                <Sparkles className="h-4 w-4 text-[#B6A0F5]" />
              </div>
              <p className="font-numeric mt-3 text-3xl font-semibold text-[#F5F1E8]">
                {lifetimeXp.toLocaleString()}
              </p>
              <p className="mt-1.5 text-[11px] text-[#8995A6]">
                Cumulative earned · permanent
              </p>
            </div>

            <div className="rounded-xl border border-[#484A85] bg-[#22254D] p-5">
              <div className="flex items-center justify-between text-xs text-[#B3BDCC]">
                <span>Available XP</span>
                <Sparkles className="h-4 w-4 text-[#B9E982]" />
              </div>
              <p className="font-numeric mt-3 text-3xl font-semibold text-[#B9E982]">
                {availableXp.toLocaleString()}
              </p>
              <p className="mt-1.5 font-numeric text-[11px] text-[#8995A6]">
                {spentXp.toLocaleString()} XP spent in exchange
              </p>
            </div>

            <div className="rounded-xl border border-[#484A85] bg-[#22254D] p-5">
              <div className="flex items-center justify-between text-xs text-[#B3BDCC]">
                <span>Current Streak</span>
                <Flame className="h-4 w-4 text-[#B9E982]" />
              </div>
              <p className="font-numeric mt-3 text-3xl font-semibold text-[#F5F1E8]">
                {currentStreak} <span className="text-sm font-normal text-[#B3BDCC]">days</span>
              </p>
              <p className="mt-1.5 text-[11px] font-medium text-[#B9E982]">
                {todayQualified ? 'Today qualified' : 'Awaiting today’s anchors'}
              </p>
            </div>

            <div className="rounded-xl border border-[#484A85] bg-[#22254D] p-5">
              <div className="flex items-center justify-between text-xs text-[#B3BDCC]">
                <span>Personal Best</span>
                <Trophy className="h-4 w-4 text-[#EBC47F]" />
              </div>
              <p className="font-numeric mt-3 text-3xl font-semibold text-[#EBC47F]">
                {longestStreak} <span className="text-sm font-normal text-[#B3BDCC]">days</span>
              </p>
              <p className="mt-1.5 font-numeric text-[11px] text-[#8995A6]">
                {qualifiedDates.length} qualified days total
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B — CONSISTENCY MAP */}
      <section
        aria-label="Consistency map"
        className="rounded-xl border border-[#484A85] bg-[#181A38] p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#484A85]/70 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#B6A0F5]" />
              <h2 className="font-editorial text-2xl text-[#F5F1E8]">Consistency Map</h2>
            </div>
            <p className="mt-1 text-xs text-[#B3BDCC]">
              12-week anchor qualification record. Select any cell to inspect that day’s output.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#B3BDCC]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] bg-[#B9E982]" />
              Qualified
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-[#80D8D5] bg-[#123D4A]" />
              Shield-Protected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-[#E79582] bg-[#4A2029]" />
              Missed / Streak Broken
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[3px] border border-[#484A85] bg-[#101229]" />
              Future / Unqualified
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="overflow-x-auto pb-1 lg:col-span-6">
            <div className="inline-flex w-fit gap-2.5">
              <div className="grid grid-rows-7 gap-1.5 pt-5 font-numeric text-[10px] leading-4 text-[#8995A6]">
                <span>Mon</span>
                <span className="opacity-0">Tue</span>
                <span>Wed</span>
                <span className="opacity-0">Thu</span>
                <span>Fri</span>
                <span className="opacity-0">Sat</span>
                <span>Sun</span>
              </div>

              <div className="grid w-fit grid-cols-12 gap-1.5">
                {heatmapWeeks.map((week, wIdx) => (
                  <div key={week.weekLabel} className="space-y-1.5">
                    <div className="h-3.5 text-center font-numeric text-[9px] text-[#8995A6]">
                      {wIdx % 3 === 0 ? week.weekLabel : ''}
                    </div>
                    <div className="grid grid-rows-7 gap-1.5">
                      {week.days.map((day) => {
                        const isSelected = selectedMapDate === day.dateKey;
                        const statusLabel = day.isFuture
                          ? 'Future'
                          : day.qualified
                            ? 'Qualified'
                            : day.shielded
                              ? 'Shield-Protected'
                              : day.streakBreak
                                ? 'Streak Broken'
                                : 'Unqualified';
                        return (
                          <button
                            key={day.dateKey}
                            type="button"
                            disabled={day.isFuture}
                            onClick={() => setSelectedMapDate(day.dateKey)}
                            onMouseEnter={() => {
                              if (!day.isFuture) setSelectedMapDate(day.dateKey);
                            }}
                            title={`${formatShortDate(day.dateKey)} — ${statusLabel}`}
                            aria-label={`${formatShortDate(day.dateKey)}: ${statusLabel}`}
                            className={`h-4 w-4 rounded-[3px] border transition-colors sm:h-[18px] sm:w-[18px] ${
                              day.isFuture
                                ? 'cursor-default border-transparent bg-[#101229]/40'
                                : day.qualified
                                  ? 'border-[#B9E982] bg-[#B9E982] hover:bg-[#C9F09C]'
                                  : day.shielded
                                    ? 'border-[#80D8D5] bg-[#123D4A] hover:border-[#A6ECEA]'
                                    : day.streakBreak
                                      ? 'border-[#E79582] bg-[#4A2029] hover:border-[#F0AA99]'
                                      : 'border-[#393C6E] bg-[#101229] hover:border-[#B6A0F5]'
                            } ${
                              isSelected
                                ? 'ring-2 ring-[#F5F1E8] ring-offset-1 ring-offset-[#181A38]'
                                : day.isToday
                                  ? 'ring-1 ring-[#B6A0F5]'
                                  : ''
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-6">
            <div className="rounded-lg border border-[#484A85] bg-[#101229] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#F5F1E8]">
                    {formatEditorialDate(selectedMapDate)}
                  </p>
                  <p className="mt-0.5 text-[#B3BDCC]">
                    {selectedDayDetails.totalMissions > 0 ? (
                      <>
                        <span className="font-numeric text-[#F5F1E8]">
                          {selectedDayDetails.completedMissions}/{selectedDayDetails.totalMissions}
                        </span>{' '}
                        missions ·{' '}
                        <span className="font-numeric text-[#F5F1E8]">
                          {selectedDayDetails.anchorsDone}/{selectedDayDetails.totalAnchors}
                        </span>{' '}
                        anchors
                      </>
                    ) : selectedDayDetails.isQualified ? (
                      'Historical qualified consistency day recorded'
                    ) : selectedDayDetails.isShielded ? (
                      'Streak Shield protected continuity on this missed day'
                    ) : (
                      'No missions logged for this date'
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {selectedDayDetails.xpDay > 0 && (
                    <span className="font-numeric font-semibold text-[#B9E982]">
                      +{selectedDayDetails.xpDay} XP
                    </span>
                  )}
                  <span
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                      selectedDayDetails.isQualified
                        ? 'bg-[#B9E982] text-[#0B0D14]'
                        : selectedDayDetails.isShielded
                          ? 'bg-[#80D8D5] text-[#0B0D14]'
                          : selectedDayDetails.isBreak
                            ? 'bg-[#4A2029] text-[#E79582]'
                            : 'bg-[#22254D] text-[#B3BDCC]'
                    }`}
                  >
                    {selectedDayDetails.isQualified
                      ? 'Qualified Day'
                      : selectedDayDetails.isShielded
                        ? 'Shield-Protected'
                        : selectedDayDetails.isBreak
                          ? 'Streak Broken'
                          : 'Not Qualified'}
                  </span>
                </div>
              </div>

              {selectedDayDetails.isShielded && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#80D8D5]">
                  <Shield className="h-3.5 w-3.5" />
                  Streak Shield automatically consumed on {selectedMapDate}.
                </p>
              )}

              {selectedDayDetails.missedMissions.length > 0 && (
                <div className="mt-2.5 border-t border-[#484A85]/60 pt-2">
                  <p className="text-[11px] font-semibold text-[#E79582]">
                    Missed missions (-{selectedDayDetails.missedMissions.length * MISSED_MISSION_XP_PENALTY} XP):
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-[#B3BDCC]">
                    {selectedDayDetails.missedMissions.slice(0, 3).map((m) => (
                      <li key={m.id} className="truncate">
                        • {m.title}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#484A85] bg-[#101229] px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[#B3BDCC]">
                  <Shield className="h-4 w-4 text-[#80D8D5]" />
                  <span>Streak Shield</span>
                </div>
                <span className="font-numeric text-sm font-semibold text-[#80D8D5]">
                  {shield.shieldCount}/{shield.maxShields}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#484A85] bg-[#101229] px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-[#B3BDCC]">
                  <ShieldAlert className="h-4 w-4 text-[#E79582]" />
                  <span>Broken Streaks</span>
                </div>
                <span className="font-numeric text-sm font-semibold text-[#E79582]">
                  {brokenCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION C — MISSION STATISTICS */}
      <section aria-label="Mission statistics" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#484A85] bg-[#181A38] p-6 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#484A85]/70 pb-3.5">
            <CheckCircle2 className="h-4 w-4 text-[#B9E982]" />
            <h2 className="font-editorial text-2xl text-[#F5F1E8]">Mission Statistics</h2>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-4 border-b border-[#484A85]/70 pb-5">
            <div className="rounded-lg border border-[#484A85]/80 bg-[#22254D] p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">Completed</p>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#F5F1E8]">
                {stats.completedMissions}
                <span className="text-xs font-normal text-[#8995A6]"> / {stats.totalMissions}</span>
              </p>
            </div>
            <div className="rounded-lg border border-[#484A85]/80 bg-[#22254D] p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">Anchors Done</p>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#F5F1E8]">
                {stats.completedAnchors}
                <span className="text-xs font-normal text-[#8995A6]"> / {stats.totalAnchors}</span>
              </p>
            </div>
            <div className="rounded-lg border border-[#484A85]/80 bg-[#22254D] p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">Success Rate</p>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#B9E982]">
                {stats.completionRate}%
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B6A0F5]">
              Category Mastery
            </p>
            {stats.byCategory.map((item) => (
              <div key={item.category} className="grid grid-cols-12 items-center gap-3 text-xs">
                <span className="col-span-3 font-medium text-[#F5F1E8]">{item.category}</span>
                <div className="col-span-6 h-2.5 overflow-hidden rounded-full bg-[#101229]">
                  <div
                    className="h-full rounded-full bg-[#B9E982] transition-all duration-300"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
                <span className="col-span-3 text-right font-numeric text-[#B3BDCC]">
                  {item.completed}/{item.total} ({item.pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#484A85] bg-[#181A38] p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#484A85]/70 pb-3.5">
            <h2 className="font-editorial text-2xl text-[#F5F1E8]">Recent Activity</h2>
            <span className="font-numeric text-xs font-semibold text-[#B9E982]">
              +{MISSION_XP_REWARD} XP each
            </span>
          </div>

          {stats.recentCompleted.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#B3BDCC]">
              Complete a mission in Daily Workspace to populate your activity log.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-[#484A85]/55">
              {stats.recentCompleted.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#F5F1E8]">{m.title}</p>
                    <p className="mt-0.5 text-[#8995A6]">
                      {m.category}
                      {m.isAnchor ? ' · Daily Anchor' : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-numeric font-medium text-[#B9E982]">
                    {formatShortDate(m.scheduledDate)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* SECTION D — XP LEDGER */}
      <section
        aria-label="XP transaction ledger"
        className="rounded-xl border border-[#484A85] bg-[#181A38] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#484A85]/70 pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <History className="h-4 w-4 text-[#B6A0F5]" />
            <h2 className="font-editorial text-2xl text-[#F5F1E8]">XP Ledger</h2>
            {xpDebt > 0 && (
              <span className="rounded border border-[#E79582]/50 bg-[#26131A] px-2.5 py-0.5 font-numeric text-[11px] font-semibold text-[#E79582]">
                XP Debt: {xpDebt} XP (repaid from next earned XP)
              </span>
            )}
          </div>

          <div className="inline-flex rounded-md border border-[#484A85] bg-[#101229] p-0.5 text-xs">
            {(['all', 'earned', 'spent'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setLedgerFilter(f)}
                className={`rounded px-3 py-1 capitalize transition-colors ${
                  ledgerFilter === f
                    ? 'bg-[#B6A0F5] font-semibold text-[#0B0D14]'
                    : 'text-[#8995A6] hover:text-[#F5F1E8]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#B3BDCC]">
            No XP transactions match this filter.
          </p>
        ) : (
          <ul className="divide-y divide-[#484A85]/55">
            {filteredTransactions.slice(0, 25).map((tx) => {
              const isEarned = tx.type === 'earned';
              const isPenalty = tx.sourceType === 'missed_task_penalty';
              const isShieldPurchase = tx.sourceType === 'streak_shield_purchase';
              return (
                <li
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                        isPenalty
                          ? 'border-[#E79582]/50 bg-[#26131A] text-[#E79582]'
                          : isShieldPurchase
                            ? 'border-[#80D8D5]/50 bg-[#12323D] text-[#80D8D5]'
                            : isEarned
                              ? 'border-[#B9E982]/45 bg-[#162C27] text-[#B9E982]'
                              : 'border-[#EBC47F]/45 bg-[#2B231E] text-[#EBC47F]'
                      }`}
                    >
                      {isEarned ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : isShieldPurchase ? (
                        <Shield className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#F5F1E8]">{tx.description}</p>
                      <p className="font-numeric text-[11px] text-[#8995A6]">
                        {formatTimeShort(tx.timestamp)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-numeric text-sm font-semibold ${
                      isPenalty
                        ? 'text-[#E79582]'
                        : isShieldPurchase
                          ? 'text-[#80D8D5]'
                          : isEarned
                            ? 'text-[#B9E982]'
                            : 'text-[#EBC47F]'
                    }`}
                  >
                    {isEarned ? '+' : '-'}
                    {tx.amount} XP
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* SECTION E — FOCUS SESSION HISTORY */}
      <section
        aria-label="Focus session history"
        className="rounded-xl border border-[#484A85] bg-[#181A38] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#484A85]/70 pb-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#80D8D5]" />
            <h2 className="font-editorial text-2xl text-[#F5F1E8]">Focus Session History</h2>
          </div>
          <span className="font-numeric text-xs text-[#B3BDCC]">
            {focusHistory.length} session{focusHistory.length === 1 ? '' : 's'} logged
          </span>
        </div>

        {focusHistory.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#B3BDCC]">
            Start a mission focus block in Daily Workspace to build your focus log.
          </p>
        ) : (
          <ul className="divide-y divide-[#484A85]/55">
            {focusHistory.slice(0, 20).map((session) => {
              const linkedMission = missions.find((m) => m.id === session.missionId);
              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#F5F1E8]">
                      {session.missionTitle}
                    </p>
                    <p className="mt-0.5 font-numeric text-[#8995A6]">
                      {formatTimeShort(session.startedAt)} · {formatDurationMMSS(session.elapsedSeconds)} elapsed of {Math.round(session.durationSeconds / 60)}m
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                        session.status === 'completed'
                          ? 'bg-[#B9E982]/18 text-[#B9E982]'
                          : session.status === 'cancelled'
                            ? 'bg-[#E79582]/18 text-[#E79582]'
                            : 'bg-[#80D8D5]/18 text-[#80D8D5]'
                      }`}
                    >
                      {session.status}
                    </span>

                    {linkedMission && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSection('workspace');
                          openMissionDetails(linkedMission.id);
                        }}
                        className="rounded border border-[#484A85] bg-[#101229] px-2.5 py-1 text-[11px] font-medium text-[#B6A0F5] hover:bg-[#23264F]"
                      >
                        View Mission
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
