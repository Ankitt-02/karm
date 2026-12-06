import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  Clock,
  Info,
  MonitorPlay,
  Pause,
  Play,
  Shield,
  ShieldCheck,
  Sparkles,
  Square,
  TimerReset,
} from 'lucide-react';
import {
  ENTERTAINMENT_PACKAGES_MINUTES,
  MINUTES_PER_EXCHANGE_UNIT,
  STREAK_SHIELD_MAX_INVENTORY,
  STREAK_SHIELD_XP_COST,
  XP_PER_FIVE_MINUTES,
  XP_PER_MINUTE,
} from '@/lib/constants';
import {
  formatDurationMMSS,
  formatMinutesReadable,
  formatTimeShort,
  getLocalDateKey,
} from '@/lib/date';
import type { EntertainmentPlatform } from '@/lib/types';
import { useKarmStore } from '@/store/useKarmStore';

export function TimeExchangeSection() {
  const availableXp = useKarmStore((s) => s.availableXp);
  const wallet = useKarmStore((s) => s.wallet);
  const shield = useKarmStore((s) => s.shield);

  const purchaseEntertainmentMinutes = useKarmStore(
    (s) => s.purchaseEntertainmentMinutes
  );
  const purchaseStreakShield = useKarmStore((s) => s.purchaseStreakShield);
  const startEntertainmentSession = useKarmStore((s) => s.startEntertainmentSession);
  const pauseEntertainmentSession = useKarmStore((s) => s.pauseEntertainmentSession);
  const resumeEntertainmentSession = useKarmStore((s) => s.resumeEntertainmentSession);
  const stopEntertainmentSession = useKarmStore((s) => s.stopEntertainmentSession);

  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [pendingShieldConfirm, setPendingShieldConfirm] = useState(false);
  const [shieldError, setShieldError] = useState<string | null>(null);
  const [purchasingShield, setPurchasingShield] = useState(false);
  const [pendingPurchase, setPendingPurchase] = useState<{
    platform: EntertainmentPlatform;
    minutes: number;
    cost: number;
  } | null>(null);
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'purchased' | 'consumed' | 'expired'
  >('all');

  const todayKey = getLocalDateKey();
  const remainingAllowance = Math.max(
    0,
    wallet.dailyLimitMinutes - wallet.dailyPurchasedMinutes
  );

  const handleSelectPackage = (platform: EntertainmentPlatform, minutes: number) => {
    setPurchaseError(null);
    const cost = minutes * XP_PER_MINUTE;
    if (minutes > remainingAllowance) {
      setPurchaseError(
        `Daily entertainment cap reached (${wallet.dailyPurchasedMinutes}/${wallet.dailyLimitMinutes} min used today).`
      );
      return;
    }
    if (availableXp < cost) {
      setPurchaseError(
        `Insufficient XP: ${minutes}m requires ${cost} XP (you have ${availableXp} XP).`
      );
      return;
    }
    setPendingPurchase({ platform, minutes, cost });
  };

  const handleConfirmPurchase = async () => {
    if (!pendingPurchase || purchasing) return;
    setPurchaseError(null);
    setPurchasing(true);
    try {
      const result = await purchaseEntertainmentMinutes(
        pendingPurchase.platform,
        pendingPurchase.minutes
      );
      if (!result.ok && result.error) {
        setPurchaseError(result.error);
      } else {
        setPendingPurchase(null);
      }
    } finally {
      setPurchasing(false);
    }
  };

  const shieldOwned = shield.shieldCount >= STREAK_SHIELD_MAX_INVENTORY;
  const canBuyShield = !shieldOwned && availableXp >= STREAK_SHIELD_XP_COST;

  const handleConfirmShieldPurchase = async () => {
    if (purchasingShield || shieldOwned) return;
    setShieldError(null);
    setPurchasingShield(true);
    try {
      const res = await purchaseStreakShield();
      if (!res.ok && res.error) {
        setShieldError(res.error);
      } else {
        setPendingShieldConfirm(false);
      }
    } finally {
      setPurchasingShield(false);
    }
  };

  const activePlatform = wallet.timer.activePlatform;
  const activeSeconds =
    activePlatform === 'youtube'
      ? wallet.youtubeSecondsRemaining
      : activePlatform === 'instagram'
        ? wallet.instagramSecondsRemaining
        : 0;

  const youtubePurchases = useMemo(
    () => wallet.purchases.filter((p) => p.platform === 'youtube' && p.localDate === todayKey),
    [wallet.purchases, todayKey]
  );

  const instagramPurchases = useMemo(
    () =>
      wallet.purchases.filter((p) => p.platform === 'instagram' && p.localDate === todayKey),
    [wallet.purchases, todayKey]
  );

  const filteredEvents = useMemo(() => {
    if (historyFilter === 'all') return wallet.exchangeEvents;
    return wallet.exchangeEvents.filter((ev) => ev.kind === historyFilter);
  }, [wallet.exchangeEvents, historyFilter]);

  return (
    <div className="space-y-7">
      {/* TOP BAND: 7-col Time Bank Hero + 5-col Dominant Active Media Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* SECTION A — TIME BANK HERO (Deep Petrol #0F242D × Ice Cyan #80D8D5) */}
        <section
          aria-label="Time bank hero"
          className="flex flex-col justify-between rounded-xl border border-[#2D5E70] border-l-4 border-l-[#80D8D5] bg-[#0F242D] p-6 sm:p-7 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2D5E70]/70 pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#80D8D5]">
                Entertainment Marketplace · {XP_PER_FIVE_MINUTES} XP = {MINUTES_PER_EXCHANGE_UNIT} min
              </p>
              <h1 className="font-editorial mt-2 text-3xl font-normal tracking-tight text-[#F5F1E8] sm:text-4xl">
                Time Exchange
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-[#B3BDCC]">
                Earn leisure through finished work. Unused minutes expire at local midnight; no borrowing against future XP.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-md border border-[#EBC47F]/45 bg-[#09171D] px-3 py-1.5 text-xs font-medium text-[#EBC47F]">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="font-numeric">10 XP / min</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#2D5E70] bg-[#15323E] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">
                Available XP
              </span>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#EBC47F]">
                {availableXp.toLocaleString()}
              </p>
            </div>

            <div className="rounded-xl border border-[#2D5E70] bg-[#15323E] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">
                Purchased
              </span>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#F5F1E8]">
                {wallet.dailyPurchasedMinutes}{' '}
                <span className="text-xs font-normal text-[#8995A6]">min</span>
              </p>
            </div>

            <div className="rounded-xl border border-[#2D5E70] bg-[#15323E] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">
                Allowance Left
              </span>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#80D8D5]">
                {remainingAllowance}
                <span className="text-xs font-normal text-[#8995A6]">
                  /{wallet.dailyLimitMinutes}m
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-[#2D5E70] bg-[#15323E] p-4">
              <span className="text-[11px] uppercase tracking-wider text-[#B3BDCC]">
                Spent Today
              </span>
              <p className="font-numeric mt-1.5 text-2xl font-semibold text-[#B9E982]">
                {formatMinutesReadable(wallet.consumedSecondsToday)}
              </p>
            </div>
          </div>
        </section>

        {/* SECTION B — ACTIVE MEDIA SESSION CONSOLE */}
        <section
          aria-label="Active media session"
          className={`flex flex-col justify-between rounded-xl border p-6 sm:p-7 lg:col-span-5 ${
            activePlatform
              ? 'border-[#80D8D5] bg-[#133645]'
              : 'border-[#2D5E70] bg-[#122B36]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    wallet.timer.isRunning
                      ? 'bg-[#80D8D5]'
                      : activePlatform
                        ? 'bg-[#EBC47F]'
                        : 'bg-[#8995A6]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#80D8D5]">
                  Active Media Session
                </span>
              </div>

              {activePlatform ? (
                <div className="mt-2 flex items-center gap-2.5">
                  {activePlatform === 'youtube' ? (
                    <MonitorPlay className="h-5 w-5 text-[#EBC47F]" />
                  ) : (
                    <Camera className="h-5 w-5 text-[#80D8D5]" />
                  )}
                  <h2 className="font-editorial text-2xl capitalize text-[#F5F1E8]">
                    {activePlatform}
                  </h2>
                  <span className="rounded border border-[#80D8D5]/45 bg-[#09171D] px-2 py-0.5 text-[11px] font-medium text-[#80D8D5]">
                    {wallet.timer.isRunning ? 'Live Countdown' : 'Paused'}
                  </span>
                </div>
              ) : (
                <h2 className="font-editorial mt-2 text-2xl text-[#F5F1E8]">Standby Console</h2>
              )}
            </div>
          </div>

          <div className="my-4 rounded-xl border border-[#2D5E70] bg-[#09171D] px-5 py-4 text-center">
            <span className="block text-[10px] uppercase tracking-[0.2em] text-[#8995A6]">
              Remaining Session Time
            </span>
            <span className="font-numeric mt-1 block text-5xl font-semibold tracking-tight text-[#80D8D5]">
              {activePlatform ? formatDurationMMSS(activeSeconds) : '00:00'}
            </span>
          </div>

          {activePlatform ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {wallet.timer.isRunning ? (
                <button
                  type="button"
                  onClick={() => void pauseEntertainmentSession()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#F5F1E8] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#B3BDCC]"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void resumeEntertainmentSession()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#80D8D5] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#9BE3E0]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume
                </button>
              )}
              <button
                type="button"
                onClick={() => void stopEntertainmentSession()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#354256] bg-[#171E2B] px-4 py-2.5 text-xs font-medium text-[#F5F1E8] hover:bg-[#202B3D]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                End Session
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={wallet.youtubeSecondsRemaining <= 0}
                onClick={() => void startEntertainmentSession('youtube')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#EBC47F] px-3.5 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start YouTube
              </button>
              <button
                type="button"
                disabled={wallet.instagramSecondsRemaining <= 0}
                onClick={() => void startEntertainmentSession('instagram')}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#80D8D5] px-3.5 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#9BE3E0] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start Instagram
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Purchase Validation Error */}
      {purchaseError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[#E79582]/50 bg-[#26131A] px-4 py-3 text-xs font-medium text-[#E79582]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{purchaseError}</span>
        </div>
      )}

      {/* Two-step Purchase Confirmation */}
      {pendingPurchase && (
        <div
          role="region"
          aria-label="Confirm entertainment pass purchase"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EBC47F]/60 bg-[#1B202B] px-4 py-3 text-xs"
        >
          <div className="space-y-0.5">
            <p className="font-semibold text-[#F5F1E8]">
              Spend{' '}
              <span className="font-numeric text-[#EBC47F]">{pendingPurchase.cost} XP</span> for{' '}
              <span className="font-numeric text-[#80D8D5]">+{pendingPurchase.minutes}m</span>{' '}
              <span className="capitalize">{pendingPurchase.platform}</span>?
            </p>
            <p className="text-[#B3BDCC]">
              Daily cap after purchase:{' '}
              <span className="font-numeric text-[#F5F1E8]">
                {wallet.dailyPurchasedMinutes + pendingPurchase.minutes}/{wallet.dailyLimitMinutes} min
              </span>
              . Unspent balance expires at local midnight.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={purchasing}
              onClick={() => setPendingPurchase(null)}
              className="rounded-md border border-[#354256] bg-[#10141C] px-3 py-1.5 text-xs font-medium text-[#B3BDCC] hover:text-[#F5F1E8] disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={purchasing}
              onClick={() => void handleConfirmPurchase()}
              className="rounded-md bg-[#EBC47F] px-3.5 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#F3D299] disabled:opacity-60"
            >
              {purchasing ? 'Processing...' : 'Confirm Purchase'}
            </button>
          </div>
        </div>
      )}

      {/* STREAK SHIELD PROTECTION ITEM */}
      <section
        aria-label="Streak Shield"
        className="rounded-xl border border-[#80D8D5]/45 bg-[#112731] p-6"
      >
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <span
              className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                shieldOwned
                  ? 'border-[#B9E982]/60 bg-[#162C27] text-[#B9E982]'
                  : 'border-[#80D8D5]/50 bg-[#09171D] text-[#80D8D5]'
              }`}
            >
              {shieldOwned ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <Shield className="h-6 w-6" />
              )}
            </span>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-numeric text-[10px] font-semibold uppercase tracking-[0.18em] text-[#80D8D5]">
                  STREAK SHIELD · PROTECTION ITEM
                </span>
                <span
                  className={`rounded px-2 py-0.5 font-numeric text-[11px] font-semibold ${
                    shieldOwned
                      ? 'bg-[#B9E982] text-[#0B0D14]'
                      : 'border border-[#354256] bg-[#09171D] text-[#B3BDCC]'
                  }`}
                >
                  Inventory: {shield.shieldCount} / {shield.maxShields}{' '}
                  {shieldOwned ? 'Equipped' : 'Empty'}
                </span>
                <span className="rounded border border-[#EBC47F]/45 bg-[#262119] px-2 py-0.5 font-numeric text-[11px] font-semibold text-[#EBC47F]">
                  {STREAK_SHIELD_XP_COST.toLocaleString()} XP
                </span>
              </div>

              <h2 className="font-editorial text-2xl text-[#F5F1E8]">
                Streak Shield — 1-Day Protection
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-[#B3BDCC]">
                Automatically protects your active streak and prevents the Accountability Protocol if you miss one day&apos;s Daily Anchors. Must be purchased before the missed day, cannot restore an already-broken streak, does not stop -25 XP missed-mission penalties, and is non-refundable. Does not count toward your 30m daily media limit.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
            <button
              type="button"
              disabled={!canBuyShield || purchasingShield}
              onClick={() => {
                setShieldError(null);
                setPendingShieldConfirm(true);
              }}
              className="inline-flex items-center gap-2 rounded-md bg-[#80D8D5] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#9BE3E0] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Shield className="h-3.5 w-3.5" />
              {shieldOwned
                ? 'Shield Equipped (Max 1 Held)'
                : availableXp < STREAK_SHIELD_XP_COST
                  ? `Need ${STREAK_SHIELD_XP_COST.toLocaleString()} XP`
                  : `Buy Streak Shield (${STREAK_SHIELD_XP_COST.toLocaleString()} XP)`}
            </button>
            <span className="font-numeric text-[11px] text-[#8995A6]">
              {shieldOwned
                ? 'Maximum of 1 Streak Shield can be held at a time.'
                : availableXp < STREAK_SHIELD_XP_COST
                  ? `${(STREAK_SHIELD_XP_COST - availableXp).toLocaleString()} more XP needed`
                  : 'Ready to equip · No refunds'}
            </span>
          </div>
        </div>

        {shieldError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg border border-[#E79582]/50 bg-[#26131A] px-3.5 py-2.5 text-xs text-[#E79582]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{shieldError}</span>
          </div>
        )}

        {pendingShieldConfirm && !shieldOwned && (
          <div
            role="region"
            aria-label="Confirm Streak Shield purchase"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#80D8D5]/60 bg-[#09171D] px-4 py-3 text-xs"
          >
            <div>
              <p className="font-semibold text-[#F5F1E8]">
                Spend{' '}
                <span className="font-numeric text-[#EBC47F]">
                  {STREAK_SHIELD_XP_COST.toLocaleString()} XP
                </span>{' '}
                for 1 Streak Shield?
              </p>
              <p className="mt-0.5 text-[#B3BDCC]">
                All Streak Shield purchases are final (no refunds). Consumes automatically on your next missed anchor day.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={purchasingShield}
                onClick={() => setPendingShieldConfirm(false)}
                className="rounded-md border border-[#354256] bg-[#171E2B] px-3 py-1.5 text-xs font-medium text-[#B3BDCC] hover:text-[#F5F1E8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={purchasingShield}
                onClick={() => void handleConfirmShieldPurchase()}
                className="rounded-md bg-[#80D8D5] px-3.5 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#9BE3E0] disabled:opacity-60"
              >
                {purchasingShield ? 'Equipping...' : 'Confirm & Equip Shield'}
              </button>
            </div>
          </div>
        )}

        {shield.events.length > 0 && (
          <div className="mt-4 border-t border-[#2D5E70]/70 pt-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8995A6]">
              Streak Shield Log
            </p>
            <ul className="mt-2 space-y-1.5 text-xs">
              {shield.events.slice(0, 5).map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-[#B3BDCC]"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-numeric text-[10px] uppercase ${
                        ev.eventType === 'purchased'
                          ? 'bg-[#262119] text-[#EBC47F]'
                          : 'bg-[#12323D] text-[#80D8D5]'
                      }`}
                    >
                      {ev.eventType}
                    </span>
                    <span className="text-[#F5F1E8]">{ev.note}</span>
                  </span>
                  <span className="font-numeric text-[11px] text-[#8995A6]">
                    {ev.xpCost > 0 ? `-${ev.xpCost.toLocaleString()} XP · ` : ''}
                    {formatTimeShort(ev.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* SECTION C — DIFFERENTIATED ENTERTAINMENT EXCHANGE */}
      <section aria-label="Entertainment exchange" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* YOUTUBE — Screening Room (Charcoal Bronze #1B202B + Champagne #EBC47F) */}
        <article className="flex flex-col justify-between rounded-xl border border-[#EBC47F]/45 bg-[#1B202B] p-6 lg:col-span-6">
          <div>
            <div className="flex items-start justify-between gap-4 border-b border-[#354256] pb-4">
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#EBC47F]/50 bg-[#10141C] text-[#EBC47F]">
                  <MonitorPlay className="h-5 w-5" />
                </span>
                <div>
                  <span className="font-numeric text-[10px] font-semibold uppercase tracking-[0.18em] text-[#EBC47F]">
                    Screening Pass · Long-Form
                  </span>
                  <h2 className="font-editorial text-2xl text-[#F5F1E8]">YouTube</h2>
                </div>
              </div>

              <div className="rounded-lg border border-[#EBC47F]/35 bg-[#10141C] px-3.5 py-2 text-right">
                <span className="block text-[10px] uppercase tracking-wider text-[#B3BDCC]">
                  Earned Balance
                </span>
                <span className="font-numeric text-2xl font-semibold text-[#EBC47F]">
                  {formatDurationMMSS(wallet.youtubeSecondsRemaining)}
                </span>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B3BDCC]">
                Redeem YouTube Passes
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {ENTERTAINMENT_PACKAGES_MINUTES.map((mins) => {
                  const cost = mins * XP_PER_MINUTE;
                  const blocked = availableXp < cost || mins > remainingAllowance;
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={purchasing}
                      aria-disabled={blocked}
                      onClick={() => handleSelectPackage('youtube', mins)}
                      className={`flex flex-col justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        blocked
                          ? 'cursor-not-allowed border-[#354256]/55 bg-[#11151E] text-[#8995A6]'
                          : 'border-[#EBC47F]/45 bg-[#242A38] text-[#F5F1E8] hover:border-[#EBC47F] hover:bg-[#2E3647]'
                      }`}
                    >
                      <span className="font-numeric text-sm font-semibold">+{mins}m</span>
                      <span className="font-numeric mt-1 text-[11px] font-medium text-[#EBC47F]">
                        {cost} XP
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 border-t border-[#354256]/70 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8995A6]">
                Today’s YouTube Redemptions
              </p>
              {youtubePurchases.length === 0 ? (
                <p className="mt-2 text-xs text-[#8995A6]">No YouTube passes purchased today.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {youtubePurchases.slice(0, 4).map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-[#B3BDCC]">
                      <span>+{p.minutes} min</span>
                      <span className="font-numeric font-medium text-[#EBC47F]">
                        -{p.xpSpent} XP
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#354256] pt-4">
            <span className="text-xs text-[#B3BDCC]">Essays, talks & deep dives</span>
            {activePlatform === 'youtube' ? (
              <button
                type="button"
                onClick={() =>
                  void (wallet.timer.isRunning
                    ? pauseEntertainmentSession()
                    : resumeEntertainmentSession())
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F5F1E8] px-4 py-2 text-xs font-semibold text-[#0B0D14] hover:bg-[#B3BDCC]"
              >
                {wallet.timer.isRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause Session
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Resume Session
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={wallet.youtubeSecondsRemaining <= 0}
                onClick={() => void startEntertainmentSession('youtube')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#EBC47F] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#F3D299] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start YouTube
              </button>
            )}
          </div>
        </article>

        {/* INSTAGRAM — Visual Window (Deep Petrol #112A35 + Ice Cyan #80D8D5) */}
        <article className="flex flex-col justify-between rounded-xl border border-[#80D8D5]/45 bg-[#112A35] p-6 lg:col-span-6">
          <div>
            <div className="flex items-start justify-between gap-4 border-b border-[#2D5E70] pb-4">
              <div className="flex items-center gap-3.5">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#80D8D5]/50 bg-[#091920] text-[#80D8D5]">
                  <Camera className="h-5 w-5" />
                </span>
                <div>
                  <span className="font-numeric text-[10px] font-semibold uppercase tracking-[0.18em] text-[#80D8D5]">
                    Curated Window · Social
                  </span>
                  <h2 className="font-editorial text-2xl text-[#F5F1E8]">Instagram</h2>
                </div>
              </div>

              <div className="rounded-lg border border-[#80D8D5]/35 bg-[#091920] px-3.5 py-2 text-right">
                <span className="block text-[10px] uppercase tracking-wider text-[#B3BDCC]">
                  Earned Balance
                </span>
                <span className="font-numeric text-2xl font-semibold text-[#80D8D5]">
                  {formatDurationMMSS(wallet.instagramSecondsRemaining)}
                </span>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B3BDCC]">
                Redeem Instagram Passes
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {ENTERTAINMENT_PACKAGES_MINUTES.map((mins) => {
                  const cost = mins * XP_PER_MINUTE;
                  const blocked = availableXp < cost || mins > remainingAllowance;
                  return (
                    <button
                      key={mins}
                      type="button"
                      disabled={purchasing}
                      aria-disabled={blocked}
                      onClick={() => handleSelectPackage('instagram', mins)}
                      className={`flex flex-col justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        blocked
                          ? 'cursor-not-allowed border-[#2D5E70]/55 bg-[#0B1E26] text-[#8995A6]'
                          : 'border-[#80D8D5]/45 bg-[#183B4A] text-[#F5F1E8] hover:border-[#80D8D5] hover:bg-[#1E4B5E]'
                      }`}
                    >
                      <span className="font-numeric text-sm font-semibold">+{mins}m</span>
                      <span className="font-numeric mt-1 text-[11px] font-medium text-[#80D8D5]">
                        {cost} XP
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 border-t border-[#2D5E70]/70 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8995A6]">
                Today’s Instagram Redemptions
              </p>
              {instagramPurchases.length === 0 ? (
                <p className="mt-2 text-xs text-[#8995A6]">No Instagram passes purchased today.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {instagramPurchases.slice(0, 4).map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-[#B3BDCC]">
                      <span>+{p.minutes} min</span>
                      <span className="font-numeric font-medium text-[#80D8D5]">
                        -{p.xpSpent} XP
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#2D5E70] pt-4">
            <span className="text-xs text-[#B3BDCC]">Visual feed & direct check-ins</span>
            {activePlatform === 'instagram' ? (
              <button
                type="button"
                onClick={() =>
                  void (wallet.timer.isRunning
                    ? pauseEntertainmentSession()
                    : resumeEntertainmentSession())
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F5F1E8] px-4 py-2 text-xs font-semibold text-[#0B0D14] hover:bg-[#B3BDCC]"
              >
                {wallet.timer.isRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause Session
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Resume Session
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={wallet.instagramSecondsRemaining <= 0}
                onClick={() => void startEntertainmentSession('instagram')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#80D8D5] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#9BE3E0] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start Instagram
              </button>
            )}
          </div>
        </article>
      </section>

      {/* SECTION D — EXCHANGE HISTORY */}
      <section
        aria-label="Exchange history"
        className="rounded-xl border border-[#2D5E70] bg-[#0F242D] p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2D5E70]/70 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#80D8D5]" />
              <h2 className="font-editorial text-2xl text-[#F5F1E8]">Exchange History</h2>
            </div>
            <p className="mt-1 text-xs text-[#B3BDCC]">
              Remaining balances — YouTube:{' '}
              <span className="font-numeric font-semibold text-[#EBC47F]">
                {formatDurationMMSS(wallet.youtubeSecondsRemaining)}
              </span>{' '}
              · Instagram:{' '}
              <span className="font-numeric font-semibold text-[#80D8D5]">
                {formatDurationMMSS(wallet.instagramSecondsRemaining)}
              </span>
            </p>
          </div>

          <div className="inline-flex flex-wrap rounded-md border border-[#2D5E70] bg-[#09171D] p-0.5 text-xs">
            {(['all', 'purchased', 'consumed', 'expired'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setHistoryFilter(kind)}
                className={`rounded px-3 py-1 capitalize transition-colors ${
                  historyFilter === kind
                    ? 'bg-[#80D8D5] font-semibold text-[#0B0D14]'
                    : 'text-[#8995A6] hover:text-[#F5F1E8]'
                }`}
              >
                {kind}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#B3BDCC]">
            No exchange events in this category yet.
          </p>
        ) : (
          <ul className="divide-y divide-[#2D5E70]/60">
            {filteredEvents.slice(0, 25).map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                      ev.kind === 'purchased'
                        ? 'border-[#EBC47F]/45 bg-[#262119] text-[#EBC47F]'
                        : ev.kind === 'consumed'
                          ? 'border-[#80D8D5]/45 bg-[#12323D] text-[#80D8D5]'
                          : 'border-[#E79582]/45 bg-[#26131A] text-[#E79582]'
                    }`}
                  >
                    {ev.kind === 'purchased' ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : ev.kind === 'consumed' ? (
                      <Clock className="h-4 w-4" />
                    ) : (
                      <TimerReset className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#09171D] px-1.5 py-0.5 font-numeric text-[10px] uppercase tracking-wider text-[#B3BDCC]">
                        {ev.kind}
                      </span>
                      <p className="truncate font-medium text-[#F5F1E8]">{ev.note}</p>
                    </div>
                    <p className="font-numeric mt-0.5 text-[11px] text-[#8995A6]">
                      {formatTimeShort(ev.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="text-right font-numeric text-xs">
                  <span
                    className={`font-semibold ${
                      ev.kind === 'purchased'
                        ? 'text-[#80D8D5]'
                        : ev.kind === 'consumed'
                          ? 'text-[#B9E982]'
                          : 'text-[#E79582]'
                    }`}
                  >
                    {ev.kind === 'purchased'
                      ? `+${formatMinutesReadable(ev.seconds)}`
                      : `-${formatMinutesReadable(ev.seconds)}`}
                  </span>
                  {ev.xpAmount !== undefined && (
                    <span className="block text-[11px] text-[#EBC47F]">-{ev.xpAmount} XP</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-start gap-2.5 rounded-lg border border-[#2D5E70] bg-[#0F242D]/70 px-4 py-3 text-xs text-[#B3BDCC]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#80D8D5]" />
        <p>
          <strong className="text-[#F5F1E8]">Simulated Entertainment Wallet:</strong> KARM persists earned minute balances and elapsed-second session countdowns in PostgreSQL. System-level macOS app/browser enforcement will be added in a future native integration.
        </p>
      </div>
    </div>
  );
}
