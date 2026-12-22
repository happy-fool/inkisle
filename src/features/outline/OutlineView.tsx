import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Feather,
  Flag,
  GripVertical,
  Layers,
  LayoutGrid,
  ListTree,
  MapPin,
  Pencil,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { StagePickerModal } from '@/features/codex/StagePickerModal';
import { LocationPickerModal } from '@/features/outline/LocationPickerModal';
import {
  DEFAULT_STAGES,
  useBoardStageStore,
  type StoryStage,
} from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import {
  composeVolumeHierarchy,
  DEFAULT_HIERARCHY_CONFIG,
  formatLevelTag,
  parseVolumeHierarchy,
  sortChaptersByHierarchyMode,
  useHierarchyStore,
  type HierarchyConfig,
  type HierarchyDepth,
  type HierarchyNumbering,
  type HierarchySortMode,
} from '@/stores/hierarchyStore';
import { useUiStore } from '@/stores/uiStore';
import type { Chapter, ForeshadowStatus } from '@/types/schema';

interface OutlineViewProps {
  onBeforeSwitchChapter: () => Promise<boolean>;
}

const DOT_COLOR: Record<ForeshadowStatus, string> = {
  planted: 'var(--color-fs)',
  hinted: 'var(--color-hinted)',
  resolved: 'var(--color-resolved)',
};

const DOT_BG: Record<ForeshadowStatus, string> = {
  planted: 'var(--color-fs-bg)',
  hinted: 'var(--color-hinted-bg)',
  resolved: 'var(--color-resolved-bg)',
};

const STATUS_LABEL: Record<ForeshadowStatus, string> = {
  planted: '未回收',
  hinted: '已铺垫',
  resolved: '已回收',
};

type OutlineViewMode = 'cards' | 'hierarchy';
const OUTLINE_VIEW_STORAGE_KEY = 'inkisle_outline_view_v1';

function readInitialOutlineView(): OutlineViewMode {
  if (typeof window === 'undefined') return 'cards';
  const raw = window.localStorage.getItem(OUTLINE_VIEW_STORAGE_KEY);
  return raw === 'hierarchy' ? 'hierarchy' : 'cards';
}

