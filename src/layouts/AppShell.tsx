import { type ReactNode } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Clock,
  Compass,
  LogOut,
  RefreshCw,
  Settings,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { ProgressionStrip } from '@/components/ProgressionStrip';
import { Wordmark } from '@/components/Wordmark';
import { formatLiveClock, formatShortDate, getLocalDateKey } from '@/lib/date';
import type { WorkspaceSection } from '@/lib/types';
import { useKarmStore } from '@/store/useKarmStore';

interface AppShellProps {
  now: Date;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: WorkspaceSection;
  label: string;
  Icon: typeof Compass;
  activeClass: string;
}[] = [
  {
    id: 'workspace',
    label: 'Daily Workspace',
    Icon: Compass,
    activeClass: 'bg-[#B9E982] text-[#0B0D14] font-semibold',
  },
  {
    id: 'progression',
    label: 'Progression',
    Icon: BarChart3,
    activeClass: 'bg-[#B6A0F5] text-[#0B0D14] font-semibold',
  },
  {
    id: 'rewards',
    label: 'Rewards',
    Icon: Award,
    activeClass: 'bg-[#EBC47F] text-[#0B0D14] font-semibold',
  },
  {
    id: 'time-exchange',
    label: 'Time Exchange',
    Icon: Clock,
    activeClass: 'bg-[#80D8D5] text-[#0B0D14] font-semibold',
  },
];

const SECTION_AMBIENT: Record<WorkspaceSection, string> = {
  workspace:
    'radial-gradient(ellipse 70% 38% at 50% 0%, rgba(185, 233, 130, 0.055), transparent 72%)',
  progression:
    'radial-gradient(ellipse 75% 42% at 50% 0%, rgba(182, 160, 245, 0.095), rgba(45, 52, 115, 0.08) 45%, transparent 74%)',
  rewards:
    'radial-gradient(ellipse 75% 42% at 50% 0%, rgba(235, 196, 127, 0.1), rgba(112, 54, 128, 0.1) 45%, transparent 74%)',
  'time-exchange':
    'radial-gradient(ellipse 75% 42% at 50% 0%, rgba(128, 216, 213, 0.095), rgba(19, 78, 94, 0.09) 45%, transparent 74%)',
};

