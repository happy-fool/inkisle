import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  Filter,
  Globe2,
  Layers,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import type { StoryStage } from '@/stores/boardStageStore';
import type { Chapter } from '@/types/schema';

export type BoardFilterId =
  | 'all'
  | 'character'
  | 'location'
  | 'lore'
  | 'foreshadowing'
  | 'unresolved_chain';

interface FilterCategoryCounts {
  all: number;
  character: number;
  location: number;
  lore: number;
  foreshadowing: number;
  unresolved_chain: number;
}

interface WhiteboardFilterModalProps {
  open: boolean;
  filter: BoardFilterId;
  scopeKey: string;
  counts: FilterCategoryCounts;
  volumeNames: string[];
  chapters: Chapter[];
  stages: StoryStage[];
  nodeStageMap: Record<string, string[]>;
  onSelectFilter: (next: BoardFilterId) => void;
  onSelectScope: (nextScope: string) => void;
  onAddStage: (name: string) => void;
  onRemoveStage: (stageId: string) => void;
  onResetAll: () => void;
  onClose: () => void;
}

const CATEGORY_CARDS: ReadonlyArray<{
  id: BoardFilterId;
  label: string;
  desc: string;
  color: string;
  bg: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'all',
    label: '全部元素',
    desc: '展示当前范围内所有卡片',
    color: 'var(--text-primary)',
    bg: 'var(--bg-subtle)',
    icon: <Layers className="h-3.5 w-3.5" />,
  },
  {
    id: 'character',
    label: '角色',
    desc: '仅显示人物与关系',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    icon: <Users className="h-3.5 w-3.5" />,
  },
  {
    id: 'location',
    label: '地点',
    desc: '仅显示场景与地理坐标',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    icon: <MapPin className="h-3.5 w-3.5" />,
  },
  {
    id: 'lore',
    label: '设定',
    desc: '仅显示世界观与器物规则',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    icon: <BookOpen className="h-3.5 w-3.5" />,
  },
  {
    id: 'foreshadowing',
    label: '伏笔',
    desc: '聚焦所有已埋设线索',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
    icon: <Sparkles className="h-3.5 w-3.5" />,
  },
  {
    id: 'unresolved_chain',
    label: '未回收伏笔链',
    desc: '未回收伏笔及其关联网络',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
    icon: <Sparkles className="h-3.5 w-3.5" />,
  },
];

