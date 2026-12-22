import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark,
  Check,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { NavIconTooltip } from '@/app/NavIconTooltip';
import { getThemeOption } from '@/app/themes';
import {
  BUILTIN_FONT_PRESETS,
  fontManager,
  makeImportedCssFamily,
  quoteFontFamily,
} from '@/lib/fontManager';
import { useBookStore } from '@/stores/bookStore';
import {
  useTypographyStore,
  type InterfacePreset,
} from '@/stores/typographyStore';
import { useUiStore } from '@/stores/uiStore';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface TypographyPopoverProps {
  externalOpen?: boolean;
  onExternalClose?: () => void;
}

export function TypographyPopover({
  externalOpen = false,
  onExternalClose,
}: TypographyPopoverProps = {}) {
  const [open, setOpen] = useState(false);
  const isOpen = open || externalOpen;
  const closePopover = () => {
    setOpen(false);
    onExternalClose?.();
  };
  const [isImporting, setIsImporting] = useState(false);
  const [systemInput, setSystemInput] = useState('');
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [isScanningSystem, setIsScanningSystem] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentTheme = useBookStore((state) => state.book?.theme ?? 'paper');
  const setTheme = useBookStore((state) => state.setTheme);

  const fontSize = useTypographyStore((state) => state.fontSize);
  const lineHeight = useTypographyStore((state) => state.lineHeight);
  const pageWidth = useTypographyStore((state) => state.pageWidth);
  const pageWidthMode = useTypographyStore((state) => state.pageWidthMode);
  const fontMode = useTypographyStore((state) => state.fontMode);
  const presetId = useTypographyStore((state) => state.presetId);
  const importedFontFileName = useTypographyStore(
    (state) => state.importedFontFileName,
  );
  const systemFontName = useTypographyStore((state) => state.systemFontName);
  const fontScope = useTypographyStore((state) => state.fontScope);
  const importedFonts = useTypographyStore((state) => state.importedFonts);
  const interfacePresets = useTypographyStore(
    (state) => state.interfacePresets,
  );

  const setFontSize = useTypographyStore((state) => state.setFontSize);
  const setLineHeight = useTypographyStore((state) => state.setLineHeight);
  const setPageWidth = useTypographyStore((state) => state.setPageWidth);
  const setPageWidthMode = useTypographyStore(
    (state) => state.setPageWidthMode,
  );
  const setFontScope = useTypographyStore((state) => state.setFontScope);
  const selectPreset = useTypographyStore((state) => state.selectPreset);
  const selectImportedFont = useTypographyStore(
    (state) => state.selectImportedFont,
  );
  const selectSystemFont = useTypographyStore(
    (state) => state.selectSystemFont,
  );
  const importExternalFont = useTypographyStore(
    (state) => state.importExternalFont,
  );
  const deleteImportedFont = useTypographyStore(
    (state) => state.deleteImportedFont,
  );
  const saveInterfacePreset = useTypographyStore(
    (state) => state.saveInterfacePreset,
  );
  const deleteInterfacePreset = useTypographyStore(
    (state) => state.deleteInterfacePreset,
  );
  const applyTypographyFromPreset = useTypographyStore(
    (state) => state.applyTypographyFromPreset,
  );
  const resetTypography = useTypographyStore((state) => state.resetTypography);

  const leftSidebarOpen = useUiStore((state) => state.leftSidebarOpen);
  const rightDrawerOpen = useUiStore((state) => state.rightDrawerOpen);
  const microOutlineOpen = useUiStore((state) => state.microOutlineOpen);
  const typewriterMode = useUiStore((state) => state.typewriterMode);
  const showInlineHighlights = useUiStore(
    (state) => state.showInlineHighlights,
  );
  const toggleLeftSidebar = useUiStore((state) => state.toggleLeftSidebar);
  const toggleRightDrawer = useUiStore((state) => state.toggleRightDrawer);
  const toggleMicroOutline = useUiStore((state) => state.toggleMicroOutline);
  const toggleTypewriterMode = useUiStore(
    (state) => state.toggleTypewriterMode,
  );
  const toggleInlineHighlights = useUiStore(
    (state) => state.toggleInlineHighlights,
  );
  const showToast = useUiStore((state) => state.showToast);

  useEffect(() => {
    setSystemInput(systemFontName);
  }, [systemFontName]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        closePopover();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closePopover();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsImporting(true);
    try {
      const meta = await importExternalFont(file);
      showToast(`已导入并应用外部字体「${meta.familyName}」`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '导入外部字体失败';
      showToast(message);
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteFont = async (
    event: React.MouseEvent,
    fileName: string,
    familyName: string,
  ) => {
    event.stopPropagation();
    try {
      await deleteImportedFont(fileName);
      showToast(`已移除外部字体「${familyName}」`);
    } catch {
      showToast('移除字体失败');
    }
  };

  const handleApplySystemFont = () => {
    const trimmed = systemInput.trim();
    if (!trimmed) {
      showToast('请输入本机已安装的字体名称');
      return;
    }
    selectSystemFont(trimmed);
    showToast(`已切换至系统字体「${trimmed}」`);
  };

  const handleScanSystemFonts = async () => {
    setIsScanningSystem(true);
    try {
      const list = await fontManager.queryInstalledSystemFonts();
      setSystemFonts(list);
      if (list.length > 0) {
        showToast(`已读取本机 ${list.length} 款系统字体，可在输入框选择`);
      } else {
        showToast('当前环境不支持自动扫描，可直接输入字体名称或导入字体文件');
      }
    } finally {
      setIsScanningSystem(false);
    }
  };

  const handleSaveCurrentPreset = (event: React.FormEvent) => {
    event.preventDefault();
    const created = saveInterfacePreset(newPresetName, {
      theme: currentTheme,
      leftSidebarOpen,
      rightDrawerOpen,
      microOutlineOpen,
      typewriterMode,
      showInlineHighlights,
    });
    setNewPresetName('');
    showToast(`已保存界面预设「${created.name}」`);
  };

  const handleApplyInterfacePreset = (preset: InterfacePreset) => {
    applyTypographyFromPreset(preset);
    void setTheme(preset.theme);
    toggleLeftSidebar(preset.leftSidebarOpen);
    toggleRightDrawer(preset.rightDrawerOpen);
    toggleMicroOutline(preset.microOutlineOpen);
    toggleTypewriterMode(preset.typewriterMode);
    toggleInlineHighlights(preset.showInlineHighlights);
    showToast(`已切换界面预设「${preset.name}」`);
  };

  const isCustomized =
    fontSize !== 17.5 ||
    lineHeight !== 2.08 ||
    pageWidth !== 710 ||
    pageWidthMode !== 'fixed' ||
    fontMode !== 'preset' ||
    presetId !== 'serif';

  return (
    <div ref={containerRef} className="relative">
      <NavIconTooltip label="排版与界面预设" disabled={isOpen}>
        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.93 }}
          onClick={() => {
            if (isOpen) closePopover();
            else setOpen(true);
          }}
          aria-label="排版与界面预设"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
          style={{
            backgroundColor: isOpen ? 'var(--bg-subtle)' : 'transparent',
            color:
              isOpen || isCustomized
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
          }}
        >
          <Type className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
        </motion.button>
      </NavIconTooltip>

      <AnimatePresence>
        {isOpen ? (
          <motion.div
            key="inkisle-typography-popover"
            role="dialog"
            aria-label="排版与字体设置"
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            className="fixed top-[58px] right-3 left-3 z-50 mx-auto max-h-[78vh] w-auto max-w-[360px] overflow-y-auto rounded-[22px] p-4 backdrop-blur-xl md:absolute md:top-[42px] md:right-0 md:left-auto md:mx-0 md:max-h-[82vh] md:w-[340px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 */}
            <div className="mb-3.5 flex items-center justify-between">
              <div>
                <h3
                  className="font-serif-literary m-0 text-[15px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  排版与字体设置
                </h3>
                <p
                  className="m-0 mt-0.5 text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  支持内置字体、系统外部字体与本地字体导入
                </p>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  resetTypography();
                  showToast('已恢复默认排版设置');
                }}
                title="恢复默认字号与字体"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-colors"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <RotateCcw className="h-3 w-3" />
                重置
              </motion.button>
            </div>

            {/* 1. 字号调节 */}
            <div
              className="mb-3 rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>正文字号</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFontSize(fontSize - 0.5)}
                    aria-label="减小字号"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span
                    className="min-w-[46px] text-center text-[12px] font-semibold tabular-nums"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {fontSize.toFixed(1)}px
                  </span>
                  <button
                    type="button"
                    onClick={() => setFontSize(fontSize + 0.5)}
                    aria-label="增大字号"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={14}
                max={26}
                step={0.5}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="ink-range"
                aria-label="正文字号滑块"
              />

              {/* 行距调节 */}
              <div
                className="mt-3 pt-2.5"
                style={{ borderTop: '1px dashed var(--border-subtle)' }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[12px]">
                  <span style={{ color: 'var(--text-secondary)' }}>行距呼吸</span>
                  <span
                    className="text-[12px] font-medium tabular-nums"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {lineHeight.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={1.65}
                  max={2.5}
                  step={0.05}
                  value={lineHeight}
                  onChange={(e) => setLineHeight(Number(e.target.value))}
                  className="ink-range"
                  aria-label="正文行距滑块"
                />
              </div>

              {/* 纸面页宽调节 */}
              <div
                className="mt-3 pt-2.5"
                style={{ borderTop: '1px dashed var(--border-subtle)' }}
              >
                <div className="mb-1.5 flex items-center justify-between text-[12px]">
                  <span style={{ color: 'var(--text-secondary)' }}>纸面页宽</span>
                  <span
                    className="text-[12px] font-medium tabular-nums"
                    style={{
                      color:
                        pageWidthMode === 'auto'
                          ? 'var(--color-loc)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {pageWidthMode === 'auto' ? '自动填充' : `${pageWidth}px`}
                  </span>
                </div>
                <input
                  type="range"
                  min={560}
                  max={1040}
                  step={10}
                  value={pageWidth}
                  onChange={(e) => setPageWidth(Number(e.target.value))}
                  className="ink-range"
                  style={{ opacity: pageWidthMode === 'auto' ? 0.45 : 1 }}
                  aria-label="编辑页宽滑块"
                />
                <div className="mt-2 grid grid-cols-5 gap-1">
                  {[
                    { width: 620, label: '窄幅' },
                    { width: 710, label: '经典' },
                    { width: 860, label: '宽幅' },
                    { width: 1000, label: '舒展' },
                  ].map((preset) => {
                    const active =
                      pageWidthMode === 'fixed' && pageWidth === preset.width;
                    return (
                      <button
                        key={preset.width}
                        type="button"
                        onClick={() => setPageWidth(preset.width)}
                        className="cursor-pointer rounded-[6px] py-1 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--text-primary)'
                            : 'var(--bg-surface)',
                          color: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                          border: `1px solid ${active ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setPageWidthMode(
                        pageWidthMode === 'auto' ? 'fixed' : 'auto',
                      )
                    }
                    className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded-[6px] py-1 text-[11px] font-medium transition-colors"
                    style={{
                      backgroundColor:
                        pageWidthMode === 'auto'
                          ? 'var(--color-loc)'
                          : 'var(--bg-surface)',
                      color:
                        pageWidthMode === 'auto'
                          ? 'var(--bg-surface)'
                          : 'var(--color-loc)',
                      border: `1px solid ${
                        pageWidthMode === 'auto'
                          ? 'var(--color-loc)'
                          : 'var(--border-subtle)'
                      }`,
                    }}
                    title="自适应铺满当前编辑区可用宽度"
                  >
                    <Maximize className="h-2.5 w-2.5" />
                    自动
                  </button>
                </div>
              </div>
            </div>

            {/* 1.5 界面与排版预设保存 / 一键切换 */}
            <div
              className="mb-3 rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between">
                <span
                  className="inline-flex items-center gap-1 text-[12px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Bookmark className="h-3 w-3" />
                  界面与排版预设
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  含主题 / 字体 / 页宽 / 侧栏
                </span>
              </div>

              <div className="mb-2.5 flex flex-col gap-1.5">
                {interfacePresets.map((preset) => {
                  const themeOpt = getThemeOption(preset.theme);
                  const isCurrentMatch =
                    currentTheme === preset.theme &&
                    fontSize === preset.fontSize &&
                    pageWidthMode === preset.pageWidthMode &&
                    (preset.pageWidthMode === 'auto' ||
                      pageWidth === preset.pageWidth);
                  return (
                    <div
                      key={preset.id}
                      className="group flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 transition-colors"
                      style={{
                        backgroundColor: isCurrentMatch
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-surface)',
                        border: `1px solid ${
                          isCurrentMatch
                            ? 'var(--text-primary)'
                            : 'var(--border-subtle)'
                        }`,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyInterfacePreset(preset)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: themeOpt.swatchColor,
                            border: `1.5px solid ${themeOpt.swatchBorder}`,
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[12px] font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {preset.name}
                          </div>
                          <div
                            className="truncate text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {themeOpt.label} · {preset.fontSize}px ·{' '}
                            {preset.pageWidthMode === 'auto'
                              ? '自动填充'
                              : `${preset.pageWidth}px`}
                          </div>
                        </div>
                      </button>

                      {interfacePresets.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => {
                            deleteInterfacePreset(preset.id);
                            showToast(`已移除预设「${preset.name}」`);
                          }}
                          title="删除此预设"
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
                onSubmit={handleSaveCurrentPreset}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="当前布局存为新预设…"
                  className="min-w-0 flex-1 rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  <Save className="h-3 w-3" />
                  保存
                </button>
              </form>
            </div>

            {/* 1.5 字体作用范围（正文 / 要素标题 / 全站界面） */}
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span
                  className="text-[11px] font-medium tracking-[0.04em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  字体作用范围
                </span>
                <span
                  className="text-[10.5px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  含外部与系统字体
                </span>
              </div>
              <div
                className="grid grid-cols-3 gap-1 rounded-[10px] p-1"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {(
                  [
                    { id: 'editor', label: '仅写作正文' },
                    { id: 'literary', label: '正文+要素标题' },
                    { id: 'global', label: '全站界面统一' },
                  ] as const
                ).map((opt) => {
                  const active = fontScope === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFontScope(opt.id);
                        showToast(`字体作用范围已切换为「${opt.label}」`);
                      }}
                      className="cursor-pointer rounded-[7px] py-1.5 text-[11px] font-medium transition-colors"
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
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. 内置文艺字体预设 */}
            <div className="mb-3">
              <div
                className="mb-2 text-[11px] font-medium tracking-[0.04em]"
                style={{ color: 'var(--text-muted)' }}
              >
                内置字体风格
              </div>
              <div className="grid grid-cols-2 gap-2">
                {BUILTIN_FONT_PRESETS.map((preset) => {
                  const isActive =
                    fontMode === 'preset' && presetId === preset.id;
                  return (
                    <motion.button
                      key={preset.id}
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => selectPreset(preset.id)}
                      className="relative flex cursor-pointer flex-col items-start rounded-[12px] px-3 py-2.5 text-left transition-colors"
                      style={{
                        backgroundColor: isActive
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                        border: `1px solid ${isActive ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                      }}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span
                          className="text-[14px] font-semibold"
                          style={{
                            fontFamily: preset.stack,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {preset.label}
                        </span>
                        {isActive ? (
                          <Check
                            className="h-3.5 w-3.5"
                            style={{ color: 'var(--color-loc)' }}
                          />
                        ) : null}
                      </div>
                      <span
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {preset.subtitle}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* 3. 导入外部字体文件 (.ttf / .otf / .woff / .woff2) */}
            <div
              className="mb-3 rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  外部字体文件（自动持久化）
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  TTF / OTF / WOFF2
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />

              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-medium transition-colors disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px dashed var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                {isImporting ? '正在载入外部字体…' : '导入本地外部字体文件'}
              </motion.button>

              {importedFonts.length > 0 ? (
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {importedFonts.map((font) => {
                    const isActive =
                      fontMode === 'imported' &&
                      importedFontFileName === font.fileName;
                    const previewFamily = quoteFontFamily(
                      makeImportedCssFamily(font.fileName),
                    );
                    return (
                      <div
                        key={font.fileName}
                        role="button"
                        tabIndex={0}
                        onClick={() => selectImportedFont(font.fileName)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectImportedFont(font.fileName);
                          }
                        }}
                        className="group flex cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 transition-colors"
                        style={{
                          backgroundColor: isActive
                            ? 'var(--bg-subtle)'
                            : 'var(--bg-surface)',
                          border: `1px solid ${isActive ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[13px] font-medium"
                            style={{
                              fontFamily: previewFamily,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {font.familyName}
                          </div>
                          <div
                            className="text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            .{font.format.toUpperCase()} ·{' '}
                            {formatBytes(font.sizeBytes)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {isActive ? (
                            <Check
                              className="h-3.5 w-3.5"
                              style={{ color: 'var(--color-loc)' }}
                            />
                          ) : null}
                          <button
                            type="button"
                            onClick={(e) =>
                              void handleDeleteFont(
                                e,
                                font.fileName,
                                font.familyName,
                              )
                            }
                            title="删除此导入字体"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md opacity-70 transition-opacity hover:opacity-100"
                            style={{ color: 'var(--danger-color)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {/* 4. 使用本机已安装外部字体名称 */}
            <div
              className="rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  本机已安装字体
                </span>
                <button
                  type="button"
                  disabled={isScanningSystem}
                  onClick={() => void handleScanSystemFonts()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Search className="h-2.5 w-2.5" />
                  {isScanningSystem ? '扫描中…' : '读取本机列表'}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  list="inkisle-system-fonts-datalist"
                  value={systemInput}
                  onChange={(e) => setSystemInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplySystemFont();
                    }
                  }}
                  placeholder="如：LXGW WenKai / 思源宋体 CN"
                  className="min-w-0 flex-1 rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: `1px solid ${fontMode === 'system' ? 'var(--text-primary)' : 'var(--border-subtle)'}`,
                    color: 'var(--text-primary)',
                  }}
                />
                <datalist id="inkisle-system-fonts-datalist">
                  {systemFonts.map((family) => (
                    <option key={family} value={family} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={handleApplySystemFont}
                  className="shrink-0 cursor-pointer rounded-[10px] px-3 py-1.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  应用
                </button>
              </div>
              {fontMode === 'system' && systemFontName ? (
                <div
                  className="mt-1.5 flex items-center gap-1 text-[11px]"
                  style={{ color: 'var(--color-loc)' }}
                >
                  <Check className="h-3 w-3" />
                  当前已应用系统字体：{systemFontName}
                </div>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
