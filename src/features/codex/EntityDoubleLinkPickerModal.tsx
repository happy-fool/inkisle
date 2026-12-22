import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Link2,
  MapPin,
  Search,
  User,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { RELATION_PRESETS } from '@/stores/entityLinkStore';
import type { Entity, EntityKind } from '@/types/schema';

interface EntityDoubleLinkPickerModalProps {
  open: boolean;
  currentEntity: Entity;
  allEntities: Entity[];
  existingPeerIds: Set<string>;
  onApply: (params: {
    targetIds: string[];
    direction: 'out' | 'in';
    relationLabel: string;
  }) => void;
  onClose: () => void;
}

const KIND_STYLE = {
  character: {
    label: '角色',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    Icon: User,
  },
  location: {
    label: '地点',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    Icon: MapPin,
  },
  lore: {
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    Icon: BookOpen,
  },
} as const;

export function EntityDoubleLinkPickerModal({
  open,
  currentEntity,
  allEntities,
  existingPeerIds,
  onApply,
  onClose,
}: EntityDoubleLinkPickerModalProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | EntityKind>('all');
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [relationLabel, setRelationLabel] = useState('包含分支');
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
  const lastClickedRef = useRef<number | null>(null);
  const openSyncRef = useRef(false);

  if (open && !openSyncRef.current) {
    openSyncRef.current = true;
    setSelectedSet(new Set());
    lastClickedRef.current = null;
  } else if (!open && openSyncRef.current) {
    openSyncRef.current = false;
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntities
      .filter((e) => e.id !== currentEntity.id)
      .filter((e) => {
        if (kindFilter !== 'all' && e.kind !== kindFilter) return false;
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.summary.toLowerCase().includes(q) ||
          e.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
  }, [allEntities, currentEntity.id, kindFilter, query]);

  const handleRowClick = (entityId: string, idx: number, shiftKey: boolean) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      const targetChecked = !prev.has(entityId);
      if (shiftKey && lastClickedRef.current !== null) {
        const start = Math.min(lastClickedRef.current, idx);
        const end = Math.max(lastClickedRef.current, idx);
        for (let i = start; i <= end; i += 1) {
          const item = filtered[i];
          if (!item) continue;
          if (targetChecked) next.add(item.id);
          else next.delete(item.id);
        }
      } else if (targetChecked) {
        next.add(entityId);
      } else {
        next.delete(entityId);
      }
      return next;
    });
    lastClickedRef.current = idx;
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="double-link-picker-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
        >
          <motion.div
            key="double-link-picker-dialog"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 */}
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
                  <Link2 className="h-4 w-4" />
                </span>
                <div>
                  <h3
                    className="font-serif-literary m-0 text-[16px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    建立设定双链 · {currentEntity.name}
                  </h3>
                  <p
                    className="m-0 text-[11.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    选择方向与关系名后批量勾选目标设定（支持 Shift 区间复选，自动同步至白板）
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

            {/* 方向与关系标签区 */}
            <div
              className="flex shrink-0 flex-col gap-2.5 px-5 py-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDirection('out')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium"
                  style={{
                    backgroundColor:
                      direction === 'out'
                        ? 'var(--text-primary)'
                        : 'var(--bg-surface)',
                    color:
                      direction === 'out'
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <ArrowRight className="h-3 w-3" />
                  {currentEntity.name} → 目标
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('in')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium"
                  style={{
                    backgroundColor:
                      direction === 'in'
                        ? 'var(--text-primary)'
                        : 'var(--bg-surface)',
                    color:
                      direction === 'in'
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <ArrowLeft className="h-3 w-3" />
                  目标 → {currentEntity.name}
                </button>

                <input
                  type="text"
                  value={relationLabel}
                  onChange={(e) => setRelationLabel(e.target.value)}
                  placeholder="关系名称（如：包含分支）"
                  className="min-w-[140px] flex-1 rounded-xl px-3 py-1 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {RELATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRelationLabel(preset)}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px]"
                    style={{
                      backgroundColor:
                        relationLabel === preset
                          ? 'var(--color-lore-bg)'
                          : 'var(--bg-surface)',
                      color:
                        relationLabel === preset
                          ? 'var(--color-lore)'
                          : 'var(--text-muted)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
                    placeholder="搜索要关联的角色、地点或子设定…"
                    className="w-full bg-transparent text-[12.5px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'character', label: '角色' },
                    { id: 'location', label: '地点' },
                    { id: 'lore', label: '设定' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setKindFilter(tab.id)}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        kindFilter === tab.id
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                      color:
                        kindFilter === tab.id
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 复选列表 */}
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3.5 select-none">
              {filtered.map((ent, idx) => {
                const st = KIND_STYLE[ent.kind];
                const Icon = st.Icon;
                const checked = selectedSet.has(ent.id);
                const alreadyLinked = existingPeerIds.has(ent.id);
                return (
                  <div
                    key={ent.id}
                    role="checkbox"
                    aria-checked={checked}
                    tabIndex={0}
                    onClick={(e) => handleRowClick(ent.id, idx, e.shiftKey)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        handleRowClick(ent.id, idx, e.shiftKey);
                      }
                    }}
                    className="flex cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2 transition-colors"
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
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: st.bg, color: st.color }}
                    >
                      <Icon className="h-3 w-3" />
                    </span>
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
                          {st.label}
                        </span>
                        {alreadyLinked ? (
                          <span
                            className="rounded-full px-1.5 py-0.2 text-[10px]"
                            style={{
                              backgroundColor: 'var(--color-lore-bg)',
                              color: 'var(--color-lore)',
                            }}
                          >
                            已有关联
                          </span>
                        ) : null}
                      </div>
                      <div
                        className="truncate text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {ent.summary || ent.detailsMd || '世界观设定'}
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
                  暂无可关联的其他设定词条
                </div>
              ) : null}
            </div>

            {/* 底栏 */}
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
                  {selectedSet.size}
                </strong>{' '}
                项，将以「{relationLabel.trim() || '关联'}」建立双链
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
                  disabled={selectedSet.size === 0}
                  onClick={() => {
                    onApply({
                      targetIds: Array.from(selectedSet),
                      direction,
                      relationLabel: relationLabel.trim() || '关联',
                    });
                    onClose();
                  }}
                  className="cursor-pointer rounded-full px-4 py-1.5 text-[12px] font-medium disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  建立 {selectedSet.size} 条双链
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