export function WhiteboardFilterModal({
  open,
  filter,
  scopeKey,
  counts,
  volumeNames,
  chapters,
  stages,
  nodeStageMap,
  onSelectFilter,
  onSelectScope,
  onAddStage,
  onRemoveStage,
  onResetAll,
  onClose,
}: WhiteboardFilterModalProps) {
  const [chapterQuery, setChapterQuery] = useState('');
  const [newStageName, setNewStageName] = useState('');

  useEffect(() => {
    if (!open) return;
    setChapterQuery('');
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredChapters = useMemo(() => {
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        ch.volumeName.toLowerCase().includes(q),
    );
  }, [chapters, chapterQuery]);

  const stageNodeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const stageIds of Object.values(nodeStageMap)) {
      for (const sid of stageIds) {
        map.set(sid, (map.get(sid) ?? 0) + 1);
      }
    }
    return map;
  }, [nodeStageMap]);

  const handleCreateStage = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newStageName.trim();
    if (!trimmed) return;
    onAddStage(trimmed);
    setNewStageName('');
  };

  const hasActiveFilter = filter !== 'all' || scopeKey !== 'all';

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="whiteboard-filter-overlay"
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
            aria-label="白板筛选与剧情分区"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[22px]"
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
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--color-lore-bg)',
                      color: 'var(--color-lore)',
                    }}
                  >
                    <Filter className="h-3.5 w-3.5" />
                  </span>
                  <h3
                    className="font-serif-literary m-0 text-[18px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    白板视野与筛选
                  </h3>
                </div>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  组合「元素分类」与「大纲范围 / 独立剧情阶段」，收窄画布专注梳理局部关系网
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭筛选弹窗"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 滚动主体 */}
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
              {/* 一、元素分类与伏笔链 */}
              <section>
                <div
                  className="mb-2.5 flex items-center justify-between text-[12px] font-medium tracking-[0.04em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>元素分类与伏笔链</span>
                  <span>可与下方范围叠加</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {CATEGORY_CARDS.map((card) => {
                    const active = filter === card.id;
                    const count = counts[card.id];
                    return (
                      <motion.button
                        key={card.id}
                        type="button"
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => onSelectFilter(card.id)}
                        className="flex cursor-pointer flex-col items-start gap-1.5 rounded-[16px] p-3 text-left transition-colors"
                        style={{
                          backgroundColor: active
                            ? card.bg
                            : 'var(--bg-base)',
                          border: `1.5px solid ${
                            active
                              ? card.id === 'all'
                                ? 'var(--text-primary)'
                                : card.color
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-1.5">
                          <span
                            className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                            style={{
                              color: active
                                ? card.color
                                : 'var(--text-primary)',
                            }}
                          >
                            {card.icon}
                            {card.label}
                          </span>
                          <span
                            className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              color: active
                                ? card.color
                                : 'var(--text-muted)',
                            }}
                          >
                            {count}
                          </span>
                        </div>
                        <span
                          className="text-[11px] leading-snug"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {card.desc}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </section>

              {/* 二、大纲范围联动（全书 / 分卷 / 章节） */}
              <section>
                <div
                  className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] font-medium tracking-[0.04em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span>按大纲范围联动</span>
                  <div
                    className="flex items-center gap-1.5 rounded-full px-2.5 py-1"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Search className="h-3 w-3" />
                    <input
                      type="text"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder="筛选章节…"
                      className="w-[120px] bg-transparent text-[11px] outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>

                {/* 全书总览 + 分卷 */}
                <div className="mb-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectScope('all')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor:
                        scopeKey === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--bg-base)',
                      color:
                        scopeKey === 'all'
                          ? 'var(--bg-surface)'
                          : 'var(--text-primary)',
                      border: `1px solid ${
                        scopeKey === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <Globe2 className="h-3.5 w-3.5" />
                    全书白板总览
                    {scopeKey === 'all' ? (
                      <Check className="h-3 w-3" />
                    ) : null}
                  </button>

                  {volumeNames.map((vol) => {
                    const key = `vol:${vol}`;
                    const active = scopeKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => onSelectScope(key)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--color-char-bg)'
                            : 'var(--bg-base)',
                          color: active
                            ? 'var(--color-char)'
                            : 'var(--text-secondary)',
                          border: `1px solid ${
                            active
                              ? 'var(--color-char)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <span>分卷：{vol}</span>
                        {active ? <Check className="h-3 w-3" /> : null}
                      </button>
                    );
                  })}
                </div>

                {/* 章节网格 */}
                <div
                  className="max-h-[164px] overflow-y-auto rounded-[16px] p-2.5"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {filteredChapters.length === 0 ? (
                    <div
                      className="py-5 text-center text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      未找到匹配章节
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {filteredChapters.map((ch) => {
                        const key = `ch:${ch.id}`;
                        const active = scopeKey === key;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => onSelectScope(key)}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-[12px] transition-colors"
                            style={{
                              backgroundColor: active
                                ? 'var(--bg-surface)'
                                : 'transparent',
                              border: `1px solid ${
                                active
                                  ? 'var(--text-primary)'
                                  : 'transparent'
                              }`,
                              color: active
                                ? 'var(--text-primary)'
                                : 'var(--text-secondary)',
                            }}
                          >
                            <span className="truncate font-medium">
                              {ch.title}
                            </span>
                            {active ? (
                              <Check
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: 'var(--color-loc)' }}
                              />
                            ) : (
                              <span
                                className="shrink-0 text-[11px] tabular-nums"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {ch.wordCount}字
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* 三、自定义独立剧情阶段 */}
              <section>
                <div
                  className="mb-2.5 flex items-center justify-between text-[12px] font-medium tracking-[0.04em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="inline-flex items-center gap-1">
                    <Tag className="h-3 w-3" />
                    独立剧情阶段（点击画布节点后可归属阶段）
                  </span>
                </div>

                <div className="mb-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {stages.map((st) => {
                    const key = `stage:${st.id}`;
                    const active = scopeKey === key;
                    const count = stageNodeCounts.get(st.id) ?? 0;
                    return (
                      <div
                        key={st.id}
                        className="group flex items-center justify-between gap-1.5 rounded-[12px] px-3 py-2 transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--color-lore-bg)'
                            : 'var(--bg-base)',
                          border: `1.5px solid ${
                            active
                              ? 'var(--color-lore)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectScope(key)}
                          className="flex min-w-0 flex-1 cursor-pointer flex-col items-start text-left"
                        >
                          <span
                            className="w-full truncate text-[12px] font-semibold"
                            style={{
                              color: active
                                ? 'var(--color-lore)'
                                : 'var(--text-primary)',
                            }}
                          >
                            {st.name}
                          </span>
                          <span
                            className="text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {count} 张关联卡片
                          </span>
                        </button>
                        {stages.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => onRemoveStage(st.id)}
                            title="删除该阶段"
                            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-45 transition-opacity hover:opacity-100"
                            style={{ color: 'var(--danger-color)' }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleCreateStage}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newStageName}
                    onChange={(e) => setNewStageName(e.target.value)}
                    placeholder="新增独立剧情阶段（如：阶段四 · 终局反转）"
                    className="min-w-0 flex-1 rounded-full px-3.5 py-1.5 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!newStageName.trim()}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增阶段
                  </button>
                </form>
              </section>
            </div>

            {/* 底栏 */}
            <div
              className="flex items-center justify-between gap-2 px-6 py-3.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                disabled={!hasActiveFilter}
                onClick={onResetAll}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置为全书总览
              </button>

              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full px-5 py-1.5 text-[13px] font-medium"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                }}
              >
                应用并查看画布
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
