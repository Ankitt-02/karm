import type { MissionCategory, RewardMilestoneDefinition } from './types';

export const MISSION_XP_REWARD = 50;
export const MISSED_MISSION_XP_PENALTY = 25;
export const STREAK_SHIELD_XP_COST = 1500;
export const STREAK_SHIELD_MAX_INVENTORY = 1;

export const XP_PER_FIVE_MINUTES = 50;
export const MINUTES_PER_EXCHANGE_UNIT = 5;
export const XP_PER_MINUTE = XP_PER_FIVE_MINUTES / MINUTES_PER_EXCHANGE_UNIT; // 10 XP = 1 min

export const ENTERTAINMENT_PACKAGES_MINUTES = [5, 10, 15, 20, 30] as const;

export const DEFAULT_DAILY_ENTERTAINMENT_LIMIT = 30;
export const DEFAULT_FOCUS_MINUTES = 25;

export const XP_PER_LEVEL = 250;

export const MISSION_CATEGORIES: MissionCategory[] = [
  'Deep Work',
  'Craft',
  'Health',
  'Learning',
  'Life',
];

export const HUNDRED_DAY_BUNDLED_TREATS: readonly string[] = [
  'Pav bhaji',
  'Movie',
  'Cake',
  'Café outing',
  'Personal purchase',
  'Personal day out',
];

/**
 * Fixed application rules — personal reward milestones are immutable.
 */
export const FIXED_REWARD_MILESTONES: readonly RewardMilestoneDefinition[] = [
  {
    id: 'milestone-7',
    streakDays: 7,
    title: 'Pav bhaji',
    description: 'First full week of unbroken daily anchor consistency.',
  },
  {
    id: 'milestone-14',
    streakDays: 14,
    title: 'Watch a movie',
    description: 'Two consecutive weeks honoring your non-negotiable anchors.',
  },
  {
    id: 'milestone-21',
    streakDays: 21,
    title: 'Pav bhaji + movie',
    description: 'Three weeks in rhythm. A classic evening celebration.',
  },
  {
    id: 'milestone-30',
    streakDays: 30,
    title: 'Cake',
    description: 'One full month of deliberate daily execution.',
  },
  {
    id: 'milestone-45',
    streakDays: 45,
    title: 'Favourite café outing',
    description: 'Unrushed afternoon coffee and quiet reading at your favorite spot.',
  },
  {
    id: 'milestone-60',
    streakDays: 60,
    title: "Buy something I've wanted",
    description: 'Two months of steady discipline—claim something meaningful you have saved up for.',
  },
  {
    id: 'milestone-75',
    streakDays: 75,
    title: 'Personal day out',
    description: 'A full day reclaimed purely for rest, wandering, and enjoyment.',
  },
  {
    id: 'milestone-100',
    streakDays: 100,
    title: 'ALL previous treats together',
    description:
      'The 100-day grand finale: every previous treat unlocked together in one complete celebration.',
    bundledTreats: HUNDRED_DAY_BUNDLED_TREATS,
  },
];

export const DAILY_MOTIVATIONAL_LINES = [
  'A little deliberate progress adds up.',
  'Protect your anchors; let everything else follow.',
  'What you finish today compounds quietly into tomorrow.',
  'Discipline is simply keeping the promises you made to yourself.',
  'Fewer things, done with full presence.',
];
