import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { EdgeArrowMode } from '@/stores/entityLinkStore';

export type InspirationColorToken =
  | 'ink'
  | 'char'
  | 'loc'
  | 'lore'
  | 'fs'
  | 'stage';

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';

export function resolveInspirationColor(
  colorToken: InspirationColorToken,
  customColor?: string,
): { color: string; bg: string } {
  const trimmed = customColor?.trim();
  if (trimmed) {
    return {
      color: trimmed,
      bg: `color-mix(in srgb, ${trimmed} 15%, transparent)`,
    };
  }
  const preset = INSPIRATION_COLORS[colorToken] ?? INSPIRATION_COLORS.ink;
  return { color: preset.color, bg: preset.bg };
}

export const INSPIRATION_COLORS: Record<
  InspirationColorToken,
  { label: string; color: string; bg: string }
> = {
  ink: {
    label: '墨韵',
    color: 'var(--text-primary)',
    bg: 'var(--bg-subtle)',
  },
  char: {
    label: '雾蓝',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
  },
  loc: {
    label: '青瓷',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
  },
  lore: {
    label: '烟紫',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
  },
  fs: {
    label: '琥珀',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
  },
  stage: {
    label: '鎏金',
    color: 'var(--color-stage)',
    bg: 'var(--color-stage-bg)',
  },
};

export const INSPIRATION_STAMP_PRESETS: ReadonlyArray<{
  id: string;
  emoji: string;
  label: string;
  colorToken: InspirationColorToken;
}> = [
  { id: 'idea', emoji: '💡', label: '核心灵感', colorToken: 'stage' },
  { id: 'conflict', emoji: '⚡', label: '关键冲突', colorToken: 'fs' },
  { id: 'climax', emoji: '🔥', label: '高潮爆发', colorToken: 'fs' },
  { id: 'twist', emoji: '🎭', label: '剧情反转', colorToken: 'lore' },
  { id: 'mystery', emoji: '❓', label: '悬念钩子', colorToken: 'char' },
  { id: 'star', emoji: '⭐', label: '高光场面', colorToken: 'stage' },
  { id: 'flag', emoji: '🚩', label: '情感锚点', colorToken: 'loc' },
  { id: 'dialog', emoji: '💬', label: '金句对白', colorToken: 'ink' },
];

export interface InspirationCard {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  role: string;
  /** 灵感正文（直接展示在卡片中，与设定集完全无关） */
  content: string;
  /** 可选单向引用设定集实体 ID（仅用于读取名称与定位，不反向写入设定集） */
  linkedEntityId?: string | null;
  colorToken: InspirationColorToken;
  customColor?: string;
}

export interface InspirationCardLink {
  id: string;
  sourceCardId: string;
  targetCardId: string;
  sourceHandle?: AnchorSide;
  targetHandle?: AnchorSide;
  label: string;
  lineStyle: 'solid' | 'dashed';
  arrowMode: EdgeArrowMode;
  strokeWidth?: number;
  customColor?: string;
}

export interface InspirationStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  colorToken: InspirationColorToken;
  customColor?: string;
  strokeWidth: number;
}

export interface InspirationShape {
  id: string;
  kind: 'rect' | 'ellipse' | 'diamond';
  x: number;
  y: number;
  width: number;
  height: number;
  colorToken: InspirationColorToken;
  customColor?: string;
  strokeWidth?: number;
  filled: boolean;
  dashed: boolean;
  label?: string;
}

export interface InspirationArrow {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  colorToken: InspirationColorToken;
  customColor?: string;
  strokeWidth?: number;
  dashed: boolean;
  arrowMode: EdgeArrowMode;
  label?: string;
}

export interface InspirationText {
  id: string;
  x: number;
  y: number;
  text: string;
  fontSize: number;
  colorToken: InspirationColorToken;
  customColor?: string;
}

export interface InspirationStamp {
  id: string;
  x: number;
  y: number;
  emoji: string;
  label: string;
  colorToken: InspirationColorToken;
  customColor?: string;
  scale?: number;
}

