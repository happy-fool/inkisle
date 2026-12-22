import { create } from 'zustand';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';

export type SnapshotIntervalMinutes = 5 | 10 | 15 | 30 | 60;
export type SnapshotWordDelta = 0 | 20 | 50 | 100 | 200;
export type SnapshotRetentionLimit = 20 | 40 | 80 | 120;

export interface SnapshotPolicyData {
  enabled: boolean;
  intervalMinutes: SnapshotIntervalMinutes;
  minWordDelta: SnapshotWordDelta;
  maxSnapshotsPerBook: SnapshotRetentionLimit;
  snapshotOnChapterSwitch: boolean;
}

export const SNAPSHOT_INTERVAL_OPTIONS: ReadonlyArray<{
  value: SnapshotIntervalMinutes;
  label: string;
}> = [
  { value: 5, label: '5 分钟' },
  { value: 10, label: '10 分钟' },
  { value: 15, label: '15 分钟' },
  { value: 30, label: '30 分钟' },
  { value: 60, label: '60 分钟' },
];

export const SNAPSHOT_DELTA_OPTIONS: ReadonlyArray<{
  value: SnapshotWordDelta;
  label: string;
}> = [
  { value: 0, label: '任意改动' },
  { value: 20, label: '≥ 20 字' },
  { value: 50, label: '≥ 50 字' },
  { value: 100, label: '≥ 100 字' },
  { value: 200, label: '≥ 200 字' },
];

export const SNAPSHOT_LIMIT_OPTIONS: ReadonlyArray<{
  value: SnapshotRetentionLimit;
  label: string;
}> = [
  { value: 20, label: '20 份' },
  { value: 40, label: '40 份' },
  { value: 80, label: '80 份' },
  { value: 120, label: '120 份' },
];

const STORAGE_KEY = 'inkisle_snapshot_policy_v1';

const DEFAULT_POLICY: SnapshotPolicyData = {
  enabled: true,
  intervalMinutes: 15,
  minWordDelta: 50,
  maxSnapshotsPerBook: 40,
  snapshotOnChapterSwitch: false,
};

function normalizePolicy(raw: unknown): SnapshotPolicyData {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_POLICY };
  const obj = raw as Partial<SnapshotPolicyData>;
  const validIntervals: SnapshotIntervalMinutes[] = [5, 10, 15, 30, 60];
  const validDeltas: SnapshotWordDelta[] = [0, 20, 50, 100, 200];
  const validLimits: SnapshotRetentionLimit[] = [20, 40, 80, 120];
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_POLICY.enabled,
    intervalMinutes: validIntervals.includes(
      obj.intervalMinutes as SnapshotIntervalMinutes,
    )
      ? (obj.intervalMinutes as SnapshotIntervalMinutes)
      : DEFAULT_POLICY.intervalMinutes,
    minWordDelta: validDeltas.includes(obj.minWordDelta as SnapshotWordDelta)
      ? (obj.minWordDelta as SnapshotWordDelta)
      : DEFAULT_POLICY.minWordDelta,
    maxSnapshotsPerBook: validLimits.includes(
      obj.maxSnapshotsPerBook as SnapshotRetentionLimit,
    )
      ? (obj.maxSnapshotsPerBook as SnapshotRetentionLimit)
      : DEFAULT_POLICY.maxSnapshotsPerBook,
    snapshotOnChapterSwitch:
      typeof obj.snapshotOnChapterSwitch === 'boolean'
        ? obj.snapshotOnChapterSwitch
        : DEFAULT_POLICY.snapshotOnChapterSwitch,
  };
}

interface SnapshotPolicyState extends SnapshotPolicyData {
  updatePolicy: (patch: Partial<SnapshotPolicyData>) => void;
  hydrateFromSqlite: () => Promise<void>;
}

const initial = normalizePolicy(readKvSync<unknown>(STORAGE_KEY, DEFAULT_POLICY));

export const useSnapshotPolicyStore = create<SnapshotPolicyState>((set, get) => ({
  ...initial,

  updatePolicy: (patch) => {
    const next = normalizePolicy({
      enabled: get().enabled,
      intervalMinutes: get().intervalMinutes,
      minWordDelta: get().minWordDelta,
      maxSnapshotsPerBook: get().maxSnapshotsPerBook,
      snapshotOnChapterSwitch: get().snapshotOnChapterSwitch,
      ...patch,
    });
    set(next);
    writeKv(STORAGE_KEY, next, 300);
  },

  hydrateFromSqlite: async () => {
    const fromDb = await loadKvFromSqlite<unknown>(STORAGE_KEY);
    if (fromDb) {
      set(normalizePolicy(fromDb));
    }
  },
}));
