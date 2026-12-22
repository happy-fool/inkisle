import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { Entity } from '@/types/schema';

export type CodexColorToken = 'char' | 'loc' | 'lore' | 'fs' | 'stage' | 'resolved';

export interface CodexCategoryDef {
  id: string;
  label: string;
  colorToken: CodexColorToken;
  icon?: string;
  builtIn?: boolean;
}

export const CODEX_EMOJI_PRESETS: ReadonlyArray<string> = [
  '👤', '⚔️', '🗡️', '🛡️', '👑', '🧙',
  '🏰', '🗺️', '🏔️', '🌊', '🌲', '🏛️',
  '📜', '🔮', '💎', '🧪', '🔥', '❄️',
  '⚡', '🌙', '🐉', '🗝️', '🎭', '✨',
];

export interface TierRowDef {
  id: string;
  label: string;
  colorToken: CodexColorToken;
  entityIds: string[];
}

export interface CodexTierBoard {
  id: string;
  name: string;
  /** 选入该排行榜参与排名的实体 ID 集合 */
  poolEntityIds: string[];
  tiers: TierRowDef[];
  createdAt: number;
}

interface BookCodexMeta {
  categories: CodexCategoryDef[];
  /** entityId -> customCategoryId（未设置时回退到 entity.kind） */
  entityCategoryMap: Record<string, string>;
  /** entityId -> 压缩后的图片 DataURL */
  entityImageMap: Record<string, string>;
  /** itemKey (entity:<id> | stage:<id> | foreshadow:<id>) -> 自定义 Emoji / 字符图标 */
  itemIconMap?: Record<string, string>;
  /** 多个自定义梯队排行榜 */
  tierBoards: CodexTierBoard[];
  activeTierBoardId: string;
}

const STORAGE_KEY = 'inkisle_codex_meta_v1';

export const COLOR_TOKEN_STYLES: Record<
  CodexColorToken,
  { color: string; bg: string; label: string }
> = {
  char: { color: 'var(--color-char)', bg: 'var(--color-char-bg)', label: '雾蓝' },
  loc: { color: 'var(--color-loc)', bg: 'var(--color-loc-bg)', label: '青瓷' },
  lore: { color: 'var(--color-lore)', bg: 'var(--color-lore-bg)', label: '烟紫' },
  fs: { color: 'var(--color-fs)', bg: 'var(--color-fs-bg)', label: '琥珀' },
  stage: { color: 'var(--color-stage)', bg: 'var(--color-stage-bg)', label: '鎏金' },
  resolved: {
    color: 'var(--color-resolved)',
    bg: 'var(--color-resolved-bg)',
    label: '灰青',
  },
};

export const DEFAULT_CODEX_CATEGORIES: CodexCategoryDef[] = [
  { id: 'character', label: '角色', colorToken: 'char', builtIn: true },
  { id: 'location', label: '地点', colorToken: 'loc', builtIn: true },
  { id: 'lore', label: '设定', colorToken: 'lore', builtIn: true },
];

export function createDefaultTierRows(): TierRowDef[] {
  return [
    { id: createId('tier'), label: '夯', colorToken: 'fs', entityIds: [] },
    { id: createId('tier'), label: '顶级', colorToken: 'lore', entityIds: [] },
    { id: createId('tier'), label: '人上人', colorToken: 'char', entityIds: [] },
    { id: createId('tier'), label: 'NPC', colorToken: 'loc', entityIds: [] },
    {
      id: createId('tier'),
      label: '拉完了',
      colorToken: 'resolved',
      entityIds: [],
    },
  ];
}

export function createDefaultTierBoard(name = '战力梯队榜'): CodexTierBoard {
  return {
    id: 'default_tier_board',
    name,
    poolEntityIds: [],
    tiers: createDefaultTierRows(),
    createdAt: Date.now(),
  };
}

