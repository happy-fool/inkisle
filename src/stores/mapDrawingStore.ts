import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { loadKvFromSqlite, readKvSync, writeKv } from '@/db/kvBridge';
import { createId } from '@/lib/device';
import type { CustomMapAsset } from '@/features/worldmap/mapAssets';

export type MapBrushKind =
  | 'land'
  | 'river'
  | 'lake'
  | 'road'
  | 'border'
  | 'ink'
  | 'wash';

export type MapShapeKind = 'freehand' | 'line' | 'rect' | 'circle';

export interface MapPoint {
  x: number;
  y: number;
}

export interface MapStroke {
  id: string;
  brush: MapBrushKind;
  shape?: MapShapeKind;
  points: MapPoint[];
  strokeWidth: number;
}

export interface MapStampInstance {
  id: string;
  assetSource: 'builtin' | 'custom';
  assetId: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface MapTextLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
}

export interface MapDrawingSnapshot {
  strokes: MapStroke[];
  stamps: MapStampInstance[];
  labels: MapTextLabel[];
}

export interface BookMapDrawingData extends MapDrawingSnapshot {
  /** 是否显示内置手绘宣纸群岛（false 时为空白海图，方便从零手绘） */
  showPresetLand: boolean;
}

export const DRAWING_STORAGE_KEY = 'inkisle_map_drawing_v1';
const CUSTOM_ASSETS_STORAGE_KEY = 'inkisle_map_custom_assets_v1';
const MAX_HISTORY = 30;

export const EMPTY_BOOK_DRAWING: BookMapDrawingData = {
  showPresetLand: true,
  strokes: [],
  stamps: [],
  labels: [],
};

function loadDrawingStorage(): Record<string, BookMapDrawingData> {
  return readKvSync<Record<string, BookMapDrawingData>>(
    DRAWING_STORAGE_KEY,
    {},
  );
}

let drawingTimer: ReturnType<typeof setTimeout> | undefined;
export function flushPendingMapDrawing(): void {
  if (drawingTimer === undefined) return;
  clearTimeout(drawingTimer);
  drawingTimer = undefined;
  writeKv(DRAWING_STORAGE_KEY, useMapDrawingStore.getState().byBookId, 0);
}

function scheduleDrawingSave(): void {
  clearTimeout(drawingTimer);
  drawingTimer = setTimeout(flushPendingMapDrawing, 300);
}

function saveDrawingStorage(data: Record<string, BookMapDrawingData>): void {
  clearTimeout(drawingTimer);
  drawingTimer = undefined;
  writeKv(DRAWING_STORAGE_KEY, data, 300);
}

function loadCustomAssetsStorage(): CustomMapAsset[] {
  return readKvSync<CustomMapAsset[]>(CUSTOM_ASSETS_STORAGE_KEY, []);
}

function saveCustomAssetsStorage(assets: CustomMapAsset[]): void {
  writeKv(CUSTOM_ASSETS_STORAGE_KEY, assets);
}

function cloneSnapshot(entry: BookMapDrawingData): MapDrawingSnapshot {
  return {
    strokes: entry.strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({ ...p })),
    })),
    stamps: entry.stamps.map((s) => ({ ...s })),
    labels: entry.labels.map((l) => ({ ...l })),
  };
}

function ensureBookEntry(
  map: Record<string, BookMapDrawingData>,
  bookId: string,
): BookMapDrawingData {
  if (!map[bookId]) {
    map[bookId] = {
      showPresetLand: true,
      strokes: [],
      stamps: [],
      labels: [],
    };
  }
  return map[bookId]!;
}

interface HistoryEntry {
  past: MapDrawingSnapshot[];
  future: MapDrawingSnapshot[];
}

export interface MapSelectionRef {
  kind: 'stroke' | 'stamp' | 'label';
  id: string;
}

interface MapDrawingState {
  byBookId: Record<string, BookMapDrawingData>;
  customAssets: CustomMapAsset[];
  historyByBookId: Record<string, HistoryEntry>;

