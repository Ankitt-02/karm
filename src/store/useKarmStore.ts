import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import {
  DEFAULT_DAILY_ENTERTAINMENT_LIMIT,
  DEFAULT_FOCUS_MINUTES,
  FIXED_REWARD_MILESTONES,
  MISSION_XP_REWARD,
  XP_PER_MINUTE,
} from '@/lib/constants';
import { isLikelyNetworkError, sendDesktopNotification } from '@/lib/desktop';
import { getLocalDateKey, setActiveTimezone } from '@/lib/date';
import { accountabilityService } from '@/services/accountability.service';
import { authService } from '@/services/auth.service';
import { exchangeService } from '@/services/exchange.service';
import { focusService } from '@/services/focus.service';
import {
  importService,
  type BackupFileInspection,
  type LocalImportInspection,
} from '@/services/import.service';
import { missionsService } from '@/services/missions.service';
import { progressionService } from '@/services/progression.service';
import { rewardsService } from '@/services/rewards.service';
import { getDetectedTimezone, settingsService } from '@/services/settings.service';
import type {
  AccountabilityProtocol,
  EntertainmentPlatform,
  EntertainmentWalletState,
  FocusSessionHistoryItem,
  FocusSessionState,
  Mission,
  MissionCategory,
  RewardClaimRecord,
  UserSettings,
  WorkspaceSection,
  XpTransaction,
} from '@/lib/types';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

function playFocusCompletionChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio context blocks in non-interactive environments
  }
}

export interface AddMissionInput {
  title: string;
  description: string;
  category: MissionCategory;
  isAnchor: boolean;
  scheduledDate: string;
  focusMinutes: number;
  status?: 'pending' | 'in_progress';
}

export interface UpdateMissionInput {
  title?: string;
  description?: string;
  category?: MissionCategory;
  isAnchor?: boolean;
  scheduledDate?: string;
  focusMinutes?: number;
  status?: 'pending' | 'in_progress';
}

export interface PurchaseResult {
  ok: boolean;
  error?: string;
}

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'password_recovery';

interface KarmStore {
  // Auth & Lifecycle
  authStatus: AuthStatus;
  authUser: User | null;
  dataLoading: boolean;
  syncError: string | null;
  networkOffline: boolean;
  lastSyncedAt: string | null;

  // One-time LocalStorage Import & JSON Backup Restore
  localImportCandidate: LocalImportInspection | null;
  localImportModalOpen: boolean;
  backupRestoreCandidate: BackupFileInspection | null;
  backupRestoreModalOpen: boolean;

  // Navigation & UI state
  activeSection: WorkspaceSection;
  selectedDate: string;
  hasSampleBannerDismissed: boolean;
  focusOverlayOpen: boolean;
  accountabilityModalOpen: boolean;
  settingsOpen: boolean;
  missionModalOpen: boolean;
  editingMissionId: string | null;
  inspectingMissionId: string | null;
  statusBanner: string | null;
  inFlightActions: Record<string, boolean>;

  // Server-backed Domain State
  missions: Mission[];
  lifetimeXp: number;
  availableXp: number;
  xpTransactions: XpTransaction[];
  qualifiedDates: string[];
  longestStreak: number;
  currentCycle: number;
  cycleStreakOffset: number;
  claimedMilestoneIdsInCycle: string[];
  rewardClaimHistory: RewardClaimRecord[];
  activeAccountabilityProtocol: AccountabilityProtocol | null;
  accountabilityHistory: AccountabilityProtocol[];
  wallet: EntertainmentWalletState;
  focus: FocusSessionState;
  focusHistory: FocusSessionHistoryItem[];
  activeFocusSessionId: string | null;
  focusElapsedBaseSeconds: number;
  mediaBaseYoutubeSeconds: number;
  mediaBaseInstagramSeconds: number;
  settings: UserSettings;

  // Auth & Sync Actions
  initializeAuth: () => () => void;
  setPasswordRecoveryComplete: () => void;
  hydrateUserData: (user: User, isInitialLoad?: boolean) => Promise<void>;
  retrySync: () => Promise<void>;
  signOut: () => Promise<void>;
  confirmLocalImport: (includeSampleMissions: boolean) => Promise<void>;
  dismissLocalImport: () => void;
  openLocalImportModal: () => void;
  openBackupRestoreModal: (inspection: BackupFileInspection) => void;
  confirmBackupRestore: (mode: 'merge' | 'replace') => Promise<void>;
  dismissBackupRestore: () => void;

  // Navigation & Modals
  setActiveSection: (section: WorkspaceSection) => void;
  setSelectedDate: (dateKey: string) => void;
  setFocusOverlayOpen: (open: boolean) => void;
  setAccountabilityModalOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  openCreateMissionModal: () => void;
  openEditMissionModal: (missionId: string) => void;
  closeMissionModal: () => void;
  openMissionDetails: (missionId: string) => void;
  closeMissionDetails: () => void;
  dismissSampleBanner: () => void;
  clearStatusBanner: () => void;
  clearSyncError: () => void;

