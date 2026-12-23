import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Compass,
  Folder,
  FolderInput,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  Layers,
  Lightbulb,
  ListChecks,
  Network,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useBookStore } from '@/stores/bookStore';
import {
  COLOR_TOKEN_STYLES,
  DEFAULT_CODEX_CATEGORIES,
  useCodexMetaStore,
  type CodexColorToken,
} from '@/stores/codexMetaStore';
import {
  makeInspirationScopeKey,
  useInspirationBoardStore,
} from '@/stores/inspirationBoardStore';
import {
  EMPTY_BOOK_DRAWING,
  useMapDrawingStore,
} from '@/stores/mapDrawingStore';
import {
  DEFAULT_BOARD,
  useMultiBoardStore,
  type BoardFolder,
  type WhiteboardTab,
} from '@/stores/multiBoardStore';
import {
  DEFAULT_MAP_SCENE,
  makeDrawingScopeKey,
  useMultiMapStore,
  type MapFolder,
  type MapSceneTab,
} from '@/stores/multiMapStore';
import { useUiStore } from '@/stores/uiStore';

export function BoardSidebarPanel() {
  const book = useBookStore((s) => s.book);
  const boardNodes = useBookStore((s) => s.boardNodes);
  const byBookId = useMultiBoardStore((s) => s.byBookId);
  const setActiveBoard = useMultiBoardStore((s) => s.setActiveBoard);
  const createBoard = useMultiBoardStore((s) => s.createBoard);
  const renameBoard = useMultiBoardStore((s) => s.renameBoard);
  const deleteBoard = useMultiBoardStore((s) => s.deleteBoard);
  const createFolder = useMultiBoardStore((s) => s.createFolder);
  const renameFolder = useMultiBoardStore((s) => s.renameFolder);
  const deleteFolder = useMultiBoardStore((s) => s.deleteFolder);
  const toggleFolderCollapsed = useMultiBoardStore(
    (s) => s.toggleFolderCollapsed,
  );
  const moveBoardToFolder = useMultiBoardStore((s) => s.moveBoardToFolder);
  const inspirationByScope = useInspirationBoardStore((s) => s.byScopeKey);
  const deleteInspirationScope = useInspirationBoardStore((s) => s.deleteScope);
  const requestBoardItemPicker = useUiStore((s) => s.requestBoardItemPicker);
  const showToast = useUiStore((s) => s.showToast);

  const bookId = book?.id ?? 'default';
  const boards = useMemo<WhiteboardTab[]>(
    () => byBookId[bookId]?.boards ?? [DEFAULT_BOARD],
    [byBookId, bookId],
  );
  const folders = useMemo<BoardFolder[]>(
    () => byBookId[bookId]?.folders ?? [],
    [byBookId, bookId],
  );
  const activeBoardId = byBookId[bookId]?.activeBoardId ?? 'default';

  const [creating, setCreating] = useState(false);
  const [creatingMode, setCreatingMode] = useState<'curated' | 'inspiration'>(
    'curated',
  );
  const [creatingInFolderId, setCreatingInFolderId] = useState<string | null>(
    null,
  );
  const [newName, setNewName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState('');
  const [movingBoardId, setMovingBoardId] = useState<string | null>(null);

  const handleCreate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = createBoard(
      bookId,
      trimmed,
      [],
      creatingInFolderId,
      creatingMode,
    );
    setNewName('');
    setCreating(false);
    setCreatingInFolderId(null);
    if (creatingMode === 'curated') {
      requestBoardItemPicker();
      showToast(`已新建专题白板「${created.name}」`);
    } else {
      showToast(`已新建独立灵感看板「${created.name}」（与设定集解耦）`);
    }
  };

  const handleCreateFolder = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const created = createFolder(bookId, trimmed);
    setNewFolderName('');
    setCreatingFolder(false);
    showToast(`已新建白板文件夹「${created.name}」`);
  };

  const commitRename = (boardId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      renameBoard(bookId, boardId, trimmed);
    }
    setRenamingId(null);
  };

  const commitRenameFolder = (folderId: string) => {
    const trimmed = renameFolderDraft.trim();
    if (trimmed) {
      renameFolder(bookId, folderId, trimmed);
    }
    setRenamingFolderId(null);
  };

  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const rootBoards = useMemo(
    () => boards.filter((b) => !b.folderId || !folderIds.has(b.folderId)),
    [boards, folderIds],
  );

  const renderBoardRow = (board: WhiteboardTab, nested = false) => {
    const isActive = board.id === activeBoardId;
    const isRenaming = renamingId === board.id;
    const isMoving = movingBoardId === board.id;
    const inspCardsCount =
      board.mode === 'inspiration'
        ? (inspirationByScope[makeInspirationScopeKey(bookId, board.id)]?.cards
            .length ?? 0)
        : 0;
    const countLabel =
      board.mode === 'all'
        ? `全书 ${boardNodes.length} 卡片`
        : board.mode === 'inspiration'
          ? `灵感看板 · ${inspCardsCount} 张卡`
          : `已选 ${board.includedItemKeys.length} 要素`;

    return (
      <div
        key={board.id}
        onClick={() => {
          if (!isRenaming) setActiveBoard(bookId, board.id);
        }}
        className={`group flex cursor-pointer flex-col gap-1.5 rounded-[12px] py-2 transition-colors ${
          nested ? 'pr-2.5 pl-3' : 'px-3 py-2.5'
        }`}
        style={{
          backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
          border: `1px solid ${
            isActive ? 'var(--border-strong)' : 'transparent'
          }`,
          boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
        }}
      >
        <div className="flex items-center justify-between gap-1.5">
          {isRenaming ? (
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(board.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(board.id);
                else if (e.key === 'Escape') setRenamingId(null);
              }}
              className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          ) : (
            <span
              className="inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] font-medium"
              style={{
                color: isActive
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
              }}
            >
              {board.mode === 'inspiration' ? (
                <Lightbulb
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--color-stage)' }}
                />
              ) : null}
              <span className="truncate">{board.name}</span>
            </span>
          )}

          {!isRenaming && board.id !== 'default' ? (
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              {folders.length > 0 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMovingBoardId((prev) =>
                      prev === board.id ? null : board.id,
                    );
                  }}
                  title="移动到文件夹"
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <FolderInput className="h-3 w-3" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingId(board.id);
                  setRenameDraft(board.name);
                }}
                title="重命名白板"
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (board.mode === 'inspiration') {
                    deleteInspirationScope(
                      makeInspirationScopeKey(bookId, board.id),
                    );
                  }
                  deleteBoard(bookId, board.id);
                  showToast(`已移除「${board.name}」`);
                }}
                title="删除白板（不影响设定本身）"
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                style={{ color: 'var(--danger-color)' }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <span>{countLabel}</span>
            {board.mode === 'curated' && board.isolatedLinks ? (
              <span
                className="rounded px-1 py-0.2 text-[9.5px] font-medium"
                style={{
                  backgroundColor: 'var(--color-stage-bg)',
                  color: 'var(--color-stage)',
                }}
              >
                独立连线
              </span>
            ) : null}
          </span>
          {isActive && board.mode === 'curated' ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                requestBoardItemPicker();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                color: 'var(--color-lore)',
              }}
            >
              <ListChecks className="h-3 w-3" />
              选入要素
            </button>
          ) : null}
        </div>

        {isMoving ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-1 flex flex-wrap items-center gap-1 rounded-lg p-1.5"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <span
              className="w-full text-[10.5px]"
              style={{ color: 'var(--text-muted)' }}
            >
              移动到：
            </span>
            <button
              type="button"
              onClick={() => {
                moveBoardToFolder(bookId, board.id, null);
                setMovingBoardId(null);
              }}
              className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium"
              style={{
                backgroundColor: !board.folderId
                  ? 'var(--text-primary)'
                  : 'var(--bg-subtle)',
                color: !board.folderId
                  ? 'var(--bg-surface)'
                  : 'var(--text-secondary)',
              }}
            >
              根目录
            </button>
            {folders.map((f) => {
              const inThis = board.folderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    moveBoardToFolder(bookId, board.id, f.id);
                    setMovingBoardId(null);
                  }}
                  className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                  style={{
                    backgroundColor: inThis
                      ? 'var(--text-primary)'
                      : 'var(--bg-subtle)',
                    color: inThis
                      ? 'var(--bg-surface)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {f.name}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex h-full w-[262px] flex-col overflow-hidden">
      {/* 顶栏 */}
      <div className="flex shrink-0 items-center justify-between gap-1 px-3 pt-3.5 pb-2">
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Layers className="h-3.5 w-3.5" style={{ color: 'var(--color-lore)' }} />
          白板 · {boards.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setCreatingFolder((prev) => !prev);
              setCreating(false);
              setNewFolderName('');
            }}
            title="新建白板文件夹"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingMode('inspiration');
              setCreating(true);
              setCreatingFolder(false);
              setCreatingInFolderId(null);
              setNewName('');
            }}
            title="新建独立灵感看板（自由绘图+章节灵感，不关联设定集）"
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] font-medium"
            style={{
              color: 'var(--color-stage)',
              backgroundColor: 'var(--color-stage-bg)',
            }}
          >
            <Lightbulb className="h-3 w-3" />
            灵感
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingMode('curated');
              setCreating((prev) => !prev || creatingMode !== 'curated');
              setCreatingFolder(false);
              setCreatingInFolderId(null);
              setNewName('');
            }}
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium"
            style={{
              color: 'var(--text-primary)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <Plus className="h-3 w-3" strokeWidth={2.2} />
            白板
          </button>
        </div>
      </div>

      {creatingFolder ? (
        <form
          onSubmit={handleCreateFolder}
          className="flex shrink-0 items-center gap-1.5 px-3 pb-2"
        >
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCreatingFolder(false);
            }}
            placeholder="文件夹名（如：第一卷人物网）"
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
        </form>
      ) : null}

      {creating ? (
        <form
          onSubmit={handleCreate}
          className="flex shrink-0 flex-col gap-1.5 px-3 pb-2"
        >
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setCreatingMode('curated')}
              className="cursor-pointer rounded-md py-1 text-[11px] font-medium"
              style={{
                backgroundColor:
                  creatingMode === 'curated'
                    ? 'var(--bg-surface)'
                    : 'var(--bg-subtle)',
                color:
                  creatingMode === 'curated'
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
                border: `1px solid ${
                  creatingMode === 'curated'
                    ? 'var(--border-strong)'
                    : 'transparent'
                }`,
              }}
            >
              专题设定白板
            </button>
            <button
              type="button"
              onClick={() => setCreatingMode('inspiration')}
              className="cursor-pointer rounded-md py-1 text-[11px] font-medium"
              style={{
                backgroundColor:
                  creatingMode === 'inspiration'
                    ? 'var(--color-stage-bg)'
                    : 'var(--bg-subtle)',
                color:
                  creatingMode === 'inspiration'
                    ? 'var(--color-stage)'
                    : 'var(--text-muted)',
                border: `1px solid ${
                  creatingMode === 'inspiration'
                    ? 'var(--color-stage)'
                    : 'transparent'
                }`,
              }}
            >
              💡 灵感看板
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCreating(false);
                  setCreatingInFolderId(null);
                }
              }}
              placeholder={
                creatingMode === 'inspiration'
                  ? '灵感看板名（如：第三卷高潮草图）'
                  : creatingInFolderId
                    ? '在此文件夹新建白板…'
                    : '白板名（如：修炼体系）'
              }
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
          </div>
        </form>
      ) : null}

      {/* 白板列表（根目录 + 文件夹分组） */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2.5 pt-1 pb-3">
        {rootBoards.map((board) => renderBoardRow(board, false))}

        {folders.map((folder) => {
          const items = boards.filter((b) => b.folderId === folder.id);
          const isRenamingF = renamingFolderId === folder.id;
          return (
            <div key={folder.id} className="pt-1">
              <div
                onClick={() => {
                  if (!isRenamingF) toggleFolderCollapsed(bookId, folder.id);
                }}
                className="group flex cursor-pointer items-center justify-between gap-1 rounded-[10px] px-2 py-1.5 transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  {folder.collapsed ? (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  ) : (
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  )}
                  {folder.collapsed ? (
                    <Folder
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--color-lore)' }}
                    />
                  ) : (
                    <FolderOpen
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--color-lore)' }}
                    />
                  )}
                  {isRenamingF ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameFolderDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameFolderDraft(e.target.value)}
                      onBlur={() => commitRenameFolder(folder.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRenameFolder(folder.id);
                        else if (e.key === 'Escape') setRenamingFolderId(null);
                      }}
                      className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <span
                      className="truncate text-[12px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {folder.name}
                    </span>
                  )}
                  <span
                    className="shrink-0 text-[10.5px] tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {items.length}
                  </span>
                </div>

                {!isRenamingF ? (
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCreatingInFolderId(folder.id);
                        setCreating(true);
                        setCreatingFolder(false);
                        setNewName('');
                      }}
                      title="在此文件夹内新建白板"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingFolderId(folder.id);
                        setRenameFolderDraft(folder.name);
                      }}
                      title="重命名文件夹"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteFolder(bookId, folder.id);
                        showToast(`已删除文件夹「${folder.name}」（内含白板已移回根目录）`);
                      }}
                      title="删除文件夹（白板移回根目录）"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                      style={{ color: 'var(--danger-color)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
              </div>

              {!folder.collapsed ? (
                <div
                  className="mt-1 ml-3 space-y-1 pl-2"
                  style={{ borderLeft: '1px solid var(--border-subtle)' }}
                >
                  {items.length === 0 ? (
                    <div
                      className="px-2 py-1.5 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      空文件夹，点击右侧 + 新建
                    </div>
                  ) : (
                    items.map((board) => renderBoardRow(board, true))
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* 底部提示 */}
      <div
        className="shrink-0 px-3.5 py-2.5 text-[11px] leading-relaxed"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        设定双链与白板连线双向同步：在白板连线两个设定会自动写入设定双链。
      </div>
    </div>
  );
}

export function MapSidebarPanel() {
  const book = useBookStore((s) => s.book);
  const allMapPins = useBookStore((s) => s.mapPins);
  const byBookId = useMultiMapStore((s) => s.byBookId);
  const setActiveScene = useMultiMapStore((s) => s.setActiveScene);
  const createScene = useMultiMapStore((s) => s.createScene);
  const renameScene = useMultiMapStore((s) => s.renameScene);
  const deleteScene = useMultiMapStore((s) => s.deleteScene);
  const createFolder = useMultiMapStore((s) => s.createFolder);
  const renameFolder = useMultiMapStore((s) => s.renameFolder);
  const deleteFolder = useMultiMapStore((s) => s.deleteFolder);
  const toggleFolderCollapsed = useMultiMapStore(
    (s) => s.toggleFolderCollapsed,
  );
  const moveSceneToFolder = useMultiMapStore((s) => s.moveSceneToFolder);
  const drawingByBook = useMapDrawingStore((s) => s.byBookId);
  const setShowPresetLand = useMapDrawingStore((s) => s.setShowPresetLand);
  const showToast = useUiStore((s) => s.showToast);

  const bookId = book?.id ?? 'default';
  const scenes = useMemo<MapSceneTab[]>(
    () => byBookId[bookId]?.scenes ?? [DEFAULT_MAP_SCENE],
    [byBookId, bookId],
  );
  const folders = useMemo<MapFolder[]>(
    () => byBookId[bookId]?.folders ?? [],
    [byBookId, bookId],
  );
  const activeSceneId = byBookId[bookId]?.activeSceneId ?? 'default';
  const pinSceneMap = useMemo<Record<string, string>>(
    () => byBookId[bookId]?.pinSceneMap ?? {},
    [byBookId, bookId],
  );

  const [creating, setCreating] = useState(false);
  const [creatingInFolderId, setCreatingInFolderId] = useState<string | null>(
    null,
  );
  const [newName, setNewName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState('');
  const [movingSceneId, setMovingSceneId] = useState<string | null>(null);

  const handleCreate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = createScene(bookId, trimmed, creatingInFolderId);
    setShowPresetLand(makeDrawingScopeKey(bookId, created.id), false);
    setNewName('');
    setCreating(false);
    setCreatingInFolderId(null);
    showToast(`已新建场景地图「${created.name}」`);
  };

  const handleCreateFolder = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const created = createFolder(bookId, trimmed);
    setNewFolderName('');
    setCreatingFolder(false);
    showToast(`已新建地图文件夹「${created.name}」`);
  };

  const commitRename = (sceneId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      renameScene(bookId, sceneId, trimmed);
    }
    setRenamingId(null);
  };

  const commitRenameFolder = (folderId: string) => {
    const trimmed = renameFolderDraft.trim();
    if (trimmed) {
      renameFolder(bookId, folderId, trimmed);
    }
    setRenamingFolderId(null);
  };

  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const rootScenes = useMemo(
    () => scenes.filter((s) => !s.folderId || !folderIds.has(s.folderId)),
    [scenes, folderIds],
  );

  const renderSceneRow = (scene: MapSceneTab, nested = false) => {
    const isActive = scene.id === activeSceneId;
    const isRenaming = renamingId === scene.id;
    const isMoving = movingSceneId === scene.id;
    const pinCount = allMapPins.filter(
      (p) => (pinSceneMap[p.id] ?? 'default') === scene.id,
    ).length;
    const drawing =
      drawingByBook[makeDrawingScopeKey(bookId, scene.id)] ??
      EMPTY_BOOK_DRAWING;
    const drawCount =
      drawing.strokes.length + drawing.stamps.length + drawing.labels.length;

    return (
      <div
        key={scene.id}
        onClick={() => {
          if (!isRenaming) setActiveScene(bookId, scene.id);
        }}
        className={`group flex cursor-pointer flex-col gap-1 rounded-[12px] transition-colors ${
          nested ? 'py-2 pr-2.5 pl-3' : 'px-3 py-2.5'
        }`}
        style={{
          backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
          border: `1px solid ${
            isActive ? 'var(--border-strong)' : 'transparent'
          }`,
          boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
        }}
      >
        <div className="flex items-center justify-between gap-1.5">
          {isRenaming ? (
            <input
              type="text"
              autoFocus
              value={renameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenameDraft(e.target.value)}
              onBlur={() => commitRename(scene.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(scene.id);
                else if (e.key === 'Escape') setRenamingId(null);
              }}
              className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          ) : (
            <span
              className="truncate text-[13px] font-medium"
              style={{
                color: isActive
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
              }}
            >
              {scene.name}
            </span>
          )}

          {!isRenaming && scene.id !== 'default' ? (
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              {folders.length > 0 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMovingSceneId((prev) =>
                      prev === scene.id ? null : scene.id,
                    );
                  }}
                  title="移动到文件夹"
                  className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <FolderInput className="h-3 w-3" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingId(scene.id);
                  setRenameDraft(scene.name);
                }}
                title="重命名场景地图"
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteScene(bookId, scene.id);
                  showToast(`已移除场景地图「${scene.name}」`);
                }}
                title="删除此场景地图"
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                style={{ color: 'var(--danger-color)' }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          className="flex items-center gap-2 text-[11px] tabular-nums"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>{pinCount} 个标点</span>
          <span>·</span>
          <span>{drawCount} 个手绘元素</span>
        </div>

        {isMoving ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-1 flex flex-wrap items-center gap-1 rounded-lg p-1.5"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <span
              className="w-full text-[10.5px]"
              style={{ color: 'var(--text-muted)' }}
            >
              移动到：
            </span>
            <button
              type="button"
              onClick={() => {
                moveSceneToFolder(bookId, scene.id, null);
                setMovingSceneId(null);
              }}
              className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium"
              style={{
                backgroundColor: !scene.folderId
                  ? 'var(--text-primary)'
                  : 'var(--bg-subtle)',
                color: !scene.folderId
                  ? 'var(--bg-surface)'
                  : 'var(--text-secondary)',
              }}
            >
              根目录
            </button>
            {folders.map((f) => {
              const inThis = scene.folderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    moveSceneToFolder(bookId, scene.id, f.id);
                    setMovingSceneId(null);
                  }}
                  className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                  style={{
                    backgroundColor: inThis
                      ? 'var(--text-primary)'
                      : 'var(--bg-subtle)',
                    color: inThis
                      ? 'var(--bg-surface)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {f.name}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex h-full w-[262px] flex-col overflow-hidden">
      {/* 顶栏 */}
      <div className="flex shrink-0 items-center justify-between gap-1 px-3 pt-3.5 pb-2">
        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Compass className="h-3.5 w-3.5" style={{ color: 'var(--color-loc)' }} />
          地图 · {scenes.length}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setCreatingFolder((prev) => !prev);
              setCreating(false);
              setNewFolderName('');
            }}
            title="新建地图文件夹"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              color: 'var(--text-secondary)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating((prev) => !prev);
              setCreatingFolder(false);
              setCreatingInFolderId(null);
              setNewName('');
            }}
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-medium"
            style={{
              color: 'var(--text-primary)',
              backgroundColor: 'var(--bg-subtle)',
            }}
          >
            <Plus className="h-3 w-3" strokeWidth={2.2} />
            新建地图
          </button>
        </div>
      </div>

      {creatingFolder ? (
        <form
          onSubmit={handleCreateFolder}
          className="flex shrink-0 items-center gap-1.5 px-3 pb-2"
        >
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setCreatingFolder(false);
            }}
            placeholder="文件夹名（如：东海群岛）"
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
        </form>
      ) : null}

      {creating ? (
        <form
          onSubmit={handleCreate}
          className="flex shrink-0 items-center gap-1.5 px-3 pb-2"
        >
          <input
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setCreating(false);
                setCreatingInFolderId(null);
              }
            }}
            placeholder={
              creatingInFolderId
                ? '在此文件夹新建地图…'
                : '场景名（如：灰盐城邦）'
            }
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
          <button
            type="button"
            onClick={() => {
              setCreating(false);
              setCreatingInFolderId(null);
            }}
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-3 w-3" />
          </button>
        </form>
      ) : null}

      {/* 场景地图列表（根目录 + 文件夹分组） */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2.5 pt-1 pb-3">
        {rootScenes.map((scene) => renderSceneRow(scene, false))}

        {folders.map((folder) => {
          const items = scenes.filter((s) => s.folderId === folder.id);
          const isRenamingF = renamingFolderId === folder.id;
          return (
            <div key={folder.id} className="pt-1">
              <div
                onClick={() => {
                  if (!isRenamingF) toggleFolderCollapsed(bookId, folder.id);
                }}
                className="group flex cursor-pointer items-center justify-between gap-1 rounded-[10px] px-2 py-1.5 transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  {folder.collapsed ? (
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  ) : (
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  )}
                  {folder.collapsed ? (
                    <Folder
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--color-loc)' }}
                    />
                  ) : (
                    <FolderOpen
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--color-loc)' }}
                    />
                  )}
                  {isRenamingF ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameFolderDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameFolderDraft(e.target.value)}
                      onBlur={() => commitRenameFolder(folder.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRenameFolder(folder.id);
                        else if (e.key === 'Escape') setRenamingFolderId(null);
                      }}
                      className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  ) : (
                    <span
                      className="truncate text-[12px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {folder.name}
                    </span>
                  )}
                  <span
                    className="shrink-0 text-[10.5px] tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {items.length}
                  </span>
                </div>

                {!isRenamingF ? (
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCreatingInFolderId(folder.id);
                        setCreating(true);
                        setCreatingFolder(false);
                        setNewName('');
                      }}
                      title="在此文件夹内新建地图"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingFolderId(folder.id);
                        setRenameFolderDraft(folder.name);
                      }}
                      title="重命名文件夹"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteFolder(bookId, folder.id);
                        showToast(`已删除文件夹「${folder.name}」（内含地图已移回根目录）`);
                      }}
                      title="删除文件夹（地图移回根目录）"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                      style={{ color: 'var(--danger-color)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
              </div>

              {!folder.collapsed ? (
                <div
                  className="mt-1 ml-3 space-y-1 pl-2"
                  style={{ borderLeft: '1px solid var(--border-subtle)' }}
                >
                  {items.length === 0 ? (
                    <div
                      className="px-2 py-1.5 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      空文件夹，点击右侧 + 新建
                    </div>
                  ) : (
                    items.map((scene) => renderSceneRow(scene, true))
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* 底部提示 */}
      <div
        className="shrink-0 px-3.5 py-2.5 text-[11px] leading-relaxed"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        每张场景拥有独立矢量底图、标点与路线，AI 绘制会直接作用于当前选中的场景。
      </div>
    </div>
  );
}

const COLOR_CHOICES: ReadonlyArray<CodexColorToken> = [
  'char',
  'loc',
  'lore',
  'fs',
  'stage',
  'resolved',
];

export function CodexSidebarPanel() {
  const book = useBookStore((s) => s.book);
  const codexViewMode = useUiStore((s) => s.codexViewMode);
  const setCodexViewMode = useUiStore((s) => s.setCodexViewMode);
  const codexCategoryFilter = useUiStore((s) => s.codexCategoryFilter);
  const setCodexCategoryFilter = useUiStore((s) => s.setCodexCategoryFilter);
  const showToast = useUiStore((s) => s.showToast);

  const metaByBook = useCodexMetaStore((s) => s.byBookId);
  const addCategory = useCodexMetaStore((s) => s.addCategory);
  const renameCategory = useCodexMetaStore((s) => s.renameCategory);
  const deleteCategory = useCodexMetaStore((s) => s.deleteCategory);

  const bookId = book?.id ?? 'default';
  const categories = useMemo(
    () => metaByBook[bookId]?.categories ?? DEFAULT_CODEX_CATEGORIES,
    [metaByBook, bookId],
  );

  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState<CodexColorToken>('stage');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const created = addCategory(bookId, trimmed, newCatColor);
    setNewCatName('');
    setAddingCat(false);
    setCodexCategoryFilter(created.id);
    setCodexViewMode('split');
    showToast(`已新增自定义分类「${created.label}」，全站已同步`);
  };

  const commitRename = (catId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      renameCategory(bookId, catId, trimmed);
      showToast(`已将分类重命名为「${trimmed}」，全站已同步`);
    }
    setRenamingId(null);
  };

  return (
    <div className="flex h-full w-[262px] flex-col overflow-hidden">
      {/* 1. 设定视图切换区 */}
      <div
        className="flex shrink-0 flex-col gap-1.5 px-3 pt-3.5 pb-3"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <span
          className="px-1 text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: 'var(--text-muted)' }}
        >
          设定视图
        </span>
        {(
          [
            { id: 'split', label: '分栏精编', icon: Columns2 },
            { id: 'organizer', label: '阶段整理台', icon: FolderKanban },
            { id: 'tierlist', label: '梯队排行榜', icon: Trophy },
            { id: 'graph', label: '谱系图谱', icon: Network },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = codexViewMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setCodexViewMode(item.id)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-[11px] px-3 py-2 text-left text-[12.5px] font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                border: `1px solid ${
                  active ? 'var(--border-strong)' : 'transparent'
                }`,
                boxShadow: active ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Icon
                className="h-3.5 w-3.5 shrink-0"
                style={{
                  color: active ? 'var(--color-lore)' : 'var(--text-muted)',
                }}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* 2. 自定义设定分类管理区 */}
      <div className="flex shrink-0 items-center justify-between gap-1.5 px-3.5 pt-3 pb-1.5">
        <span
          className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: 'var(--text-muted)' }}
        >
          <Tag className="h-3 w-3" />
          设定分类（可改名/新增）
        </span>
        <button
          type="button"
          onClick={() => {
            setAddingCat((v) => !v);
            setNewCatName('');
          }}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Plus className="h-3 w-3" />
          新增
        </button>
      </div>

      {addingCat ? (
        <form
          onSubmit={handleAddCategory}
          className="mx-3 mb-2 flex flex-col gap-2 rounded-xl p-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <input
            type="text"
            autoFocus
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAddingCat(false);
            }}
            placeholder="分类名（如：物品 / 功法 / 势力）"
            className="w-full rounded-lg px-2 py-1 text-[12px] outline-none"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {COLOR_CHOICES.map((tk) => (
                <button
                  key={tk}
                  type="button"
                  onClick={() => setNewCatColor(tk)}
                  title={COLOR_TOKEN_STYLES[tk].label}
                  className="h-4 w-4 cursor-pointer rounded-full transition-transform"
                  style={{
                    backgroundColor: COLOR_TOKEN_STYLES[tk].color,
                    transform: newCatColor === tk ? 'scale(1.25)' : 'scale(1)',
                    boxShadow:
                      newCatColor === tk
                        ? '0 0 0 2px var(--bg-surface), 0 0 0 3.5px var(--text-primary)'
                        : 'none',
                  }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              添加
            </button>
          </div>
        </form>
      ) : null}

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
        {(
          [
            { id: 'all', label: '全部设定要素', color: 'var(--text-primary)' },
            { id: 'stage', label: '剧情阶段', color: 'var(--color-stage)' },
            { id: 'foreshadow', label: '全书伏笔', color: 'var(--color-fs)' },
          ] as const
        ).map((fixed) => {
          const active =
            codexViewMode === 'split' && codexCategoryFilter === fixed.id;
          return (
            <button
              key={fixed.id}
              type="button"
              onClick={() => {
                setCodexCategoryFilter(fixed.id);
                setCodexViewMode('split');
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: fixed.color }}
              />
              <span>{fixed.label}</span>
            </button>
          );
        })}

        <div
          className="my-1.5 h-px"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />

        {categories.map((cat) => {
          const st = COLOR_TOKEN_STYLES[cat.colorToken];
          const active =
            codexViewMode === 'split' && codexCategoryFilter === cat.id;
          const isRenaming = renamingId === cat.id;

          return (
            <div
              key={cat.id}
              onClick={() => {
                if (isRenaming) return;
                setCodexCategoryFilter(cat.id);
                setCodexViewMode('split');
              }}
              className="group flex cursor-pointer items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                border: `1px solid ${
                  active ? 'var(--border-strong)' : 'transparent'
                }`,
              }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: st.color }}
                />
                {isRenaming ? (
                  <input
                    type="text"
                    autoFocus
                    value={renameDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => commitRename(cat.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(cat.id);
                      else if (e.key === 'Escape') setRenamingId(null);
                    }}
                    className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  />
                ) : (
                  <span
                    className="truncate text-[12.5px] font-medium"
                    style={{
                      color: active
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {cat.label}
                  </span>
                )}
              </div>

              {!isRenaming ? (
                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(cat.id);
                      setRenameDraft(cat.label);
                    }}
                    title="重命名分类（全站同步更新）"
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  {!cat.builtIn ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCategory(bookId, cat.id);
                        if (codexCategoryFilter === cat.id) {
                          setCodexCategoryFilter('all');
                        }
                        showToast(`已删除分类「${cat.label}」（原有词条保留）`);
                      }}
                      title="删除自定义分类"
                      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded hover:bg-[var(--danger-bg)]"
                      style={{ color: 'var(--danger-color)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div
        className="shrink-0 px-3.5 py-2.5 text-[11px] leading-relaxed"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        修改分类名或新增「物品/功法」等分类后，白板、双链与排行榜均会自动同步。
      </div>
    </div>
  );
}
