import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { createId } from '@/lib/device';
import type { Chapter } from '@/types/schema';

export type HierarchyDepth = 1 | 2 | 3;
export type HierarchyNumbering = 'chinese' | 'arabic' | 'roman' | 'none';
export type HierarchySortMode =
  | 'manual'
  | 'title'
  | 'wordCountDesc'
  | 'updatedDesc';

export interface HierarchyConfig {
  depth: HierarchyDepth;
  levelNames: [string, string, string];
  numberingStyle: HierarchyNumbering;
  sortMode: HierarchySortMode;
}

export interface HierarchyPreset {
  id: string;
  name: string;
  config: HierarchyConfig;
}

export const HIERARCHY_DELIMITER = ' / ';

export const DEFAULT_HIERARCHY_CONFIG: HierarchyConfig = {
  depth: 2,
  levelNames: ['卷', '章', '节'],
  numberingStyle: 'chinese',
  sortMode: 'manual',
};

const DEFAULT_PRESETS: HierarchyPreset[] = [
  {
    id: 'preset_2_vol_ch',
    name: '经典两级（卷 / 章）',
    config: {
      depth: 2,
      levelNames: ['卷', '章', '节'],
      numberingStyle: 'chinese',
      sortMode: 'manual',
    },
  },
  {
    id: 'preset_3_vol_ch_sec',
    name: '长篇三级（卷 / 章 / 节）',
    config: {
      depth: 3,
      levelNames: ['卷', '章', '节'],
      numberingStyle: 'chinese',
      sortMode: 'manual',
    },
  },
  {
    id: 'preset_3_classical',
    name: '古典三层（部 / 篇 / 回）',
    config: {
      depth: 3,
      levelNames: ['部', '篇', '回'],
      numberingStyle: 'chinese',
      sortMode: 'manual',
    },
  },
  {
    id: 'preset_1_flat',
    name: '极简单级（章）',
    config: {
      depth: 1,
      levelNames: ['章', '节', '段'],
      numberingStyle: 'arabic',
      sortMode: 'manual',
    },
  },
];

const CONFIGS_KEY = 'inkisle_hierarchy_book_configs_v1';
const PRESETS_KEY = 'inkisle_hierarchy_presets_v1';

function loadConfigsByBook(): Record<string, HierarchyConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CONFIGS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, HierarchyConfig>) : {};
  } catch {
    return {};
  }
}

function saveConfigsByBook(map: Record<string, HierarchyConfig>): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CONFIGS_KEY, JSON.stringify(map));
}