function ensureBookMeta(
  map: Record<string, BookCodexMeta>,
  bookId: string,
): BookCodexMeta {
  if (!map[bookId]) {
    const firstBoard = createDefaultTierBoard();
    map[bookId] = {
      categories: DEFAULT_CODEX_CATEGORIES.map((c) => ({ ...c })),
      entityCategoryMap: {},
      entityImageMap: {},
      tierBoards: [firstBoard],
      activeTierBoardId: firstBoard.id,
    };
  }
  const entry = map[bookId]!;
  if (!entry.categories || entry.categories.length === 0) {
    entry.categories = DEFAULT_CODEX_CATEGORIES.map((c) => ({ ...c }));
  }
  if (!entry.entityCategoryMap) entry.entityCategoryMap = {};
  if (!entry.entityImageMap) entry.entityImageMap = {};
  if (!entry.itemIconMap) entry.itemIconMap = {};
  if (!entry.tierBoards || entry.tierBoards.length === 0) {
    const firstBoard = createDefaultTierBoard();
    entry.tierBoards = [firstBoard];
    entry.activeTierBoardId = firstBoard.id;
  }
  return entry;
}

export function resolveEntityCategory(
  meta: BookCodexMeta | undefined,
  entity: Pick<Entity, 'id' | 'kind'>,
): CodexCategoryDef {
  const categories = meta?.categories ?? DEFAULT_CODEX_CATEGORIES;
  const assignedId = meta?.entityCategoryMap?.[entity.id] ?? entity.kind;
  return (
    categories.find((c) => c.id === assignedId) ??
    categories.find((c) => c.id === entity.kind) ??
    DEFAULT_CODEX_CATEGORIES[2]!
  );
}

interface CodexMetaState {
  byBookId: Record<string, BookCodexMeta>;

  // 分类管理
  addCategory: (
    bookId: string,
    label: string,
    colorToken: CodexColorToken,
  ) => CodexCategoryDef;
  renameCategory: (bookId: string, categoryId: string, label: string) => void;
  updateCategoryColor: (
    bookId: string,
    categoryId: string,
    colorToken: CodexColorToken,
  ) => void;
  deleteCategory: (bookId: string, categoryId: string) => void;
  setEntityCategory: (
    bookId: string,
    entityId: string,
    categoryId: string,
  ) => void;

  // 实体配图与自定义图标/Emoji
  setEntityImage: (
    bookId: string,
    entityId: string,
    dataUrl: string | null,
  ) => void;
  setItemIcon: (
    bookId: string,
    itemKey: string,
    icon: string | null,
  ) => void;
  setCategoryIcon: (
    bookId: string,
    categoryId: string,
    icon: string | null,
  ) => void;

  // 梯队排行榜
  setActiveTierBoard: (bookId: string, boardId: string) => void;
  createTierBoard: (bookId: string, name: string) => CodexTierBoard;
  renameTierBoard: (bookId: string, boardId: string, name: string) => void;
  deleteTierBoard: (bookId: string, boardId: string) => void;
  setTierBoardPool: (
    bookId: string,
    boardId: string,
    entityIds: string[],
  ) => void;
  addTierRow: (
    bookId: string,
    boardId: string,
    label: string,
    colorToken: CodexColorToken,
  ) => void;
  updateTierRow: (
    bookId: string,
    boardId: string,
    tierId: string,
    patch: { label?: string; colorToken?: CodexColorToken },
  ) => void;
  removeTierRow: (bookId: string, boardId: string, tierId: string) => void;
  moveEntityToTier: (
    bookId: string,
    boardId: string,
    entityId: string,
    targetTierId: string | null,
  ) => void;

  hydrateFromSqlite: () => Promise<void>;
}

