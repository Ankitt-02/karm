export type MissionStatus = 'pending' | 'in_progress' | 'completed';

export type MissionCategory =
  | 'Deep Work'
  | 'Craft'
  | 'Health'
  | 'Learning'
  | 'Life';

export type WorkspaceSection =
  | 'workspace'
  | 'progression'
  | 'rewards'
  | 'time-exchange';

export type EntertainmentPlatform = 'youtube' | 'instagram';

export interface Mission {
  id: string;
  title: string;
  description: string;
  category: MissionCategory;
  status: MissionStatus;
  isAnchor: boolean;
  scheduledDate: string; // Local YYYY-MM-DD
  focusMinutes: number; // Focus session target length (not a wall-clock timestamp)
  order: number;
  xpAwarded: boolean; // Ensures XP can never be awarded twice for the same mission
  completedAt?: string;
  createdAt: string;
  isSample?: boolean;
}

export interface XpTransaction {
  id: string;
  type: 'earned' | 'spent';
  amount: number; // Always positive magnitude
  description: string;
  timestamp: string;
  localDate: string;
  relatedId?: string;
}

export interface RewardMilestoneDefinition {
  readonly id: string;
  readonly streakDays: number;
  readonly title: string;
  readonly description: string;
  readonly bundledTreats?: readonly string[];
}

export interface RewardClaimRecord {
  id: string;
  cycle: number;
  milestoneId: string;
  streakDays: number;
  cycleDayNumber: number; // e.g., 7, 14... or 107, 114...
  title: string;
  claimedAt: string;
  localDate: string;
}

export interface AccountabilityProtocol {
  id: string;
  brokenStreakLength: number;
  brokenAfterDate: string; // Last qualified date before the break; prevents duplicate penalties
  triggeredDate: string; // Local YYYY-MM-DD when the break was detected
  createdAt: string;
  pushupsCompletedAt: string | null;
  pullupsCompletedAt: string | null;
  donationAmount: string; // User-specified amount; never invented
  donationCompletedAt: string | null;
  resolvedAt: string | null;
}

export interface EntertainmentPurchase {
  id: string;
  platform: EntertainmentPlatform;
  minutes: number;
  xpSpent: number;
  purchasedAt: string;
  localDate: string;
}

export interface ExchangeEventRecord {
  id: string;
  kind: 'purchased' | 'consumed' | 'expired';
  platform: EntertainmentPlatform;
  seconds: number;
  xpAmount?: number;
  timestamp: string;
  localDate: string;
  note: string;
}

export interface FocusSessionState {
  missionId: string | null;
  objective: string;
  totalSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  lastTickAtMs: number | null;
  completedPromptOpen: boolean;
}

export interface FocusSessionHistoryItem {
  id: string;
  missionId: string;
  missionTitle: string;
  objective: string;
  durationSeconds: number;
  elapsedSeconds: number;
  startedAt: string;
  endedAt: string | null;
  status: 'running' | 'paused' | 'completed' | 'cancelled';
}

export interface EntertainmentTimerState {
  activePlatform: EntertainmentPlatform | null;
  isRunning: boolean;
  lastTickAtMs: number | null;
  sessionElapsedSeconds: number; // Tracks current active session consumption for ledger reporting
}

export interface EntertainmentWalletState {
  walletDate: string; // Local YYYY-MM-DD; balances expire when localDate !== walletDate
  youtubeSecondsRemaining: number;
  instagramSecondsRemaining: number;
  dailyPurchasedMinutes: number;
  dailyLimitMinutes: number;
  consumedSecondsToday: number;
  purchases: EntertainmentPurchase[];
  exchangeEvents: ExchangeEventRecord[];
  timer: EntertainmentTimerState;
}

export interface UserSettings {
  userName: string;
  defaultFocusMinutes: number;
  dailyEntertainmentLimitMinutes: number;
  donationCommitment: string; // Optional user-specified charitable commitment amount
  timezone: string;
  soundChimeEnabled: boolean;
}

export interface KarmPersistedState {
  version: number;
  activeSection: WorkspaceSection;
  selectedDate: string; // Local YYYY-MM-DD
  hasSampleBannerDismissed: boolean;
  missions: Mission[];
  lifetimeXp: number;
  availableXp: number;
  xpTransactions: XpTransaction[];
  qualifiedDates: string[]; // Unique sorted local YYYY-MM-DD strings
  longestStreak: number;
  lastTrackedStreak: number;
  lastTrackedStreakEndDate: string | null;
  activeAccountabilityProtocol: AccountabilityProtocol | null;
  accountabilityHistory: AccountabilityProtocol[];
  currentCycle: number;
  cycleStreakOffset: number;
  claimedMilestoneIdsInCycle: string[];
  rewardClaimHistory: RewardClaimRecord[];
  wallet: EntertainmentWalletState;
  focus: FocusSessionState;
  settings: UserSettings;
}
