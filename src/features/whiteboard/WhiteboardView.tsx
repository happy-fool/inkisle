import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useIsMobile } from '@/lib/useIsMobile';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Filter,
  FolderPlus,
  Link2,
  ListChecks,
  Maximize2,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  Unlink,
  Wand2,
  X,
} from 'lucide-react';
import {
  exportRelationBoardToPng,
  type RelationExportEdge,
  type RelationExportGroup,
  type RelationExportNode,
} from '@/features/whiteboard/boardExport';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import { BoardItemPickerModal } from '@/features/whiteboard/BoardItemPickerModal';
import {
  GroupFrameNode,
  type GroupFrameNodeType,
} from '@/features/whiteboard/GroupFrameNode';
import { InspirationCanvas } from '@/features/whiteboard/InspirationCanvas';
import { computeDagreLayout } from '@/features/whiteboard/layoutEngine';
import {
  RelationBezierEdge,
  type RelationEdgeType,
} from '@/features/whiteboard/RelationBezierEdge';
import {
  StoryCardNode,
  type StoryCardCategory,
  type StoryCardNodeType,
} from '@/features/whiteboard/StoryCardNode';
import {
  WhiteboardFilterModal,
  type BoardFilterId,
} from '@/features/whiteboard/WhiteboardFilterModal';
import {
  DEFAULT_STAGES,
  findStageForChapter,
  makeStageItemKey,
  resolveStageEvolution,
  useBoardStageStore,
} from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import {
  COLOR_TOKEN_STYLES,
  resolveEntityCategory,
  useCodexMetaStore,
} from '@/stores/codexMetaStore';
import {
  useEntityLinkStore,
  type EdgeArrowMode,
} from '@/stores/entityLinkStore';
import {
  DEFAULT_HIERARCHY_CONFIG,
  parseVolumeHierarchy,
  useHierarchyStore,
} from '@/stores/hierarchyStore';
import {
  DEFAULT_BOARD,
  useMultiBoardStore,
  type WhiteboardTab,
} from '@/stores/multiBoardStore';
import { useUiStore } from '@/stores/uiStore';
import { subscribeTouchBoardDrop } from '@/lib/touchBoardDrag';
import type { EntityKind } from '@/types/schema';

const FILTER_LABELS: Record<BoardFilterId, string> = {
  all: '全部',
  character: '角色',
  location: '地点',
  lore: '设定',
  foreshadowing: '伏笔',
  unresolved_chain: '未回收伏笔链',
};

const QUICK_ADD_BUTTONS: ReadonlyArray<{
  kind: StoryCardCategory;
  label: string;
  color: string;
  bg: string;
}> = [
  {
    kind: 'character',
    label: '角色',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
  },
  {
    kind: 'location',
    label: '地点',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
  },
  {
    kind: 'lore',
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
  },
  {
    kind: 'foreshadowing',
    label: '伏笔',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
  },
];

const nodeTypes = {
  storyCard: StoryCardNode,
  groupFrame: GroupFrameNode,
};

type BoardFlowNode = StoryCardNodeType | GroupFrameNodeType;

const edgeTypes = {
  relation: RelationBezierEdge,
};

const MOBILE_PADDING = { x: 18, top: 66, bottom: 58 };
const DESKTOP_PADDING = { x: 30, top: 112, bottom: 70 };
const DRAG_DEBOUNCE_MS = 300;
const BOARD_SURFACE_KEY = 'inkisle_board_surface_v1';

type BoardBgPresetId =
  | 'base'
  | 'surface'
  | 'subtle'
  | 'warm'
  | 'sage'
  | 'mist'
  | 'custom';
type BoardGridKind = 'dots' | 'lines' | 'none';

interface BoardSurfaceConfig {
  bgPreset: BoardBgPresetId;
  customColor: string;
  grid: BoardGridKind;
}

const BOARD_BG_OPTIONS: ReadonlyArray<{
  id: Exclude<BoardBgPresetId, 'custom'>;
  label: string;
  cssVar: string;
}> = [
  { id: 'base', label: '跟随主题', cssVar: 'var(--bg-base)' },
  { id: 'surface', label: '净白纸面', cssVar: 'var(--bg-surface)' },
  { id: 'subtle', label: '素笺浅底', cssVar: 'var(--bg-subtle)' },
  { id: 'warm', label: '暖砂微黄', cssVar: 'var(--color-fs-bg)' },
  { id: 'sage', label: '青瓷淡绿', cssVar: 'var(--color-loc-bg)' },
  { id: 'mist', label: '雾霭浅蓝', cssVar: 'var(--color-char-bg)' },
];

function loadBoardSurface(): BoardSurfaceConfig {
  if (typeof window === 'undefined') {
    return { bgPreset: 'base', customColor: '', grid: 'dots' };
  }
  try {
    const raw = window.localStorage.getItem(BOARD_SURFACE_KEY);
    if (!raw) return { bgPreset: 'base', customColor: '', grid: 'dots' };
    const parsed = JSON.parse(raw) as Partial<BoardSurfaceConfig>;
    return {
      bgPreset: parsed.bgPreset ?? 'base',
      customColor: typeof parsed.customColor === 'string' ? parsed.customColor : '',
      grid:
        parsed.grid === 'lines' || parsed.grid === 'none'
          ? parsed.grid
          : 'dots',
    };
  } catch {
    return { bgPreset: 'base', customColor: '', grid: 'dots' };
  }
}

const BOARD_VIEWPORT_STORAGE_KEY = 'inkisle_board_viewport_v1';

