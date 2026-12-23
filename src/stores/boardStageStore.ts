import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { TrashItem } from '@/types/schema';

export interface StoryStage {
  id: string;
  name: string;
  summary?: string;
  note?: string;
}

/** 单一设定实体（角色/地点/设定）在某个剧情阶段的演变状态快照 */
export interface StageEvolutionEntry {
  /** 本阶段简短状态标签（如：筑基内门 / 黑化 / 沦陷废墟） */
  status?: string;
  /** 本阶段定位/身份覆写（不填则自动沿用上一阶段或基础定位） */
  roleOverride?: string;
  /** 本阶段发生的变化说明 */
  note?: string;
  /** 本阶段关联跳转的白板 ID 列表（可一键跳转到对应关系白板或灵感白板） */
  linkedBoardIds?: string[];
}

export interface ResolvedStageEvolution {
  status: string;
  roleOverride: string;
  note: string;
  sourceStageId: string;
  sourceStageName: string;
  isInherited: boolean;
}

export interface DeletedStageRecord {
  stage: StoryStage;
  memberItemKeys: string[];
  linkedChapterIds?: string[];
  deletedAt: number;
}

interface BookStageData {
  stages: StoryStage[];
  /** 旧版按 boardNodeId 存储的归属（保留向后兼容） */
  nodeStages: Record<string, string[]>;
  /** 统一按规范键存储的归属：entity:<id> | foreshadowing:<id> */
  itemStages?: Record<string, string[]>;
  /** 标记为「全书常驻」的跨阶段核心要素（如主角、主大陆），无需每阶段重复添加 */
  globalItemKeys?: string[];
  /** 同一要素在不同阶段的专属状态备忘：itemStageNotes[itemKey][stageId] */
  itemStageNotes?: Record<string, Record<string, string>>;
  /** 同一要素在不同阶段的结构化演变快照：itemStageEvolutions[itemKey][stageId] */
  itemStageEvolutions?: Record<string, Record<string, StageEvolutionEntry>>;
  /** 阶段与目录大纲章节的关联规划：stageChapterIds[stageId] = chapterId[] */
  stageChapterIds?: Record<string, string[]>;
  /** 阶段与白板的双链关联：stageBoardIds[stageId] = boardId[] */
  stageBoardIds?: Record<string, string[]>;
  /** 软删除的阶段（进入回收站，可无损还原阶段及成员归属） */
  deletedStages?: DeletedStageRecord[];
}

const STORAGE_KEY = 'inkisle_board_stages_v1';

export const DEFAULT_STAGES: StoryStage[] = [
  {
    id: 'stage_1',
    name: '阶段一 · 起势',
    summary: '主角入局、世界观展开与初始伏笔埋设',
    note: '',
  },
  {
    id: 'stage_2',
    name: '阶段二 · 展开',
    summary: '矛盾升级、新势力与关键地点浮现',
    note: '',
  },
  {
    id: 'stage_3',
    name: '阶段三 · 高潮',
    summary: '真相揭晓、核心冲突爆发与伏笔回收',
    note: '',
  },
];

export function makeStageItemKey(
  refType: 'entity' | 'foreshadowing' | 'note',
  refId: string,
): string {
  return `${refType}:${refId}`;
}

/** 查找某个章节归属的剧情阶段 */
export function findStageForChapter(
  stages: StoryStage[],
  stageChapterIds: Record<string, string[]> | undefined,
  chapterId: string | null | undefined,
): StoryStage | null {
  if (!chapterId || !stageChapterIds) return null;
  for (const st of stages) {
    if ((stageChapterIds[st.id] ?? []).includes(chapterId)) {
      return st;
    }
  }
  return null;
}

/**
 * 解析要素在目标阶段的演变状态（支持沿阶段顺序自动继承上一阶段状态，无损兼容旧版 itemStageNotes）
 */
