import { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpDown,
  BookMarked,
  Check,
  ExternalLink,
  HardDrive,
  Info,
  LayoutGrid,
  Palette,
  PenLine,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { THEME_OPTIONS } from '@/app/themes';
import {
  APP_NAME,
  getRuntimePlatformLabel,
  GITHUB_REPO_URL,
  openExternalUrl,
} from '@/lib/appMeta';
import { BUILTIN_FONT_PRESETS } from '@/lib/fontManager';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useBookStore } from '@/stores/bookStore';
import {
  SAVE_POLICY_OPTIONS,
  useSavePolicyStore,
} from '@/stores/savePolicyStore';
import {
  SNAPSHOT_DELTA_OPTIONS,
  SNAPSHOT_INTERVAL_OPTIONS,
  SNAPSHOT_LIMIT_OPTIONS,
  useSnapshotPolicyStore,
} from '@/stores/snapshotPolicyStore';
import { useSyncStore } from '@/stores/syncStore';
import {
  useTypographyStore,
  type FontScopeMode,
} from '@/stores/typographyStore';
import {
  MINI_SIZE_PRESETS,
  TOOLBAR_ITEM_META,
  useUiStore,
  type InlineHighlightStyle,
  type SettingsTabId,
  type ToolbarItemMeta,
} from '@/stores/uiStore';
import { useUpdateStore } from '@/stores/updateStore';
import type { ThemeId } from '@/types/schema';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onManualSave: () => void;
}

const NAV_TABS: ReadonlyArray<{
  id: SettingsTabId;
  label: string;
  desc: string;
  Icon: typeof Settings;
}> = [
  { id: 'toolbar', label: '顶栏按钮', desc: '自定义显隐', Icon: LayoutGrid },
  { id: 'appearance', label: '外观排版', desc: '主题与字体', Icon: Palette },
  { id: 'writing', label: '写作标注', desc: '高亮与专注', Icon: PenLine },
  { id: 'storage', label: '保存快照', desc: '护盘与备份', Icon: HardDrive },
  { id: 'integrations', label: '工具中心', desc: 'AI 同步导入', Icon: Sparkles },
  { id: 'about', label: '关于更新', desc: '版本与仓库', Icon: Info },
];

const TOOLBAR_GROUPS: ReadonlyArray<{
  id: ToolbarItemMeta['group'];
  title: string;
  hint: string;
}> = [
  { id: 'writing', title: '写作与检索工具', hint: '常用写作辅助与 AI 入口' },
  { id: 'appearance', title: '外观与氛围', hint: '主题画廊、排版字号与专注白噪音' },
  { id: 'data', title: '协作与数据管理', hint: '跨端同步、导入导出与回收站' },
  { id: 'window', title: '窗口与系统', hint: '极简小窗、专注全屏、关联抽屉与关于页' },
];

const HIGHLIGHT_STYLES: ReadonlyArray<{
  id: InlineHighlightStyle;
  label: string;
  desc: string;
}> = [
  { id: 'classic', label: '原版浅底', desc: '浅底色块 + 彩字底线' },
  { id: 'underline', label: '细线批注', desc: '细彩色底线，正文原色' },
  { id: 'tint', label: '柔光标记', desc: '莫兰迪柔光底纹' },
  { id: 'badge', label: '圆角徽章', desc: '圆点 + 细描边胶囊' },
];

const FONT_SCOPE_OPTIONS: ReadonlyArray<{
  id: FontScopeMode;
  label: string;
}> = [
  { id: 'editor', label: '仅正文' },
  { id: 'literary', label: '正文与标题' },
  { id: 'global', label: '全界面统一' },
];

function SettingToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors"
      style={{
        backgroundColor: checked ? 'var(--text-primary)' : 'var(--border-strong)',
      }}
    >
      <span
        className="h-[18px] w-[18px] rounded-full transition-transform"
        style={{
          backgroundColor: 'var(--bg-surface)',
          transform: checked ? 'translateX(18px)' : 'translateX(0px)',
          boxShadow: 'var(--shadow-sm)',
        }}
      />
    </button>
  );
}

