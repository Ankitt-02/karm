import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLocalDays, getLocalDateKey } from '@/lib/date';
import { useKarmStore } from '@/store/useKarmStore';
import { BackupRestoreModal } from '@/features/import/BackupRestoreModal';
import { DailyWorkspace } from '@/features/missions/DailyWorkspace';
import { MissionDetailModal } from '@/features/missions/MissionDetailModal';
import { MissionModal } from '@/features/missions/MissionModal';
import { ProgressionSection } from '@/features/progression/ProgressionSection';
import { RewardsSection } from '@/features/rewards/RewardsSection';
import { SettingsModal } from '@/features/settings/SettingsModal';
import { TimeExchangeSection } from '@/features/time-exchange/TimeExchangeSection';

const todayKey = getLocalDateKey();

function resetStoreForUiTests() {
  useKarmStore.setState({
    authStatus: 'authenticated',
    authUser: { id: 'u-1', email: 'qa@karm-test.local' } as never,
    activeSection: 'workspace',
    selectedDate: todayKey,
    missionModalOpen: false,
    editingMissionId: null,
    inspectingMissionId: null,
    focusOverlayOpen: false,
    settingsOpen: false,
    accountabilityModalOpen: false,
    localImportModalOpen: false,
    inFlightActions: {},
    statusBanner: null,
    syncError: null,
    lifetimeXp: 250,
    availableXp: 150,
    xpDebt: 0,
    longestStreak: 7,
    qualifiedDates: [],
    shieldedDates: [],
    shield: {
      shieldCount: 0,
      maxShields: 1,
      events: [],
    },
    missionSeries: [],
    currentCycle: 1,
    cycleStreakOffset: 0,
    claimedMilestoneIdsInCycle: [],
    rewardClaimHistory: [],
    activeAccountabilityProtocol: null,
    accountabilityHistory: [],
    xpTransactions: [],
    focusHistory: [
      {
        id: 'fh-1',
        missionId: 'm-1',
        missionTitle: 'Architecture deep work',
        objective: 'Draft module boundaries',
        durationSeconds: 1500,
        elapsedSeconds: 900,
        status: 'completed',
        startedAt: '2026-12-05T09:00:00.000Z',
        endedAt: '2026-12-05T09:15:00.000Z',
      },
    ],
    focus: {
      missionId: null,
      objective: '',
      totalSeconds: 1500,
      remainingSeconds: 1500,
      isRunning: false,
      lastTickAtMs: null,
      completedPromptOpen: false,
    },
    wallet: {
      walletDate: todayKey,
      youtubeSecondsRemaining: 300,
      instagramSecondsRemaining: 0,
      dailyPurchasedMinutes: 5,
      dailyLimitMinutes: 30,
      consumedSecondsToday: 0,
      purchases: [],
      exchangeEvents: [],
      timer: {
        activePlatform: null,
        isRunning: false,
        lastTickAtMs: null,
        sessionElapsedSeconds: 0,
      },
    },
    settings: {
      userName: 'Member',
      defaultFocusMinutes: 25,
      dailyEntertainmentLimitMinutes: 30,
      donationCommitment: '₹500 shelter',
      timezone: 'UTC',
      soundChimeEnabled: true,
    },
    missions: [
      {
        id: 'm-1',
        title: 'Architecture deep work',
        description: 'Draft module boundaries',
        category: 'Deep Work',
        status: 'pending',
        isAnchor: true,
        scheduledDate: todayKey,
        focusMinutes: 45,
        order: 0,
        xpAwarded: false,
        createdAt: '2026-12-05T08:00:00.000Z',
      },
      {
        id: 'm-2',
        title: 'Morning run',
        description: '5km tempo run',
        category: 'Health',
        status: 'completed',
        isAnchor: false,
        scheduledDate: todayKey,
        focusMinutes: 30,
        order: 1,
        xpAwarded: true,
        completedAt: '2026-12-05T07:30:00.000Z',
        createdAt: '2026-12-05T06:30:00.000Z',
      },
    ],
  });
}

