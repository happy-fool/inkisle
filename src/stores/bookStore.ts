import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { inkRepository } from '@/db/repository';
import { createSeedWorkspaceData } from '@/db/seedData';
import {
  paragraphsToTipTapDoc,
  remapWorkspaceIdsAsNewBook,
  type ParsedDocumentImport,
} from '@/features/export/importEngine';
import { createId, getDeviceId } from '@/lib/device';
import { countTipTapWords } from '@/lib/wordCount';
import { useBoardStageStore } from '@/stores/boardStageStore';
import { useSnapshotPolicyStore } from '@/stores/snapshotPolicyStore';
import type {
  BoardEdge,
  BoardNode,
  Book,
  BookSummary,
  BookWorkspaceData,
  Chapter,
  ChapterSnapshot,
  Entity,
  EntityKind,
  ForeshadowStatus,
  Foreshadowing,
  MapPin,
  MapRoute,
  SaveStatus,
  ThemeId,
  TrashItem,
  TrashItemKind,
  WorldMap,
} from '@/types/schema';

const chapterWrites = new Map<string, Promise<boolean>>();
const LAST_CHAPTER_KEY = 'inkisle_last_chapter_id';

const NEXT_FS_STATUS: Record<ForeshadowStatus, ForeshadowStatus> = {
  planted: 'hinted',
  hinted: 'resolved',
  resolved: 'planted',
};

interface CreateForeshadowInput {
  id?: string;
  title: string;
  excerpt: string;
  plantedChapterId: string | null;
  note?: string;
  linkedEntityIds?: string[];
}

interface UpdateForeshadowPatch {
  title?: string;
  excerpt?: string;
  status?: ForeshadowStatus;
  plantedChapterId?: string | null;
  resolvedChapterId?: string | null;
  note?: string;
  linkedEntityIds?: string[];
}

interface CreateEntityInput {
  kind: EntityKind;
  name: string;
  aliases?: string[];
  summary?: string;
  detailsMd?: string;
  tags?: string[];
}

interface UpdateEntityPatch {
  name?: string;
  aliases?: string[];
  summary?: string;
  detailsMd?: string;
  tags?: string[];
}

interface BookState {
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  externalRevision: number;
  booksList: BookSummary[];
  trashItems: TrashItem[];
  book: Book | null;
  chapters: Chapter[];
  chapterSnapshots: ChapterSnapshot[];
  activeChapterId: string | null;
  entities: Entity[];
  foreshadowings: Foreshadowing[];
  worldMap: WorldMap | null;
  mapPins: MapPin[];
  mapRoutes: MapRoute[];
  boardNodes: BoardNode[];
  boardEdges: BoardEdge[];

  hydrate: (requestedBookId?: string) => Promise<void>;
  refreshBooksList: () => Promise<void>;
  switchBook: (bookId: string) => Promise<void>;
  createBook: (input: {
    title: string;
    subtitle?: string;
    dailyWordGoal?: number;
  }) => Promise<Book | null>;
  updateBookMeta: (patch: {
    title: string;
    subtitle: string;
    dailyWordGoal: number;
  }) => Promise<void>;
  deleteBook: (bookId: string) => Promise<boolean>;
  setActiveChapter: (chapterId: string) => void;
  setTheme: (theme: ThemeId) => Promise<void>;
  updateChapterLocal: (
    chapterId: string,
    patch: {
      title?: string;
      volumeName?: string;
      summary?: string;
      contentJson?: Record<string, unknown>;
      wordCount?: number;
      primaryPinId?: string | null;
    },
  ) => void;
  persistChapter: (chapterId: string) => Promise<boolean>;
  createChapter: (volumeName?: string) => Promise<Chapter | null>;
  renameVolume: (oldVolumeName: string, newVolumeName: string) => Promise<void>;
  deleteChapter: (chapterId: string) => Promise<void>;
  reorderChapters: (orderedIds: string[]) => Promise<void>;
  replaceTextInChapters: (params: {
    findText: string;
    replaceText: string;
    chapterId?: string;
    caseSensitive?: boolean;
  }) => Promise<{ replacements: number; affectedChapters: number }>;
  appendTextToChapter: (chapterId: string, text: string) => Promise<boolean>;

  createForeshadowing: (
    input: CreateForeshadowInput,
  ) => Promise<Foreshadowing | null>;
  updateForeshadowing: (
    id: string,
    patch: UpdateForeshadowPatch,
  ) => Promise<Foreshadowing | null>;
  cycleForeshadowingStatus: (
    id: string,
    explicitStatus?: ForeshadowStatus,
  ) => Promise<Foreshadowing | null>;
  deleteForeshadowing: (id: string) => Promise<void>;

  createEntity: (input: CreateEntityInput) => Promise<Entity | null>;
  updateEntity: (
    id: string,
    patch: UpdateEntityPatch,
  ) => Promise<Entity | null>;
  deleteEntity: (id: string) => Promise<void>;

  ensureBoardNodesForRecords: () => Promise<void>;
  updateBoardNodePositionsLocal: (
    updates: Array<{ id: string; x: number; y: number }>,
  ) => void;
  persistBoardNodes: (nodeIds: string[]) => Promise<void>;
  createBoardEdge: (input: {
    sourceNodeId: string;
    targetNodeId: string;
    label?: string;
    lineStyle?: 'solid' | 'dashed';
  }) => Promise<BoardEdge | null>;
  updateBoardEdge: (
    edgeId: string,
    patch: { label?: string; lineStyle?: 'solid' | 'dashed' },
  ) => Promise<BoardEdge | null>;
  deleteBoardEdge: (edgeId: string) => Promise<void>;

  updateWorldMapBg: (bgImagePath: string | null) => Promise<void>;
  createMapPin: (input: {
    label: string;
    x: number;
    y: number;
    entityId?: string | null;
    pinType?: 'city' | 'landmark' | 'region';
    description?: string;
    bindChapterId?: string | null;
  }) => Promise<MapPin | null>;
  updateMapPinLocal: (
    pinId: string,
    patch: {
      label?: string;
      x?: number;
      y?: number;
      entityId?: string | null;
      pinType?: 'city' | 'landmark' | 'region';
      description?: string;
    },
  ) => void;
  persistMapPin: (pinId: string) => Promise<void>;
  deleteMapPin: (pinId: string) => Promise<void>;
  createMapRoute: (input: {
    fromPinId: string;
    toPinId: string;
    chapterId: string | null;
    travelNote: string;
    style?: 'solid' | 'dashed';
  }) => Promise<MapRoute | null>;
  updateMapRoute: (
    routeId: string,
    patch: {
      fromPinId?: string;
      toPinId?: string;
      chapterId?: string | null;
      travelNote?: string;
      style?: 'solid' | 'dashed';
    },
  ) => Promise<MapRoute | null>;
  deleteMapRoute: (routeId: string) => Promise<void>;

  exportWorkspaceSnapshot: () => BookWorkspaceData | null;
  importWorkspaceBackup: (data: BookWorkspaceData) => Promise<void>;
  importWorkspaceAsNewBook: (data: BookWorkspaceData) => Promise<Book>;
  importParsedDocument: (
    doc: ParsedDocumentImport,
    mode: 'new_book' | 'append_chapters',
  ) => Promise<{ bookTitle: string; chaptersCount: number }>;
  resetDemoWorkspace: () => Promise<void>;
  createManualSnapshot: (chapterId: string) => Promise<ChapterSnapshot | null>;
  createAutoSnapshotIfNeeded: (
    chapterId: string,
    options?: { ignoreInterval?: boolean },
  ) => Promise<ChapterSnapshot | null>;
  restoreChapterSnapshot: (snapshotId: string) => Promise<boolean>;
  mergeIncomingSyncWorkspace: (
    incoming: BookWorkspaceData,
    lastSyncAt: number,
  ) => Promise<{
    changed: boolean;
    conflictsCreated: number;
    addedBookTitles: string[];
    updatedBookTitles: string[];
  }>;
  mergeIncomingSyncBooks: (
    incomingBooks: BookWorkspaceData[],
    lastSyncAt: number,
  ) => Promise<{
    changed: boolean;
    conflictsCreated: number;
    addedBookTitles: string[];
    updatedBookTitles: string[];
  }>;