  // Day rollover & Midnight
  reconcileDayRollover: (now?: Date) => Promise<void>;

  // Missions
  addMission: (input: AddMissionInput) => Promise<boolean>;
  updateMission: (id: string, patch: UpdateMissionInput) => Promise<boolean>;
  deleteMission: (id: string) => Promise<void>;
  toggleAnchor: (id: string) => Promise<void>;
  startMission: (id: string, openOverlay?: boolean) => Promise<void>;
  completeMission: (id: string) => Promise<void>;
  reopenMission: (id: string) => Promise<void>;
  reorderMissions: (dateKey: string, orderedIds: string[]) => Promise<void>;
  rescheduleMission: (id: string, newDateKey: string) => Promise<void>;
  carryForwardOverdueMissions: () => Promise<void>;

  // Accountability
  togglePushupsObligation: () => Promise<void>;
  togglePullupsObligation: () => Promise<void>;
  setProtocolDonationAmount: (amount: string) => Promise<void>;
  confirmDonationObligation: () => Promise<void>;

  // Focus Timer (timestamp-derived)
  toggleFocusRunning: () => Promise<void>;
  stopFocusSession: () => Promise<void>;
  resetFocusTimer: () => Promise<void>;
  extendFocusTimer: (extraMinutes: number) => Promise<void>;
  setFocusObjective: (objective: string) => void;
  tickFocusTimer: (nowMs?: number) => void;
  dismissFocusCompletionPrompt: () => void;

  // Rewards
  claimMilestone: (milestoneId: string) => Promise<void>;
  startNewRewardCycle: () => Promise<void>;

  // Time Exchange & Persistent Media Timers
  purchaseEntertainmentMinutes: (
    platform: EntertainmentPlatform,
    minutes: number
  ) => Promise<PurchaseResult>;
  startEntertainmentSession: (platform: EntertainmentPlatform) => Promise<void>;
  pauseEntertainmentSession: () => Promise<void>;
  resumeEntertainmentSession: () => Promise<void>;
  stopEntertainmentSession: () => Promise<void>;
  tickEntertainmentTimer: (nowMs?: number) => void;

  // Settings
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
}

function emptyWallet(todayKey: string): EntertainmentWalletState {
  return {
    walletDate: todayKey,
    youtubeSecondsRemaining: 0,
    instagramSecondsRemaining: 0,
    dailyPurchasedMinutes: 0,
    dailyLimitMinutes: DEFAULT_DAILY_ENTERTAINMENT_LIMIT,
    consumedSecondsToday: 0,
    purchases: [],
    exchangeEvents: [],
    timer: {
      activePlatform: null,
      isRunning: false,
      lastTickAtMs: null,
      sessionElapsedSeconds: 0,
    },
  };
}

function emptyFocus(): FocusSessionState {
  return {
    missionId: null,
    objective: '',
    totalSeconds: DEFAULT_FOCUS_MINUTES * 60,
    remainingSeconds: DEFAULT_FOCUS_MINUTES * 60,
    isRunning: false,
    lastTickAtMs: null,
    completedPromptOpen: false,
  };
}

function emptySettings(): UserSettings {
  return {
    userName: '',
    defaultFocusMinutes: DEFAULT_FOCUS_MINUTES,
    dailyEntertainmentLimitMinutes: DEFAULT_DAILY_ENTERTAINMENT_LIMIT,
    donationCommitment: '',
    timezone: getDetectedTimezone(),
    soundChimeEnabled: true,
  };
}

