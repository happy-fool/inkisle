import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';

export type EdgeArrowMode = 'end' | 'start' | 'both' | 'none';

export interface EntityRelationLink {
  id: string;
  sourceEntityId: string;
  targetEntityId: string;
  relationLabel: string;
  lineStyle?: 'solid' | 'dashed';
  arrowMode?: EdgeArrowMode;
  note?: string;
  createdAt: number;
}

const STORAGE_KEY = 'inkisle_entity_links_v1';

export const RELATION_PRESETS: ReadonlyArray<string> = [
  '包含分支',
  '隶属体系',
  '衍生职业',
  '前置条件',
  '隶属势力',
  '师徒传承',
  '相克敌对',
  '同盟关联',
  '所在地',
];

interface EntityLinkState {
  byBookId: Record<string, EntityRelationLink[]>;
  addLink: (
    bookId: string,
    input: {
      sourceEntityId: string;
      targetEntityId: string;
      relationLabel: string;
      note?: string;
    },
  ) => EntityRelationLink | null;
  updateLinkLabel: (
    bookId: string,
    linkId: string,
    relationLabel: string,
  ) => void;
  updateLinkStyle: (
    bookId: string,
    linkId: string,
    patch: {
      relationLabel?: string;
      lineStyle?: 'solid' | 'dashed';
      arrowMode?: EdgeArrowMode;
    },
  ) => void;
  removeLink: (bookId: string, linkId: string) => void;
  removeLinksForEntity: (bookId: string, entityId: string) => void;
  hydrateFromSqlite: () => Promise<void>;
}

export const useEntityLinkStore = create<EntityLinkState>()(
  immer((set, get) => ({
    byBookId: readKvSync<Record<string, EntityRelationLink[]>>(STORAGE_KEY, {}),

    addLink: (bookId, input) => {
      if (
        !input.sourceEntityId ||
        !input.targetEntityId ||
        input.sourceEntityId === input.targetEntityId
      ) {
        return null;
      }
      const label = input.relationLabel.trim() || '关联';
      const existing = get().byBookId[bookId] ?? [];
      const dup = existing.find(
        (l) =>
          l.sourceEntityId === input.sourceEntityId &&
          l.targetEntityId === input.targetEntityId &&
          l.relationLabel === label,
      );
      if (dup) return dup;

      const created: EntityRelationLink = {
        id: createId('elink'),
        sourceEntityId: input.sourceEntityId,
        targetEntityId: input.targetEntityId,
        relationLabel: label,
        note: input.note?.trim() || undefined,
        createdAt: Date.now(),
      };
      set((draft) => {
        if (!draft.byBookId[bookId]) {
          draft.byBookId[bookId] = [];
        }
        draft.byBookId[bookId]!.push(created);
      });
      writeKv(STORAGE_KEY, get().byBookId);
      return created;
    },

    updateLinkLabel: (bookId, linkId, relationLabel) => {
      const trimmed = relationLabel.trim() || '关联';
      set((draft) => {
        const list = draft.byBookId[bookId];
        if (!list) return;
        const target = list.find((l) => l.id === linkId);
        if (target) target.relationLabel = trimmed;
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    updateLinkStyle: (bookId, linkId, patch) => {
      set((draft) => {
        const list = draft.byBookId[bookId];
        if (!list) return;
        const target = list.find((l) => l.id === linkId);
        if (!target) return;
        if (patch.relationLabel !== undefined) {
          target.relationLabel = patch.relationLabel.trim() || '关联';
        }
        if (patch.lineStyle !== undefined) {
          target.lineStyle = patch.lineStyle;
        }
        if (patch.arrowMode !== undefined) {
          target.arrowMode = patch.arrowMode;
        }
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    removeLink: (bookId, linkId) => {
      set((draft) => {
        const list = draft.byBookId[bookId];
        if (!list) return;
        draft.byBookId[bookId] = list.filter((l) => l.id !== linkId);
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    removeLinksForEntity: (bookId, entityId) => {
      set((draft) => {
        const list = draft.byBookId[bookId];
        if (!list) return;
        draft.byBookId[bookId] = list.filter(
          (l) => l.sourceEntityId !== entityId && l.targetEntityId !== entityId,
        );
      });
      writeKv(STORAGE_KEY, get().byBookId);
    },

    hydrateFromSqlite: async () => {
      const fromDb =
        await loadKvFromSqlite<Record<string, EntityRelationLink[]>>(
          STORAGE_KEY,
        );
      if (fromDb) {
        set((draft) => {
          draft.byBookId = fromDb;
        });
      }
    },
  })),
);
