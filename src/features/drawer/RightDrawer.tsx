import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { useIsMobile } from '@/lib/useIsMobile';
import { EASE_INK } from '@/lib/motion';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Crosshair,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { dispatchTouchBoardDrop } from '@/lib/touchBoardDrag';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import { useBookStore } from '@/stores/bookStore';
import {
  COLOR_TOKEN_STYLES,
  DEFAULT_CODEX_CATEGORIES,
  resolveEntityCategory,
  useCodexMetaStore,
} from '@/stores/codexMetaStore';
import { useUiStore, type DrawerTabId } from '@/stores/uiStore';
import type { Entity, EntityKind, ForeshadowStatus, Foreshadowing } from '@/types/schema';

interface RightDrawerProps {
  onBeforeSwitchChapter: () => Promise<boolean>;
}

const DRAWER_TABS: ReadonlyArray<{
  id: DrawerTabId;
  label: string;
  accent: string;
}> = [
  { id: 'foreshadow', label: '伏笔', accent: 'var(--color-fs)' },
  { id: 'character', label: '角色', accent: 'var(--color-char)' },
  { id: 'location', label: '地点', accent: 'var(--color-loc)' },
  { id: 'lore', label: '设定', accent: 'var(--color-lore)' },
];

const FS_STATUS_META: Record<
  ForeshadowStatus,
  { label: string; color: string; bg: string }
> = {
  planted: {
    label: '未回收',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
  },
  hinted: {
    label: '已铺垫',
    color: 'var(--color-hinted)',
    bg: 'var(--color-hinted-bg)',
  },
  resolved: {
    label: '已回收',
    color: 'var(--color-resolved)',
    bg: 'var(--color-resolved-bg)',
  },
};

const FS_FILTERS: ReadonlyArray<{
  id: 'all' | 'unresolved' | ForeshadowStatus;
  label: string;
}> = [
  { id: 'all', label: '全部' },
  { id: 'unresolved', label: '未回收' },
  { id: 'hinted', label: '已铺垫' },
  { id: 'resolved', label: '已回收' },
];

const ENTITY_META: Record<
  EntityKind,
  { label: string; color: string; bg: string; placeholder: string; Icon: typeof User }
> = {
  character: {
    label: '角色',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    placeholder: '角色姓名（如：沈渡）',
    Icon: User,
  },
  location: {
    label: '地点',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    placeholder: '地点名称（如：灰港）',
    Icon: MapPin,
  },
  lore: {
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    placeholder: '设定词条（如：百年大潮周期）',
    Icon: BookOpen,
  },
};