export interface InspirationGroupFrame {
  id: string;
  title: string;
  colorToken: InspirationColorToken;
  customColor?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface InspirationBoardData {
  cards: InspirationCard[];
  links: InspirationCardLink[];
  groups?: InspirationGroupFrame[];
  strokes: InspirationStroke[];
  shapes: InspirationShape[];
  arrows: InspirationArrow[];
  texts: InspirationText[];
  stamps: InspirationStamp[];
}

export const EMPTY_INSPIRATION_BOARD: InspirationBoardData = {
  cards: [],
  links: [],
  groups: [],
  strokes: [],
  shapes: [],
  arrows: [],
  texts: [],
  stamps: [],
};

const STORAGE_KEY = 'inkisle_inspiration_boards_v1';
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistState: Record<string, InspirationBoardData> | null = null;

function scheduleInspirationPersist(data: Record<string, InspirationBoardData>): void {
  pendingPersistState = data;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (pendingPersistState) {
      const snap = pendingPersistState;
      pendingPersistState = null;
      writeKv(STORAGE_KEY, snap);
    }
  }, 360);
}

export function flushInspirationBoardPersist(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (pendingPersistState) {
    const snap = pendingPersistState;
    pendingPersistState = null;
    writeKv(STORAGE_KEY, snap);
  }
}

export interface BatchTranslatePayload {
  group?: { id: string; x: number; y: number };
  cards: Array<{ id: string; x: number; y: number }>;
  shapes: Array<{ id: string; x: number; y: number }>;
  arrows: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }>;
  texts: Array<{ id: string; x: number; y: number }>;
  stamps: Array<{ id: string; x: number; y: number }>;
  strokes: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
}

export function makeInspirationScopeKey(bookId: string, boardId: string): string {
  return `${bookId}::${boardId}`;
}

function ensureBoardData(
  map: Record<string, InspirationBoardData>,
  scopeKey: string,
): InspirationBoardData {
  if (!map[scopeKey]) {
    map[scopeKey] = {
      cards: [],
      links: [],
      strokes: [],
      shapes: [],
      arrows: [],
      texts: [],
      stamps: [],
    };
  }
  return map[scopeKey]!;
}

interface InspirationBoardState {
  byScopeKey: Record<string, InspirationBoardData>;
  addCard: (
    scopeKey: string,
    input: Partial<Omit<InspirationCard, 'id'>> & { x: number; y: number },
  ) => InspirationCard;
  updateCard: (
    scopeKey: string,
    cardId: string,
    patch: Partial<Omit<InspirationCard, 'id'>>,
  ) => void;
  deleteCard: (scopeKey: string, cardId: string) => void;

  addLink: (
    scopeKey: string,
    sourceCardId: string,
    targetCardId: string,
    sourceHandle?: AnchorSide,
    targetHandle?: AnchorSide,
  ) => InspirationCardLink | null;
  updateLink: (
    scopeKey: string,
    linkId: string,
    patch: Partial<
      Pick<
        InspirationCardLink,
        'label' | 'lineStyle' | 'arrowMode' | 'strokeWidth' | 'customColor'
      >
    >,
  ) => void;
  deleteLink: (scopeKey: string, linkId: string) => void;

  addStroke: (
    scopeKey: string,
    stroke: Omit<InspirationStroke, 'id'>,
  ) => InspirationStroke;
  updateStroke: (
    scopeKey: string,
    strokeId: string,
    patch: Partial<Omit<InspirationStroke, 'id'>>,
  ) => void;
  deleteStroke: (scopeKey: string, strokeId: string) => void;

  addShape: (
    scopeKey: string,
    shape: Omit<InspirationShape, 'id'>,
  ) => InspirationShape;
  updateShape: (
    scopeKey: string,
    shapeId: string,
    patch: Partial<Omit<InspirationShape, 'id'>>,
  ) => void;
  deleteShape: (scopeKey: string, shapeId: string) => void;