export function OutlineView({ onBeforeSwitchChapter }: OutlineViewProps) {
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const mapPins = useBookStore((state) => state.mapPins);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const createChapter = useBookStore((state) => state.createChapter);
  const deleteChapter = useBookStore((state) => state.deleteChapter);
  const updateChapterLocal = useBookStore((state) => state.updateChapterLocal);
  const persistChapter = useBookStore((state) => state.persistChapter);
  const reorderChapters = useBookStore((state) => state.reorderChapters);

  const configsByBookId = useHierarchyStore((state) => state.configsByBookId);
  const presets = useHierarchyStore((state) => state.presets);
  const setBookConfig = useHierarchyStore((state) => state.setBookConfig);
  const savePreset = useHierarchyStore((state) => state.savePreset);
  const deletePreset = useHierarchyStore((state) => state.deletePreset);

  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const openDrawerAndFocus = useUiStore((state) => state.openDrawerAndFocus);
  const triggerTrashFly = useUiStore((state) => state.triggerTrashFly);
  const showToast = useUiStore((state) => state.showToast);

  const stageByBook = useBoardStageStore((state) => state.byBookId);
  const addStage = useBoardStageStore((state) => state.addStage);
  const toggleChapterInStage = useBoardStageStore(
    (state) => state.toggleChapterInStage,
  );
  const setChapterStage = useBoardStageStore((state) => state.setChapterStage);

  const bookStages = useMemo<StoryStage[]>(
    () => (book ? stageByBook[book.id]?.stages : undefined) ?? DEFAULT_STAGES,
    [book, stageByBook],
  );
  const stageChapterIds = useMemo<Record<string, string[]>>(
    () => (book ? stageByBook[book.id]?.stageChapterIds : undefined) ?? {},
    [book, stageByBook],
  );
  const stageChapterCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of bookStages) {
      map.set(st.id, (stageChapterIds[st.id] ?? []).length);
    }
    return map;
  }, [bookStages, stageChapterIds]);

  const activeConfig: HierarchyConfig =
    (book ? configsByBookId[book.id] : undefined) ?? DEFAULT_HIERARCHY_CONFIG;

  const [viewMode, setViewMode] = useState<OutlineViewMode>(
    readInitialOutlineView,
  );
  const [cardVolumeFilter, setCardVolumeFilter] = useState<string>('all');
  const [locationPickerChapterId, setLocationPickerChapterId] = useState<
    string | null
  >(null);
  const [stagePickerChapterId, setStagePickerChapterId] = useState<
    string | null
  >(null);
  const [editingCardChapterId, setEditingCardChapterId] = useState<
    string | null
  >(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  const handleSwitchViewMode = (mode: OutlineViewMode) => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(OUTLINE_VIEW_STORAGE_KEY, mode);
    }
  };

  // 平滑指针拖拽排序（常驻 window 监听防安卓滚动劫持 + 直接驱动原卡片 GPU transform，还原完整原卡跟手视效）
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const cardElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragOriginRef = useRef<{
    pointerId: number;
    id: string;
    startX: number;
    startY: number;
    rotateDeg: number;
    lastSwapAt: number;
  } | null>(null);

  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const scheduleChapterSave = useCallback(
    (chapterId: string) => {
      const existing = timersRef.current.get(chapterId);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        timersRef.current.delete(chapterId);
        void persistChapter(chapterId);
      }, 500);
      timersRef.current.set(chapterId, timer);
    },
    [persistChapter],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer, chapterId) => {
        clearTimeout(timer);
        void persistChapter(chapterId);
      });
      timers.clear();
    };
  }, [persistChapter]);

  const sortedChapters = useMemo(
    () => sortChaptersByHierarchyMode(chapters, activeConfig.sortMode),
    [chapters, activeConfig.sortMode],
  );

  const orderedIdsRef = useRef<string[]>([]);
  orderedIdsRef.current = sortedChapters.map((c) => c.id);

  const chaptersByIdRef = useRef<Map<string, Chapter>>(new Map());
  chaptersByIdRef.current = new Map(sortedChapters.map((c) => [c.id, c]));

  const viewModeRef = useRef<OutlineViewMode>(viewMode);
  viewModeRef.current = viewMode;

  const activeConfigRef = useRef<HierarchyConfig>(activeConfig);
  activeConfigRef.current = activeConfig;

  // 常驻全局指针拖拽监听：首帧 touchmove 即阻断安卓 WebView 滚动抢占，直接对原卡片 DOM 施加 GPU transform 实现 0 重渲染丝滑跟手
  useEffect(() => {
    const clearDraggedElStyle = (id: string) => {
      const el = cardElMapRef.current.get(id);
      if (el) {
        el.style.transform = '';
        el.style.willChange = '';
      }
    };

    const handleMove = (event: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin || event.pointerId !== origin.pointerId) return;

      const draggedEl = cardElMapRef.current.get(origin.id);
      if (draggedEl) {
        const dx = event.clientX - origin.startX;
        const dy = event.clientY - origin.startY;
        draggedEl.style.willChange = 'transform';
        draggedEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.03) rotate(${origin.rotateDeg}deg)`;
      }

      // 靠近容器上下边缘时自动平滑滚动
      const scroller = mainScrollRef.current;
      if (scroller) {
        const sRect = scroller.getBoundingClientRect();
        const edgeZone = 76;
        if (event.clientY < sRect.top + edgeZone) {
          const ratio = Math.max(
            0.15,
            (sRect.top + edgeZone - event.clientY) / edgeZone,
          );
          scroller.scrollTop -= Math.round(14 * ratio);
        } else if (event.clientY > sRect.bottom - edgeZone) {
          const ratio = Math.max(
            0.15,
            (event.clientY - (sRect.bottom - edgeZone)) / edgeZone,
          );
          scroller.scrollTop += Math.round(14 * ratio);
        }
      }

      const now = Date.now();
      if (now - origin.lastSwapAt < 180) return;

      const ids = orderedIdsRef.current;
      const fromIdx = ids.indexOf(origin.id);
      if (fromIdx < 0) return;

      for (let i = 0; i < ids.length; i += 1) {
        const candidateId = ids[i];
        if (!candidateId || candidateId === origin.id) continue;
        const el = cardElMapRef.current.get(candidateId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const padX = Math.min(18, rect.width * 0.14);
        const padY = Math.min(18, rect.height * 0.14);
        if (
          event.clientX >= rect.left + padX &&
          event.clientX <= rect.right - padX &&
          event.clientY >= rect.top + padY &&
          event.clientY <= rect.bottom - padY
        ) {
          // 层级视图下若跨卷/跨节拖拽，同步更新所属卷使分组视图实时归位
          if (
            viewModeRef.current === 'hierarchy' &&
            activeConfigRef.current.depth > 1
          ) {
            const draggedCh = chaptersByIdRef.current.get(origin.id);
            const targetCh = chaptersByIdRef.current.get(candidateId);
            if (
              draggedCh &&
              targetCh &&
              draggedCh.volumeName !== targetCh.volumeName
            ) {
              updateChapterLocal(origin.id, {
                volumeName: targetCh.volumeName,
              });
              scheduleChapterSave(origin.id);
            }
          }

          const next = [...ids];
          next.splice(fromIdx, 1);
          next.splice(i, 0, origin.id);
          orderedIdsRef.current = next;
          origin.lastSwapAt = now;
          origin.startX = event.clientX;
          origin.startY = event.clientY;
          if (draggedEl) {
            draggedEl.style.transform = `translate3d(0px, 0px, 0) scale(1.03) rotate(${origin.rotateDeg}deg)`;
          }
          void reorderChapters(next);
          break;
        }
      }
    };

    const handleUp = (event: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin || event.pointerId !== origin.pointerId) return;
      clearDraggedElStyle(origin.id);
      dragOriginRef.current = null;
      setDraggingId(null);
    };

    const handleBlur = () => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      clearDraggedElStyle(origin.id);
      dragOriginRef.current = null;
      setDraggingId(null);
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (dragOriginRef.current) {
        event.preventDefault();
      }
    };

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [reorderChapters, scheduleChapterSave, updateChapterLocal]);

  const startCardDrag = (event: React.PointerEvent, chapter: Chapter) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (activeConfig.sortMode !== 'manual') {
      showToast('请先在「目录结构配置」中将排序方式切回「手动拖拽」');
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const rotateDeg = viewModeRef.current === 'cards' ? -0.8 : -0.6;
    dragOriginRef.current = {
      pointerId: event.pointerId,
      id: chapter.id,
      startX: event.clientX,
      startY: event.clientY,
      rotateDeg,
      lastSwapAt: 0,
    };
    const el = cardElMapRef.current.get(chapter.id);
    if (el) {
      el.style.willChange = 'transform';
      el.style.transform = `translate3d(0px, 0px, 0) scale(1.03) rotate(${rotateDeg}deg)`;
    }
    setDraggingId(chapter.id);
  };

  const handleMoveOffset = async (chapterId: string, delta: -1 | 1) => {
    if (activeConfig.sortMode !== 'manual') {
      showToast('当前为自动排序模式，切回「手动拖拽」即可微调顺序');
      return;
    }
    const ids = sortedChapters.map((ch) => ch.id);
    const idx = ids.indexOf(chapterId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;

    const nextIds = [...ids];
    const [moved] = nextIds.splice(idx, 1);
    if (!moved) return;
    nextIds.splice(nextIdx, 0, moved);
    await reorderChapters(nextIds);
    showToast('章节顺序已调整并同步至侧栏与地图');
  };

  const handleEnterWrite = async (chapterId: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    setActiveMode('write');
  };

  const handleCreateChapter = async (volumePath?: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    const created = await createChapter(volumePath);
    if (created) {
      showToast(`已新增「${created.title}」`);
    }
  };

  const updateCurrentConfig = (patch: Partial<HierarchyConfig>) => {
    if (!book) return;
    setBookConfig(book.id, {
      ...activeConfig,
      ...patch,
    });
  };

  const handleSaveAsPreset = () => {
    const label =
      presetNameInput.trim() ||
      `${activeConfig.depth}级（${activeConfig.levelNames
        .slice(0, activeConfig.depth)
        .join('/')}）`;
    savePreset(label, activeConfig);
    setPresetNameInput('');
    showToast(`已保存目录方案「${label}」`);
  };

  const totalWords = chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  const unresolvedFs = foreshadowings.filter(
    (f) => f.status !== 'resolved',
  ).length;
  const leafLevelName =
    activeConfig.levelNames[activeConfig.depth - 1] ?? '章';

  // 按当前配置的 1/2/3 级结构分组展示
  const groupedSections = useMemo(() => {
    if (activeConfig.depth === 1) {
      return [
        {
          key: 'flat',
          l1: '',
          l2: '',
          chapters: sortedChapters,
        },
      ];
    }

    const list: Array<{
      key: string;
      l1: string;
      l2: string;
      chapters: Chapter[];
    }> = [];
    const map = new Map<
      string,
      { key: string; l1: string; l2: string; chapters: Chapter[] }
    >();

    for (const ch of sortedChapters) {
      const parsed = parseVolumeHierarchy(ch.volumeName, activeConfig);
      const key =
        activeConfig.depth === 3 ? `${parsed.l1}::${parsed.l2}` : parsed.l1;
      let bucket = map.get(key);
      if (!bucket) {
        bucket = {
          key,
          l1: parsed.l1,
          l2: activeConfig.depth === 3 ? parsed.l2 : '',
          chapters: [],
        };
        map.set(key, bucket);
        list.push(bucket);
      }
      bucket.chapters.push(ch);
    }

    return list;
  }, [sortedChapters, activeConfig]);

  const pinById = useMemo(
    () => new Map(mapPins.map((p) => [p.id, p])),
    [mapPins],
  );

  const distinctVolumes = useMemo(() => {
    if (activeConfig.depth === 1) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of sortedChapters) {
      const l1 = parseVolumeHierarchy(ch.volumeName, activeConfig).l1;
      if (!seen.has(l1)) {
        seen.add(l1);
        list.push(l1);
      }
    }
    return list;
  }, [sortedChapters, activeConfig]);

  const filteredCardChapters = useMemo(() => {
    if (activeConfig.depth === 1 || cardVolumeFilter === 'all') {
      return sortedChapters;
    }
    return sortedChapters.filter(
      (ch) =>
        parseVolumeHierarchy(ch.volumeName, activeConfig).l1 ===
        cardVolumeFilter,
    );
  }, [sortedChapters, activeConfig, cardVolumeFilter]);

  const locationPickerChapter = useMemo(
    () => chapters.find((c) => c.id === locationPickerChapterId) ?? null,
    [chapters, locationPickerChapterId],
  );

  const editingCardChapter = useMemo(
    () => chapters.find((c) => c.id === editingCardChapterId) ?? null,
    [chapters, editingCardChapterId],
  );

  const handleSoftDeleteChapter = async (
    chapter: Chapter,
    event?: React.MouseEvent,
  ) => {
    if (chapters.length <= 1) {
      showToast('至少保留一个章节，无法删除');
      return;
    }
    triggerTrashFly(
      event ? { x: event.clientX, y: event.clientY } : null,
      chapter.title,
    );
    await deleteChapter(chapter.id);
    if (editingCardChapterId === chapter.id) {
      setEditingCardChapterId(null);
    }
    showToast(`已将「${chapter.title}」移入回收站，可随时还原`);
  };

  return (
    <main
      ref={mainScrollRef}
      className="paper-grain flex flex-1 overflow-y-auto px-4 pt-7 pb-24 sm:px-7"
    >
      <div
        className={`mx-auto w-full transition-[max-width] duration-300 ${
          viewMode === 'cards' ? 'max-w-[1220px]' : 'max-w-[1060px]'
        }`}
      >
        {/* 顶栏 */}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              className="font-serif-literary m-0 text-[22px] font-semibold tracking-[0.02em]"
              style={{ color: 'var(--text-primary)' }}
            >
              大纲编排 · 《{book?.title ?? '潮汐与灰烬'}》
            </h2>
            <p
              className="mt-1.5 mb-0 text-[13px]"
              style={{ color: 'var(--text-muted)' }}
            >
              当前目录结构：
              <strong style={{ color: 'var(--text-secondary)' }}>
                {activeConfig.depth} 级（
                {activeConfig.levelNames.slice(0, activeConfig.depth).join(' → ')}
                ）
              </strong>
              · 修改后与左侧目录栏、世界地图推演实时同步。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-[12px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>
                {chapters.length} {leafLevelName}
              </span>
              <span style={{ color: 'var(--border-strong)' }}>·</span>
              <span className="tabular-nums">
                {totalWords.toLocaleString()} 字
              </span>
              <span style={{ color: 'var(--border-strong)' }}>·</span>
              <span style={{ color: 'var(--color-fs)' }}>
                待回收伏笔 {unresolvedFs}
              </span>
            </div>

            {/* 卡片视图 / 层级大纲 切换胶囊 */}
            <div
              className="inline-flex items-center rounded-full p-0.5"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {(
                [
                  {
                    id: 'cards' as const,
                    label: '卡片视图',
                    icon: <LayoutGrid className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'hierarchy' as const,
                    label: '层级大纲',
                    icon: <ListTree className="h-3.5 w-3.5" />,
                  },
                ] as const
              ).map((tab) => {
                const active = viewMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSwitchViewMode(tab.id)}
                    className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors"
                    style={{
                      color: active
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {active ? (
                      <motion.span
                        layoutId="outline-view-mode-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 440, damping: 32,
                        }}
                        className="absolute inset-0 rounded-full"
                        style={{ backgroundColor: 'var(--text-primary)' }}
                      />
                    ) : null}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      {tab.icon}
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setConfigOpen((prev) => !prev)}
              className="hidden cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium md:inline-flex"
              style={{
                backgroundColor: configOpen
                  ? 'var(--bg-subtle)'
                  : 'var(--bg-surface)',
                border: `1px solid ${
                  configOpen ? 'var(--text-primary)' : 'var(--border-subtle)'
                }`,
                color: 'var(--text-primary)',
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              目录结构配置
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setAiModalOpen(true, 'outline')}
              className="hidden cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-medium md:inline-flex"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--color-lore)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI 大纲灵感
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => void handleCreateChapter()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新增{leafLevelName}
            </motion.button>
          </div>
        </div>

        {/* 可折叠：多级目录结构配置器（1~3级 + 自定义名称 + 编号/排序 + 多配置预设持久化） */}
        <AnimatePresence initial={false}>
          {configOpen ? (
            <motion.section
              key="outline-hierarchy-config"
              initial={{ height: 0, opacity: 0, marginBottom: 0 }}
              animate={{ height: 'auto', opacity: 1, marginBottom: 22 }}
              exit={{ height: 0, opacity: 0, marginBottom: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden rounded-[22px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              <div className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Layers
                      className="h-4 w-4"
                      style={{ color: 'var(--color-lore)' }}
                    />
                    <h3
                      className="font-serif-literary m-0 text-[15px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      自定义目录层级、名称与排序方案
                    </h3>
                  </div>

                  {/* 已保存预设方案快速切换 */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {presets.map((preset) => (
                      <div
                        key={preset.id}
                        className="inline-flex items-center gap-1 rounded-full py-0.5 pr-1.5 pl-2.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!book) return;
                            setBookConfig(book.id, preset.config);
                            showToast(`已应用目录方案「${preset.name}」`);
                          }}
                          className="cursor-pointer font-medium hover:underline"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {preset.name}
                        </button>
                        {presets.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => deletePreset(preset.id)}
                            title="删除方案"
                            className="cursor-pointer opacity-60 hover:opacity-100"
                            style={{ color: 'var(--danger-color)' }}
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 核心参数网格 */}
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
                  {/* 1. 目录级数 */}
                  <div
                    className="rounded-[12px] p-3"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      className="mb-2 text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      目录级数
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([1, 2, 3] as HierarchyDepth[]).map((d) => {
                        const active = activeConfig.depth === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => updateCurrentConfig({ depth: d })}
                            className="cursor-pointer rounded-lg py-1.5 text-[12px] font-medium transition-all"
                            style={{
                              backgroundColor: active
                                ? 'var(--text-primary)'
                                : 'var(--bg-surface)',
                              color: active
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                              border: `1px solid ${
                                active
                                  ? 'var(--text-primary)'
                                  : 'var(--border-subtle)'
                              }`,
                            }}
                          >
                            {d} 级目录
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. 自定义各级目录名称 */}
                  <div
                    className="rounded-[12px] p-3"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      className="mb-2 text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      自定义各级名称（如 卷 / 章 / 节 或 部 / 篇 / 回）
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([0, 1, 2] as const).map((idx) => (
                        <input
                          key={idx}
                          type="text"
                          disabled={idx >= activeConfig.depth}
                          value={activeConfig.levelNames[idx]}
                          onChange={(e) => {
                            const next: [string, string, string] = [
                              ...activeConfig.levelNames,
                            ];
                            next[idx] = e.target.value;
                            updateCurrentConfig({ levelNames: next });
                          }}
                          placeholder={`第${idx + 1}级`}
                          className="w-full rounded-lg px-2 py-1.5 text-center text-[12px] outline-none disabled:opacity-35"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* 3. 编号样式与排序方式 */}
                  <div
                    className="rounded-[12px] p-3"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div
                      className="mb-2 text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      编号样式与排序规则
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={activeConfig.numberingStyle}
                        onChange={(e) =>
                          updateCurrentConfig({
                            numberingStyle: e.target
                              .value as HierarchyNumbering,
                          })
                        }
                        className="rounded-lg px-2 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="chinese">中文（第一卷）</option>
                        <option value="arabic">数字（第 1 卷）</option>
                        <option value="roman">罗马（I · 卷）</option>
                        <option value="none">无自动前缀</option>
                      </select>

                      <select
                        value={activeConfig.sortMode}
                        onChange={(e) =>
                          updateCurrentConfig({
                            sortMode: e.target.value as HierarchySortMode,
                          })
                        }
                        className="rounded-lg px-2 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="manual">手动拖拽顺序</option>
                        <option value="title">按标题排序</option>
                        <option value="wordCountDesc">按字数降序</option>
                        <option value="updatedDesc">按最近更新</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* 持久化另存为新配置方案 */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pt-2"
                  style={{ borderTop: '1px dashed var(--border-subtle)' }}
                >
                  <span
                    className="text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    当前配置已自动绑定至本书，也可另存为全局复用方案供其他书籍一键切换。
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      placeholder="输入方案名称（如：玄幻三层）"
                      className="w-[186px] rounded-full px-3 py-1 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleSaveAsPreset}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Save className="h-3 w-3" />
                      存为方案
                    </button>
                  </div>
                </div>
              </div>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {/* 视图主体：卡片视图（故事板墙） vs 层级大纲（行内精编） */}
        {viewMode === 'cards' ? (
          <div className="flex flex-col gap-5">
            {distinctVolumes.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCardVolumeFilter('all')}
                  className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors"
                  style={{
                    backgroundColor:
                      cardVolumeFilter === 'all'
                        ? 'var(--text-primary)'
                        : 'var(--bg-surface)',
                    color:
                      cardVolumeFilter === 'all'
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  全部（{sortedChapters.length}）
                </button>
                {distinctVolumes.map((vol) => {
                  const active = cardVolumeFilter === vol;
                  const count = sortedChapters.filter(
                    (c) =>
                      parseVolumeHierarchy(c.volumeName, activeConfig).l1 ===
                      vol,
                  ).length;
                  return (
                    <button
                      key={vol}
                      type="button"
                      onClick={() => setCardVolumeFilter(vol)}
                      className="cursor-pointer rounded-full px-3 py-1 text-[12px] font-medium transition-colors"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {vol}（{count}）
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredCardChapters.map((chapter) => {
                const globalIdx = sortedChapters.findIndex(
                  (c) => c.id === chapter.id,
                );
                const plantedList = foreshadowings.filter(
                  (f) => f.plantedChapterId === chapter.id,
                );
                const unresolvedCount = plantedList.filter(
                  (f) => f.status !== 'resolved',
                ).length;
                const resolvedList = foreshadowings.filter(
                  (f) =>
                    f.resolvedChapterId === chapter.id &&
                    f.status === 'resolved',
                );
                const pin = chapter.primaryPinId
                  ? pinById.get(chapter.primaryPinId) ?? null
                  : null;
                const isCurrent = chapter.id === activeChapterId;
                const isDragging = draggingId === chapter.id;
                const parsedPath = parseVolumeHierarchy(
                  chapter.volumeName,
                  activeConfig,
                );
                const goalTarget = Math.max(800, book?.dailyWordGoal ?? 2000);
                const progressPct = Math.min(
                  100,
                  Math.round((chapter.wordCount / goalTarget) * 100),
                );
                const accentStripe = isCurrent
                  ? 'var(--text-primary)'
                  : unresolvedCount > 0
                    ? 'var(--color-fs)'
                    : pin
                      ? 'var(--color-loc)'
                      : 'var(--border-strong)';

                return (
                  <motion.div
                    key={chapter.id}
                    layout={isDragging ? false : 'position'}
                    transition={{
                      layout: { type: 'spring', stiffness: 380, damping: 30 },
                    }}
                    ref={(el) => {
                      if (el) cardElMapRef.current.set(chapter.id, el);
                      else cardElMapRef.current.delete(chapter.id);
                    }}
                    whileHover={isDragging ? undefined : { y: -3 }}
                    onDoubleClick={() => setEditingCardChapterId(chapter.id)}
                    className="group relative flex flex-col justify-between overflow-hidden rounded-[22px]"
                    style={{
                      zIndex: isDragging ? 45 : 1,
                      backgroundColor: 'var(--bg-surface)',
                      border: isDragging
                        ? '1.5px solid var(--color-fs)'
                        : isCurrent
                          ? '1.5px solid var(--border-strong)'
                          : '1px solid var(--border-subtle)',
                      boxShadow: isDragging
                        ? 'var(--shadow-lg)'
                        : isCurrent
                          ? 'var(--shadow-md)'
                          : 'var(--shadow-sm)',
                    }}
                  >
                    {/* 顶部色彩索引条 + 纸张索引卡右上微折角 */}
                    <div
                      className="h-[4px] w-full"
                      style={{ backgroundColor: accentStripe }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-[4px] right-0 h-4 w-4"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
                      }}
                    />

                    <div className="flex flex-1 flex-col gap-3 p-4">
                      {/* 顶部序号 + 拖拽把手 + 分卷标签 */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <button
                            type="button"
                            onPointerDown={(e) => startCardDrag(e, chapter)}
                            onTouchStart={(e) => e.stopPropagation()}
                            title="按住拖拽调整章节顺序"
                            className="inline-flex h-7 w-7 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-md active:cursor-grabbing"
                            style={{
                              touchAction: 'none',
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </button>
                          <span
                            className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: isCurrent
                                ? 'var(--text-primary)'
                                : 'var(--bg-subtle)',
                              color: isCurrent
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                            }}
                          >
                            {formatLevelTag(
                              globalIdx,
                              leafLevelName,
                              activeConfig.numberingStyle,
                            )}
                          </span>
                          {activeConfig.depth > 1 ? (
                            <span
                              className="truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                              title={
                                parsedPath.l2
                                  ? `${parsedPath.l1} / ${parsedPath.l2}`
                                  : parsedPath.l1
                              }
                            >
                              {parsedPath.l1}
                              {parsedPath.l2 ? ` · ${parsedPath.l2}` : ''}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5 opacity-75 transition-opacity group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => setEditingCardChapterId(chapter.id)}
                            title="快速编辑卡片微纲"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          {chapters.length > 1 ? (
                            <button
                              type="button"
                              onClick={(e) =>
                                void handleSoftDeleteChapter(chapter, e)
                              }
                              title="移入回收站"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                              style={{ color: 'var(--danger-color)' }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* 标题与文学提要 */}
                      <div className="flex-1">
                        <h3
                          className="font-serif-literary m-0 line-clamp-2 text-[16px] leading-snug font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {chapter.title || `未命名${leafLevelName}`}
                        </h3>
                        <p
                          className="mt-2 mb-0 line-clamp-3 min-h-[54px] text-[12px] leading-relaxed"
                          style={{
                            color: chapter.summary
                              ? 'var(--text-secondary)'
                              : 'var(--text-muted)',
                          }}
                        >
                          {chapter.summary ||
                            '暂无情节提要，双击卡片或点击编辑补充本章冲突脉络…'}
                        </p>
                      </div>

                      {/* 地点选择胶囊 + 阶段关联胶囊 + 伏笔状态圆点 */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLocationPickerChapterId(chapter.id)}
                            className="inline-flex max-w-[130px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: pin
                                ? 'var(--color-loc-bg)'
                                : 'var(--bg-subtle)',
                              color: pin
                                ? 'var(--color-loc)'
                                : 'var(--text-muted)',
                            }}
                            title="点击弹窗选择主发生地"
                          >
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              {pin ? pin.label : '绑定地点'}
                            </span>
                          </button>

                          {(() => {
                            const linkedStages = bookStages.filter((st) =>
                              (stageChapterIds[st.id] ?? []).includes(
                                chapter.id,
                              ),
                            );
                            const firstStage = linkedStages[0] ?? null;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setStagePickerChapterId(chapter.id)
                                }
                                className="inline-flex max-w-[140px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: firstStage
                                    ? 'var(--color-stage-bg)'
                                    : 'var(--bg-subtle)',
                                  color: firstStage
                                    ? 'var(--color-stage)'
                                    : 'var(--text-muted)',
                                }}
                                title="点击弹窗关联剧情阶段（与阶段整理台实时同步）"
                              >
                                <Flag className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  {firstStage
                                    ? linkedStages.length > 1
                                      ? `${firstStage.name} +${linkedStages.length - 1}`
                                      : firstStage.name
                                    : '关联阶段'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>

                        {plantedList.length > 0 || resolvedList.length > 0 ? (
                          <div className="flex items-center gap-1">
                            {plantedList.slice(0, 4).map((fs) => (
                              <button
                                key={fs.id}
                                type="button"
                                onClick={() =>
                                  openDrawerAndFocus('foreshadow', fs.id)
                                }
                                title={`埋设：${fs.title}（${STATUS_LABEL[fs.status]}）`}
                                className="h-2.5 w-2.5 cursor-pointer rounded-full transition-transform hover:scale-125"
                                style={{ backgroundColor: DOT_COLOR[fs.status] }}
                              />
                            ))}
                            {resolvedList.length > 0 ? (
                              <span
                                className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px]"
                                style={{
                                  backgroundColor: 'var(--color-resolved-bg)',
                                  color: 'var(--color-resolved)',
                                }}
                                title={`本章回收 ${resolvedList.length} 条伏笔`}
                              >
                                <Sparkles className="h-2.5 w-2.5" />
                                {resolvedList.length}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {/* 字数进度条 */}
                      <div className="pt-1">
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span
                            className="tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {chapter.wordCount.toLocaleString()} 字
                          </span>
                          <span
                            className="tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {progressPct}%
                          </span>
                        </div>
                        <div
                          className="h-1 w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${progressPct}%`,
                              backgroundColor: accentStripe,
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 卡片底部操作栏 */}
                    <div
                      className="flex items-center justify-between px-4 py-2.5 text-[12px]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setEditingCardChapterId(chapter.id)}
                        className="cursor-pointer text-[12px] transition-opacity hover:opacity-80"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        编辑微纲
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleEnterWrite(chapter.id)}
                        className="inline-flex cursor-pointer items-center gap-1 font-medium transition-opacity hover:opacity-80"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <Feather className="h-3.5 w-3.5" />
                        进入写作
                      </button>
                    </div>
                  </motion.div>
                );
              })}

              {/* 末尾新增故事卡按钮 */}
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                onClick={() =>
                  void handleCreateChapter(
                    cardVolumeFilter !== 'all' ? cardVolumeFilter : undefined,
                  )
                }
                className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[22px] p-5 text-center transition-colors hover:bg-[var(--bg-surface)]"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1.5px dashed var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Plus className="h-5 w-5" />
                </span>
                <span className="font-serif-literary text-[14px] font-medium">
                  新增{leafLevelName}卡片
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  与目录、白板及地图实时同步
                </span>
              </motion.button>
            </div>
          </div>
        ) : (
        /* 分层大纲章节卡片区 */
        <div className="flex flex-col gap-7">
          {groupedSections.map((section, secIdx) => (
            <section key={section.key} className="flex flex-col gap-3">
              {activeConfig.depth > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark
                      className="h-3.5 w-3.5"
                      style={{ color: 'var(--color-accent)' }}
                    />
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {formatLevelTag(
                        secIdx,
                        activeConfig.levelNames[0],
                        activeConfig.numberingStyle,
                      )}
                    </span>
                    <h3
                      className="font-serif-literary m-0 text-[16px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {section.l1}
                      {section.l2 ? ` · ${section.l2}` : ''}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void handleCreateChapter(
                        composeVolumeHierarchy(
                          activeConfig.depth,
                          section.l1,
                          section.l2,
                        ),
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Plus className="h-3 w-3" />
                    在此添加{leafLevelName}
                  </button>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {section.chapters.map((chapter) => {
                  const globalIdx = sortedChapters.findIndex(
                    (c) => c.id === chapter.id,
                  );
                  const plantedList = foreshadowings.filter(
                    (f) => f.plantedChapterId === chapter.id,
                  );
                  const resolvedList = foreshadowings.filter(
                    (f) =>
                      f.resolvedChapterId === chapter.id &&
                      f.status === 'resolved',
                  );
                  const unresolvedCount = plantedList.filter(
                    (f) => f.status !== 'resolved',
                  ).length;
                  const pin = chapter.primaryPinId
                    ? (pinById.get(chapter.primaryPinId) ?? null)
                    : null;
                  const isCurrent = chapter.id === activeChapterId;
                  const isDragging = draggingId === chapter.id;
                  const parsedPath = parseVolumeHierarchy(
                    chapter.volumeName,
                    activeConfig,
                  );
                  const goalTarget = 3000;
                  const progressPct = Math.min(
                    100,
                    Math.round((chapter.wordCount / goalTarget) * 100),
                  );
                  const accentStripe = isCurrent
                    ? 'var(--text-primary)'
                    : unresolvedCount > 0
                      ? 'var(--color-fs)'
                      : pin
                        ? 'var(--color-loc)'
                        : 'var(--border-strong)';
                  const linkedStages = bookStages.filter((st) =>
                    (stageChapterIds[st.id] ?? []).includes(chapter.id),
                  );
                  const firstStage = linkedStages[0] ?? null;

                  return (
                    <motion.div
                      key={chapter.id}
                      layout={isDragging ? false : 'position'}
                      transition={{
                        layout: { type: 'spring', stiffness: 380, damping: 30 },
                      }}
                      ref={(el) => {
                        if (el) cardElMapRef.current.set(chapter.id, el);
                        else cardElMapRef.current.delete(chapter.id);
                      }}
                      whileHover={isDragging ? undefined : { y: -3 }}
                      onDoubleClick={() => setEditingCardChapterId(chapter.id)}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-[22px]"
                      style={{
                        zIndex: isDragging ? 45 : 1,
                        backgroundColor: 'var(--bg-surface)',
                        border: isDragging
                          ? '1.5px solid var(--color-fs)'
                          : isCurrent
                            ? '1.5px solid var(--border-strong)'
                            : '1px solid var(--border-subtle)',
                        boxShadow: isDragging
                          ? 'var(--shadow-lg)'
                          : isCurrent
                            ? 'var(--shadow-md)'
                            : 'var(--shadow-sm)',
                      }}
                    >
                      {/* 顶部色彩索引条 + 纸张索引卡右上微折角（与卡片视图统一墨屿纸面质感） */}
                      <div
                        className="h-[4px] w-full"
                        style={{ backgroundColor: accentStripe }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-[4px] right-0 h-4 w-4"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
                        }}
                      />

                      <div className="flex flex-1 flex-col gap-3 p-4">
                        {/* 顶栏：拖拽把手 + 序号 + 紧凑快捷操作 */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onPointerDown={(e) => startCardDrag(e, chapter)}
                              onTouchStart={(e) => e.stopPropagation()}
                              title="按住拖拽调整顺序"
                              className="inline-flex h-7 w-7 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-md active:cursor-grabbing"
                              style={{
                                touchAction: 'none',
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <GripVertical className="h-3.5 w-3.5" />
                            </button>
                            <span
                              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                              style={{
                                backgroundColor: isCurrent
                                  ? 'var(--text-primary)'
                                  : 'var(--bg-subtle)',
                                color: isCurrent
                                  ? 'var(--bg-surface)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              {formatLevelTag(
                                globalIdx,
                                leafLevelName,
                                activeConfig.numberingStyle,
                              )}
                            </span>
                            {activeConfig.depth === 3 && parsedPath.l2 ? (
                              <span
                                className="truncate text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {parsedPath.l2}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5 opacity-65 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              disabled={globalIdx <= 0}
                              onClick={() =>
                                void handleMoveOffset(chapter.id, -1)
                              }
                              title="前移"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={globalIdx >= sortedChapters.length - 1}
                              onClick={() =>
                                void handleMoveOffset(chapter.id, 1)
                              }
                              title="后移"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCardChapterId(chapter.id)}
                              title="编辑章节归属与微纲"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {chapters.length > 1 ? (
                              <button
                                type="button"
                                onClick={(e) =>
                                  void handleSoftDeleteChapter(chapter, e)
                                }
                                title="移入回收站"
                                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                                style={{ color: 'var(--danger-color)' }}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* 无框纯纸面标题与微纲就地编辑（彻底去除生硬表单框） */}
                        <div className="flex-1">
                          <input
                            type="text"
                            value={chapter.title}
                            onChange={(e) => {
                              updateChapterLocal(chapter.id, {
                                title: e.target.value,
                              });
                              scheduleChapterSave(chapter.id);
                            }}
                            placeholder={`输入${leafLevelName}标题…`}
                            className="font-serif-literary w-full border-0 bg-transparent p-0 text-[16px] leading-snug font-semibold shadow-none outline-none"
                            style={{ color: 'var(--text-primary)' }}
                          />
                          <textarea
                            rows={3}
                            value={chapter.summary}
                            onChange={(e) => {
                              updateChapterLocal(chapter.id, {
                                summary: e.target.value,
                              });
                              scheduleChapterSave(chapter.id);
                            }}
                            placeholder="点击直接记录本章冲突与情节脉络…"
                            className="mt-2 min-h-[56px] w-full resize-none border-0 bg-transparent p-0 text-[12px] leading-relaxed shadow-none outline-none"
                            style={{
                              color: chapter.summary
                                ? 'var(--text-secondary)'
                                : 'var(--text-muted)',
                            }}
                          />
                        </div>

                        {/* 地点胶囊 + 阶段胶囊 + 埋设/回收伏笔 */}
                        <div className="flex flex-col gap-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setLocationPickerChapterId(chapter.id)
                              }
                              className="inline-flex max-w-[130px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                              style={{
                                backgroundColor: pin
                                  ? 'var(--color-loc-bg)'
                                  : 'var(--bg-subtle)',
                                color: pin
                                  ? 'var(--color-loc)'
                                  : 'var(--text-muted)',
                              }}
                              title="点击弹窗选择主发生地（与地图推演实时联动）"
                            >
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {pin ? pin.label : '绑定地点'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setStagePickerChapterId(chapter.id)}
                              className="inline-flex max-w-[130px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                              style={{
                                backgroundColor: firstStage
                                  ? 'var(--color-stage-bg)'
                                  : 'var(--bg-subtle)',
                                color: firstStage
                                  ? 'var(--color-stage)'
                                  : 'var(--text-muted)',
                              }}
                              title="关联剧情阶段（与阶段整理台实时双向同步）"
                            >
                              <Flag className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {firstStage
                                  ? linkedStages.length > 1
                                    ? `${firstStage.name} +${linkedStages.length - 1}`
                                    : firstStage.name
                                  : '关联阶段'}
                              </span>
                            </button>
                          </div>

                          {plantedList.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                埋设
                              </span>
                              {plantedList.map((fs) => (
                                <button
                                  key={fs.id}
                                  type="button"
                                  onClick={() =>
                                    openDrawerAndFocus('foreshadow', fs.id)
                                  }
                                  title={`${fs.title}（${STATUS_LABEL[fs.status]}）`}
                                  className="inline-flex max-w-[160px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                                  style={{
                                    backgroundColor: DOT_BG[fs.status],
                                    color: DOT_COLOR[fs.status],
                                  }}
                                >
                                  <span
                                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{
                                      backgroundColor: DOT_COLOR[fs.status],
                                    }}
                                  />
                                  <span className="truncate">{fs.title}</span>
                                </button>
                              ))}
                            </div>
                          ) : null}

                          {resolvedList.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                回收
                              </span>
                              {resolvedList.map((fs) => (
                                <button
                                  key={`res-${fs.id}`}
                                  type="button"
                                  onClick={() =>
                                    openDrawerAndFocus('foreshadow', fs.id)
                                  }
                                  className="inline-flex max-w-[160px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--color-resolved-bg)',
                                    color: 'var(--color-resolved)',
                                  }}
                                >
                                  <Sparkles className="h-2.5 w-2.5 shrink-0" />
                                  <span className="truncate">{fs.title}</span>
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>

                        {/* 底部纤细进度条与进入写作 */}
                        <div className="flex flex-col gap-2 pt-1">
                          <div
                            className="h-[3px] w-full overflow-hidden rounded-full"
                            style={{ backgroundColor: 'var(--bg-subtle)' }}
                          >
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor: accentStripe,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[12px]">
                            <span
                              className="tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {chapter.wordCount.toLocaleString()} 字
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleEnterWrite(chapter.id)}
                              className="inline-flex cursor-pointer items-center gap-1 font-medium transition-opacity hover:opacity-80"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              <Feather className="h-3.5 w-3.5" />
                              进入写作
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        )}
      </div>

      {/* 地点选择弹窗 */}
      <LocationPickerModal
        open={locationPickerChapter !== null}
        chapterTitle={locationPickerChapter?.title ?? ''}
        selectedPinId={locationPickerChapter?.primaryPinId ?? null}
        onSelect={(nextPinId) => {
          if (!locationPickerChapter) return;
          updateChapterLocal(locationPickerChapter.id, {
            primaryPinId: nextPinId,
          });
          void persistChapter(locationPickerChapter.id);
          showToast(
            nextPinId
              ? '已更新主发生地并同步世界地图'
              : '已取消该章节地点绑定',
          );
        }}
        onClose={() => setLocationPickerChapterId(null)}
      />

      {/* 卡片视图快速编辑弹窗 */}
      <AnimatePresence>
        {editingCardChapter ? (
          <motion.div
            key="outline-card-edit-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEditingCardChapterId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="编辑章节卡片微纲"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] rounded-[22px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  编辑{leafLevelName}卡片
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingCardChapterId(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-3">
                {activeConfig.depth > 1 ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        className="mb-1 block text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        所属{activeConfig.levelNames[0]}
                      </label>
                      <input
                        type="text"
                        value={
                          parseVolumeHierarchy(
                            editingCardChapter.volumeName,
                            activeConfig,
                          ).l1
                        }
                        onChange={(e) => {
                          const parsed = parseVolumeHierarchy(
                            editingCardChapter.volumeName,
                            activeConfig,
                          );
                          updateChapterLocal(editingCardChapter.id, {
                            volumeName: composeVolumeHierarchy(
                              activeConfig.depth,
                              e.target.value,
                              parsed.l2,
                            ),
                          });
                          scheduleChapterSave(editingCardChapter.id);
                        }}
                        className="w-full rounded-[10px] px-3 py-1.5 text-[13px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-base)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    {activeConfig.depth === 3 ? (
                      <div>
                        <label
                          className="mb-1 block text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          所属{activeConfig.levelNames[1]}
                        </label>
                        <input
                          type="text"
                          value={
                            parseVolumeHierarchy(
                              editingCardChapter.volumeName,
                              activeConfig,
                            ).l2
                          }
                          onChange={(e) => {
                            const parsed = parseVolumeHierarchy(
                              editingCardChapter.volumeName,
                              activeConfig,
                            );
                            updateChapterLocal(editingCardChapter.id, {
                              volumeName: composeVolumeHierarchy(
                                3,
                                parsed.l1,
                                e.target.value,
                              ),
                            });
                            scheduleChapterSave(editingCardChapter.id);
                          }}
                          className="w-full rounded-[10px] px-3 py-1.5 text-[13px] outline-none"
                          style={{
                            backgroundColor: 'var(--bg-base)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div>
                  <label
                    className="mb-1 block text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {leafLevelName}标题
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={editingCardChapter.title}
                    onChange={(e) => {
                      updateChapterLocal(editingCardChapter.id, {
                        title: e.target.value,
                      });
                      scheduleChapterSave(editingCardChapter.id);
                    }}
                    className="font-serif-literary w-full rounded-[10px] px-3 py-2 text-[14px] font-semibold outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div>
                  <label
                    className="mb-1 block text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    情节微纲与核心冲突
                  </label>
                  <textarea
                    rows={4}
                    value={editingCardChapter.summary}
                    onChange={(e) => {
                      updateChapterLocal(editingCardChapter.id, {
                        summary: e.target.value,
                      });
                      scheduleChapterSave(editingCardChapter.id);
                    }}
                    placeholder="记录本章的核心转折、人物动机与情绪基调…"
                    className="w-full resize-none rounded-[10px] px-3 py-2 text-[13px] leading-relaxed outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setLocationPickerChapterId(editingCardChapter.id)
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-loc-bg)',
                      color: 'var(--color-loc)',
                    }}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {(editingCardChapter.primaryPinId
                      ? pinById.get(editingCardChapter.primaryPinId)?.label
                      : null) ?? '选择主发生地'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCardChapterId(null)}
                      className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      完成
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = editingCardChapter.id;
                        setEditingCardChapterId(null);
                        void handleEnterWrite(id);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Feather className="h-3.5 w-3.5" />
                      进入写作
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 章节关联剧情阶段弹窗（与阶段整理台双向同步） */}
      {(() => {
        const targetChapter = stagePickerChapterId
          ? chapters.find((c) => c.id === stagePickerChapterId) ?? null
          : null;
        const selectedStageIds = targetChapter
          ? bookStages
              .filter((st) =>
                (stageChapterIds[st.id] ?? []).includes(targetChapter.id),
              )
              .map((st) => st.id)
          : [];
        return (
          <StagePickerModal
            open={Boolean(targetChapter)}
            mode="assign"
            stages={bookStages}
            stageMemberCounts={stageChapterCounts}
            targetTitle={
              targetChapter
                ? `《${targetChapter.title || '未命名章节'}》`
                : '当前章节'
            }
            selectedStageIds={selectedStageIds}
            onToggleStage={(stageId) => {
              if (!book || !targetChapter) return;
              toggleChapterInStage(book.id, stageId, targetChapter.id);
            }}
            onClearAll={() => {
              if (!book || !targetChapter) return;
              setChapterStage(book.id, targetChapter.id, null);
            }}
            onAddStage={(name) => {
              if (!book) return null;
              return addStage(book.id, name);
            }}
            onClose={() => setStagePickerChapterId(null)}
          />
        );
      })()}
    </main>
  );
}