export function resolveStageEvolution(
  stages: StoryStage[],
  evolutionsByItem: Record<string, Record<string, StageEvolutionEntry>> | undefined,
  legacyNotesByItem: Record<string, Record<string, string>> | undefined,
  itemKey: string,
  targetStageId: string | null | undefined,
): ResolvedStageEvolution | null {
  if (!targetStageId) return null;
  const targetIdx = stages.findIndex((s) => s.id === targetStageId);
  if (targetIdx < 0) return null;

  const evoMap = evolutionsByItem?.[itemKey];
  const noteMap = legacyNotesByItem?.[itemKey];

  let status = '';
  let roleOverride = '';
  let note = '';
  let sourceStageId = '';
  let sourceStageName = '';

  for (let i = 0; i <= targetIdx; i += 1) {
    const st = stages[i]!;
    const evo = evoMap?.[st.id];
    const legacy = noteMap?.[st.id]?.trim() ?? '';
    const stStatus = evo?.status?.trim() ?? '';
    const stRole = evo?.roleOverride?.trim() ?? '';
    const stNote = evo?.note?.trim() || legacy;
    if (stStatus || stRole || stNote) {
      if (stStatus) status = stStatus;
      if (stRole) roleOverride = stRole;
      if (stNote) note = stNote;
      sourceStageId = st.id;
      sourceStageName = st.name;
    }
  }

  if (!sourceStageId) return null;
  return {
    status,
    roleOverride,
    note,
    sourceStageId,
    sourceStageName,
    isInherited: sourceStageId !== targetStageId,
  };
}

function loadStageStorage(): Record<string, BookStageData> {
  return readKvSync<Record<string, BookStageData>>(STORAGE_KEY, {});
}

function saveStageStorage(data: Record<string, BookStageData>): void {
  writeKv(STORAGE_KEY, data);
}

function ensureBookEntry(
  map: Record<string, BookStageData>,
  bookId: string,
): BookStageData {
  if (!map[bookId]) {
    map[bookId] = {
      stages: DEFAULT_STAGES.map((s) => ({ ...s })),
      nodeStages: {},
      itemStages: {},
      globalItemKeys: [],
      itemStageNotes: {},
      itemStageEvolutions: {},
      stageChapterIds: {},
      stageBoardIds: {},
      deletedStages: [],
    };
  }
  const entry = map[bookId]!;
  if (!entry.itemStages) {
    entry.itemStages = {};
  }
  if (!entry.globalItemKeys) {
    entry.globalItemKeys = [];
  }
  if (!entry.itemStageNotes) {
    entry.itemStageNotes = {};
  }
  if (!entry.itemStageEvolutions) {
    entry.itemStageEvolutions = {};
  }
  if (!entry.stageChapterIds) {
    entry.stageChapterIds = {};
  }
  if (!entry.stageBoardIds) {
    entry.stageBoardIds = {};
  }
  if (!entry.deletedStages) {
    entry.deletedStages = [];
  }
  return entry;
}

interface BoardStageState {
  byBookId: Record<string, BookStageData>;

  getStages: (bookId: string | null) => StoryStage[];
  getNodeStages: (bookId: string | null, nodeId: string) => string[];
  getItemStages: (bookId: string | null, itemKey: string) => string[];
  addStage: (
    bookId: string,
    name: string,
    summary?: string,
    note?: string,
  ) => StoryStage;
  updateStage: (
    bookId: string,
    stageId: string,
    patch: { name?: string; summary?: string; note?: string },
  ) => void;
  reorderStages: (bookId: string, orderedStageIds: string[]) => void;
  removeStage: (bookId: string, stageId: string) => void;
  toggleNodeInStage: (bookId: string, nodeId: string, stageId: string) => void;
  toggleItemInStage: (bookId: string, itemKey: string, stageId: string) => void;
  assignItemToStage: (bookId: string, itemKey: string, stageId: string) => void;
  moveItemBetweenStages: (
    bookId: string,
    itemKey: string,
    fromStageId: string | null,
    toStageId: string,
  ) => void;
  toggleGlobalItem: (bookId: string, itemKey: string) => void;
  setItemStageNote: (
    bookId: string,
    itemKey: string,
    stageId: string,
    note: string,
  ) => void;
  setItemStageEvolution: (
    bookId: string,
    itemKey: string,
    stageId: string,
    patch: StageEvolutionEntry,
  ) => void;
  removeItemStageEvolution: (
    bookId: string,
    itemKey: string,
    stageId: string,
  ) => void;
  toggleChapterInStage: (
    bookId: string,
    stageId: string,
    chapterId: string,
  ) => void;
  setStageChapters: (
    bookId: string,
    stageId: string,
    chapterIds: string[],
  ) => void;
  setChapterStage: (
    bookId: string,
    chapterId: string,
    stageId: string | null,
  ) => void;
  toggleStageLinkedBoard: (
    bookId: string,
    stageId: string,
    boardId: string,
  ) => void;
  toggleItemStageLinkedBoard: (
    bookId: string,
    itemKey: string,
    stageId: string,
    boardId: string,
  ) => void;
  hydrateFromSqlite: () => Promise<void>;