  addArrow: (
    scopeKey: string,
    arrow: Omit<InspirationArrow, 'id'>,
  ) => InspirationArrow;
  updateArrow: (
    scopeKey: string,
    arrowId: string,
    patch: Partial<Omit<InspirationArrow, 'id'>>,
  ) => void;
  deleteArrow: (scopeKey: string, arrowId: string) => void;

  addText: (
    scopeKey: string,
    item: Omit<InspirationText, 'id'>,
  ) => InspirationText;
  updateText: (
    scopeKey: string,
    textId: string,
    patch: Partial<Omit<InspirationText, 'id'>>,
  ) => void;
  deleteText: (scopeKey: string, textId: string) => void;

  addStamp: (
    scopeKey: string,
    item: Omit<InspirationStamp, 'id'>,
  ) => InspirationStamp;
  updateStamp: (
    scopeKey: string,
    stampId: string,
    patch: Partial<Omit<InspirationStamp, 'id'>>,
  ) => void;
  deleteStamp: (scopeKey: string, stampId: string) => void;

  addGroup: (
    scopeKey: string,
    input: Omit<InspirationGroupFrame, 'id'>,
  ) => InspirationGroupFrame;
  updateGroup: (
    scopeKey: string,
    groupId: string,
    patch: Partial<Omit<InspirationGroupFrame, 'id'>>,
  ) => void;
  deleteGroup: (scopeKey: string, groupId: string) => void;
  batchTranslate: (scopeKey: string, payload: BatchTranslatePayload) => void;

  clearDrawings: (scopeKey: string) => void;
  deleteScope: (scopeKey: string) => void;
  hydrateFromSqlite: () => Promise<void>;
}

