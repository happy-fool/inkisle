import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  FolderPlus,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  BoardSidebarPanel,
  CodexSidebarPanel,
  MapSidebarPanel,
} from '@/features/editor/SidebarModePanels';
import { useBookStore } from '@/stores/bookStore';
import {
  composeVolumeHierarchy,
  DEFAULT_HIERARCHY_CONFIG,
  formatLevelTag,
  parseVolumeHierarchy,
  sortChaptersByHierarchyMode,
  useHierarchyStore,
} from '@/stores/hierarchyStore';
import { useUiStore } from '@/stores/uiStore';
import type { Chapter } from '@/types/schema';

interface ChapterSidebarProps {
  onBeforeSwitchChapter: () => Promise<boolean>;
}

interface Level2Branch {
  key: string;
  l1: string;
  l2: string;
  fullVolumeName: string;
  chapters: Chapter[];
}

interface Level1Branch {
  l1: string;
  l2Branches: Level2Branch[];
  directChapters: Chapter[];
}

export function ChapterSidebar({ onBeforeSwitchChapter }: ChapterSidebarProps) {
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const trashItems = useBookStore((state) => state.trashItems);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const createChapter = useBookStore((state) => state.createChapter);
  const renameVolume = useBookStore((state) => state.renameVolume);
  const updateChapterLocal = useBookStore((state) => state.updateChapterLocal);
  const persistChapter = useBookStore((state) => state.persistChapter);
  const deleteChapter = useBookStore((state) => state.deleteChapter);

  const configsByBookId = useHierarchyStore((state) => state.configsByBookId);
  const config =
    (book ? configsByBookId[book.id] : undefined) ?? DEFAULT_HIERARCHY_CONFIG;

  const activeMode = useUiStore((state) => state.activeMode);
  const leftSidebarOpen = useUiStore((state) => state.leftSidebarOpen);
  const toggleLeftSidebar = useUiStore((state) => state.toggleLeftSidebar);
  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const setTrashModalOpen = useUiStore((state) => state.setTrashModalOpen);
  const triggerTrashFly = useUiStore((state) => state.triggerTrashFly);
  const showToast = useUiStore((state) => state.showToast);

  const [collapsedNodes, setCollapsedNodes] = useState<Record<string, boolean>>(
    {},
  );
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [addingL1, setAddingL1] = useState(false);
  const [newL1Input, setNewL1Input] = useState('');

  const sortedChapters = useMemo(
    () => sortChaptersByHierarchyMode(chapters, config.sortMode),
    [chapters, config.sortMode],
  );

  // 构建 1 / 2 / 3 级目录树（与大纲目录结构配置完全同步）
  const tree: Level1Branch[] = useMemo(() => {
    const l1List: Level1Branch[] = [];
    const l1Map = new Map<string, Level1Branch>();

    for (const ch of sortedChapters) {
      const parsed = parseVolumeHierarchy(ch.volumeName, config);
      let l1Node = l1Map.get(parsed.l1);
      if (!l1Node) {
        l1Node = { l1: parsed.l1, l2Branches: [], directChapters: [] };
        l1Map.set(parsed.l1, l1Node);
        l1List.push(l1Node);
      }

      if (config.depth === 3) {
        const l2Key = `${parsed.l1}::${parsed.l2}`;
        let l2Node = l1Node.l2Branches.find((b) => b.key === l2Key);
        if (!l2Node) {
          l2Node = {
            key: l2Key,
            l1: parsed.l1,
            l2: parsed.l2,
            fullVolumeName: composeVolumeHierarchy(3, parsed.l1, parsed.l2),
            chapters: [],
          };
          l1Node.l2Branches.push(l2Node);
        }
        l2Node.chapters.push(ch);
      } else {
        l1Node.directChapters.push(ch);
      }
    }

    return l1List;
  }, [sortedChapters, config]);

  const totalWords = chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  const leafLevelName =
    config.levelNames[config.depth - 1] ?? config.levelNames[1];
  const l1LevelName = config.levelNames[0];
  const l2LevelName = config.levelNames[1];

  const handleSelect = async (chapterId: string) => {
    if (chapterId === activeChapterId) return;
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    if (window.innerWidth < 768) {
      toggleLeftSidebar(false);
    }
  };

  const handleCreateChapterIn = async (volumePath?: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    const created = await createChapter(volumePath);
    if (created) {
      showToast(`已新建${leafLevelName}「${created.title}」`);
    }
  };

  const handleCreateNewL1 = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newL1Input.trim();
    if (!trimmed) return;
    setAddingL1(false);
    setNewL1Input('');
    const targetPath =
      config.depth === 3
        ? composeVolumeHierarchy(3, trimmed, `第一${l2LevelName}`)
        : trimmed;
    await handleCreateChapterIn(targetPath);
  };

  const handleRenameL1 = async (oldL1: string) => {
    const nextL1 = renameInput.trim();
    setEditingGroupKey(null);
    if (!nextL1 || nextL1 === oldL1) return;

    if (config.depth === 2) {
      await renameVolume(oldL1, nextL1);
    } else {
      const affected = chapters.filter(
        (ch) => parseVolumeHierarchy(ch.volumeName, config).l1 === oldL1,
      );
      for (const ch of affected) {
        const parsed = parseVolumeHierarchy(ch.volumeName, config);
        const nextVol = composeVolumeHierarchy(3, nextL1, parsed.l2);
        updateChapterLocal(ch.id, { volumeName: nextVol });
        await persistChapter(ch.id);
      }
    }
    showToast(`${l1LevelName}已重命名为「${nextL1}」`);
  };

  const handleRenameL2 = async (branch: Level2Branch) => {
    const nextL2 = renameInput.trim();
    setEditingGroupKey(null);
    if (!nextL2 || nextL2 === branch.l2) return;

    const nextVol = composeVolumeHierarchy(3, branch.l1, nextL2);
    for (const ch of branch.chapters) {
      updateChapterLocal(ch.id, { volumeName: nextVol });
      await persistChapter(ch.id);
    }
    showToast(`${l2LevelName}已重命名为「${nextL2}」`);
  };

  const handleDelete = async (
    event: React.MouseEvent,
    chapterId: string,
    title: string,
  ) => {
    event.stopPropagation();
    if (chapters.length <= 1) {
      showToast(`至少保留一个${leafLevelName}`);
      return;
    }
    triggerTrashFly({ x: event.clientX, y: event.clientY }, title);
    await deleteChapter(chapterId);
    showToast(`已移入回收站「${title}」，可随时还原`);
  };

  const renderLeafItem = (chapter: Chapter, indexInGroup: number) => {
    const isActive = chapter.id === activeChapterId;
    const unresolvedCount = foreshadowings.filter(
      (f) => f.plantedChapterId === chapter.id && f.status !== 'resolved',
    ).length;
    const autoBadge =
      config.numberingStyle !== 'none'
        ? formatLevelTag(indexInGroup, leafLevelName, config.numberingStyle)
        : null;

    return (
      <motion.div
        key={chapter.id}
        layout
        transition={{ type: 'spring', stiffness: 440, damping: 32 }}
        onClick={() => void handleSelect(chapter.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            void handleSelect(chapter.id);
          }
        }}
        className="group relative flex w-full cursor-pointer flex-col gap-1 rounded-[10px] px-3 py-2 text-left transition-colors"
        style={{
          backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
          boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
        }}
      >
        {isActive ? (
          <motion.span
            layoutId="inkisle-active-chapter-bar"
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full"
            style={{ backgroundColor: 'var(--color-accent)' }}
          />
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <span
            className="truncate pr-4 text-[13px] font-medium"
            style={{
              color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {chapter.title || `未命名${leafLevelName}`}
          </span>
          {chapters.length > 1 ? (
            <button
              type="button"
              onClick={(e) => void handleDelete(e, chapter.id, chapter.title)}
              title={`删除${leafLevelName}`}
              className="absolute top-2 right-2 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
              style={{
                color: 'var(--text-muted)',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <div
          className="flex items-center justify-between text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="flex items-center gap-1.5 tabular-nums">
            {autoBadge ? (
              <span className="opacity-70">{autoBadge}</span>
            ) : null}
            <span>{chapter.wordCount} 字</span>
          </span>
          {unresolvedCount > 0 ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[11px]"
              style={{
                backgroundColor: 'var(--color-fs-bg)',
                color: 'var(--color-fs)',
              }}
              title={`有 ${unresolvedCount} 条待回收伏笔`}
            >
              ✦ {unresolvedCount}
            </span>
          ) : null}
        </div>
      </motion.div>
    );
  };

  const hierarchyBadge = config.levelNames.slice(0, config.depth).join(' / ');

  return (
    <>
      <AnimatePresence>
        {leftSidebarOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => toggleLeftSidebar(false)}
            className="fixed inset-0 z-20 backdrop-blur-[2px] md:hidden"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {leftSidebarOpen ? (
          <motion.aside
            key="inkisle-left-sidebar"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-[54px] bottom-[58px] left-0 z-20 flex w-[262px] shrink-0 flex-col overflow-hidden md:static md:top-auto md:bottom-auto"
            style={{
              backgroundColor: 'var(--bg-base)',
              borderRight: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {activeMode === 'codex' ? (
              <CodexSidebarPanel />
            ) : activeMode === 'board' ? (
              <BoardSidebarPanel />
            ) : activeMode === 'map' ? (
              <MapSidebarPanel />
            ) : (
              <>
            {/* 顶栏 */}
            <div className="flex w-[262px] shrink-0 items-center justify-between gap-1.5 px-3.5 pt-3.5 pb-2">
              <button
                type="button"
                onClick={() => setActiveMode('outline')}
                title="点击前往大纲自定义目录层级、名称与排序"
                className="inline-flex min-w-0 cursor-pointer items-center gap-1 text-[11px] font-semibold tracking-[0.04em] transition-opacity hover:opacity-80"
                style={{ color: 'var(--text-muted)' }}
              >
                <SlidersHorizontal className="h-3 w-3 shrink-0" />
                <span className="truncate">{hierarchyBadge}</span>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {config.depth > 1 ? (
                  <button
                    type="button"
                    onClick={() => setAddingL1((prev) => !prev)}
                    title={`新建${l1LevelName}`}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium"
                    style={{
                      color: 'var(--text-secondary)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    <FolderPlus className="h-3 w-3" />
                    新{l1LevelName}
                  </button>
                ) : null}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => void handleCreateChapterIn()}
                  className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium"
                  style={{
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <Plus className="h-3 w-3" strokeWidth={2.2} />
                  新{leafLevelName}
                </motion.button>
              </div>
            </div>

            {/* 新建一级目录输入 */}
            <AnimatePresence initial={false}>
              {addingL1 ? (
                <motion.form
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  onSubmit={(e) => void handleCreateNewL1(e)}
                  className="flex w-[262px] items-center gap-1.5 overflow-hidden px-3 pb-2"
                >
                  <input
                    type="text"
                    autoFocus
                    value={newL1Input}
                    onChange={(e) => setNewL1Input(e.target.value)}
                    placeholder={`输入新${l1LevelName}名称…`}
                    className="min-w-0 flex-1 rounded-lg px-2.5 py-1 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Check className="h-3 w-3" />
                  </button>
                </motion.form>
              ) : null}
            </AnimatePresence>

            {/* 1 / 2 / 3 级联动目录树 */}
            <div className="flex w-[262px] flex-1 flex-col gap-2 overflow-y-auto px-2.5 pt-1 pb-3">
              {config.depth === 1 ? (
                <div className="flex flex-col gap-1">
                  {sortedChapters.map((ch, idx) => renderLeafItem(ch, idx))}
                </div>
              ) : (
                tree.map((l1Node, l1Idx) => {
                  const l1Key = `l1:${l1Node.l1}`;
                  const l1Collapsed = collapsedNodes[l1Key] ?? false;
                  const l1Renaming = editingGroupKey === l1Key;

                  return (
                    <div key={l1Key} className="flex flex-col gap-1">
                      <div className="group/l1 flex items-center justify-between gap-1 px-1.5 py-0.5">
                        {l1Renaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleRenameL1(l1Node.l1);
                            }}
                            className="flex flex-1 items-center"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameInput}
                              onChange={(e) => setRenameInput(e.target.value)}
                              onBlur={() => void handleRenameL1(l1Node.l1)}
                              className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[11px] outline-none"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-strong)',
                                color: 'var(--text-primary)',
                              }}
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedNodes((prev) => ({
                                ...prev,
                                [l1Key]: !l1Collapsed,
                              }))
                            }
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-left text-[12px] font-semibold"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <ChevronDown
                              className="h-3 w-3 shrink-0 transition-transform duration-200"
                              style={{
                                transform: l1Collapsed
                                  ? 'rotate(-90deg)'
                                  : 'rotate(0deg)',
                              }}
                            />
                            <span
                              className="shrink-0 rounded px-1 text-[11px]"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {formatLevelTag(
                                l1Idx,
                                l1LevelName,
                                config.numberingStyle,
                              )}
                            </span>
                            <span className="truncate">{l1Node.l1}</span>
                          </button>
                        )}

                        {!l1Renaming ? (
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/l1:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGroupKey(l1Key);
                                setRenameInput(l1Node.l1);
                              }}
                              title={`重命名${l1LevelName}`}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Pencil className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCreateChapterIn(
                                  config.depth === 3
                                    ? composeVolumeHierarchy(
                                        3,
                                        l1Node.l1,
                                        `第${l1Node.l2Branches.length + 1}${l2LevelName}`,
                                      )
                                    : l1Node.l1,
                                )
                              }
                              title={`在「${l1Node.l1}」下新建`}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {!l1Collapsed ? (
                        config.depth === 2 ? (
                          <div className="flex flex-col gap-1 pl-1.5">
                            {l1Node.directChapters.map((ch, idx) =>
                              renderLeafItem(ch, idx),
                            )}
                          </div>
                        ) : (
                          <div
                            className="ml-2.5 flex flex-col gap-1.5 pl-2"
                            style={{
                              borderLeft: '1px solid var(--border-subtle)',
                            }}
                          >
                            {l1Node.l2Branches.map((l2Branch, l2Idx) => {
                              const l2Key = `l2:${l2Branch.key}`;
                              const l2Collapsed = collapsedNodes[l2Key] ?? false;
                              const l2Renaming = editingGroupKey === l2Key;

                              return (
                                <div
                                  key={l2Key}
                                  className="flex flex-col gap-0.5"
                                >
                                  <div className="group/l2 flex items-center justify-between gap-1 px-1 py-0.5">
                                    {l2Renaming ? (
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          void handleRenameL2(l2Branch);
                                        }}
                                        className="flex flex-1 items-center"
                                      >
                                        <input
                                          type="text"
                                          autoFocus
                                          value={renameInput}
                                          onChange={(e) =>
                                            setRenameInput(e.target.value)
                                          }
                                          onBlur={() =>
                                            void handleRenameL2(l2Branch)
                                          }
                                          className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[11px] outline-none"
                                          style={{
                                            backgroundColor:
                                              'var(--bg-surface)',
                                            border:
                                              '1px solid var(--border-strong)',
                                            color: 'var(--text-primary)',
                                          }}
                                        />
                                      </form>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCollapsedNodes((prev) => ({
                                            ...prev,
                                            [l2Key]: !l2Collapsed,
                                          }))
                                        }
                                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-left text-[11px] font-medium"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        <ChevronDown
                                          className="h-2.5 w-2.5 shrink-0 transition-transform duration-200"
                                          style={{
                                            transform: l2Collapsed
                                              ? 'rotate(-90deg)'
                                              : 'rotate(0deg)',
                                          }}
                                        />
                                        <span className="shrink-0 opacity-75">
                                          {formatLevelTag(
                                            l2Idx,
                                            l2LevelName,
                                            config.numberingStyle,
                                          )}
                                        </span>
                                        <span className="truncate">
                                          {l2Branch.l2}
                                        </span>
                                      </button>
                                    )}

                                    {!l2Renaming ? (
                                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/l2:opacity-100">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingGroupKey(l2Key);
                                            setRenameInput(l2Branch.l2);
                                          }}
                                          title={`重命名${l2LevelName}`}
                                          className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          <Pencil className="h-2.5 w-2.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleCreateChapterIn(
                                              l2Branch.fullVolumeName,
                                            )
                                          }
                                          title={`在此${l2LevelName}下新增${leafLevelName}`}
                                          className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          <Plus className="h-2.5 w-2.5" />
                                        </button>
                                      </div>
                                    ) : null}
                                  </div>

                                  {!l2Collapsed ? (
                                    <div className="flex flex-col gap-0.5 pl-1">
                                      {l2Branch.chapters.map((ch, idx) =>
                                        renderLeafItem(ch, idx),
                                      )}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>

            <div
              className="flex w-[262px] shrink-0 items-center justify-between px-3.5 py-2.5 text-[12px]"
              style={{
                borderTop: '1px solid var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <div className="flex flex-col">
                <span className="text-[11px]">全书总字数</span>
                <span
                  className="font-semibold tabular-nums"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {totalWords.toLocaleString()} 字
                </span>
              </div>

              <button
                type="button"
                onClick={() => setTrashModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color:
                    trashItems.length > 0
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                }}
              >
                <Trash2 className="h-3 w-3" />
                <span>回收站</span>
                {trashItems.length > 0 ? (
                  <span
                    className="rounded-full px-1.5 py-[1px] text-[11px] font-semibold tabular-nums"
                    style={{
                      backgroundColor: 'var(--color-fs-bg)',
                      color: 'var(--color-fs)',
                    }}
                  >
                    {trashItems.length}
                  </span>
                ) : null}
              </button>
            </div>
              </>
            )}
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </>
  );
}
