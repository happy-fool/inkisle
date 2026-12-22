import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  Layers,
  MapPin,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { makeStageItemKey } from '@/stores/boardStageStore';
import { useEntityLinkStore } from '@/stores/entityLinkStore';
import type { Entity, EntityKind, Foreshadowing } from '@/types/schema';

interface BoardItemPickerModalProps {
  open: boolean;
  bookId: string | null;
  boardName: string;
  entities: Entity[];
  foreshadowings: Foreshadowing[];
  selectedItemKeys: string[];
  onApply: (nextItemKeys: string[]) => void;
  onClose: () => void;
}

interface SelectableRow {
  itemKey: string;
  group: EntityKind | 'foreshadow';
  kindLabel: string;
  title: string;
  subtitle: string;
  color: string;
  bg: string;
}

export function BoardItemPickerModal({
  open,
  bookId,
  boardName,
  entities,
  foreshadowings,
  selectedItemKeys,
  onApply,
  onClose,
}: BoardItemPickerModalProps) {
  const entityLinksByBook = useEntityLinkStore((s) => s.byBookId);
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<
    'all' | EntityKind | 'foreshadow'
  >('all');
  const [draftSet, setDraftSet] = useState<Set<string>>(
    () => new Set(selectedItemKeys),
  );
  const lastClickedRef = useRef<number | null>(null);
  const syncKeyRef = useRef<string>('');

  const syncKey = `${open ? '1' : '0'}:${boardName}:${selectedItemKeys.join(',')}`;
  if (syncKeyRef.current !== syncKey) {
    syncKeyRef.current = syncKey;
    if (open) {
      setDraftSet(new Set(selectedItemKeys));
      lastClickedRef.current = null;
    }
  }

  const allRows = useMemo<SelectableRow[]>(() => {
    const list: SelectableRow[] = [];
    for (const ent of entities) {
      const meta =
        ent.kind === 'character'
          ? {
              kindLabel: '角色',
              color: 'var(--color-char)',
              bg: 'var(--color-char-bg)',
            }
          : ent.kind === 'location'
            ? {
                kindLabel: '地点',
                color: 'var(--color-loc)',
                bg: 'var(--color-loc-bg)',
              }
            : {
                kindLabel: '设定',
                color: 'var(--color-lore)',
                bg: 'var(--color-lore-bg)',
              };
      list.push({
        itemKey: makeStageItemKey('entity', ent.id),
        group: ent.kind,
        kindLabel: meta.kindLabel,
        title: ent.name,
        subtitle: ent.summary || ent.detailsMd || '设定档案',
        color: meta.color,
        bg: meta.bg,
      });
    }
    for (const fs of foreshadowings) {
      list.push({
        itemKey: makeStageItemKey('foreshadowing', fs.id),
        group: 'foreshadow',
        kindLabel: '伏笔',
        title: `✦ ${fs.title}`,
        subtitle: fs.excerpt || fs.note || '伏笔线索',
        color: 'var(--color-fs)',
        bg: 'var(--color-fs-bg)',
      });
    }
    return list;
  }, [entities, foreshadowings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (groupFilter !== 'all' && row.group !== groupFilter) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.subtitle.toLowerCase().includes(q)
      );
    });
  }, [allRows, groupFilter, query]);

  const handleRowClick = (
    itemKey: string,
    idx: number,
    shiftKey: boolean,
  ) => {
    setDraftSet((prev) => {
      const next = new Set(prev);
      const targetChecked = !prev.has(itemKey);
      if (shiftKey && lastClickedRef.current !== null) {
        const start = Math.min(lastClickedRef.current, idx);
        const end = Math.max(lastClickedRef.current, idx);
        for (let i = start; i <= end; i += 1) {
          const r = filtered[i];
          if (!r) continue;
          if (targetChecked) next.add(r.itemKey);
          else next.delete(r.itemKey);
        }
      } else if (targetChecked) {
        next.add(itemKey);
      } else {
        next.delete(itemKey);
      }
      return next;
    });
    lastClickedRef.current = idx;
  };

  const renderIcon = (group: SelectableRow['group']) => {
    if (group === 'character') return <User className="h-3 w-3" />;
    if (group === 'location') return <MapPin className="h-3 w-3" />;
    if (group === 'lore') return <BookOpen className="h-3 w-3" />;
    return <Sparkles className="h-3 w-3" />;
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="board-item-picker-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
        >
          <motion.div
            key="board-item-picker-dialog"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[84vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[22px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  <Layers className="h-4 w-4" />
                </span>
                <div>
                  <h3
                    className="font-serif-literary m-0 text-[16px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    选入白板要素 · {boardName}
                  </h3>
                  <p
                    className="m-0 text-[11.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    勾选要放入本白板聚焦展示的角色、地点、设定与伏笔（支持 Shift 区间复选）
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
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
                  className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl px-3 py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Search
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索角色、地点、修炼体系或伏笔…"
                    className="w-full bg-transparent text-[12.5px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDraftSet((prev) => {
                      const next = new Set(prev);
                      for (const r of filtered) next.add(r.itemKey);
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
                  onClick={() => {
                    const links = bookId ? (entityLinksByBook[bookId] ?? []) : [];
                    if (links.length === 0) return;
                    setDraftSet((prev) => {
                      const next = new Set(prev);
                      for (const link of links) {
                        const srcKey = makeStageItemKey(
                          'entity',
                          link.sourceEntityId,
                        );
                        const tgtKey = makeStageItemKey(
                          'entity',
                          link.targetEntityId,
                        );
                        if (prev.has(srcKey)) next.add(tgtKey);
                        if (prev.has(tgtKey)) next.add(srcKey);
                      }
                      return next;
                    });
                  }}
                  title="把已勾选设定在「设定双链」中的所有直接关联项一并选入白板"
                  className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  + 带入双链邻居
                </button>
                <button
                  type="button"
                  onClick={() => setDraftSet(new Set())}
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
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'character', label: '角色' },
                    { id: 'location', label: '地点' },
                    { id: 'lore', label: '设定' },
                    { id: 'foreshadow', label: '伏笔' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGroupFilter(tab.id)}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        groupFilter === tab.id
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                      color:
                        groupFilter === tab.id
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3.5 select-none">
              {filtered.map((row, idx) => {
                const checked = draftSet.has(row.itemKey);
                return (
                  <div
                    key={row.itemKey}
                    role="checkbox"
                    aria-checked={checked}
                    tabIndex={0}
                    onClick={(e) => handleRowClick(row.itemKey, idx, e.shiftKey)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        handleRowClick(row.itemKey, idx, e.shiftKey);
                      }
                    }}
                    className="flex cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2 transition-colors"
                    style={{
                      backgroundColor: checked ? row.bg : 'var(--bg-base)',
                      border: `1px solid ${
                        checked ? row.color : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <span
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px]"
                      style={{
                        backgroundColor: checked
                          ? row.color
                          : 'var(--bg-surface)',
                        border: `1.5px solid ${
                          checked ? row.color : 'var(--border-strong)'
                        }`,
                        color: 'var(--bg-surface)',
                      }}
                    >
                      {checked ? <Check className="h-3 w-3" /> : null}
                    </span>

                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: row.bg, color: row.color }}
                    >
                      {renderIcon(row.group)}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="truncate text-[13px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {row.title}
                        </span>
                        <span
                          className="rounded-full px-1.5 py-0.2 text-[10px]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: row.color,
                          }}
                        >
                          {row.kindLabel}
                        </span>
                      </div>
                      <div
                        className="truncate text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {row.subtitle}
                      </div>
                    </div>
                  </div>
                );
              })}
              {filtered.length === 0 ? (
                <div
                  className="py-10 text-center text-[12.5px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  暂无匹配的要素
                </div>
              ) : null}
            </div>

            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-3.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                已选{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {draftSet.size}
                </strong>{' '}
                个要素展示在本白板
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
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
                    onApply(Array.from(draftSet));
                    onClose();
                  }}
                  className="cursor-pointer rounded-full px-4 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  应用到白板
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
