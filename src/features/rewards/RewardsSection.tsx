import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  CakeSlice,
  Check,
  Coffee,
  Compass,
  Crown,
  Film,
  Gift,
  Lock,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import { FIXED_REWARD_MILESTONES } from '@/lib/constants';
import { formatTimeShort, getLocalDateKey } from '@/lib/date';
import {
  computeCurrentStreak,
  computeCycleStreak,
  getMilestoneStatus,
  getNextMilestone,
} from '@/lib/streak';
import { useKarmStore } from '@/store/useKarmStore';

const MILESTONE_ICONS: Record<string, typeof Award> = {
  'milestone-7': UtensilsCrossed,
  'milestone-14': Film,
  'milestone-21': Sparkles,
  'milestone-30': CakeSlice,
  'milestone-45': Coffee,
  'milestone-60': ShoppingBag,
  'milestone-75': Compass,
  'milestone-100': Crown,
};

export function RewardsSection() {
  const qualifiedDates = useKarmStore((s) => s.qualifiedDates);
  const shieldedDates = useKarmStore((s) => s.shieldedDates);
  const currentCycle = useKarmStore((s) => s.currentCycle);
  const cycleStreakOffset = useKarmStore((s) => s.cycleStreakOffset);
  const claimedMilestoneIdsInCycle = useKarmStore((s) => s.claimedMilestoneIdsInCycle);
  const rewardClaimHistory = useKarmStore((s) => s.rewardClaimHistory);

  const claimMilestone = useKarmStore((s) => s.claimMilestone);
  const startNewRewardCycle = useKarmStore((s) => s.startNewRewardCycle);

  const [claimingId, setClaimingId] = useState<string | null>(null);

  const handleClaim = async (milestoneId: string) => {
    if (claimingId) return;
    setClaimingId(milestoneId);
    try {
      await claimMilestone(milestoneId);
    } finally {
      setClaimingId(null);
    }
  };

  const todayKey = getLocalDateKey();
  const currentStreak = computeCurrentStreak(qualifiedDates, todayKey, shieldedDates);
  const cycleStreak = computeCycleStreak(currentStreak, cycleStreakOffset);
  const cycleBaseDay = (currentCycle - 1) * 100;

  const sortedMilestones = [...FIXED_REWARD_MILESTONES].sort(
    (a, b) => a.streakDays - b.streakDays
  );
  const pathMilestones = sortedMilestones.filter((m) => m.streakDays < 100);
  const grandFinale = sortedMilestones.find((m) => m.streakDays === 100)!;

  const nextMilestone = getNextMilestone(
    FIXED_REWARD_MILESTONES,
    cycleStreak,
    claimedMilestoneIdsInCycle
  );

  const canStartNextCycle =
    cycleStreak >= 100 || claimedMilestoneIdsInCycle.includes('milestone-100');

  const cycleProgressPercent = Math.min(100, Math.round((cycleStreak / 100) * 100));

  const renderMilestoneIcon = (id: string, className = 'h-4 w-4') => {
    const Icon = MILESTONE_ICONS[id] ?? Award;
    return <Icon className={className} />;
  };

  const grandStatus = getMilestoneStatus(
    grandFinale,
    cycleStreak,
    claimedMilestoneIdsInCycle
  );
  const grandDisplayDay = cycleBaseDay + grandFinale.streakDays;
  const grandDaysLeft = Math.max(0, grandFinale.streakDays - cycleStreak);

  return (
    <div className="space-y-9">
      {/* REWARDS SHOWCASE HEADER — Rich Dark Plum (#22142D) × Champagne Gold (#EBC47F) × Soft Violet (#B6A0F5) */}
      <section className="rounded-xl border border-[#5D3F73] border-l-4 border-l-[#EBC47F] bg-[#22142D] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 border-b border-[#5D3F73]/65 pb-6 lg:flex-row lg:items-end">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#EBC47F]">
              The Consistency Path · Cycle {currentCycle} (Days {cycleBaseDay + 1}–{cycleBaseDay + 100})
            </p>
            <h1 className="font-editorial text-3xl font-normal tracking-tight text-[#F5F1E8] sm:text-4xl">
              Personal Reward Journey
            </h1>
            <p className="max-w-2xl text-sm text-[#B3BDCC]">
              Eight fixed real-life treats unlocked solely through unbroken daily anchor consistency. Milestones repeat every 100-day cycle and reset if consistency breaks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-[#5D3F73] bg-[#2E1C3D] px-4 py-2.5">
              <span className="block text-[10px] uppercase tracking-wider text-[#B6A0F5]">
                Active Streak
              </span>
              <span className="font-numeric text-xl font-semibold text-[#F5F1E8]">
                {currentStreak} <span className="text-xs font-normal text-[#EBC47F]">days</span>
              </span>
            </div>

            <div className="rounded-xl border border-[#5D3F73] bg-[#2E1C3D] px-4 py-2.5">
              <span className="block text-[10px] uppercase tracking-wider text-[#B6A0F5]">
                Cycle Progress
              </span>
              <span className="font-numeric text-xl font-semibold text-[#EBC47F]">
                {Math.min(cycleStreak, 100)}
                <span className="text-xs font-normal text-[#B3BDCC]"> / 100d</span>
              </span>
            </div>

            {canStartNextCycle && (
              <button
                type="button"
                onClick={() => void startNewRewardCycle()}
                className="inline-flex items-center gap-2 rounded-md bg-[#EBC47F] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Begin Cycle {currentCycle + 1}
              </button>
            )}
          </div>
        </div>

        {/* 8-Stage Cycle Overview Bar */}
        <div className="mt-5 grid grid-cols-4 gap-2.5 sm:grid-cols-8">
          {sortedMilestones.map((m) => {
            const st = getMilestoneStatus(m, cycleStreak, claimedMilestoneIdsInCycle);
            const displayDay = cycleBaseDay + m.streakDays;
            return (
              <div
                key={m.id}
                className={`rounded-lg border px-2.5 py-2.5 text-center transition-colors ${
                  st === 'unlocked'
                    ? 'border-[#EBC47F] bg-[#3E2752] text-[#EBC47F]'
                    : st === 'claimed'
                      ? 'border-[#B9E982]/55 bg-[#1D2829] text-[#B9E982]'
                      : 'border-[#5D3F73]/60 bg-[#170D1F] text-[#B3BDCC]'
                }`}
              >
                <span className="font-numeric block text-xs font-semibold">{displayDay}d</span>
                <span className="mt-0.5 block truncate text-[10px] text-[#8995A6]">
                  {st === 'unlocked' ? 'Ready' : st === 'claimed' ? 'Claimed' : 'Locked'}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Featured Upcoming / Unlocked Milestone Spotlight */}
      {nextMilestone && (
        <section
          aria-label="Featured upcoming milestone"
          className="rounded-xl border border-[#EBC47F]/60 bg-[#2E1C3D] p-6 sm:p-7"
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border ${
                  cycleStreak >= nextMilestone.streakDays
                    ? 'border-[#EBC47F] bg-[#EBC47F] text-[#0B0D14]'
                    : 'border-[#EBC47F]/50 bg-[#1B1024] text-[#EBC47F]'
                }`}
              >
                {renderMilestoneIcon(nextMilestone.id, 'h-6 w-6')}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#EBC47F]">
                    {cycleStreak >= nextMilestone.streakDays
                      ? 'Milestone Unlocked'
                      : 'Nearest Milestone Ahead'}
                  </span>
                  <span className="rounded border border-[#B6A0F5]/40 bg-[#170D1F] px-2 py-0.5 font-numeric text-[11px] font-semibold text-[#B6A0F5]">
                    Day {cycleBaseDay + nextMilestone.streakDays}
                  </span>
                </div>
                <h2 className="font-editorial text-2xl text-[#F5F1E8] sm:text-3xl">
                  {nextMilestone.title}
                </h2>
                <p className="max-w-xl text-sm text-[#B3BDCC]">{nextMilestone.description}</p>
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 rounded-xl border border-[#5D3F73] bg-[#190F22] p-4 lg:w-80">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-[#B3BDCC]">
                  {cycleStreak >= nextMilestone.streakDays
                    ? 'Threshold met'
                    : `${nextMilestone.streakDays - cycleStreak} day${
                        nextMilestone.streakDays - cycleStreak === 1 ? '' : 's'
                      } remaining`}
                </span>
                <span className="font-numeric font-semibold text-[#EBC47F]">
                  {Math.min(cycleStreak, nextMilestone.streakDays)} / {nextMilestone.streakDays}d
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[#2E1C3D]">
                <div
                  className="h-full rounded-full bg-[#EBC47F] transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((cycleStreak / nextMilestone.streakDays) * 100)
                    )}%`,
                  }}
                />
              </div>

              {cycleStreak >= nextMilestone.streakDays && (
                <button
                  type="button"
                  onClick={() => void claimMilestone(nextMilestone.id)}
                  className="mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#EBC47F] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299]"
                >
                  <Award className="h-4 w-4" />
                  Claim Milestone Reward
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* THE CONSISTENCY PATH — Connected Spine & Alternating Stages */}
      <section aria-label="Consistency progression path" className="relative py-2">
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-6 w-0.5 bg-[#4B325E] md:left-1/2 md:-translate-x-1/2"
          >
            <div
              className="w-full bg-[#EBC47F] transition-all duration-700"
              style={{ height: `${cycleProgressPercent}%` }}
            />
          </div>

          <ol className="space-y-8">
            {pathMilestones.map((milestone, idx) => {
              const status = getMilestoneStatus(
                milestone,
                cycleStreak,
                claimedMilestoneIdsInCycle
              );
              const isNext = nextMilestone?.id === milestone.id;
              const displayDay = cycleBaseDay + milestone.streakDays;
              const daysLeft = Math.max(0, milestone.streakDays - cycleStreak);
              const nodeProgress = Math.min(
                100,
                Math.round((cycleStreak / milestone.streakDays) * 100)
              );
              const alignLeft = idx % 2 === 0;

              return (
                <motion.li
                  key={milestone.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: idx * 0.03 }}
                  className="relative grid grid-cols-1 items-center gap-4 pl-16 md:grid-cols-2 md:gap-14 md:pl-0"
                >
                  {/* Spine Node Medallion */}
                  <div
                    className={`absolute left-6 top-6 z-10 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full border-2 transition-colors md:left-1/2 md:top-1/2 md:-translate-y-1/2 ${
                      status === 'unlocked'
                        ? 'border-[#EBC47F] bg-[#EBC47F] text-[#0B0D14]'
                        : status === 'claimed'
                          ? 'border-[#B9E982] bg-[#172826] text-[#B9E982]'
                          : isNext
                            ? 'border-[#EBC47F] bg-[#2E1C3D] text-[#EBC47F]'
                            : 'border-[#5D3F73] bg-[#190F22] text-[#B6A0F5]'
                    }`}
                  >
                    {status === 'claimed' ? (
                      <Check className="h-4 w-4" strokeWidth={2.5} />
                    ) : (
                      renderMilestoneIcon(milestone.id, 'h-4 w-4')
                    )}
                  </div>

                  {/* Alternating Plum Stage Card */}
                  <div
                    className={`${
                      alignLeft ? 'md:col-start-1 md:text-right' : 'md:col-start-2 md:text-left'
                    }`}
                  >
                    <article
                      className={`rounded-xl border p-5 transition-colors ${
                        status === 'unlocked'
                          ? 'border-[#EBC47F] bg-[#3B244E]'
                          : status === 'claimed'
                            ? 'border-[#B9E982]/45 bg-[#1B222E]'
                            : isNext
                              ? 'border-[#EBC47F]/65 bg-[#2E1C3D]'
                              : 'border-[#5D3F73]/75 bg-[#22142D]'
                      }`}
                    >
                      <div
                        className={`flex flex-wrap items-center gap-2 ${
                          alignLeft ? 'md:justify-end' : 'md:justify-start'
                        }`}
                      >
                        <span className="font-numeric text-xs font-semibold tracking-wider text-[#B6A0F5]">
                          STAGE {String(idx + 1).padStart(2, '0')} ·{' '}
                          <span className="text-[#EBC47F]">DAY {displayDay}</span>
                        </span>

                        {status === 'locked' && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#5D3F73] bg-[#150C1D] px-2 py-0.5 text-[11px] text-[#B3BDCC]">
                            <Lock className="h-2.5 w-2.5" />
                            Locked
                          </span>
                        )}
                        {status === 'unlocked' && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#EBC47F] px-2 py-0.5 text-[11px] font-bold text-[#0B0D14]">
                            <Sparkles className="h-2.5 w-2.5" />
                            Unlocked
                          </span>
                        )}
                        {status === 'claimed' && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#B9E982]/20 px-2 py-0.5 text-[11px] font-semibold text-[#B9E982]">
                            <Check className="h-2.5 w-2.5" />
                            Claimed
                          </span>
                        )}
                      </div>

                      <h3 className="font-editorial mt-2 text-2xl text-[#F5F1E8]">
                        {milestone.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#B3BDCC]">
                        {milestone.description}
                      </p>

                      <div className="mt-4 space-y-2">
                        <div
                          className={`flex items-center justify-between text-xs ${
                            alignLeft ? 'md:flex-row-reverse' : ''
                          }`}
                        >
                          <span className="text-[#8995A6]">
                            {status === 'locked'
                              ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining`
                              : status === 'unlocked'
                                ? 'Ready to claim'
                                : `Enjoyed in Cycle ${currentCycle}`}
                          </span>
                          <span className="font-numeric font-medium text-[#F5F1E8]">
                            {Math.min(cycleStreak, milestone.streakDays)}/{milestone.streakDays}d
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#150C1D]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              status === 'claimed' ? 'bg-[#B9E982]' : 'bg-[#EBC47F]'
                            }`}
                            style={{ width: `${nodeProgress}%` }}
                          />
                        </div>
                      </div>

                      {status === 'unlocked' && (
                        <div
                          className={`mt-4 flex ${
                            alignLeft ? 'md:justify-end' : 'md:justify-start'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={claimingId !== null}
                            onClick={() => void handleClaim(milestone.id)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#EBC47F] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299] disabled:opacity-60"
                          >
                            <Award className="h-3.5 w-3.5" />
                            {claimingId === milestone.id ? 'Claiming...' : `Claim ${milestone.title}`}
                          </button>
                        </div>
                      )}
                    </article>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </div>

        {/* 100-DAY GRAND FINALE MONUMENT */}
        <article
          aria-label="100-day grand finale milestone"
          className={`relative mt-10 rounded-xl border-2 p-6 sm:p-8 ${
            grandStatus === 'unlocked'
              ? 'border-[#EBC47F] bg-[#3B244E]'
              : grandStatus === 'claimed'
                ? 'border-[#B9E982]/60 bg-[#1B242B]'
                : 'border-[#EBC47F]/55 bg-[#2B1939]'
          }`}
        >
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#EBC47F]/65 bg-[#170D1F] text-[#EBC47F]">
                  <Crown className="h-6 w-6" />
                </span>
                <div>
                  <span className="font-numeric text-xs font-semibold uppercase tracking-[0.2em] text-[#EBC47F]">
                    Stage 08 · Grand Finale · Day {grandDisplayDay}
                  </span>
                  <h2 className="font-editorial text-3xl text-[#F5F1E8]">
                    {grandFinale.title}
                  </h2>
                </div>
              </div>

              <p className="max-w-2xl text-sm leading-relaxed text-[#B3BDCC]">
                {grandFinale.description}
              </p>

              {grandFinale.bundledTreats && (
                <div className="pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#EBC47F]">
                    All Six Bundled Treats Included Together
                  </p>
                  <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {grandFinale.bundledTreats.map((treat) => (
                      <li
                        key={treat}
                        className="flex items-center gap-2.5 rounded-lg border border-[#EBC47F]/35 bg-[#170D1F] px-3.5 py-2.5 text-xs font-medium text-[#F5F1E8]"
                      >
                        <Gift className="h-3.5 w-3.5 shrink-0 text-[#EBC47F]" />
                        <span>{treat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex w-full shrink-0 flex-col gap-3 rounded-xl border border-[#EBC47F]/40 bg-[#170D1F] p-5 lg:w-72">
              <div className="flex items-center justify-between text-xs">
                <span className="uppercase tracking-wider text-[#B3BDCC]">Status</span>
                <span className="font-semibold text-[#EBC47F] capitalize">{grandStatus}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[#B3BDCC]">Distance</span>
                <span className="font-numeric text-lg font-semibold text-[#F5F1E8]">
                  {grandStatus === 'locked' ? `${grandDaysLeft}d left` : 'Complete'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#2E1C3D]">
                <div
                  className="h-full rounded-full bg-[#EBC47F]"
                  style={{ width: `${cycleProgressPercent}%` }}
                />
              </div>

              {grandStatus === 'unlocked' && (
                <button
                  type="button"
                  disabled={claimingId !== null}
                  onClick={() => void handleClaim(grandFinale.id)}
                  className="mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#EBC47F] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#F3D299] disabled:opacity-60"
                >
                  <Crown className="h-4 w-4" />
                  Claim Grand Reward
                </button>
              )}

              {canStartNextCycle && (
                <button
                  type="button"
                  onClick={() => void startNewRewardCycle()}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-[#EBC47F]/55 bg-[#2E1C3D] px-4 py-2 text-xs font-medium text-[#F5F1E8] hover:bg-[#3B244E]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Begin Cycle {currentCycle + 1}
                </button>
              )}
            </div>
          </div>
        </article>
      </section>

      {/* Reward Archive */}
      <section className="rounded-xl border border-[#5D3F73] bg-[#22142D] p-6">
        <div className="flex items-center justify-between border-b border-[#5D3F73]/60 pb-3.5">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#EBC47F]" />
            <h2 className="font-editorial text-2xl text-[#F5F1E8]">Reward Archive</h2>
          </div>
          <span className="font-numeric text-xs text-[#B3BDCC]">
            {rewardClaimHistory.length} claimed
          </span>
        </div>

        {rewardClaimHistory.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#B3BDCC]">
            No milestone treats claimed yet. Reach 7 consecutive qualified days to unlock Pav bhaji.
          </p>
        ) : (
          <ul className="divide-y divide-[#5D3F73]/50">
            {rewardClaimHistory.map((claim) => (
              <li
                key={claim.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded border border-[#EBC47F]/45 bg-[#2E1C3D] px-2.5 py-0.5 font-numeric text-xs font-semibold text-[#EBC47F]">
                    Cycle {claim.cycle} · Day {claim.cycleDayNumber ?? claim.streakDays}
                  </span>
                  <span className="font-medium text-[#F5F1E8]">{claim.title}</span>
                </div>
                <span className="font-numeric text-xs text-[#8995A6]">
                  {formatTimeShort(claim.claimedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
