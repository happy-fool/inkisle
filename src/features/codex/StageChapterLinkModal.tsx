import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, FileText, Flag, Search, X } from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import type { StoryStage } from '@/stores/boardStageStore';
import type { Chapter } from '@/types/schema';

interface StageChapterLinkModalProps {
  open: boolean;
  stage: StoryStage | null;
  chapters: Chapter[];
  selectedChapterIds: string[];
  allStageChapterIds: Record<string, string[]>;
  stages: StoryStage[];
  onApply: (nextChapterIds: string[]) => void;
  onClose: () => void;
}

export function StageChapterLinkModal({
  open,
  stage,
  chapters,
  selectedChapterIds,
  allStageChapterIds,
  stages,
  onApply,
  onClose,
}: StageChapterLinkModalProps) {
  const [query, setQuery] = useState('');
  const [volumeFilter, setVolumeFilter] = useState<string>('all');
  const [draftSet, setDraftSet] = useState<Set<string>>(
    () => new Set(selectedChapterIds),
  );
  const lastClickedIndexRef = useRef<number | null>(null);
  const syncedKeyRef = useRef<string>('');

  const syncKey = `${open ? '1' : '0'}:${stage?.id ?? ''}:${selectedChapterIds.join(',')}`;
  if (syncedKeyRef.current !== syncKey) {
    syncedKeyRef.current = syncKey;
    if (open) {
      setDraftSet(new Set(selectedChapterIds));
      lastClickedIndexRef.current = null;
    }
  }

  const volumes = useMemo(() => {
    const set = new Set<string>();
    for (const ch of chapters) {
      set.add(ch.volumeName || '正文');
    }
    return Array.from(set);
  }, [chapters]);

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chapters.filter((ch) => {
      const vol = ch.volumeName || '正文';
      if (volumeFilter !== 'all' && vol !== volumeFilter) return false;
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        vol.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q)
      );
    });
  }, [chapters, query, volumeFilter]);

  const otherStageNamesByChapter = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const st of stages) {
      if (st.id === stage?.id) continue;
      for (const cid of allStageChapterIds[st.id] ?? []) {
        const list = map.get(cid) ?? [];
        list.push(st.name);
        map.set(cid, list);
      }
    }
    return map;
  }, [stages, stage?.id, allStageChapterIds]);

  const handleRowClick = (
    chapterId: string,
    rowIndex: number,
    shiftKey: boolean,
  ) => {
    setDraftSet((prev) => {
      const next = new Set(prev);
      const targetChecked = !prev.has(chapterId);

      if (shiftKey && lastClickedIndexRef.current !== null) {
        const start = Math.min(lastClickedIndexRef.current, rowIndex);
        const end = Math.max(lastClickedIndexRef.current, rowIndex);
        for (let i = start; i <= end; i += 1) {
          const item = filteredChapters[i];
          if (!item) continue;
          if (targetChecked) {
            next.add(item.id);
          } else {
            next.delete(item.id);
          }
        }
      } else if (targetChecked) {
        next.add(chapterId);
      } else {
        next.delete(chapterId);
      }
      return next;
    });
    lastClickedIndexRef.current = rowIndex;
  };

  const handleSelectAllFiltered = () => {
    setDraftSet((prev) => {
      const next = new Set(prev);
      for (const ch of filteredChapters) {
        next.add(ch.id);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    setDraftSet(new Set());
  };

  const selectedWords = useMemo(
    () =>
      chapters.reduce(
        (sum, c) => (draftSet.has(c.id) ? sum + c.wordCount : sum),
        0,
      ),
    [chapters, draftSet],
  );

  return (
    <AnimatePresence>
      {open && stage ? (
        <motion.div
          key="stage-chapter-link-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--bg-scrim)' }}
        >
          <motion.div
            key="stage-chapter-link-dialog"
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
            {/* 顶栏 */}
            <div
              className="flex shrink-0 items-center justify-between gap-3 px-5 py-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--color-stage-bg)',
                    color: 'var(--color-stage)',
                  }}
                >
                  <Flag className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h3
                    className="font-serif-literary m-0 truncate text-[16px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    关联大纲章节 · {stage.name}
                  </h3>
                  <p
                    className="m-0 text-[11.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    支持按住 <kbd className="font-semibold">Shift</kbd> 点击连续区间批量复选
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 检索与分卷筛选栏 */}
            <div
              className="flex shrink-0 flex-col gap-2.5 px-5 py-3"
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
                    placeholder="搜索章节标题、卷名或大纲摘要…"
                    className="w-full bg-transparent text-[12.5px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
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
                  onClick={handleClearAll}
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

              {volumes.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVolumeFilter('all')}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        volumeFilter === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                      color:
                        volumeFilter === 'all'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    全部卷目
                  </button>
                  {volumes.map((vol) => (
                    <button
                      key={vol}
                      type="button"
                      onClick={() => setVolumeFilter(vol)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          volumeFilter === vol
                            ? 'var(--text-primary)'
                            : 'var(--bg-surface)',
                        color:
                          volumeFilter === vol
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {vol}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* 章节列表（支持 Shift 区间多选） */}
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3.5 select-none">
              {filteredChapters.length === 0 ? (
                <div
                  className="py-10 text-center text-[12.5px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  没有匹配的章节
                </div>
              ) : (
                filteredChapters.map((ch, idx) => {
                  const checked = draftSet.has(ch.id);
                  const otherStages = otherStageNamesByChapter.get(ch.id) ?? [];
                  return (
                    <div
                      key={ch.id}
                      role="checkbox"
                      aria-checked={checked}
                      tabIndex={0}
                      onClick={(e) => handleRowClick(ch.id, idx, e.shiftKey)}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          handleRowClick(ch.id, idx, e.shiftKey);
                        }
                      }}
                      className="flex cursor-pointer items-start gap-3 rounded-xl px-3.5 py-2.5 transition-colors"
                      style={{
                        backgroundColor: checked
                          ? 'var(--color-stage-bg)'
                          : 'var(--bg-base)',
                        border: `1px solid ${
                          checked
                            ? 'var(--color-stage)'
                            : 'var(--border-subtle)'
                        }`,
                      }}
                    >
                      <span
                        className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] transition-colors"
                        style={{
                          backgroundColor: checked
                            ? 'var(--color-stage)'
                            : 'var(--bg-surface)',
                          border: `1.5px solid ${
                            checked
                              ? 'var(--color-stage)'
                              : 'var(--border-strong)'
                          }`,
                          color: 'var(--bg-surface)',
                        }}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {ch.volumeName || '正文'}
                          </span>
                          <span
                            className="truncate text-[13px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {ch.title || '未命名章节'}
                          </span>
                          <span
                            className="ml-auto text-[11px] tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {ch.wordCount.toLocaleString()} 字
                          </span>
                        </div>
                        {ch.summary ? (
                          <p
                            className="mt-0.5 mb-0 line-clamp-1 text-[11.5px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {ch.summary}
                          </p>
                        ) : null}
                        {otherStages.length > 0 ? (
                          <div
                            className="mt-1 text-[10.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            亦归属：{otherStages.join('、')}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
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
                className="inline-flex items-center gap-1.5 text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <FileText
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--color-stage)' }}
                />
                已选{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {draftSet.size}
                </strong>{' '}
                章（共 {selectedWords.toLocaleString()} 字）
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
                  保存关联
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
