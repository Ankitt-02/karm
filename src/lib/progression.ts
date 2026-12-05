import { XP_PER_LEVEL } from './constants';

export interface LevelProgress {
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
}

const LEVEL_TITLES = [
  'Initiate',
  'Apprentice',
  'Practitioner',
  'Steward',
  'Craftsman',
  'Architect',
  'Warden',
  'Master',
  'Sovereign',
];

export function computeLevelFromXp(lifetimeXp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(lifetimeXp));
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  const xpIntoLevel = safeXp % XP_PER_LEVEL;
  const progressPercent = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);
  const titleIndex = Math.min(LEVEL_TITLES.length - 1, level - 1);
  return {
    level,
    title: LEVEL_TITLES[titleIndex],
    xpIntoLevel,
    xpForNextLevel: XP_PER_LEVEL,
    progressPercent,
  };
}
