import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AccountabilityModal } from '@/features/accountability/AccountabilityModal';
import { AuthScreen } from '@/features/auth/AuthScreen';
import { FocusOverlay } from '@/features/focus/FocusOverlay';
import { BackupRestoreModal } from '@/features/import/BackupRestoreModal';
import { LocalImportModal } from '@/features/import/LocalImportModal';
import { DailyWorkspace } from '@/features/missions/DailyWorkspace';
import { MissionDetailModal } from '@/features/missions/MissionDetailModal';
import { MissionModal } from '@/features/missions/MissionModal';
import { ProgressionSection } from '@/features/progression/ProgressionSection';
import { RewardsSection } from '@/features/rewards/RewardsSection';
import { SettingsModal } from '@/features/settings/SettingsModal';
import { TimeExchangeSection } from '@/features/time-exchange/TimeExchangeSection';
import { useActiveTimers, useLiveClock } from '@/hooks/useTimers';
import { AppShell } from '@/layouts/AppShell';
import { useKarmStore } from '@/store/useKarmStore';

export function App() {
  const initializeAuth = useKarmStore((s) => s.initializeAuth);
  const authStatus = useKarmStore((s) => s.authStatus);
  const dataLoading = useKarmStore((s) => s.dataLoading);
  const activeSection = useKarmStore((s) => s.activeSection);
  const setPasswordRecoveryComplete = useKarmStore((s) => s.setPasswordRecoveryComplete);

  useEffect(() => {
    return initializeAuth();
  }, [initializeAuth]);

  const now = useLiveClock();
  useActiveTimers();

  if (authStatus === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#101827] text-[#F5F2EA]">
        <div className="space-y-3 text-center">
          <p className="font-editorial text-3xl font-semibold tracking-tight">
            KARM<span className="text-[#B9E982]">.</span>
          </p>
          <p className="font-numeric text-xs text-[#93A0B0]">Restoring authenticated session...</p>
        </div>
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return <AuthScreen />;
  }

  if (authStatus === 'password_recovery') {
    return (
      <AuthScreen
        modeOverride="recovery"
        onRecoveryComplete={setPasswordRecoveryComplete}
      />
    );
  }

  return (
    <>
      <AppShell now={now}>
        {dataLoading ? (
          <div className="rounded-xl border border-[#40516A] bg-[#1B2940] px-6 py-16 text-center">
            <p className="font-editorial text-2xl text-[#F5F2EA]">Synchronizing your ledger...</p>
            <p className="mt-1.5 font-numeric text-xs text-[#C1CAD5]">
              Loading missions, progression, rewards, and time exchange from Supabase.
            </p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {activeSection === 'workspace' && <DailyWorkspace />}
              {activeSection === 'progression' && <ProgressionSection />}
              {activeSection === 'rewards' && <RewardsSection />}
              {activeSection === 'time-exchange' && <TimeExchangeSection />}
            </motion.div>
          </AnimatePresence>
        )}
      </AppShell>

      <MissionModal />
      <MissionDetailModal />
      <FocusOverlay />
      <AccountabilityModal />
      <SettingsModal />
      <LocalImportModal />
      <BackupRestoreModal />
    </>
  );
}
