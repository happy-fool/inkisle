import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BookMarked,
  FileText,
  Flag,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { InkEmptyIllustration } from '@/app/InkEmptyIllustration';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';
import type { TrashItem, TrashItemKind } from '@/types/schema';

interface TrashModalProps {
  open: boolean;
  onClose: () => void;
}

type TrashFilter = 'all' | TrashItemKind;

const KIND_META: Record<
  TrashItemKind,
  { label: string; color: string; bg: string; icon: React.ReactNode }
> = {
  chapter: {
    label: '章节',
    color: 'var(--text-primary)',
    bg: 'var(--bg-subtle)',
    icon: <FileText className="h-3.5 w-3.5" />,
  },
  foreshadowing: {
    label: '伏笔',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
    icon: <Sparkles className="h-3.5 w-3.5" />,
  },
  entity: {
    label: '角色与设定',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    icon: <Users className="h-3.5 w-3.5" />,
  },
  map_pin: {
    label: '地图图钉',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    icon: <MapPin className="h-3.5 w-3.5" />,
  },
  book: {
    label: '书籍',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    icon: <BookMarked className="h-3.5 w-3.5" />,
  },
  stage: {
    label: '阶段',
    color: 'var(--color-stage)',
    bg: 'var(--color-stage-bg)',
    icon: <Flag className="h-3.5 w-3.5" />,
  },
};

