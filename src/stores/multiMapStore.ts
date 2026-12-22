import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';

export interface MapFolder {
  id: string;
  name: string;
  collapsed?: boolean;
  createdAt: number;
}

export interface MapSceneTab {
  id: string;
  name: string;
  folderId?: string | null;
  createdAt: number;
}

interface BookMapsData {
  activeSceneId: string;
  scenes: MapSceneTab[];
  folders?: MapFolder[];
  /** 每个标点归属哪张场景地图；未记录的历史标点默认归属 'default' */
  pinSceneMap: Record<string, string>;
}

const STORAGE_KEY = 'inkisle_multi_maps_v1';

export const DEFAULT_MAP_SCENE: MapSceneTab = {
  id: 'default',
  name: '主世界地图',
  createdAt: 0,
};

export function makeDrawingScopeKey(bookId: string, sceneId: string): string {
  return sceneId === 'default' ? bookId : `${bookId}::${sceneId}`;
}

function ensureBookMaps(
  map: Record<string, BookMapsData>,
  bookId: string,
): BookMapsData {
  if (!map[bookId] || map[bookId]!.scenes.length === 0) {
    map[bookId] = {
      activeSceneId: 'default',
      scenes: [{ ...DEFAULT_MAP_SCENE }],
      pinSceneMap: {},
    };
  }
  if (!map[bookId]!.pinSceneMap) {
    map[bookId]!.pinSceneMap = {};
  }
  return map[bookId]!;
}

interface MultiMapState {
  byBookId: Record<string, BookMapsData>;
  setActiveScene: (bookId: string, sceneId: string) => void;
  createScene: (
    bookId: string,
    name: string,
    folderId?: string | null,
  ) => MapSceneTab;
  renameScene: (bookId: string, sceneId: string, name: string) => void;
  deleteScene: (bookId: string, sceneId: string) => void;
  createFolder: (bookId: string, name: string) => MapFolder;
  renameFolder: (bookId: string, folderId: string, name: string) => void;
  deleteFolder: (bookId: string, folderId: string) => void;
  toggleFolderCollapsed: (bookId: string, folderId: string) => void;
  moveSceneToFolder: (
    bookId: string,
    sceneId: string,
    folderId: string | null,
  ) => void;
  assignPinToScene: (bookId: string, pinId: string, sceneId: string) => void;
  getActiveDrawingScopeKey: (bookId: string) => string;
  hydrateFromSqlite: () => Promise<void>;
}

export const useMultiMapStore = create<MultiMapState>()(
  immer((set, get) => ({
    byBookId: readKvSync<Record<string, BookMapsData>>(STORAGE_KEY, {}),

    setActiveScene: (bookId, sceneId) => {
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        if (entry.scenes.some((s) => s.id === sceneId)) {
          entry.activeSceneId = sceneId;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    createScene: (bookId, name, folderId = null) => {
      const created: MapSceneTab = {
        id: createId('mapscene'),
        name: name.trim() || '新场景地图',
        folderId,
        createdAt: Date.now(),
      };
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        entry.scenes.push(created);
        entry.activeSceneId = created.id;
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    renameScene: (bookId, sceneId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        const target = entry.scenes.find((s) => s.id === sceneId);
        if (target) target.name = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteScene: (bookId, sceneId) => {
      if (sceneId === 'default') return;
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        entry.scenes = entry.scenes.filter((s) => s.id !== sceneId);
        if (entry.activeSceneId === sceneId) {
          entry.activeSceneId = entry.scenes[0]?.id ?? 'default';
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    createFolder: (bookId, name) => {
      const created: MapFolder = {
        id: createId('mfolder'),
        name: name.trim() || '新建文件夹',
        collapsed: false,
        createdAt: Date.now(),
      };
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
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
        const entry = ensureBookMaps(draft.byBookId, bookId);
        const folder = entry.folders?.find((f) => f.id === folderId);
        if (folder) folder.name = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    deleteFolder: (bookId, folderId) => {
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        if (entry.folders) {
          entry.folders = entry.folders.filter((f) => f.id !== folderId);
        }
        for (const s of entry.scenes) {
          if (s.folderId === folderId) {
            s.folderId = null;
          }
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    toggleFolderCollapsed: (bookId, folderId) => {
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        const folder = entry.folders?.find((f) => f.id === folderId);
        if (folder) folder.collapsed = !folder.collapsed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    moveSceneToFolder: (bookId, sceneId, folderId) => {
      if (sceneId === 'default') return;
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        const target = entry.scenes.find((s) => s.id === sceneId);
        if (target) target.folderId = folderId;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    assignPinToScene: (bookId, pinId, sceneId) => {
      set((draft) => {
        const entry = ensureBookMaps(draft.byBookId, bookId);
        entry.pinSceneMap[pinId] = sceneId;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    getActiveDrawingScopeKey: (bookId) => {
      const sceneId = get().byBookId[bookId]?.activeSceneId ?? 'default';
      return makeDrawingScopeKey(bookId, sceneId);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, BookMapsData>>(STORAGE_KEY);
      if (fromDb) {
        set((draft) => {
          draft.byBookId = fromDb;
        });
      }
    },
  })),
);