  setShowPresetLand: (bookId: string, show: boolean) => void;
  addStroke: (bookId: string, stroke: Omit<MapStroke, 'id'>) => MapStroke;
  translateStroke: (
    bookId: string,
    strokeId: string,
    dx: number,
    dy: number,
    recordHistory?: boolean,
  ) => void;
  updateStrokePoints: (
    bookId: string,
    strokeId: string,
    points: MapPoint[],
    recordHistory?: boolean,
  ) => void;
  scaleStroke: (
    bookId: string,
    strokeId: string,
    factor: number,
  ) => void;
  updateStrokeStyle: (
    bookId: string,
    strokeId: string,
    patch: { brush?: MapBrushKind; strokeWidth?: number },
  ) => void;
  removeStroke: (bookId: string, strokeId: string) => void;
  translateBatch: (
    bookId: string,
    items: MapSelectionRef[],
    dx: number,
    dy: number,
    recordHistory?: boolean,
  ) => void;
  removeBatch: (bookId: string, items: MapSelectionRef[]) => void;
  applyBlueprint: (
    bookId: string,
    blueprint: {
      strokes: Array<Omit<MapStroke, 'id'>>;
      stamps: Array<Omit<MapStampInstance, 'id'>>;
      labels: Array<Omit<MapTextLabel, 'id'>>;
      hidePresetLand?: boolean;
    },
    mode: 'replace' | 'append',
  ) => void;

  addStamp: (
    bookId: string,
    stamp: Omit<MapStampInstance, 'id'>,
  ) => MapStampInstance;
  updateStamp: (
    bookId: string,
    stampId: string,
    patch: Partial<Pick<MapStampInstance, 'x' | 'y' | 'scale' | 'rotation'>>,
    recordHistory?: boolean,
  ) => void;
  removeStamp: (bookId: string, stampId: string) => void;

  addLabel: (
    bookId: string,
    label: Omit<MapTextLabel, 'id'>,
  ) => MapTextLabel;
  updateLabel: (
    bookId: string,
    labelId: string,
    patch: Partial<Pick<MapTextLabel, 'text' | 'x' | 'y' | 'fontSize'>>,
    recordHistory?: boolean,
  ) => void;
  removeLabel: (bookId: string, labelId: string) => void;

  clearDrawingLayer: (bookId: string) => void;
  undo: (bookId: string) => boolean;
  redo: (bookId: string) => boolean;

  addCustomAsset: (input: {
    label: string;
    dataUrl: string;
    defaultSize?: number;
  }) => CustomMapAsset;
  removeCustomAsset: (assetId: string) => void;
  hydrateFromSqlite: () => Promise<void>;
}

function pushUndoSnapshot(
  historyMap: Record<string, HistoryEntry>,
  bookId: string,
  entry: BookMapDrawingData,
): void {
  if (!historyMap[bookId]) {
    historyMap[bookId] = { past: [], future: [] };
  }
  const h = historyMap[bookId]!;
  h.past.push(cloneSnapshot(entry));
  if (h.past.length > MAX_HISTORY) {
    h.past.shift();
  }
  h.future = [];
}

