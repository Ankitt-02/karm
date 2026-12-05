import { getActiveTimezone, getLocalDateKey } from '@/lib/date';
import { KARM_STORAGE_KEY } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import type { KarmPersistedState, Mission, XpTransaction } from '@/lib/types';

export interface LocalImportInspection {
  rawJson: string;
  state: KarmPersistedState;
  customMissionCount: number;
  sampleMissionCount: number;
  transactionCount: number;
  qualifiedDaysCount: number;
  rewardClaimsCount: number;
}

export interface BackupFileInspection {
  rawJson: string;
  backupHash: string;
  version: number;
  exportedAt: string | null;
  accountEmail: string | null;
  missions: Mission[];
  xpTransactions: XpTransaction[];
  qualifiedDates: string[];
  rewardClaimHistory: KarmPersistedState['rewardClaimHistory'];
  currentCycle: number;
  longestStreak: number;
  settings?: Partial<KarmPersistedState['settings']>;
}

const VALID_CATEGORIES = new Set(['Deep Work', 'Craft', 'Health', 'Learning', 'Life']);
const VALID_STATUSES = new Set(['pending', 'in_progress', 'completed']);

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `fnv-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function computeSha256Hex(input: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return fallbackHash(input);
    }
  }
  return fallbackHash(input);
}

export const importService = {
  buildExportPayload(data: {
    accountEmail: string | null;
    settings: KarmPersistedState['settings'];
    lifetimeXp: number;
    availableXp: number;
    longestStreak: number;
    qualifiedDates: string[];
    missions: Mission[];
    xpTransactions: XpTransaction[];
    rewardClaimHistory: KarmPersistedState['rewardClaimHistory'];
    accountabilityHistory: KarmPersistedState['accountabilityHistory'];
    focusHistory: unknown[];
    wallet: KarmPersistedState['wallet'];
    currentCycle: number;
  }) {
    return {
      app: 'KARM',
      version: 1,
      exportedAt: new Date().toISOString(),
      accountEmail: data.accountEmail,
      currentCycle: data.currentCycle,
      settings: data.settings,
      lifetimeXp: data.lifetimeXp,
      availableXp: data.availableXp,
      longestStreak: data.longestStreak,
      qualifiedDates: data.qualifiedDates,
      missions: data.missions,
      xpTransactions: data.xpTransactions,
      rewardClaimHistory: data.rewardClaimHistory,
      accountabilityHistory: data.accountabilityHistory,
      focusHistory: data.focusHistory,
      wallet: data.wallet,
    };
  },

  async parseAndValidateBackupJson(rawJson: string): Promise<BackupFileInspection> {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new Error('Invalid JSON file. Could not parse backup contents.');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid backup structure: root JSON value must be an object.');
    }

    if (parsed.app !== undefined && parsed.app !== 'KARM') {
      throw new Error('Unrecognized backup file: app identifier must be KARM.');
    }

    const version = Number(parsed.version);
    if (!Number.isInteger(version) || (version !== 1 && version !== 2)) {
      throw new Error(
        `Unsupported or missing backup version (${String(parsed.version)}). Expected version 1 or 2.`
      );
    }

    if (!Array.isArray(parsed.missions)) {
      throw new Error('Invalid backup structure: "missions" array is required.');
    }
    if (!Array.isArray(parsed.xpTransactions)) {
      throw new Error('Invalid backup structure: "xpTransactions" array is required.');
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const missions: Mission[] = parsed.missions.map((raw, index) => {
      if (!raw || typeof raw !== 'object') {
        throw new Error(`Invalid mission record at index ${index}.`);
      }
      const m = raw as Record<string, unknown>;
      if (typeof m.title !== 'string' || !m.title.trim()) {
        throw new Error(`Mission at index ${index} is missing a valid title.`);
      }
      if (typeof m.scheduledDate !== 'string' || !datePattern.test(m.scheduledDate)) {
        throw new Error(`Mission "${m.title}" has an invalid scheduledDate (expected YYYY-MM-DD).`);
      }
      const category =
        typeof m.category === 'string' && VALID_CATEGORIES.has(m.category)
          ? (m.category as Mission['category'])
          : 'Deep Work';
      const status =
        typeof m.status === 'string' && VALID_STATUSES.has(m.status)
          ? (m.status as Mission['status'])
          : 'pending';
      return {
        id: typeof m.id === 'string' ? m.id : `restored-${index}`,
        title: m.title.trim(),
        description: typeof m.description === 'string' ? m.description : '',
        category,
        status,
        isAnchor: Boolean(m.isAnchor),
        scheduledDate: m.scheduledDate,
        focusMinutes:
          typeof m.focusMinutes === 'number' && Number.isFinite(m.focusMinutes)
            ? Math.max(5, Math.min(180, Math.round(m.focusMinutes)))
            : 25,
        order: typeof m.order === 'number' ? m.order : index,
        xpAwarded: Boolean(m.xpAwarded),
        completedAt: typeof m.completedAt === 'string' ? m.completedAt : undefined,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
        isSample: Boolean(m.isSample),
      };
    });

    const xpTransactions: XpTransaction[] = parsed.xpTransactions.map((raw, index) => {
      if (!raw || typeof raw !== 'object') {
        throw new Error(`Invalid XP transaction record at index ${index}.`);
      }
      const tx = raw as Record<string, unknown>;
      if (tx.type !== 'earned' && tx.type !== 'spent') {
        throw new Error(`XP transaction at index ${index} has invalid type.`);
      }
      const amount = Number(tx.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error(`XP transaction at index ${index} must have a positive amount.`);
      }
      return {
        id: typeof tx.id === 'string' && tx.id.trim() ? tx.id : `tx-${index}`,
        type: tx.type,
        amount: Math.round(amount),
        description: typeof tx.description === 'string' ? tx.description : 'Restored XP transaction',
        timestamp: typeof tx.timestamp === 'string' ? tx.timestamp : new Date().toISOString(),
        localDate:
          typeof tx.localDate === 'string' && datePattern.test(tx.localDate)
            ? tx.localDate
            : getLocalDateKey(),
        relatedId: typeof tx.relatedId === 'string' ? tx.relatedId : undefined,
      };
    });

    const qualifiedDates = Array.isArray(parsed.qualifiedDates)
      ? parsed.qualifiedDates.filter((d): d is string => typeof d === 'string' && datePattern.test(d))
      : [];

    const rewardClaimHistory = Array.isArray(parsed.rewardClaimHistory)
      ? (parsed.rewardClaimHistory as KarmPersistedState['rewardClaimHistory'])
      : [];

    const canonicalFingerprintPayload = JSON.stringify({
      version,
      missions: missions.map((m) => ({
        title: m.title,
        scheduledDate: m.scheduledDate,
        status: m.status,
        xpAwarded: m.xpAwarded,
      })),
      xpTransactions: xpTransactions.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        localDate: t.localDate,
      })),
      qualifiedDates,
      rewardClaimHistory,
    });

    const backupHash = await computeSha256Hex(canonicalFingerprintPayload);

    return {
      rawJson,
      backupHash,
      version,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      accountEmail: typeof parsed.accountEmail === 'string' ? parsed.accountEmail : null,
      missions: missions.filter((m) => !m.isSample),
      xpTransactions: xpTransactions.filter((t) => !t.id.startsWith('sample-')),
      qualifiedDates,
      rewardClaimHistory,
      currentCycle:
        typeof parsed.currentCycle === 'number' && parsed.currentCycle >= 1
          ? Math.floor(parsed.currentCycle)
          : 1,
      longestStreak:
        typeof parsed.longestStreak === 'number' && parsed.longestStreak >= 0
          ? Math.floor(parsed.longestStreak)
          : 0,
      settings:
        parsed.settings && typeof parsed.settings === 'object'
          ? (parsed.settings as Partial<KarmPersistedState['settings']>)
          : undefined,
    };
  },

  async restoreBackupIntoAccount(
    inspection: BackupFileInspection,
    mode: 'merge' | 'replace'
  ): Promise<{
    importedMissions: number;
    importedTransactions: number;
    importedQualifiedDays: number;
    importedRewardClaims: number;
  }> {
    const { data, error } = await supabase.rpc('restore_karm_backup_tx', {
      p_payload: {
        missions: inspection.missions,
        xpTransactions: inspection.xpTransactions,
        qualifiedDates: inspection.qualifiedDates,
        rewardClaimHistory: inspection.rewardClaimHistory,
        currentCycle: inspection.currentCycle,
        longestStreak: inspection.longestStreak,
        settings: inspection.settings,
      },
      p_backup_hash: inspection.backupHash,
      p_backup_version: inspection.version,
      p_mode: mode,
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;

    const res = data as {
      imported_missions: number;
      imported_transactions: number;
      imported_qualified_days: number;
      imported_reward_claims: number;
    };

    return {
      importedMissions: res.imported_missions,
      importedTransactions: res.imported_transactions,
      importedQualifiedDays: res.imported_qualified_days,
      importedRewardClaims: res.imported_reward_claims,
    };
  },

  detectLocalData(): LocalImportInspection | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(KARM_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as KarmPersistedState;
      if (!parsed || typeof parsed !== 'object') return null;

      const missions = Array.isArray(parsed.missions) ? parsed.missions : [];
      const customMissionCount = missions.filter((m) => !m.isSample).length;
      const sampleMissionCount = missions.filter((m) => m.isSample).length;
      const transactionCount = Array.isArray(parsed.xpTransactions)
        ? parsed.xpTransactions.length
        : 0;
      const qualifiedDaysCount = Array.isArray(parsed.qualifiedDates)
        ? parsed.qualifiedDates.length
        : 0;
      const rewardClaimsCount = Array.isArray(parsed.rewardClaimHistory)
        ? parsed.rewardClaimHistory.length
        : 0;

      if (
        missions.length === 0 &&
        transactionCount === 0 &&
        qualifiedDaysCount === 0 &&
        rewardClaimsCount === 0
      ) {
        return null;
      }

      return {
        rawJson: raw,
        state: parsed,
        customMissionCount,
        sampleMissionCount,
        transactionCount,
        qualifiedDaysCount,
        rewardClaimsCount,
      };
    } catch {
      return null;
    }
  },

  downloadBackup(rawJson: string): void {
    const blob = new Blob([rawJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karm-local-backup-${getLocalDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  clearLocalData(): void {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(KARM_STORAGE_KEY);
  },

  async importIntoAccount(
    inspection: LocalImportInspection,
    includeSampleMissions: boolean
  ): Promise<{
    importedMissions: number;
    importedTransactions: number;
    importedQualifiedDays: number;
  }> {
    const { state } = inspection;

    const missionsToImport = includeSampleMissions
      ? state.missions ?? []
      : (state.missions ?? []).filter((m) => !m.isSample);

    // Filter out sample transactions unless sample missions are explicitly included
    const txToImport = includeSampleMissions
      ? state.xpTransactions ?? []
      : (state.xpTransactions ?? []).filter((tx) => !tx.id.startsWith('sample-'));

    const qualifiedToImport = includeSampleMissions
      ? state.qualifiedDates ?? []
      : [];

    const payload = {
      missions: missionsToImport,
      xpTransactions: txToImport,
      qualifiedDates: qualifiedToImport,
      rewardClaimHistory: state.rewardClaimHistory ?? [],
      currentCycle: state.currentCycle ?? 1,
      longestStreak: includeSampleMissions ? state.longestStreak ?? 0 : 0,
      settings: state.settings,
    };

    const { data, error } = await supabase.rpc('import_local_karm_data_tx', {
      p_payload: payload,
      p_today: getLocalDateKey(),
      p_timezone: getActiveTimezone(),
    });
    if (error) throw error;

    const res = data as {
      imported_missions: number;
      imported_transactions: number;
      imported_qualified_days: number;
    };

    return {
      importedMissions: res.imported_missions,
      importedTransactions: res.imported_transactions,
      importedQualifiedDays: res.imported_qualified_days,
    };
  },
};