export function AppShell({ now, children }: AppShellProps) {
  const activeSection = useKarmStore((s) => s.activeSection);
  const statusBanner = useKarmStore((s) => s.statusBanner);
  const syncError = useKarmStore((s) => s.syncError);
  const activeProtocol = useKarmStore((s) => s.activeAccountabilityProtocol);
  const networkOffline = useKarmStore((s) => s.networkOffline);
  const retrySync = useKarmStore((s) => s.retrySync);
  const setActiveSection = useKarmStore((s) => s.setActiveSection);
  const setSettingsOpen = useKarmStore((s) => s.setSettingsOpen);
  const setAccountabilityModalOpen = useKarmStore((s) => s.setAccountabilityModalOpen);
  const clearStatusBanner = useKarmStore((s) => s.clearStatusBanner);
  const clearSyncError = useKarmStore((s) => s.clearSyncError);
  const signOut = useKarmStore((s) => s.signOut);

  const todayKey = getLocalDateKey(now);

  const completedObligationsCount = activeProtocol
    ? [
        activeProtocol.pushupsCompletedAt,
        activeProtocol.pullupsCompletedAt,
        activeProtocol.donationCompletedAt,
      ].filter(Boolean).length
    : 0;

  return (
    <div
      className="min-h-dvh bg-[#0B0D14] text-[#F5F1E8]"
      style={{ backgroundImage: SECTION_AMBIENT[activeSection] }}
    >
      {/* Navigation Surface (#101522) */}
      <header className="sticky top-0 z-20 border-b border-[#354256] bg-[#101522]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8 lg:px-10">
          <Wordmark />

          {/* Section Navigation Rail */}
          <nav
            aria-label="Primary"
            className="order-3 flex w-full flex-wrap items-center gap-1.5 border-t border-[#354256]/60 pt-2.5 lg:order-2 lg:w-auto lg:flex-nowrap lg:rounded-lg lg:border lg:border-[#354256] lg:bg-[#171E2B] lg:p-1"
          >
            {NAV_ITEMS.map(({ id, label, Icon, activeClass }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSection(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs transition-colors ${
                    active
                      ? activeClass
                      : 'font-medium text-[#B3BDCC] hover:bg-[#202B3D] hover:text-[#F5F1E8]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Date, Live Clock, Settings, Sign Out */}
          <div className="order-2 flex items-center gap-2.5 lg:order-3">
            <div className="flex items-center gap-2.5 rounded-md border border-[#354256] bg-[#171E2B] px-3 py-1.5 text-xs">
              <span className="text-[#B3BDCC]">{formatShortDate(todayKey)}</span>
              <span className="text-[#354256]" aria-hidden="true">
                |
              </span>
              <span className="font-numeric font-medium text-[#F5F1E8]">
                {formatLiveClock(now)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open KARM settings"
              className="inline-flex items-center justify-center rounded-md border border-[#354256] bg-[#171E2B] p-2 text-[#B3BDCC] transition-colors hover:bg-[#202B3D] hover:text-[#F5F1E8]"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign out"
              className="inline-flex items-center justify-center rounded-md border border-[#354256] bg-[#171E2B] p-2 text-[#B3BDCC] transition-colors hover:border-[#E79582]/50 hover:bg-[#26131A] hover:text-[#E79582]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Telemetry Strip */}
      <ProgressionStrip />

      {/* Offline / Unreachable Backend Warning */}
      {networkOffline && (
        <div role="alert" className="border-b border-[#EBC47F]/45 bg-[#261E14]">
          <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs sm:px-8 lg:px-10">
            <div className="flex items-center gap-2.5 text-[#F5F1E8]">
              <WifiOff className="h-4 w-4 shrink-0 text-[#EBC47F]" />
              <span>
                <strong>Network unavailable</strong> — unable to reach Supabase. Workspace edits cannot be synchronized until your connection returns.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void retrySync()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#EBC47F]/50 bg-[#1B150E] px-3 py-1 font-medium text-[#EBC47F] hover:bg-[#312619]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Sync
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Burgundy & Coral Accountability Alert Strip */}
      {activeProtocol && (
        <div className="border-b border-[#E79582]/45 bg-[#26131A]">
          <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs sm:px-8 lg:px-10">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#E79582]" />
              <span className="text-[#F5F1E8]">
                <strong>Consistency was broken</strong> — {activeProtocol.brokenStreakLength}-day streak interrupted.{' '}
                <span className="font-numeric font-semibold text-[#E79582]">
                  ({completedObligationsCount}/3 recovery obligations complete)
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAccountabilityModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#E79582] px-3.5 py-1.5 font-semibold text-[#0B0D14] transition-colors hover:bg-[#F0AA99]"
            >
              Open Recovery Protocol
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Sync Error Banner */}
      {syncError && (
        <div
          role="alert"
          className="mx-auto mt-4 max-w-[1520px] px-5 sm:px-8 lg:px-10"
        >
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E79582]/50 bg-[#26131A] px-4 py-2.5 text-xs text-[#E79582]">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={clearSyncError}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-[#E79582] hover:bg-[#341A23]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Live Status Banner */}
      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto mt-4 max-w-[1520px] px-5 sm:px-8 lg:px-10"
        >
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[#B9E982]/40 bg-[#171E2B] px-4 py-2.5 text-xs text-[#F5F1E8]">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#B9E982]" aria-hidden="true" />
              <span>{statusBanner}</span>
            </div>
            <button
              type="button"
              onClick={clearStatusBanner}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[#B3BDCC] hover:bg-[#202B3D] hover:text-[#F5F1E8]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-[1520px] px-5 py-8 sm:px-8 lg:px-10 lg:py-9">
        {children}
      </main>
    </div>
  );
}
