import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  FileText,
  Flag,
  Globe,
  GripVertical,
  Inbox,
  LayoutGrid,
  MapPin,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { InkEmptyIllustration } from '@/app/InkEmptyIllustration';
import { StageChapterLinkModal } from '@/features/codex/StageChapterLinkModal';
import {
  makeStageItemKey,
  useBoardStageStore,
  type StoryStage,
} from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import { DEFAULT_BOARD, useMultiBoardStore } from '@/stores/multiBoardStore';
import { useUiStore } from '@/stores/uiStore';
import type { Chapter, Entity, EntityKind, Foreshadowing } from '@/types/schema';

interface OrganizerItem {
  itemKey: string;
  refType: 'entity' | 'foreshadowing';
  id: string;
  kindLabel: string;
  title: string;
  subtitle: string;
  color: string;
  bg: string;
  icon: React.ReactNode;
  filterGroup: EntityKind | 'foreshadow';
}

interface StageOrganizerDeskProps {
  stages: StoryStage[];
  chapters: Chapter[];
  entities: Entity[];
  foreshadowings: Foreshadowing[];
  itemStageMap: Record<string, string[]>;
  globalItemKeys: string[];
  itemStageNotes: Record<string, Record<string, string>>;
  stageChapterIds: Record<string, string[]>;
  onAddStage: () => void;
  onUpdateStage: (
    stageId: string,
    patch: { name?: string; summary?: string },
  ) => void;
  onReorderStages: (orderedIds: string[]) => void;
  onDeleteStage: (stage: StoryStage, e?: React.MouseEvent) => void;
  onMoveItemBetweenStages: (
    itemKey: string,
    fromStageId: string | null,
    toStageId: string,
  ) => void;
  onToggleItemInStage: (itemKey: string, stageId: string) => void;
  onToggleGlobalItem: (itemKey: string) => void;
  onSetItemStageNote: (
    itemKey: string,
    stageId: string,
    note: string,
  ) => void;
  onToggleChapterInStage: (stageId: string, chapterId: string) => void;
  onSetStageChapters: (stageId: string, chapterIds: string[]) => void;
  onJumpToChapter: (chapterId: string) => void;
  onInspectItem: (refType: 'entity' | 'foreshadowing', id: string) => void;
}

interface PointerDragState {
  pointerId: number;
  itemKey: string;
  fromStageId: string | null;
  kindLabel: string;
  title: string;
  subtitle: string;
  color: string;
  bg: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  tilt: number;
  active: boolean;
}

