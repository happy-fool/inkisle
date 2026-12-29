import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { EdgeArrowMode } from '@/stores/entityLinkStore';
import type {
  ArrowRoutingMode,
  InspirationColorToken,
  MindMapNodeStyle,
} from '@/stores/inspirationBoardStore';

export type BoardStyleTargetKind =
  | 'shape'
  | 'arrow'
  | 'card'
  | 'text'
  | 'stroke'
  | 'mindmap'
  | 'group';

export interface BoardStylePayload {
  colorToken: InspirationColorToken;
  customColor?: string;
  strokeWidth?: number;
  filled?: boolean;
  dashed?: boolean;
  arrowMode?: EdgeArrowMode;
  routing?: ArrowRoutingMode;
  headSize?: number;
  fontSize?: number;
  textColor?: string;
  bold?: boolean;
  nodeStyle?: MindMapNodeStyle;
}

export interface BoardStylePreset {
  id: string;
  name: string;
  kind: BoardStyleTargetKind;
  style: BoardStylePayload;
  builtIn?: boolean;
  createdAt: number;
}

export const STYLE_KIND_LABELS: Record<BoardStyleTargetKind, string> = {
  shape: '图形',
  arrow: '箭头',
  card: '灵感卡',
  text: '文字',
  stroke: '画笔',
  mindmap: '思维导图',
  group: '分组框',
};

const STORAGE_KEY = 'inkisle_board_style_presets_v1';

const BUILTIN_PRESETS: BoardStylePreset[] = [
  {
    id: 'builtin_shape_note',
    name: '青瓷浅填卡片',
    kind: 'shape',
    style: { colorToken: 'loc', strokeWidth: 2, filled: true, dashed: false },
    builtIn: true,
    createdAt: 1,
  },
  {
    id: 'builtin_shape_wire',
    name: '琥珀虚线强调框',
    kind: 'shape',
    style: { colorToken: 'fs', strokeWidth: 2.5, filled: false, dashed: true },
    builtIn: true,
    createdAt: 2,
  },
  {
    id: 'builtin_arrow_curve',
    name: '烟紫平滑曲线箭头',
    kind: 'arrow',
    style: {
      colorToken: 'lore',
      strokeWidth: 2.5,
      dashed: false,
      arrowMode: 'end',
      routing: 'curved',
      headSize: 16,
    },
    builtIn: true,
    createdAt: 3,
  },
  {
    id: 'builtin_arrow_elbow',
    name: '雾蓝流程折线箭头',
    kind: 'arrow',
    style: {
      colorToken: 'char',
      strokeWidth: 2,
      dashed: false,
      arrowMode: 'end',
      routing: 'elbow',
      headSize: 14,
    },
    builtIn: true,
    createdAt: 4,
  },
  {
    id: 'builtin_arrow_conflict',
    name: '琥珀双向虚线箭头',
    kind: 'arrow',
    style: {
      colorToken: 'fs',
      strokeWidth: 2.5,
      dashed: true,
      arrowMode: 'both',
      routing: 'straight',
      headSize: 18,
    },
    builtIn: true,
    createdAt: 5,
  },
  {
    id: 'builtin_card_stage',
    name: '鎏金核心灵感卡',
    kind: 'card',
    style: { colorToken: 'stage' },
    builtIn: true,
    createdAt: 6,
  },
  {
    id: 'builtin_text_heading',
    name: '墨韵醒目标题字',
    kind: 'text',
    style: { colorToken: 'ink', fontSize: 28 },
    builtIn: true,
    createdAt: 7,
  },
  {
    id: 'builtin_mm_focus',
    name: '琥珀加粗重点节点',
    kind: 'mindmap',
    style: {
      colorToken: 'fs',
      fontSize: 15,
      bold: true,
      nodeStyle: 'filled',
    },
    builtIn: true,
    createdAt: 8,
  },
  {
    id: 'builtin_mm_underline',
    name: '雾蓝极简下划线节点',
    kind: 'mindmap',
    style: {
      colorToken: 'char',
      fontSize: 13,
      bold: false,
      nodeStyle: 'underline',
    },
    builtIn: true,
    createdAt: 9,
  },
  {
    id: 'builtin_stroke_hl',
    name: '鎏金粗笔标注',
    kind: 'stroke',
    style: { colorToken: 'stage', strokeWidth: 5.5 },
    builtIn: true,
    createdAt: 10,
  },
  {
    id: 'builtin_group_lore',
    name: '烟紫设定分区框',
    kind: 'group',
    style: { colorToken: 'lore' },
    builtIn: true,
    createdAt: 11,
  },
];

function loadPresets(): BoardStylePreset[] {
  const saved = readKvSync<BoardStylePreset[]>(STORAGE_KEY, []);
  if (!Array.isArray(saved) || saved.length === 0) {
    return [...BUILTIN_PRESETS];
  }
  return saved;
}

interface BoardStylePresetState {
  presets: BoardStylePreset[];
  addPreset: (
    kind: BoardStyleTargetKind,
    name: string,
    style: BoardStylePayload,
  ) => BoardStylePreset;
  removePreset: (id: string) => void;
  resetDefaults: () => void;
  hydrateFromSqlite: () => Promise<void>;
}

export const useBoardStylePresetStore = create<BoardStylePresetState>()(
  immer((set, get) => ({
    presets: loadPresets(),

    addPreset: (kind, name, style) => {
      const created: BoardStylePreset = {
        id: createId('bsty'),
        name: name.trim() || `${STYLE_KIND_LABELS[kind]}样式`,
        kind,
        style: { ...style },
        createdAt: Date.now(),
      };
      set((draft) => {
        draft.presets.unshift(created);
      });
      writeKv(STORAGE_KEY, get().presets);
      return created;
    },

    removePreset: (id) => {
      set((draft) => {
        draft.presets = draft.presets.filter((p) => p.id !== id);
      });
      writeKv(STORAGE_KEY, get().presets);
    },

    resetDefaults: () => {
      set((draft) => {
        draft.presets = [...BUILTIN_PRESETS];
      });
      writeKv(STORAGE_KEY, get().presets);
    },

    hydrateFromSqlite: async () => {
      const fromDb = await loadKvFromSqlite<BoardStylePreset[]>(STORAGE_KEY);
      if (Array.isArray(fromDb) && fromDb.length > 0) {
        set((draft) => {
          draft.presets = fromDb;
        });
      }
    },
  })),
);