export function SettingsModal({
  open,
  onClose,
  onManualSave,
}: SettingsModalProps) {
  const book = useBookStore((s) => s.book);
  const trashItems = useBookStore((s) => s.trashItems);
  const setTheme = useBookStore((s) => s.setTheme);

  const activeTab = useUiStore((s) => s.settingsModalTab);
  const setSettingsModalOpen = useUiStore((s) => s.setSettingsModalOpen);
  const toolbarVisibility = useUiStore((s) => s.toolbarVisibility);
  const setToolbarItemVisible = useUiStore((s) => s.setToolbarItemVisible);
  const applyToolbarPreset = useUiStore((s) => s.applyToolbarPreset);
  const showInlineHighlights = useUiStore((s) => s.showInlineHighlights);
  const toggleInlineHighlights = useUiStore((s) => s.toggleInlineHighlights);
  const inlineHighlightStyle = useUiStore((s) => s.inlineHighlightStyle);
  const setInlineHighlightStyle = useUiStore((s) => s.setInlineHighlightStyle);
  const showDrawerCardContent = useUiStore((s) => s.showDrawerCardContent);
  const toggleDrawerCardContent = useUiStore((s) => s.toggleDrawerCardContent);
  const typewriterMode = useUiStore((s) => s.typewriterMode);
  const toggleTypewriterMode = useUiStore((s) => s.toggleTypewriterMode);
  const microOutlineOpen = useUiStore((s) => s.microOutlineOpen);
  const toggleMicroOutline = useUiStore((s) => s.toggleMicroOutline);
  const miniAlwaysOnTop = useUiStore((s) => s.miniAlwaysOnTop);
  const setMiniAlwaysOnTop = useUiStore((s) => s.setMiniAlwaysOnTop);
  const miniSizePreset = useUiStore((s) => s.miniSizePreset);
  const setMiniSizePreset = useUiStore((s) => s.setMiniSizePreset);
  const setBookshelfModalOpen = useUiStore((s) => s.setBookshelfModalOpen);
  const setThemeModalOpen = useUiStore((s) => s.setThemeModalOpen);
  const setExportModalOpen = useUiStore((s) => s.setExportModalOpen);
  const setSyncModalOpen = useUiStore((s) => s.setSyncModalOpen);
  const setTrashModalOpen = useUiStore((s) => s.setTrashModalOpen);
  const setAiModalOpen = useUiStore((s) => s.setAiModalOpen);
  const setAboutModalOpen = useUiStore((s) => s.setAboutModalOpen);
  const showToast = useUiStore((s) => s.showToast);

  const fontSize = useTypographyStore((s) => s.fontSize);
  const lineHeight = useTypographyStore((s) => s.lineHeight);
  const pageWidth = useTypographyStore((s) => s.pageWidth);
  const pageWidthMode = useTypographyStore((s) => s.pageWidthMode);
  const presetId = useTypographyStore((s) => s.presetId);
  const fontMode = useTypographyStore((s) => s.fontMode);
  const fontScope = useTypographyStore((s) => s.fontScope);
  const setFontSize = useTypographyStore((s) => s.setFontSize);
  const setLineHeight = useTypographyStore((s) => s.setLineHeight);
  const setPageWidth = useTypographyStore((s) => s.setPageWidth);
  const setPageWidthMode = useTypographyStore((s) => s.setPageWidthMode);
  const selectPreset = useTypographyStore((s) => s.selectPreset);
  const setFontScope = useTypographyStore((s) => s.setFontScope);

  const savePolicyId = useSavePolicyStore((s) => s.policyId);
  const setSavePolicyId = useSavePolicyStore((s) => s.setPolicyId);

  const snapshotEnabled = useSnapshotPolicyStore((s) => s.enabled);
  const snapshotInterval = useSnapshotPolicyStore((s) => s.intervalMinutes);
  const snapshotDelta = useSnapshotPolicyStore((s) => s.minWordDelta);
  const snapshotLimit = useSnapshotPolicyStore((s) => s.maxSnapshotsPerBook);
  const snapshotOnSwitch = useSnapshotPolicyStore(
    (s) => s.snapshotOnChapterSwitch,
  );
  const updateSnapshotPolicy = useSnapshotPolicyStore((s) => s.updatePolicy);

  const syncActive = useSyncStore((s) => s.active);
  const syncPairedCount = useSyncStore((s) => s.pairedCount);

  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const latestVersion = useUpdateStore((s) => s.latestVersion);
  const updateStatus = useUpdateStore((s) => s.status);
  const autoCheckEnabled = useUpdateStore((s) => s.autoCheckEnabled);
  const setAutoCheckEnabled = useUpdateStore((s) => s.setAutoCheckEnabled);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const initVersion = useUpdateStore((s) => s.initVersion);

  useEffect(() => {
    if (!open) return;
    void initVersion();
  }, [open, initVersion]);

  if (!open) return null;

  const currentTheme: ThemeId = book?.theme ?? 'paper';
  const visibleCount = TOOLBAR_ITEM_META.filter(
    (item) => toolbarVisibility[item.key],
  ).length;

  const launchSubModal = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 backdrop-blur-[3px] sm:p-5"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <motion.div
        initial={INK_MODAL_INITIAL}
        animate={INK_MODAL_ANIMATE}
        exit={INK_MODAL_EXIT}
        transition={INK_MODAL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[84vh] max-h-[700px] w-full max-w-[860px] flex-col overflow-hidden rounded-[22px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* 顶栏 */}
        <div
          className="flex shrink-0 items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-[10px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Settings className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <div>
              <h2
                className="font-serif-literary m-0 text-[16px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                墨屿设置中心
              </h2>
              <p
                className="m-0 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                分级管理顶栏按钮显隐、主题排版、写作标注、护盘快照与系统工具
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置中心"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体：左侧分级目录 + 右侧内容区 */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* 左侧分级导航 */}
          <nav
            aria-label="设置分类"
            className="flex shrink-0 gap-1 overflow-x-auto px-3 py-2.5 md:w-[196px] md:flex-col md:overflow-y-auto md:px-3 md:py-3.5"
            style={{
              backgroundColor: 'var(--bg-base)',
              borderBottom: '1px solid var(--border-subtle)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            {NAV_TABS.map(({ id, label, desc, Icon }) => {
              const isActive = activeTab === id;
              const showUpdateDot = id === 'about' && updateStatus === 'available';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSettingsModalOpen(true, id)}
                  className="relative flex shrink-0 cursor-pointer items-center gap-2.5 rounded-[12px] px-3 py-2 text-left transition-colors md:w-full"
                  style={{
                    backgroundColor: isActive
                      ? 'var(--bg-surface)'
                      : 'transparent',
                    border: `1px solid ${
                      isActive ? 'var(--border-strong)' : 'transparent'
                    }`,
                    boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                  }}
                >
                  <Icon
                    className="h-4 w-4 shrink-0"
                    style={{
                      color: isActive
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className="flex items-center gap-1.5 text-[12.5px] font-semibold"
                      style={{
                        color: isActive
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      <span>{label}</span>
                      {showUpdateDot ? (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--color-fs)' }}
                        />
                      ) : null}
                    </div>
                    <div
                      className="hidden text-[10.5px] md:block"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* 右侧分级设置内容 */}
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {/* 1. 顶栏按钮显示设置 */}
            {activeTab === 'toolbar' ? (
              <div className="flex flex-col gap-4">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 py-3"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div
                      className="text-[13px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      顶部工具栏按钮自定义（当前显示 {visibleCount} /{' '}
                      {TOOLBAR_ITEM_META.length} 项）
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      隐藏的按钮仍可随时从「设置中心」直接呼出；设置按钮本身始终常驻顶栏。
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        applyToolbarPreset('minimal');
                        showToast('已应用「极简写作」顶栏预设');
                      }}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      极简模式
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyToolbarPreset('all');
                        showToast('已显示全部顶栏按钮');
                      }}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      全部显示
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyToolbarPreset('default');
                        showToast('已恢复默认顶栏按钮布局');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复默认
                    </button>
                  </div>
                </div>

                {TOOLBAR_GROUPS.map((grp) => {
                  const items = TOOLBAR_ITEM_META.filter(
                    (it) => it.group === grp.id,
                  );
                  return (
                    <section key={grp.id} className="flex flex-col gap-2">
                      <div className="flex items-baseline justify-between">
                        <h3
                          className="m-0 text-[12.5px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {grp.title}
                        </h3>
                        <span
                          className="text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {grp.hint}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {items.map((item) => {
                          const enabled = toolbarVisibility[item.key];
                          return (
                            <div
                              key={item.key}
                              className="flex items-center justify-between gap-3 rounded-[12px] px-3.5 py-2.5"
                              style={{
                                backgroundColor: 'var(--bg-base)',
                                border: `1px solid ${
                                  enabled
                                    ? 'var(--border-strong)'
                                    : 'var(--border-subtle)'
                                }`,
                              }}
                            >
                              <div className="min-w-0">
                                <div
                                  className="text-[12.5px] font-medium"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {item.label}
                                </div>
                                <div
                                  className="mt-0.5 truncate text-[11px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {item.desc}
                                </div>
                              </div>
                              <SettingToggle
                                checked={enabled}
                                label={`切换顶栏显示：${item.label}`}
                                onChange={(next) =>
                                  setToolbarItemVisible(item.key, next)
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : null}

            {/* 2. 外观与排版 */}
            {activeTab === 'appearance' ? (
              <div className="flex flex-col gap-5">
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3
                      className="m-0 text-[13px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      文艺主题切换
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        launchSubModal(() => setThemeModalOpen(true))
                      }
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--bg-subtle)]"
                      style={{ color: 'var(--color-lore)' }}
                    >
                      打开完整画廊预览 →
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {THEME_OPTIONS.map((opt) => {
                      const active = currentTheme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void setTheme(opt.id)}
                          className="flex cursor-pointer items-center gap-2 rounded-[12px] px-3 py-2.5 text-left transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-subtle)'
                              : 'var(--bg-base)',
                            border: `1.5px solid ${
                              active
                                ? 'var(--text-primary)'
                                : 'var(--border-subtle)'
                            }`,
                          }}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full"
                            style={{
                              backgroundColor: opt.swatchColor,
                              border: `1.5px solid ${opt.swatchBorder}`,
                            }}
                          />
                          <span
                            className="truncate text-[12px] font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {opt.label}
                          </span>
                          {active ? (
                            <Check
                              className="ml-auto h-3.5 w-3.5 shrink-0"
                              style={{ color: 'var(--text-primary)' }}
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section
                  className="flex flex-col gap-3.5 rounded-[14px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    <Type
                      className="h-4 w-4"
                      style={{ color: 'var(--text-secondary)' }}
                    />
                    <h3
                      className="m-0 text-[13px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      字体与版面尺寸
                    </h3>
                  </div>

                  {/* 内置字体预设 */}
                  <div className="flex flex-wrap gap-1.5">
                    {BUILTIN_FONT_PRESETS.map((fp) => {
                      const active =
                        fontMode === 'preset' && presetId === fp.id;
                      return (
                        <button
                          key={fp.id}
                          type="button"
                          onClick={() => selectPreset(fp.id)}
                          className="cursor-pointer rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--text-primary)'
                              : 'var(--bg-surface)',
                            color: active
                              ? 'var(--bg-surface)'
                              : 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {fp.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 字体作用范围 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      字体作用范围
                    </span>
                    <div className="flex gap-1">
                      {FONT_SCOPE_OPTIONS.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          onClick={() => setFontScope(sc.id)}
                          className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
                          style={{
                            backgroundColor:
                              fontScope === sc.id
                                ? 'var(--bg-surface)'
                                : 'transparent',
                            border: `1px solid ${
                              fontScope === sc.id
                                ? 'var(--border-strong)'
                                : 'transparent'
                            }`,
                            color:
                              fontScope === sc.id
                                ? 'var(--text-primary)'
                                : 'var(--text-muted)',
                          }}
                        >
                          {sc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 字号 / 行距 / 页宽滑块 */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[12px]">
                        <span style={{ color: 'var(--text-secondary)' }}>
                          正文字号
                        </span>
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {fontSize} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={14}
                        max={26}
                        step={0.5}
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="w-full cursor-pointer accent-[var(--text-primary)]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[12px]">
                        <span style={{ color: 'var(--text-secondary)' }}>
                          段落行距
                        </span>
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {lineHeight.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.6}
                        max={2.6}
                        step={0.05}
                        value={lineHeight}
                        onChange={(e) => setLineHeight(Number(e.target.value))}
                        className="w-full cursor-pointer accent-[var(--text-primary)]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[12px]">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        稿纸页宽
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPageWidthMode('fixed')}
                          className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor:
                              pageWidthMode === 'fixed'
                                ? 'var(--text-primary)'
                                : 'var(--bg-surface)',
                            color:
                              pageWidthMode === 'fixed'
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          固定 {pageWidth}px
                        </button>
                        <button
                          type="button"
                          onClick={() => setPageWidthMode('auto')}
                          className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor:
                              pageWidthMode === 'auto'
                                ? 'var(--text-primary)'
                                : 'var(--bg-surface)',
                            color:
                              pageWidthMode === 'auto'
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          自动填充
                        </button>
                      </div>
                    </div>
                    {pageWidthMode === 'fixed' ? (
                      <input
                        type="range"
                        min={560}
                        max={1040}
                        step={10}
                        value={pageWidth}
                        onChange={(e) => setPageWidth(Number(e.target.value))}
                        className="w-full cursor-pointer accent-[var(--text-primary)]"
                      />
                    ) : null}
                  </div>
                </section>
              </div>
            ) : null}

            {/* 3. 写作与标注 */}
            {activeTab === 'writing' ? (
              <div className="flex flex-col gap-4">
                <section
                  className="flex flex-col gap-3 rounded-[14px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        正文实体与伏笔高亮标注
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        自动识别文中角色、地点与设定词条，点击即可定位关联档案
                      </div>
                    </div>
                    <SettingToggle
                      checked={showInlineHighlights}
                      label="切换正文标注"
                      onChange={(next) => toggleInlineHighlights(next)}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {HIGHLIGHT_STYLES.map((st) => {
                      const active = inlineHighlightStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setInlineHighlightStyle(st.id)}
                          className="cursor-pointer rounded-[11px] px-3 py-2 text-left transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-surface)'
                              : 'transparent',
                            border: `1.5px solid ${
                              active
                                ? 'var(--text-primary)'
                                : 'var(--border-subtle)'
                            }`,
                          }}
                        >
                          <div
                            className="text-[12px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {st.label}
                          </div>
                          <div
                            className="mt-0.5 text-[10.5px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {st.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section
                  className="flex flex-col gap-3 rounded-[14px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        右侧边栏卡片显示具体内容
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        关闭后右侧关联抽屉仅展示词条标题与定位（点击单卡可临时展开），大幅节省侧栏空间
                      </div>
                    </div>
                    <SettingToggle
                      checked={showDrawerCardContent}
                      label="切换右侧边栏卡片显示具体内容"
                      onChange={(next) => toggleDrawerCardContent(next)}
                    />
                  </div>

                  <div
                    className="h-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        打字机居中模式
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        输入时自动将当前光标行保持在视野黄金居中位置
                      </div>
                    </div>
                    <SettingToggle
                      checked={typewriterMode}
                      label="切换打字机居中模式"
                      onChange={(next) => toggleTypewriterMode(next)}
                    />
                  </div>

                  <div
                    className="h-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        章首微大纲卡片
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        在编辑器顶部展示本章大纲摘要、场景地点与剧情阶段
                      </div>
                    </div>
                    <SettingToggle
                      checked={microOutlineOpen}
                      label="切换微大纲卡片"
                      onChange={(next) => toggleMicroOutline(next)}
                    />
                  </div>

                  <div
                    className="h-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />

                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        极简小窗默认置顶
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        进入极简小窗写作时窗口悬浮在最前，方便对照资料码字
                      </div>
                    </div>
                    <SettingToggle
                      checked={miniAlwaysOnTop}
                      label="切换极简小窗置顶"
                      onChange={(next) => setMiniAlwaysOnTop(next)}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span
                      className="text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      极简小窗默认尺寸
                    </span>
                    <div className="flex gap-1.5">
                      {MINI_SIZE_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setMiniSizePreset(p.id)}
                          className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
                          style={{
                            backgroundColor:
                              miniSizePreset === p.id
                                ? 'var(--text-primary)'
                                : 'var(--bg-surface)',
                            color:
                              miniSizePreset === p.id
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                <div
                  className="rounded-[12px] px-3.5 py-2.5 text-[11.5px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  提示：在「设定档案」中输入 <strong>[[</strong> 可像 Obsidian
                  一样实时联想并插入其他角色、地点、设定或章节的双向引用链接，点击词条徽章即可直接跳转，并自动汇入「设定 → 谱系图谱」。
                </div>
              </div>
            ) : null}

            {/* 4. 保存与快照 */}
            {activeTab === 'storage' ? (
              <div className="flex flex-col gap-5">
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3
                      className="m-0 text-[13px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      本地落盘与 SSD 护盘策略
                    </h3>
                    <button
                      type="button"
                      onClick={() => onManualSave()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Save className="h-3 w-3" />
                      立即保存
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {SAVE_POLICY_OPTIONS.map((opt) => {
                      const active = savePolicyId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSavePolicyId(opt.id)}
                          className="cursor-pointer rounded-[12px] p-3 text-left transition-colors"
                          style={{
                            backgroundColor: active
                              ? 'var(--bg-subtle)'
                              : 'var(--bg-base)',
                            border: `1.5px solid ${
                              active
                                ? 'var(--text-primary)'
                                : 'var(--border-subtle)'
                            }`,
                          }}
                        >
                          <div
                            className="text-[12.5px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {opt.label}
                          </div>
                          <div
                            className="mt-1 text-[11px] leading-relaxed"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section
                  className="flex flex-col gap-3 rounded-[14px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div
                        className="text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        自动历史快照备份
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        按时间间隔与字数变化自动留档，防止误改丢稿
                      </div>
                    </div>
                    <SettingToggle
                      checked={snapshotEnabled}
                      label="切换自动快照"
                      onChange={(next) =>
                        updateSnapshotPolicy({ enabled: next })
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1">
                      <span
                        className="text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        快照时间间隔
                      </span>
                      <select
                        value={snapshotInterval}
                        disabled={!snapshotEnabled}
                        onChange={(e) =>
                          updateSnapshotPolicy({
                            intervalMinutes: Number(
                              e.target.value,
                            ) as typeof snapshotInterval,
                          })
                        }
                        className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {SNAPSHOT_INTERVAL_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <span
                        className="text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        最小字数变动
                      </span>
                      <select
                        value={snapshotDelta}
                        disabled={!snapshotEnabled}
                        onChange={(e) =>
                          updateSnapshotPolicy({
                            minWordDelta: Number(
                              e.target.value,
                            ) as typeof snapshotDelta,
                          })
                        }
                        className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {SNAPSHOT_DELTA_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <span
                        className="text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        单书最多保留
                      </span>
                      <select
                        value={snapshotLimit}
                        disabled={!snapshotEnabled}
                        onChange={(e) =>
                          updateSnapshotPolicy({
                            maxSnapshotsPerBook: Number(
                              e.target.value,
                            ) as typeof snapshotLimit,
                          })
                        }
                        className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {SNAPSHOT_LIMIT_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span
                      className="text-[12px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      切换章节时自动创建一份快照
                    </span>
                    <SettingToggle
                      checked={snapshotOnSwitch}
                      label="切换章节自动快照"
                      onChange={(next) =>
                        updateSnapshotPolicy({ snapshotOnChapterSwitch: next })
                      }
                    />
                  </div>
                </section>
              </div>
            ) : null}

            {/* 5. AI 与工具中心 */}
            {activeTab === 'integrations' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    title: 'AI 灵感工坊与模型配置',
                    desc: '起名、大纲灵感、正文续写、地图底图与大模型接口配置',
                    badge: '模型接入',
                    Icon: Sparkles,
                    onClick: () =>
                      launchSubModal(() => setAiModalOpen(true, 'settings')),
                  },
                  {
                    title: '局域网跨端同步',
                    desc: 'Windows 与 Android 手机/平板局域网扫码配对与差异合并',
                    badge:
                      syncPairedCount > 0
                        ? `已连 ${syncPairedCount} 台`
                        : syncActive
                          ? '服务运行中'
                          : '未配对',
                    Icon: RefreshCw,
                    onClick: () => launchSubModal(() => setSyncModalOpen(true)),
                  },
                  {
                    title: '导入与多格式导出',
                    desc: '导出 TXT / Markdown / DOCX / JSON 或导入历史备份',
                    badge: '书稿互通',
                    Icon: ArrowUpDown,
                    onClick: () =>
                      launchSubModal(() => setExportModalOpen(true, 'export')),
                  },
                  {
                    title: '本地书架管理',
                    desc: '切换作品、新建书籍、拖拽排序与管理本地书目',
                    badge: book ? `当前《${book.title}》` : '书架',
                    Icon: BookMarked,
                    onClick: () =>
                      launchSubModal(() => setBookshelfModalOpen(true)),
                  },
                  {
                    title: '回收站与误删恢复',
                    desc: '无损还原近期删除的章节、设定实体、伏笔与剧情阶段',
                    badge: `${trashItems.length} 项可还原`,
                    Icon: Trash2,
                    onClick: () => launchSubModal(() => setTrashModalOpen(true)),
                  },
                ].map(({ title, desc, badge, Icon, onClick }) => (
                  <button
                    key={title}
                    type="button"
                    onClick={onClick}
                    className="flex cursor-pointer flex-col gap-2 rounded-[14px] p-4 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[10px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {badge}
                      </span>
                    </div>
                    <div
                      className="text-[13px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {title}
                    </div>
                    <div
                      className="text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {desc}
                    </div>
                  </button>
                ))}
              </div>
            ) : null}

            {/* 6. 关于与自动更新 */}
            {activeTab === 'about' ? (
              <div className="flex flex-col gap-4">
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="font-serif-literary text-[16px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {APP_NAME}
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                        style={{
                          backgroundColor: 'var(--color-lore-bg)',
                          color: 'var(--color-lore)',
                        }}
                      >
                        v{currentVersion}
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {getRuntimePlatformLabel()}
                      </span>
                    </div>
                    <div
                      className="mt-1 text-[11.5px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {updateStatus === 'available' && latestVersion
                        ? `发现新版本 v${latestVersion}，可前往关于页一键更新`
                        : updateStatus === 'up-to-date'
                          ? '当前已是最新版本'
                          : '支持 GitHub Releases 签名自动更新'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={updateStatus === 'checking'}
                      onClick={() => void checkForUpdates()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          updateStatus === 'checking' ? 'animate-spin' : ''
                        }`}
                      />
                      检查更新
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        launchSubModal(() => setAboutModalOpen(true))
                      }
                      className="cursor-pointer rounded-[10px] px-3 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      打开完整关于页
                    </button>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-3 rounded-[14px] px-4 py-3"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div
                      className="text-[12.5px] font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      启动时静默检测新版本
                    </div>
                    <div
                      className="text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      开启后将在启动数秒后后台检测 GitHub Releases 更新
                    </div>
                  </div>
                  <SettingToggle
                    checked={autoCheckEnabled}
                    label="切换启动自动检测更新"
                    onChange={(next) => setAutoCheckEnabled(next)}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void openExternalUrl(GITHUB_REPO_URL)}
                  className="flex cursor-pointer items-center justify-between rounded-[14px] px-4 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div
                      className="text-[12.5px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      GitHub 开源仓库与 Releases
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {GITHUB_REPO_URL}
                    </div>
                  </div>
                  <ExternalLink
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  />
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
