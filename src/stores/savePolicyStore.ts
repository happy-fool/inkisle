import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

export type SavePolicyId = 'balanced' | 'ssd_saver' | 'realtime' | 'manual';

export interface SavePolicyOption {
  id: SavePolicyId;
  label: string;
  shortLabel: string;
  desc: string;
  /** 停笔后延迟落盘毫秒数；null 表示仅手动保存 */
  debounceMs: number | null;
  /** 连续打字最长兜底落盘间隔；null 表示不定时兜底 */
  maxWaitMs: number | null;
  /** 切后台/失焦时是否自动落盘 */
  flushOnBlur: boolean;
}

export const SAVE_POLICY_OPTIONS: ReadonlyArray<SavePolicyOption> = [
  {
    id: 'balanced',
    label: '均衡护盘（推荐）',
    shortLabel: '均衡护盘',
    desc: '停笔 3.5 秒后落盘，连续输入每 30 秒兜底一次，大幅减少 SSD 写入。',
    debounceMs: 3500,
    maxWaitMs: 30000,
    flushOnBlur: true,
  },
  {
    id: 'ssd_saver',
    label: 'SSD 极致护盘',
    shortLabel: '极致护盘',
    desc: '停笔 10 秒后落盘，每 60 秒兜底一次，切章或切窗口时自动保存。',
    debounceMs: 10000,
    maxWaitMs: 60000,
    flushOnBlur: true,
  },
  {
    id: 'realtime',
    label: '及时保存',
    shortLabel: '及时保存',
    desc: '停笔 1.5 秒后落盘，适合高频跨设备同步或易断电环境。',
    debounceMs: 1500,
    maxWaitMs: 15000,
    flushOnBlur: true,
  },
  {
    id: 'manual',
    label: '仅手动保存',
    shortLabel: '手动保存',
    desc: '打字时不自动写盘，仅在按 Ctrl/⌘+S、切章或点击「立即保存」时落盘。',
    debounceMs: null,
    maxWaitMs: null,
    flushOnBlur: false,
  },
];

const STORAGE_KEY = 'inkisle_save_policy_v1';

function isValidPolicy(v: unknown): v is SavePolicyId {
  return (
    v === 'balanced' ||
    v === 'ssd_saver' ||
    v === 'realtime' ||
    v === 'manual'
  );
}

function readInitialPolicy(): SavePolicyId {
  if (typeof window === 'undefined') return 'balanced';
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return isValidPolicy(raw) ? raw : 'balanced';
}

export function getSavePolicyOption(id: SavePolicyId): SavePolicyOption {
  return (
    SAVE_POLICY_OPTIONS.find((opt) => opt.id === id) ?? SAVE_POLICY_OPTIONS[0]!
  );
}

interface SavePolicyState {
  policyId: SavePolicyId;
  setPolicyId: (id: SavePolicyId) => void;
}

export const useSavePolicyStore = create<SavePolicyState>()(
  immer((set) => ({
    policyId: readInitialPolicy(),
    setPolicyId: (id) => {
      set((draft) => {
        draft.policyId = id;
      });
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, id);
      }
    },
  })),
);