export function StageOrganizerDesk({
  stages,
  chapters,
  entities,
  foreshadowings,
  itemStageMap,
  globalItemKeys,
  itemStageNotes,
  stageChapterIds,
  onAddStage,
  onUpdateStage,
  onReorderStages,
  onDeleteStage,
  onMoveItemBetweenStages,
  onToggleItemInStage,
  onToggleGlobalItem,
  onSetItemStageNote,
  onToggleChapterInStage,
  onSetStageChapters,
  onJumpToChapter,
  onInspectItem,
}: StageOrganizerDeskProps) {
  const [inboxMode, setInboxMode] = useState<'unassigned' | 'all'>('unassigned');
  const [inboxKind, setInboxKind] = useState<'all' | EntityKind | 'foreshadow'>(
    'all',
  );
  const [inboxQuery, setInboxQuery] = useState('');
  const [collapsedStages, setCollapsedStages] = useState<
    Record<string, boolean>
  >({});
  const [dropTargetStageId, setDropTargetStageId] = useState<string | null>(
    null,
  );
  const [dropOverInbox, setDropOverInbox] = useState(false);
  const [dragState, setDragState] = useState<PointerDragState | null>(null);
  const [justDroppedKey, setJustDroppedKey] = useState<string | null>(null);
  const [chapterPickerStageId, setChapterPickerStageId] = useState<
    string | null
  >(null);
  const [boardPickerStageId, setBoardPickerStageId] = useState<string | null>(
    null,
  );
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const activeBookId = useBookStore((s) => s.book?.id ?? null);
  const stageStoreByBook = useBoardStageStore((s) => s.byBookId);
  const toggleStageLinkedBoard = useBoardStageStore(
    (s) => s.toggleStageLinkedBoard,
  );
  const multiBoardByBook = useMultiBoardStore((s) => s.byBookId);
  const jumpToWhiteboard = useUiStore((s) => s.jumpToWhiteboard);
  const showToast = useUiStore((s) => s.showToast);

  const bookBoards = useMemo(
    () =>
      activeBookId
        ? (multiBoardByBook[activeBookId]?.boards ?? [DEFAULT_BOARD])
        : [DEFAULT_BOARD],
    [activeBookId, multiBoardByBook],
  );
  const boardById = useMemo(
    () => new Map(bookBoards.map((b) => [b.id, b])),
    [bookBoards],
  );
  const stageBoardIdsMap = useMemo(
    () => (activeBookId ? stageStoreByBook[activeBookId]?.stageBoardIds : undefined) ?? {},
    [activeBookId, stageStoreByBook],
  );
  const dragRef = useRef<PointerDragState | null>(null);
  const dropStageRef = useRef<string | null>(null);
  const dropInboxRef = useRef<boolean>(false);

  const globalKeySet = useMemo(
    () => new Set(globalItemKeys),
    [globalItemKeys],
  );
  const chapterById = useMemo(
    () => new Map(chapters.map((c) => [c.id, c])),
    [chapters],
  );
  const stageNameById = useMemo(
    () => new Map(stages.map((s) => [s.id, s.name])),
    [stages],
  );

  const validStageIds = useMemo(
    () => new Set(stages.map((s) => s.id)),
    [stages],
  );

  const allItems = useMemo<OrganizerItem[]>(() => {
    const list: OrganizerItem[] = [];
    for (const ent of entities) {
      const meta =
        ent.kind === 'character'
          ? {
              label: '角色',
              color: 'var(--color-char)',
              bg: 'var(--color-char-bg)',
              icon: <User className="h-3 w-3" />,
            }
          : ent.kind === 'location'
            ? {
                label: '地点',
                color: 'var(--color-loc)',
                bg: 'var(--color-loc-bg)',
                icon: <MapPin className="h-3 w-3" />,
              }
            : {
                label: '设定',
                color: 'var(--color-lore)',
                bg: 'var(--color-lore-bg)',
                icon: <BookOpen className="h-3 w-3" />,
              };
      list.push({
        itemKey: makeStageItemKey('entity', ent.id),
        refType: 'entity',
        id: ent.id,
        kindLabel: meta.label,
        title: ent.name,
        subtitle: ent.summary || ent.detailsMd || '设定档案',
        color: meta.color,
        bg: meta.bg,
        icon: meta.icon,
        filterGroup: ent.kind,
      });
    }
    for (const fs of foreshadowings) {
      list.push({
        itemKey: makeStageItemKey('foreshadowing', fs.id),
        refType: 'foreshadowing',
        id: fs.id,
        kindLabel: '伏笔',
        title: `✦ ${fs.title}`,
        subtitle: fs.excerpt || fs.note || '伏笔线索',
        color: 'var(--color-fs)',
        bg: 'var(--color-fs-bg)',
        icon: <Sparkles className="h-3 w-3" />,
        filterGroup: 'foreshadow',
      });
    }
    return list;
  }, [entities, foreshadowings]);

  const itemByKey = useMemo(
    () => new Map(allItems.map((i) => [i.itemKey, i])),
    [allItems],
  );

  const unassignedItems = useMemo(
    () =>
      allItems.filter((item) => {
        if (globalKeySet.has(item.itemKey)) return false;
        const assigned = (itemStageMap[item.itemKey] ?? []).filter((sid) =>
          validStageIds.has(sid),
        );
        return assigned.length === 0;
      }),
    [allItems, globalKeySet, itemStageMap, validStageIds],
  );

  const inboxItems = useMemo(() => {
    const base = inboxMode === 'unassigned' ? unassignedItems : allItems;
    const q = inboxQuery.trim().toLowerCase();
    return base.filter((item) => {
      if (inboxKind !== 'all' && item.filterGroup !== inboxKind) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [inboxMode, unassignedItems, allItems, inboxKind, inboxQuery]);

  const allCollapsed =
    stages.length > 0 && stages.every((s) => collapsedStages[s.id]);

  const toggleAllCollapsed = () => {
    const nextVal = !allCollapsed;
    const nextMap: Record<string, boolean> = {};
    for (const st of stages) {
      nextMap[st.id] = nextVal;
    }
    setCollapsedStages(nextMap);
  };

  const handleMoveStageOrder = (stageId: string, delta: -1 | 1) => {
    const ids = stages.map((s) => s.id);
    const idx = ids.indexOf(stageId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(nextIdx, 0, moved);
    onReorderStages(next);
  };

  // 指针拖拽（兼容桌面鼠标与安卓平板触控/手写笔，阻止触控滚动劫持）
  useEffect(() => {
    const handleTouchMove = (e: TouchEvent) => {
      if (dragRef.current?.active) {
        e.preventDefault();
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const isNowActive = cur.active || dist > 5;
      const dx = e.clientX - cur.x;
      const nextTilt = Math.max(-6, Math.min(6, cur.tilt * 0.65 + dx * 0.35));
      const updated: PointerDragState = {
        ...cur,
        x: e.clientX,
        y: e.clientY,
        tilt: nextTilt,
        active: isNowActive,
      };
      dragRef.current = updated;
      if (!isNowActive) return;

      setDragState(updated);

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const stageEl = el?.closest<HTMLElement>('[data-stage-drop-id]');
      const inboxEl = el?.closest<HTMLElement>('[data-inbox-drop="1"]');
      const nextStageId = stageEl?.dataset.stageDropId ?? null;
      const nextInbox = Boolean(inboxEl && cur.fromStageId);

      if (dropStageRef.current !== nextStageId) {
        dropStageRef.current = nextStageId;
        setDropTargetStageId(nextStageId);
      }
      if (dropInboxRef.current !== nextInbox) {
        dropInboxRef.current = nextInbox;
        setDropOverInbox(nextInbox);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (cur.active) {
        const targetStageId = dropStageRef.current;
        const targetInbox = dropInboxRef.current;
        if (targetStageId && targetStageId !== cur.fromStageId) {
          onMoveItemBetweenStages(cur.itemKey, cur.fromStageId, targetStageId);
          const landed = `${targetStageId}::${cur.itemKey}`;
          setJustDroppedKey(landed);
          setTimeout(() => {
            setJustDroppedKey((prev) => (prev === landed ? null : prev));
          }, 620);
        } else if (targetInbox && cur.fromStageId) {
          onToggleItemInStage(cur.itemKey, cur.fromStageId);
        }
      }
      dragRef.current = null;
      dropStageRef.current = null;
      dropInboxRef.current = false;
      setDragState(null);
      setDropTargetStageId(null);
      setDropOverInbox(false);
    };

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [onMoveItemBetweenStages, onToggleItemInStage]);

  const beginPointerDrag = (
    event: React.PointerEvent,
    item: OrganizerItem,
    fromStageId: string | null,
  ) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, textarea')) return;
    event.preventDefault();
    dragRef.current = {
      pointerId: event.pointerId,
      itemKey: item.itemKey,
      fromStageId,
      kindLabel: item.kindLabel,
      title: item.title,
      subtitle: item.subtitle,
      color: item.color,
      bg: item.bg,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      tilt: 0,
      active: false,
    };
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-hidden select-none lg:flex-row">
      {/* 左侧：拾光风格「待整理区」(Inbox Tray) */}
      <section
        data-inbox-drop="1"
        className="flex min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-[22px] transition-colors lg:w-[310px]"
        style={{
          backgroundColor: dropOverInbox
            ? 'var(--color-stage-bg)'
            : 'var(--bg-surface)',
          border: `1.5px solid ${
            dropOverInbox ? 'var(--color-stage)' : 'var(--border-subtle)'
          }`,
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {/* 待整理区顶栏 */}
        <div
          className="flex shrink-0 flex-col gap-2.5 p-3.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Inbox
                className="h-4 w-4"
                style={{ color: 'var(--color-stage)' }}
              />
              <span
                className="font-serif-literary text-[14px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                待整理区
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {unassignedItems.length}
              </span>
            </div>

            <div
              className="inline-flex rounded-full p-0.5 text-[11px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setInboxMode('unassigned')}
                className="cursor-pointer rounded-full px-2 py-0.5 font-medium"
                style={{
                  backgroundColor:
                    inboxMode === 'unassigned'
                      ? 'var(--bg-surface)'
                      : 'transparent',
                  color:
                    inboxMode === 'unassigned'
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                }}
              >
                未归属
              </button>
              <button
                type="button"
                onClick={() => setInboxMode('all')}
                className="cursor-pointer rounded-full px-2 py-0.5 font-medium"
                style={{
                  backgroundColor:
                    inboxMode === 'all' ? 'var(--bg-surface)' : 'transparent',
                  color:
                    inboxMode === 'all'
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                }}
              >
                全部
              </button>
            </div>
          </div>

          <div
            className="flex items-center gap-2 rounded-[10px] px-2.5 py-1.5"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <Search
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={inboxQuery}
              onChange={(e) => setInboxQuery(e.target.value)}
              placeholder="筛选待整理要素…"
              className="w-full bg-transparent text-[12px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: '全' },
                { id: 'character', label: '角色' },
                { id: 'location', label: '地点' },
                { id: 'lore', label: '设定' },
                { id: 'foreshadow', label: '伏笔' },
              ] as const
            ).map((tab) => {
              const active = inboxKind === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInboxKind(tab.id)}
                  className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: active
                      ? 'var(--text-primary)'
                      : 'var(--bg-subtle)',
                    color: active
                      ? 'var(--bg-surface)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 待整理要素独立滚动列表 */}
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
          {dropOverInbox ? (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="mb-2 flex items-center justify-center gap-1.5 rounded-[12px] py-2 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--color-stage-bg)',
                color: 'var(--color-stage)',
                border: '1.5px dashed var(--color-stage)',
              }}
            >
              <Inbox className="h-3.5 w-3.5" />
              <span>松手将卡片移出当前阶段</span>
            </motion.div>
          ) : null}
          {inboxItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <InkEmptyIllustration variant="inbox" className="mb-2 h-14 w-16" />
              <p
                className="m-0 text-[12px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {inboxMode === 'unassigned'
                  ? '所有要素均已归入阶段'
                  : '没有匹配的要素'}
              </p>
              <p
                className="mt-1 mb-0 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                也可把右侧阶段内的卡片拖回此处移出
              </p>
            </div>
          ) : (
            inboxItems.map((item) => {
              const isGlobal = globalKeySet.has(item.itemKey);
              const isBeingDragged =
                Boolean(dragState?.active) &&
                dragState?.itemKey === item.itemKey &&
                dragState?.fromStageId === null;
              return (
                <motion.div
                  key={item.itemKey}
                  whileHover={
                    dragState?.active ? undefined : { y: -1.5, scale: 1.01 }
                  }
                  transition={{ duration: 0.16 }}
                  onPointerDown={(e) => beginPointerDrag(e, item, null)}
                  className="group flex shrink-0 touch-none cursor-grab items-center justify-between gap-2 rounded-[12px] px-2.5 py-2 transition-all hover:bg-[var(--bg-subtle)] active:cursor-grabbing"
                  style={{
                    backgroundColor: isBeingDragged
                      ? item.bg
                      : 'var(--bg-base)',
                    border: isBeingDragged
                      ? `1.5px dashed ${item.color}`
                      : '1px solid var(--border-subtle)',
                    opacity: isBeingDragged ? 0.36 : 1,
                    transform: isBeingDragged ? 'scale(0.97)' : undefined,
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <GripVertical
                      className="h-3.5 w-3.5 shrink-0 opacity-45"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                      style={{ backgroundColor: item.bg, color: item.color }}
                    >
                      {item.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span
                          className="truncate text-[13px] font-medium"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {item.title}
                        </span>
                        {isGlobal ? (
                          <span
                            className="shrink-0 rounded-full px-1.5 py-0.2 text-[9.5px] font-medium"
                            style={{
                              backgroundColor: 'var(--color-stage-bg)',
                              color: 'var(--color-stage)',
                            }}
                          >
                            常驻
                          </span>
                        ) : null}
                      </div>
                      <div
                        className="truncate text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleGlobalItem(item.itemKey)}
                      title={
                        isGlobal
                          ? '取消全书常驻（如主角/主大陆）'
                          : '设为全书常驻（贯穿所有阶段，无需反复添加）'
                      }
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-opacity"
                      style={{
                        backgroundColor: isGlobal
                          ? 'var(--color-stage-bg)'
                          : 'transparent',
                        color: isGlobal
                          ? 'var(--color-stage)'
                          : 'var(--text-muted)',
                      }}
                    >
                      <Globe className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectItem(item.refType, item.id)}
                      className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] opacity-0 transition-opacity group-hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      查看
                    </button>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </section>

      {/* 右侧：拾光风格「阶段文件夹整理画布」 */}
      <section className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        {/* 画布工具栏 */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[16px] px-4 py-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span
            className="text-[12px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            拖拽左侧要素直接放入阶段文件夹，或在阶段间自由拖拽调整归属
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleAllCollapsed}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              {allCollapsed ? '全部展开' : '全部折叠'}
            </button>
            <button
              type="button"
              onClick={onAddStage}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新建阶段文件夹
            </button>
          </div>
        </div>

        {/* 阶段文件夹网格（独立滚动，留足四周内边距避免拖拽悬停放大动效被左侧或顶部裁切） */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2.5 pb-6">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {stages.map((stage, idx) => {
              const isCollapsed = Boolean(collapsedStages[stage.id]);
              const isDropTarget = dropTargetStageId === stage.id;
              const explicitKeys = new Set(
                Object.entries(itemStageMap)
                  .filter(([, stageIds]) => stageIds.includes(stage.id))
                  .map(([key]) => key),
              );
              const members = Array.from(explicitKeys)
                .map((key) => itemByKey.get(key))
                .filter((x): x is OrganizerItem => Boolean(x));
              const globalMembers = globalItemKeys
                .filter((key) => !explicitKeys.has(key))
                .map((key) => itemByKey.get(key))
                .filter((x): x is OrganizerItem => Boolean(x));
              const linkedChapterIds = stageChapterIds[stage.id] ?? [];
              const linkedChapters = linkedChapterIds
                .map((cid) => chapterById.get(cid))
                .filter((c): c is Chapter => Boolean(c));
              const linkedWords = linkedChapters.reduce(
                (sum, c) => sum + c.wordCount,
                0,
              );

              return (
                <div
                  key={stage.id}
                  data-stage-drop-id={stage.id}
                  className="flex flex-col transition-transform duration-200"
                  style={{
                    transform: isDropTarget ? 'scale(1.012)' : undefined,
                  }}
                >
                  {/* 文件夹页签头 */}
                  <div className="flex items-end justify-between px-3">
                    <div
                      className="inline-flex items-center gap-1.5 rounded-t-[10px] px-3 py-1 text-[11px] font-semibold"
                      style={{
                        backgroundColor: isDropTarget
                          ? 'var(--color-stage)'
                          : 'var(--color-stage-bg)',
                        color: isDropTarget
                          ? 'var(--bg-surface)'
                          : 'var(--color-stage)',
                        border: '1px solid var(--border-subtle)',
                        borderBottom: 'none',
                      }}
                    >
                      <Flag className="h-3 w-3" />
                      <span>STAGE {String(idx + 1).padStart(2, '0')}</span>
                      <span className="opacity-80 tabular-nums">
                        · {members.length} 项
                      </span>
                    </div>
                  </div>

                  {/* 文件夹主体 */}
                  <div
                    className="flex flex-col overflow-hidden rounded-[16px] rounded-tl-[6px] transition-all"
                    style={{
                      backgroundColor: isDropTarget
                        ? 'var(--color-stage-bg)'
                        : 'var(--bg-surface)',
                      border: `1.5px solid ${
                        isDropTarget
                          ? 'var(--color-stage)'
                          : 'var(--border-subtle)'
                      }`,
                      boxShadow: isDropTarget
                        ? 'var(--shadow-md)'
                        : 'var(--shadow-sm)',
                    }}
                  >
                    <div
                      className="flex items-start justify-between gap-2 px-4 pt-3 pb-2.5"
                      style={{
                        borderBottom: isCollapsed
                          ? 'none'
                          : '1px dashed var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <input
                          type="text"
                          value={stage.name}
                          onChange={(e) =>
                            onUpdateStage(stage.id, { name: e.target.value })
                          }
                          aria-label="阶段名称"
                          className="font-serif-literary w-full bg-transparent text-[16px] font-semibold outline-none"
                          style={{ color: 'var(--text-primary)' }}
                        />
                        <input
                          type="text"
                          value={stage.summary ?? ''}
                          onChange={(e) =>
                            onUpdateStage(stage.id, { summary: e.target.value })
                          }
                          placeholder="添加本阶段剧情主题摘要…"
                          aria-label="阶段摘要"
                          className="mt-0.5 w-full bg-transparent text-[12px] outline-none"
                          style={{ color: 'var(--text-muted)' }}
                        />
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStageOrder(stage.id, -1)}
                          title="前移阶段"
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md disabled:opacity-30"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === stages.length - 1}
                          onClick={() => handleMoveStageOrder(stage.id, 1)}
                          title="后移阶段"
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md disabled:opacity-30"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedStages((prev) => ({
                              ...prev,
                              [stage.id]: !isCollapsed,
                            }))
                          }
                          title={isCollapsed ? '展开阶段内容' : '折叠阶段内容'}
                          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {isCollapsed ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronUp className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {stages.length > 1 ? (
                          <button
                            type="button"
                            onClick={(e) => onDeleteStage(stage, e)}
                            title="移入回收站"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                            style={{ color: 'var(--danger-color)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <AnimatePresence initial={false}>
                      {!isCollapsed ? (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="overflow-hidden"
                        >
                          <div className="min-h-[108px] p-3.5">
                            {/* 阶段关联目录大纲规划条 */}
                            <div
                              className="mb-3 flex flex-col gap-1.5 rounded-[12px] px-3 py-2"
                              style={{
                                backgroundColor: 'var(--bg-base)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] font-medium"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  <FileText
                                    className="h-3 w-3"
                                    style={{ color: 'var(--color-stage)' }}
                                  />
                                  <span>
                                    大纲章节规划 · {linkedChapters.length} 章
                                    {linkedWords > 0
                                      ? ` (${linkedWords.toLocaleString()} 字)`
                                      : ''}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setChapterPickerStageId(stage.id)
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-colors"
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    color: 'var(--color-stage)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  <Plus className="h-2.5 w-2.5" />
                                  关联大纲章节
                                </button>
                              </div>

                              {linkedChapters.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {linkedChapters.map((ch) => (
                                    <div
                                      key={ch.id}
                                      className="inline-flex max-w-[190px] items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
                                      style={{
                                        backgroundColor: 'var(--bg-surface)',
                                        border: '1px solid var(--border-subtle)',
                                        color: 'var(--text-primary)',
                                      }}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => onJumpToChapter(ch.id)}
                                        title={`跳转写作：《${ch.title}》`}
                                        className="cursor-pointer truncate hover:underline"
                                      >
                                        《{ch.title || '未命名章节'}》
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onToggleChapterInStage(
                                            stage.id,
                                            ch.id,
                                          )
                                        }
                                        title="取消关联"
                                        className="shrink-0 cursor-pointer opacity-55 hover:opacity-100"
                                      >
                                        <X className="h-2.5 w-2.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span
                                  className="text-[10.5px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  尚未关联章节，点击右上角弹窗批量勾选（支持 Shift 区间复选）
                                </span>
                              )}
                            </div>

                            {/* 阶段关联白板（可一键跳转到对应关系白板/灵感看板） */}
                            {activeBookId ? (
                              <div
                                className="mb-2.5 flex flex-col gap-1.5 rounded-[11px] px-2.5 py-2"
                                style={{
                                  backgroundColor: 'var(--bg-base)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className="inline-flex items-center gap-1 text-[11px] font-medium"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    <LayoutGrid
                                      className="h-3 w-3"
                                      style={{ color: 'var(--color-lore)' }}
                                    />
                                    关联白板（
                                    {(stageBoardIdsMap[stage.id] ?? []).filter(
                                      (bid) => boardById.has(bid),
                                    ).length}
                                    ）
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBoardPickerStageId((prev) =>
                                        prev === stage.id ? null : stage.id,
                                      )
                                    }
                                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-medium hover:bg-[var(--bg-subtle)]"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      border: '1px solid var(--border-subtle)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    <Plus className="h-2.5 w-2.5" />
                                    关联白板
                                  </button>
                                </div>

                                {(stageBoardIdsMap[stage.id] ?? []).filter(
                                  (bid) => boardById.has(bid),
                                ).length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {(stageBoardIdsMap[stage.id] ?? []).map(
                                      (bid) => {
                                        const b = boardById.get(bid);
                                        if (!b) return null;
                                        return (
                                          <button
                                            key={bid}
                                            type="button"
                                            onClick={() => {
                                              jumpToWhiteboard(bid);
                                              showToast(
                                                `已跳转至白板「${b.name}」`,
                                              );
                                            }}
                                            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85"
                                            style={{
                                              backgroundColor:
                                                'var(--color-lore-bg)',
                                              color: 'var(--color-lore)',
                                            }}
                                          >
                                            <span>{b.name}</span>
                                            <ArrowUpRight className="h-3 w-3" />
                                          </button>
                                        );
                                      },
                                    )}
                                  </div>
                                ) : (
                                  <span
                                    className="text-[10.5px]"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    绑定本阶段对应的关系白板或灵感看板，点击即可一键跳转
                                  </span>
                                )}

                                {boardPickerStageId === stage.id ? (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {bookBoards.map((b) => {
                                      const linked = (
                                        stageBoardIdsMap[stage.id] ?? []
                                      ).includes(b.id);
                                      return (
                                        <button
                                          key={b.id}
                                          type="button"
                                          onClick={() =>
                                            toggleStageLinkedBoard(
                                              activeBookId,
                                              stage.id,
                                              b.id,
                                            )
                                          }
                                          className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                          style={{
                                            backgroundColor: linked
                                              ? 'var(--color-lore-bg)'
                                              : 'var(--bg-surface)',
                                            color: linked
                                              ? 'var(--color-lore)'
                                              : 'var(--text-secondary)',
                                            border: `1px solid ${
                                              linked
                                                ? 'var(--color-lore)'
                                                : 'var(--border-subtle)'
                                            }`,
                                          }}
                                        >
                                          {linked ? '✓ ' : '+ '}
                                          {b.name}
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {isDropTarget && dragState?.active ? (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.96 }}
                                animate={{ opacity: 1, scale: 1 }}
                                className="mb-2.5 flex items-center justify-center gap-1.5 rounded-[12px] py-2 text-[12px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--color-stage)',
                                  border: '1.5px dashed var(--color-stage)',
                                  boxShadow: 'var(--shadow-sm)',
                                }}
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                <span>
                                  松手放入「{stage.name}」：{dragState.title}
                                </span>
                              </motion.div>
                            ) : null}

                            {members.length === 0 && globalMembers.length === 0 ? (
                              <div
                                className="flex h-[84px] items-center justify-center rounded-[12px] text-[12px]"
                                style={{
                                  backgroundColor: 'var(--bg-base)',
                                  border: '1px dashed var(--border-strong)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                按住左侧要素直接拖入此处（主角/主大陆可点地球图标设为全书常驻）
                              </div>
                            ) : (
                              <div className="flex flex-col gap-2.5">
                                {members.length > 0 ? (
                                  <div className="flex flex-wrap gap-2">
                                    {members.map((member) => {
                                      const noteKey = `${stage.id}::${member.itemKey}`;
                                      const stageNote =
                                        itemStageNotes[member.itemKey]?.[
                                          stage.id
                                        ] ?? '';
                                      const isEditingNote =
                                        editingNoteKey === noteKey;
                                      const isLanded =
                                        justDroppedKey === noteKey;
                                      const isChipDragged =
                                        Boolean(dragState?.active) &&
                                        dragState?.itemKey === member.itemKey &&
                                        dragState?.fromStageId === stage.id;
                                      return (
                                        <motion.div
                                          key={member.itemKey}
                                          animate={
                                            isLanded
                                              ? { scale: [0.86, 1.06, 1] }
                                              : { scale: isChipDragged ? 0.94 : 1 }
                                          }
                                          transition={{
                                            duration: isLanded ? 0.36 : 0.16,
                                          }}
                                          onPointerDown={(e) =>
                                            beginPointerDrag(
                                              e,
                                              member,
                                              stage.id,
                                            )
                                          }
                                          className="group/chip flex max-w-[260px] touch-none cursor-grab flex-col gap-1 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium active:cursor-grabbing"
                                          style={{
                                            touchAction: 'none',
                                            backgroundColor: member.bg,
                                            color: member.color,
                                            border: isChipDragged
                                              ? `1.5px dashed ${member.color}`
                                              : isLanded
                                                ? `1.5px solid ${member.color}`
                                                : '1px solid transparent',
                                            opacity: isChipDragged ? 0.35 : 1,
                                            boxShadow: isLanded
                                              ? 'var(--shadow-md)'
                                              : 'none',
                                          }}
                                        >
                                          <div className="flex items-center gap-1.5">
                                            <span className="shrink-0">
                                              {member.icon}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onInspectItem(
                                                  member.refType,
                                                  member.id,
                                                )
                                              }
                                              className="cursor-pointer truncate text-left hover:underline"
                                            >
                                              {member.title}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingNoteKey(noteKey);
                                                setNoteDraft(stageNote);
                                              }}
                                              title="记录该要素在本阶段的专属状态"
                                              className="ml-0.5 shrink-0 cursor-pointer opacity-60 transition-opacity hover:opacity-100"
                                            >
                                              <Pencil className="h-2.5 w-2.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onToggleItemInStage(
                                                  member.itemKey,
                                                  stage.id,
                                                )
                                              }
                                              title={`移出「${stage.name}」`}
                                              className="shrink-0 cursor-pointer opacity-55 transition-opacity hover:opacity-100"
                                            >
                                              <X className="h-3 w-3" />
                                            </button>
                                          </div>
                                          {isEditingNote ? (
                                            <input
                                              type="text"
                                              autoFocus
                                              value={noteDraft}
                                              onChange={(e) =>
                                                setNoteDraft(e.target.value)
                                              }
                                              onBlur={() => {
                                                onSetItemStageNote(
                                                  member.itemKey,
                                                  stage.id,
                                                  noteDraft,
                                                );
                                                setEditingNoteKey(null);
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  onSetItemStageNote(
                                                    member.itemKey,
                                                    stage.id,
                                                    noteDraft,
                                                  );
                                                  setEditingNoteKey(null);
                                                } else if (e.key === 'Escape') {
                                                  setEditingNoteKey(null);
                                                }
                                              }}
                                              placeholder="本阶段状态（如：隐瞒身份/重伤）"
                                              className="w-full rounded px-1.5 py-0.5 text-[11px] font-normal outline-none"
                                              style={{
                                                backgroundColor:
                                                  'var(--bg-surface)',
                                                color: 'var(--text-primary)',
                                              }}
                                            />
                                          ) : stageNote ? (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingNoteKey(noteKey);
                                                setNoteDraft(stageNote);
                                              }}
                                              className="cursor-pointer truncate text-left text-[10.5px] font-normal opacity-85 hover:underline"
                                            >
                                              状态：{stageNote}
                                            </button>
                                          ) : null}
                                        </motion.div>
                                      );
                                    })}
                                  </div>
                                ) : null}

                                {globalMembers.length > 0 ? (
                                  <div
                                    className="flex flex-col gap-1.5 rounded-xl px-2.5 py-2"
                                    style={{
                                      backgroundColor: 'var(--bg-base)',
                                      border: '1px dashed var(--border-subtle)',
                                    }}
                                  >
                                    <span
                                      className="inline-flex items-center gap-1 text-[10.5px] font-medium"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      <Globe className="h-3 w-3" />
                                      全书常驻要素（可点铅笔写本阶段独立状态）
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {globalMembers.map((gm) => {
                                        const noteKey = `${stage.id}::${gm.itemKey}`;
                                        const stageNote =
                                          itemStageNotes[gm.itemKey]?.[
                                            stage.id
                                          ] ?? '';
                                        const isEditingNote =
                                          editingNoteKey === noteKey;
                                        return (
                                          <div
                                            key={gm.itemKey}
                                            className="flex max-w-[240px] flex-col gap-0.5 rounded-lg px-2 py-1 text-[11.5px]"
                                            style={{
                                              backgroundColor:
                                                'var(--bg-surface)',
                                              border:
                                                '1px solid var(--border-subtle)',
                                              color: gm.color,
                                            }}
                                          >
                                            <div className="flex items-center gap-1">
                                              <span className="shrink-0">
                                                {gm.icon}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  onInspectItem(
                                                    gm.refType,
                                                    gm.id,
                                                  )
                                                }
                                                className="cursor-pointer truncate font-medium hover:underline"
                                              >
                                                {gm.title}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEditingNoteKey(noteKey);
                                                  setNoteDraft(stageNote);
                                                }}
                                                title="记录该常驻要素在本阶段的状态"
                                                className="ml-0.5 shrink-0 cursor-pointer opacity-60 hover:opacity-100"
                                              >
                                                <Pencil className="h-2.5 w-2.5" />
                                              </button>
                                            </div>
                                            {isEditingNote ? (
                                              <input
                                                type="text"
                                                autoFocus
                                                value={noteDraft}
                                                onChange={(e) =>
                                                  setNoteDraft(e.target.value)
                                                }
                                                onBlur={() => {
                                                  onSetItemStageNote(
                                                    gm.itemKey,
                                                    stage.id,
                                                    noteDraft,
                                                  );
                                                  setEditingNoteKey(null);
                                                }}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') {
                                                    onSetItemStageNote(
                                                      gm.itemKey,
                                                      stage.id,
                                                      noteDraft,
                                                    );
                                                    setEditingNoteKey(null);
                                                  } else if (
                                                    e.key === 'Escape'
                                                  ) {
                                                    setEditingNoteKey(null);
                                                  }
                                                }}
                                                placeholder="本阶段状态…"
                                                className="w-full rounded px-1.5 py-0.5 text-[10.5px] outline-none"
                                                style={{
                                                  backgroundColor:
                                                    'var(--bg-base)',
                                                  color: 'var(--text-primary)',
                                                }}
                                              />
                                            ) : stageNote ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setEditingNoteKey(noteKey);
                                                  setNoteDraft(stageNote);
                                                }}
                                                className="cursor-pointer truncate text-left text-[10px] opacity-85 hover:underline"
                                              >
                                                状态：{stageNote}
                                              </button>
                                            ) : null}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 指针拖拽浮空跟随立体卡片（随拖动速度微倾 + 目标落点动态提示） */}
      {dragState && dragState.active ? (
        <div
          className="pointer-events-none fixed z-[9999] flex w-[238px] flex-col gap-1 rounded-[16px] px-3.5 py-2.5 backdrop-blur-md"
          style={{
            left: dragState.x + 14,
            top: dragState.y - 22,
            transform: `rotate(${dragState.tilt.toFixed(1)}deg) scale(1.03)`,
            backgroundColor: 'var(--bg-surface)',
            border: `1.5px solid ${dragState.color}`,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: dragState.bg,
                color: dragState.color,
              }}
            >
              {dragState.kindLabel}
            </span>
            <span
              className="truncate text-[10.5px] font-medium"
              style={{
                color:
                  dropTargetStageId || dropOverInbox
                    ? 'var(--color-stage)'
                    : 'var(--text-muted)',
              }}
            >
              {dropTargetStageId
                ? `✦ 放入「${stageNameById.get(dropTargetStageId) ?? '阶段'}」`
                : dropOverInbox
                  ? '↩ 移回待整理区'
                  : '拖入右侧阶段文件夹'}
            </span>
          </div>
          <div
            className="truncate text-[13.5px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {dragState.title}
          </div>
          <div
            className="truncate text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {dragState.subtitle}
          </div>
        </div>
      ) : null}
      {/* 阶段关联大纲章节独立弹窗（支持 Shift 区间复选） */}
      <StageChapterLinkModal
        open={Boolean(chapterPickerStageId)}
        stage={
          chapterPickerStageId
            ? stages.find((s) => s.id === chapterPickerStageId) ?? null
            : null
        }
        chapters={chapters}
        selectedChapterIds={
          chapterPickerStageId ? (stageChapterIds[chapterPickerStageId] ?? []) : []
        }
        allStageChapterIds={stageChapterIds}
        stages={stages}
        onApply={(nextIds) => {
          if (!chapterPickerStageId) return;
          onSetStageChapters(chapterPickerStageId, nextIds);
        }}
        onClose={() => setChapterPickerStageId(null)}
      />
    </div>
  );
}