  refreshTrash: () => Promise<void>;
  restoreTrashItem: (kind: TrashItemKind, id: string) => Promise<void>;
  purgeTrashItem: (kind: TrashItemKind, id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;

  setSaveStatus: (status: SaveStatus) => void;
}

export const useBookStore = create<BookState>()(
  immer((set, get) => ({
    isHydrated: false,
    isLoading: false,
    loadError: null,
    saveStatus: 'saved',
    lastSavedAt: null,
    externalRevision: 0,
    booksList: [],
    trashItems: [],
    book: null,
    chapters: [],
    chapterSnapshots: [],
    activeChapterId: null,
    entities: [],
    foreshadowings: [],
    worldMap: null,
    mapPins: [],
    mapRoutes: [],
    boardNodes: [],
    boardEdges: [],

    hydrate: async (requestedBookId) => {
      if (get().isLoading) return;
      set((state) => {
        state.isLoading = true;
        state.loadError = null;
      });

      try {
        const data = await inkRepository.loadOrSeedWorkspace(requestedBookId);
        const booksList = await inkRepository.listBooks();
        const repoTrashItems = await inkRepository.listTrashItems(data.book.id);
        const stageTrashItems = useBoardStageStore
          .getState()
          .listDeletedStages(data.book.id);
        const trashItems = [...repoTrashItems, ...stageTrashItems].sort(
          (a, b) => b.deletedAt - a.deletedAt,
        );
        const sortedChapters = [...data.chapters].sort(
          (a, b) => a.orderIndex - b.orderIndex,
        );

        const rememberedId =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(LAST_CHAPTER_KEY)
            : null;
        const validRemembered = sortedChapters.find(
          (ch) => ch.id === rememberedId,
        );
        const initialChapterId =
          validRemembered?.id ?? sortedChapters[0]?.id ?? null;

        set((state) => {
          state.booksList = booksList;
          state.trashItems = trashItems;
          state.book = data.book;
          state.chapters = sortedChapters;
          state.chapterSnapshots = data.chapterSnapshots ?? [];
          state.activeChapterId = initialChapterId;
          state.entities = data.entities;
          state.foreshadowings = data.foreshadowings;
          state.worldMap = data.worldMap;
          state.mapPins = data.mapPins;
          state.mapRoutes = data.mapRoutes;
          state.boardNodes = data.boardNodes;
          state.boardEdges = data.boardEdges;
          state.externalRevision += 1;
          state.isHydrated = true;
          state.isLoading = false;
          state.saveStatus = 'saved';
          state.lastSavedAt = Date.now();
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '加载本地数据库失败';
        set((state) => {
          state.isLoading = false;
          state.loadError = message;
        });
      }
    },

    refreshBooksList: async () => {
      try {
        const booksList = await inkRepository.listBooks();
        set((state) => {
          state.booksList = booksList;
        });
      } catch {
        // 忽略刷新异常
      }
    },

    switchBook: async (bookId) => {
      if (get().book?.id === bookId) return;
      await get().hydrate(bookId);
    },

    createBook: async (input) => {
      const title = input.title.trim();
      if (!title) return null;
      const now = Date.now();
      const deviceId = getDeviceId();
      const bookId = createId('book');
      const mapId = createId('map');
      const chId = createId('ch');
      const currentTheme = get().book?.theme ?? 'paper';

      const newWorkspace: BookWorkspaceData = {
        book: {
          id: bookId,
          title,
          subtitle: input.subtitle?.trim() ?? '',
          dailyWordGoal: input.dailyWordGoal ?? 2000,
          theme: currentTheme,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        },
        chapters: [
          {
            id: chId,
            bookId,
            volumeName: '第一卷',
            title: '第一章 序幕',
            summary: '',
            contentJson: {
              type: 'doc',
              content: [{ type: 'paragraph' }],
            },
            wordCount: 0,
            orderIndex: 0,
            primaryPinId: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          },
        ],
        chapterSnapshots: [],
        entities: [],
        foreshadowings: [],
        worldMap: {
          id: mapId,
          bookId,
          name: `${title} · 世界地图`,
          bgImagePath: null,
          width: 1200,
          height: 720,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        },
        mapPins: [],
        mapRoutes: [],
        boardNodes: [],
        boardEdges: [],
      };

      await inkRepository.createBookWorkspace(newWorkspace);
      await get().hydrate(bookId);
      return newWorkspace.book;
    },

    updateBookMeta: async (patch) => {
      const book = get().book;
      if (!book) return;
      const now = Date.now();
      const deviceId = getDeviceId();
      const nextTitle = patch.title.trim() || book.title;
      const nextSubtitle = patch.subtitle.trim();
      const nextGoal = Math.max(200, Math.min(50000, patch.dailyWordGoal));

      set((state) => {
        if (state.book) {
          state.book.title = nextTitle;
          state.book.subtitle = nextSubtitle;
          state.book.dailyWordGoal = nextGoal;
          state.book.updatedAt = now;
          state.book.deviceId = deviceId;
        }
        state.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateBookMeta(
          book.id,
          { title: nextTitle, subtitle: nextSubtitle, dailyWordGoal: nextGoal },
          now,
          deviceId,
        );
        await get().refreshBooksList();
        set((state) => {
          state.saveStatus = 'saved';
          state.lastSavedAt = Date.now();
        });
      } catch {
        set((state) => {
          state.saveStatus = 'error';
        });
      }
    },

    deleteBook: async (bookId) => {
      const list = get().booksList;
      if (list.length <= 1) return false;
      const now = Date.now();
      const deviceId = getDeviceId();
      await inkRepository.softDeleteBook(bookId, now, deviceId);
      const remaining = list.filter((b) => b.id !== bookId);
      if (get().book?.id === bookId && remaining[0]) {
        await get().hydrate(remaining[0].id);
      } else {
        await get().refreshBooksList();
        await get().refreshTrash();
      }
      return true;
    },

    setActiveChapter: (chapterId) => {
      set((state) => {
        state.activeChapterId = chapterId;
      });
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CHAPTER_KEY, chapterId);
      }
    },

    setTheme: async (theme) => {
      const book = get().book;
      if (!book) return;
      const now = Date.now();
      const deviceId = getDeviceId();

      set((state) => {
        if (state.book) {
          state.book.theme = theme;
          state.book.updatedAt = now;
          state.book.deviceId = deviceId;
        }
        state.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateBookTheme(book.id, theme, now, deviceId);
        set((state) => {
          state.saveStatus = 'saved';
          state.lastSavedAt = Date.now();
        });
      } catch {
        set((state) => {
          state.saveStatus = 'error';
        });
      }
    },

    updateChapterLocal: (chapterId, patch) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      set((state) => {
        const chapter = state.chapters.find((c) => c.id === chapterId);
        if (!chapter) return;

        if (patch.title !== undefined) {
          chapter.title = patch.title;
        }
        if (patch.volumeName !== undefined) {
          chapter.volumeName = patch.volumeName;
        }
        if (patch.summary !== undefined) {
          chapter.summary = patch.summary;
        }
        if (patch.primaryPinId !== undefined) {
          chapter.primaryPinId = patch.primaryPinId;
        }
        if (patch.contentJson !== undefined) {
          chapter.contentJson = patch.contentJson;
          chapter.wordCount =
            patch.wordCount !== undefined
              ? patch.wordCount
              : countTipTapWords(patch.contentJson);
        } else if (patch.wordCount !== undefined) {
          chapter.wordCount = patch.wordCount;
        }

        chapter.updatedAt = now;
        chapter.deviceId = deviceId;
        state.saveStatus = 'dirty';
      });
    },

    persistChapter: async (chapterId) => {
      const chapter = get().chapters.find((c) => c.id === chapterId);
      if (!chapter) return false;
      // 同一章按提交顺序写入，旧请求完成时不覆盖新版本的待保存状态。
      const previous = chapterWrites.get(chapterId);
      const operation = (async () => {
        if (previous) await previous;
        try {
          await inkRepository.saveChapter(chapter);
          const current = get().chapters.find((c) => c.id === chapterId) === chapter;
          set((state) => {
            if (current) state.saveStatus = 'saved';
            state.lastSavedAt = Date.now();
          });
          return true;
        } catch {
          set((state) => { state.saveStatus = 'error'; });
          return false;
        }
      })();
      chapterWrites.set(chapterId, operation);
      try {
        return await operation;
      } finally {
        if (chapterWrites.get(chapterId) === operation) chapterWrites.delete(chapterId);
      }
    },

    createChapter: async (volumeName) => {
      const state = get();
      if (!state.book) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const nextIndex =
        state.chapters.length > 0
          ? Math.max(...state.chapters.map((c) => c.orderIndex)) + 1
          : 0;
      const chapterNumber = state.chapters.length + 1;
      const resolvedVolume =
        volumeName?.trim() ||
        state.chapters[state.chapters.length - 1]?.volumeName ||
        `卷一 · ${state.book.title}`;
      const newChapter: Chapter = {
        id: createId('ch'),
        bookId: state.book.id,
        volumeName: resolvedVolume,
        title: `第${chapterNumber}章 未命名章节`,
        summary: '',
        contentJson: {
          type: 'doc',
          content: [{ type: 'paragraph' }],
        },
        wordCount: 0,
        orderIndex: nextIndex,
        primaryPinId: state.mapPins[0]?.id ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.chapters.push(newChapter);
        draft.activeChapterId = newChapter.id;
        draft.saveStatus = 'saving';
      });

      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CHAPTER_KEY, newChapter.id);
      }

      try {
        await inkRepository.createChapter(newChapter);
        await get().refreshBooksList();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return newChapter;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    renameVolume: async (oldVolumeName, newVolumeName) => {
      const book = get().book;
      const trimmed = newVolumeName.trim();
      if (!book || !trimmed || trimmed === oldVolumeName) return;

      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        for (const ch of draft.chapters) {
          if (ch.volumeName === oldVolumeName) {
            ch.volumeName = trimmed;
            ch.updatedAt = now;
            ch.deviceId = deviceId;
          }
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.renameVolume(
          book.id,
          oldVolumeName,
          trimmed,
          now,
          deviceId,
        );
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    replaceTextInChapters: async ({
      findText,
      replaceText,
      chapterId,
      caseSensitive = false,
    }) => {
      if (!findText) return { replacements: 0, affectedChapters: 0 };

      const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
      const now = Date.now();
      const deviceId = getDeviceId();

      let totalReplacements = 0;
      const touchedIds: string[] = [];

      const replaceInNode = (
        node: Record<string, unknown>,
      ): { next: Record<string, unknown>; count: number } => {
        let count = 0;
        const clone: Record<string, unknown> = { ...node };

        if (typeof clone.text === 'string') {
          const matches = clone.text.match(regex);
          if (matches && matches.length > 0) {
            count += matches.length;
            clone.text = clone.text.replace(regex, replaceText);
          }
        }

        if (Array.isArray(clone.content)) {
          clone.content = clone.content.map((child) => {
            if (child && typeof child === 'object') {
              const res = replaceInNode(child as Record<string, unknown>);
              count += res.count;
              return res.next;
            }
            return child;
          });
        }

        return { next: clone, count };
      };

      const targets = chapterId
        ? get().chapters.filter((c) => c.id === chapterId)
        : get().chapters;

      const updatedMap = new Map<
        string,
        { contentJson: Record<string, unknown>; wordCount: number }
      >();

      for (const ch of targets) {
        const res = replaceInNode(ch.contentJson);
        if (res.count > 0) {
          totalReplacements += res.count;
          touchedIds.push(ch.id);
          updatedMap.set(ch.id, {
            contentJson: res.next,
            wordCount: countTipTapWords(res.next),
          });
        }
      }

      if (touchedIds.length === 0) {
        return { replacements: 0, affectedChapters: 0 };
      }

      set((draft) => {
        for (const ch of draft.chapters) {
          const patch = updatedMap.get(ch.id);
          if (patch) {
            ch.contentJson = patch.contentJson;
            ch.wordCount = patch.wordCount;
            ch.updatedAt = now;
            ch.deviceId = deviceId;
          }
        }
        draft.externalRevision += 1;
        draft.saveStatus = 'saving';
      });

      for (const id of touchedIds) {
        await get().persistChapter(id);
      }

      return {
        replacements: totalReplacements,
        affectedChapters: touchedIds.length,
      };
    },

    appendTextToChapter: async (chapterId, text) => {
      const cleaned = text.trim();
      if (!cleaned) return false;
      const target = get().chapters.find((c) => c.id === chapterId);
      if (!target) return false;

      const lines = cleaned
        .split(/\r?\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (lines.length === 0) return false;

      const existingNodes = Array.isArray(target.contentJson.content)
        ? [...(target.contentJson.content as Array<Record<string, unknown>>)]
        : [];

      const appendedNodes: Array<Record<string, unknown>> = lines.map(
        (line) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: line }],
        }),
      );

      const nextDoc: Record<string, unknown> = {
        type: 'doc',
        content: [...existingNodes, ...appendedNodes],
      };
      const nextWords = countTipTapWords(nextDoc);
      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        const ch = draft.chapters.find((c) => c.id === chapterId);
        if (!ch) return;
        ch.contentJson = nextDoc;
        ch.wordCount = nextWords;
        ch.updatedAt = now;
        ch.deviceId = deviceId;
        draft.externalRevision += 1;
        draft.saveStatus = 'saving';
      });

      await get().persistChapter(chapterId);
      return true;
    },

    deleteChapter: async (chapterId) => {
      const chapters = get().chapters;
      if (chapters.length <= 1) return;

      const now = Date.now();
      const deviceId = getDeviceId();
      const remaining = chapters.filter((c) => c.id !== chapterId);
      const nextActiveId =
        get().activeChapterId === chapterId
          ? remaining[0]?.id ?? null
          : get().activeChapterId;

      set((draft) => {
        draft.chapters = remaining;
        draft.activeChapterId = nextActiveId;
        draft.saveStatus = 'saving';
      });

      if (nextActiveId && typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CHAPTER_KEY, nextActiveId);
      }

      try {
        await inkRepository.softDeleteChapter(chapterId, now, deviceId);
        void get().refreshTrash();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    reorderChapters: async (orderedIds) => {
      const now = Date.now();
      const deviceId = getDeviceId();
      const currentMap = new Map(get().chapters.map((c) => [c.id, c]));

      const reordered: Chapter[] = [];
      const updates: Array<{
        id: string;
        orderIndex: number;
        updatedAt: number;
        deviceId: string;
      }> = [];

      orderedIds.forEach((id, index) => {
        const ch = currentMap.get(id);
        if (!ch) return;
        reordered.push({
          ...ch,
          orderIndex: index,
          updatedAt: now,
          deviceId,
        });
        updates.push({
          id,
          orderIndex: index,
          updatedAt: now,
          deviceId,
        });
      });

      if (reordered.length !== get().chapters.length) return;

      set((draft) => {
        draft.chapters = reordered;
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.reorderChapters(updates);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    createForeshadowing: async (input) => {
      const book = get().book;
      if (!book) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const created: Foreshadowing = {
        id: input.id ?? createId('fs'),
        bookId: book.id,
        title: input.title.trim() || input.excerpt.trim().slice(0, 18),
        excerpt: input.excerpt.trim(),
        status: 'planted',
        plantedChapterId: input.plantedChapterId,
        resolvedChapterId: null,
        linkedEntityIds: input.linkedEntityIds ?? [],
        note: input.note?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.foreshadowings.unshift(created);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.createForeshadowing(created);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        void get().ensureBoardNodesForRecords();
        return created;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    updateForeshadowing: async (id, patch) => {
      const existing = get().foreshadowings.find((f) => f.id === id);
      if (!existing) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const updated: Foreshadowing = {
        ...existing,
        title: patch.title !== undefined ? patch.title : existing.title,
        excerpt: patch.excerpt !== undefined ? patch.excerpt : existing.excerpt,
        status: patch.status !== undefined ? patch.status : existing.status,
        plantedChapterId:
          patch.plantedChapterId !== undefined
            ? patch.plantedChapterId
            : existing.plantedChapterId,
        resolvedChapterId:
          patch.resolvedChapterId !== undefined
            ? patch.resolvedChapterId
            : existing.resolvedChapterId,
        linkedEntityIds:
          patch.linkedEntityIds !== undefined
            ? patch.linkedEntityIds
            : existing.linkedEntityIds,
        note: patch.note !== undefined ? patch.note : existing.note,
        updatedAt: now,
        deviceId,
      };

      set((draft) => {
        const idx = draft.foreshadowings.findIndex((f) => f.id === id);
        if (idx >= 0) {
          draft.foreshadowings[idx] = updated;
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateForeshadowing(updated);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return updated;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    cycleForeshadowingStatus: async (id, explicitStatus) => {
      const existing = get().foreshadowings.find((f) => f.id === id);
      if (!existing) return null;

      const nextStatus = explicitStatus ?? NEXT_FS_STATUS[existing.status];
      const activeChapterId = get().activeChapterId;
      const nextResolvedChapterId =
        nextStatus === 'resolved'
          ? existing.resolvedChapterId ?? activeChapterId ?? existing.plantedChapterId
          : null;

      return get().updateForeshadowing(id, {
        status: nextStatus,
        resolvedChapterId: nextResolvedChapterId,
      });
    },

    deleteForeshadowing: async (id) => {
      const now = Date.now();
      const deviceId = getDeviceId();
      const linkedNode = get().boardNodes.find(
        (n) => n.refType === 'foreshadowing' && n.refId === id,
      );

      set((draft) => {
        draft.foreshadowings = draft.foreshadowings.filter((f) => f.id !== id);
        if (linkedNode) {
          draft.boardNodes = draft.boardNodes.filter(
            (n) => n.id !== linkedNode.id,
          );
          draft.boardEdges = draft.boardEdges.filter(
            (e) =>
              e.sourceNodeId !== linkedNode.id &&
              e.targetNodeId !== linkedNode.id,
          );
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.softDeleteForeshadowing(id, now, deviceId);
        if (linkedNode) {
          await inkRepository.softDeleteBoardNode(linkedNode.id, now, deviceId);
        }
        void get().refreshTrash();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    createEntity: async (input) => {
      const book = get().book;
      if (!book) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const created: Entity = {
        id: createId(`ent_${input.kind.slice(0, 4)}`),
        bookId: book.id,
        kind: input.kind,
        name: input.name.trim(),
        aliases: input.aliases ?? [],
        summary: input.summary?.trim() ?? '',
        detailsMd: input.detailsMd?.trim() ?? '',
        tags: input.tags ?? [],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.entities.push(created);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.createEntity(created);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        void get().ensureBoardNodesForRecords();
        return created;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    updateEntity: async (id, patch) => {
      const existing = get().entities.find((e) => e.id === id);
      if (!existing) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const updated: Entity = {
        ...existing,
        name: patch.name !== undefined ? patch.name : existing.name,
        aliases: patch.aliases !== undefined ? patch.aliases : existing.aliases,
        summary: patch.summary !== undefined ? patch.summary : existing.summary,
        detailsMd:
          patch.detailsMd !== undefined ? patch.detailsMd : existing.detailsMd,
        tags: patch.tags !== undefined ? patch.tags : existing.tags,
        updatedAt: now,
        deviceId,
      };

      set((draft) => {
        const idx = draft.entities.findIndex((e) => e.id === id);
        if (idx >= 0) {
          draft.entities[idx] = updated;
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateEntity(updated);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return updated;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    deleteEntity: async (id) => {
      const now = Date.now();
      const deviceId = getDeviceId();
      const linkedNode = get().boardNodes.find(
        (n) => n.refType === 'entity' && n.refId === id,
      );

      set((draft) => {
        draft.entities = draft.entities.filter((e) => e.id !== id);
        if (linkedNode) {
          draft.boardNodes = draft.boardNodes.filter(
            (n) => n.id !== linkedNode.id,
          );
          draft.boardEdges = draft.boardEdges.filter(
            (e) =>
              e.sourceNodeId !== linkedNode.id &&
              e.targetNodeId !== linkedNode.id,
          );
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.softDeleteEntity(id, now, deviceId);
        if (linkedNode) {
          await inkRepository.softDeleteBoardNode(linkedNode.id, now, deviceId);
        }
        void get().refreshTrash();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    ensureBoardNodesForRecords: async () => {
      const state = get();
      if (!state.book) return;

      const existingKeys = new Set(
        state.boardNodes.map((n) => `${n.refType}:${n.refId}`),
      );

      const columnX: Record<'character' | 'lore' | 'foreshadowing' | 'location', number> = {
        character: 60,
        lore: 380,
        foreshadowing: 700,
        location: 1030,
      };

      const colCounts: Record<'character' | 'lore' | 'foreshadowing' | 'location', number> = {
        character: 0,
        lore: 0,
        foreshadowing: 0,
        location: 0,
      };

      const entityKindMap = new Map(state.entities.map((e) => [e.id, e.kind]));
      for (const n of state.boardNodes) {
        if (n.refType === 'foreshadowing') {
          colCounts.foreshadowing += 1;
        } else if (n.refType === 'entity') {
          const kind = entityKindMap.get(n.refId);
          if (kind) {
            colCounts[kind] += 1;
          }
        }
      }

      const now = Date.now();
      const deviceId = getDeviceId();
      const newNodes: BoardNode[] = [];

      for (const ent of state.entities) {
        const key = `entity:${ent.id}`;
        if (existingKeys.has(key)) continue;
        const row = colCounts[ent.kind];
        colCounts[ent.kind] += 1;
        newNodes.push({
          id: createId('bn'),
          bookId: state.book.id,
          refType: 'entity',
          refId: ent.id,
          x: columnX[ent.kind],
          y: 90 + row * 200,
          collapsed: false,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        });
      }

      for (const fs of state.foreshadowings) {
        const key = `foreshadowing:${fs.id}`;
        if (existingKeys.has(key)) continue;
        const row = colCounts.foreshadowing;
        colCounts.foreshadowing += 1;
        newNodes.push({
          id: createId('bn'),
          bookId: state.book.id,
          refType: 'foreshadowing',
          refId: fs.id,
          x: columnX.foreshadowing,
          y: 70 + row * 200,
          collapsed: false,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        });
      }

      if (newNodes.length === 0) return;

      set((draft) => {
        draft.boardNodes.push(...newNodes);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.upsertBoardNodes(newNodes);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    updateBoardNodePositionsLocal: (updates) => {
      if (updates.length === 0) return;
      const now = Date.now();
      const deviceId = getDeviceId();
      const patchMap = new Map(updates.map((u) => [u.id, u]));

      set((draft) => {
        for (const node of draft.boardNodes) {
          const patch = patchMap.get(node.id);
          if (patch) {
            node.x = Math.round(patch.x);
            node.y = Math.round(patch.y);
            node.updatedAt = now;
            node.deviceId = deviceId;
          }
        }
        draft.saveStatus = 'saving';
      });
    },

    persistBoardNodes: async (nodeIds) => {
      if (nodeIds.length === 0) return;
      const idSet = new Set(nodeIds);
      const targets = get().boardNodes.filter((n) => idSet.has(n.id));
      if (targets.length === 0) return;

      try {
        await inkRepository.upsertBoardNodes(targets);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    createBoardEdge: async (input) => {
      const state = get();
      if (!state.book) return null;
      if (input.sourceNodeId === input.targetNodeId) return null;

      const duplicate = state.boardEdges.find(
        (e) =>
          e.sourceNodeId === input.sourceNodeId &&
          e.targetNodeId === input.targetNodeId,
      );
      if (duplicate) return duplicate;

      const now = Date.now();
      const deviceId = getDeviceId();
      const edge: BoardEdge = {
        id: createId('be'),
        bookId: state.book.id,
        sourceNodeId: input.sourceNodeId,
        targetNodeId: input.targetNodeId,
        label: input.label?.trim() ?? '',
        lineStyle: input.lineStyle ?? 'solid',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.boardEdges.push(edge);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.createBoardEdge(edge);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return edge;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    updateBoardEdge: async (edgeId, patch) => {
      const existing = get().boardEdges.find((e) => e.id === edgeId);
      if (!existing) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const updated: BoardEdge = {
        ...existing,
        label: patch.label !== undefined ? patch.label.trim() : existing.label,
        lineStyle:
          patch.lineStyle !== undefined ? patch.lineStyle : existing.lineStyle,
        updatedAt: now,
        deviceId,
      };

      set((draft) => {
        const idx = draft.boardEdges.findIndex((e) => e.id === edgeId);
        if (idx >= 0) {
          draft.boardEdges[idx] = updated;
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateBoardEdge(updated);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return updated;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    deleteBoardEdge: async (edgeId) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        draft.boardEdges = draft.boardEdges.filter((e) => e.id !== edgeId);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.softDeleteBoardEdge(edgeId, now, deviceId);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    updateWorldMapBg: async (bgImagePath) => {
      const state = get();
      if (!state.book) return;

      const now = Date.now();
      const deviceId = getDeviceId();
      const nextMap: WorldMap = state.worldMap
        ? {
            ...state.worldMap,
            bgImagePath,
            updatedAt: now,
            deviceId,
          }
        : {
            id: createId('map'),
            bookId: state.book.id,
            name: '主世界地图',
            bgImagePath,
            width: 1200,
            height: 720,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          };

      set((draft) => {
        draft.worldMap = nextMap;
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateWorldMap(nextMap);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    createMapPin: async (input) => {
      const state = get();
      if (!state.book) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      let mapId = state.worldMap?.id;
      if (!mapId) {
        const createdMap: WorldMap = {
          id: createId('map'),
          bookId: state.book.id,
          name: '主世界地图',
          bgImagePath: null,
          width: 1200,
          height: 720,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        };
        set((draft) => {
          draft.worldMap = createdMap;
        });
        await inkRepository.updateWorldMap(createdMap);
        mapId = createdMap.id;
      }

      const pin: MapPin = {
        id: createId('pin'),
        mapId,
        entityId: input.entityId ?? null,
        label: input.label.trim(),
        x: Math.round(input.x),
        y: Math.round(input.y),
        pinType: input.pinType ?? 'city',
        description: input.description?.trim() ?? '',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.mapPins.push(pin);
        if (input.bindChapterId) {
          const ch = draft.chapters.find((c) => c.id === input.bindChapterId);
          if (ch) {
            ch.primaryPinId = pin.id;
            ch.updatedAt = now;
            ch.deviceId = deviceId;
          }
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.createMapPin(pin);
        if (input.bindChapterId) {
          await get().persistChapter(input.bindChapterId);
        }
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return pin;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    updateMapPinLocal: (pinId, patch) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        const pin = draft.mapPins.find((p) => p.id === pinId);
        if (!pin) return;
        if (patch.label !== undefined) pin.label = patch.label;
        if (patch.x !== undefined) pin.x = Math.round(patch.x);
        if (patch.y !== undefined) pin.y = Math.round(patch.y);
        if (patch.entityId !== undefined) pin.entityId = patch.entityId;
        if (patch.pinType !== undefined) pin.pinType = patch.pinType;
        if (patch.description !== undefined) pin.description = patch.description;
        pin.updatedAt = now;
        pin.deviceId = deviceId;
        draft.saveStatus = 'saving';
      });
    },

    persistMapPin: async (pinId) => {
      const pin = get().mapPins.find((p) => p.id === pinId);
      if (!pin) return;
      try {
        await inkRepository.updateMapPin(pin);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    deleteMapPin: async (pinId) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        draft.mapPins = draft.mapPins.filter((p) => p.id !== pinId);
        draft.mapRoutes = draft.mapRoutes.filter(
          (r) => r.fromPinId !== pinId && r.toPinId !== pinId,
        );
        for (const ch of draft.chapters) {
          if (ch.primaryPinId === pinId) {
            ch.primaryPinId = null;
            ch.updatedAt = now;
            ch.deviceId = deviceId;
          }
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.softDeleteMapPin(pinId, now, deviceId);
        void get().refreshTrash();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    createMapRoute: async (input) => {
      const worldMap = get().worldMap;
      if (!worldMap || input.fromPinId === input.toPinId) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const route: MapRoute = {
        id: createId('route'),
        mapId: worldMap.id,
        fromPinId: input.fromPinId,
        toPinId: input.toPinId,
        chapterId: input.chapterId,
        travelNote: input.travelNote.trim(),
        style: input.style ?? 'solid',
        updatedAt: now,
        deletedAt: null,
        deviceId,
      };

      set((draft) => {
        draft.mapRoutes.push(route);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.createMapRoute(route);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return route;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    updateMapRoute: async (routeId, patch) => {
      const existing = get().mapRoutes.find((r) => r.id === routeId);
      if (!existing) return null;

      const now = Date.now();
      const deviceId = getDeviceId();
      const updated: MapRoute = {
        ...existing,
        fromPinId: patch.fromPinId ?? existing.fromPinId,
        toPinId: patch.toPinId ?? existing.toPinId,
        chapterId:
          patch.chapterId !== undefined ? patch.chapterId : existing.chapterId,
        travelNote:
          patch.travelNote !== undefined
            ? patch.travelNote.trim()
            : existing.travelNote,
        style: patch.style ?? existing.style,
        updatedAt: now,
        deviceId,
      };

      set((draft) => {
        const idx = draft.mapRoutes.findIndex((r) => r.id === routeId);
        if (idx >= 0) {
          draft.mapRoutes[idx] = updated;
        }
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.updateMapRoute(updated);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
        return updated;
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
        return null;
      }
    },

    deleteMapRoute: async (routeId) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      set((draft) => {
        draft.mapRoutes = draft.mapRoutes.filter((r) => r.id !== routeId);
        draft.saveStatus = 'saving';
      });

      try {
        await inkRepository.softDeleteMapRoute(routeId, now, deviceId);
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    exportWorkspaceSnapshot: () => {
      const state = get();
      if (!state.book) return null;
      return {
        book: state.book,
        chapters: state.chapters,
        chapterSnapshots: state.chapterSnapshots,
        entities: state.entities,
        foreshadowings: state.foreshadowings,
        worldMap: state.worldMap,
        mapPins: state.mapPins,
        mapRoutes: state.mapRoutes,
        boardNodes: state.boardNodes,
        boardEdges: state.boardEdges,
      };
    },

    importWorkspaceBackup: async (data) => {
      const sortedChapters = [...data.chapters].sort(
        (a, b) => a.orderIndex - b.orderIndex,
      );
      const normalized: BookWorkspaceData = {
        ...data,
        chapters: sortedChapters,
        chapterSnapshots: data.chapterSnapshots ?? [],
      };

      set((draft) => {
        draft.book = normalized.book;
        draft.chapters = sortedChapters;
        draft.chapterSnapshots = normalized.chapterSnapshots ?? [];
        draft.activeChapterId = sortedChapters[0]?.id ?? null;
        draft.entities = normalized.entities;
        draft.foreshadowings = normalized.foreshadowings;
        draft.worldMap = normalized.worldMap;
        draft.mapPins = normalized.mapPins;
        draft.mapRoutes = normalized.mapRoutes;
        draft.boardNodes = normalized.boardNodes;
        draft.boardEdges = normalized.boardEdges;
        draft.externalRevision += 1;
        draft.saveStatus = 'saving';
      });

      if (sortedChapters[0] && typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CHAPTER_KEY, sortedChapters[0].id);
      }

      try {
        await inkRepository.replaceFullWorkspace(normalized);
        await get().refreshBooksList();
        await get().refreshTrash();
        set((draft) => {
          draft.saveStatus = 'saved';
          draft.lastSavedAt = Date.now();
        });
      } catch {
        set((draft) => {
          draft.saveStatus = 'error';
        });
      }
    },

    importWorkspaceAsNewBook: async (data) => {
      const remapped = remapWorkspaceIdsAsNewBook(data, getDeviceId());
      await inkRepository.createBookWorkspace(remapped);
      await get().hydrate(remapped.book.id);
      return remapped.book;
    },

    importParsedDocument: async (doc, mode) => {
      const now = Date.now();
      const deviceId = getDeviceId();

      if (mode === 'new_book') {
        const bookId = createId('book');
        const mapId = createId('map');
        const currentTheme = get().book?.theme ?? 'paper';

        const createdChapters: Chapter[] = doc.chapters.map((ch, idx) => {
          const contentJson = paragraphsToTipTapDoc(ch.paragraphs);
          return {
            id: createId('ch'),
            bookId,
            volumeName: ch.volumeName || '第一卷',
            title: ch.title,
            summary: ch.summary,
            contentJson,
            wordCount: countTipTapWords(contentJson),
            orderIndex: idx,
            primaryPinId: null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          };
        });

        const chapterByTitle = new Map(
          createdChapters.map((c) => [c.title, c.id]),
        );
        const createdForeshadowings: Foreshadowing[] = doc.foreshadowings.map(
          (fs) => ({
            id: createId('fs'),
            bookId,
            title: fs.title,
            excerpt: fs.excerpt,
            status: fs.status,
            plantedChapterId: fs.plantedChapterTitle
              ? chapterByTitle.get(fs.plantedChapterTitle) ??
                createdChapters[0]?.id ??
                null
              : createdChapters[0]?.id ?? null,
            resolvedChapterId: null,
            linkedEntityIds: [],
            note: fs.note,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          }),
        );

        const newWorkspace: BookWorkspaceData = {
          book: {
            id: bookId,
            title: doc.bookTitle || '导入作品',
            subtitle: doc.subtitle || '',
            dailyWordGoal: 2000,
            theme: currentTheme,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          },
          chapters: createdChapters,
          chapterSnapshots: [],
          entities: [],
          foreshadowings: createdForeshadowings,
          worldMap: {
            id: mapId,
            bookId,
            name: `${doc.bookTitle || '导入作品'} · 世界地图`,
            bgImagePath: null,
            width: 1200,
            height: 720,
            updatedAt: now,
            deletedAt: null,
            deviceId,
          },
          mapPins: [],
          mapRoutes: [],
          boardNodes: [],
          boardEdges: [],
        };

        await inkRepository.createBookWorkspace(newWorkspace);
        await get().hydrate(bookId);
        if (createdForeshadowings.length > 0) {
          await get().ensureBoardNodesForRecords();
        }
        return {
          bookTitle: newWorkspace.book.title,
          chaptersCount: createdChapters.length,
        };
      }

      // 追加为当前书的新章节
      const state = get();
      const book = state.book;
      if (!book) {
        return { bookTitle: '', chaptersCount: 0 };
      }

      const startIndex =
        state.chapters.length > 0
          ? Math.max(...state.chapters.map((c) => c.orderIndex)) + 1
          : 0;

      const appendedChapters: Chapter[] = doc.chapters.map((ch, idx) => {
        const contentJson = paragraphsToTipTapDoc(ch.paragraphs);
        return {
          id: createId('ch'),
          bookId: book.id,
          volumeName: ch.volumeName || '第一卷',
          title: ch.title,
          summary: ch.summary,
          contentJson,
          wordCount: countTipTapWords(contentJson),
          orderIndex: startIndex + idx,
          primaryPinId: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        };
      });

      for (const ch of appendedChapters) {
        await inkRepository.createChapter(ch);
      }

      const chapterByTitle = new Map(
        appendedChapters.map((c) => [c.title, c.id]),
      );
      const appendedFs: Foreshadowing[] = doc.foreshadowings.map((fs) => ({
        id: createId('fs'),
        bookId: book.id,
        title: fs.title,
        excerpt: fs.excerpt,
        status: fs.status,
        plantedChapterId: fs.plantedChapterTitle
          ? chapterByTitle.get(fs.plantedChapterTitle) ??
            appendedChapters[0]?.id ??
            null
          : appendedChapters[0]?.id ?? null,
        resolvedChapterId: null,
        linkedEntityIds: [],
        note: fs.note,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deviceId,
      }));

      for (const fs of appendedFs) {
        await inkRepository.createForeshadowing(fs);
      }

      set((draft) => {
        draft.chapters.push(...appendedChapters);
        draft.foreshadowings.unshift(...appendedFs);
        if (appendedChapters[0]) {
          draft.activeChapterId = appendedChapters[0].id;
        }
        draft.externalRevision += 1;
        draft.saveStatus = 'saved';
        draft.lastSavedAt = Date.now();
      });

      if (appendedChapters[0] && typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CHAPTER_KEY, appendedChapters[0].id);
      }
      await get().refreshBooksList();
      if (appendedFs.length > 0) {
        await get().ensureBoardNodesForRecords();
      }
      return {
        bookTitle: book.title,
        chaptersCount: appendedChapters.length,
      };
    },

    resetDemoWorkspace: async () => {
      const seed = createSeedWorkspaceData(getDeviceId());
      await get().importWorkspaceBackup(seed);
    },

    createManualSnapshot: async (chapterId) => {
      const chapter = get().chapters.find((c) => c.id === chapterId);
      if (!chapter) return null;

      const snapshot: ChapterSnapshot = {
        id: createId('snap'),
        chapterId: chapter.id,
        reason: 'manual',
        contentJson: chapter.contentJson,
        createdAt: Date.now(),
        deviceId: getDeviceId(),
      };

      const maxLimit = useSnapshotPolicyStore.getState().maxSnapshotsPerBook;
      set((draft) => {
        draft.chapterSnapshots.unshift(snapshot);
        if (draft.chapterSnapshots.length > maxLimit) {
          draft.chapterSnapshots.length = maxLimit;
        }
      });

      await inkRepository.createChapterSnapshot(snapshot);
      return snapshot;
    },

    createAutoSnapshotIfNeeded: async (chapterId, options) => {
      const policy = useSnapshotPolicyStore.getState();
      if (!policy.enabled) return null;

      const chapter = get().chapters.find((c) => c.id === chapterId);
      if (!chapter || chapter.wordCount <= 0) return null;

      const existingForChapter = get().chapterSnapshots.filter(
        (s) => s.chapterId === chapter.id,
      );
      const latest = existingForChapter[0] ?? null;
      const now = Date.now();

      if (latest) {
        if (
          !options?.ignoreInterval &&
          now - latest.createdAt < policy.intervalMinutes * 60_000
        ) {
          return null;
        }
        const curJson = JSON.stringify(chapter.contentJson);
        const latestJson = JSON.stringify(latest.contentJson);
        if (curJson === latestJson) return null;

        const latestWords = countTipTapWords(latest.contentJson);
        if (
          policy.minWordDelta > 0 &&
          Math.abs(chapter.wordCount - latestWords) < policy.minWordDelta
        ) {
          return null;
        }
      }

      const snapshot: ChapterSnapshot = {
        id: createId('snap_auto'),
        chapterId: chapter.id,
        reason: 'auto',
        contentJson: chapter.contentJson,
        createdAt: now,
        deviceId: getDeviceId(),
      };

      set((draft) => {
        draft.chapterSnapshots.unshift(snapshot);
        // 超出单书上限时优先保留手动快照和冲突快照，淘汰最旧的自动快照
        while (draft.chapterSnapshots.length > policy.maxSnapshotsPerBook) {
          let oldestAutoIdx = -1;
          for (let i = draft.chapterSnapshots.length - 1; i >= 0; i -= 1) {
            if (draft.chapterSnapshots[i]?.reason === 'auto') {
              oldestAutoIdx = i;
              break;
            }
          }
          if (oldestAutoIdx >= 0) {
            draft.chapterSnapshots.splice(oldestAutoIdx, 1);
          } else {
            draft.chapterSnapshots.pop();
          }
        }
      });

      await inkRepository.createChapterSnapshot(snapshot);
      return snapshot;
    },

    restoreChapterSnapshot: async (snapshotId) => {
      const snapshot = get().chapterSnapshots.find((s) => s.id === snapshotId);
      if (!snapshot) return false;
      const chapter = get().chapters.find((c) => c.id === snapshot.chapterId);
      if (!chapter) return false;

      // 还原前先自动留存当前版本快照，永不丢稿
      const backupBeforeRestore: ChapterSnapshot = {
        id: createId('snap'),
        chapterId: chapter.id,
        reason: 'auto',
        contentJson: chapter.contentJson,
        createdAt: Date.now(),
        deviceId: getDeviceId(),
      };
      await inkRepository.createChapterSnapshot(backupBeforeRestore);

      const now = Date.now();
      const deviceId = getDeviceId();
      const restoredWordCount = countTipTapWords(snapshot.contentJson);

      set((draft) => {
        draft.chapterSnapshots.unshift(backupBeforeRestore);
        const target = draft.chapters.find((c) => c.id === snapshot.chapterId);
        if (target) {
          target.contentJson = snapshot.contentJson;
          target.wordCount = restoredWordCount;
          target.updatedAt = now;
          target.deviceId = deviceId;
        }
        draft.activeChapterId = snapshot.chapterId;
        draft.externalRevision += 1;
        draft.saveStatus = 'saving';
      });

      await get().persistChapter(snapshot.chapterId);
      return true;
    },

    mergeIncomingSyncWorkspace: async (incoming, lastSyncAt) => {
      return get().mergeIncomingSyncBooks([incoming], lastSyncAt);
    },

    mergeIncomingSyncBooks: async (incomingBooks, _lastSyncAt) => {
      const mergeSameBook = (
        local: BookWorkspaceData,
        incoming: BookWorkspaceData,
      ): {
        merged: BookWorkspaceData;
        changed: boolean;
        conflictsCreated: number;
      } => {
        const bookId = local.book.id;
        const mergeByLww = <T extends { id: string; updatedAt: number }>(
          localItems: T[],
          incomingItems: T[],
          predicate: (item: T) => boolean,
        ): { merged: T[]; didChange: boolean } => {
          const map = new Map<string, T>(localItems.map((i) => [i.id, i]));
          let didChange = false;
          for (const item of incomingItems) {
            if (!predicate(item)) continue;
            const existing = map.get(item.id);
            if (!existing || item.updatedAt > existing.updatedAt) {
              map.set(item.id, item);
              didChange = true;
            }
          }
          return { merged: Array.from(map.values()), didChange };
        };

        const newSnapshots: ChapterSnapshot[] = [];
        const localChapterMap = new Map(local.chapters.map((c) => [c.id, c]));
        const mergedChapterMap = new Map(local.chapters.map((c) => [c.id, c]));
        let chaptersChanged = false;

        for (const incCh of incoming.chapters) {
          if (incCh.bookId !== bookId) continue;
          const locCh = localChapterMap.get(incCh.id);
          if (!locCh) {
            mergedChapterMap.set(incCh.id, incCh);
            chaptersChanged = true;
            continue;
          }

          const localStr = JSON.stringify(locCh.contentJson);
          const incomingStr = JSON.stringify(incCh.contentJson);
          const contentDiffers = localStr !== incomingStr;
          const metaDiffers =
            locCh.title !== incCh.title ||
            locCh.volumeName !== incCh.volumeName ||
            locCh.summary !== incCh.summary ||
            locCh.orderIndex !== incCh.orderIndex ||
            locCh.primaryPinId !== incCh.primaryPinId;

          if (!contentDiffers && !metaDiffers) continue;

          // 防空覆盖保护：本地章节已有正文，绝不允许被另一台设备的空白章节直接抹除
          if (locCh.wordCount > 0 && incCh.wordCount === 0 && contentDiffers) {
            continue;
          }

          if (contentDiffers) {
            // 只要双端同一章正文不同且双方有内容，无论时间差多少，一律留存被覆盖方快照（永不丢稿）
            const incomingWins = incCh.updatedAt > locCh.updatedAt;
            const loser = incomingWins ? locCh : incCh;
            if (loser.wordCount > 0) {
              const existingSnapMatch = (local.chapterSnapshots ?? []).some(
                (s) =>
                  s.chapterId === loser.id &&
                  JSON.stringify(s.contentJson) ===
                    JSON.stringify(loser.contentJson),
              );
              if (!existingSnapMatch) {
                newSnapshots.push({
                  id: createId('snap_conflict'),
                  chapterId: loser.id,
                  reason: 'sync_conflict',
                  contentJson: loser.contentJson,
                  createdAt: Date.now(),
                  deviceId: loser.deviceId,
                });
              }
            }
            if (incomingWins) {
              mergedChapterMap.set(incCh.id, incCh);
              chaptersChanged = true;
            }
          } else if (incCh.updatedAt > locCh.updatedAt) {
            mergedChapterMap.set(incCh.id, incCh);
            chaptersChanged = true;
          }
        }

        const entRes = mergeByLww(
          local.entities,
          incoming.entities,
          (e) => e.bookId === bookId,
        );
        const fsRes = mergeByLww(
          local.foreshadowings,
          incoming.foreshadowings,
          (f) => f.bookId === bookId,
        );

        const mergedWorldMap =
          incoming.worldMap &&
          incoming.worldMap.bookId === bookId &&
          (!local.worldMap ||
            incoming.worldMap.updatedAt > local.worldMap.updatedAt)
            ? incoming.worldMap
            : local.worldMap;
        const mapChanged = mergedWorldMap !== local.worldMap;
        const activeMapId = mergedWorldMap?.id ?? '';

        const pinRes = mergeByLww(
          local.mapPins,
          incoming.mapPins,
          (p) => Boolean(activeMapId) && p.mapId === activeMapId,
        );
        const routeRes = mergeByLww(
          local.mapRoutes,
          incoming.mapRoutes,
          (r) => Boolean(activeMapId) && r.mapId === activeMapId,
        );
        const nodeRes = mergeByLww(
          local.boardNodes,
          incoming.boardNodes,
          (n) => n.bookId === bookId,
        );
        const edgeRes = mergeByLww(
          local.boardEdges,
          incoming.boardEdges,
          (e) => e.bookId === bookId,
        );

        const mergedBook =
          incoming.book.id === bookId &&
          incoming.book.updatedAt > local.book.updatedAt
            ? incoming.book
            : local.book;
        const bookChanged = mergedBook !== local.book;

        const anyChanged =
          bookChanged ||
          chaptersChanged ||
          entRes.didChange ||
          fsRes.didChange ||
          pinRes.didChange ||
          routeRes.didChange ||
          nodeRes.didChange ||
          edgeRes.didChange ||
          mapChanged ||
          newSnapshots.length > 0;

        const mergedChapters = Array.from(mergedChapterMap.values()).sort(
          (a, b) => a.orderIndex - b.orderIndex,
        );
        const mergedSnapshots = [
          ...newSnapshots,
          ...(local.chapterSnapshots ?? []),
        ].slice(0, 40);

        return {
          changed: anyChanged,
          conflictsCreated: newSnapshots.length,
          merged: {
            book: mergedBook,
            chapters: mergedChapters,
            chapterSnapshots: mergedSnapshots,
            entities: entRes.merged,
            foreshadowings: fsRes.merged,
            worldMap: mergedWorldMap,
            mapPins: pinRes.merged,
            mapRoutes: routeRes.merged,
            boardNodes: nodeRes.merged,
            boardEdges: edgeRes.merged,
          },
        };
      };

      const activeLocal = get().exportWorkspaceSnapshot();
      const existingBooksSummary = await inkRepository.listBooks();
      const hasRealLocalBook = existingBooksSummary.some(
        (b) => b.id !== 'book_tide_and_ash',
      );

      let totalChanged = false;
      let totalConflicts = 0;
      const addedBookTitles: string[] = [];
      const updatedBookTitles: string[] = [];
      let firstAddedRealBookId: string | null = null;

      for (const incWs of incomingBooks) {
        if (!incWs?.book?.id) continue;

        // 1. 若匹配当前正在打开的书目：按同 book.id 安全合并并刷新内存状态
        if (activeLocal && incWs.book.id === activeLocal.book.id) {
          const { merged, changed, conflictsCreated } = mergeSameBook(
            activeLocal,
            incWs,
          );
          if (changed) {
            totalChanged = true;
            totalConflicts += conflictsCreated;
            updatedBookTitles.push(merged.book.title);
            set((draft) => {
              draft.book = merged.book;
              draft.chapters = merged.chapters;
              draft.chapterSnapshots = merged.chapterSnapshots ?? [];
              draft.entities = merged.entities;
              draft.foreshadowings = merged.foreshadowings;
              draft.worldMap = merged.worldMap;
              draft.mapPins = merged.mapPins;
              draft.mapRoutes = merged.mapRoutes;
              draft.boardNodes = merged.boardNodes;
              draft.boardEdges = merged.boardEdges;
              draft.externalRevision += 1;
              draft.saveStatus = 'saving';
            });
            await inkRepository.upsertBookWorkspace(merged);
            set((draft) => {
              draft.saveStatus = 'saved';
              draft.lastSavedAt = Date.now();
            });
          }
          continue;
        }

        // 2. 其他书目（与当前打开的书 ID 不同）：绝不覆盖当前书！独立查库合并或加入书架
        const existingOther = await inkRepository.loadBookWorkspaceById(
          incWs.book.id,
        );
        if (existingOther) {
          const { merged, changed, conflictsCreated } = mergeSameBook(
            existingOther,
            incWs,
          );
          if (changed) {
            totalChanged = true;
            totalConflicts += conflictsCreated;
            updatedBookTitles.push(merged.book.title);
            await inkRepository.upsertBookWorkspace(merged);
          }
        } else {
          // 若对端发来的是未改动的内置演示书《潮汐与灰烬》，且本机已有用户自己的作品，则不打扰书架
          const isDefaultDemo =
            incWs.book.id === 'book_tide_and_ash' &&
            incWs.book.title === '潮汐与灰烬' &&
            incWs.chapters.length <= 4;
          if (isDefaultDemo && hasRealLocalBook) {
            continue;
          }
          await inkRepository.upsertBookWorkspace(incWs);
          totalChanged = true;
          addedBookTitles.push(incWs.book.title);
          if (incWs.book.id !== 'book_tide_and_ash' && !firstAddedRealBookId) {
            firstAddedRealBookId = incWs.book.id;
          }
        }
      }

      if (totalChanged) {
        await get().refreshBooksList();
        // 若本机此前仅有内置演示书，首次从另一台设备同步到真实作品时自动切过去查看（演示书仍保留在书架中）
        if (
          firstAddedRealBookId &&
          !hasRealLocalBook &&
          activeLocal?.book.id === 'book_tide_and_ash'
        ) {
          await get().hydrate(firstAddedRealBookId);
        }
      }

      return {
        changed: totalChanged,
        conflictsCreated: totalConflicts,
        addedBookTitles,
        updatedBookTitles,
      };
    },

    refreshTrash: async () => {
      const bookId = get().book?.id;
      if (!bookId) return;
      try {
        const repoItems = await inkRepository.listTrashItems(bookId);
        const stageItems = useBoardStageStore
          .getState()
          .listDeletedStages(bookId);
        const merged = [...repoItems, ...stageItems].sort(
          (a, b) => b.deletedAt - a.deletedAt,
        );
        set((draft) => {
          draft.trashItems = merged;
        });
      } catch {
        // 忽略读取异常
      }
    },

    restoreTrashItem: async (kind, id) => {
      const currentBookId = get().book?.id;
      if (kind === 'stage') {
        if (currentBookId) {
          useBoardStageStore.getState().restoreDeletedStage(currentBookId, id);
          await get().refreshTrash();
        }
        return;
      }
      const now = Date.now();
      const deviceId = getDeviceId();
      await inkRepository.restoreTrashItem(kind, id, now, deviceId);
      await get().hydrate(currentBookId);
      if (kind === 'entity' || kind === 'foreshadowing') {
        await get().ensureBoardNodesForRecords();
      }
    },

    purgeTrashItem: async (kind, id) => {
      const currentBookId = get().book?.id;
      if (kind === 'stage') {
        if (currentBookId) {
          useBoardStageStore.getState().purgeDeletedStage(currentBookId, id);
          await get().refreshTrash();
        }
        return;
      }
      await inkRepository.purgeTrashItem(kind, id);
      await get().refreshTrash();
    },

    emptyTrash: async () => {
      const bookId = get().book?.id;
      if (!bookId) return;
      await inkRepository.emptyTrash(bookId);
      useBoardStageStore.getState().emptyDeletedStages(bookId);
      await get().refreshTrash();
    },

    setSaveStatus: (status) => {
      set((state) => {
        state.saveStatus = status;
      });
    },
  })),
);