export const useCodexMetaStore = create<CodexMetaState>()(
  immer((set, get) => ({
    byBookId: readKvSync<Record<string, BookCodexMeta>>(STORAGE_KEY, {}),

    addCategory: (bookId, label, colorToken) => {
      const created: CodexCategoryDef = {
        id: createId('cat'),
        label: label.trim() || '新分类',
        colorToken,
        builtIn: false,
      };
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        entry.categories.push(created);
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    renameCategory: (bookId, categoryId, label) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const cat = entry.categories.find((c) => c.id === categoryId);
        if (cat) cat.label = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    updateCategoryColor: (bookId, categoryId, colorToken) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const cat = entry.categories.find((c) => c.id === categoryId);
        if (cat) cat.colorToken = colorToken;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteCategory: (bookId, categoryId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const target = entry.categories.find((c) => c.id === categoryId);
        if (!target || target.builtIn) return;
        entry.categories = entry.categories.filter((c) => c.id !== categoryId);
        for (const [entId, cid] of Object.entries(entry.entityCategoryMap)) {
          if (cid === categoryId) {
            delete entry.entityCategoryMap[entId];
          }
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setEntityCategory: (bookId, entityId, categoryId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        entry.entityCategoryMap[entityId] = categoryId;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setEntityImage: (bookId, entityId, dataUrl) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        if (!dataUrl) {
          delete entry.entityImageMap[entityId];
        } else {
          entry.entityImageMap[entityId] = dataUrl;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setItemIcon: (bookId, itemKey, icon) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        if (!entry.itemIconMap) entry.itemIconMap = {};
        const trimmed = icon?.trim() ?? '';
        if (!trimmed) {
          delete entry.itemIconMap[itemKey];
        } else {
          entry.itemIconMap[itemKey] = trimmed;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setCategoryIcon: (bookId, categoryId, icon) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const cat = entry.categories.find((c) => c.id === categoryId);
        if (!cat) return;
        const trimmed = icon?.trim() ?? '';
        if (!trimmed) {
          delete cat.icon;
        } else {
          cat.icon = trimmed;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setActiveTierBoard: (bookId, boardId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        if (entry.tierBoards.some((b) => b.id === boardId)) {
          entry.activeTierBoardId = boardId;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    createTierBoard: (bookId, name) => {
      const created: CodexTierBoard = {
        id: createId('tboard'),
        name: name.trim() || '新排行榜',
        poolEntityIds: [],
        tiers: createDefaultTierRows(),
        createdAt: Date.now(),
      };
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        entry.tierBoards.push(created);
        entry.activeTierBoardId = created.id;
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    renameTierBoard: (bookId, boardId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        if (board) board.name = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteTierBoard: (bookId, boardId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        if (entry.tierBoards.length <= 1) return;
        entry.tierBoards = entry.tierBoards.filter((b) => b.id !== boardId);
        if (entry.activeTierBoardId === boardId) {
          entry.activeTierBoardId = entry.tierBoards[0]!.id;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setTierBoardPool: (bookId, boardId, entityIds) => {
      const idSet = new Set(entityIds);
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        if (!board) return;
        board.poolEntityIds = Array.from(idSet);
        for (const tier of board.tiers) {
          tier.entityIds = tier.entityIds.filter((eid) => idSet.has(eid));
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    addTierRow: (bookId, boardId, label, colorToken) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        if (!board) return;
        board.tiers.push({
          id: createId('tier'),
          label: label.trim() || '新档位',
          colorToken,
          entityIds: [],
        });
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    updateTierRow: (bookId, boardId, tierId, patch) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        const tier = board?.tiers.find((t) => t.id === tierId);
        if (!tier) return;
        if (patch.label !== undefined) tier.label = patch.label;
        if (patch.colorToken !== undefined) tier.colorToken = patch.colorToken;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    removeTierRow: (bookId, boardId, tierId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        if (!board || board.tiers.length <= 1) return;
        board.tiers = board.tiers.filter((t) => t.id !== tierId);
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    moveEntityToTier: (bookId, boardId, entityId, targetTierId) => {
      set((draft) => {
        const entry = ensureBookMeta(draft.byBookId, bookId);
        const board = entry.tierBoards.find((b) => b.id === boardId);
        if (!board) return;
        if (!board.poolEntityIds.includes(entityId)) {
          board.poolEntityIds.push(entityId);
        }
        for (const tier of board.tiers) {
          tier.entityIds = tier.entityIds.filter((id) => id !== entityId);
        }
        if (targetTierId) {
          const target = board.tiers.find((t) => t.id === targetTierId);
          if (target && !target.entityIds.includes(entityId)) {
            target.entityIds.push(entityId);
          }
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, BookCodexMeta>>(STORAGE_KEY);
      if (fromDb) {
        set((draft) => {
          draft.byBookId = fromDb;
        });
      }
    },
  })),
);

/**
 * 将用户上传的图片压缩为适合 SQLite 与界面展示的轻量 DataURL（最大边 420px）
 */
export function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不受支持'));
      img.onload = () => {
        const maxSide = 420;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
