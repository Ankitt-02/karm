import { Anchor, Award, Clock, Flame, Shield, ShieldAlert, Sparkles } from 'lucide-react';
import { FIXED_REWARD_MILESTONES } from '@/lib/constants';
import { formatDurationMMSS, formatMinutesReadable, getLocalDateKey } from '@/lib/date';
import { computeLevelFromXp } from '@/lib/progression';
import {
  computeCurrentStreak,
  computeCycleStreak,
  getNextMilestone,
  isDateAnchorQualified,
} from '@/lib/streak';
import { useKarmStore } from '@/store/useKarmStore';

export function ProgressionStrip() {
  const lifetimeXp = useKarmStore((s) => s.lifetimeXp);
  const availableXp = useKarmStore((s) => s.availableXp);
  const xpDebt = useKarmStore((s) => s.xpDebt);
  const qualifiedDates = useKarmStore((s) => s.qualifiedDates);
  const shieldedDates = useKarmStore((s) => s.shieldedDates);
  const shield = useKarmStore((s) => s.shield);
  const missions = useKarmStore((s) => s.missions);
  const currentCycle = useKarmStore((s) => s.currentCycle);
  const cycleStreakOffset = useKarmStore((s) => s.cycleStreakOffset);
  const claimedMilestoneIdsInCycle = useKarmStore((s) => s.claimedMilestoneIdsInCycle);
  const wallet = useKarmStore((s) => s.wallet);
  const focus = useKarmStore((s) => s.focus);
  const activeProtocol = useKarmStore((s) => s.activeAccountabilityProtocol);

  const setActiveSection = useKarmStore((s) => s.setActiveSection);
  const setFocusOverlayOpen = useKarmStore((s) => s.setFocusOverlayOpen);
  const setAccountabilityModalOpen = useKarmStore((s) => s.setAccountabilityModalOpen);

  const todayKey = getLocalDateKey();
  const currentStreak = computeCurrentStreak(qualifiedDates, todayKey, shieldedDates);
  const cycleStreak = computeCycleStreak(currentStreak, cycleStreakOffset);
  const nextMilestone = getNextMilestone(
    FIXED_REWARD_MILESTONES,
    cycleStreak,
    claimedMilestoneIdsInCycle
  );
  const levelInfo = computeLevelFromXp(lifetimeXp);

  const todayAnchors = missions.filter(
    (m) => m.scheduledDate === todayKey && m.isAnchor
  );
  const todayAnchorsDone = todayAnchors.filter((m) => m.status === 'completed').length;
  const todayQualified = isDateAnchorQualified(missions, todayKey);

  const totalEntSeconds =
    wallet.youtubeSecondsRemaining + wallet.instagramSecondsRemaining;

  const focusedMission = focus.missionId
    ? missions.find((m) => m.id === focus.missionId)
    : null;

  const nextMilestoneDisplayDay = nextMilestone
    ? (currentCycle - 1) * 100 + nextMilestone.streakDays
    : null;

  return (
    <div
      aria-label="Progression summary"
      className="border-b border-[#354256]/80 bg-[#121723]"
    >
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-2.5 text-xs sm:px-8 lg:px-10 xl:flex-nowrap">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {/* Level & Spendable XP */}
          <button
            type="button"
            onClick={() => setActiveSection('progression')}
            className="group flex items-center gap-2 text-left transition-colors"
          >
            <span className="rounded border border-[#B6A0F5]/45 bg-[#1F1C3A] px-2 py-0.5 font-numeric text-[11px] font-semibold text-[#B6A0F5]">
              LVL {levelInfo.level}
            </span>
            <Sparkles className="h-3.5 w-3.5 text-[#B9E982]" />
            <span className="text-[#B3BDCC] group-hover:text-[#F5F1E8]">Available XP</span>
            <span className="font-numeric font-semibold text-[#B9E982]">
              {availableXp.toLocaleString()}
            </span>
            {xpDebt > 0 && (
              <span className="rounded border border-[#E79582]/45 bg-[#26131A] px-1.5 py-0.5 font-numeric text-[10px] font-semibold text-[#E79582]">
                Debt: {xpDebt} XP
              </span>
            )}
          </button>

          <span className="hidden h-3.5 w-px bg-[#354256] sm:inline-block" aria-hidden="true" />

          {/* Current Streak */}
          <button
            type="button"
            onClick={() => setActiveSection('progression')}
            className="group flex items-center gap-2 text-left transition-colors"
          >
            <Flame className="h-3.5 w-3.5 text-[#B9E982]" />
            <span className="text-[#B3BDCC] group-hover:text-[#F5F1E8]">Streak</span>
            <span className="font-numeric font-semibold text-[#F5F1E8]">
              {currentStreak} {currentStreak === 1 ? 'day' : 'days'}
            </span>
            {todayAnchors.length > 0 && (
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-numeric text-[11px] font-medium ${
                  todayQualified
                    ? 'bg-[#B9E982]/20 text-[#B9E982] ring-1 ring-[#B9E982]/40'
                    : 'bg-[#202B3D] text-[#B3BDCC]'
                }`}
              >
                <Anchor className="h-2.5 w-2.5" />
                {todayAnchorsDone}/{todayAnchors.length}
              </span>
            )}
          </button>

          <span className="hidden h-3.5 w-px bg-[#354256] sm:inline-block" aria-hidden="true" />

          {/* Next Milestone */}
          <button
            type="button"
            onClick={() => setActiveSection('rewards')}
            className="group flex items-center gap-2 text-left transition-colors"
          >
            <Award className="h-3.5 w-3.5 text-[#EBC47F]" />
            <span className="text-[#B3BDCC] group-hover:text-[#F5F1E8]">Next Reward</span>
            {nextMilestone && nextMilestoneDisplayDay ? (
              <span className="font-medium text-[#F5F1E8]">
                <span className="font-numeric text-[#EBC47F]">
                  {nextMilestoneDisplayDay}d
                </span>
                <span className="mx-1.5 text-[#8995A6]">·</span>
                <span>{nextMilestone.title}</span>
                {cycleStreak >= nextMilestone.streakDays ? (
                  <span className="ml-2 rounded bg-[#EBC47F] px-1.5 py-0.5 text-[10px] font-bold text-[#0B0D14]">
                    Unlocked
                  </span>
                ) : (
                  <span className="ml-1.5 font-numeric text-[11px] text-[#8995A6]">
                    ({nextMilestone.streakDays - cycleStreak}d left)
                  </span>
                )}
              </span>
            ) : (
              <span className="font-medium text-[#EBC47F]">Cycle complete</span>
            )}
          </button>

          <span className="hidden h-3.5 w-px bg-[#354256] sm:inline-block" aria-hidden="true" />

          {/* Earned Media */}
          <button
            type="button"
            onClick={() => setActiveSection('time-exchange')}
            className="group flex items-center gap-2 text-left transition-colors"
          >
            <Clock className="h-3.5 w-3.5 text-[#80D8D5]" />
            <span className="text-[#B3BDCC] group-hover:text-[#F5F1E8]">Earned Media</span>
            <span className="font-numeric font-semibold text-[#80D8D5]">
              {formatMinutesReadable(totalEntSeconds)}
            </span>
          </button>
        </div>

        {/* Right live indicators */}
        <div className="flex shrink-0 items-center gap-2">
          {shield.shieldCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveSection('time-exchange')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#80D8D5]/45 bg-[#0F242D] px-2.5 py-1 text-[11px] font-semibold text-[#80D8D5] transition-colors hover:bg-[#15323E]"
            >
              <Shield className="h-3 w-3" />
              <span>Shield Ready</span>
            </button>
          )}

          {activeProtocol && (
            <button
              type="button"
              onClick={() => setAccountabilityModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E79582]/55 bg-[#26131A] px-2.5 py-1 text-[11px] font-semibold text-[#F5F1E8] transition-colors hover:bg-[#341A23]"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-[#E79582]" />
              <span>Recovery Pending</span>
            </button>
          )}

          {focusedMission && focus.isRunning && (
            <button
              type="button"
              onClick={() => setFocusOverlayOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#B9E982]/45 bg-[#171E2B] px-2.5 py-1 text-[11px] font-medium text-[#F5F1E8] transition-colors hover:bg-[#202B3D]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#B9E982]" aria-hidden="true" />
              <span>Focus</span>
              <span className="font-numeric text-[#B9E982]">
                {formatDurationMMSS(focus.remainingSeconds)}
              </span>
            </button>
          )}

          {wallet.timer.activePlatform && (
            <button
              type="button"
              onClick={() => setActiveSection('time-exchange')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#80D8D5]/45 bg-[#0F242D] px-2.5 py-1 text-[11px] font-medium text-[#F5F1E8] transition-colors hover:bg-[#15323E]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  wallet.timer.isRunning ? 'bg-[#80D8D5]' : 'bg-[#8995A6]'
                }`}
                aria-hidden="true"
              />
              <span className="capitalize">{wallet.timer.activePlatform}</span>
              <span className="font-numeric text-[#80D8D5]">
                {formatDurationMMSS(
                  wallet.timer.activePlatform === 'youtube'
                    ? wallet.youtubeSecondsRemaining
                    : wallet.instagramSecondsRemaining
                )}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