export const useMapDrawingStore = create<MapDrawingState>()(
  immer((set, get) => ({
    byBookId: loadDrawingStorage(),
    customAssets: loadCustomAssetsStorage(),
    historyByBookId: {},

    setShowPresetLand: (bookId, show) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        entry.showPresetLand = show;
      });
      saveDrawingStorage(get().byBookId);
    },

    addStroke: (bookId, strokeInput) => {
      const created: MapStroke = {
        id: createId('mstr'),
        ...strokeInput,
      };
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.strokes.push(created);
      });
      saveDrawingStorage(get().byBookId);
      return created;
    },

    translateStroke: (bookId, strokeId, dx, dy, recordHistory = false) => {
      if (dx === 0 && dy === 0) return;
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.strokes.find((s) => s.id === strokeId);
        if (!target) return;
        if (recordHistory) {
          pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        }
        for (const p of target.points) {
          p.x = Math.round((p.x + dx) * 10) / 10;
          p.y = Math.round((p.y + dy) * 10) / 10;
        }
      });
      scheduleDrawingSave();
    },

    updateStrokePoints: (bookId, strokeId, points, recordHistory = false) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.strokes.find((s) => s.id === strokeId);
        if (!target) return;
        if (recordHistory) {
          pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        }
        target.points = points.map((p) => ({
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
        }));
      });
      scheduleDrawingSave();
    },

    translateBatch: (bookId, items, dx, dy, recordHistory = false) => {
      if (items.length === 0 || (dx === 0 && dy === 0)) return;
      const strokeIds = new Set(
        items.filter((i) => i.kind === 'stroke').map((i) => i.id),
      );
      const stampIds = new Set(
        items.filter((i) => i.kind === 'stamp').map((i) => i.id),
      );
      const labelIds = new Set(
        items.filter((i) => i.kind === 'label').map((i) => i.id),
      );
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (recordHistory) {
          pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        }
        for (const s of entry.strokes) {
          if (!strokeIds.has(s.id)) continue;
          for (const p of s.points) {
            p.x = Math.round((p.x + dx) * 10) / 10;
            p.y = Math.round((p.y + dy) * 10) / 10;
          }
        }
        for (const st of entry.stamps) {
          if (!stampIds.has(st.id)) continue;
          st.x = Math.round(st.x + dx);
          st.y = Math.round(st.y + dy);
        }
        for (const lb of entry.labels) {
          if (!labelIds.has(lb.id)) continue;
          lb.x = Math.round(lb.x + dx);
          lb.y = Math.round(lb.y + dy);
        }
      });
      scheduleDrawingSave();
    },

    removeBatch: (bookId, items) => {
      if (items.length === 0) return;
      const strokeIds = new Set(
        items.filter((i) => i.kind === 'stroke').map((i) => i.id),
      );
      const stampIds = new Set(
        items.filter((i) => i.kind === 'stamp').map((i) => i.id),
      );
      const labelIds = new Set(
        items.filter((i) => i.kind === 'label').map((i) => i.id),
      );
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.strokes = entry.strokes.filter((s) => !strokeIds.has(s.id));
        entry.stamps = entry.stamps.filter((st) => !stampIds.has(st.id));
        entry.labels = entry.labels.filter((lb) => !labelIds.has(lb.id));
      });
      saveDrawingStorage(get().byBookId);
    },

    applyBlueprint: (bookId, blueprint, mode) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        const newStrokes: MapStroke[] = blueprint.strokes.map((s) => ({
          id: createId('mstr'),
          ...s,
        }));
        const newStamps: MapStampInstance[] = blueprint.stamps.map((s) => ({
          id: createId('mstp'),
          ...s,
        }));
        const newLabels: MapTextLabel[] = blueprint.labels.map((l) => ({
          id: createId('mlbl'),
          ...l,
        }));
        if (mode === 'replace') {
          entry.strokes = newStrokes;
          entry.stamps = newStamps;
          entry.labels = newLabels;
          if (blueprint.hidePresetLand) {
            entry.showPresetLand = false;
          }
        } else {
          entry.strokes.push(...newStrokes);
          entry.stamps.push(...newStamps);
          entry.labels.push(...newLabels);
        }
      });
      saveDrawingStorage(get().byBookId);
    },

    scaleStroke: (bookId, strokeId, factor) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.strokes.find((s) => s.id === strokeId);
        if (!target || target.points.length === 0) return;
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of target.points) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        for (const p of target.points) {
          p.x = Math.round((cx + (p.x - cx) * factor) * 10) / 10;
          p.y = Math.round((cy + (p.y - cy) * factor) * 10) / 10;
        }
      });
      saveDrawingStorage(get().byBookId);
    },

    updateStrokeStyle: (bookId, strokeId, patch) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.strokes.find((s) => s.id === strokeId);
        if (!target) return;
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        if (patch.brush !== undefined) target.brush = patch.brush;
        if (patch.strokeWidth !== undefined) target.strokeWidth = patch.strokeWidth;
      });
      saveDrawingStorage(get().byBookId);
    },

    removeStroke: (bookId, strokeId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (!entry.strokes.some((s) => s.id === strokeId)) return;
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.strokes = entry.strokes.filter((s) => s.id !== strokeId);
      });
      saveDrawingStorage(get().byBookId);
    },

    addStamp: (bookId, stampInput) => {
      const created: MapStampInstance = {
        id: createId('mstp'),
        ...stampInput,
      };
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.stamps.push(created);
      });
      saveDrawingStorage(get().byBookId);
      return created;
    },

    updateStamp: (bookId, stampId, patch, recordHistory = false) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.stamps.find((s) => s.id === stampId);
        if (!target) return;
        if (recordHistory) {
          pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        }
        if (patch.x !== undefined) target.x = Math.round(patch.x);
        if (patch.y !== undefined) target.y = Math.round(patch.y);
        if (patch.scale !== undefined) {
          target.scale = Math.max(0.4, Math.min(3, patch.scale));
        }
        if (patch.rotation !== undefined) target.rotation = patch.rotation;
      });
      scheduleDrawingSave();
    },

    removeStamp: (bookId, stampId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (!entry.stamps.some((s) => s.id === stampId)) return;
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.stamps = entry.stamps.filter((s) => s.id !== stampId);
      });
      saveDrawingStorage(get().byBookId);
    },

    addLabel: (bookId, labelInput) => {
      const created: MapTextLabel = {
        id: createId('mlbl'),
        ...labelInput,
      };
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.labels.push(created);
      });
      saveDrawingStorage(get().byBookId);
      return created;
    },

    updateLabel: (bookId, labelId, patch, recordHistory = false) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const target = entry.labels.find((l) => l.id === labelId);
        if (!target) return;
        if (recordHistory) {
          pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        }
        if (patch.text !== undefined) target.text = patch.text;
        if (patch.x !== undefined) target.x = Math.round(patch.x);
        if (patch.y !== undefined) target.y = Math.round(patch.y);
        if (patch.fontSize !== undefined) target.fontSize = patch.fontSize;
      });
      scheduleDrawingSave();
    },

    removeLabel: (bookId, labelId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (!entry.labels.some((l) => l.id === labelId)) return;
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.labels = entry.labels.filter((l) => l.id !== labelId);
      });
      saveDrawingStorage(get().byBookId);
    },

    clearDrawingLayer: (bookId) => {
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        if (
          entry.strokes.length === 0 &&
          entry.stamps.length === 0 &&
          entry.labels.length === 0
        ) {
          return;
        }
        pushUndoSnapshot(draft.historyByBookId, bookId, entry);
        entry.strokes = [];
        entry.stamps = [];
        entry.labels = [];
      });
      saveDrawingStorage(get().byBookId);
    },

    undo: (bookId) => {
      const h = get().historyByBookId[bookId];
      if (!h || h.past.length === 0) return false;
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const hist = draft.historyByBookId[bookId];
        if (!hist || hist.past.length === 0) return;
        const prev = hist.past.pop()!;
        hist.future.push(cloneSnapshot(entry));
        entry.strokes = prev.strokes;
        entry.stamps = prev.stamps;
        entry.labels = prev.labels;
      });
      saveDrawingStorage(get().byBookId);
      return true;
    },

    redo: (bookId) => {
      const h = get().historyByBookId[bookId];
      if (!h || h.future.length === 0) return false;
      set((draft) => {
        const entry = ensureBookEntry(draft.byBookId, bookId);
        const hist = draft.historyByBookId[bookId];
        if (!hist || hist.future.length === 0) return;
        const next = hist.future.pop()!;
        hist.past.push(cloneSnapshot(entry));
        entry.strokes = next.strokes;
        entry.stamps = next.stamps;
        entry.labels = next.labels;
      });
      saveDrawingStorage(get().byBookId);
      return true;
    },

    addCustomAsset: (input) => {
      const created: CustomMapAsset = {
        id: createId('asset'),
        label: input.label.trim() || '自定义素材',
        dataUrl: input.dataUrl,
        defaultSize: input.defaultSize ?? 64,
        createdAt: Date.now(),
      };
      set((draft) => {
        draft.customAssets.unshift(created);
      });
      saveCustomAssetsStorage(get().customAssets);
      return created;
    },

    removeCustomAsset: (assetId) => {
      set((draft) => {
        draft.customAssets = draft.customAssets.filter((a) => a.id !== assetId);
      });
      saveCustomAssetsStorage(get().customAssets);
    },

    hydrateFromSqlite: async () => {
      const [drawings, assets] = await Promise.all([
        loadKvFromSqlite<Record<string, BookMapDrawingData>>(
          DRAWING_STORAGE_KEY,
        ),
        loadKvFromSqlite<CustomMapAsset[]>(CUSTOM_ASSETS_STORAGE_KEY),
      ]);
      if (drawings || assets) {
        set((draft) => {
          if (drawings) draft.byBookId = drawings;
          if (assets) draft.customAssets = assets;
        });
      }
    },
  })),
);
