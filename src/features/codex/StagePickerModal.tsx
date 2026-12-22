import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Flag,
  Layers,
  Plus,
  Search,
  Sparkles,
  Unlink,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import type { StoryStage } from '@/stores/boardStageStore';

interface StagePickerModalBaseProps {
  open: boolean;
  stages: StoryStage[];
  stageMemberCounts: Map<string, number>;
  unassignedCount?: number;
  onAddStage: (name: string) => StoryStage | null;
  onClose: () => void;
}

interface StageFilterPickerProps extends StagePickerModalBaseProps {
  mode: 'filter';
  selectedFilter: 'all' | 'unassigned' | string;
  onSelectFilter: (next: 'all' | 'unassigned' | string) => void;
}

interface StageAssignPickerProps extends StagePickerModalBaseProps {
  mode: 'assign';
  targetTitle: string;
  selectedStageIds: string[];
  onToggleStage: (stageId: string) => void;
  onClearAll?: () => void;
}

type StagePickerModalProps = StageFilterPickerProps | StageAssignPickerProps;

export function StagePickerModal(props: StagePickerModalProps) {
  const { open, stages, stageMemberCounts, onAddStage, onClose } = props;
  const [query, setQuery] = useState('');
  const [newStageName, setNewStageName] = useState('');

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setNewStageName('');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredStages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stages;
    return stages.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        (st.summary ?? '').toLowerCase().includes(q),
    );
  }, [stages, query]);

  const handleCreateStage = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newStageName.trim();
    if (!trimmed) return;
    const created = onAddStage(trimmed);
    setNewStageName('');
    if (created) {
      if (props.mode === 'filter') {
        props.onSelectFilter(created.id);
        onClose();
      } else {
        props.onToggleStage(created.id);
      }
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="inkisle-stage-picker-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={
              props.mode === 'filter' ? '按阶段筛选档案' : '选择所属剧情阶段'
            }
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[84vh] w-full max-w-[580px] flex-col overflow-hidden rounded-[22px]"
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
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--color-stage-bg)',
                      color: 'var(--color-stage)',
                    }}
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </span>
                  <h3
                    className="font-serif-literary m-0 text-[18px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {props.mode === 'filter'
                      ? '选择筛选阶段'
                      : `选择所属阶段 · ${props.targetTitle}`}
                  </h3>
                </div>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {props.mode === 'filter'
                    ? '支持快速检索全部剧情阶段，仅聚焦展示该阶段收录的档案'
                    : '可多选归属多个剧情阶段，与阶段整理台、关系白板实时同步'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭弹窗"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 搜索与新建阶段 */}
            <div className="flex flex-col gap-2.5 px-6 pt-4 pb-3">
              <div
                className="flex items-center gap-2 rounded-full px-3.5 py-2"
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
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索阶段名称或剧情摘要…"
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="cursor-pointer opacity-60 hover:opacity-100"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {/* 筛选模式下的快捷总览选项 */}
              {props.mode === 'filter' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      props.onSelectFilter('all');
                      onClose();
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-[12px] px-3.5 py-2 text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor:
                        props.selectedFilter === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--bg-base)',
                      color:
                        props.selectedFilter === 'all'
                          ? 'var(--bg-surface)'
                          : 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5" />
                      全部阶段
                    </span>
                    {props.selectedFilter === 'all' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      props.onSelectFilter('unassigned');
                      onClose();
                    }}
                    className="flex cursor-pointer items-center justify-between rounded-[12px] px-3.5 py-2 text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor:
                        props.selectedFilter === 'unassigned'
                          ? 'var(--text-primary)'
                          : 'var(--bg-base)',
                      color:
                        props.selectedFilter === 'unassigned'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Unlink className="h-3.5 w-3.5" />
                      未归属阶段
                    </span>
                    <span className="text-[11px] opacity-80 tabular-nums">
                      {props.unassignedCount ?? 0}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>

            {/* 阶段卡片网格 */}
            <div className="flex-1 overflow-y-auto px-6 pb-4">
              {filteredStages.length === 0 ? (
                <div
                  className="rounded-[16px] px-4 py-10 text-center text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px dashed var(--border-strong)',
                    color: 'var(--text-muted)',
                  }}
                >
                  未找到匹配的阶段，可在下方直接新建阶段
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredStages.map((stage, idx) => {
                    const memberCount = stageMemberCounts.get(stage.id) ?? 0;
                    const isSelected =
                      props.mode === 'filter'
                        ? props.selectedFilter === stage.id
                        : props.selectedStageIds.includes(stage.id);

                    return (
                      <motion.button
                        key={stage.id}
                        type="button"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => {
                          if (props.mode === 'filter') {
                            props.onSelectFilter(stage.id);
                            onClose();
                          } else {
                            props.onToggleStage(stage.id);
                          }
                        }}
                        className="flex cursor-pointer flex-col items-start gap-1.5 rounded-[12px] p-3 text-left transition-colors"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--color-stage-bg)'
                            : 'var(--bg-base)',
                          border: `1.5px solid ${
                            isSelected
                              ? 'var(--color-stage)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className="font-serif-literary truncate text-[14px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {stage.name}
                          </span>
                          {isSelected ? (
                            <span
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: 'var(--color-stage)',
                                color: 'var(--bg-surface)',
                              }}
                            >
                              <Check className="h-3 w-3" />
                            </span>
                          ) : (
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[11px] tabular-nums"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              #{idx + 1} · {memberCount}项
                            </span>
                          )}
                        </div>
                        <p
                          className="m-0 line-clamp-2 text-[11px] leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {stage.summary || '暂无阶段剧情摘要'}
                        </p>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 底栏：快速新建阶段 + 完成 */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <form
                onSubmit={handleCreateStage}
                className="flex min-w-[220px] flex-1 items-center gap-1.5"
              >
                <input
                  type="text"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="快速新建阶段（如：阶段四 · 终局）"
                  className="min-w-0 flex-1 rounded-full px-3 py-1.5 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!newStageName.trim()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建
                </button>
              </form>

              <div className="flex items-center gap-2">
                {props.mode === 'assign' &&
                props.selectedStageIds.length > 0 &&
                props.onClearAll ? (
                  <button
                    type="button"
                    onClick={props.onClearAll}
                    className="cursor-pointer rounded-full px-3 py-1.5 text-[12px]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    清空
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  <Sparkles className="h-3 w-3" />
                  完成
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