export const useKarmStore = create<KarmStore>((set, get) => ({
  authStatus: 'loading',
  authUser: null,
  dataLoading: false,
  syncError: null,
  networkOffline:
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  lastSyncedAt: null,
  localImportCandidate: null,
  localImportModalOpen: false,
  backupRestoreCandidate: null,
  backupRestoreModalOpen: false,

  activeSection: 'workspace',
  selectedDate: getLocalDateKey(),
  hasSampleBannerDismissed: true,
  focusOverlayOpen: false,
  accountabilityModalOpen: false,
  settingsOpen: false,
  missionModalOpen: false,
  editingMissionId: null,
  inspectingMissionId: null,
  statusBanner: null,
  inFlightActions: {},

  missions: [],
  lifetimeXp: 0,
  availableXp: 0,
  xpTransactions: [],
  qualifiedDates: [],
  longestStreak: 0,
  currentCycle: 1,
  cycleStreakOffset: 0,
  claimedMilestoneIdsInCycle: [],
  rewardClaimHistory: [],
  activeAccountabilityProtocol: null,
  accountabilityHistory: [],
  wallet: emptyWallet(getLocalDateKey()),
  focus: emptyFocus(),
  focusHistory: [],
  activeFocusSessionId: null,
  focusElapsedBaseSeconds: 0,
  mediaBaseYoutubeSeconds: 0,
  mediaBaseInstagramSeconds: 0,
  settings: emptySettings(),

  initializeAuth: () => {
    let active = true;

    authService
      .getSession()
      .then((session) => {
        if (!active) return;
        if (session?.user) {
          set({ authUser: session.user, authStatus: 'authenticated' });
          void get().hydrateUserData(session.user, true);
        } else {
          set({ authUser: null, authStatus: 'unauthenticated' });
        }
      })
      .catch((err) => {
        if (!active) return;
        set({
          authUser: null,
          authStatus: 'unauthenticated',
          syncError: err instanceof Error ? err.message : 'Failed to restore session.',
        });
      });

    const unsubscribe = authService.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        set({ authUser: session?.user ?? null, authStatus: 'password_recovery' });
        return;
      }

      if (session?.user) {
        const prevUserId = get().authUser?.id;
        set({ authUser: session.user, authStatus: 'authenticated' });
        if (prevUserId !== session.user.id || event === 'SIGNED_IN') {
          void get().hydrateUserData(session.user, true);
        }
      } else {
        set({
          authUser: null,
          authStatus: 'unauthenticated',
          missions: [],
          lifetimeXp: 0,
          availableXp: 0,
          xpTransactions: [],
          qualifiedDates: [],
          longestStreak: 0,
          currentCycle: 1,
          cycleStreakOffset: 0,
          claimedMilestoneIdsInCycle: [],
          rewardClaimHistory: [],
          activeAccountabilityProtocol: null,
          accountabilityHistory: [],
          wallet: emptyWallet(getLocalDateKey()),
          focus: emptyFocus(),
          activeFocusSessionId: null,
          dataLoading: false,
  syncError: null,
  networkOffline:
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  lastSyncedAt: null,
  localImportCandidate: null,
          localImportModalOpen: false,
          accountabilityModalOpen: false,
        });
      }
    });

    const onOnline = () => {
      if (!active) return;
      set({ networkOffline: false });
      const user = get().authUser;
      if (user) {
        void get().hydrateUserData(user, false);
      }
    };
    const onOffline = () => {
      if (!active) return;
      set({ networkOffline: true });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
    }

    return () => {
      active = false;
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      }
    };
  },

  setPasswordRecoveryComplete: () => {
    const user = get().authUser;
    if (user) {
      set({ authStatus: 'authenticated' });
      void get().hydrateUserData(user, true);
    } else {
      set({ authStatus: 'unauthenticated' });
    }
  },

  hydrateUserData: async (user, isInitialLoad = false) => {
    if (isInitialLoad) set({ dataLoading: true });
    set({ syncError: null });

    try {
      const profileAndSettings = await settingsService.fetchProfileAndSettings(user.id);
      setActiveTimezone(profileAndSettings.settings.timezone);

      // 1. Reconcile consistency for today & yesterday in user's configured timezone before reading state
      await progressionService.reconcileConsistency([getLocalDateKey()]);
      const [missions, progression, rewards, accountability, wallet, focusHydration] =
        await Promise.all([
          missionsService.fetchAll(user.id),
          progressionService.fetchProgression(user.id),
          rewardsService.fetchRewardsState(user.id),
          accountabilityService.fetchAccountabilityState(user.id),
          exchangeService.fetchWallet(
            user.id,
            profileAndSettings.settings.dailyEntertainmentLimitMinutes
          ),
          focusService.fetchActiveSession(
            user.id,
            profileAndSettings.settings.defaultFocusMinutes
          ),
        ]);

      const missionsById = new Map(missions.map((m) => [m.id, m.title]));
      const focusHistory = await focusService.fetchHistory(user.id, missionsById);

      // Authoritative baseline elapsed seconds prior to current resume timestamp
      const focusElapsedBase = focusHydration.elapsedBeforeResumeSeconds;

      // Check one-time local import candidate (skip if user previously dismissed for this account)
      const skipKey = `karm_local_import_skipped_${user.id}`;
      const wasSkipped =
        typeof window !== 'undefined' && window.localStorage.getItem(skipKey) === '1';
      const shouldOfferImport =
        isInitialLoad &&
        !wasSkipped &&
        profileAndSettings.profile?.local_import_completed_at == null;
      const localCandidate = shouldOfferImport ? importService.detectLocalData() : null;

      set({
        dataLoading: false,
        networkOffline: false,
        lastSyncedAt: new Date().toISOString(),
        ...(isInitialLoad ? { selectedDate: getLocalDateKey() } : {}),
        missions,
        lifetimeXp: progression.lifetimeXp,
        availableXp: progression.availableXp,
        xpTransactions: progression.xpTransactions,
        qualifiedDates: progression.qualifiedDates,
        longestStreak: progression.longestStreak,
        currentCycle: rewards.currentCycle,
        cycleStreakOffset: rewards.cycleStreakOffset,
        claimedMilestoneIdsInCycle: rewards.claimedMilestoneIdsInCycle,
        rewardClaimHistory: rewards.rewardClaimHistory,
        activeAccountabilityProtocol: accountability.activeProtocol,
        accountabilityHistory: accountability.history,
        accountabilityModalOpen:
          isInitialLoad && accountability.activeProtocol !== null
            ? true
            : get().accountabilityModalOpen,
        wallet,
        mediaBaseYoutubeSeconds: wallet.youtubeSecondsRemaining,
        mediaBaseInstagramSeconds: wallet.instagramSecondsRemaining,
        focus: focusHydration.focus,
        focusHistory,
        activeFocusSessionId: focusHydration.sessionId,
        focusElapsedBaseSeconds: focusElapsedBase,
        settings: profileAndSettings.settings,
        localImportCandidate: localCandidate,
        localImportModalOpen: Boolean(localCandidate),
      });
    } catch (err) {
      const offline = isLikelyNetworkError(err);
      set({
        dataLoading: false,
        networkOffline: offline,
        syncError: offline
          ? 'Unable to reach Supabase right now. Displaying last cached session state until connectivity returns.'
          : getErrorMessage(err, 'Failed to load workspace data.'),
      });
    }
  },

  retrySync: async () => {
    const user = get().authUser;
    if (!user) return;
    await get().hydrateUserData(user, false);
  },

  signOut: async () => {
    await authService.signOut();
  },

  confirmLocalImport: async (includeSampleMissions) => {
    const candidate = get().localImportCandidate;
    const user = get().authUser;
    if (!candidate || !user) return;

    const result = await importService.importIntoAccount(candidate, includeSampleMissions);
    importService.clearLocalData();
    set({
      dataLoading: false,
  syncError: null,
  networkOffline:
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  lastSyncedAt: null,
  localImportCandidate: null,
      localImportModalOpen: false,
      statusBanner: `Imported ${result.importedMissions} missions and ${result.importedTransactions} XP transactions into your account.`,
    });
    await get().hydrateUserData(user, false);
  },

  dismissLocalImport: () => {
    const user = get().authUser;
    if (user && typeof window !== 'undefined') {
      window.localStorage.setItem(`karm_local_import_skipped_${user.id}`, '1');
    }
    set({ localImportModalOpen: false });
  },

  openLocalImportModal: () => {
    const candidate = importService.detectLocalData();
    if (candidate) {
      set({ localImportCandidate: candidate, localImportModalOpen: true });
    } else {
      set({ statusBanner: 'No local browser data found to import.' });
    }
  },

  openBackupRestoreModal: (inspection) => {
    set({
      backupRestoreCandidate: inspection,
      backupRestoreModalOpen: true,
    });
  },

  dismissBackupRestore: () => {
    set({
      backupRestoreCandidate: null,
      backupRestoreModalOpen: false,
    });
  },

  confirmBackupRestore: async (mode) => {
    const user = get().authUser;
    const candidate = get().backupRestoreCandidate;
    if (!user || !candidate) return;

    const summary = await importService.restoreBackupIntoAccount(candidate, mode);
    set({
      backupRestoreCandidate: null,
      backupRestoreModalOpen: false,
      statusBanner: `Restored backup (${mode}): ${summary.importedMissions} missions, ${summary.importedTransactions} XP entries, ${summary.importedQualifiedDays} qualified days.`,
    });
    await get().hydrateUserData(user, false);
  },

  setActiveSection: (activeSection) => set({ activeSection }),
  setSelectedDate: (selectedDate) => set({ selectedDate }),
  setFocusOverlayOpen: (focusOverlayOpen) => set({ focusOverlayOpen }),
  setAccountabilityModalOpen: (accountabilityModalOpen) => set({ accountabilityModalOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  openCreateMissionModal: () => set({ missionModalOpen: true, editingMissionId: null }),
  openEditMissionModal: (missionId) => set({ missionModalOpen: true, editingMissionId: missionId }),
  closeMissionModal: () => set({ missionModalOpen: false, editingMissionId: null }),
  openMissionDetails: (missionId) => set({ inspectingMissionId: missionId }),
  closeMissionDetails: () => set({ inspectingMissionId: null }),
  dismissSampleBanner: () => set({ hasSampleBannerDismissed: true }),
  clearStatusBanner: () => set({ statusBanner: null }),
  clearSyncError: () => set({ syncError: null }),

  reconcileDayRollover: async () => {
    const user = get().authUser;
    if (!user) return;
    await get().hydrateUserData(user, false);
  },

  addMission: async (input) => {
    const user = get().authUser;
    if (!user) return false;
    const sameDay = get().missions.filter((m) => m.scheduledDate === input.scheduledDate);
    const nextOrder = sameDay.reduce((max, m) => Math.max(max, m.order), -1) + 1;

    try {
      const created = await missionsService.createMission(user.id, {
        ...input,
        order: nextOrder,
      });
      if (input.status === 'in_progress') {
        await focusService.startOrResumeForMission(
          user.id,
          created.id,
          created.description || '',
          created.focusMinutes * 60
        );
      }
      set({ networkOffline: false, statusBanner: `Mission added: ${created.title}` });
      await get().hydrateUserData(user, false);
      return true;
    } catch (err) {
      const offline = isLikelyNetworkError(err);
      set({
        networkOffline: offline,
        syncError: offline
          ? 'Unable to reach Supabase. Mission not saved — your input is preserved.'
          : getErrorMessage(err, 'Failed to create mission.'),
      });
      return false;
    }
  },

  updateMission: async (id, patch) => {
    const user = get().authUser;
    const existing = get().missions.find((m) => m.id === id);
    if (!user || !existing) return false;

    const affected = [existing.scheduledDate];
    if (patch.scheduledDate && patch.scheduledDate !== existing.scheduledDate) {
      affected.push(patch.scheduledDate);
    }

    try {
      await missionsService.updateMission(id, patch, affected);
      set({ networkOffline: false, statusBanner: `Mission updated.` });
      await get().hydrateUserData(user, false);
      return true;
    } catch (err) {
      const offline = isLikelyNetworkError(err);
      set({
        networkOffline: offline,
        syncError: offline
          ? 'Unable to reach Supabase. Changes not saved — your input is preserved.'
          : getErrorMessage(err, 'Failed to update mission.'),
      });
      return false;
    }
  },

  deleteMission: async (id) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target) return;
    const lockKey = `delete:${id}`;
    if (get().inFlightActions[lockKey]) return;

    set({ inFlightActions: { ...get().inFlightActions, [lockKey]: true } });
    try {
      await missionsService.deleteMission(id, target.scheduledDate);
      if (get().focus.missionId === id) {
        set({ focusOverlayOpen: false });
      }
      if (get().inspectingMissionId === id) {
        set({ inspectingMissionId: null });
      }
      set({ statusBanner: `Mission deleted: ${target.title}` });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to delete mission.') });
    } finally {
      const next = { ...get().inFlightActions };
      delete next[lockKey];
      set({ inFlightActions: next });
    }
  },

  toggleAnchor: async (id) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target) return;

    try {
      await missionsService.updateMission(
        id,
        { isAnchor: !target.isAnchor },
        [target.scheduledDate]
      );
      set({
        statusBanner: !target.isAnchor
          ? `Marked "${target.title}" as a Daily Anchor.`
          : `Removed Daily Anchor from "${target.title}".`,
      });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to toggle anchor.') });
    }
  },

  startMission: async (id, openOverlay = true) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target || target.status === 'completed') return;

    try {
      const othersInProgress = get().missions.filter(
        (m) =>
          m.id !== id &&
          m.scheduledDate === target.scheduledDate &&
          m.status === 'in_progress'
      );
      await Promise.all([
        ...othersInProgress.map((m) =>
          missionsService.updateMission(m.id, { status: 'pending' }, [])
        ),
        missionsService.updateMission(id, { status: 'in_progress' }, []),
      ]);

      await focusService.startOrResumeForMission(
        user.id,
        id,
        target.description || '',
        target.focusMinutes * 60
      );

      set({ focusOverlayOpen: openOverlay });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to start mission.') });
    }
  },

  completeMission: async (id) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target || target.status === 'completed') return;

    const lockKey = `complete:${id}`;
    if (get().inFlightActions[lockKey]) return;
    set({ inFlightActions: { ...get().inFlightActions, [lockKey]: true } });

    try {
      const elapsed =
        get().focus.missionId === id
          ? Math.max(0, get().focus.totalSeconds - get().focus.remainingSeconds)
          : undefined;
      const res = await missionsService.completeMissionTx(id);
      await focusService.finishForMission(user.id, id, elapsed);

      if (get().focus.missionId === id) {
        set({ focusOverlayOpen: false });
      }

      set({
        statusBanner: res.xpAwardedNow
          ? `Mission completed — +${MISSION_XP_REWARD} XP added to your balance.`
          : 'Mission marked complete (XP already awarded previously).',
      });

      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to complete mission.') });
    } finally {
      const next = { ...get().inFlightActions };
      delete next[lockKey];
      set({ inFlightActions: next });
    }
  },

  reopenMission: async (id) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target || target.status !== 'completed') return;

    try {
      const hadProtocolBefore = get().activeAccountabilityProtocol !== null;
      await missionsService.reopenMissionTx(id);
      await get().hydrateUserData(user, false);

      if (!hadProtocolBefore && get().activeAccountabilityProtocol !== null) {
        set({
          accountabilityModalOpen: true,
          statusBanner: 'Consistency was broken — an Accountability Protocol has been issued.',
        });
      }
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to reopen mission.') });
    }
  },

  reorderMissions: async (dateKey, orderedIds) => {
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => orderMap.set(id, idx));
    set({
      missions: get().missions.map((m) => {
        if (m.scheduledDate !== dateKey) return m;
        const nextOrder = orderMap.get(m.id);
        return nextOrder !== undefined ? { ...m, order: nextOrder } : m;
      }),
    });
    try {
      await missionsService.reorderMissions(orderedIds);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to reorder missions.' });
    }
  },

  rescheduleMission: async (id, newDateKey) => {
    const user = get().authUser;
    const target = get().missions.find((m) => m.id === id);
    if (!user || !target || target.scheduledDate === newDateKey) return;

    const targetDay = get().missions.filter((m) => m.scheduledDate === newDateKey);
    const nextOrder = targetDay.reduce((max, m) => Math.max(max, m.order), -1) + 1;

    try {
      await missionsService.updateMission(
        id,
        {
          scheduledDate: newDateKey,
          status: target.status === 'in_progress' ? 'pending' : undefined,
          order: nextOrder,
        },
        [target.scheduledDate, newDateKey]
      );
      set({ statusBanner: `Mission moved to ${newDateKey}.` });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to reschedule mission.' });
    }
  },

  carryForwardOverdueMissions: async () => {
    const user = get().authUser;
    if (!user) return;
    const todayKey = getLocalDateKey();
    const overdue = get().missions.filter(
      (m) => m.scheduledDate < todayKey && m.status !== 'completed'
    );
    if (overdue.length === 0) return;

    let maxOrder = get()
      .missions.filter((m) => m.scheduledDate === todayKey)
      .reduce((max, m) => Math.max(max, m.order), -1);

    const affected = new Set<string>([todayKey]);
    overdue.forEach((m) => affected.add(m.scheduledDate));

    try {
      await Promise.all(
        overdue.map((m) => {
          maxOrder += 1;
          return missionsService.updateMission(
            m.id,
            {
              scheduledDate: todayKey,
              status: m.status === 'in_progress' ? 'pending' : undefined,
              order: maxOrder,
            },
            []
          );
        })
      );
      await progressionService.reconcileConsistency(Array.from(affected));
      set({
        selectedDate: todayKey,
        statusBanner: `Carried ${overdue.length} unfinished mission${
          overdue.length > 1 ? 's' : ''
        } into today.`,
      });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to carry forward missions.' });
    }
  },

  // Accountability Obligations
  togglePushupsObligation: async () => {
    const user = get().authUser;
    const protocol = get().activeAccountabilityProtocol;
    if (!user || !protocol) return;
    try {
      const res = await accountabilityService.updateObligationTx(
        protocol.id,
        'pushups',
        'toggle'
      );
      if (res.protocolResolved) {
        set({
          accountabilityModalOpen: false,
          statusBanner: 'Recovery protocol completed. Build forward with discipline.',
        });
      }
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to update obligation.' });
    }
  },

  togglePullupsObligation: async () => {
    const user = get().authUser;
    const protocol = get().activeAccountabilityProtocol;
    if (!user || !protocol) return;
    try {
      const res = await accountabilityService.updateObligationTx(
        protocol.id,
        'pullups',
        'toggle'
      );
      if (res.protocolResolved) {
        set({
          accountabilityModalOpen: false,
          statusBanner: 'Recovery protocol completed. Build forward with discipline.',
        });
      }
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to update obligation.' });
    }
  },

  setProtocolDonationAmount: async (amount) => {
    const user = get().authUser;
    const protocol = get().activeAccountabilityProtocol;
    if (!user || !protocol || !amount.trim()) return;
    try {
      await accountabilityService.updateObligationTx(
        protocol.id,
        'donation',
        'set_donation_amount',
        amount.trim()
      );
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to save donation amount.' });
    }
  },

  confirmDonationObligation: async () => {
    const user = get().authUser;
    const protocol = get().activeAccountabilityProtocol;
    if (!user || !protocol) return;
    try {
      const res = await accountabilityService.updateObligationTx(
        protocol.id,
        'donation',
        'toggle'
      );
      if (res.protocolResolved) {
        set({
          accountabilityModalOpen: false,
          statusBanner: 'Recovery protocol completed. Build forward with discipline.',
        });
      }
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to confirm donation.' });
    }
  },

  // Persistent Focus Timer (timestamp-derived, stored in focus_sessions)
  toggleFocusRunning: async () => {
    const sessionId = get().activeFocusSessionId;
    const focus = get().focus;
    if (!sessionId) return;

    try {
      if (focus.isRunning) {
        const elapsed = focus.totalSeconds - focus.remainingSeconds;
        await focusService.pauseSession(sessionId, elapsed);
        set({
          focusElapsedBaseSeconds: elapsed,
          focus: {
            ...focus,
            isRunning: false,
            lastTickAtMs: null,
          },
        });
      } else {
        const resumedIso = await focusService.resumeSession(sessionId);
        const resumedMs = Date.parse(resumedIso);
        const elapsed = focus.totalSeconds - focus.remainingSeconds;
        set({
          focusElapsedBaseSeconds: elapsed,
          focus: {
            ...focus,
            isRunning: true,
            lastTickAtMs: resumedMs,
            completedPromptOpen: false,
          },
        });
      }
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to update focus timer.' });
    }
  },

  stopFocusSession: async () => {
    const user = get().authUser;
    const sessionId = get().activeFocusSessionId;
    const focus = get().focus;
    if (!user || !sessionId) return;

    try {
      const elapsed = Math.max(0, focus.totalSeconds - focus.remainingSeconds);
      await focusService.stopSession(sessionId, elapsed);
      if (focus.missionId) {
        const mission = get().missions.find((m) => m.id === focus.missionId);
        if (mission && mission.status === 'in_progress') {
          await missionsService.updateMission(mission.id, { status: 'pending' }, []);
        }
      }
      set({
        focusOverlayOpen: false,
        activeFocusSessionId: null,
        focusElapsedBaseSeconds: 0,
        focus: emptyFocus(),
        statusBanner: 'Focus session stopped and logged to history.',
      });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to stop focus session.' });
    }
  },

  resetFocusTimer: async () => {
    const sessionId = get().activeFocusSessionId;
    const mission = get().missions.find((m) => m.id === get().focus.missionId);
    const totalSeconds = (mission?.focusMinutes ?? get().settings.defaultFocusMinutes) * 60;
    if (!sessionId) return;

    try {
      await focusService.resetSession(sessionId, totalSeconds);
      set({
        focusElapsedBaseSeconds: 0,
        focus: {
          ...get().focus,
          totalSeconds,
          remainingSeconds: totalSeconds,
          isRunning: false,
          lastTickAtMs: null,
          completedPromptOpen: false,
        },
      });
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to reset focus timer.' });
    }
  },

  extendFocusTimer: async (extraMinutes) => {
    const sessionId = get().activeFocusSessionId;
    const extraSec = extraMinutes * 60;
    const nextTotal = get().focus.totalSeconds + extraSec;
    if (!sessionId) return;

    try {
      await focusService.extendSession(sessionId, nextTotal);
      set({
        focus: {
          ...get().focus,
          totalSeconds: nextTotal,
          remainingSeconds: get().focus.remainingSeconds + extraSec,
          completedPromptOpen: false,
        },
      });
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to extend focus timer.' });
    }
  },

  setFocusObjective: (objective) => {
    const sessionId = get().activeFocusSessionId;
    set({
      focus: {
        ...get().focus,
        objective,
      },
    });
    if (sessionId) {
      void focusService.updateObjective(sessionId, objective);
    }
  },

  tickFocusTimer: (nowMs = Date.now()) => {
    const { focus, focusElapsedBaseSeconds, activeFocusSessionId } = get();
    if (!focus.isRunning || focus.lastTickAtMs === null) return;

    const liveDelta = Math.max(0, Math.floor((nowMs - focus.lastTickAtMs) / 1000));
    const totalElapsed = Math.min(focus.totalSeconds, focusElapsedBaseSeconds + liveDelta);
    const nextRemaining = Math.max(0, focus.totalSeconds - totalElapsed);

    if (nextRemaining === focus.remainingSeconds) return;

    if (nextRemaining === 0) {
      if (activeFocusSessionId) {
        void focusService.pauseSession(activeFocusSessionId, focus.totalSeconds);
      }
      if (get().settings.soundChimeEnabled) {
        playFocusCompletionChime();
      }
      const focusMission = get().missions.find((m) => m.id === focus.missionId);
      void sendDesktopNotification(
        'Focus Block Complete',
        focusMission
          ? `"${focusMission.title}" timer finished. Open KARM to confirm completion (+50 XP).`
          : 'Your focus session has ended. Confirm completion in KARM.'
      );
      set({
        focusElapsedBaseSeconds: focus.totalSeconds,
        focus: {
          ...focus,
          remainingSeconds: 0,
          isRunning: false,
          lastTickAtMs: null,
          completedPromptOpen: true,
        },
      });
    } else {
      set({
        focus: {
          ...focus,
          remainingSeconds: nextRemaining,
        },
      });
    }
  },

  dismissFocusCompletionPrompt: () => {
    set({
      focus: {
        ...get().focus,
        completedPromptOpen: false,
      },
    });
  },

  // Rewards & Cycles
  claimMilestone: async (milestoneId) => {
    const user = get().authUser;
    const milestone = FIXED_REWARD_MILESTONES.find((m) => m.id === milestoneId);
    if (!user || !milestone) return;

    try {
      await rewardsService.claimMilestoneTx(milestone.streakDays);
      set({
        statusBanner: `Milestone claimed: ${milestone.title}.`,
      });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to claim milestone.' });
    }
  },

  startNewRewardCycle: async () => {
    const user = get().authUser;
    if (!user) return;
    try {
      await rewardsService.advanceCycleTx();
      set({
        statusBanner: `Next 100-day reward cycle begun.`,
      });
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to advance reward cycle.' });
    }
  },

  // Time Exchange & Persistent Media Timers
  purchaseEntertainmentMinutes: async (platform, minutes) => {
    const user = get().authUser;
    if (!user) return { ok: false, error: 'Authentication required.' };

    const xpCost = minutes * XP_PER_MINUTE;
    const state = get();
    if (state.availableXp < xpCost) {
      return {
        ok: false,
        error: `Insufficient spendable XP. Need ${xpCost} XP, currently have ${state.availableXp} XP.`,
      };
    }
    const remainingAllowance = Math.max(
      0,
      state.wallet.dailyLimitMinutes - state.wallet.dailyPurchasedMinutes
    );
    if (minutes > remainingAllowance) {
      return {
        ok: false,
        error: `Exceeds daily limit. Only ${remainingAllowance} minute${
          remainingAllowance === 1 ? '' : 's'
        } left in today's allowance.`,
      };
    }

    try {
      await exchangeService.redeemMediaTimeTx(platform, minutes);
      const label = platform === 'youtube' ? 'YouTube' : 'Instagram';
      set({
        statusBanner: `Acquired ${minutes} min on ${label} (${xpCost} XP).`,
      });
      await get().hydrateUserData(user, false);
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to exchange XP.';
      return { ok: false, error: message };
    }
  },

  startEntertainmentSession: async (platform) => {
    const user = get().authUser;
    if (!user) return;
    try {
      await exchangeService.controlSessionTx('start', platform);
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to start media session.' });
    }
  },

  pauseEntertainmentSession: async () => {
    const user = get().authUser;
    if (!user) return;
    try {
      await exchangeService.controlSessionTx('pause', get().wallet.timer.activePlatform);
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to pause media session.' });
    }
  },

  resumeEntertainmentSession: async () => {
    const user = get().authUser;
    if (!user) return;
    try {
      await exchangeService.controlSessionTx('resume', get().wallet.timer.activePlatform);
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to resume media session.' });
    }
  },

  stopEntertainmentSession: async () => {
    const user = get().authUser;
    if (!user) return;
    try {
      await exchangeService.controlSessionTx('stop', get().wallet.timer.activePlatform);
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: err instanceof Error ? err.message : 'Failed to end media session.' });
    }
  },

  tickEntertainmentTimer: (nowMs = Date.now()) => {
    const { wallet, mediaBaseYoutubeSeconds, mediaBaseInstagramSeconds, authUser } = get();
    const { activePlatform, isRunning, lastTickAtMs } = wallet.timer;
    if (!isRunning || !activePlatform || lastTickAtMs === null) return;

    const elapsedSec = Math.max(0, Math.floor((nowMs - lastTickAtMs) / 1000));
    const baseSeconds =
      activePlatform === 'youtube' ? mediaBaseYoutubeSeconds : mediaBaseInstagramSeconds;
    const nextRemaining = Math.max(0, baseSeconds - elapsedSec);

    const prevShown =
      activePlatform === 'youtube'
        ? wallet.youtubeSecondsRemaining
        : wallet.instagramSecondsRemaining;

    if (nextRemaining === prevShown) return;

    if (nextRemaining === 0) {
      const finishedLabel = activePlatform === 'youtube' ? 'YouTube' : 'Instagram';
      void sendDesktopNotification(
        'Earned Media Time Depleted',
        `Your ${finishedLabel} time allowance has reached 00:00.`
      );
      set({
        wallet: {
          ...wallet,
          youtubeSecondsRemaining:
            activePlatform === 'youtube' ? 0 : wallet.youtubeSecondsRemaining,
          instagramSecondsRemaining:
            activePlatform === 'instagram' ? 0 : wallet.instagramSecondsRemaining,
          timer: {
            activePlatform: null,
            isRunning: false,
            lastTickAtMs: null,
            sessionElapsedSeconds: 0,
          },
        },
        statusBanner: `${
          activePlatform === 'youtube' ? 'YouTube' : 'Instagram'
        } session ended — earned time depleted.`,
      });
      if (authUser) {
        void exchangeService.reconcileWalletTx().then(() => get().hydrateUserData(authUser, false));
      }
      return;
    }

    set({
      wallet: {
        ...wallet,
        youtubeSecondsRemaining:
          activePlatform === 'youtube' ? nextRemaining : wallet.youtubeSecondsRemaining,
        instagramSecondsRemaining:
          activePlatform === 'instagram' ? nextRemaining : wallet.instagramSecondsRemaining,
      },
    });
  },

  updateSettings: async (patch) => {
    const user = get().authUser;
    if (!user) return;
    const normalizedPatch =
      patch.dailyEntertainmentLimitMinutes !== undefined
        ? {
            ...patch,
            dailyEntertainmentLimitMinutes: Math.max(
              5,
              Math.min(30, Math.round(patch.dailyEntertainmentLimitMinutes))
            ),
          }
        : patch;
    try {
      if (normalizedPatch.timezone) {
        setActiveTimezone(normalizedPatch.timezone);
      }
      await settingsService.updateProfileAndSettings(user.id, normalizedPatch);
      set((state) => ({
        settings: { ...state.settings, ...normalizedPatch },
        ...(normalizedPatch.timezone
          ? { selectedDate: getLocalDateKey(new Date(), normalizedPatch.timezone) }
          : {}),
        statusBanner: 'Settings saved.',
      }));
      await get().hydrateUserData(user, false);
    } catch (err) {
      set({ syncError: getErrorMessage(err, 'Failed to save settings.') });
    }
  },
}));