export function RightDrawer({ onBeforeSwitchChapter }: RightDrawerProps) {
  const mobile = useIsMobile();
  const sheetDrag = useDragControls();
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const codexMetaByBook = useCodexMetaStore((state) => state.byBookId);
  const bookCodexMeta = book ? codexMetaByBook[book.id] : undefined;
  const customCategories =
    bookCodexMeta?.categories ?? DEFAULT_CODEX_CATEGORIES;
  const itemIconMap = bookCodexMeta?.itemIconMap ?? {};
  const entityImageMap = bookCodexMeta?.entityImageMap ?? {};
  const resolvedTabLabel = (id: DrawerTabId, fallback: string) =>
    customCategories.find((c) => c.id === id)?.label ?? fallback;
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const createForeshadowing = useBookStore(
    (state) => state.createForeshadowing,
  );
  const updateForeshadowing = useBookStore(
    (state) => state.updateForeshadowing,
  );
  const cycleForeshadowingStatus = useBookStore(
    (state) => state.cycleForeshadowingStatus,
  );
  const deleteForeshadowing = useBookStore(
    (state) => state.deleteForeshadowing,
  );
  const createEntity = useBookStore((state) => state.createEntity);
  const updateEntity = useBookStore((state) => state.updateEntity);
  const deleteEntity = useBookStore((state) => state.deleteEntity);

  const activeMode = useUiStore((state) => state.activeMode);
  const rightDrawerOpen = useUiStore((state) => state.rightDrawerOpen);
  const drawerTab = useUiStore((state) => state.drawerTab);
  const highlightedDrawerItemId = useUiStore(
    (state) => state.highlightedDrawerItemId,
  );
  const toggleRightDrawer = useUiStore((state) => state.toggleRightDrawer);
  const setDrawerTab = useUiStore((state) => state.setDrawerTab);
  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const requestEditorLocate = useUiStore((state) => state.requestEditorLocate);
  const showDrawerCardContent = useUiStore(
    (state) => state.showDrawerCardContent,
  );
  const showToast = useUiStore((state) => state.showToast);

  const [drawerScope, setDrawerScope] = useState<'chapter' | 'all'>('chapter');
  const [expandedCompactIds, setExpandedCompactIds] = useState<
    Record<string, boolean>
  >({});
  const toggleCompactCard = (id: string) =>
    setExpandedCompactIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const [fsFilter, setFsFilter] = useState<'all' | 'unresolved' | ForeshadowStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // 新增伏笔表单
  const [newFsTitle, setNewFsTitle] = useState('');
  const [newFsExcerpt, setNewFsExcerpt] = useState('');
  const [newFsNote, setNewFsNote] = useState('');

  // 新增实体表单
  const [newEntName, setNewEntName] = useState('');
  const [newEntAliases, setNewEntAliases] = useState('');
  const [newEntSummary, setNewEntSummary] = useState('');
  const [newEntDetails, setNewEntDetails] = useState('');

  // 行内编辑态
  const [editingFsId, setEditingFsId] = useState<string | null>(null);
  const [editFsTitle, setEditFsTitle] = useState('');
  const [editFsNote, setEditFsNote] = useState('');

  const [editingEntId, setEditingEntId] = useState<string | null>(null);
  const [editEntName, setEditEntName] = useState('');
  const [editEntSummary, setEditEntSummary] = useState('');
  const [editEntDetails, setEditEntDetails] = useState('');

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // 安卓平板/触控屏专用：从右侧抽屉拖入白板/灵感看板的指针拖拽状态
  const [touchBoardDrag, setTouchBoardDrag] = useState<{
    pointerId: number;
    refType: 'entity' | 'foreshadowing';
    refId: string;
    title: string;
    accent: string;
    bg: string;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);
  const touchBoardDragRef = useRef<{
    pointerId: number;
    refType: 'entity' | 'foreshadowing';
    refId: string;
    title: string;
    accent: string;
    bg: string;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => {
      if (touchBoardDragRef.current?.active) {
        e.preventDefault();
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const cur = touchBoardDragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const active =
        cur.active || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) > 6;
      const next = { ...cur, x: e.clientX, y: e.clientY, active };
      touchBoardDragRef.current = next;
      if (active) {
        setTouchBoardDrag({
          pointerId: next.pointerId,
          refType: next.refType,
          refId: next.refId,
          title: next.title,
          accent: next.accent,
          bg: next.bg,
          x: next.x,
          y: next.y,
          active: true,
        });
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const cur = touchBoardDragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (cur.active) {
        dispatchTouchBoardDrop({
          clientX: e.clientX,
          clientY: e.clientY,
          refType: cur.refType,
          refId: cur.refId,
          title: cur.title,
        });
      }
      touchBoardDragRef.current = null;
      setTouchBoardDrag(null);
    };
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const startTouchDragToBoard = (
    e: React.PointerEvent,
    item: {
      refType: 'entity' | 'foreshadowing';
      refId: string;
      title: string;
      accent: string;
      bg: string;
    },
  ) => {
    if (activeMode !== 'board') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    touchBoardDragRef.current = {
      pointerId: e.pointerId,
      ...item,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      active: false,
    };
  };

  const chapterMap = useMemo(
    () => new Map(chapters.map((ch) => [ch.id, ch])),
    [chapters],
  );

  useEffect(() => {
    setShowAddForm(false);
    setEditingFsId(null);
    setEditingEntId(null);
  }, [drawerTab]);

  const activeChapter = useMemo(
    () => chapters.find((ch) => ch.id === activeChapterId) ?? null,
    [chapters, activeChapterId],
  );

  const needsText = rightDrawerOpen && drawerScope === 'chapter' && drawerTab !== 'foreshadow';
  const activeChapterPlain = useMemo(
    () =>
      needsText && activeChapter
        ? `${activeChapter.title} ${activeChapter.summary} ${extractPlainTextFromTipTap(activeChapter.contentJson)}`
        : '',
    [activeChapter, needsText],
  );

  const mapPins = useBookStore((state) => state.mapPins);
  const activeChapterPinEntityId = useMemo(() => {
    if (!activeChapter?.primaryPinId) return null;
    return mapPins.find((p) => p.id === activeChapter.primaryPinId)?.entityId ?? null;
  }, [activeChapter, mapPins]);

  // 当从外部点击定位特定卡片时，若该卡片不在当前章关联里，自动切到「全书速查」以免找不到
  useEffect(() => {
    if (!rightDrawerOpen || !highlightedDrawerItemId) return;
    if (drawerScope === 'chapter') {
      const inFs = foreshadowings.some(
        (f) =>
          f.id === highlightedDrawerItemId &&
          (f.plantedChapterId === activeChapterId ||
            f.resolvedChapterId === activeChapterId),
      );
      const targetEnt = entities.find((e) => e.id === highlightedDrawerItemId);
      const inEnt =
        targetEnt !== undefined &&
        (targetEnt.id === activeChapterPinEntityId ||
          activeChapterPlain.includes(targetEnt.name) ||
          targetEnt.aliases.some((a) => a && activeChapterPlain.includes(a)));
      if (!inFs && !inEnt) {
        setDrawerScope('all');
      }
    }
    const timer = setTimeout(() => {
      const el = cardRefs.current.get(highlightedDrawerItemId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => clearTimeout(timer);
  }, [
    rightDrawerOpen,
    highlightedDrawerItemId,
    drawerTab,
    drawerScope,
    foreshadowings,
    entities,
    activeChapterId,
    activeChapterPinEntityId,
    activeChapterPlain,
  ]);

  const filteredForeshadowings = useMemo(() => {
    return foreshadowings.filter((fs) => {
      if (drawerScope === 'chapter' && activeChapterId) {
        const relatedToChapter =
          fs.plantedChapterId === activeChapterId ||
          fs.resolvedChapterId === activeChapterId;
        if (!relatedToChapter) return false;
      }
      if (fsFilter === 'unresolved') {
        return fs.status !== 'resolved';
      }
      if (
        fsFilter === 'planted' ||
        fsFilter === 'hinted' ||
        fsFilter === 'resolved'
      ) {
        return fs.status === fsFilter;
      }
      return true;
    });
  }, [foreshadowings, fsFilter, drawerScope, activeChapterId]);

  const filteredEntities = useMemo(() => {
    if (!rightDrawerOpen || drawerTab === 'foreshadow') return [];
    const q = searchQuery.trim().toLowerCase();
    const linked = new Set<string>();
    if (drawerScope === 'chapter' && activeChapter) {
      for (const fs of foreshadowings) {
        if (fs.plantedChapterId === activeChapter.id || fs.resolvedChapterId === activeChapter.id) {
          for (const id of fs.linkedEntityIds) linked.add(id);
        }
      }
    }
    return entities.filter((ent) => {
      if (ent.kind !== drawerTab) return false;
      if (drawerScope === 'chapter' && activeChapter) {
        const mentionedInText =
          activeChapterPlain.includes(ent.name) ||
          ent.aliases.some((a) => a.trim().length > 0 && activeChapterPlain.includes(a));
        const isChapterLocation = ent.id === activeChapterPinEntityId;
        const linkedToChapterFs = linked.has(ent.id);
        if (!mentionedInText && !isChapterLocation && !linkedToChapterFs) {
          return false;
        }
      }
      if (!q) return true;
      return (
        ent.name.toLowerCase().includes(q) ||
        ent.summary.toLowerCase().includes(q) ||
        ent.detailsMd.toLowerCase().includes(q) ||
        ent.aliases.some((a) => a.toLowerCase().includes(q)) ||
        ent.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    entities,
    drawerTab,
    rightDrawerOpen,
    searchQuery,
    drawerScope,
    activeChapter,
    activeChapterPlain,
    activeChapterPinEntityId,
    foreshadowings,
  ]);

  const handleLocateForeshadow = async (fs: Foreshadowing) => {
    if (fs.plantedChapterId && fs.plantedChapterId !== activeChapterId) {
      if (!(await onBeforeSwitchChapter())) return;
      setActiveChapter(fs.plantedChapterId);
    }
    requestEditorLocate('foreshadow', fs.id);
    if (window.innerWidth < 768) {
      toggleRightDrawer(false);
    }
  };

  const handleLocateEntity = async (entity: Entity) => {
    // 优先在当前章定位；若当前章不含该实体，则在全书章节中寻找首次提及章节
    const containsEntity = (content: Record<string, unknown>, id: string): boolean => {
      return JSON.stringify(content).includes(`"entityId":"${id}"`);
    };
    const currentCh = chapters.find((c) => c.id === activeChapterId);
    if (currentCh && !containsEntity(currentCh.contentJson, entity.id)) {
      const targetCh = chapters.find((c) =>
        containsEntity(c.contentJson, entity.id),
      );
      if (targetCh) {
        if (!(await onBeforeSwitchChapter())) return;
        setActiveChapter(targetCh.id);
      }
    }
    requestEditorLocate('entity', entity.id);
    if (window.innerWidth < 768) {
      toggleRightDrawer(false);
    }
  };

  const handleSubmitNewFs = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newFsExcerpt.trim() && !newFsTitle.trim()) {
      showToast('请输入伏笔简述或原句摘录');
      return;
    }
    const created = await createForeshadowing({
      title: newFsTitle.trim() || newFsExcerpt.trim().slice(0, 18),
      excerpt: newFsExcerpt.trim() || newFsTitle.trim(),
      plantedChapterId: activeChapterId,
      note: newFsNote.trim(),
    });
    if (created) {
      setNewFsTitle('');
      setNewFsExcerpt('');
      setNewFsNote('');
      setShowAddForm(false);
      showToast(`✦ 已新增伏笔「${created.title}」`);
    }
  };

  const handleSubmitNewEntity = async (event: React.FormEvent) => {
    event.preventDefault();
    if (drawerTab === 'foreshadow') return;
    if (!newEntName.trim()) {
      showToast('请输入词条名称');
      return;
    }
    const aliases = newEntAliases
      .split(/[,，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const created = await createEntity({
      kind: drawerTab,
      name: newEntName.trim(),
      aliases,
      summary: newEntSummary.trim(),
      detailsMd: newEntDetails.trim(),
    });
    if (created) {
      setNewEntName('');
      setNewEntAliases('');
      setNewEntSummary('');
      setNewEntDetails('');
      setShowAddForm(false);
      showToast(`已新增${ENTITY_META[drawerTab].label}「${created.name}」`);
    }
  };

  const handleSetFsStatus = async (fs: Foreshadowing, status: ForeshadowStatus) => {
    if (fs.status === status) return;
    const updated = await cycleForeshadowingStatus(fs.id, status);
    if (updated) {
      showToast(`伏笔「${updated.title}」已更新为「${FS_STATUS_META[status].label}」`);
    }
  };

  const handleSaveFsEdit = useCallback(
    async (id: string) => {
      await updateForeshadowing(id, {
        title: editFsTitle.trim(),
        note: editFsNote.trim(),
      });
      setEditingFsId(null);
      showToast('伏笔备注已保存');
    },
    [editFsTitle, editFsNote, updateForeshadowing, showToast],
  );

  const handleSaveEntEdit = useCallback(
    async (id: string) => {
      if (!editEntName.trim()) return;
      await updateEntity(id, {
        name: editEntName.trim(),
        summary: editEntSummary.trim(),
        detailsMd: editEntDetails.trim(),
      });
      setEditingEntId(null);
      showToast('设定档案已保存');
    },
    [editEntName, editEntSummary, editEntDetails, updateEntity, showToast],
  );

  // 在右侧抽屉编辑设定或伏笔时，同样支持 Ctrl+S 快捷保存
  useEffect(() => {
    if (!rightDrawerOpen || (!editingFsId && !editingEntId)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (editingEntId) {
        void handleSaveEntEdit(editingEntId);
      } else if (editingFsId) {
        void handleSaveFsEdit(editingFsId);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [rightDrawerOpen, editingFsId, editingEntId, handleSaveEntEdit, handleSaveFsEdit]);

  const unresolvedCount = foreshadowings.filter(
    (f) => f.status !== 'resolved',
  ).length;

  return (
    <>
      {/* 移动端 Bottom Sheet 遮罩 */}
      <AnimatePresence>
        {rightDrawerOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => toggleRightDrawer(false)}
            className="fixed inset-0 z-30 backdrop-blur-[2px] md:hidden"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          />
        ) : null}
      </AnimatePresence>

      {/* 固定宽度避免动画时反复重排正文，手机端仅从把手开始拖动。 */}
      <AnimatePresence initial={false}>
        {rightDrawerOpen ? (
          <motion.aside
            key="inkisle-right-drawer"
            initial={mobile ? { y: '100%', opacity: 0 } : { x: 24, opacity: 0 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={mobile ? { y: '100%', opacity: 0 } : { x: 24, opacity: 0 }}
            transition={{ duration: mobile ? 0.24 : 0.18, ease: EASE_INK }}
            drag={mobile ? 'y' : false}
            dragControls={sheetDrag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.9 }}
            dragMomentum={false}
            onDragEnd={(_, info) => {
              if (info.offset.y > 80 || info.velocity.y > 460) toggleRightDrawer(false);
            }}
            className="fixed right-0 bottom-0 left-0 z-40 flex h-[76dvh] w-full flex-col overflow-hidden rounded-t-[22px] md:static md:z-20 md:h-auto md:w-[356px] md:shrink-0 md:rounded-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderLeft: '1px solid var(--border-subtle)',
              borderTop: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="flex h-full w-full flex-col overflow-hidden md:w-[356px]">
            {/* 移动端拖拽把手（支持下滑手势收起 Bottom Sheet） */}
            <div
              onPointerDown={(event) => sheetDrag.start(event)}
              className="flex h-8 shrink-0 touch-none cursor-grab items-center justify-center active:cursor-grabbing md:hidden"
            >
              <span className="h-1.5 w-11 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
            </div>

            {/* 顶部 4 Tab 弹簧切换栏 */}
            <div
              className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div
                className="flex flex-1 items-center gap-0.5 rounded-[10px] p-[3px]"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                {DRAWER_TABS.map((tab) => {
                  const isActive = drawerTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDrawerTab(tab.id)}
                      className="relative z-10 flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-[6px] py-1.5 text-[12px] font-medium transition-colors"
                      style={{
                        color: isActive
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {isActive ? (
                        <motion.span
                          layoutId="inkisle-drawer-active-tab"
                          transition={{
                            type: 'spring',
                            stiffness: 440, damping: 32,
                          }}
                          className="absolute inset-0 -z-10 rounded-[6px]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            boxShadow: 'var(--shadow-sm)',
                          }}
                        />
                      ) : null}
                      <span>{resolvedTabLabel(tab.id, tab.label)}</span>
                      {tab.id === 'foreshadow' && unresolvedCount > 0 ? (
                        <span
                          className="rounded-full px-1.5 text-[11px] tabular-nums"
                          style={{
                            backgroundColor: 'var(--color-fs-bg)',
                            color: 'var(--color-fs)',
                          }}
                        >
                          {unresolvedCount}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => toggleRightDrawer(false)}
                aria-label="收起抽屉"
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 关联提醒模式切换（本章关联提醒 vs 全书速查 + 直达设定集统一管理） */}
            <div
              className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2 text-[11px]"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="inline-flex items-center gap-0.5 rounded-full p-0.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => setDrawerScope('chapter')}
                  className="cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors"
                  style={{
                    backgroundColor:
                      drawerScope === 'chapter'
                        ? 'var(--bg-surface)'
                        : 'transparent',
                    color:
                      drawerScope === 'chapter'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                  }}
                >
                  本章关联提醒
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerScope('all')}
                  className="cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors"
                  style={{
                    backgroundColor:
                      drawerScope === 'all'
                        ? 'var(--bg-surface)'
                        : 'transparent',
                    color:
                      drawerScope === 'all'
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                  }}
                >
                  全书速查
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveMode('codex');
                  if (window.innerWidth < 768) toggleRightDrawer(false);
                }}
                className="inline-flex cursor-pointer items-center gap-0.5 font-medium transition-opacity hover:opacity-80"
                style={{ color: 'var(--color-char)' }}
              >
                设定集管理
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>

            {/* 工具条：伏笔筛选 / 实体搜索 + 新增按钮 */}
            {drawerTab === 'foreshadow' ? (
              <div
                className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5"
                style={{ borderBottom: '1px solid var(--border-subtle)' }}
              >
                <div className="flex flex-wrap items-center gap-1">
                  {FS_FILTERS.map((filter) => {
                    const active = fsFilter === filter.id;
                    return (
                      <button
                        key={filter.id}
                        type="button"
                        onClick={() => setFsFilter(filter.id)}
                        className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--text-primary)'
                            : 'var(--bg-subtle)',
                          color: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {filter.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-2.5 py-1 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--color-fs-bg)',
                    color: 'var(--color-fs)',
                  }}
                >
                  <Plus className="h-3 w-3" />
                  新增
                </button>
              </div>
            ) : (
              <div
                className="flex shrink-0 items-center gap-2 px-3.5 py-2.5"
                style={{ borderBottom: '1px solid var(--border-subtle)' }}
              >
                <div
                  className="flex flex-1 items-center gap-1.5 rounded-[10px] px-2.5 py-1.5"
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
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`搜索${ENTITY_META[drawerTab].label}或别名…`}
                    className="w-full bg-transparent text-[12px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: ENTITY_META[drawerTab].bg,
                    color: ENTITY_META[drawerTab].color,
                  }}
                >
                  <Plus className="h-3 w-3" />
                  新增
                </button>
              </div>
            )}

            {/* 折叠式新增表单 */}
            <AnimatePresence initial={false}>
              {showAddForm ? (
                <motion.div
                  key="drawer-add-form"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="shrink-0 overflow-hidden"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  {drawerTab === 'foreshadow' ? (
                    <form
                      onSubmit={(e) => void handleSubmitNewFs(e)}
                      className="flex flex-col gap-2 p-3.5"
                    >
                      <input
                        type="text"
                        value={newFsTitle}
                        onChange={(e) => setNewFsTitle(e.target.value)}
                        placeholder="伏笔标题（如：铜铃无风自鸣）"
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <textarea
                        rows={2}
                        value={newFsExcerpt}
                        onChange={(e) => setNewFsExcerpt(e.target.value)}
                        placeholder="正文摘录或线索原句…"
                        className="w-full resize-none rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <input
                        type="text"
                        value={newFsNote}
                        onChange={(e) => setNewFsNote(e.target.value)}
                        placeholder="回收计划或备注（选填）"
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <div className="flex justify-end gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setShowAddForm(false)}
                          className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="cursor-pointer rounded-lg px-3 py-1 text-[12px] font-medium"
                          style={{
                            backgroundColor: 'var(--color-fs)',
                            color: 'var(--bg-surface)',
                          }}
                        >
                          保存伏笔
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => void handleSubmitNewEntity(e)}
                      className="flex flex-col gap-2 p-3.5"
                    >
                      <input
                        type="text"
                        value={newEntName}
                        onChange={(e) => setNewEntName(e.target.value)}
                        placeholder={ENTITY_META[drawerTab].placeholder}
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <input
                        type="text"
                        value={newEntAliases}
                        onChange={(e) => setNewEntAliases(e.target.value)}
                        placeholder="别名（逗号分隔，供 @/# 联想匹配）"
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <input
                        type="text"
                        value={newEntSummary}
                        onChange={(e) => setNewEntSummary(e.target.value)}
                        placeholder="一句话定位（如：主角 · 听潮人）"
                        className="w-full rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <textarea
                        rows={2}
                        value={newEntDetails}
                        onChange={(e) => setNewEntDetails(e.target.value)}
                        placeholder="详细档案描述…"
                        className="w-full resize-none rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <div className="flex justify-end gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setShowAddForm(false)}
                          className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          取消
                        </button>
                        <button
                          type="submit"
                          className="cursor-pointer rounded-lg px-3 py-1 text-[12px] font-medium"
                          style={{
                            backgroundColor: ENTITY_META[drawerTab].color,
                            color: 'var(--bg-surface)',
                          }}
                        >
                          保存{ENTITY_META[drawerTab].label}
                        </button>
                      </div>
                    </form>
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* 内容滚动列表 */}
            <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3.5">
              {activeMode === 'board' ? (
                <div
                  className="rounded-xl px-3 py-1.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  ✦ 按住下方任意卡片可直接拖入左侧白板画布
                </div>
              ) : null}
              {drawerTab === 'foreshadow' ? (
                filteredForeshadowings.length === 0 ? (
                  <div
                    className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Sparkles className="h-5 w-5 opacity-60" />
                    <span>当前筛选下暂无伏笔</span>
                    <span className="text-[11px] opacity-80">
                      在正文中划选任意句段即可一键「✦ 标记为伏笔」
                    </span>
                  </div>
                ) : (
                  filteredForeshadowings.map((fs) => {
                    const statusInfo = FS_STATUS_META[fs.status];
                    const plantedCh = fs.plantedChapterId
                      ? chapterMap.get(fs.plantedChapterId)
                      : null;
                    const resolvedCh = fs.resolvedChapterId
                      ? chapterMap.get(fs.resolvedChapterId)
                      : null;
                    const isHighlighted = highlightedDrawerItemId === fs.id;
                    const isEditing = editingFsId === fs.id;

                    return (
                      <div
                        key={fs.id}
                        draggable={activeMode === 'board' && !isEditing}
                        onDragStart={(e) => {
                          if (activeMode !== 'board') return;
                          e.dataTransfer.setData(
                            'application/x-inkisle-board-item',
                            JSON.stringify({
                              refType: 'foreshadowing',
                              refId: fs.id,
                              title: fs.title,
                            }),
                          );
                          e.dataTransfer.effectAllowed = 'copyMove';
                        }}
                        className={
                          activeMode === 'board' && !isEditing
                            ? 'cursor-grab active:cursor-grabbing'
                            : ''
                        }
                      >
                      <motion.div
                        layout
                        ref={(el) => {
                          if (el) cardRefs.current.set(fs.id, el);
                          else cardRefs.current.delete(fs.id);
                        }}
                        className={`group rounded-[14px] p-3 transition-all ${
                          isHighlighted ? 'ink-card-flash' : ''
                        }`}
                        style={{
                          backgroundColor: 'var(--bg-base)',
                          border: `1px solid ${
                            isHighlighted
                              ? 'var(--color-fs)'
                              : 'var(--border-subtle)'
                          }`,
                          opacity: fs.status === 'resolved' ? 0.78 : 1,
                        }}
                      >
                        <div className="mb-2 flex items-center gap-2.5">
                          <span
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px]"
                            style={{
                              backgroundColor: statusInfo.bg,
                              color: statusInfo.color,
                            }}
                          >
                            {itemIconMap[`foreshadow:${fs.id}`] ? (
                              <span>{itemIconMap[`foreshadow:${fs.id}`]}</span>
                            ) : (
                              <Sparkles className="h-4 w-4" strokeWidth={1.85} />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <h4
                              className="font-serif-literary m-0 truncate text-[14px] font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {fs.title}
                            </h4>
                            <div
                              className="mt-0.5 truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {plantedCh ? `埋设于 ${plantedCh.title}` : statusInfo.label}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-75 transition-opacity group-hover:opacity-100">
                            {activeMode === 'board' && !isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onPointerDown={(e) =>
                                    startTouchDragToBoard(e, {
                                      refType: 'foreshadowing',
                                      refId: fs.id,
                                      title: fs.title,
                                      accent: statusInfo.color,
                                      bg: statusInfo.bg,
                                    })
                                  }
                                  title="按住拖入白板（兼容触控与鼠标）"
                                  className="inline-flex h-6 w-6 touch-none cursor-grab items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-subtle)] active:cursor-grabbing"
                                  style={{
                                    touchAction: 'none',
                                    color: statusInfo.color,
                                  }}
                                >
                                  <GripVertical className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    dispatchTouchBoardDrop({
                                      clientX: -1,
                                      clientY: -1,
                                      refType: 'foreshadowing',
                                      refId: fs.id,
                                      title: fs.title,
                                    })
                                  }
                                  title="一键加入当前白板中央"
                                  className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-subtle)]"
                                  style={{ color: statusInfo.color }}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void handleLocateForeshadow(fs)}
                              title="跳转并在正文中高亮定位"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-subtle)]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Crosshair className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingFsId(isEditing ? null : fs.id);
                                setEditFsTitle(fs.title);
                                setEditFsNote(fs.note);
                              }}
                              title="编辑伏笔备注"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-subtle)]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void deleteForeshadowing(fs.id);
                                showToast(`已删除伏笔「${fs.title}」`);
                              }}
                              title="删除伏笔"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--danger-bg)]"
                              style={{ color: 'var(--danger-color)' }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {/* 精简模式折叠开关提示（带丝滑旋转箭头） */}
                        {!showDrawerCardContent && !isEditing ? (
                          <button
                            type="button"
                            onClick={() => toggleCompactCard(`fs:${fs.id}`)}
                            className="mb-1 flex w-full cursor-pointer items-center justify-between gap-1 text-left text-[11px] transition-colors hover:opacity-85"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span className="truncate">
                              {expandedCompactIds[`fs:${fs.id}`]
                                ? '收起摘录与详情'
                                : '展开摘录与详情'}
                            </span>
                            <ChevronDown
                              className="h-3.5 w-3.5 shrink-0 transition-transform duration-200"
                              style={{
                                transform: expandedCompactIds[`fs:${fs.id}`]
                                  ? 'rotate(180deg)'
                                  : 'rotate(0deg)',
                              }}
                            />
                          </button>
                        ) : null}

                        {/* 原句摘录 + 备注 + 埋设回收章节（丝滑手风琴开合动效） */}
                        <AnimatePresence initial={false}>
                          {showDrawerCardContent ||
                          isEditing ||
                          expandedCompactIds[`fs:${fs.id}`] ? (
                            <motion.div
                              key={`fs-body-${fs.id}`}
                              initial={{ height: 0, opacity: 0, y: -4 }}
                              animate={{ height: 'auto', opacity: 1, y: 0 }}
                              exit={{ height: 0, opacity: 0, y: -4 }}
                              transition={{ duration: 0.22, ease: EASE_INK }}
                              className="overflow-hidden"
                            >
                              <p
                                className="font-serif-literary m-0 mb-2 rounded-[6px] px-2.5 py-1.5 text-[12px] leading-relaxed"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderLeft: `2.5px solid ${statusInfo.color}`,
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                “{fs.excerpt}”
                              </p>

                              {isEditing ? (
                                <div className="mb-2 flex flex-col gap-1.5">
                                  <input
                                    type="text"
                                    value={editFsTitle}
                                    onChange={(e) => setEditFsTitle(e.target.value)}
                                    className="w-full rounded-lg px-2 py-1 text-[12px] outline-none"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      border: '1px solid var(--border-strong)',
                                      color: 'var(--text-primary)',
                                    }}
                                  />
                                  <textarea
                                    rows={2}
                                    value={editFsNote}
                                    onChange={(e) => setEditFsNote(e.target.value)}
                                    placeholder="添加伏笔回收思路…"
                                    className="w-full resize-none rounded-lg px-2 py-1 text-[12px] outline-none"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      border: '1px solid var(--border-strong)',
                                      color: 'var(--text-primary)',
                                    }}
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingFsId(null)}
                                      className="cursor-pointer px-2 py-0.5 text-[11px]"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveFsEdit(fs.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-medium"
                                      style={{
                                        backgroundColor: 'var(--text-primary)',
                                        color: 'var(--bg-surface)',
                                      }}
                                    >
                                      <Check className="h-3 w-3" />
                                      保存
                                    </button>
                                  </div>
                                </div>
                              ) : fs.note ? (
                                <p
                                  className="m-0 mb-2 text-[12px] leading-relaxed"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {fs.note}
                                </p>
                              ) : null}

                              <div
                                className="mb-2.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {plantedCh ? (
                                  <span
                                    className="rounded-md px-1.5 py-0.5"
                                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                                  >
                                    埋设：{plantedCh.title}
                                  </span>
                                ) : null}
                                {resolvedCh && fs.status === 'resolved' ? (
                                  <span
                                    className="rounded-md px-1.5 py-0.5"
                                    style={{
                                      backgroundColor: 'var(--color-resolved-bg)',
                                      color: 'var(--color-resolved)',
                                    }}
                                  >
                                    回收：{resolvedCh.title}
                                  </span>
                                ) : null}
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>

                        {/* 一键三态状态机切换条 */}
                        <div
                          className="grid grid-cols-3 gap-1 rounded-[10px] p-1"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          {(['planted', 'hinted', 'resolved'] as const).map(
                            (statusKey) => {
                              const active = fs.status === statusKey;
                              const meta = FS_STATUS_META[statusKey];
                              return (
                                <button
                                  key={statusKey}
                                  type="button"
                                  onClick={() =>
                                    void handleSetFsStatus(fs, statusKey)
                                  }
                                  className="cursor-pointer rounded-[6px] py-1 text-[11px] font-medium transition-all"
                                  style={{
                                    backgroundColor: active
                                      ? 'var(--bg-surface)'
                                      : 'transparent',
                                    color: active
                                      ? meta.color
                                      : 'var(--text-muted)',
                                    boxShadow: active
                                      ? 'var(--shadow-sm)'
                                      : 'none',
                                  }}
                                >
                                  {meta.label}
                                </button>
                              );
                            },
                          )}
                        </div>
                      </motion.div>
                      </div>
                    );
                  })
                )
              ) : filteredEntities.length === 0 ? (
                <div
                  className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>暂无匹配的{ENTITY_META[drawerTab].label}词条</span>
                </div>
              ) : (
                filteredEntities.map((entity) => {
                  const meta = ENTITY_META[entity.kind];
                  const resolvedCat = resolveEntityCategory(bookCodexMeta, entity);
                  const catStyle = COLOR_TOKEN_STYLES[resolvedCat.colorToken];
                  const customIcon =
                    itemIconMap[`entity:${entity.id}`] ?? resolvedCat.icon;
                  const imgUrl = entityImageMap[entity.id];
                  const DefaultIcon = meta.Icon;
                  const isHighlighted = highlightedDrawerItemId === entity.id;
                  const isEditing = editingEntId === entity.id;

                  return (
                    <div
                      key={entity.id}
                      draggable={activeMode === 'board' && !isEditing}
                      onDragStart={(e) => {
                        if (activeMode !== 'board') return;
                        e.dataTransfer.setData(
                          'application/x-inkisle-board-item',
                          JSON.stringify({
                            refType: 'entity',
                            refId: entity.id,
                            title: entity.name,
                          }),
                        );
                        e.dataTransfer.effectAllowed = 'copyMove';
                      }}
                      className={
                        activeMode === 'board' && !isEditing
                          ? 'cursor-grab active:cursor-grabbing'
                          : ''
                      }
                    >
                    <motion.div
                      layout
                      ref={(el) => {
                        if (el) cardRefs.current.set(entity.id, el);
                        else cardRefs.current.delete(entity.id);
                      }}
                      className={`group rounded-[14px] transition-all ${
                        showDrawerCardContent ||
                        isEditing ||
                        expandedCompactIds[`ent:${entity.id}`]
                          ? 'p-3'
                          : 'px-2.5 py-2'
                      } ${isHighlighted ? 'ink-card-flash' : ''}`}
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: `1px solid ${
                          isHighlighted ? catStyle.color : 'var(--border-subtle)'
                        }`,
                      }}
                    >
                      <div
                        onClick={() => {
                          if (!showDrawerCardContent && !isEditing) {
                            toggleCompactCard(`ent:${entity.id}`);
                          }
                        }}
                        className={`flex items-center gap-2.5 ${
                          showDrawerCardContent ||
                          isEditing ||
                          expandedCompactIds[`ent:${entity.id}`]
                            ? 'mb-1.5'
                            : 'cursor-pointer'
                        }`}
                      >
                        <span
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-[15px]"
                          style={{
                            backgroundColor: catStyle.bg,
                            color: catStyle.color,
                          }}
                        >
                          {customIcon ? (
                            <span>{customIcon}</span>
                          ) : imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={entity.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <DefaultIcon className="h-4 w-4" strokeWidth={1.85} />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <h4
                            className="font-serif-literary m-0 truncate text-[14px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {entity.name}
                          </h4>
                          {!isEditing ? (
                            <div
                              className="mt-0.5 truncate text-[11.5px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {entity.summary || resolvedCat.label}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5 opacity-75 transition-opacity group-hover:opacity-100">
                          {activeMode === 'board' && !isEditing ? (
                            <>
                              <button
                                type="button"
                                onPointerDown={(e) =>
                                  startTouchDragToBoard(e, {
                                    refType: 'entity',
                                    refId: entity.id,
                                    title: entity.name,
                                    accent: catStyle.color,
                                    bg: catStyle.bg,
                                  })
                                }
                                title="按住拖入白板（兼容触控与鼠标）"
                                className="inline-flex h-6 w-6 touch-none cursor-grab items-center justify-center rounded-md hover:bg-[var(--bg-subtle)] active:cursor-grabbing"
                                style={{
                                  touchAction: 'none',
                                  color: catStyle.color,
                                }}
                              >
                                <GripVertical className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  dispatchTouchBoardDrop({
                                    clientX: -1,
                                    clientY: -1,
                                    refType: 'entity',
                                    refId: entity.id,
                                    title: entity.name,
                                  })
                                }
                                title="一键加入当前白板中央"
                                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                                style={{ color: catStyle.color }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void handleLocateEntity(entity)}
                            title="在正文中定位提及"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Crosshair className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEntId(isEditing ? null : entity.id);
                              setEditEntName(entity.name);
                              setEditEntSummary(entity.summary);
                              setEditEntDetails(entity.detailsMd);
                            }}
                            title="编辑档案"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void deleteEntity(entity.id);
                              showToast(`已移除「${entity.name}」`);
                            }}
                            title="删除词条"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                            style={{ color: 'var(--danger-color)' }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                          {!showDrawerCardContent && !isEditing ? (
                            <span
                              aria-hidden="true"
                              className="inline-flex h-5 w-5 items-center justify-center transition-transform duration-200"
                              style={{
                                color: 'var(--text-muted)',
                                transform: expandedCompactIds[`ent:${entity.id}`]
                                  ? 'rotate(180deg)'
                                  : 'rotate(0deg)',
                              }}
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="mt-2 flex flex-col gap-1.5">
                          <input
                            type="text"
                            value={editEntName}
                            onChange={(e) => setEditEntName(e.target.value)}
                            className="w-full rounded-lg px-2 py-1 text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <input
                            type="text"
                            value={editEntSummary}
                            onChange={(e) => setEditEntSummary(e.target.value)}
                            placeholder="一句话定位"
                            className="w-full rounded-lg px-2 py-1 text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <textarea
                            rows={3}
                            value={editEntDetails}
                            onChange={(e) => setEditEntDetails(e.target.value)}
                            className="w-full resize-none rounded-lg px-2 py-1 text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingEntId(null)}
                              className="cursor-pointer px-2 py-0.5 text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEntEdit(entity.id)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-surface)',
                              }}
                            >
                              <Check className="h-3 w-3" />
                              保存
                            </button>
                          </div>
                        </div>
                      ) : (
                        <AnimatePresence initial={false}>
                          {showDrawerCardContent ||
                          expandedCompactIds[`ent:${entity.id}`] ? (
                            <motion.div
                              key={`ent-body-${entity.id}`}
                              initial={{ height: 0, opacity: 0, y: -4 }}
                              animate={{ height: 'auto', opacity: 1, y: 0 }}
                              exit={{ height: 0, opacity: 0, y: -4 }}
                              transition={{ duration: 0.22, ease: EASE_INK }}
                              className="overflow-hidden"
                            >
                              {entity.detailsMd ? (
                                <p
                                  className="m-0 mt-1.5 text-[12px] leading-relaxed"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  {entity.detailsMd}
                                </p>
                              ) : null}

                              {entity.aliases.length > 0 ||
                              entity.tags.length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {entity.aliases.map((alias) => (
                                    <span
                                      key={`alias-${alias}`}
                                      className="rounded-full px-2 py-0.5 text-[11px]"
                                      style={{
                                        backgroundColor: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      别名：{alias}
                                    </span>
                                  ))}
                                  {entity.tags.map((tag) => (
                                    <span
                                      key={`tag-${tag}`}
                                      className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                      style={{
                                        backgroundColor: meta.bg,
                                        color: meta.color,
                                      }}
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      )}
                    </motion.div>
                    </div>
                  );
                })
              )}
            </div>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>

      {/* 平板触控拖拽卡片入白板时的跟随浮影 */}
      {touchBoardDrag?.active ? (
        <div
          className="pointer-events-none fixed z-[80] flex max-w-[200px] items-center gap-2 rounded-[12px] px-3 py-2 text-[12.5px] font-semibold backdrop-blur-md"
          style={{
            left: touchBoardDrag.x + 12,
            top: touchBoardDrag.y - 18,
            backgroundColor: 'var(--bg-surface)',
            border: `1.5px solid ${touchBoardDrag.accent}`,
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: touchBoardDrag.accent }}
          />
          <span className="truncate">{touchBoardDrag.title}</span>
        </div>
      ) : null}
    </>
  );
}
