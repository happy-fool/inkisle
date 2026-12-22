import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ListChecks,
  Plus,
  Search,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import {
  COLOR_TOKEN_STYLES,
  createDefaultTierBoard,
  DEFAULT_CODEX_CATEGORIES,
  resolveEntityCategory,
  useCodexMetaStore,
  type CodexColorToken,
} from '@/stores/codexMetaStore';
import { useUiStore } from '@/stores/uiStore';
import type { Entity } from '@/types/schema';

interface CodexTierListViewProps {
  bookId: string;
  entities: Entity[];
  onInspectEntity: (entityId: string) => void;
}

const COLOR_CYCLE: ReadonlyArray<CodexColorToken> = [
  'fs',
  'lore',
  'char',
  'loc',
  'stage',
  'resolved',
];

interface TierDragState {
  pointerId: number;
  entityId: string;
  title: string;
  imageUrl?: string;
  color: string;
  bg: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  tilt: number;
  active: boolean;
}

export function CodexTierListView({
  bookId,
  entities,
  onInspectEntity,
}: CodexTierListViewProps) {
  const metaByBook = useCodexMetaStore((s) => s.byBookId);
  const setActiveTierBoard = useCodexMetaStore((s) => s.setActiveTierBoard);
  const createTierBoard = useCodexMetaStore((s) => s.createTierBoard);
  const deleteTierBoard = useCodexMetaStore((s) => s.deleteTierBoard);
  const setTierBoardPool = useCodexMetaStore((s) => s.setTierBoardPool);
  const addTierRow = useCodexMetaStore((s) => s.addTierRow);
  const updateTierRow = useCodexMetaStore((s) => s.updateTierRow);
  const removeTierRow = useCodexMetaStore((s) => s.removeTierRow);
  const moveEntityToTier = useCodexMetaStore((s) => s.moveEntityToTier);
  const showToast = useUiStore((s) => s.showToast);

  const bookMeta = metaByBook[bookId];
  const categories = bookMeta?.categories ?? DEFAULT_CODEX_CATEGORIES;
  const entityImageMap = bookMeta?.entityImageMap ?? {};
  const tierBoards = useMemo(
    () =>
      bookMeta?.tierBoards && bookMeta.tierBoards.length > 0
        ? bookMeta.tierBoards
        : [createDefaultTierBoard()],
    [bookMeta?.tierBoards],
  );
  const activeBoard =
    tierBoards.find((b) => b.id === bookMeta?.activeTierBoardId) ??
    tierBoards[0]!;

  const entityMap = useMemo(
    () => new Map(entities.map((e) => [e.id, e])),
    [entities],
  );

  // 新建榜单
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');

  // 选入待排要素弹窗
  const [poolModalOpen, setPoolModalOpen] = useState(false);
  const [poolQuery, setPoolQuery] = useState('');
  const [poolCatFilter, setPoolCatFilter] = useState<string>('all');
  const [poolDraft, setPoolDraft] = useState<Set<string>>(() => new Set());
  const lastClickedIdxRef = useRef<number | null>(null);

  // 指针拖拽状态
  const [dragState, setDragState] = useState<TierDragState | null>(null);
  const [dropTierId, setDropTierId] = useState<string | null>(null);
  const [dropOverPool, setDropOverPool] = useState(false);
  const dragRef = useRef<TierDragState | null>(null);
  const dropTierRef = useRef<string | null>(null);
  const dropPoolRef = useRef<boolean>(false);

  const rankedIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const row of activeBoard.tiers) {
      for (const id of row.entityIds) set.add(id);
    }
    return set;
  }, [activeBoard.tiers]);

  const unrankedEntities = useMemo(() => {
    // 若尚未手动选过待排池，默认展示全书所有实体方便直接开拖
    const sourceIds =
      activeBoard.poolEntityIds.length > 0
        ? activeBoard.poolEntityIds
        : entities.map((e) => e.id);
    return sourceIds
      .filter((id) => !rankedIdSet.has(id))
      .map((id) => entityMap.get(id))
      .filter((e): e is Entity => Boolean(e));
  }, [activeBoard.poolEntityIds, entities, entityMap, rankedIdSet]);

  const openPoolPicker = () => {
    const initial =
      activeBoard.poolEntityIds.length > 0
        ? activeBoard.poolEntityIds
        : entities.map((e) => e.id);
    setPoolDraft(new Set(initial));
    lastClickedIdxRef.current = null;
    setPoolModalOpen(true);
  };

  const filteredPoolCandidates = useMemo(() => {
    const q = poolQuery.trim().toLowerCase();
    return entities.filter((ent) => {
      const cat = resolveEntityCategory(bookMeta, ent);
      if (poolCatFilter !== 'all' && cat.id !== poolCatFilter) return false;
      if (!q) return true;
      return (
        ent.name.toLowerCase().includes(q) ||
        ent.summary.toLowerCase().includes(q)
      );
    });
  }, [bookMeta, entities, poolCatFilter, poolQuery]);

  // 指针拖拽逻辑（兼容桌面鼠标与安卓平板触控，阻断触控滚动劫持）
  useEffect(() => {
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current?.active) {
        e.preventDefault();
      }
    };

    const onMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const active = cur.active || dist > 5;
      const dx = e.clientX - cur.x;
      const next: TierDragState = {
        ...cur,
        x: e.clientX,
        y: e.clientY,
        tilt: Math.max(-6, Math.min(6, cur.tilt * 0.65 + dx * 0.35)),
        active,
      };
      dragRef.current = next;
      if (!active) return;
      setDragState(next);

      const el = document.elementFromPoint(e.clientX, e.clientY);
      const tierEl = el?.closest<HTMLElement>('[data-tier-drop-id]');
      const poolEl = el?.closest<HTMLElement>('[data-tier-pool-drop="1"]');
      const nextTierId = tierEl?.dataset.tierDropId ?? null;
      const nextPool = Boolean(poolEl);

      if (dropTierRef.current !== nextTierId) {
        dropTierRef.current = nextTierId;
        setDropTierId(nextTierId);
      }
      if (dropPoolRef.current !== nextPool) {
        dropPoolRef.current = nextPool;
        setDropOverPool(nextPool);
      }
    };

    const onUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (cur.active) {
        if (dropTierRef.current) {
          moveEntityToTier(
            bookId,
            activeBoard.id,
            cur.entityId,
            dropTierRef.current,
          );
        } else if (dropPoolRef.current) {
          moveEntityToTier(bookId, activeBoard.id, cur.entityId, null);
        }
      }
      dragRef.current = null;
      dropTierRef.current = null;
      dropPoolRef.current = false;
      setDragState(null);
      setDropTierId(null);
      setDropOverPool(false);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [activeBoard.id, bookId, moveEntityToTier]);

  const startDragEntity = (e: React.PointerEvent, ent: Entity) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input')) return;
    e.preventDefault();
    const cat = resolveEntityCategory(bookMeta, ent);
    const st = COLOR_TOKEN_STYLES[cat.colorToken];
    dragRef.current = {
      pointerId: e.pointerId,
      entityId: ent.id,
      title: ent.name,
      imageUrl: entityImageMap[ent.id],
      color: st.color,
      bg: st.bg,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      tilt: 0,
      active: false,
    };
  };

  const renderEntityTile = (ent: Entity) => {
    const cat = resolveEntityCategory(bookMeta, ent);
    const st = COLOR_TOKEN_STYLES[cat.colorToken];
    const imgUrl = entityImageMap[ent.id];
    const isDragged =
      Boolean(dragState?.active) && dragState?.entityId === ent.id;

    return (
      <div
        key={ent.id}
        onPointerDown={(e) => startDragEntity(e, ent)}
        onDoubleClick={() => onInspectEntity(ent.id)}
        title={`${ent.name}（${cat.label}）· 按住拖入任意档位，双击查看详情`}
        className="group relative flex w-[92px] shrink-0 touch-none cursor-grab flex-col overflow-hidden rounded-[12px] transition-transform hover:-translate-y-0.5 active:cursor-grabbing"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: `1.5px solid ${isDragged ? st.color : 'var(--border-subtle)'}`,
          boxShadow: 'var(--shadow-sm)',
          opacity: isDragged ? 0.35 : 1,
          touchAction: 'none',
        }}
      >
        {imgUrl ? (
          <div className="relative h-[68px] w-full overflow-hidden">
            <img
              src={imgUrl}
              alt={ent.name}
              draggable={false}
              className="h-full w-full object-cover"
            />
            <span
              className="absolute right-1 bottom-1 rounded px-1 py-0.2 text-[9px] font-semibold"
              style={{ backgroundColor: st.bg, color: st.color }}
            >
              {cat.label}
            </span>
          </div>
        ) : (
          <div
            className="flex h-[56px] w-full flex-col items-center justify-center px-1.5 text-center"
            style={{ backgroundColor: st.bg, color: st.color }}
          >
            <span className="text-[10px] font-semibold opacity-80">
              {cat.label}
            </span>
          </div>
        )}
        <div
          className="truncate px-1.5 py-1.5 text-center text-[11.5px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {ent.name}
        </div>
      </div>
    );
  };

  return (
    <main className="paper-grain relative flex flex-1 flex-col overflow-hidden px-4 py-5 select-none sm:px-7">
      <div className="mx-auto flex min-h-0 w-full max-w-[1220px] flex-1 flex-col gap-3.5 overflow-hidden">
        {/* 顶部栏：多榜单切换 + 选入待排要素 + 新增档位 */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Trophy
              className="h-5 w-5"
              style={{ color: 'var(--color-fs)' }}
            />
            <h2
              className="font-serif-literary m-0 text-[20px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              梯队排行榜
            </h2>

            <div className="flex flex-wrap items-center gap-1 pl-2">
              {tierBoards.map((board) => {
                const active = board.id === activeBoard.id;
                return (
                  <div key={board.id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setActiveTierBoard(bookId, board.id)}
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
                      {board.name}
                    </button>
                    {active && tierBoards.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          deleteTierBoard(bookId, board.id);
                          showToast(`已移除排行榜「${board.name}」`);
                        }}
                        title="删除当前排行榜"
                        className="ml-0.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full opacity-60 hover:opacity-100"
                        style={{ color: 'var(--danger-color)' }}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                );
              })}

              {creatingBoard ? (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={newBoardName}
                    onChange={(e) => setNewBoardName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newBoardName.trim()) {
                        createTierBoard(bookId, newBoardName.trim());
                        setNewBoardName('');
                        setCreatingBoard(false);
                      } else if (e.key === 'Escape') {
                        setCreatingBoard(false);
                      }
                    }}
                    placeholder="榜单名（如：战力排行 / 神器排行）"
                    className="w-[150px] rounded-full px-2.5 py-1 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newBoardName.trim()) return;
                      createTierBoard(bookId, newBoardName.trim());
                      setNewBoardName('');
                      setCreatingBoard(false);
                    }}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-fs)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    新建
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setCreatingBoard(true);
                    setNewBoardName('');
                  }}
                  className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Plus className="h-3 w-3" />
                  新建榜单
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openPoolPicker}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                color: 'var(--color-lore)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <ListChecks className="h-3.5 w-3.5" />
              选择要排哪些要素
            </button>
            <button
              type="button"
              onClick={() => {
                const nextColor =
                  COLOR_CYCLE[activeBoard.tiers.length % COLOR_CYCLE.length]!;
                addTierRow(bookId, activeBoard.id, '新档位', nextColor);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              新增排名档位
            </button>
          </div>
        </div>

        {/* 梯队行列表（可滚动） */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {activeBoard.tiers.map((tier) => {
            const st = COLOR_TOKEN_STYLES[tier.colorToken];
            const isDrop = dropTierId === tier.id;
            const rowEntities = tier.entityIds
              .map((id) => entityMap.get(id))
              .filter((e): e is Entity => Boolean(e));

            return (
              <div
                key={tier.id}
                data-tier-drop-id={tier.id}
                className="flex min-h-[106px] overflow-hidden rounded-[18px] transition-all"
                style={{
                  backgroundColor: isDrop ? st.bg : 'var(--bg-surface)',
                  border: `1.5px solid ${
                    isDrop ? st.color : 'var(--border-subtle)'
                  }`,
                  boxShadow: isDrop ? 'var(--shadow-md)' : 'var(--shadow-sm)',
                }}
              >
                {/* 左侧可自定义档位名 + 色标切换 + 删除 */}
                <div
                  className="group/tier relative flex w-[112px] shrink-0 flex-col items-center justify-center gap-1.5 p-2.5 text-center sm:w-[130px]"
                  style={{
                    backgroundColor: st.bg,
                    borderRight: '1px solid var(--border-subtle)',
                  }}
                >
                  <input
                    type="text"
                    value={tier.label}
                    onChange={(e) =>
                      updateTierRow(bookId, activeBoard.id, tier.id, {
                        label: e.target.value,
                      })
                    }
                    aria-label="排名档位名称"
                    className="font-serif-literary w-full bg-transparent text-center text-[17px] font-bold outline-none"
                    style={{ color: st.color }}
                  />
                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover/tier:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        const idx = COLOR_CYCLE.indexOf(tier.colorToken);
                        const next =
                          COLOR_CYCLE[(idx + 1) % COLOR_CYCLE.length]!;
                        updateTierRow(bookId, activeBoard.id, tier.id, {
                          colorToken: next,
                        });
                      }}
                      title="切换档位颜色"
                      className="h-4 w-4 cursor-pointer rounded-full"
                      style={{
                        backgroundColor: st.color,
                        border: '2px solid var(--bg-surface)',
                      }}
                    />
                    {activeBoard.tiers.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          removeTierRow(bookId, activeBoard.id, tier.id)
                        }
                        title="删除此档位"
                        className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                        style={{ color: 'var(--danger-color)' }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* 右侧卡片落位区 */}
                <div className="flex flex-1 flex-wrap items-center gap-2 p-2.5">
                  {rowEntities.length === 0 ? (
                    <span
                      className="px-2 text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      将下方卡片拖入「{tier.label}」档位…
                    </span>
                  ) : (
                    rowEntities.map((ent) => renderEntityTile(ent))
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部：待排候选池 */}
        <section
          data-tier-pool-drop="1"
          className="flex max-h-[178px] shrink-0 flex-col gap-2 overflow-hidden rounded-[18px] p-3 transition-colors"
          style={{
            backgroundColor: dropOverPool
              ? 'var(--color-stage-bg)'
              : 'var(--bg-surface)',
            border: `1.5px solid ${
              dropOverPool ? 'var(--color-stage)' : 'var(--border-subtle)'
            }`,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span
              className="font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              待排候选池（{unrankedEntities.length} 项）
            </span>
            <span style={{ color: 'var(--text-muted)' }}>
              按住卡片拖入上方档位 · 拖回此处可取消排名 · 双击卡片查看/上传配图
            </span>
          </div>
          <div className="flex flex-wrap gap-2 overflow-y-auto pb-1">
            {unrankedEntities.length === 0 ? (
              <span
                className="py-2 text-[12px]"
                style={{ color: 'var(--text-muted)' }}
              >
                当前候选池已全部排完！可点击右上角「选择要排哪些要素」添加更多设定。
              </span>
            ) : (
              unrankedEntities.map((ent) => renderEntityTile(ent))
            )}
          </div>
        </section>
      </div>

      {/* 浮空跟随图卡 */}
      {dragState && dragState.active ? (
        <div
          className="pointer-events-none fixed z-[9999] flex w-[108px] flex-col overflow-hidden rounded-[14px]"
          style={{
            left: dragState.x + 12,
            top: dragState.y - 24,
            transform: `rotate(${dragState.tilt.toFixed(1)}deg) scale(1.06)`,
            backgroundColor: 'var(--bg-surface)',
            border: `2px solid ${dragState.color}`,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {dragState.imageUrl ? (
            <img
              src={dragState.imageUrl}
              alt={dragState.title}
              className="h-[64px] w-full object-cover"
            />
          ) : (
            <div
              className="h-[44px] w-full"
              style={{ backgroundColor: dragState.bg }}
            />
          )}
          <div
            className="truncate px-2 py-1 text-center text-[11.5px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            {dragState.title}
          </div>
        </div>
      ) : null}

      {/* 选择要排哪些要素弹窗（支持按自定义分类筛选 + Shift 复选） */}
      <AnimatePresence>
        {poolModalOpen ? (
          <motion.div
            key="tier-pool-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setPoolModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'var(--bg-scrim)' }}
          >
            <motion.div
              key="tier-pool-dialog"
              initial={INK_MODAL_INITIAL}
              animate={INK_MODAL_ANIMATE}
              exit={INK_MODAL_EXIT}
              transition={INK_MODAL_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[84vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[22px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div
                className="flex shrink-0 items-center justify-between gap-2 px-5 py-4"
                style={{ borderBottom: '1px solid var(--border-subtle)' }}
              >
                <div>
                  <h3
                    className="font-serif-literary m-0 text-[16px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    选择要排哪些要素 · {activeBoard.name}
                  </h3>
                  <p
                    className="m-0 text-[11.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    按分类筛选并勾选参与本榜排名的设定（支持 Shift 区间复选）
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPoolModalOpen(false)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className="flex shrink-0 flex-col gap-2 px-5 py-3"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex min-w-[180px] flex-1 items-center gap-2 rounded-xl px-3 py-1.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Search
                      className="h-3.5 w-3.5"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <input
                      type="text"
                      value={poolQuery}
                      onChange={(e) => setPoolQuery(e.target.value)}
                      placeholder="搜索角色、物品、功法或地点…"
                      className="w-full bg-transparent text-[12.5px] outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPoolDraft((prev) => {
                        const next = new Set(prev);
                        for (const e of filteredPoolCandidates) next.add(e.id);
                        return next;
                      });
                    }}
                    className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    全选当前
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoolDraft(new Set())}
                    className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    清空
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPoolCatFilter('all')}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        poolCatFilter === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                      color:
                        poolCatFilter === 'all'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    全部分类
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setPoolCatFilter(cat.id)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          poolCatFilter === cat.id
                            ? 'var(--text-primary)'
                            : 'var(--bg-surface)',
                        color:
                          poolCatFilter === cat.id
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3">
                {filteredPoolCandidates.map((ent, idx) => {
                  const cat = resolveEntityCategory(bookMeta, ent);
                  const st = COLOR_TOKEN_STYLES[cat.colorToken];
                  const checked = poolDraft.has(ent.id);
                  const img = entityImageMap[ent.id];
                  return (
                    <div
                      key={ent.id}
                      onClick={(e) => {
                        setPoolDraft((prev) => {
                          const next = new Set(prev);
                          const want = !prev.has(ent.id);
                          if (e.shiftKey && lastClickedIdxRef.current !== null) {
                            const s = Math.min(lastClickedIdxRef.current, idx);
                            const end = Math.max(
                              lastClickedIdxRef.current,
                              idx,
                            );
                            for (let i = s; i <= end; i += 1) {
                              const item = filteredPoolCandidates[i];
                              if (!item) continue;
                              if (want) next.add(item.id);
                              else next.delete(item.id);
                            }
                          } else if (want) {
                            next.add(ent.id);
                          } else {
                            next.delete(ent.id);
                          }
                          return next;
                        });
                        lastClickedIdxRef.current = idx;
                      }}
                      className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-colors"
                      style={{
                        backgroundColor: checked ? st.bg : 'var(--bg-base)',
                        border: `1px solid ${
                          checked ? st.color : 'var(--border-subtle)'
                        }`,
                      }}
                    >
                      <span
                        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px]"
                        style={{
                          backgroundColor: checked
                            ? st.color
                            : 'var(--bg-surface)',
                          border: `1.5px solid ${
                            checked ? st.color : 'var(--border-strong)'
                          }`,
                          color: 'var(--bg-surface)',
                        }}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null}
                      </span>
                      {img ? (
                        <img
                          src={img}
                          alt={ent.name}
                          className="h-7 w-7 shrink-0 rounded-md object-cover"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="truncate text-[13px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {ent.name}
                          </span>
                          <span
                            className="rounded-full px-1.5 py-0.2 text-[10px]"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: st.color,
                            }}
                          >
                            {cat.label}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="flex shrink-0 items-center justify-between gap-2 px-5 py-3.5"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <span
                  className="text-[12px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  已选 <strong>{poolDraft.size}</strong> 项参与排名
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPoolModalOpen(false)}
                    className="cursor-pointer rounded-full px-4 py-1.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTierBoardPool(
                        bookId,
                        activeBoard.id,
                        Array.from(poolDraft),
                      );
                      setPoolModalOpen(false);
                      showToast(
                        `已更新「${activeBoard.name}」的 ${poolDraft.size} 个待排要素`,
                      );
                    }}
                    className="cursor-pointer rounded-full px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    确定
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