describe('KARM UI Components & Workflows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetStoreForUiTests();
  });

  it('validates and creates a mission with selected category, status, and anchor', async () => {
    const user = userEvent.setup();
    const addMissionSpy = vi.fn().mockResolvedValue(undefined);
    useKarmStore.setState({ missionModalOpen: true, addMission: addMissionSpy });

    render(<MissionModal />);

    await user.click(screen.getByRole('button', { name: /add mission/i }));
    // Native required stops submit or empty check triggers if bypassed
    const titleInput = screen.getByLabelText(/mission title/i);
    await user.type(titleInput, 'Ship test harness');
    await user.click(screen.getByLabelText('Craft'));
    await user.click(screen.getByLabelText('In Progress'));
    await user.click(screen.getByLabelText(/designate as daily anchor/i));
    await user.click(screen.getByRole('button', { name: /add mission/i }));

    expect(addMissionSpy).toHaveBeenCalledTimes(1);
    expect(addMissionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Ship test harness',
        category: 'Craft',
        status: 'in_progress',
        isAnchor: true,
        scheduledDate: todayKey,
      })
    );
  });

  it('filters DailyWorkspace by status, category, and anchors, and requires delete confirmation', async () => {
    const user = userEvent.setup();
    const deleteSpy = vi.fn().mockResolvedValue(undefined);
    useKarmStore.setState({ deleteMission: deleteSpy });

    render(
      <>
        <DailyWorkspace />
        <MissionDetailModal />
      </>
    );

    const missionList = screen.getByRole('list', { name: /daily mission journey/i });
    expect(within(missionList).getByText('Architecture deep work')).toBeInTheDocument();
    expect(within(missionList).getByText('Morning run')).toBeInTheDocument();

    // Status filter: Completed
    await user.click(screen.getByRole('button', { name: /^completed$/i }));
    expect(within(missionList).queryByText('Architecture deep work')).not.toBeInTheDocument();
    expect(within(missionList).getByText('Morning run')).toBeInTheDocument();

    // Reset via All + filter Category = Deep Work
    await user.click(screen.getByRole('button', { name: /^all$/i }));
    await user.selectOptions(screen.getByLabelText(/filter by category/i), 'Deep Work');
    expect(within(missionList).getByText('Architecture deep work')).toBeInTheDocument();
    expect(within(missionList).queryByText('Morning run')).not.toBeInTheDocument();

    // Anchors toggle empty combination -> Clear filters button
    await user.selectOptions(screen.getByLabelText(/filter by category/i), 'Health');
    await user.click(screen.getByRole('button', { name: /anchors/i }));
    expect(screen.getByText(/no missions match this filter/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    // Delete requires two clicks: Delete icon -> Keep cancels -> Delete icon -> Remove deletes
    await user.click(screen.getByRole('button', { name: /delete "architecture deep work"/i }));
    await user.click(screen.getByRole('button', { name: /^keep$/i }));
    expect(deleteSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /delete "architecture deep work"/i }));
    await user.click(screen.getByRole('button', { name: /^remove$/i }));
    expect(deleteSpy).toHaveBeenCalledWith('m-1');

    // Inspect details opens MissionDetailModal
    await user.click(screen.getByRole('button', { name: /inspect "morning run"/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('5km tempo run')).toBeInTheDocument();
  });

  it('displays Focus Session History in ProgressionSection and lets user inspect linked mission', async () => {
    const user = userEvent.setup();
    const openDetailsSpy = vi.fn();
    const setSectionSpy = vi.fn();
    useKarmStore.setState({
      openMissionDetails: openDetailsSpy,
      setActiveSection: setSectionSpy,
    });

    render(<ProgressionSection />);

    expect(screen.getByText('Focus Session History')).toBeInTheDocument();
    expect(screen.getByText(/15:00 elapsed of 25m/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view mission/i }));
    expect(setSectionSpy).toHaveBeenCalledWith('workspace');
    expect(openDetailsSpy).toHaveBeenCalledWith('m-1');
  });

  it('unlocks Day 7 milestone after 7 qualified consecutive days and allows claiming once', async () => {
    const user = userEvent.setup();
    const claimSpy = vi.fn().mockResolvedValue(undefined);
    const streakDates = Array.from({ length: 7 }, (_, i) => addLocalDays(todayKey, -i));
    useKarmStore.setState({
      qualifiedDates: streakDates,
      claimMilestone: claimSpy,
    });

    render(<RewardsSection />);

    const claimBtn = screen.getByRole('button', { name: /claim pav bhaji/i });
    await user.click(claimBtn);
    expect(claimSpy).toHaveBeenCalledTimes(1);
    expect(claimSpy).toHaveBeenCalledWith('milestone-7');
  });

  it('requires two-step confirmation for Time Exchange purchases and enforces daily limits', async () => {
    const user = userEvent.setup();
    const purchaseSpy = vi.fn().mockResolvedValue({ ok: true });
    useKarmStore.setState({ purchaseEntertainmentMinutes: purchaseSpy });

    render(<TimeExchangeSection />);

    // Click +5m YouTube pass -> opens Confirm Purchase region without immediate purchase
    const youtubeHeading = screen.getByRole('heading', { name: 'YouTube' });
    const youtubeCard = youtubeHeading.closest('article')!;
    await user.click(within(youtubeCard).getByRole('button', { name: /\+5m/i }));

    expect(purchaseSpy).not.toHaveBeenCalled();
    expect(
      screen.getByRole('region', { name: /confirm entertainment pass purchase/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm purchase/i }));
    expect(purchaseSpy).toHaveBeenCalledWith('youtube', 5);

    // Attempting +30m when 5/30 already used -> shows error without calling RPC
    await user.click(within(youtubeCard).getByRole('button', { name: /\+30m/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/daily entertainment cap reached/i);
  });

  it('supports timezone, 30-min cap clamping, JSON export, and Import trigger in SettingsModal', async () => {
    const user = userEvent.setup();
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    const importSpy = vi.fn();
    useKarmStore.setState({
      settingsOpen: true,
      updateSettings: updateSpy,
      openLocalImportModal: importSpy,
    });

    const createObjectURLMock = vi.fn(() => 'blob:karm-test');
    const revokeObjectURLMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURLMock, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURLMock, configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<SettingsModal />);

    await user.selectOptions(screen.getByLabelText(/timezone/i), 'Asia/Kolkata');
    await user.click(screen.getByLabelText(/play subtle audio chime/i));
    await user.click(screen.getByRole('button', { name: /export json/i }));
    expect(createObjectURLMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /save settings/i }));
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        timezone: 'Asia/Kolkata',
        dailyEntertainmentLimitMinutes: 30,
        soundChimeEnabled: false,
      })
    );

    act(() => {
      useKarmStore.setState({ settingsOpen: true });
    });
    await user.click(await screen.findByRole('button', { name: /import local/i }));
    expect(importSpy).toHaveBeenCalledTimes(1);
  });

  it('previews JSON backup records and requires explicit confirmation before Replace restore', async () => {
    const user = userEvent.setup();
    const restoreSpy = vi.fn().mockResolvedValue(undefined);
    useKarmStore.setState({
      backupRestoreModalOpen: true,
      confirmBackupRestore: restoreSpy,
      backupRestoreCandidate: {
        rawJson: '{}',
        backupHash: 'abcdef1234567890',
        version: 1,
        exportedAt: '2026-12-05T15:00:00.000Z',
        accountEmail: 'qa@karm-test.local',
        missions: [
          {
            id: 'm-10',
            title: 'Restored Mission',
            description: '',
            category: 'Deep Work',
            status: 'pending',
            isAnchor: true,
            scheduledDate: todayKey,
            focusMinutes: 25,
            order: 0,
            xpAwarded: false,
            createdAt: '2026-12-05T15:00:00.000Z',
          },
        ],
        xpTransactions: [],
        qualifiedDates: [todayKey],
        rewardClaimHistory: [],
        currentCycle: 1,
        longestStreak: 1,
      },
    });

    render(<BackupRestoreModal />);

    expect(screen.getByText(/Restore KARM JSON Backup/i)).toBeInTheDocument();
    const confirmBtn = screen.getByRole('button', { name: /confirm restore/i });
    expect(confirmBtn).toBeEnabled();

    await user.click(screen.getByLabelText(/replace workspace missions/i));
    expect(confirmBtn).toBeDisabled();

    await user.click(screen.getByLabelText(/i explicitly confirm overwriting/i));
    expect(confirmBtn).toBeEnabled();

    await user.click(confirmBtn);
    expect(restoreSpy).toHaveBeenCalledWith('replace');
  });

  it('supports Streak Shield inventory/confirmation in TimeExchangeSection and compact Consistency Map states', async () => {
    const user = userEvent.setup();
    const shieldSpy = vi.fn().mockResolvedValue({ ok: true });
    useKarmStore.setState({
      availableXp: 1600,
      xpDebt: 25,
      qualifiedDates: [addLocalDays(todayKey, -2)],
      shieldedDates: [addLocalDays(todayKey, -1)],
      shield: {
        shieldCount: 0,
        maxShields: 1,
        events: [],
      },
      purchaseStreakShield: shieldSpy,
    });

    const { unmount } = render(<TimeExchangeSection />);
    await user.click(screen.getByRole('button', { name: /Buy Streak Shield/i }));
    expect(
      screen.getByRole('region', { name: /Confirm Streak Shield purchase/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Confirm & Equip Shield/i }));
    expect(shieldSpy).toHaveBeenCalledTimes(1);
    unmount();

    useKarmStore.setState({
      shield: { shieldCount: 1, maxShields: 1, events: [] },
    });
    const { unmount: unmountOwned } = render(<TimeExchangeSection />);
    expect(
      screen.getByRole('button', { name: /Shield Equipped \(Max 1 Held\)/i })
    ).toBeDisabled();
    unmountOwned();

    render(<ProgressionSection />);
    expect(screen.getByText('Shield-Protected')).toBeInTheDocument();
    expect(screen.getByText(/XP Debt: 25 XP/i)).toBeInTheDocument();
  });

  it('supports daily recurrence selector on MissionModal and missed status filter in DailyWorkspace', async () => {
    const user = userEvent.setup();
    const addSpy = vi.fn().mockResolvedValue(true);
    useKarmStore.setState({
      missionModalOpen: true,
      editingMissionId: null,
      addMission: addSpy,
      missions: [
        {
          id: 'm-missed',
          title: 'Overdue Task',
          description: '',
          category: 'Deep Work',
          status: 'missed',
          isAnchor: false,
          scheduledDate: todayKey,
          focusMinutes: 25,
          order: 0,
          xpAwarded: false,
          createdAt: '2026-12-05T10:00:00.000Z',
        },
      ],
    });

    const { unmount } = render(<MissionModal />);
    await user.type(screen.getByLabelText(/Mission title/i), 'Daily Reading');
    await user.click(screen.getByText('Every day'));
    await user.click(screen.getByRole('button', { name: /Add mission/i }));
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Daily Reading',
        recurrence: 'daily',
      })
    );
    unmount();

    render(<DailyWorkspace />);
    const missedTab = screen.getByRole('button', { name: 'Missed' });
    expect(missedTab).toBeInTheDocument();
    expect(screen.getAllByText('Missed').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('-25 XP')).toBeInTheDocument();
    await user.click(missedTab);
    expect(screen.getByText('Overdue Task')).toBeInTheDocument();
  });
});
