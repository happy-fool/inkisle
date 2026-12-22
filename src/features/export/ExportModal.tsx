import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  BookPlus,
  Check,
  Download,
  FileCode2,
  FileJson,
  FilePlus2,
  FileText,
  FolderOutput,
  Printer,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  buildMarkdownFolderEntries,
  buildMarkdownSingle,
  buildPlainText,
  buildPrintMarkup,
  buildStandaloneHtml,
  saveFolderExportFiles,
  saveSingleExportFile,
} from '@/features/export/exportEngine';
import {
  parseImportedFiles,
  type ParsedImportResult,
} from '@/features/export/importEngine';
import {
  buildSillyTavernCharacterCard,
  buildSillyTavernWorldBook,
  parseSillyTavernJson,
} from '@/features/export/sillyTavernBridge';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useBoardStageStore } from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import { useEntityLinkStore } from '@/stores/entityLinkStore';
import { useUiStore } from '@/stores/uiStore';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const currentBook = useBookStore((state) => state.book);
  const currentBookTitle = currentBook?.title ?? '当前书籍';
  const entities = useBookStore((state) => state.entities);
  const createEntity = useBookStore((state) => state.createEntity);
  const exportWorkspaceSnapshot = useBookStore(
    (state) => state.exportWorkspaceSnapshot,
  );
  const importWorkspaceBackup = useBookStore(
    (state) => state.importWorkspaceBackup,
  );
  const importWorkspaceAsNewBook = useBookStore(
    (state) => state.importWorkspaceAsNewBook,
  );
  const importParsedDocument = useBookStore(
    (state) => state.importParsedDocument,
  );
  const resetDemoWorkspace = useBookStore((state) => state.resetDemoWorkspace);

  const exportModalTab = useUiStore((state) => state.exportModalTab);
  const setExportModalOpen = useUiStore((state) => state.setExportModalOpen);
  const showToast = useUiStore((state) => state.showToast);

  const [activeTab, setActiveTab] = useState<'export' | 'import'>(
    exportModalTab,
  );
  const [includeOutline, setIncludeOutline] = useState(true);
  const [includeForeshadowings, setIncludeForeshadowings] = useState(true);
  const [busy, setBusy] = useState(false);

  // 导入预览状态
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<ParsedImportResult | null>(
    null,
  );
  const [importTitleOverride, setImportTitleOverride] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const stImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(exportModalTab);
    setParsedPreview(null);
    setImportTitleOverride('');
    setIsDraggingOver(false);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, exportModalTab, onClose]);

  const switchTab = (tab: 'export' | 'import') => {
    setActiveTab(tab);
    setExportModalOpen(true, tab);
  };

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMdSingle = () =>
    void runAction(async () => {
      const data = exportWorkspaceSnapshot();
      if (!data) return;
      const content = buildMarkdownSingle(data, {
        includeOutline,
        includeForeshadowings,
      });
      const ok = await saveSingleExportFile({
        defaultFileName: `${data.book.title}.md`,
        content,
        filterName: 'Markdown 文档',
        extensions: ['md'],
        mimeType: 'text/markdown;charset=utf-8',
      });
      if (ok) showToast(`已导出 Markdown 稿件《${data.book.title}.md》`);
    });

  const handleExportMdFolder = () =>
    void runAction(async () => {
      const data = exportWorkspaceSnapshot();
      if (!data) return;
      const entries = buildMarkdownFolderEntries(data, {
        includeOutline,
        includeForeshadowings,
      });
      const res = await saveFolderExportFiles(data.book.title, entries);
      if (res.saved) {
        showToast(
          res.mode === 'folder'
            ? `已按章导出 ${res.count} 份 Markdown 文件至目标文件夹`
            : `已开始下载 ${res.count} 份分章 Markdown 文件`,
        );
      }
    });

  const handleExportTxt = () =>
    void runAction(async () => {
      const data = exportWorkspaceSnapshot();
      if (!data) return;
      const content = buildPlainText(data, {
        includeOutline,
        includeForeshadowings,
      });
      const ok = await saveSingleExportFile({
        defaultFileName: `${data.book.title}.txt`,
        content,
        filterName: '纯文本稿件',
        extensions: ['txt'],
        mimeType: 'text/plain;charset=utf-8',
      });
      if (ok) showToast(`已导出纯文本稿件《${data.book.title}.txt》`);
    });

  const handleExportHtml = () =>
    void runAction(async () => {
      const data = exportWorkspaceSnapshot();
      if (!data) return;
      const content = buildStandaloneHtml(data, {
        includeOutline,
        includeForeshadowings,
      });
      const ok = await saveSingleExportFile({
        defaultFileName: `${data.book.title}.html`,
        content,
        filterName: '独立电子书网页',
        extensions: ['html'],
        mimeType: 'text/html;charset=utf-8',
      });
      if (ok) showToast(`已导出文艺独立电子书《${data.book.title}.html》`);
    });

  const handlePrintPdf = () => {
    const data = exportWorkspaceSnapshot();
    if (!data) return;
    let printContainer = document.getElementById('inkisle-print-area');
    if (!printContainer) {
      printContainer = document.createElement('div');
      printContainer.id = 'inkisle-print-area';
      document.body.appendChild(printContainer);
    }
    printContainer.innerHTML = buildPrintMarkup(data, {
      includeOutline,
      includeForeshadowings,
    });
    onClose();
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleExportJson = () =>
    void runAction(async () => {
      const data = exportWorkspaceSnapshot();
      if (!data) return;
      const content = JSON.stringify(
        {
          schemaVersion: 1,
          exportedAt: Date.now(),
          ...data,
        },
        null,
        2,
      );
      const ok = await saveSingleExportFile({
        defaultFileName: `${data.book.title}_工程备份.json`,
        content,
        filterName: 'InkIsle 完整工程备份',
        extensions: ['json'],
        mimeType: 'application/json;charset=utf-8',
      });
      if (ok) showToast('已导出完整工程 JSON 备份');
    });

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    await runAction(async () => {
      const parsed = await parseImportedFiles(files);
      setParsedPreview(parsed);
      setImportTitleOverride(
        parsed.kind === 'backup'
          ? parsed.workspace.book.title
          : parsed.bookTitle,
      );
    });
  };

  const handleCommitDocumentImport = (mode: 'new_book' | 'append_chapters') =>
    void runAction(async () => {
      if (!parsedPreview || parsedPreview.kind !== 'document') return;
      const nextDoc = {
        ...parsedPreview,
        bookTitle: importTitleOverride.trim() || parsedPreview.bookTitle,
      };
      const res = await importParsedDocument(nextDoc, mode);
      showToast(
        mode === 'new_book'
          ? `已作为新书导入《${res.bookTitle}》（共 ${res.chaptersCount} 章）`
          : `已将 ${res.chaptersCount} 个章节追加至《${res.bookTitle}》`,
      );
      onClose();
    });

  const handleExportSillyTavernWorldBook = async () => {
    if (!currentBook) return;
    setBusy(true);
    try {
      const entityLinks =
        useEntityLinkStore.getState().byBookId[currentBook.id] ?? [];
      const globalItemKeys =
        useBoardStageStore.getState().byBookId[currentBook.id]
          ?.globalItemKeys ?? [];
      const wb = buildSillyTavernWorldBook({
        bookTitle: currentBook.title,
        bookSubtitle: currentBook.subtitle,
        entities,
        entityLinks,
        globalItemKeys,
      });
      const ok = await saveSingleExportFile({
        defaultFileName: `${currentBook.title}_SillyTavern世界书.json`,
        content: JSON.stringify(wb, null, 2),
        mimeType: 'application/json;charset=utf-8',
        filterName: 'SillyTavern World Info JSON',
        extensions: ['json'],
      });
      if (ok) {
        showToast(
          `已导出 SillyTavern 世界书（含 ${entities.length} 条设定与双链关系）`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportSillyTavernCharCard = async () => {
    if (!currentBook) return;
    const firstChar = entities.find((e) => e.kind === 'character');
    if (!firstChar) {
      showToast('当前书稿尚无角色设定，请先在设定集新建角色');
      return;
    }
    setBusy(true);
    try {
      const entityLinks =
        useEntityLinkStore.getState().byBookId[currentBook.id] ?? [];
      const card = buildSillyTavernCharacterCard({
        bookTitle: currentBook.title,
        character: firstChar,
        allEntities: entities,
        entityLinks,
      });
      const ok = await saveSingleExportFile({
        defaultFileName: `${firstChar.name}_SillyTavern角色卡V2.json`,
        content: JSON.stringify(card, null, 2),
        mimeType: 'application/json;charset=utf-8',
        filterName: 'SillyTavern Character Card V2 JSON',
        extensions: ['json'],
      });
      if (ok) {
        showToast(`已导出角色卡 V2「${firstChar.name}」（含双链附带世界书）`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImportSillyTavernFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = parseSillyTavernJson(text, file.name);
      let count = 0;
      for (const item of parsed.entities) {
        const created = await createEntity({
          kind: item.kind,
          name: item.name,
          aliases: item.aliases,
          summary: item.summary,
          detailsMd: item.detailsMd,
          tags: item.tags,
        });
        if (created) count += 1;
      }
      showToast(
        `已从 SillyTavern「${parsed.sourceName}」导入 ${count} 条设定至设定集`,
      );
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入酒馆文件失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCommitBackupImport = (mode: 'new_book' | 'overwrite') =>
    void runAction(async () => {
      if (!parsedPreview || parsedPreview.kind !== 'backup') return;
      const workspace = {
        ...parsedPreview.workspace,
        book: {
          ...parsedPreview.workspace.book,
          title:
            importTitleOverride.trim() || parsedPreview.workspace.book.title,
        },
      };
      if (mode === 'new_book') {
        const created = await importWorkspaceAsNewBook(workspace);
        showToast(`已作为新书导入完整工程《${created.title}》`);
      } else {
        await importWorkspaceBackup(workspace);
        showToast(`已覆盖还原工程《${workspace.book.title}》`);
      }
      onClose();
    });

  const handleResetDemo = () =>
    void runAction(async () => {
      await resetDemoWorkspace();
      showToast('已重置为内置示例书《潮汐与灰烬》');
      onClose();
    });

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-export-modal-overlay"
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
            aria-label="稿件导入与多格式导出"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-[590px] overflow-y-auto rounded-[22px] p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 + 导入/导出切换 */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3
                  className="font-serif-literary m-0 text-[18px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  稿件导入与多格式导出
                </h3>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  支持导入已导出的 Markdown、TXT、HTML 电子书与工程 JSON 备份。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭弹窗"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 双标签胶囊 */}
            <div
              className="mt-4 grid grid-cols-2 gap-1 rounded-[12px] p-1"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {(
                [
                  {
                    id: 'import' as const,
                    label: '导入稿件与备份',
                    icon: <Upload className="h-3.5 w-3.5" />,
                  },
                  {
                    id: 'export' as const,
                    label: '多格式导出',
                    icon: <Download className="h-3.5 w-3.5" />,
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => switchTab(tab.id)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-2 text-[13px] font-medium transition-all"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-surface)'
                        : 'transparent',
                      color: active
                        ? 'var(--text-primary)'
                        : 'var(--text-secondary)',
                      boxShadow: active ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === 'import' ? (
              <div className="mt-4 flex flex-col gap-4">
                <input
                  ref={importInputRef}
                  type="file"
                  multiple
                  accept=".md,.markdown,.txt,.html,.htm,.json"
                  onChange={(e) => {
                    if (e.target.files) {
                      void handleFilesSelected(e.target.files);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {/* 拖拽 / 点击选择文件区 */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => importInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      importInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(false);
                    if (e.dataTransfer.files.length > 0) {
                      void handleFilesSelected(e.dataTransfer.files);
                    }
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[16px] px-5 py-7 text-center transition-all"
                  style={{
                    backgroundColor: isDraggingOver
                      ? 'var(--color-loc-bg)'
                      : 'var(--bg-base)',
                    border: `1.5px dashed ${
                      isDraggingOver
                        ? 'var(--color-loc)'
                        : 'var(--border-strong)'
                    }`,
                  }}
                >
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Upload className="h-4 w-4" />
                  </span>
                  <div
                    className="font-serif-literary text-[14px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    点击选择或拖拽导入文件（支持一次多选分章 .md）
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
                    {[
                      { label: 'Markdown (.md)', color: 'var(--color-char)', bg: 'var(--color-char-bg)' },
                      { label: '纯文本 (.txt)', color: 'var(--color-loc)', bg: 'var(--color-loc-bg)' },
                      { label: '电子书 (.html)', color: 'var(--color-fs)', bg: 'var(--color-fs-bg)' },
                      { label: '工程备份 (.json)', color: 'var(--color-lore)', bg: 'var(--color-lore-bg)' },
                    ].map((badge) => (
                      <span
                        key={badge.label}
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {badge.label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 解析预览卡片 */}
                {parsedPreview ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col gap-3 rounded-[16px] p-4"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--color-loc-bg)',
                          color: 'var(--color-loc)',
                        }}
                      >
                        <Check className="h-3 w-3" />
                        解析成功 · {parsedPreview.sourceFormat.toUpperCase()}
                      </span>
                      <span
                        className="truncate text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {parsedPreview.sourceFileNames.length > 1
                          ? `${parsedPreview.sourceFileNames.length} 个文件`
                          : parsedPreview.sourceFileNames[0]}
                      </span>
                    </div>

                    {/* 可修改书名 */}
                    <div>
                      <label
                        className="mb-1 block text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        导入书名（可按需修改）
                      </label>
                      <input
                        type="text"
                        value={importTitleOverride}
                        onChange={(e) => setImportTitleOverride(e.target.value)}
                        className="font-serif-literary w-full rounded-[10px] px-3 py-1.5 text-[14px] font-semibold outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    {/* 统计概览 */}
                    <div className="flex flex-wrap gap-2 text-[12px]">
                      <span
                        className="rounded-full px-2.5 py-0.5 tabular-nums"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        共{' '}
                        {parsedPreview.kind === 'backup'
                          ? parsedPreview.workspace.chapters.length
                          : parsedPreview.chapters.length}{' '}
                        章
                      </span>
                      <span
                        className="rounded-full px-2.5 py-0.5 tabular-nums"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        约 {parsedPreview.totalWords.toLocaleString()} 字
                      </span>
                      {parsedPreview.kind === 'backup' ? (
                        <>
                          <span
                            className="rounded-full px-2.5 py-0.5 tabular-nums"
                            style={{
                              backgroundColor: 'var(--color-char-bg)',
                              color: 'var(--color-char)',
                            }}
                          >
                            {parsedPreview.workspace.entities.length} 条设定
                          </span>
                          <span
                            className="rounded-full px-2.5 py-0.5 tabular-nums"
                            style={{
                              backgroundColor: 'var(--color-fs-bg)',
                              color: 'var(--color-fs)',
                            }}
                          >
                            {parsedPreview.workspace.foreshadowings.length}{' '}
                            条伏笔
                          </span>
                        </>
                      ) : parsedPreview.foreshadowings.length > 0 ? (
                        <span
                          className="rounded-full px-2.5 py-0.5 tabular-nums"
                          style={{
                            backgroundColor: 'var(--color-fs-bg)',
                            color: 'var(--color-fs)',
                          }}
                        >
                          识别到 {parsedPreview.foreshadowings.length} 条伏笔附录
                        </span>
                      ) : null}
                    </div>

                    {/* 章节预览列表 */}
                    <div
                      className="max-h-[126px] overflow-y-auto rounded-[10px] p-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {(parsedPreview.kind === 'backup'
                        ? parsedPreview.workspace.chapters
                        : parsedPreview.chapters
                      )
                        .slice(0, 8)
                        .map((ch, idx) => (
                          <div
                            key={`${ch.title}-${idx}`}
                            className="flex items-center justify-between gap-2 py-1 text-[12px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="truncate">
                              {idx + 1}. {ch.title}
                            </span>
                            <span
                              className="shrink-0 text-[11px] tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {ch.wordCount} 字
                            </span>
                          </div>
                        ))}
                      {(parsedPreview.kind === 'backup'
                        ? parsedPreview.workspace.chapters.length
                        : parsedPreview.chapters.length) > 8 ? (
                        <div
                          className="pt-1 text-center text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          …… 等其余章节
                        </div>
                      ) : null}
                    </div>

                    {/* 导入方式按钮 */}
                    {parsedPreview.kind === 'document' ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCommitDocumentImport('new_book')}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-medium disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--text-primary)',
                            color: 'var(--bg-surface)',
                          }}
                        >
                          <BookPlus className="h-3.5 w-3.5" />
                          作为新书导入（推荐）
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleCommitDocumentImport('append_chapters')
                          }
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-medium disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          追加到《{currentBookTitle.slice(0, 8)}》
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCommitBackupImport('new_book')}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-medium disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--text-primary)',
                            color: 'var(--bg-surface)',
                          }}
                        >
                          <BookPlus className="h-3.5 w-3.5" />
                          作为新书导入（不覆盖）
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCommitBackupImport('overwrite')}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 py-2 text-[13px] font-medium disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            color: 'var(--danger-color)',
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          覆盖还原当前书
                        </button>
                      </div>
                    )}
                  </motion.div>
                ) : null}
              </div>
            ) : (
              <>
                {/* 导出选项 */}
                <div
                  className="mt-4 flex flex-wrap gap-4 rounded-[12px] px-3.5 py-2.5 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={includeOutline}
                      onChange={(e) => setIncludeOutline(e.target.checked)}
                    />
                    包含卷纲与本章微纲
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={includeForeshadowings}
                      onChange={(e) =>
                        setIncludeForeshadowings(e.target.checked)
                      }
                    />
                    附带伏笔回收附录
                  </label>
                </div>

                {/* 5 大导出卡片 */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportMdSingle}
                    className="flex cursor-pointer flex-col gap-1.5 rounded-[16px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <FileCode2
                        className="h-4 w-4"
                        style={{ color: 'var(--color-char)' }}
                      />
                      <strong
                        className="text-[14px]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Markdown 单文件 (.md)
                      </strong>
                    </div>
                    <span
                      className="text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      标准层级排版，适配 Obsidian / Notion 与出版审校工作流。
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportMdFolder}
                    className="flex cursor-pointer flex-col gap-1.5 rounded-[16px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <FolderOutput
                        className="h-4 w-4"
                        style={{ color: 'var(--color-lore)' }}
                      />
                      <strong
                        className="text-[14px]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Markdown 分章文件夹
                      </strong>
                    </div>
                    <span
                      className="text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      按章节顺序拆分为 01 / 02… 独立 .md 文件与卷纲附录。
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportTxt}
                    className="flex cursor-pointer flex-col gap-1.5 rounded-[16px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <FileText
                        className="h-4 w-4"
                        style={{ color: 'var(--color-loc)' }}
                      />
                      <strong
                        className="text-[14px]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        纯文本稿件 (.txt)
                      </strong>
                    </div>
                    <span
                      className="text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      干净无标签、首行缩进与空行分段，适合网文平台直发。
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportHtml}
                    className="flex cursor-pointer flex-col gap-1.5 rounded-[16px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <BookOpen
                        className="h-4 w-4"
                        style={{ color: 'var(--color-fs)' }}
                      />
                      <strong
                        className="text-[14px]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        独立主题电子书 (.html)
                      </strong>
                    </div>
                    <span
                      className="text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      自带当前莫兰迪配色与目录的离线文艺网页，双击即可阅读。
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePrintPdf}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[16px] p-3.5 text-left transition-all hover:-translate-y-0.5 disabled:opacity-60 sm:col-span-2"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <Printer
                        className="h-4 w-4 shrink-0"
                        style={{ color: 'var(--text-primary)' }}
                      />
                      <div>
                        <strong
                          className="block text-[14px]"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          出版级打印 / 另存为 PDF
                        </strong>
                        <span
                          className="text-[12px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          调用专属出版衬线分页样式，按章自动换页输出清晰 PDF。
                        </span>
                      </div>
                    </div>
                    <Download
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  </button>
                </div>

                {/* SillyTavern（酒馆）世界书与角色卡 V2 双向互导 */}
                <div
                  className="mt-4 flex flex-col gap-2 rounded-[16px] p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong
                      className="text-[12.5px]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      SillyTavern（酒馆）世界书 / 角色卡 V2 联动
                    </strong>
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      含别名触发词、全书常驻与双链
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportSillyTavernWorldBook()}
                      className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-lore-bg)',
                        color: 'var(--color-lore)',
                      }}
                    >
                      导出酒馆世界书 (.json)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExportSillyTavernCharCard()}
                      className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-char-bg)',
                        color: 'var(--color-char)',
                      }}
                    >
                      导出主角角色卡 V2 (.json)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => stImportInputRef.current?.click()}
                      className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      导入酒馆世界书 / 角色卡
                    </button>
                    <input
                      ref={stImportInputRef}
                      type="file"
                      accept=".json"
                      onChange={(e) => void handleImportSillyTavernFile(e)}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* 底部工程 JSON 备份 */}
                <div
                  className="mt-5 flex flex-wrap items-center justify-between gap-2.5 pt-4"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleExportJson}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <FileJson className="h-3.5 w-3.5" />
                    导出完整工程备份 (.json)
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResetDemo}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    重置为示例书
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