function formatDeletedAt(ts: number): string {
  const diffMs = Math.max(0, Date.now() - ts);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return '刚刚删除';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd} ${hh}:${mi}`;
}

export function TrashModal({ open, onClose }: TrashModalProps) {
  const trashItems = useBookStore((state) => state.trashItems);
  const refreshTrash = useBookStore((state) => state.refreshTrash);
  const restoreTrashItem = useBookStore((state) => state.restoreTrashItem);
  const purgeTrashItem = useBookStore((state) => state.purgeTrashItem);
  const emptyTrash = useBookStore((state) => state.emptyTrash);
  const showToast = useUiStore((state) => state.showToast);

  const [filter, setFilter] = useState<TrashFilter>('all');
  const [query, setQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmPurgeKey, setConfirmPurgeKey] = useState<string | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFilter('all');
    setQuery('');
    setConfirmPurgeKey(null);
    setConfirmEmpty(false);
    void refreshTrash();
  }, [open, refreshTrash]);

  const counts = useMemo(() => {
    const map: Record<TrashFilter, number> = {
      all: trashItems.length,
      chapter: 0,
      foreshadowing: 0,
      entity: 0,
      map_pin: 0,
      book: 0,
      stage: 0,
    };
    for (const item of trashItems) {
      map[item.kind] += 1;
    }
    return map;
  }, [trashItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trashItems.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });
  }, [trashItems, filter, query]);

  const handleRestore = async (item: TrashItem) => {
    const key = `${item.kind}:${item.id}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      await restoreTrashItem(item.kind, item.id);
      showToast(`已还原${KIND_META[item.kind].label}「${item.title}」`);
    } finally {
      setBusyKey(null);
      setConfirmPurgeKey(null);
    }
  };

  const handlePurge = async (item: TrashItem) => {
    const key = `${item.kind}:${item.id}`;
    if (confirmPurgeKey !== key) {
      setConfirmPurgeKey(key);
      return;
    }
    if (busyKey) return;
    setBusyKey(key);
    try {
      await purgeTrashItem(item.kind, item.id);
      showToast(`已彻底清理「${item.title}」`);
    } finally {
      setBusyKey(null);
      setConfirmPurgeKey(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (!confirmEmpty) {
      setConfirmEmpty(true);
      return;
    }
    if (busyKey) return;
    setBusyKey('empty');
    try {
      await emptyTrash();
      setConfirmEmpty(false);
      showToast('回收站已清空');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-trash-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="回收站与误删恢复"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 */}
            <div
              className="flex items-start justify-between gap-3 px-6 pt-5 pb-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </span>
                  <h3
                    className="font-serif-literary m-0 text-[18px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    回收站
                  </h3>
                  <span
                    className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {trashItems.length} 项
                  </span>
                </div>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  误删的章节、伏笔、设定、图钉与书籍均会暂存于此，随时一键无损还原
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭回收站"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 分类筛选与搜索 */}
            <div className="flex flex-col gap-3 px-6 pt-4 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'chapter', label: '章节' },
                      { id: 'foreshadowing', label: '伏笔' },
                      { id: 'entity', label: '角色与设定' },
                      { id: 'stage', label: '阶段' },
                      { id: 'map_pin', label: '地图图钉' },
                      { id: 'book', label: '书籍' },
                    ] as const
                  ).map((tab) => {
                    const active = filter === tab.id;
                    const count = counts[tab.id];
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilter(tab.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--text-primary)'
                            : 'var(--bg-subtle)',
                          color: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        <span>{tab.label}</span>
                        {count > 0 ? (
                          <span className="opacity-75 tabular-nums">
                            {count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="flex items-center gap-1.5 rounded-full px-3 py-1"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Search
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索已删除条目…"
                    className="w-[140px] bg-transparent text-[12px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
              </div>
            </div>

            {/* 列表主体 */}
            <div className="flex-1 overflow-y-auto px-6 pb-5">
              {filteredItems.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center rounded-[16px] px-4 py-14 text-center"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  <InkEmptyIllustration variant="trash" className="mb-2 h-16 w-20" />
                  <p
                    className="m-0 text-[14px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {trashItems.length === 0
                      ? '回收站空空如也'
                      : '当前筛选条件下暂无已删除条目'}
                  </p>
                  <p
                    className="mt-1 mb-0 text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    所有删除操作均采用软删除保护，可放心创作整理
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <AnimatePresence initial={false}>
                    {filteredItems.map((item) => {
                      const key = `${item.kind}:${item.id}`;
                      const meta = KIND_META[item.kind];
                      const isConfirming = confirmPurgeKey === key;
                      const isBusy = busyKey === key;

                      return (
                        <motion.div
                          key={key}
                          layout
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: -16 }}
                          transition={{ duration: 0.2 }}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] px-4 py-3"
                          style={{
                            backgroundColor: 'var(--bg-base)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: meta.bg,
                                  color: meta.color,
                                }}
                              >
                                {meta.icon}
                                {meta.label}
                              </span>
                              <span
                                className="font-serif-literary truncate text-[14px] font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {item.title || '未命名条目'}
                              </span>
                            </div>
                            <div
                              className="mt-1 flex flex-wrap items-center gap-2 text-[12px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {item.subtitle ? (
                                <span className="truncate max-w-[320px]">
                                  {item.subtitle}
                                </span>
                              ) : null}
                              {item.subtitle ? <span>·</span> : null}
                              <span>{formatDeletedAt(item.deletedAt)}</span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRestore(item)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-85 disabled:opacity-45"
                              style={{
                                backgroundColor: 'var(--color-loc-bg)',
                                color: 'var(--color-loc)',
                              }}
                            >
                              <RotateCcw className="h-3 w-3" />
                              还原
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePurge(item)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-45"
                              style={{
                                backgroundColor: isConfirming
                                  ? 'var(--danger-color)'
                                  : 'var(--danger-bg)',
                                color: isConfirming
                                  ? 'var(--bg-surface)'
                                  : 'var(--danger-color)',
                              }}
                            >
                              <Trash2 className="h-3 w-3" />
                              {isConfirming ? '确认清除' : '彻底删除'}
                            </button>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* 底栏 */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="inline-flex items-center gap-1.5 text-[12px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                彻底删除后将无法恢复，请谨慎操作
              </span>

              <div className="flex items-center gap-2">
                {trashItems.length > 0 ? (
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleEmptyTrash()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-45"
                    style={{
                      backgroundColor: confirmEmpty
                        ? 'var(--danger-color)'
                        : 'var(--danger-bg)',
                      color: confirmEmpty
                        ? 'var(--bg-surface)'
                        : 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {confirmEmpty ? '再次点击确认清空' : '清空回收站'}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  className="cursor-pointer rounded-full px-4 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  关闭
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
