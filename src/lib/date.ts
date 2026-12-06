/**
 * Timezone-safe local calendar date utilities.
 * Uses explicit IANA timezone (defaulting to the browser's detected timezone)
 * and local year/month/day arithmetic to avoid UTC off-by-one drift across midnight and DST.
 */

let activeTimezone: string | undefined;

export function setActiveTimezone(timezone?: string): void {
  const trimmed = timezone?.trim();
  if (!trimmed) {
    activeTimezone = undefined;
    return;
  }
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: trimmed }).format(new Date());
    activeTimezone = trimmed;
  } catch {
    activeTimezone = undefined;
  }
}

export function getActiveTimezone(): string {
  if (activeTimezone) return activeTimezone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getLocalDateKey(date: Date = new Date(), timeZone?: string): string {
  const tz = timeZone ?? activeTimezone;
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fallback to OS local clock below
    }
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalHour(date: Date = new Date(), timeZone?: string): number {
  const tz = timeZone ?? activeTimezone;
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour: 'numeric',
        hour12: false,
      }).formatToParts(date);
      const h = Number(parts.find((p) => p.type === 'hour')?.value);
      if (Number.isFinite(h)) return h % 24;
    } catch {
      // Fallback below
    }
  }
  return date.getHours();
}

export function parseLocalDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: y || 1970,
    month: m || 1,
    day: d || 1,
  };
}

export function localDateKeyToDate(dateKey: string): Date {
  const { year, month, day } = parseLocalDateKey(dateKey);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function addLocalDays(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseLocalDateKey(dateKey);
  const next = new Date(year, month - 1, day + deltaDays, 12, 0, 0, 0);
  return getLocalDateKey(next);
}

export function diffLocalDays(earlierKey: string, laterKey: string): number {
  const a = parseLocalDateKey(earlierKey);
  const b = parseLocalDateKey(laterKey);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function formatEditorialDate(dateKey: string): string {
  const d = localDateKeyToDate(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function formatShortDate(dateKey: string): string {
  const d = localDateKeyToDate(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function formatWeekdayShort(dateKey: string): string {
  const d = localDateKeyToDate(dateKey);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
  }).format(d);
}

export function formatLiveClock(date: Date = new Date(), timeZone?: string): string {
  const tz = timeZone ?? activeTimezone;
  try {
    return new Intl.DateTimeFormat(undefined, {
      ...(tz ? { timeZone: tz } : {}),
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  }
}

export function formatTimeShort(isoTimestamp: string, timeZone?: string): string {
  const d = new Date(isoTimestamp);
  const tz = timeZone ?? activeTimezone;
  try {
    return new Intl.DateTimeFormat(undefined, {
      ...(tz ? { timeZone: tz } : {}),
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  }
}

export function formatDurationMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMinutesReadable(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins === 0 && secs > 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function getContextualGreeting(hour: number, userName?: string): string {
  const trimmed = userName?.trim();
  const suffix = trimmed ? `, ${trimmed}` : '';
  if (hour < 12) return `Good morning${suffix}.`;
  if (hour < 17) return `Good afternoon${suffix}.`;
  return `Good evening${suffix}.`;
}