export const useInspirationBoardStore = create<InspirationBoardState>()(
  immer((set, get) => ({
    byScopeKey: readKvSync<Record<string, InspirationBoardData>>(STORAGE_KEY, {}),

    addCard: (scopeKey, input) => {
      const created: InspirationCard = {
        id: createId('icard'),
        x: Math.round(input.x),
        y: Math.round(input.y),
        width: input.width ?? 236,
        height: input.height ?? 144,
        title: input.title?.trim() || '新灵感卡片',
        role: input.role?.trim() || '一句话定位',
        content: input.content ?? '',
        linkedEntityId: input.linkedEntityId ?? null,
        colorToken: input.colorToken ?? 'stage',
        customColor: input.customColor,
      };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).cards.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateCard: (scopeKey, cardId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const card = board.cards.find((c) => c.id === cardId);
        if (!card) return;
        Object.assign(card, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteCard: (scopeKey, cardId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.cards = board.cards.filter((c) => c.id !== cardId);
        board.links = board.links.filter(
          (l) => l.sourceCardId !== cardId && l.targetCardId !== cardId,
        );
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addLink: (
      scopeKey,
      sourceCardId,
      targetCardId,
      sourceHandle = 'right',
      targetHandle = 'left',
    ) => {
      if (!sourceCardId || !targetCardId || sourceCardId === targetCardId) {
        return null;
      }
      const created: InspirationCardLink = {
        id: createId('ilink'),
        sourceCardId,
        targetCardId,
        sourceHandle,
        targetHandle,
        label: '',
        lineStyle: 'solid',
        arrowMode: 'end',
        strokeWidth: 2,
      };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).links.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateLink: (scopeKey, linkId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const link = board.links.find((l) => l.id === linkId);
        if (!link) return;
        Object.assign(link, patch);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    deleteLink: (scopeKey, linkId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.links = board.links.filter((l) => l.id !== linkId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addStroke: (scopeKey, stroke) => {
      const created: InspirationStroke = { ...stroke, id: createId('istrk') };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).strokes.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateStroke: (scopeKey, strokeId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.strokes.find((s) => s.id === strokeId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteStroke: (scopeKey, strokeId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.strokes = board.strokes.filter((s) => s.id !== strokeId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addShape: (scopeKey, shape) => {
      const created: InspirationShape = { ...shape, id: createId('ishp') };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).shapes.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateShape: (scopeKey, shapeId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.shapes.find((s) => s.id === shapeId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteShape: (scopeKey, shapeId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.shapes = board.shapes.filter((s) => s.id !== shapeId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addArrow: (scopeKey, arrow) => {
      const created: InspirationArrow = { ...arrow, id: createId('iarr') };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).arrows.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateArrow: (scopeKey, arrowId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.arrows.find((a) => a.id === arrowId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteArrow: (scopeKey, arrowId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.arrows = board.arrows.filter((a) => a.id !== arrowId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addText: (scopeKey, item) => {
      const created: InspirationText = { ...item, id: createId('itxt') };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).texts.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateText: (scopeKey, textId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.texts.find((t) => t.id === textId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteText: (scopeKey, textId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.texts = board.texts.filter((t) => t.id !== textId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addStamp: (scopeKey, item) => {
      const created: InspirationStamp = { ...item, id: createId('istmp') };
      set((draft) => {
        ensureBoardData(draft.byScopeKey, scopeKey).stamps.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateStamp: (scopeKey, stampId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.stamps.find((s) => s.id === stampId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteStamp: (scopeKey, stampId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.stamps = board.stamps.filter((s) => s.id !== stampId);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    addGroup: (scopeKey, input) => {
      const created: InspirationGroupFrame = {
        ...input,
        id: createId('igrp'),
        title: input.title.trim() || '灵感归类分组',
      };
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        if (!board.groups) board.groups = [];
        board.groups.push(created);
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
      return created;
    },

    updateGroup: (scopeKey, groupId, patch) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        const target = board.groups?.find((g) => g.id === groupId);
        if (target) Object.assign(target, patch);
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    deleteGroup: (scopeKey, groupId) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        if (board.groups) {
          board.groups = board.groups.filter((g) => g.id !== groupId);
        }
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    batchTranslate: (scopeKey, payload) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        if (payload.group && board.groups) {
          const g = board.groups.find((item) => item.id === payload.group?.id);
          if (g) {
            g.x = payload.group.x;
            g.y = payload.group.y;
          }
        }
        for (const c of payload.cards) {
          const target = board.cards.find((item) => item.id === c.id);
          if (target) {
            target.x = c.x;
            target.y = c.y;
          }
        }
        for (const s of payload.shapes) {
          const target = board.shapes.find((item) => item.id === s.id);
          if (target) {
            target.x = s.x;
            target.y = s.y;
          }
        }
        for (const a of payload.arrows) {
          const target = board.arrows.find((item) => item.id === a.id);
          if (target) {
            target.x1 = a.x1;
            target.y1 = a.y1;
            target.x2 = a.x2;
            target.y2 = a.y2;
          }
        }
        for (const t of payload.texts) {
          const target = board.texts.find((item) => item.id === t.id);
          if (target) {
            target.x = t.x;
            target.y = t.y;
          }
        }
        for (const st of payload.stamps) {
          const target = board.stamps.find((item) => item.id === st.id);
          if (target) {
            target.x = st.x;
            target.y = st.y;
          }
        }
        for (const sk of payload.strokes) {
          const target = board.strokes.find((item) => item.id === sk.id);
          if (target) {
            target.points = sk.points;
          }
        }
      });
      scheduleInspirationPersist(get().byScopeKey);
    },

    clearDrawings: (scopeKey) => {
      set((draft) => {
        const board = ensureBoardData(draft.byScopeKey, scopeKey);
        board.strokes = [];
        board.shapes = [];
        board.arrows = [];
        board.texts = [];
        board.stamps = [];
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    deleteScope: (scopeKey) => {
      set((draft) => {
        delete draft.byScopeKey[scopeKey];
      });
      writeKv(STORAGE_KEY, get().byScopeKey);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, InspirationBoardData>>(STORAGE_KEY);
      if (fromDb) {
        set((draft) => {
          draft.byScopeKey = fromDb;
        });
      }
    },
  })),
);