function loadPresets(): HierarchyPreset[] {
  if (typeof window === 'undefined') return DEFAULT_PRESETS;
  try {
    const raw = window.localStorage.getItem(PRESETS_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw) as HierarchyPreset[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : DEFAULT_PRESETS;
  } catch {
    return DEFAULT_PRESETS;
  }
}

function savePresets(presets: HierarchyPreset[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function toChineseNumeral(num: number): string {
  if (num <= 0) return String(num);
  if (num < 10) return CN_DIGITS[num] ?? String(num);
  if (num < 20) {
    const ones = num % 10;
    return ones === 0 ? '十' : `十${CN_DIGITS[ones] ?? ''}`;
  }
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${CN_DIGITS[tens] ?? ''}十${ones === 0 ? '' : (CN_DIGITS[ones] ?? '')}`;
  }
  return String(num);
}

export function toRomanNumeral(num: number): string {
  const table: Array<[number, string]> = [
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let remain = Math.max(1, Math.min(399, num));
  let out = '';
  for (const [val, sym] of table) {
    while (remain >= val) {
      out += sym;
      remain -= val;
    }
  }
  return out;
}

export function formatLevelTag(
  indexZeroBased: number,
  levelName: string,
  numberingStyle: HierarchyNumbering,
): string {
  const n = indexZeroBased + 1;
  const cleanName = levelName.trim() || '级';
  if (numberingStyle === 'none') return cleanName;
  if (numberingStyle === 'chinese') {
    return `第${toChineseNumeral(n)}${cleanName}`;
  }
  if (numberingStyle === 'roman') {
    return `${toRomanNumeral(n)} · ${cleanName}`;
  }
  return `第 ${n} ${cleanName}`;
}

export function parseVolumeHierarchy(
  volumeName: string,
  config: HierarchyConfig,
): { l1: string; l2: string } {
  const raw = volumeName.trim();
  const parts = raw
    .split(HIERARCHY_DELIMITER)
    .map((s) => s.trim())
    .filter(Boolean);

  const defaultL1 = `第一${config.levelNames[0] || '卷'}`;
  const defaultL2 = `第一${config.levelNames[1] || '章'}`;

  if (parts.length === 0) {
    return { l1: defaultL1, l2: defaultL2 };
  }
  if (parts.length === 1) {
    return { l1: parts[0] ?? defaultL1, l2: defaultL2 };
  }
  return {
    l1: parts[0] ?? defaultL1,
    l2: parts.slice(1).join(HIERARCHY_DELIMITER),
  };
}

export function composeVolumeHierarchy(
  depth: HierarchyDepth,
  l1: string,
  l2?: string,
): string {
  const cleanL1 = l1.trim() || '第一卷';
  if (depth === 3) {
    const cleanL2 = (l2 ?? '').trim() || '第一章';
    return `${cleanL1}${HIERARCHY_DELIMITER}${cleanL2}`;
  }
  return cleanL1;
}

export function sortChaptersByHierarchyMode(
  chapters: Chapter[],
  sortMode: HierarchySortMode,
): Chapter[] {
  const list = [...chapters];
  if (sortMode === 'title') {
    return list.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
  }
  if (sortMode === 'wordCountDesc') {
    return list.sort((a, b) => b.wordCount - a.wordCount);
  }
  if (sortMode === 'updatedDesc') {
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  return list.sort((a, b) => a.orderIndex - b.orderIndex);
}

interface HierarchyState {
  configsByBookId: Record<string, HierarchyConfig>;
  presets: HierarchyPreset[];

  getBookConfig: (bookId: string | null) => HierarchyConfig;
  setBookConfig: (bookId: string, config: HierarchyConfig) => void;
  savePreset: (name: string, config: HierarchyConfig) => HierarchyPreset;
  deletePreset: (presetId: string) => void;
}

export const useHierarchyStore = create<HierarchyState>()(
  immer((set, get) => ({
    configsByBookId: loadConfigsByBook(),
    presets: loadPresets(),

    getBookConfig: (bookId) => {
      if (!bookId) return DEFAULT_HIERARCHY_CONFIG;
      return get().configsByBookId[bookId] ?? DEFAULT_HIERARCHY_CONFIG;
    },

    setBookConfig: (bookId, config) => {
      set((draft) => {
        draft.configsByBookId[bookId] = {
          depth: config.depth,
          levelNames: [
            config.levelNames[0].trim() || '卷',
            config.levelNames[1].trim() || '章',
            config.levelNames[2].trim() || '节',
          ],
          numberingStyle: config.numberingStyle,
          sortMode: config.sortMode,
        };
      });
      saveConfigsByBook(get().configsByBookId);
    },

    savePreset: (name, config) => {
      const preset: HierarchyPreset = {
        id: createId('hpreset'),
        name: name.trim() || `${config.depth}级目录方案`,
        config: {
          depth: config.depth,
          levelNames: [
            config.levelNames[0].trim() || '卷',
            config.levelNames[1].trim() || '章',
            config.levelNames[2].trim() || '节',
          ],
          numberingStyle: config.numberingStyle,
          sortMode: config.sortMode,
        },
      };
      set((draft) => {
        draft.presets.unshift(preset);
      });
      savePresets(get().presets);
      return preset;
    },

    deletePreset: (presetId) => {
      if (get().presets.length <= 1) return;
      set((draft) => {
        draft.presets = draft.presets.filter((p) => p.id !== presetId);
      });
      savePresets(get().presets);
    },
  })),
);
