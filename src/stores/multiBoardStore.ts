import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { EdgeArrowMode } from '@/stores/entityLinkStore';

export interface BoardFolder {
  id: string;
  name: string;
  collapsed?: boolean;
  createdAt: number;
}

export interface WhiteboardTab {
  id: string;
  name: string;
  /** 'all' 全书总览；'curated' 专题设定白板；'inspiration' 独立灵感看板（与设定集解耦） */
  mode: 'all' | 'curated' | 'inspiration';
  includedItemKeys: string[];
  folderId?: string | null;
  /** 是否开启「本板独立连线」（仅限 curated 专题白板：连线独立存储，不读写全局设定双链，避免多阶段关系图互相污染） */
  isolatedLinks?: boolean;
  createdAt: number;
}

export interface BoardLocalEdge {
  id: string;
  boardId: string;
  sourceNodeId: string;
  targetNodeId: string;
  label: string;
  lineStyle: 'solid' | 'dashed';
  arrowMode?: EdgeArrowMode;
}

export type BoardGroupColorToken =
  | 'ink'
  | 'char'
  | 'loc'
  | 'lore'
  | 'fs'
  | 'stage';

export interface BoardGroupFrame {
  id: string;
  boardId: string;
  title: string;
  colorToken: BoardGroupColorToken;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface BookBoardsData {
  activeBoardId: string;
  boards: WhiteboardTab[];
  folders?: BoardFolder[];
  /** 每个白板节点的自定义宽高（持久化至 SQLite） */
  nodeSizes?: Record<string, { width: number; height: number }>;
  /** 普通白板连线的箭头模式（持久化至 SQLite） */
  edgeArrowModes?: Record<string, EdgeArrowMode>;
  /** 白板自由归类分组框（仅属于白板视觉归类，不同步至设定集） */
  groups?: BoardGroupFrame[];
  /** 开启「本板独立连线」的专题白板专属连线（与设定集双链完全隔离） */
  localEdges?: BoardLocalEdge[];
}

const STORAGE_KEY = 'inkisle_multi_boards_v1';

export const DEFAULT_BOARD: WhiteboardTab = {
  id: 'default',
  name: '全书总览',
  mode: 'all',
  includedItemKeys: [],
  createdAt: 0,
};

function ensureBookBoards(
  map: Record<string, BookBoardsData>,
  bookId: string,
): BookBoardsData {
  if (!map[bookId] || map[bookId]!.boards.length === 0) {
    map[bookId] = {
      activeBoardId: 'default',
      boards: [{ ...DEFAULT_BOARD }],
    };
  }
  return map[bookId]!;
}

interface MultiBoardState {
  byBookId: Record<string, BookBoardsData>;
  setActiveBoard: (bookId: string, boardId: string) => void;
  createBoard: (
    bookId: string,
    name: string,
    initialKeys?: string[],
    folderId?: string | null,
    mode?: 'curated' | 'inspiration',
  ) => WhiteboardTab;
  renameBoard: (bookId: string, boardId: string, name: string) => void;
  deleteBoard: (bookId: string, boardId: string) => void;
  duplicateBoard: (
    bookId: string,
    sourceBoardId: string,
    seedEdges?: Array<Omit<BoardLocalEdge, 'id' | 'boardId'>>,
  ) => WhiteboardTab | null;
  setBoardIsolatedLinks: (
    bookId: string,
    boardId: string,
    isolated: boolean,
    seedEdges?: Array<Omit<BoardLocalEdge, 'id' | 'boardId'>>,
  ) => void;
  addLocalEdge: (
    bookId: string,
    input: Omit<BoardLocalEdge, 'id'>,
  ) => BoardLocalEdge;
  updateLocalEdge: (
    bookId: string,
    edgeId: string,
    patch: Partial<Omit<BoardLocalEdge, 'id' | 'boardId'>>,
  ) => void;
  deleteLocalEdge: (bookId: string, edgeId: string) => void;
  setBoardItems: (
    bookId: string,
    boardId: string,
    itemKeys: string[],
  ) => void;
  addBoardItem: (bookId: string, boardId: string, itemKey: string) => void;
  removeBoardItem: (bookId: string, boardId: string, itemKey: string) => void;
  createFolder: (bookId: string, name: string) => BoardFolder;
  renameFolder: (bookId: string, folderId: string, name: string) => void;
  deleteFolder: (bookId: string, folderId: string) => void;
  toggleFolderCollapsed: (bookId: string, folderId: string) => void;
  moveBoardToFolder: (
    bookId: string,
    boardId: string,
    folderId: string | null,
  ) => void;
  setNodeSize: (
    bookId: string,
    boardNodeId: string,
    width: number,
    height: number,
  ) => void;
  setEdgeArrowMode: (
    bookId: string,
    edgeId: string,
    arrowMode: EdgeArrowMode,
  ) => void;
  addGroupFrame: (
    bookId: string,
    input: Omit<BoardGroupFrame, 'id'>,
  ) => BoardGroupFrame;
  updateGroupFrame: (
    bookId: string,
    groupId: string,
    patch: Partial<Omit<BoardGroupFrame, 'id' | 'boardId'>>,
  ) => void;
  deleteGroupFrame: (bookId: string, groupId: string) => void;
  hydrateFromSqlite: () => Promise<void>;
}

export const useMultiBoardStore = create<MultiBoardState>()(
  immer((set, get) => ({
    byBookId: readKvSync<Record<string, BookBoardsData>>(STORAGE_KEY, {}),

    setActiveBoard: (bookId, boardId) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (entry.boards.some((b) => b.id === boardId)) {
          entry.activeBoardId = boardId;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    createBoard: (
      bookId,
      name,
      initialKeys = [],
      folderId = null,
      mode = 'curated',
    ) => {
      const created: WhiteboardTab = {
        id: createId('board'),
        name:
          name.trim() ||
          (mode === 'inspiration' ? '灵感看板' : '专题关系白板'),
        mode,
        includedItemKeys:
          mode === 'curated' ? Array.from(new Set(initialKeys)) : [],
        folderId,
        createdAt: Date.now(),
      };
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        entry.boards.push(created);
        entry.activeBoardId = created.id;
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    renameBoard: (bookId, boardId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (target) target.name = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteBoard: (bookId, boardId) => {
      if (boardId === 'default') return;
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        entry.boards = entry.boards.filter((b) => b.id !== boardId);
        if (entry.groups) {
          entry.groups = entry.groups.filter((g) => g.boardId !== boardId);
        }
        if (entry.localEdges) {
          entry.localEdges = entry.localEdges.filter(
            (e) => e.boardId !== boardId,
          );
        }
        if (entry.activeBoardId === boardId) {
          entry.activeBoardId = entry.boards[0]?.id ?? 'default';
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    duplicateBoard: (bookId, sourceBoardId, seedEdges = []) => {
      let created: WhiteboardTab | null = null;
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const src = entry.boards.find((b) => b.id === sourceBoardId);
        if (!src || src.mode !== 'curated') return;
        const newId = createId('board');
        created = {
          id: newId,
          name: `${src.name} (副本)`,
          mode: 'curated',
          includedItemKeys: [...src.includedItemKeys],
          folderId: src.folderId ?? null,
          isolatedLinks: true,
          createdAt: Date.now(),
        };
        entry.boards.push(created);
        if (entry.groups) {
          const srcGroups = entry.groups.filter(
            (g) => g.boardId === sourceBoardId,
          );
          for (const g of srcGroups) {
            entry.groups.push({
              ...g,
              id: createId('bgrp'),
              boardId: newId,
            });
          }
        }
        if (!entry.localEdges) entry.localEdges = [];
        const existingLocal = src.isolatedLinks
          ? entry.localEdges.filter((e) => e.boardId === sourceBoardId)
          : [];
        if (existingLocal.length > 0) {
          for (const e of existingLocal) {
            entry.localEdges.push({
              ...e,
              id: createId('ledge'),
              boardId: newId,
            });
          }
        } else {
          for (const e of seedEdges) {
            entry.localEdges.push({
              ...e,
              id: createId('ledge'),
              boardId: newId,
            });
          }
        }
        entry.activeBoardId = newId;
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    setBoardIsolatedLinks: (bookId, boardId, isolated, seedEdges = []) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (!target || target.mode !== 'curated') return;
        target.isolatedLinks = isolated;
        if (isolated) {
          if (!entry.localEdges) entry.localEdges = [];
          const hasAny = entry.localEdges.some((e) => e.boardId === boardId);
          if (!hasAny && seedEdges.length > 0) {
            for (const e of seedEdges) {
              entry.localEdges.push({
                ...e,
                id: createId('ledge'),
                boardId,
              });
            }
          }
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    addLocalEdge: (bookId, input) => {
      const created: BoardLocalEdge = {
        ...input,
        id: createId('ledge'),
      };
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (!entry.localEdges) entry.localEdges = [];
        entry.localEdges.push(created);
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    updateLocalEdge: (bookId, edgeId, patch) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.localEdges?.find((e) => e.id === edgeId);
        if (target) Object.assign(target, patch);
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteLocalEdge: (bookId, edgeId) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (entry.localEdges) {
          entry.localEdges = entry.localEdges.filter((e) => e.id !== edgeId);
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setBoardItems: (bookId, boardId, itemKeys) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (target) {
          target.includedItemKeys = Array.from(new Set(itemKeys));
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    addBoardItem: (bookId, boardId, itemKey) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (
          target &&
          target.mode === 'curated' &&
          !target.includedItemKeys.includes(itemKey)
        ) {
          target.includedItemKeys.push(itemKey);
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    removeBoardItem: (bookId, boardId, itemKey) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (target && target.mode === 'curated') {
          target.includedItemKeys = target.includedItemKeys.filter(
            (k) => k !== itemKey,
          );
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    createFolder: (bookId, name) => {
      const created: BoardFolder = {
        id: createId('bfolder'),
        name: name.trim() || '新建文件夹',
        collapsed: false,
        createdAt: Date.now(),
      };
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (!entry.folders) entry.folders = [];
        entry.folders.push(created);
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    renameFolder: (bookId, folderId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const folder = entry.folders?.find((f) => f.id === folderId);
        if (folder) folder.name = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteFolder: (bookId, folderId) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (entry.folders) {
          entry.folders = entry.folders.filter((f) => f.id !== folderId);
        }
        for (const b of entry.boards) {
          if (b.folderId === folderId) {
            b.folderId = null;
          }
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    toggleFolderCollapsed: (bookId, folderId) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const folder = entry.folders?.find((f) => f.id === folderId);
        if (folder) folder.collapsed = !folder.collapsed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    moveBoardToFolder: (bookId, boardId, folderId) => {
      if (boardId === 'default') return;
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.boards.find((b) => b.id === boardId);
        if (target) target.folderId = folderId;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setNodeSize: (bookId, boardNodeId, width, height) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (!entry.nodeSizes) entry.nodeSizes = {};
        entry.nodeSizes[boardNodeId] = {
          width: Math.round(Math.max(185, Math.min(520, width))),
          height: Math.round(Math.max(116, Math.min(480, height))),
        };
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    setEdgeArrowMode: (bookId, edgeId, arrowMode) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (!entry.edgeArrowModes) entry.edgeArrowModes = {};
        entry.edgeArrowModes[edgeId] = arrowMode;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    addGroupFrame: (bookId, input) => {
      const created: BoardGroupFrame = {
        ...input,
        id: createId('bgrp'),
        title: input.title.trim() || '新建归类分组',
      };
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (!entry.groups) entry.groups = [];
        entry.groups.push(created);
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    updateGroupFrame: (bookId, groupId, patch) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        const target = entry.groups?.find((g) => g.id === groupId);
        if (target) Object.assign(target, patch);
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteGroupFrame: (bookId, groupId) => {
      set((draft) => {
        const entry = ensureBookBoards(draft.byBookId, bookId);
        if (entry.groups) {
          entry.groups = entry.groups.filter((g) => g.id !== groupId);
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, BookBoardsData>>(STORAGE_KEY);
      if (fromDb) {
        set((draft) => {
          draft.byBookId = fromDb;
        });
      }
    },
  })),
);