  listDeletedStages: (bookId: string) => TrashItem[];
  restoreDeletedStage: (bookId: string, stageId: string) => void;
  purgeDeletedStage: (bookId: string, stageId: string) => void;
  emptyDeletedStages: (bookId: string) => void;
}

export const useBoardStageStore = create<BoardStageState>()(
  immer((set, get) => ({
    byBookId: loadStageStorage(),

    getStages: (bookId) => {
      if (!bookId) return DEFAULT_STAGES;
      return get().byBookId[bookId]?.stages ?? DEFAULT_STAGES;
    },

    getNodeStages: (bookId, nodeId) => {
      if (!bookId) return [];
      return get().byBookId[bookId]?.nodeStages[nodeId] ?? [];
    },

    getItemStages: (bookId, itemKey) => {
      if (!bookId) return [];
      return get().byBookId[bookId]?.itemStages?.[itemKey] ?? [];
    },

    addStage: (bookId, name, summary = '', note = '') => {
      const stage: StoryStage = {
        id: createId('stage'),
        name:
          name.trim() ||
          `阶段 ${(get().byBookId[bookId]?.stages.length ?? 3) + 1}`,
        summary: summary.trim(),
        note: note.trim(),
      };
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        entry.stages.push(stage);
      });
      saveStageStorage(get().byBookId);
      return stage;
    },

    updateStage: (bookId, stageId, patch) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.stages.find((s) => s.id === stageId);
        if (!target) return;
        if (patch.name !== undefined) {
          target.name = patch.name.trim() || target.name;
        }
        if (patch.summary !== undefined) {
          target.summary = patch.summary;
        }
        if (patch.note !== undefined) {
          target.note = patch.note;
        }
      });
      saveStageStorage(get().byBookId);
    },

    reorderStages: (bookId, orderedStageIds) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const byId = new Map(entry.stages.map((s) => [s.id, s]));
        const next: StoryStage[] = [];
        for (const id of orderedStageIds) {
          const found = byId.get(id);
          if (found) next.push(found);
        }
        if (next.length === entry.stages.length) {
          entry.stages = next;
        }
      });
      saveStageStorage(get().byBookId);
    },

    removeStage: (bookId, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (entry.stages.length <= 1) return;
        const target = entry.stages.find((s) => s.id === stageId);
        if (!target) return;

        // 记录该阶段下已收录的所有规范要素，便于从回收站无损还原
        const memberItemKeys: string[] = [];
        if (entry.itemStages) {
          for (const key of Object.keys(entry.itemStages)) {
            const list = entry.itemStages[key];
            if (list && list.includes(stageId)) {
              memberItemKeys.push(key);
              entry.itemStages[key] = list.filter((id) => id !== stageId);
            }
          }
        }
        for (const key of Object.keys(entry.nodeStages)) {
          const list = entry.nodeStages[key];
          if (list) {
            entry.nodeStages[key] = list.filter((id) => id !== stageId);
          }
        }

        entry.stages = entry.stages.filter((s) => s.id !== stageId);
        entry.deletedStages!.unshift({
          stage: { ...target },
          memberItemKeys,
          deletedAt: Date.now(),
        });
      });
      saveStageStorage(get().byBookId);
    },

    toggleNodeInStage: (bookId, nodeId, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const list = entry.nodeStages[nodeId] ?? [];
        if (list.includes(stageId)) {
          entry.nodeStages[nodeId] = list.filter((id) => id !== stageId);
        } else {
          entry.nodeStages[nodeId] = [...list, stageId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    toggleItemInStage: (bookId, itemKey, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const itemStages = entry.itemStages!;
        const list = itemStages[itemKey] ?? [];
        if (list.includes(stageId)) {
          itemStages[itemKey] = list.filter((id) => id !== stageId);
        } else {
          itemStages[itemKey] = [...list, stageId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    assignItemToStage: (bookId, itemKey, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const itemStages = entry.itemStages!;
        const list = itemStages[itemKey] ?? [];
        if (!list.includes(stageId)) {
          itemStages[itemKey] = [...list, stageId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    moveItemBetweenStages: (bookId, itemKey, fromStageId, toStageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const itemStages = entry.itemStages!;
        const list = itemStages[itemKey] ?? [];
        const filtered = fromStageId
          ? list.filter((id) => id !== fromStageId)
          : [...list];
        if (!filtered.includes(toStageId)) {
          filtered.push(toStageId);
        }
        itemStages[itemKey] = filtered;
      });
      saveStageStorage(get().byBookId);
    },

    toggleGlobalItem: (bookId, itemKey) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const list = entry.globalItemKeys!;
        if (list.includes(itemKey)) {
          entry.globalItemKeys = list.filter((k) => k !== itemKey);
        } else {
          entry.globalItemKeys = [...list, itemKey];
        }
      });
      saveStageStorage(get().byBookId);
    },

    setItemStageNote: (bookId, itemKey, stageId, note) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const notesMap = entry.itemStageNotes!;
        if (!notesMap[itemKey]) {
          notesMap[itemKey] = {};
        }
        const trimmed = note.trim();
        if (!trimmed) {
          delete notesMap[itemKey]![stageId];
        } else {
          notesMap[itemKey]![stageId] = trimmed;
        }
        const evoMap = entry.itemStageEvolutions!;
        if (evoMap[itemKey]?.[stageId]) {
          if (trimmed) {
            evoMap[itemKey]![stageId]!.note = trimmed;
          } else {
            delete evoMap[itemKey]![stageId]!.note;
            const cur = evoMap[itemKey]![stageId]!;
            if (!cur.status && !cur.roleOverride && !cur.note) {
              delete evoMap[itemKey]![stageId];
            }
          }
        }
      });
      saveStageStorage(get().byBookId);
    },

    setItemStageEvolution: (bookId, itemKey, stageId, patch) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const evoMap = entry.itemStageEvolutions!;
        if (!evoMap[itemKey]) {
          evoMap[itemKey] = {};
        }
        const prev = evoMap[itemKey]![stageId] ?? {};
        const nextStatus =
          patch.status !== undefined ? patch.status.trim() : (prev.status ?? '');
        const nextRole =
          patch.roleOverride !== undefined
            ? patch.roleOverride.trim()
            : (prev.roleOverride ?? '');
        const nextNote =
          patch.note !== undefined ? patch.note.trim() : (prev.note ?? '');
        const nextBoards =
          patch.linkedBoardIds !== undefined
            ? Array.from(new Set(patch.linkedBoardIds.filter(Boolean)))
            : (prev.linkedBoardIds ?? []);

        if (
          !nextStatus &&
          !nextRole &&
          !nextNote &&
          nextBoards.length === 0
        ) {
          delete evoMap[itemKey]![stageId];
        } else {
          evoMap[itemKey]![stageId] = {
            ...(nextStatus ? { status: nextStatus } : {}),
            ...(nextRole ? { roleOverride: nextRole } : {}),
            ...(nextNote ? { note: nextNote } : {}),
            ...(nextBoards.length > 0 ? { linkedBoardIds: nextBoards } : {}),
          };
        }

        // 同步维护旧版 itemStageNotes，保持向后兼容
        const notesMap = entry.itemStageNotes!;
        if (!notesMap[itemKey]) notesMap[itemKey] = {};
        if (nextNote) {
          notesMap[itemKey]![stageId] = nextNote;
        } else {
          delete notesMap[itemKey]![stageId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    removeItemStageEvolution: (bookId, itemKey, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (entry.itemStageEvolutions?.[itemKey]) {
          delete entry.itemStageEvolutions[itemKey]![stageId];
        }
        if (entry.itemStageNotes?.[itemKey]) {
          delete entry.itemStageNotes[itemKey]![stageId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    toggleChapterInStage: (bookId, stageId, chapterId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const map = entry.stageChapterIds!;
        const list = map[stageId] ?? [];
        if (list.includes(chapterId)) {
          map[stageId] = list.filter((id) => id !== chapterId);
        } else {
          map[stageId] = [...list, chapterId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    setStageChapters: (bookId, stageId, chapterIds) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const map = entry.stageChapterIds!;
        map[stageId] = Array.from(new Set(chapterIds));
      });
      saveStageStorage(get().byBookId);
    },

    setChapterStage: (bookId, chapterId, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const map = entry.stageChapterIds!;
        for (const sid of Object.keys(map)) {
          map[sid] = (map[sid] ?? []).filter((id) => id !== chapterId);
        }
        if (stageId) {
          const list = map[stageId] ?? [];
          if (!list.includes(chapterId)) {
            map[stageId] = [...list, chapterId];
          }
        }
      });
      saveStageStorage(get().byBookId);
    },

    toggleStageLinkedBoard: (bookId, stageId, boardId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const map = entry.stageBoardIds!;
        const list = map[stageId] ?? [];
        if (list.includes(boardId)) {
          map[stageId] = list.filter((id) => id !== boardId);
        } else {
          map[stageId] = [...list, boardId];
        }
      });
      saveStageStorage(get().byBookId);
    },

    toggleItemStageLinkedBoard: (bookId, itemKey, stageId, boardId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const evoMap = entry.itemStageEvolutions!;
        if (!evoMap[itemKey]) evoMap[itemKey] = {};
        const prev = evoMap[itemKey]![stageId] ?? {};
        const prevList = prev.linkedBoardIds ?? [];
        const nextList = prevList.includes(boardId)
          ? prevList.filter((id) => id !== boardId)
          : [...prevList, boardId];
        if (
          !prev.status &&
          !prev.roleOverride &&
          !prev.note &&
          nextList.length === 0
        ) {
          delete evoMap[itemKey]![stageId];
        } else {
          evoMap[itemKey]![stageId] = {
            ...prev,
            ...(nextList.length > 0 ? { linkedBoardIds: nextList } : {}),
          };
          if (nextList.length === 0) {
            delete evoMap[itemKey]![stageId]!.linkedBoardIds;
          }
        }
      });
      saveStageStorage(get().byBookId);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, BookStageData>>(STORAGE_KEY);
      if (fromDb) {
        set((draft) => {
          draft.byBookId = fromDb;
        });
      }
    },

    listDeletedStages: (bookId) => {
      const deleted = get().byBookId[bookId]?.deletedStages ?? [];
      return deleted.map((rec) => ({
        kind: 'stage' as const,
        id: rec.stage.id,
        bookId,
        title: rec.stage.name,
        subtitle:
          rec.stage.summary ||
          (rec.memberItemKeys.length > 0
            ? `原收录 ${rec.memberItemKeys.length} 项设定要素`
            : '剧情阶段要素'),
        deletedAt: rec.deletedAt,
      }));
    },

    restoreDeletedStage: (bookId, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const idx = entry.deletedStages!.findIndex(
          (rec) => rec.stage.id === stageId,
        );
        if (idx < 0) return;
        const [restored] = entry.deletedStages!.splice(idx, 1);
        if (!restored) return;
        if (!entry.stages.some((s) => s.id === restored.stage.id)) {
          entry.stages.push(restored.stage);
        }
        const itemStages = entry.itemStages!;
        for (const itemKey of restored.memberItemKeys) {
          const list = itemStages[itemKey] ?? [];
          if (!list.includes(restored.stage.id)) {
            itemStages[itemKey] = [...list, restored.stage.id];
          }
        }
      });
      saveStageStorage(get().byBookId);
    },

    purgeDeletedStage: (bookId, stageId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        entry.deletedStages = entry.deletedStages!.filter(
          (rec) => rec.stage.id !== stageId,
        );
      });
      saveStageStorage(get().byBookId);
    },

    emptyDeletedStages: (bookId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        entry.deletedStages = [];
      });
      saveStageStorage(get().byBookId);
    },
  })),
);