function readSavedBoardViewport(
  key: string,
): { x: number; y: number; zoom: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BOARD_VIEWPORT_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<
      string,
      { x?: unknown; y?: unknown; zoom?: unknown }
    >;
    const v = map[key];
    if (
      v &&
      typeof v.x === 'number' &&
      Number.isFinite(v.x) &&
      typeof v.y === 'number' &&
      Number.isFinite(v.y) &&
      typeof v.zoom === 'number' &&
      Number.isFinite(v.zoom) &&
      v.zoom >= 0.16 &&
      v.zoom <= 1.85
    ) {
      return { x: v.x, y: v.y, zoom: v.zoom };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedBoardViewport(
  key: string,
  vp: { x: number; y: number; zoom: number },
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(BOARD_VIEWPORT_STORAGE_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, { x: number; y: number; zoom: number }>)
      : {};
    map[key] = {
      x: Math.round(vp.x * 10) / 10,
      y: Math.round(vp.y * 10) / 10,
      zoom: Math.round(vp.zoom * 1000) / 1000,
    };
    window.localStorage.setItem(BOARD_VIEWPORT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function WhiteboardCanvas() {
  const padding = useIsMobile() ? MOBILE_PADDING : DESKTOP_PADDING;
  const fitDuration = useReducedMotion() ? 0 : 280;
  const { fitView, setViewport, screenToFlowPosition } = useReactFlow();

  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const mapPins = useBookStore((state) => state.mapPins);
  const boardNodes = useBookStore((state) => state.boardNodes);
  const boardEdges = useBookStore((state) => state.boardEdges);

  const stageByBook = useBoardStageStore((state) => state.byBookId);
  const addStage = useBoardStageStore((state) => state.addStage);
  const removeStage = useBoardStageStore((state) => state.removeStage);
  const toggleNodeInStage = useBoardStageStore(
    (state) => state.toggleNodeInStage,
  );
  const toggleItemInStage = useBoardStageStore(
    (state) => state.toggleItemInStage,
  );
  const hierarchyConfigs = useHierarchyStore((state) => state.configsByBookId);
  const hierarchyConfig =
    (book ? hierarchyConfigs[book.id] : undefined) ?? DEFAULT_HIERARCHY_CONFIG;

  const bookStages = useMemo(
    () => (book ? stageByBook[book.id]?.stages : undefined) ?? DEFAULT_STAGES,
    [book, stageByBook],
  );
  const bookNodeStageMap = useMemo(() => {
    const result: Record<string, string[]> = {};
    if (!book) return result;
    const entry = stageByBook[book.id];
    if (!entry) return result;
    for (const bn of boardNodes) {
      const itemKey = makeStageItemKey(bn.refType, bn.refId);
      const fromItem = entry.itemStages?.[itemKey] ?? [];
      const fromLegacyNode = entry.nodeStages[bn.id] ?? [];
      if (fromItem.length > 0 || fromLegacyNode.length > 0) {
        result[bn.id] = Array.from(new Set([...fromItem, ...fromLegacyNode]));
      }
    }
    return result;
  }, [book, stageByBook, boardNodes]);

  const ensureBoardNodesForRecords = useBookStore(
    (state) => state.ensureBoardNodesForRecords,
  );
  const updateBoardNodePositionsLocal = useBookStore(
    (state) => state.updateBoardNodePositionsLocal,
  );
  const persistBoardNodes = useBookStore((state) => state.persistBoardNodes);
  const createBoardEdge = useBookStore((state) => state.createBoardEdge);
  const updateBoardEdge = useBookStore((state) => state.updateBoardEdge);
  const deleteBoardEdge = useBookStore((state) => state.deleteBoardEdge);
  const createEntity = useBookStore((state) => state.createEntity);
  const updateEntity = useBookStore((state) => state.updateEntity);
  const deleteEntity = useBookStore((state) => state.deleteEntity);
  const createForeshadowing = useBookStore(
    (state) => state.createForeshadowing,
  );
  const updateForeshadowing = useBookStore(
    (state) => state.updateForeshadowing,
  );
  const deleteForeshadowing = useBookStore(
    (state) => state.deleteForeshadowing,
  );
  const refreshTrash = useBookStore((state) => state.refreshTrash);

  const openDrawerAndFocus = useUiStore((state) => state.openDrawerAndFocus);
  const pendingBoardFocus = useUiStore((state) => state.pendingBoardFocus);
  const clearPendingBoardFocus = useUiStore(
    (state) => state.clearPendingBoardFocus,
  );
  const triggerTrashFly = useUiStore((state) => state.triggerTrashFly);
  const showToast = useUiStore((state) => state.showToast);

  const [filter, setFilter] = useState<BoardFilterId>('all');
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  // 白板分区：all（全书） | vol:<l1>（按大纲卷） | ch:<chapterId>（按大纲章节） | stage:<stageId>（按自定义阶段）
  const [scopeKey, setScopeKey] = useState<string>('all');
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [surfacePopoverOpen, setSurfacePopoverOpen] = useState(false);
  const [boardSurface, setBoardSurface] =
    useState<BoardSurfaceConfig>(loadBoardSurface);

  const updateBoardSurface = (patch: Partial<BoardSurfaceConfig>) => {
    setBoardSurface((prev) => {
      const next = { ...prev, ...patch };
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(BOARD_SURFACE_KEY, JSON.stringify(next));
      }
      return next;
    });
  };

  const resolvedBoardBg =
    boardSurface.bgPreset === 'custom' && boardSurface.customColor
      ? boardSurface.customColor
      : BOARD_BG_OPTIONS.find((o) => o.id === boardSurface.bgPreset)?.cssVar ??
        'var(--bg-base)';

  // 多白板与双链关系状态（多白板列表已复用左侧边栏）
  const multiBoardsByBook = useMultiBoardStore((s) => s.byBookId);
  const setActiveBoard = useMultiBoardStore((s) => s.setActiveBoard);
  const setBoardItems = useMultiBoardStore((s) => s.setBoardItems);
  const addBoardItem = useMultiBoardStore((s) => s.addBoardItem);
  const removeBoardItem = useMultiBoardStore((s) => s.removeBoardItem);
  const setNodeSize = useMultiBoardStore((s) => s.setNodeSize);
  const setEdgeArrowMode = useMultiBoardStore((s) => s.setEdgeArrowMode);
  const addGroupFrame = useMultiBoardStore((s) => s.addGroupFrame);
  const updateGroupFrame = useMultiBoardStore((s) => s.updateGroupFrame);
  const deleteGroupFrame = useMultiBoardStore((s) => s.deleteGroupFrame);
  const setBoardIsolatedLinks = useMultiBoardStore(
    (s) => s.setBoardIsolatedLinks,
  );
  const addLocalEdge = useMultiBoardStore((s) => s.addLocalEdge);
  const updateLocalEdge = useMultiBoardStore((s) => s.updateLocalEdge);
  const deleteLocalEdge = useMultiBoardStore((s) => s.deleteLocalEdge);
  const duplicateBoard = useMultiBoardStore((s) => s.duplicateBoard);
  const entityLinksByBook = useEntityLinkStore((s) => s.byBookId);
  const codexMetaByBook = useCodexMetaStore((s) => s.byBookId);
  const codexMeta = book ? codexMetaByBook[book.id] : undefined;
  const addEntityLink = useEntityLinkStore((s) => s.addLink);
  const updateEntityLinkStyle = useEntityLinkStore((s) => s.updateLinkStyle);
  const removeEntityLink = useEntityLinkStore((s) => s.removeLink);
  const boardItemPickerNonce = useUiStore((s) => s.boardItemPickerNonce);
  const clearBoardItemPicker = useUiStore((s) => s.clearBoardItemPicker);

  const bookBoards = useMemo<WhiteboardTab[]>(
    () => (book ? multiBoardsByBook[book.id]?.boards : undefined) ?? [DEFAULT_BOARD],
    [book, multiBoardsByBook],
  );
  const savedNodeSizes = useMemo<
    Record<string, { width: number; height: number }>
  >(
    () => (book ? multiBoardsByBook[book.id]?.nodeSizes : undefined) ?? {},
    [book, multiBoardsByBook],
  );
  const savedEdgeArrowModes = useMemo<Record<string, EdgeArrowMode>>(
    () => (book ? multiBoardsByBook[book.id]?.edgeArrowModes : undefined) ?? {},
    [book, multiBoardsByBook],
  );
  const activeBoardId =
    (book ? multiBoardsByBook[book.id]?.activeBoardId : undefined) ?? 'default';
  const activeBoard =
    bookBoards.find((b) => b.id === activeBoardId) ?? bookBoards[0] ?? DEFAULT_BOARD;
  const isIsolatedBoard =
    activeBoard.mode === 'curated' && Boolean(activeBoard.isolatedLinks);
  const activeBoardLocalEdges = useMemo(
    () =>
      book
        ? (multiBoardsByBook[book.id]?.localEdges ?? []).filter(
            (e) => e.boardId === activeBoard.id,
          )
        : [],
    [book, multiBoardsByBook, activeBoard.id],
  );
  const activeBoardGroups = useMemo(
    () =>
      (book ? multiBoardsByBook[book.id]?.groups : undefined)?.filter(
        (g) => g.boardId === activeBoard.id,
      ) ?? [],
    [book, multiBoardsByBook, activeBoard.id],
  );

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [itemPickerOpen, setItemPickerOpen] = useState(false);

  // 响应从设定集/阶段演变/谱系图谱发来的「跳转到指定白板并定位卡片」请求
  useEffect(() => {
    if (!pendingBoardFocus || !book) return;
    const targetBoard = bookBoards.find(
      (b) => b.id === pendingBoardFocus.boardId,
    );
    if (targetBoard && targetBoard.id !== activeBoardId) {
      setActiveBoard(book.id, targetBoard.id);
    }
    if (pendingBoardFocus.entityId) {
      setFilter('all');
      setScopeKey('all');
      const targetNode = boardNodes.find(
        (bn) =>
          bn.refType === 'entity' && bn.refId === pendingBoardFocus.entityId,
      );
      if (targetNode) {
        setFocusedNodeId(targetNode.id);
        setSelectedNodeIds([targetNode.id]);
        setTimeout(() => {
          void fitView({
            nodes: [{ id: targetNode.id }],
            padding: 0.9,
            maxZoom: 1.05,
            duration: fitDuration,
          });
        }, 120);
      }
    }
    clearPendingBoardFocus();
  }, [
    pendingBoardFocus,
    book,
    bookBoards,
    activeBoardId,
    setActiveBoard,
    boardNodes,
    fitView,
    fitDuration,
    clearPendingBoardFocus,
  ]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
    refType: 'entity' | 'foreshadowing';
    refId: string;
    category: StoryCardCategory;
    title: string;
  } | null>(null);
  const [selectionContextMenu, setSelectionContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu && !selectionContextMenu) return;
    const close = () => {
      setContextMenu(null);
      setSelectionContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu, selectionContextMenu]);

  useEffect(() => {
    if (boardItemPickerNonce > 0) {
      setItemPickerOpen(true);
      clearBoardItemPicker();
    }
  }, [boardItemPickerNonce, clearBoardItemPicker]);

  // 编辑连线弹窗状态
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [edgeLabelInput, setEdgeLabelInput] = useState('');
  const [edgeStyleInput, setEdgeStyleInput] = useState<'solid' | 'dashed'>(
    'solid',
  );
  const [edgeArrowInput, setEdgeArrowInput] = useState<EdgeArrowMode>('end');

  // 快速新增节点弹窗状态
  const [addingKind, setAddingKind] = useState<StoryCardCategory | null>(null);
  const [newName, setNewName] = useState('');
  const [newMeta, setNewMeta] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // 300ms 画布拖拽防抖落盘
  const dirtyNodeIdsRef = useRef<Set<string>>(new Set());
  const dragTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushDirtyNodes = useCallback(() => {
    if (dragTimerRef.current) {
      clearTimeout(dragTimerRef.current);
      dragTimerRef.current = null;
    }
    const ids = Array.from(dirtyNodeIdsRef.current);
    if (ids.length > 0) {
      dirtyNodeIdsRef.current.clear();
      void persistBoardNodes(ids);
    }
  }, [persistBoardNodes]);

  const scheduleNodePersist = useCallback(
    (ids: string[]) => {
      for (const id of ids) {
        dirtyNodeIdsRef.current.add(id);
      }
      if (dragTimerRef.current) {
        clearTimeout(dragTimerRef.current);
      }
      dragTimerRef.current = setTimeout(() => {
        flushDirtyNodes();
      }, DRAG_DEBOUNCE_MS);
    },
    [flushDirtyNodes],
  );

  // 自动将新增的 entities 和 foreshadowings 映射为白板节点
  useEffect(() => {
    void ensureBoardNodesForRecords();
  }, [entities.length, foreshadowings.length, ensureBoardNodesForRecords]);

  useEffect(() => {
    return () => {
      flushDirtyNodes();
    };
  }, [flushDirtyNodes]);

  const entityMap = useMemo(
    () => new Map(entities.map((e) => [e.id, e])),
    [entities],
  );
  const foreshadowMap = useMemo(
    () => new Map(foreshadowings.map((f) => [f.id, f])),
    [foreshadowings],
  );
  const chapterMap = useMemo(
    () => new Map(chapters.map((c) => [c.id, c])),
    [chapters],
  );

  // 打开右侧抽屉查看对应实体或伏笔
  const handleInspectNode = useCallback(
    (
      refType: 'entity' | 'foreshadowing',
      category: StoryCardCategory,
      refId: string,
    ) => {
      if (refType === 'foreshadowing' || category === 'foreshadowing') {
        openDrawerAndFocus('foreshadow', refId);
      } else {
        openDrawerAndFocus(category, refId);
      }
    },
    [openDrawerAndFocus],
  );

  const handleOpenEdgeModal = useCallback(
    (edgeId: string) => {
      if (edgeId.startsWith('local-edge-')) {
        const localId = edgeId.slice('local-edge-'.length);
        const found = activeBoardLocalEdges.find((e) => e.id === localId);
        if (!found) return;
        setEditingEdgeId(edgeId);
        setEdgeLabelInput(found.label);
        setEdgeStyleInput(found.lineStyle);
        setEdgeArrowInput(found.arrowMode ?? 'end');
        return;
      }
      if (edgeId.startsWith('codex-link-')) {
        const linkId = edgeId.slice('codex-link-'.length);
        const list = book ? (entityLinksByBook[book.id] ?? []) : [];
        const link = list.find((l) => l.id === linkId);
        if (!link) return;
        setEditingEdgeId(edgeId);
        setEdgeLabelInput(link.relationLabel);
        setEdgeStyleInput(link.lineStyle ?? 'solid');
        setEdgeArrowInput(link.arrowMode ?? 'end');
        return;
      }
      const target = boardEdges.find((e) => e.id === edgeId);
      if (!target) return;
      setEditingEdgeId(target.id);
      setEdgeLabelInput(target.label);
      setEdgeStyleInput(target.lineStyle);
      setEdgeArrowInput(savedEdgeArrowModes[target.id] ?? 'end');
    },
    [activeBoardLocalEdges, boardEdges, book, entityLinksByBook, savedEdgeArrowModes],
  );

  // 整理大纲一级分卷列表供白板联动筛选
  const volumeNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of chapters) {
      const l1 = parseVolumeHierarchy(ch.volumeName, hierarchyConfig).l1;
      if (!seen.has(l1)) {
        seen.add(l1);
        list.push(l1);
      }
    }
    return list;
  }, [chapters, hierarchyConfig]);

  // 计算筛选后的可见节点 ID 集合（叠加「多白板选入」+「大纲范围 / 独立阶段」+「分类 / 伏笔链」三重过滤）
  const visibleNodeIdSet = useMemo(() => {
    const curatedKeySet =
      activeBoard.mode === 'curated'
        ? new Set(activeBoard.includedItemKeys)
        : null;

    const validNodes = boardNodes.filter((n) => {
      if (n.refType === 'entity' && !entityMap.has(n.refId)) return false;
      if (n.refType === 'foreshadowing' && !foreshadowMap.has(n.refId)) {
        return false;
      }
      if (curatedKeySet) {
        const key = makeStageItemKey(n.refType, n.refId);
        if (!curatedKeySet.has(key)) return false;
      }
      return n.refType === 'entity' || n.refType === 'foreshadowing';
    });

    // 1. 先按大纲范围或剧情阶段收窄画布，防止卡片过多杂乱
    let scopedNodes = validNodes;
    if (scopeKey.startsWith('vol:') || scopeKey.startsWith('ch:')) {
      const targetChapters = scopeKey.startsWith('vol:')
        ? chapters.filter(
            (ch) =>
              parseVolumeHierarchy(ch.volumeName, hierarchyConfig).l1 ===
              scopeKey.slice(4),
          )
        : chapters.filter((ch) => ch.id === scopeKey.slice(3));

      const targetChapterIds = new Set(targetChapters.map((c) => c.id));
      const combinedText = targetChapters
        .map(
          (c) =>
            `${c.title} ${c.summary} ${extractPlainTextFromTipTap(c.contentJson)}`,
        )
        .join(' ');
      const pinEntityIds = new Set<string>();
      for (const ch of targetChapters) {
        if (!ch.primaryPinId) continue;
        const pin = mapPins.find((p) => p.id === ch.primaryPinId);
        if (pin?.entityId) pinEntityIds.add(pin.entityId);
      }

      const matchedFsIds = new Set<string>();
      const matchedEntityIds = new Set<string>(pinEntityIds);

      for (const fs of foreshadowings) {
        if (
          (fs.plantedChapterId && targetChapterIds.has(fs.plantedChapterId)) ||
          (fs.resolvedChapterId && targetChapterIds.has(fs.resolvedChapterId))
        ) {
          matchedFsIds.add(fs.id);
          for (const entId of fs.linkedEntityIds) {
            matchedEntityIds.add(entId);
          }
        }
      }

      for (const ent of entities) {
        if (
          combinedText.includes(ent.name) ||
          ent.aliases.some((a) => a.trim().length > 0 && combinedText.includes(a))
        ) {
          matchedEntityIds.add(ent.id);
        }
      }

      scopedNodes = validNodes.filter((n) =>
        n.refType === 'foreshadowing'
          ? matchedFsIds.has(n.refId)
          : matchedEntityIds.has(n.refId),
      );
    } else if (scopeKey.startsWith('stage:')) {
      const stageId = scopeKey.slice(6);
      scopedNodes = validNodes.filter((n) => {
        const assigned = bookNodeStageMap[n.id];
        return assigned ? assigned.includes(stageId) : false;
      });
    }

    if (filter === 'all') {
      return new Set(scopedNodes.map((n) => n.id));
    }

    if (filter === 'unresolved_chain') {
      const scopedSet = new Set(scopedNodes.map((n) => n.id));
      const seedIds = scopedNodes
        .filter((n) => {
          if (n.refType !== 'foreshadowing') return false;
          const fs = foreshadowMap.get(n.refId);
          return fs !== undefined && fs.status !== 'resolved';
        })
        .map((n) => n.id);

      const adj = new Map<string, string[]>();
      for (const edge of boardEdges) {
        if (
          !scopedSet.has(edge.sourceNodeId) ||
          !scopedSet.has(edge.targetNodeId)
        ) {
          continue;
        }
        const sList = adj.get(edge.sourceNodeId) ?? [];
        sList.push(edge.targetNodeId);
        adj.set(edge.sourceNodeId, sList);

        const tList = adj.get(edge.targetNodeId) ?? [];
        tList.push(edge.sourceNodeId);
        adj.set(edge.targetNodeId, tList);
      }

      const visited = new Set<string>(seedIds);
      const queue = [...seedIds];
      while (queue.length > 0) {
        const curr = queue.shift();
        if (!curr) continue;
        const neighbors = adj.get(curr) ?? [];
        for (const next of neighbors) {
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }
      return visited;
    }

    return new Set(
      scopedNodes
        .filter((n) => {
          if (filter === 'foreshadowing') {
            return n.refType === 'foreshadowing';
          }
          if (n.refType !== 'entity') return false;
          return entityMap.get(n.refId)?.kind === filter;
        })
        .map((n) => n.id),
    );
  }, [
    boardNodes,
    boardEdges,
    activeBoard,
    entityMap,
    foreshadowMap,
    filter,
    scopeKey,
    chapters,
    hierarchyConfig,
    mapPins,
    foreshadowings,
    entities,
    bookNodeStageMap,
  ]);

  // 计算当前白板可见的设定双链边（开启「本板独立连线」时与全局双链隔离）
  const visibleCodexLinkEdges = useMemo(() => {
    if (isIsolatedBoard) return [];
    const bookEntityLinks = book ? (entityLinksByBook[book.id] ?? []) : [];
    if (bookEntityLinks.length === 0) return [];
    const nodeIdByEntityId = new Map<string, string>();
    for (const bn of boardNodes) {
      if (bn.refType === 'entity' && visibleNodeIdSet.has(bn.id)) {
        nodeIdByEntityId.set(bn.refId, bn.id);
      }
    }
    const list: Array<{
      edgeId: string;
      sourceNodeId: string;
      targetNodeId: string;
      link: (typeof bookEntityLinks)[number];
    }> = [];
    for (const link of bookEntityLinks) {
      const sourceNodeId = nodeIdByEntityId.get(link.sourceEntityId);
      const targetNodeId = nodeIdByEntityId.get(link.targetEntityId);
      if (!sourceNodeId || !targetNodeId) continue;
      list.push({
        edgeId: `codex-link-${link.id}`,
        sourceNodeId,
        targetNodeId,
        link,
      });
    }
    return list;
  }, [isIsolatedBoard, book, entityLinksByBook, boardNodes, visibleNodeIdSet]);

  // 计算「聚焦溯源」1 跳直接邻居与关联边（独立模式读本板专属连线，同步模式读全局连线+设定双链）
  const focusInfo = useMemo(() => {
    if (!focusedNodeId || !visibleNodeIdSet.has(focusedNodeId)) {
      return null;
    }
    const neighborIds = new Set<string>();
    const edgeIds = new Set<string>();

    if (isIsolatedBoard) {
      for (const edge of activeBoardLocalEdges) {
        if (
          !visibleNodeIdSet.has(edge.sourceNodeId) ||
          !visibleNodeIdSet.has(edge.targetNodeId)
        ) {
          continue;
        }
        const eid = `local-edge-${edge.id}`;
        if (edge.sourceNodeId === focusedNodeId) {
          neighborIds.add(edge.targetNodeId);
          edgeIds.add(eid);
        } else if (edge.targetNodeId === focusedNodeId) {
          neighborIds.add(edge.sourceNodeId);
          edgeIds.add(eid);
        }
      }
      return { focusedNodeId, neighborIds, edgeIds };
    }

    for (const edge of boardEdges) {
      if (
        !visibleNodeIdSet.has(edge.sourceNodeId) ||
        !visibleNodeIdSet.has(edge.targetNodeId)
      ) {
        continue;
      }
      if (edge.sourceNodeId === focusedNodeId) {
        neighborIds.add(edge.targetNodeId);
        edgeIds.add(edge.id);
      } else if (edge.targetNodeId === focusedNodeId) {
        neighborIds.add(edge.sourceNodeId);
        edgeIds.add(edge.id);
      }
    }

    for (const cEdge of visibleCodexLinkEdges) {
      if (cEdge.sourceNodeId === focusedNodeId) {
        neighborIds.add(cEdge.targetNodeId);
        edgeIds.add(cEdge.edgeId);
      } else if (cEdge.targetNodeId === focusedNodeId) {
        neighborIds.add(cEdge.sourceNodeId);
        edgeIds.add(cEdge.edgeId);
      }
    }

    return { focusedNodeId, neighborIds, edgeIds };
  }, [
    focusedNodeId,
    isIsolatedBoard,
    activeBoardLocalEdges,
    boardEdges,
    visibleCodexLinkEdges,
    visibleNodeIdSet,
  ]);

  const handleInlineCardSave = useCallback(
    async (params: {
      refType: 'entity' | 'foreshadowing';
      refId: string;
      title: string;
      subtitle: string;
      description: string;
    }) => {
      if (params.refType === 'entity') {
        await updateEntity(params.refId, {
          name: params.title,
          summary: params.subtitle,
          detailsMd: params.description,
        });
      } else {
        await updateForeshadowing(params.refId, {
          title: params.title,
          excerpt: params.description,
        });
      }
      showToast('已同步保存卡片修改');
    },
    [showToast, updateEntity, updateForeshadowing],
  );

  const handleCardResizeEnd = useCallback(
    (boardNodeId: string, width: number, height: number) => {
      if (!book) return;
      setNodeSize(book.id, boardNodeId, width, height);
    },
    [book, setNodeSize],
  );

  // 本地受控节点态：拖拽期间直接由 applyNodeChanges 增量更新单个节点，保持其余节点引用不变，彻底消除黏滞感与闪烁
  const [flowNodes, setFlowNodes] = useState<BoardFlowNode[]>([]);
  const draggingIdsRef = useRef<Set<string>>(new Set());
  const nodeMeasuredRef = useRef<
    Map<string, { width?: number; height?: number }>
  >(new Map());
  const groupDragBaseRef = useRef<
    Record<
      string,
      {
        origX: number;
        origY: number;
        childOrigins: Array<{ id: string; x: number; y: number }>;
      }
    >
  >({});

  // 映射为 React Flow Nodes（底部分组框 + 卡片单一数据源）
  const baseFlowNodes: BoardFlowNode[] = useMemo(() => {
    const selectedSet = new Set(selectedNodeIds);
    const result: BoardFlowNode[] = [];

    // 1. 先放入当前白板的视觉归类分组框（位于卡片底层，不污染设定集）
    for (const grp of activeBoardGroups) {
      const nodeId = `group-${grp.id}`;
      result.push({
        id: nodeId,
        type: 'groupFrame',
        position: { x: grp.x, y: grp.y },
        selected: selectedSet.has(nodeId),
        zIndex: -10,
        style: { width: grp.width, height: grp.height },
        data: {
          groupId: grp.id,
          title: grp.title,
          colorToken: grp.colorToken,
          onRename: (gid, title) => {
            if (book) updateGroupFrame(book.id, gid, { title });
          },
          onChangeColor: (gid, colorToken) => {
            if (book) updateGroupFrame(book.id, gid, { colorToken });
          },
          onResizeEnd: (gid, width, height) => {
            if (book) updateGroupFrame(book.id, gid, { width, height });
          },
          onDelete: (gid) => {
            if (book) {
              deleteGroupFrame(book.id, gid);
              showToast('已解散分组框（卡片与设定保留）');
            }
          },
        },
      });
    }

    for (const bn of boardNodes) {
      if (!visibleNodeIdSet.has(bn.id)) continue;

      const isFocused = focusInfo?.focusedNodeId === bn.id;
      const isNeighbor = focusInfo?.neighborIds.has(bn.id) ?? false;
      const isDimmed = focusInfo !== null && !isFocused && !isNeighbor;
      const customSize = savedNodeSizes[bn.id];

      if (bn.refType === 'entity') {
        const entity = entityMap.get(bn.refId);
        if (!entity) continue;

        const customCat = resolveEntityCategory(codexMeta, entity);
        const customStyle = COLOR_TOKEN_STYLES[customCat.colorToken];
        const edgeCount = isIsolatedBoard
          ? activeBoardLocalEdges.filter(
              (e) => e.sourceNodeId === bn.id || e.targetNodeId === bn.id,
            ).length
          : boardEdges.filter(
              (e) => e.sourceNodeId === bn.id || e.targetNodeId === bn.id,
            ).length +
            visibleCodexLinkEdges.filter(
              (e) => e.sourceNodeId === bn.id || e.targetNodeId === bn.id,
            ).length;

        const activeFilterStageId = scopeKey.startsWith('stage:')
          ? scopeKey.slice(6)
          : scopeKey.startsWith('ch:')
            ? (findStageForChapter(
                bookStages,
                book ? stageByBook[book.id]?.stageChapterIds : undefined,
                scopeKey.slice(3),
              )?.id ?? null)
            : null;
        const stageEvo =
          activeFilterStageId && book
            ? resolveStageEvolution(
                bookStages,
                stageByBook[book.id]?.itemStageEvolutions,
                stageByBook[book.id]?.itemStageNotes,
                makeStageItemKey('entity', entity.id),
                activeFilterStageId,
              )
            : null;

        result.push({
          id: bn.id,
          type: 'storyCard',
          position: { x: bn.x, y: bn.y },
          selected: selectedSet.has(bn.id),
          zIndex: 10,
          style: customSize
            ? { width: customSize.width, height: customSize.height }
            : { width: 244 },
          data: {
            boardNodeId: bn.id,
            refType: 'entity',
            refId: entity.id,
            category: entity.kind,
            customCategoryLabel: customCat.label,
            customAccentColor: customStyle.color,
            customAccentBg: customStyle.bg,
            customIcon:
              codexMeta?.itemIconMap?.[`entity:${entity.id}`] ?? customCat.icon,
            imageUrl: codexMeta?.entityImageMap?.[entity.id],
            stageStatusBadge: stageEvo?.status || undefined,
            title: entity.name,
            subtitle: stageEvo?.roleOverride || entity.summary,
            description: stageEvo?.note
              ? `[${stageEvo.sourceStageName}] ${stageEvo.note}${entity.detailsMd ? `\n${entity.detailsMd}` : ''}`
              : entity.detailsMd || entity.summary,
            footerLeft:
              entity.tags.length > 0
                ? entity.tags.slice(0, 2).join(' · ')
                : entity.aliases[0]
                  ? `别名：${entity.aliases[0]}`
                  : '世界观词条',
            footerRight: `${edgeCount} 条关联`,
            isFocused,
            isNeighbor,
            isDimmed,
            onInspect: handleInspectNode,
            onInlineSave: handleInlineCardSave,
            onResizeEnd: handleCardResizeEnd,
          },
        });
      } else if (bn.refType === 'foreshadowing') {
        const fs = foreshadowMap.get(bn.refId);
        if (!fs) continue;

        const plantedCh = fs.plantedChapterId
          ? chapterMap.get(fs.plantedChapterId)
          : null;
        const edgeCount = isIsolatedBoard
          ? activeBoardLocalEdges.filter(
              (e) => e.sourceNodeId === bn.id || e.targetNodeId === bn.id,
            ).length
          : boardEdges.filter(
              (e) => e.sourceNodeId === bn.id || e.targetNodeId === bn.id,
            ).length;

        result.push({
          id: bn.id,
          type: 'storyCard',
          position: { x: bn.x, y: bn.y },
          selected: selectedSet.has(bn.id),
          zIndex: 10,
          style: customSize
            ? { width: customSize.width, height: customSize.height }
            : { width: 244 },
          data: {
            boardNodeId: bn.id,
            refType: 'foreshadowing',
            refId: fs.id,
            category: 'foreshadowing',
            title: fs.title,
            subtitle: plantedCh ? `埋设于 ${plantedCh.title}` : '未绑定章节',
            description: fs.excerpt,
            footerLeft: fs.note || '双击编辑 · 拖拽四角缩放',
            footerRight: `${edgeCount} 条关联`,
            foreshadowStatus: fs.status,
            isFocused,
            isNeighbor,
            isDimmed,
            onInspect: handleInspectNode,
            onInlineSave: handleInlineCardSave,
            onResizeEnd: handleCardResizeEnd,
          },
        });
      }
    }

    return result;
  }, [
    activeBoardGroups,
    book,
    selectedNodeIds,
    boardNodes,
    boardEdges,
    isIsolatedBoard,
    activeBoardLocalEdges,
    visibleCodexLinkEdges,
    codexMeta,
    savedNodeSizes,
    visibleNodeIdSet,
    focusInfo,
    entityMap,
    foreshadowMap,
    chapterMap,
    scopeKey,
    bookStages,
    stageByBook,
    handleInspectNode,
    handleInlineCardSave,
    handleCardResizeEnd,
    updateGroupFrame,
    deleteGroupFrame,
    showToast,
  ]);

  // 将 store 派生的 baseFlowNodes 同步至 flowNodes（保留已有 measured 与拖拽中节点的实时坐标）
  useEffect(() => {
    setFlowNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return baseFlowNodes.map((node) => {
        const old = prevById.get(node.id);
        const measured = old?.measured ?? nodeMeasuredRef.current.get(node.id);
        const isDragging = draggingIdsRef.current.has(node.id);
        if (isDragging && old) {
          return {
            ...node,
            position: old.position,
            dragging: true,
            ...(measured ? { measured } : {}),
          };
        }
        return measured ? { ...node, measured } : node;
      });
    });
  }, [baseFlowNodes]);

  // 映射为 React Flow Edges（叠加设定双链关系自动投影）
  const flowEdges: RelationEdgeType[] = useMemo(() => {
    const buildMarkers = (arrowMode: EdgeArrowMode, color: string, size = 16) => {
      const marker = {
        type: MarkerType.ArrowClosed,
        width: size,
        height: size,
        color,
      };
      return {
        markerStart:
          arrowMode === 'start' || arrowMode === 'both' ? marker : undefined,
        markerEnd:
          arrowMode === 'end' || arrowMode === 'both' ? marker : undefined,
      };
    };

    if (isIsolatedBoard) {
      return activeBoardLocalEdges
        .filter(
          (edge) =>
            visibleNodeIdSet.has(edge.sourceNodeId) &&
            visibleNodeIdSet.has(edge.targetNodeId),
        )
        .map((edge) => {
          const eid = `local-edge-${edge.id}`;
          const isHighlighted = focusInfo?.edgeIds.has(eid) ?? false;
          const isDimmed = focusInfo !== null && !isHighlighted;
          const strokeColor = isHighlighted
            ? 'var(--text-primary)'
            : edge.lineStyle === 'dashed'
              ? 'var(--color-fs)'
              : 'var(--border-strong)';
          const markers = buildMarkers(edge.arrowMode ?? 'end', strokeColor, 16);
          return {
            id: eid,
            source: edge.sourceNodeId,
            target: edge.targetNodeId,
            type: 'relation',
            animated: isHighlighted && edge.lineStyle === 'dashed',
            ...markers,
            data: {
              label: edge.label,
              lineStyle: edge.lineStyle,
              isHighlighted,
              isDimmed,
              onEditEdge: handleOpenEdgeModal,
            },
          };
        });
    }

    const baseEdges: RelationEdgeType[] = boardEdges
      .filter(
        (edge) =>
          visibleNodeIdSet.has(edge.sourceNodeId) &&
          visibleNodeIdSet.has(edge.targetNodeId),
      )
      .map((edge) => {
        const isHighlighted = focusInfo?.edgeIds.has(edge.id) ?? false;
        const isDimmed = focusInfo !== null && !isHighlighted;
        const strokeColor = isHighlighted
          ? 'var(--text-primary)'
          : edge.lineStyle === 'dashed'
            ? 'var(--color-fs)'
            : 'var(--border-strong)';
        const arrowMode = savedEdgeArrowModes[edge.id] ?? 'end';
        const markers = buildMarkers(arrowMode, strokeColor, 16);
        return {
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          type: 'relation',
          animated: isHighlighted && edge.lineStyle === 'dashed',
          ...markers,
          data: {
            label: edge.label,
            lineStyle: edge.lineStyle,
            isHighlighted,
            isDimmed,
            onEditEdge: handleOpenEdgeModal,
          },
        };
      });

    // 自动投影设定集中的双链关系（支持点击卡片高亮、自定义实线/虚线、四态箭头）
    for (const cEdge of visibleCodexLinkEdges) {
      const { edgeId, sourceNodeId, targetNodeId, link } = cEdge;
      const isHighlighted = focusInfo?.edgeIds.has(edgeId) ?? false;
      const isDimmed = focusInfo !== null && !isHighlighted;
      const linkStyle = link.lineStyle ?? 'solid';
      const arrowMode = link.arrowMode ?? 'end';
      const strokeColor = isHighlighted
        ? 'var(--text-primary)'
        : linkStyle === 'dashed'
          ? 'var(--color-fs)'
          : 'var(--border-strong)';
      const markers = buildMarkers(arrowMode, strokeColor, 16);
      baseEdges.push({
        id: edgeId,
        source: sourceNodeId,
        target: targetNodeId,
        type: 'relation',
        animated: isHighlighted && linkStyle === 'dashed',
        ...markers,
        data: {
          label: link.relationLabel,
          lineStyle: linkStyle,
          isHighlighted,
          isDimmed,
          onEditEdge: handleOpenEdgeModal,
        },
      });
    }

    return baseEdges;
  }, [
    isIsolatedBoard,
    activeBoardLocalEdges,
    boardEdges,
    visibleCodexLinkEdges,
    savedEdgeArrowModes,
    visibleNodeIdSet,
    focusInfo,
    handleOpenEdgeModal,
  ]);

  const handleNodesChange: OnNodesChange<BoardFlowNode> = useCallback(
    (changes) => {
      // 0. 缓存节点实测尺寸（防止同步重建时丢失 measured）
      const dimChanges = changes.getByType('dimensions');
      if (dimChanges.length > 0) {
        for (const ch of dimChanges) {
          if (ch.dimensions) {
            nodeMeasuredRef.current.set(ch.id, ch.dimensions);
          }
        }
      }

      // 1. 同步 Ctrl+拖动框选 / 多选状态
      const selectChanges = changes.getByType('select');
      if (selectChanges.length > 0) {
        setSelectedNodeIds((prev) => {
          const next = new Set(prev);
          for (const ch of selectChanges) {
            if (ch.selected) next.add(ch.id);
            else next.delete(ch.id);
          }
          return Array.from(next);
        });
      }

      // 2. 先通过 React Flow 原生增量 applyNodeChanges 立即更新受影响节点（零黏滞感）
      const positionChanges = changes.getByType('position');
      const groupChildMoveMap = new Map<string, { x: number; y: number }>();
      const commitPositions: Array<{ id: string; x: number; y: number }> = [];
      const commitGroups: Array<{ id: string; x: number; y: number }> = [];

      for (const change of positionChanges) {
        if (change.id.startsWith('group-') && book) {
          const gid = change.id.slice('group-'.length);
          if (change.dragging === true) {
            draggingIdsRef.current.add(change.id);
            if (!change.position) continue;
            let base = groupDragBaseRef.current[gid];
            if (!base) {
              const prevGrp = activeBoardGroups.find((g) => g.id === gid);
              if (prevGrp) {
                const childOrigins: Array<{ id: string; x: number; y: number }> = [];
                for (const bn of boardNodes) {
                  if (!visibleNodeIdSet.has(bn.id)) continue;
                  const sz = savedNodeSizes[bn.id] ?? { width: 244, height: 150 };
                  const cx = bn.x + sz.width / 2;
                  const cy = bn.y + sz.height / 2;
                  if (
                    cx >= prevGrp.x &&
                    cx <= prevGrp.x + prevGrp.width &&
                    cy >= prevGrp.y &&
                    cy <= prevGrp.y + prevGrp.height
                  ) {
                    childOrigins.push({ id: bn.id, x: bn.x, y: bn.y });
                    draggingIdsRef.current.add(bn.id);
                  }
                }
                base = { origX: prevGrp.x, origY: prevGrp.y, childOrigins };
                groupDragBaseRef.current[gid] = base;
              }
            }
            if (base) {
              const dx = change.position.x - base.origX;
              const dy = change.position.y - base.origY;
              for (const child of base.childOrigins) {
                groupChildMoveMap.set(child.id, {
                  x: child.x + dx,
                  y: child.y + dy,
                });
              }
            }
          } else if (change.dragging === false) {
            draggingIdsRef.current.delete(change.id);
            const base = groupDragBaseRef.current[gid];
            const finalPos = change.position;
            if (finalPos) {
              commitGroups.push({
                id: gid,
                x: Math.round(finalPos.x),
                y: Math.round(finalPos.y),
              });
              if (base) {
                const dx = finalPos.x - base.origX;
                const dy = finalPos.y - base.origY;
                for (const child of base.childOrigins) {
                  draggingIdsRef.current.delete(child.id);
                  commitPositions.push({
                    id: child.id,
                    x: Math.round(child.x + dx),
                    y: Math.round(child.y + dy),
                  });
                }
              }
            } else if (base) {
              for (const child of base.childOrigins) {
                draggingIdsRef.current.delete(child.id);
              }
            }
            delete groupDragBaseRef.current[gid];
          }
          continue;
        }

        if (change.dragging === true) {
          draggingIdsRef.current.add(change.id);
        } else if (change.dragging === false) {
          draggingIdsRef.current.delete(change.id);
          if (change.position) {
            commitPositions.push({
              id: change.id,
              x: Math.round(change.position.x),
              y: Math.round(change.position.y),
            });
          }
        } else if (change.position && !draggingIdsRef.current.has(change.id)) {
          commitPositions.push({
            id: change.id,
            x: Math.round(change.position.x),
            y: Math.round(change.position.y),
          });
        }
      }

      const posUpdateMap = new Map<
        string,
        { position?: { x: number; y: number }; dragging?: boolean }
      >();
      for (const ch of positionChanges) {
        posUpdateMap.set(ch.id, {
          position: ch.position,
          dragging: ch.dragging,
        });
      }
      const dimUpdateMap = new Map<
        string,
        { width?: number; height?: number }
      >();
      for (const ch of dimChanges) {
        if (ch.dimensions) dimUpdateMap.set(ch.id, ch.dimensions);
      }
      const selUpdateMap = new Map<string, boolean>();
      for (const ch of selectChanges) {
        selUpdateMap.set(ch.id, ch.selected);
      }

      if (
        posUpdateMap.size > 0 ||
        groupChildMoveMap.size > 0 ||
        dimUpdateMap.size > 0 ||
        selUpdateMap.size > 0
      ) {
        setFlowNodes((prev) =>
          prev.map((n): BoardFlowNode => {
            const pUpd = posUpdateMap.get(n.id);
            const gMoved = groupChildMoveMap.get(n.id);
            const dUpd = dimUpdateMap.get(n.id);
            const sUpd = selUpdateMap.get(n.id);
            if (!pUpd && !gMoved && !dUpd && sUpd === undefined) {
              return n;
            }
            const nextPos = gMoved ?? pUpd?.position ?? n.position;
            const nextDragging = gMoved
              ? true
              : pUpd?.dragging !== undefined
                ? pUpd.dragging
                : n.dragging;
            const nextMeasured = dUpd ?? n.measured;
            const nextSelected = sUpd !== undefined ? sUpd : n.selected;
            return {
              ...n,
              position: nextPos,
              dragging: nextDragging,
              ...(nextMeasured ? { measured: nextMeasured } : {}),
              selected: nextSelected,
            };
          }),
        );
      }

      // 松手时再一次性落盘
      if (book && commitGroups.length > 0) {
        for (const g of commitGroups) {
          updateGroupFrame(book.id, g.id, { x: g.x, y: g.y });
        }
      }

      if (commitPositions.length > 0) {
        const dedup = new Map<string, { id: string; x: number; y: number }>();
        for (const p of commitPositions) dedup.set(p.id, p);
        const finalUpdates = Array.from(dedup.values());
        updateBoardNodePositionsLocal(finalUpdates);
        scheduleNodePersist(finalUpdates.map((p) => p.id));
      }
    },
    [
      activeBoardGroups,
      boardNodes,
      book,
      savedNodeSizes,
      scheduleNodePersist,
      updateBoardNodePositionsLocal,
      updateGroupFrame,
      visibleNodeIdSet,
    ],
  );

  const handleConnect = useCallback(
    async (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;

      const srcNode = boardNodes.find((n) => n.id === connection.source);
      const tgtNode = boardNodes.find((n) => n.id === connection.target);

      // 开启「本板独立连线」时，仅写入该白板的局部连线，完全不污染设定集双链与其他白板
      if (isIsolatedBoard && book) {
        const createdLocal = addLocalEdge(book.id, {
          boardId: activeBoard.id,
          sourceNodeId: connection.source,
          targetNodeId: connection.target,
          label: '关联',
          lineStyle: 'solid',
          arrowMode: 'end',
        });
        setEditingEdgeId(`local-edge-${createdLocal.id}`);
        setEdgeLabelInput(createdLocal.label);
        setEdgeStyleInput(createdLocal.lineStyle);
        setEdgeArrowInput(createdLocal.arrowMode ?? 'end');
        showToast('已建立本板独立关系（不影响设定集双链与其他白板）');
        return;
      }

      // 两个实体卡片相连时，直接同步写入「设定双链」，实现设定集 ↔ 白板双向联动
      if (
        book &&
        srcNode?.refType === 'entity' &&
        tgtNode?.refType === 'entity'
      ) {
        const createdLink = addEntityLink(book.id, {
          sourceEntityId: srcNode.refId,
          targetEntityId: tgtNode.refId,
          relationLabel: '关联',
        });
        if (createdLink) {
          setEditingEdgeId(`codex-link-${createdLink.id}`);
          setEdgeLabelInput(createdLink.relationLabel);
          setEdgeStyleInput(createdLink.lineStyle ?? 'solid');
          setEdgeArrowInput(createdLink.arrowMode ?? 'end');
          showToast('已建立设定双链并同步至设定集，可编辑关系名称、线型与箭头');
        }
        return;
      }

      const created = await createBoardEdge({
        sourceNodeId: connection.source,
        targetNodeId: connection.target,
        label: '',
        lineStyle: 'solid',
      });

      if (created) {
        setEditingEdgeId(created.id);
        setEdgeLabelInput(created.label);
        setEdgeStyleInput(created.lineStyle);
        setEdgeArrowInput('end');
        showToast('已建立连线，可补充关系文案');
      }
    },
    [
      activeBoard.id,
      addEntityLink,
      addLocalEdge,
      boardNodes,
      book,
      createBoardEdge,
      isIsolatedBoard,
      showToast,
    ],
  );

  const handleAutoArrange = async () => {
    const visibleBoardNodes = boardNodes.filter((n) =>
      visibleNodeIdSet.has(n.id),
    );
    const visibleEdges = boardEdges.filter(
      (e) =>
        visibleNodeIdSet.has(e.sourceNodeId) &&
        visibleNodeIdSet.has(e.targetNodeId),
    );
    if (visibleBoardNodes.length === 0) return;

    const laidOut = computeDagreLayout(visibleBoardNodes, visibleEdges, 'LR');
    updateBoardNodePositionsLocal(laidOut);
    await persistBoardNodes(laidOut.map((p) => p.id));

    requestAnimationFrame(() => {
      void fitView({ duration: fitDuration, padding });
    });
    showToast('✦ 已按因果关系自动整理白板布局');
  };

  const handleSaveEdgeModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingEdgeId) return;
    if (editingEdgeId.startsWith('local-edge-')) {
      if (book) {
        updateLocalEdge(book.id, editingEdgeId.slice('local-edge-'.length), {
          label: edgeLabelInput.trim() || '关联',
          lineStyle: edgeStyleInput,
          arrowMode: edgeArrowInput,
        });
      }
      setEditingEdgeId(null);
      showToast('本板独立连线已更新（不影响设定集双链）');
      return;
    }
    if (editingEdgeId.startsWith('codex-link-')) {
      if (book) {
        updateEntityLinkStyle(
          book.id,
          editingEdgeId.slice('codex-link-'.length),
          {
            relationLabel: edgeLabelInput,
            lineStyle: edgeStyleInput,
            arrowMode: edgeArrowInput,
          },
        );
      }
      setEditingEdgeId(null);
      showToast('设定双链关系、线型与箭头已更新');
      return;
    }
    await updateBoardEdge(editingEdgeId, {
      label: edgeLabelInput,
      lineStyle: edgeStyleInput,
    });
    if (book) {
      setEdgeArrowMode(book.id, editingEdgeId, edgeArrowInput);
    }
    setEditingEdgeId(null);
    showToast('关系连线已更新');
  };

  const handleDeleteEdgeModal = async () => {
    if (!editingEdgeId) return;
    if (editingEdgeId.startsWith('local-edge-')) {
      if (book) {
        deleteLocalEdge(book.id, editingEdgeId.slice('local-edge-'.length));
      }
      setEditingEdgeId(null);
      showToast('已删除该条本板独立连线（设定双链不受影响）');
      return;
    }
    if (editingEdgeId.startsWith('codex-link-')) {
      if (book) {
        removeEntityLink(book.id, editingEdgeId.slice('codex-link-'.length));
      }
      setEditingEdgeId(null);
      showToast('已解除该条设定双链（同步至设定集）');
      return;
    }
    await deleteBoardEdge(editingEdgeId);
    setEditingEdgeId(null);
    showToast('已删除该条关系连线');
  };

  const handleCreateQuickNode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!addingKind || !newName.trim()) {
      showToast('请输入节点名称或伏笔摘录');
      return;
    }

    if (addingKind === 'foreshadowing') {
      const created = await createForeshadowing({
        title: newName.trim(),
        excerpt: newDesc.trim() || newName.trim(),
        plantedChapterId: activeChapterId,
        note: newMeta.trim(),
      });
      if (created) {
        showToast(`✦ 已新增伏笔「${created.title}」并同步至白板`);
      }
    } else {
      const kind: EntityKind = addingKind;
      const created = await createEntity({
        kind,
        name: newName.trim(),
        summary: newMeta.trim(),
        detailsMd: newDesc.trim(),
      });
      if (created) {
        showToast(`已新增「${created.name}」并同步至白板与抽屉`);
      }
    }

    setAddingKind(null);
    setNewName('');
    setNewMeta('');
    setNewDesc('');
  };

  const focusedNodeLabel = useMemo(() => {
    if (!focusInfo) return null;
    const node = flowNodes.find((n) => n.id === focusInfo.focusedNodeId);
    return node?.data.title ?? null;
  }, [focusInfo, flowNodes]);

  const filterCategoryCounts = useMemo(() => {
    let character = 0;
    let location = 0;
    let lore = 0;
    let foreshadowing = 0;
    let unresolvedChainSeeds = 0;

    for (const bn of boardNodes) {
      if (bn.refType === 'foreshadowing') {
        const fs = foreshadowMap.get(bn.refId);
        if (!fs) continue;
        foreshadowing += 1;
        if (fs.status !== 'resolved') unresolvedChainSeeds += 1;
      } else if (bn.refType === 'entity') {
        const ent = entityMap.get(bn.refId);
        if (!ent) continue;
        if (ent.kind === 'character') character += 1;
        else if (ent.kind === 'location') location += 1;
        else lore += 1;
      }
    }

    return {
      all: character + location + lore + foreshadowing,
      character,
      location,
      lore,
      foreshadowing,
      unresolved_chain: unresolvedChainSeeds,
    };
  }, [boardNodes, entityMap, foreshadowMap]);

  const activeScopeSummary = useMemo(() => {
    if (scopeKey === 'all') return '全书总览';
    if (scopeKey.startsWith('vol:')) return `分卷：${scopeKey.slice(4)}`;
    if (scopeKey.startsWith('ch:')) {
      const ch = chapterMap.get(scopeKey.slice(3));
      return ch ? `章节：${ch.title}` : '按章节';
    }
    if (scopeKey.startsWith('stage:')) {
      const st = bookStages.find((s) => s.id === scopeKey.slice(6));
      return st ? `阶段：${st.name}` : '按阶段';
    }
    return '全书总览';
  }, [scopeKey, chapterMap, bookStages]);

  const isFiltered = filter !== 'all' || scopeKey !== 'all';

  const applyFilterOrScopeFit = () => {
    setFocusedNodeId(null);
    requestAnimationFrame(() => {
      void fitView({ duration: fitDuration, padding });
    });
  };

  const whiteboardMainRef = useRef<HTMLElement | null>(null);

  const dropPayloadAtPoint = useCallback(
    (
      payload: {
        refType: 'entity' | 'foreshadowing';
        refId: string;
        title?: string;
      },
      clientX: number,
      clientY: number,
    ) => {
      if (!book) return;
      const rect = whiteboardMainRef.current?.getBoundingClientRect();
      const targetX =
        clientX >= 0
          ? clientX
          : rect
            ? rect.left + rect.width / 2
            : window.innerWidth / 2;
      const targetY =
        clientY >= 0
          ? clientY
          : rect
            ? rect.top + rect.height / 2
            : window.innerHeight / 2;
      const flowPos = screenToFlowPosition({ x: targetX, y: targetY });
      const itemKey = makeStageItemKey(payload.refType, payload.refId);
      if (activeBoard.mode === 'curated') {
        addBoardItem(book.id, activeBoard.id, itemKey);
      }
      const targetNode = boardNodes.find(
        (n) => n.refType === payload.refType && n.refId === payload.refId,
      );
      if (targetNode) {
        updateBoardNodePositionsLocal([
          {
            id: targetNode.id,
            x: Math.round(flowPos.x - 120),
            y: Math.round(flowPos.y - 48),
          },
        ]);
        void persistBoardNodes([targetNode.id]);
      }
      showToast(`已将「${payload.title ?? '卡片'}」加入当前白板`);
    },
    [
      activeBoard.id,
      activeBoard.mode,
      addBoardItem,
      boardNodes,
      book,
      persistBoardNodes,
      screenToFlowPosition,
      showToast,
      updateBoardNodePositionsLocal,
    ],
  );

  // 安卓平板端：监听右侧抽屉通过触控拖拽或一键点击发出的白板落卡事件
  useEffect(() => {
    if (activeBoard.mode === 'inspiration') return;
    return subscribeTouchBoardDrop((detail) => {
      const rect = whiteboardMainRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (detail.clientX >= 0 && detail.clientY >= 0) {
        const inside =
          detail.clientX >= rect.left &&
          detail.clientX <= rect.right &&
          detail.clientY >= rect.top &&
          detail.clientY <= rect.bottom;
        if (!inside) return;
      }
      dropPayloadAtPoint(detail, detail.clientX, detail.clientY);
    });
  }, [activeBoard.mode, dropPayloadAtPoint]);

  const handleCanvasDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (event.dataTransfer.types.includes('application/x-inkisle-board-item')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleCanvasDrop = (event: React.DragEvent<HTMLElement>) => {
    const raw = event.dataTransfer.getData('application/x-inkisle-board-item');
    if (!raw || !book) return;
    event.preventDefault();
    try {
      const payload = JSON.parse(raw) as {
        refType: 'entity' | 'foreshadowing';
        refId: string;
        title?: string;
      };
      dropPayloadAtPoint(payload, event.clientX, event.clientY);
    } catch {
      // 忽略无效拖放载荷
    }
  };

  const selectedCardNodeIds = useMemo(
    () =>
      selectedNodeIds.filter(
        (id) => !id.startsWith('group-') && visibleNodeIdSet.has(id),
      ),
    [selectedNodeIds, visibleNodeIdSet],
  );

  const handleGroupSelectedCards = () => {
    if (!book || selectedCardNodeIds.length === 0) return;
    const picked = boardNodes.filter((n) => selectedCardNodeIds.includes(n.id));
    if (picked.length === 0) return;
    const rects = picked.map((n) => {
      const sz = savedNodeSizes[n.id] ?? { width: 244, height: 156 };
      return { x: n.x, y: n.y, w: sz.width, h: sz.height };
    });
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.w));
    const maxY = Math.max(...rects.map((r) => r.y + r.h));
    const padX = 28;
    const padTop = 52;
    const padBottom = 28;
    const created = addGroupFrame(book.id, {
      boardId: activeBoard.id,
      title: `归类分组 ${activeBoardGroups.length + 1}`,
      colorToken: 'char',
      x: Math.round(minX - padX),
      y: Math.round(minY - padTop),
      width: Math.round(maxX - minX + padX * 2),
      height: Math.round(maxY - minY + padTop + padBottom),
    });
    setSelectedNodeIds([`group-${created.id}`]);
    showToast(`已将 ${picked.length} 张卡片归类至分组框「${created.title}」（不同步至设定集）`);
  };

  const handleBatchExcludeSelectedCards = () => {
    if (!book || activeBoard.mode !== 'curated' || selectedCardNodeIds.length === 0) {
      return;
    }
    const picked = boardNodes.filter((n) => selectedCardNodeIds.includes(n.id));
    for (const n of picked) {
      removeBoardItem(book.id, activeBoard.id, makeStageItemKey(n.refType, n.refId));
    }
    setSelectedNodeIds([]);
    setFocusedNodeId(null);
    showToast(`已从当前白板批量剔除 ${picked.length} 张卡片（设定本身保留）`);
  };

  const boardViewportKey = `${book?.id ?? 'default'}::${activeBoard.id}`;
  const savedBoardViewport = useMemo(
    () => readSavedBoardViewport(boardViewportKey),
    [boardViewportKey],
  );

  // 切换不同白板或重新进入白板时，自动恢复该白板上次停留的位置与缩放
  useEffect(() => {
    if (activeBoard.mode === 'inspiration') return;
    const saved = readSavedBoardViewport(boardViewportKey);
    if (saved) {
      const raf = requestAnimationFrame(() => {
        void setViewport(saved, { duration: 0 });
      });
      return () => cancelAnimationFrame(raf);
    }
    const raf = requestAnimationFrame(() => {
      void fitView({ duration: 0, padding });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeBoard.mode, boardViewportKey, fitView, padding, setViewport]);

  // 若当前激活的是「灵感看板」模式，直接渲染独立创意画布（与设定集完全无关）
  if (activeBoard.mode === 'inspiration' && book) {
    return (
      <InspirationCanvas
        bookId={book.id}
        boardId={activeBoard.id}
        boardName={activeBoard.name}
        backgroundColor={resolvedBoardBg}
        gridMode={boardSurface.grid}
      />
    );
  }

  return (
    <main
      ref={whiteboardMainRef}
      onDragOver={handleCanvasDragOver}
      onDrop={handleCanvasDrop}
      className="inkisle-flow relative flex flex-1 touch-none overflow-hidden"
      style={{ touchAction: 'none' }}
    >
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onNodeDragStop={flushDirtyNodes}
        onConnect={(conn) => void handleConnect(conn)}
        nodeDragThreshold={2}
        selectionKeyCode="Control"
        multiSelectionKeyCode="Control"
        selectionMode={SelectionMode.Partial}
        onSelectionContextMenu={(event) => {
          event.preventDefault();
          if (selectedCardNodeIds.length > 0) {
            setContextMenu(null);
            setSelectionContextMenu({ x: event.clientX, y: event.clientY });
          }
        }}
        onPaneContextMenu={(event) => {
          if (selectedCardNodeIds.length > 0) {
            event.preventDefault();
            setContextMenu(null);
            setSelectionContextMenu({ x: event.clientX, y: event.clientY });
          }
        }}
        onNodeClick={(event, node) => {
          setContextMenu(null);
          setSelectionContextMenu(null);
          if (node.type === 'groupFrame') return;
          if (event.ctrlKey || event.metaKey) return;
          setFocusedNodeId((prev) => (prev === node.id ? null : node.id));
        }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault();
          setSelectionContextMenu(null);
          if (node.type === 'groupFrame') return;
          const d = node.data as StoryCardNodeType['data'] | undefined;
          if (!d) return;
          setContextMenu({
            x: event.clientX,
            y: event.clientY,
            nodeId: node.id,
            refType: d.refType,
            refId: d.refId,
            category: d.category,
            title: d.title,
          });
        }}
        onEdgeClick={(_event, edge) => {
          setContextMenu(null);
          setSelectionContextMenu(null);
          handleOpenEdgeModal(edge.id);
        }}
        onPaneClick={() => {
          setContextMenu(null);
          setSelectionContextMenu(null);
          setFocusedNodeId(null);
          setSelectedNodeIds([]);
        }}
        onMoveEnd={(_event, viewport) => {
          writeSavedBoardViewport(boardViewportKey, viewport);
        }}
        fitView={!savedBoardViewport}
        defaultViewport={savedBoardViewport ?? undefined}
        fitViewOptions={{ padding }}
        minZoom={0.16}
        maxZoom={1.85}
        proOptions={{ hideAttribution: true }}
        style={{ backgroundColor: resolvedBoardBg }}
      >
        {boardSurface.grid !== 'none' ? (
          <Background
            bgColor="transparent"
            variant={
              boardSurface.grid === 'lines'
                ? BackgroundVariant.Lines
                : BackgroundVariant.Dots
            }
            gap={24}
            size={boardSurface.grid === 'lines' ? 0.8 : 1.25}
            color="var(--border-strong)"
          />
        ) : null}
        <Controls
          showInteractive={false}
          position="bottom-left"
          className="hidden md:flex"
        />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          className="ink-board-minimap"
          style={{ width: 124, height: 84 }}
          nodeColor={(node) => {
            const data = node.data as StoryCardNodeType['data'] | undefined;
            if (!data) return 'var(--border-strong)';
            if (data.category === 'character') return 'var(--color-char)';
            if (data.category === 'location') return 'var(--color-loc)';
            if (data.category === 'lore') return 'var(--color-lore)';
            return 'var(--color-fs)';
          }}
          maskColor="var(--backdrop-scrim)"
        />
      </ReactFlow>

      {/* 手机端清爽浏览条（< md：聚焦查看卡片与连线，编辑请移步平板/电脑） */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex items-center justify-between gap-2 md:hidden">
        <div
          className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-[11.5px] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span
            className="font-serif-literary truncate font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {activeBoard.name}
          </span>
          <span
            className="shrink-0 text-[10.5px]"
            style={{ color: 'var(--text-muted)' }}
          >
            · 仅浏览
          </span>
        </div>
        <button
          type="button"
          onClick={() => void fitView({ duration: fitDuration, padding })}
          title="适配全部节点"
          className="pointer-events-auto inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 顶部悬浮毛玻璃工具栏（平板/桌面全功能，自适应窗口宽度防止挤压重叠） */}
      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 hidden flex-wrap items-start justify-between gap-2 md:flex">
        {/* 左侧：快速新增实体/伏笔 + 选入要素 + 自动整理 */}
        <div
          className="pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-1 rounded-[16px] px-2 py-1.5 backdrop-blur-md lg:gap-1.5 lg:px-2.5"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {activeBoard.mode === 'curated' ? (
            <>
              <button
                type="button"
                onClick={() => setItemPickerOpen(true)}
                title={`选入要素 (${activeBoard.includedItemKeys.length})`}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium lg:px-2.5 lg:text-[12px]"
                style={{
                  backgroundColor: 'var(--color-lore-bg)',
                  color: 'var(--color-lore)',
                }}
              >
                <ListChecks className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">选入要素</span>
                <span className="tabular-nums">
                  ({activeBoard.includedItemKeys.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!book) return;
                  if (isIsolatedBoard) {
                    setBoardIsolatedLinks(book.id, activeBoard.id, false);
                    showToast('已切回「双链同步」模式：与设定集双链实时联动');
                  } else {
                    const seedEdges = [
                      ...boardEdges
                        .filter(
                          (e) =>
                            visibleNodeIdSet.has(e.sourceNodeId) &&
                            visibleNodeIdSet.has(e.targetNodeId),
                        )
                        .map((e) => ({
                          sourceNodeId: e.sourceNodeId,
                          targetNodeId: e.targetNodeId,
                          label: e.label,
                          lineStyle: e.lineStyle,
                          arrowMode: savedEdgeArrowModes[e.id] ?? ('end' as const),
                        })),
                      ...visibleCodexLinkEdges.map((c) => ({
                        sourceNodeId: c.sourceNodeId,
                        targetNodeId: c.targetNodeId,
                        label: c.link.relationLabel,
                        lineStyle: c.link.lineStyle ?? ('solid' as const),
                        arrowMode: c.link.arrowMode ?? ('end' as const),
                      })),
                    ];
                    setBoardIsolatedLinks(book.id, activeBoard.id, true, seedEdges);
                    showToast(
                      '已开启「本板独立连线」：本白板关系变更不再影响设定集双链与其他白板',
                    );
                  }
                }}
                title={
                  isIsolatedBoard
                    ? '当前为本板独立连线：增删改关系不会污染设定集双链与其他白板（点击切回双链同步）'
                    : '点击开启本板独立连线：适合绘制不同阶段的人物关系图，不污染设定集双链'
                }
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition-colors lg:px-2.5 lg:text-[12px]"
                style={{
                  backgroundColor: isIsolatedBoard
                    ? 'var(--color-stage-bg)'
                    : 'var(--bg-subtle)',
                  color: isIsolatedBoard
                    ? 'var(--color-stage)'
                    : 'var(--text-secondary)',
                  border: isIsolatedBoard
                    ? '1px solid var(--color-stage)'
                    : '1px solid transparent',
                }}
              >
                {isIsolatedBoard ? (
                  <Unlink className="h-3 w-3 shrink-0" />
                ) : (
                  <Link2 className="h-3 w-3 shrink-0" />
                )}
                <span className="hidden xl:inline">
                  {isIsolatedBoard ? '本板独立连线' : '双链同步'}
                </span>
                <span className="xl:hidden">
                  {isIsolatedBoard ? '独立线' : '双链'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!book) return;
                  const seedEdges = isIsolatedBoard
                    ? activeBoardLocalEdges.map((e) => ({
                        sourceNodeId: e.sourceNodeId,
                        targetNodeId: e.targetNodeId,
                        label: e.label,
                        lineStyle: e.lineStyle,
                        arrowMode: e.arrowMode ?? ('end' as const),
                      }))
                    : [
                        ...boardEdges
                          .filter(
                            (e) =>
                              visibleNodeIdSet.has(e.sourceNodeId) &&
                              visibleNodeIdSet.has(e.targetNodeId),
                          )
                          .map((e) => ({
                            sourceNodeId: e.sourceNodeId,
                            targetNodeId: e.targetNodeId,
                            label: e.label,
                            lineStyle: e.lineStyle,
                            arrowMode: savedEdgeArrowModes[e.id] ?? ('end' as const),
                          })),
                        ...visibleCodexLinkEdges.map((c) => ({
                          sourceNodeId: c.sourceNodeId,
                          targetNodeId: c.targetNodeId,
                          label: c.link.relationLabel,
                          lineStyle: c.link.lineStyle ?? ('solid' as const),
                          arrowMode: c.link.arrowMode ?? ('end' as const),
                        })),
                      ];
                  const dup = duplicateBoard(book.id, activeBoard.id, seedEdges);
                  if (dup) {
                    showToast(
                      `已复制为独立关系白板「${dup.name}」，可自由修改关系且不污染设定双链`,
                    );
                  }
                }}
                title="复制当前白板为独立关系副本（适合做后续阶段的人物关系演变图）"
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium hover:bg-[var(--bg-subtle)] lg:px-2.5 lg:text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy className="h-3 w-3 shrink-0" />
                <span className="hidden xl:inline">复制白板</span>
              </button>
              <span
                className="mx-0.5 h-4 w-[1px]"
                style={{ backgroundColor: 'var(--border-subtle)' }}
              />
            </>
          ) : null}
          {QUICK_ADD_BUTTONS.map((btn) => (
            <button
              key={btn.kind}
              type="button"
              onClick={() => {
                setAddingKind(btn.kind);
                setNewName('');
                setNewMeta('');
                setNewDesc('');
              }}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-opacity hover:opacity-85"
              style={{
                backgroundColor: btn.bg,
                color: btn.color,
              }}
            >
              <Plus className="h-3 w-3" />
              {btn.label}
            </button>
          ))}

          <span
            className="mx-0.5 h-4 w-[1px]"
            style={{ backgroundColor: 'var(--border-subtle)' }}
          />

          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => void handleAutoArrange()}
            title="自动整理布局"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition-colors lg:px-3 lg:text-[12px]"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Wand2 className="h-3 w-3 shrink-0" />
            <span className="hidden lg:inline">自动整理</span>
          </motion.button>

          <button
            type="button"
            onClick={() => void fitView({ duration: fitDuration, padding })}
            title="适配全部节点到视口"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-colors"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Maximize2 className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => {
              const exportNodes: RelationExportNode[] = [];
              const exportGroups: RelationExportGroup[] = [];
              for (const fn of flowNodes) {
                if (fn.type === 'groupFrame') {
                  const gd = fn.data;
                  exportGroups.push({
                    x: fn.position.x,
                    y: fn.position.y,
                    width: Number(fn.style?.width ?? 360),
                    height: Number(fn.style?.height ?? 240),
                    title: gd.title,
                    color: `var(--color-${gd.colorToken === 'ink' ? 'stage' : gd.colorToken})`,
                    bg: `var(--color-${gd.colorToken === 'ink' ? 'stage' : gd.colorToken}-bg)`,
                  });
                } else {
                  const sd = fn.data;
                  const catAccent =
                    sd.category === 'character'
                      ? { label: '角色', color: 'var(--color-char)', bg: 'var(--color-char-bg)' }
                      : sd.category === 'location'
                        ? { label: '地点', color: 'var(--color-loc)', bg: 'var(--color-loc-bg)' }
                        : sd.category === 'lore'
                          ? { label: '设定', color: 'var(--color-lore)', bg: 'var(--color-lore-bg)' }
                          : { label: '伏笔', color: 'var(--color-fs)', bg: 'var(--color-fs-bg)' };
                  exportNodes.push({
                    id: fn.id,
                    x: fn.position.x,
                    y: fn.position.y,
                    width:
                      fn.measured?.width ??
                      Number(fn.style?.width ?? 244),
                    height:
                      fn.measured?.height ??
                      Number(fn.style?.height ?? 168),
                    badgeLabel: sd.customCategoryLabel || catAccent.label,
                    accentColor: sd.customAccentColor || catAccent.color,
                    accentBg: sd.customAccentBg || catAccent.bg,
                    title: sd.title,
                    subtitle: sd.subtitle,
                    description: sd.description,
                  });
                }
              }
              const exportEdges: RelationExportEdge[] = flowEdges.map((e) => ({
                sourceId: e.source,
                targetId: e.target,
                label: e.data?.label ?? '',
                dashed: e.data?.lineStyle === 'dashed',
              }));
              void exportRelationBoardToPng({
                boardName: activeBoard.name,
                backgroundColor: resolvedBoardBg,
                nodes: exportNodes,
                edges: exportEdges,
                groups: exportGroups,
              })
                .then((ok) => {
                  if (ok) {
                    showToast(`已导出关系白板高清图片「${activeBoard.name}.png」`);
                  }
                })
                .catch((err) => {
                  showToast(err instanceof Error ? err.message : '导出图片失败');
                });
            }}
            title="导出当前关系白板为高清 PNG 图片"
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)] lg:px-2.5"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Download className="h-3 w-3 shrink-0" />
            <span className="hidden lg:inline">导出图片</span>
          </button>
        </div>

        {/* 右侧：画布底色 + 优雅弹窗筛选入口 */}
        <div className="pointer-events-auto relative flex items-center gap-1.5">
          {/* 画布底色与网格切换浮窗 */}
          <div className="relative">
            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setSurfacePopoverOpen((prev) => !prev)}
              title="切换白板背景颜色与网格"
              className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[16px] px-3 text-[12px] font-medium backdrop-blur-md transition-colors"
              style={{
                backgroundColor: 'var(--bg-glass)',
                border: `1px solid ${
                  surfacePopoverOpen
                    ? 'var(--text-primary)'
                    : 'var(--border-subtle)'
                }`,
                boxShadow: 'var(--shadow-sm)',
                color: 'var(--text-primary)',
              }}
            >
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">画布底色</span>
            </motion.button>

            <AnimatePresence>
              {surfacePopoverOpen ? (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                  className="absolute top-[44px] right-0 z-40 w-[256px] rounded-[16px] p-3.5 backdrop-blur-xl"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    boxShadow: 'var(--shadow-lg)',
                  }}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span
                      className="text-[12px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      白板画布底色
                    </span>
                    <button
                      type="button"
                      onClick={() => setSurfacePopoverOpen(false)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {BOARD_BG_OPTIONS.map((opt) => {
                      const active = boardSurface.bgPreset === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateBoardSurface({ bgPreset: opt.id })
                          }
                          className="flex cursor-pointer items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-subtle)'
                              : 'var(--bg-base)',
                            border: `1px solid ${
                              active
                                ? 'var(--text-primary)'
                                : 'var(--border-subtle)'
                            }`,
                            color: 'var(--text-primary)',
                          }}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: opt.cssVar,
                              border: '1px solid var(--border-strong)',
                            }}
                          />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 自定义取色器 */}
                  <label
                    className="mt-2 flex cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: `1px solid ${
                        boardSurface.bgPreset === 'custom'
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>自定义背景颜色</span>
                    <input
                      type="color"
                      value={boardSurface.customColor || undefined}
                      onChange={(e) =>
                        updateBoardSurface({
                          bgPreset: 'custom',
                          customColor: e.target.value,
                        })
                      }
                      className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>

                  {/* 网格样式 */}
                  <div
                    className="mt-2.5 pt-2.5"
                    style={{ borderTop: '1px dashed var(--border-subtle)' }}
                  >
                    <div
                      className="mb-1.5 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      画布网格
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'dots', label: '点阵' },
                          { id: 'lines', label: '方格' },
                          { id: 'none', label: '无网格' },
                        ] as const
                      ).map((g) => {
                        const active = boardSurface.grid === g.id;
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => updateBoardSurface({ grid: g.id })}
                            className="cursor-pointer rounded-[8px] py-1 text-[11px] font-medium"
                            style={{
                              backgroundColor: active
                                ? 'var(--text-primary)'
                                : 'var(--bg-base)',
                              color: active
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => setFilterModalOpen(true)}
            className="inline-flex h-[38px] max-w-[340px] cursor-pointer items-center gap-2 rounded-[16px] px-3.5 text-[12px] font-medium backdrop-blur-md transition-colors"
            style={{
              backgroundColor: 'var(--bg-glass)',
              border: `1px solid ${
                isFiltered ? 'var(--color-lore)' : 'var(--border-subtle)'
              }`,
              boxShadow: 'var(--shadow-sm)',
              color: 'var(--text-primary)',
            }}
          >
            <Filter
              className="h-3.5 w-3.5 shrink-0"
              style={{
                color: isFiltered ? 'var(--color-lore)' : 'var(--text-secondary)',
              }}
            />
            <span className="shrink-0">筛选视图</span>
            <span
              className="h-3.5 w-[1px] shrink-0"
              style={{ backgroundColor: 'var(--border-subtle)' }}
            />
            <span
              className="truncate text-[12px]"
              style={{
                color: isFiltered ? 'var(--color-lore)' : 'var(--text-muted)',
              }}
            >
              {activeScopeSummary} · {FILTER_LABELS[filter]}
            </span>
            {isFiltered ? (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--color-fs)' }}
              />
            ) : null}
          </motion.button>

          {isFiltered ? (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                setFilter('all');
                setScopeKey('all');
                applyFilterOrScopeFit();
                showToast('已恢复全书白板总览');
              }}
              title="清除筛选，恢复全书总览"
              className="inline-flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-[16px] backdrop-blur-md"
              style={{
                backgroundColor: 'var(--bg-glass)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-sm)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </motion.button>
          ) : null}
        </div>
      </div>

      {/* 底部中央统计与聚焦溯源状态条 */}
      <div className="pointer-events-none absolute right-0 bottom-4 left-0 z-20 flex justify-center px-4">
        <div
          className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-[12px] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span className="tabular-nums">
            {flowNodes.length} 节点 · {flowEdges.length} 条关联
          </span>

          {focusedNodeLabel && focusInfo && book ? (
            <>
              <span style={{ color: 'var(--border-strong)' }}>|</span>
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--color-fs)' }}
              >
                <Sparkles className="h-3 w-3" />
                聚焦：{focusedNodeLabel}
              </span>
              <div className="hidden items-center gap-1 sm:inline-flex">
                <Tag className="h-3 w-3" />
                {bookStages.map((st) => {
                  const assigned = (
                    bookNodeStageMap[focusInfo.focusedNodeId] ?? []
                  ).includes(st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        const targetNode = boardNodes.find(
                          (n) => n.id === focusInfo.focusedNodeId,
                        );
                        if (!targetNode) return;
                        const itemKey = makeStageItemKey(
                          targetNode.refType,
                          targetNode.refId,
                        );
                        const legacyList =
                          stageByBook[book.id]?.nodeStages[targetNode.id] ?? [];
                        if (legacyList.includes(st.id)) {
                          toggleNodeInStage(book.id, targetNode.id, st.id);
                          const inItem = (
                            stageByBook[book.id]?.itemStages?.[itemKey] ?? []
                          ).includes(st.id);
                          if (inItem) {
                            toggleItemInStage(book.id, itemKey, st.id);
                          }
                        } else {
                          toggleItemInStage(book.id, itemKey, st.id);
                        }
                      }}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: assigned
                          ? 'var(--color-lore-bg)'
                          : 'var(--bg-subtle)',
                        color: assigned
                          ? 'var(--color-lore)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {assigned ? `✓ ${st.name.split(' ')[0]}` : st.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setFocusedNodeId(null)}
                className="cursor-pointer rounded-full px-2 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                恢复全局
              </button>
            </>
          ) : (
            <span className="hidden md:inline">
              · 拖拽圆点连线 · 点击节点聚焦溯源 · 点击连线标签编辑关系
            </span>
          )}
        </div>
      </div>

      {/* 弹窗 1：编辑/删除关系连线 */}
      <AnimatePresence>
        {editingEdgeId ? (
          <motion.div
            key="edge-edit-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEditingEdgeId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSaveEdgeModal(e)}
              className="w-full max-w-[380px] rounded-[22px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-3.5 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  编辑关系连线
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingEdgeId(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <input
                  type="text"
                  autoFocus
                  value={edgeLabelInput}
                  onChange={(e) => setEdgeLabelInput(e.target.value)}
                  placeholder="关系文案（如：师徒 / 隐瞒真相 / 触发伏笔）"
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEdgeStyleInput('solid')}
                    className="cursor-pointer rounded-[10px] py-2 text-[12px] font-medium transition-all"
                    style={{
                      backgroundColor:
                        edgeStyleInput === 'solid'
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                      border: `1px solid ${
                        edgeStyleInput === 'solid'
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                      color: 'var(--text-primary)',
                    }}
                  >
                    ━━ 实线（明确关系）
                  </button>
                  <button
                    type="button"
                    onClick={() => setEdgeStyleInput('dashed')}
                    className="cursor-pointer rounded-[10px] py-2 text-[12px] font-medium transition-all"
                    style={{
                      backgroundColor:
                        edgeStyleInput === 'dashed'
                          ? 'var(--color-fs-bg)'
                          : 'var(--bg-base)',
                      border: `1px solid ${
                        edgeStyleInput === 'dashed'
                          ? 'var(--color-fs)'
                          : 'var(--border-subtle)'
                      }`,
                      color:
                        edgeStyleInput === 'dashed'
                          ? 'var(--color-fs)'
                          : 'var(--text-primary)',
                    }}
                  >
                    ┄┄ 虚线（伏笔/线索）
                  </button>
                </div>

                {/* 箭头方向配置（单向 / 反向 / 双向 / 无箭头） */}
                <div className="flex flex-col gap-1.5">
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    箭头样式
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'end', label: '→ 单向' },
                        { id: 'start', label: '← 反向' },
                        { id: 'both', label: '↔ 双向' },
                        { id: 'none', label: '— 无箭头' },
                      ] as const
                    ).map((opt) => {
                      const active = edgeArrowInput === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setEdgeArrowInput(opt.id)}
                          className="cursor-pointer rounded-[9px] py-1.5 text-[11.5px] font-medium transition-all"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-subtle)'
                              : 'var(--bg-base)',
                            border: `1px solid ${
                              active
                                ? 'var(--text-primary)'
                                : 'var(--border-subtle)'
                            }`,
                            color: active
                              ? 'var(--text-primary)'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-1 flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => void handleDeleteEdgeModal()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除连线
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingEdgeId(null)}
                      className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="cursor-pointer rounded-[10px] px-4 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      保存连线
                    </button>
                  </div>
                </div>
              </div>
            </motion.form>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 弹窗 2：白板快速新增实体/伏笔节点 */}
      <AnimatePresence>
        {addingKind ? (
          <motion.div
            key="quick-add-node-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAddingKind(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleCreateQuickNode(e)}
              className="w-full max-w-[400px] rounded-[22px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-3.5 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  新增白板
                  {addingKind === 'character'
                    ? '角色'
                    : addingKind === 'location'
                      ? '地点'
                      : addingKind === 'lore'
                        ? '设定'
                        : '伏笔'}
                </h3>
                <button
                  type="button"
                  onClick={() => setAddingKind(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-2.5">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={
                    addingKind === 'foreshadowing'
                      ? '伏笔简述（如：铜铃缺口）'
                      : '词条名称…'
                  }
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="text"
                  value={newMeta}
                  onChange={(e) => setNewMeta(e.target.value)}
                  placeholder={
                    addingKind === 'foreshadowing'
                      ? '回收计划备注（选填）'
                      : '一句话身份/定位（选填）'
                  }
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={
                    addingKind === 'foreshadowing'
                      ? '正文原句摘录或线索内容…'
                      : '详细设定档案…'
                  }
                  className="w-full resize-none rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <div className="mt-1 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingKind(null)}
                    className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer rounded-[10px] px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    创建并上板
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {/* 弹窗 3：白板视野与筛选弹窗 */}
      <WhiteboardFilterModal
        open={filterModalOpen}
        filter={filter}
        scopeKey={scopeKey}
        counts={filterCategoryCounts}
        volumeNames={volumeNames}
        chapters={chapters}
        stages={bookStages}
        nodeStageMap={bookNodeStageMap}
        onSelectFilter={(next) => {
          setFilter(next);
          applyFilterOrScopeFit();
        }}
        onSelectScope={(nextScope) => {
          setScopeKey(nextScope);
          applyFilterOrScopeFit();
        }}
        onAddStage={(name) => {
          if (!book) return;
          const created = addStage(book.id, name);
          setScopeKey(`stage:${created.id}`);
          applyFilterOrScopeFit();
          showToast(`已新建白板剧情阶段「${created.name}」`);
        }}
        onRemoveStage={(stageId) => {
          if (!book) return;
          removeStage(book.id, stageId);
          void refreshTrash();
          if (scopeKey === `stage:${stageId}`) {
            setScopeKey('all');
            applyFilterOrScopeFit();
          }
          showToast('已将该剧情阶段移入回收站，可随时还原');
        }}
        onResetAll={() => {
          setFilter('all');
          setScopeKey('all');
          applyFilterOrScopeFit();
          showToast('已恢复全书白板总览');
        }}
        onClose={() => setFilterModalOpen(false)}
      />

      {/* 专题白板选入要素弹窗 */}
      <BoardItemPickerModal
        open={itemPickerOpen}
        bookId={book?.id ?? null}
        boardName={activeBoard.name}
        entities={entities}
        foreshadowings={foreshadowings}
        selectedItemKeys={activeBoard.includedItemKeys}
        onApply={(nextKeys) => {
          if (!book) return;
          setBoardItems(book.id, activeBoard.id, nextKeys);
          applyFilterOrScopeFit();
          showToast(`已更新白板「${activeBoard.name}」的 ${nextKeys.length} 个要素`);
        }}
        onClose={() => setItemPickerOpen(false)}
      />

      {/* 框选多选右键菜单（右键直接加框归类 / 批量剔除） */}
      <AnimatePresence>
        {selectionContextMenu && selectedCardNodeIds.length > 0 ? (
          <motion.div
            key="board-selection-context-menu"
            initial={{ opacity: 0, scale: 0.94, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -2 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-[196px] overflow-hidden rounded-[14px] p-1.5 backdrop-blur-xl"
            style={{
              left: Math.min(
                selectionContextMenu.x,
                typeof window !== 'undefined'
                  ? window.innerWidth - 208
                  : selectionContextMenu.x,
              ),
              top: Math.min(
                selectionContextMenu.y,
                typeof window !== 'undefined'
                  ? window.innerHeight - 140
                  : selectionContextMenu.y,
              ),
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="flex flex-col gap-0.5">
              <button
                type="button"
                onClick={() => {
                  handleGroupSelectedCards();
                  setSelectionContextMenu(null);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--color-char)' }}
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                <span>加框归类</span>
              </button>
              {activeBoard.mode === 'curated' ? (
                <button
                  type="button"
                  onClick={() => {
                    handleBatchExcludeSelectedCards();
                    setSelectionContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--color-lore)' }}
                >
                  <EyeOff className="h-3.5 w-3.5 shrink-0" />
                  <span>批量从白板剔除</span>
                </button>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 卡片右键菜单（从白板剔除 / 查看详情 / 移入回收站） */}
      <AnimatePresence>
        {contextMenu ? (
          <motion.div
            key="board-card-context-menu"
            initial={{ opacity: 0, scale: 0.94, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -2 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 w-[212px] overflow-hidden rounded-[14px] p-1.5 backdrop-blur-xl"
            style={{
              left: Math.min(
                contextMenu.x,
                typeof window !== 'undefined' ? window.innerWidth - 224 : contextMenu.x,
              ),
              top: Math.min(
                contextMenu.y,
                typeof window !== 'undefined' ? window.innerHeight - 190 : contextMenu.y,
              ),
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="truncate px-2.5 py-1.5 text-[11px] font-semibold"
              style={{
                color: 'var(--text-muted)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              {contextMenu.title}
            </div>

            <div className="mt-1 flex flex-col gap-0.5">
              {selectedCardNodeIds.length >= 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    handleGroupSelectedCards();
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--color-char)' }}
                >
                  <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>将所选卡片加框归类</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  handleInspectNode(
                    contextMenu.refType,
                    contextMenu.category,
                    contextMenu.refId,
                  );
                  setContextMenu(null);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--text-secondary)' }}
                />
                <span>在右侧抽屉查看详情</span>
              </button>

              <button
                type="button"
                disabled={activeBoard.mode !== 'curated'}
                onClick={() => {
                  if (!book || activeBoard.mode !== 'curated') return;
                  const key = makeStageItemKey(
                    contextMenu.refType,
                    contextMenu.refId,
                  );
                  removeBoardItem(book.id, activeBoard.id, key);
                  if (focusedNodeId === contextMenu.nodeId) {
                    setFocusedNodeId(null);
                  }
                  showToast(
                    `已将「${contextMenu.title}」从当前白板剔除（设定本身保留）`,
                  );
                  setContextMenu(null);
                }}
                title={
                  activeBoard.mode === 'curated'
                    ? '仅从当前专题白板移除，不删除设定集原档案'
                    : '全书总览自动展示全部要素，请切换至自定义专题白板后再剔除'
                }
                className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
                style={{ color: 'var(--text-primary)' }}
              >
                <EyeOff
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--color-lore)' }}
                />
                <span>
                  {activeBoard.mode === 'curated'
                    ? '从当前白板剔除'
                    : '从白板剔除（仅专题白板）'}
                </span>
              </button>

              <div
                className="my-1 h-px"
                style={{ backgroundColor: 'var(--border-subtle)' }}
              />

              <button
                type="button"
                onClick={() => {
                  const target = contextMenu;
                  setContextMenu(null);
                  if (focusedNodeId === target.nodeId) {
                    setFocusedNodeId(null);
                  }
                  if (target.refType === 'entity') {
                    void deleteEntity(target.refId).then(() => {
                      void refreshTrash();
                      triggerTrashFly({ x: target.x, y: target.y }, target.title);
                      showToast(`已将「${target.title}」移入回收站，可随时还原`);
                    });
                  } else {
                    void deleteForeshadowing(target.refId).then(() => {
                      void refreshTrash();
                      triggerTrashFly({ x: target.x, y: target.y }, target.title);
                      showToast(`已将伏笔「${target.title}」移入回收站，可随时还原`);
                    });
                  }
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors hover:bg-[var(--danger-bg)]"
                style={{ color: 'var(--danger-color)' }}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <span>移入回收站（删除要素）</span>
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}

export function WhiteboardView() {
  return (
    <ReactFlowProvider>
      <WhiteboardCanvas />
    </ReactFlowProvider>
  );
}
