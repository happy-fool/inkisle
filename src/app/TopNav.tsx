import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpDown,
  BookMarked,
  BookOpen,
  Info,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  PanelLeft,
  PictureInPicture2,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { AmbientSoundPopover } from '@/app/AmbientSoundPopover';
import { NavIconTooltip } from '@/app/NavIconTooltip';
import { SavePolicyPopover } from '@/app/SavePolicyPopover';
import { getThemeOption } from '@/app/themes';
import { TypographyPopover } from '@/app/TypographyPopover';
import { useBookStore } from '@/stores/bookStore';
import { useSyncStore } from '@/stores/syncStore';
import { useUiStore } from '@/stores/uiStore';
import { useUpdateStore } from '@/stores/updateStore';
import type { ThemeId, WorkspaceMode } from '@/types/schema';

const MODE_ITEMS: ReadonlyArray<{
  id: WorkspaceMode;
  label: string;
  shortcut: string;
}> = [
  { id: 'write', label: '写作', shortcut: '1' },
  { id: 'outline', label: '大纲', shortcut: '2' },
  { id: 'codex', label: '设定', shortcut: '3' },
  { id: 'board', label: '白板', shortcut: '4' },
  { id: 'map', label: '地图', shortcut: '5' },
];

const RING_RADIUS = 9;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface TopNavProps {
  onManualSave: () => void;
  onEnterMiniMode: () => void;
}

export function TopNav({ onManualSave, onEnterMiniMode }: TopNavProps) {
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const trashItems = useBookStore((state) => state.trashItems);
  const saveStatus = useBookStore((state) => state.saveStatus);

  const activeMode = useUiStore((state) => state.activeMode);
  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const leftSidebarOpen = useUiStore((state) => state.leftSidebarOpen);
  const toggleLeftSidebar = useUiStore((state) => state.toggleLeftSidebar);
  const rightDrawerOpen = useUiStore((state) => state.rightDrawerOpen);
  const toggleRightDrawer = useUiStore((state) => state.toggleRightDrawer);
  const focusMode = useUiStore((state) => state.focusMode);
  const focusNavPeeking = useUiStore((state) => state.focusNavPeeking);
  const toggleFocusMode = useUiStore((state) => state.toggleFocusMode);
  const setFocusNavPeeking = useUiStore((state) => state.setFocusNavPeeking);
  const setBookshelfModalOpen = useUiStore(
    (state) => state.setBookshelfModalOpen,
  );
  const setThemeModalOpen = useUiStore((state) => state.setThemeModalOpen);
  const setExportModalOpen = useUiStore((state) => state.setExportModalOpen);
  const setSyncModalOpen = useUiStore((state) => state.setSyncModalOpen);
  const setSearchModalOpen = useUiStore((state) => state.setSearchModalOpen);
  const setTrashModalOpen = useUiStore((state) => state.setTrashModalOpen);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const setAboutModalOpen = useUiStore((state) => state.setAboutModalOpen);
  const setSettingsModalOpen = useUiStore(
    (state) => state.setSettingsModalOpen,
  );
  const toolbarVisibility = useUiStore((state) => state.toolbarVisibility);
  const trashPulseNonce = useUiStore((state) => state.trashPulseNonce);
  const showToast = useUiStore((state) => state.showToast);

  const updateStatus = useUpdateStore((state) => state.status);
  const currentVersion = useUpdateStore((state) => state.currentVersion);
  const latestVersion = useUpdateStore((state) => state.latestVersion);
  const hasNewUpdate = updateStatus === 'available';

  const syncActive = useSyncStore((state) => state.active);
  const syncPairedCount = useSyncStore((state) => state.pairedCount);
  const syncBrowserPeers = useSyncStore((state) => state.browserPeerCount);
  const hasPendingSync = useSyncStore((state) => Boolean(state.pendingSync));

  const activeChapter = chapters.find((c) => c.id === activeChapterId) ?? null;
  const chapterWords = activeChapter?.wordCount ?? 0;
  const totalWords = chapters.reduce((sum, ch) => sum + ch.wordCount, 0);
  const goalWords = book?.dailyWordGoal ?? 2000;
  const progressRatio = Math.min(1, goalWords > 0 ? chapterWords / goalWords : 0);
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);
  const currentTheme: ThemeId = book?.theme ?? 'paper';
  const currentThemeOpt = getThemeOption(currentTheme);
  const unresolvedFsCount = foreshadowings.filter(
    (f) => f.status !== 'resolved',
  ).length;

  const navVisible = !focusMode || focusNavPeeking;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileTypoOpen, setMobileTypoOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const saveLabel = { dirty: '待保存', error: '保存失败，请重试', saving: '保存中', saved: '已保存' }[saveStatus];
  const mobileSaveDotColor =
    saveStatus === 'error'
      ? 'var(--danger-color)'
      : saveStatus === 'dirty'
        ? 'var(--color-fs)'
        : 'var(--color-loc)';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [mobileMenuOpen]);

  return (
    <motion.header
      initial={false}
      animate={{
        y: navVisible ? 0 : -64,
        opacity: navVisible ? 1 : 0,
      }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      onMouseLeave={() => {
        if (focusMode) {
          setFocusNavPeeking(false);
        }
      }}
      className={`z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 backdrop-blur-md md:h-[58px] md:px-4 ${
        focusMode ? 'fixed top-0 right-0 left-0' : 'relative'
      }`}
      style={{
        backgroundColor: 'var(--bg-glass)',
        borderBottom: '1px solid var(--border-subtle)',
        pointerEvents: navVisible ? 'auto' : 'none',
      }}
    >
      {/* 左侧：目录开关 + 书架入口 +（平板/桌面端保存策略胶囊） */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 md:flex-none md:gap-2">
        <NavIconTooltip
          label={leftSidebarOpen ? '收起章节目录' : '展开章节目录'}
          align="left"
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.93 }}
            onClick={() => toggleLeftSidebar()}
            aria-label={leftSidebarOpen ? '收起章节目录' : '展开章节目录'}
            className="inline-flex h-[36px] w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] transition-colors md:h-[34px] md:w-[34px]"
            style={{
              color: leftSidebarOpen
                ? 'var(--text-primary)'
                : 'var(--text-secondary)',
              backgroundColor: leftSidebarOpen
                ? 'var(--bg-subtle)'
                : 'transparent',
            }}
          >
            <PanelLeft className="h-[17px] w-[17px]" strokeWidth={1.8} />
          </motion.button>
        </NavIconTooltip>

        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => setBookshelfModalOpen(true)}
          title="打开本地书架（可拖拽排序、新建与切换作品）"
          className="inline-flex min-w-0 max-w-[188px] cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 transition-colors sm:max-w-[230px] md:py-1"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <BookMarked
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: 'var(--color-fs)' }}
          />
          <span className="font-serif-literary truncate text-[13.5px] font-semibold tracking-[0.02em] md:text-[14px]">
            《{book?.title ?? '潮汐与灰烬'}》
          </span>
          {/* 手机端极简落盘状态圆点（不占顶栏宽度） */}
          <span
            aria-label={saveLabel}
            className="h-[6px] w-[6px] shrink-0 rounded-full md:hidden"
            style={{ backgroundColor: mobileSaveDotColor }}
          />
        </motion.button>

        {/* 平板/桌面端：完整本地保存状态与 SSD 护盘策略切换 */}
        {toolbarVisibility.savePolicy ? (
          <div className="hidden md:inline-flex">
            <SavePolicyPopover onManualSave={onManualSave} />
          </div>
        ) : null}
      </div>

      {/* 中央：桌面端弹簧滑动方角分段五态切换器（写作 / 大纲 / 设定 / 白板 / 地图） */}
      <nav
        aria-label="工作空间视图"
        className="relative hidden items-center rounded-[10px] p-[3px] md:inline-flex"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {MODE_ITEMS.map((item) => {
          const isActive = activeMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveMode(item.id)}
              title={`${item.label}（Ctrl/⌘+${item.shortcut}）`}
              className="relative z-10 cursor-pointer rounded-[7px] px-3.5 py-[5px] text-[13px] font-medium transition-colors"
              style={{
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {isActive ? (
                <motion.span
                  layoutId="inkisle-active-mode-pill"
                  transition={{
                    type: 'spring',
                    stiffness: 440, damping: 32,
                    mass: 0.82,
                  }}
                  className="absolute inset-0 -z-10 rounded-[7px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                />
              ) : null}
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* 右侧工具区 */}
      <div className="flex shrink-0 items-center gap-1">
        {/* 字数进度圆环 */}
        {toolbarVisibility.wordProgress ? (
          <div
            className="hidden items-center gap-1.5 rounded-[10px] py-[4px] pr-2.5 pl-2 text-[11px] 2xl:inline-flex"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-muted)',
            }}
            title={`本章 ${chapterWords} 字 / 每日目标 ${goalWords} 字 · 全书共 ${totalWords} 字`}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" className="shrink-0">
              <circle
                cx="12"
                cy="12"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="2.5"
              />
              <motion.circle
                cx="12"
                cy="12"
                r={RING_RADIUS}
                fill="none"
                stroke={
                  progressRatio >= 1 ? 'var(--color-fs)' : 'var(--color-loc)'
                }
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                initial={false}
                animate={{ strokeDashoffset }}
                transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                transform="rotate(-90 12 12)"
              />
            </svg>
            <span
              className="tabular-nums"
              style={{ color: 'var(--text-secondary)', fontWeight: 500 }}
            >
              {chapterWords} 字
            </span>
          </div>
        ) : null}

        {/* 全文搜索替换（平板/桌面直显，手机端收纳于更多菜单） */}
        {toolbarVisibility.search ? (
          <NavIconTooltip label="全文检索替换" shortcut="Ctrl+F">
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setSearchModalOpen(true)}
              aria-label="全文检索与替换"
              className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color: 'var(--text-secondary)',
              }}
            >
              <Search className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* AI 灵感工坊入口（平板/桌面直显，手机端收纳于更多菜单） */}
        {toolbarVisibility.ai ? (
          <NavIconTooltip label="AI 灵感工坊（起名 · 大纲 · 续写 · 底图）">
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setAiModalOpen(true, 'naming')}
              aria-label="打开 AI 灵感工坊"
              className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--color-lore-bg)] md:inline-flex"
              style={{
                color: 'var(--color-lore)',
              }}
            >
              <Sparkles className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 沉浸白噪音氛围（平板/桌面） */}
        {toolbarVisibility.ambient ? <AmbientSoundPopover /> : null}

        {/* 排版与界面预设设置（平板/桌面直显，手机端由更多菜单唤起） */}
        {toolbarVisibility.typography || mobileTypoOpen ? (
          <TypographyPopover
            externalOpen={mobileTypoOpen}
            onExternalClose={() => setMobileTypoOpen(false)}
          />
        ) : null}

        {/* 8 款主题画廊弹窗入口（平板/桌面直显） */}
        {toolbarVisibility.theme ? (
          <NavIconTooltip label={`文艺主题 · ${currentThemeOpt.label}`}>
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setThemeModalOpen(true)}
              aria-label={`切换文艺主题（当前：${currentThemeOpt.label}）`}
              className="relative hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color: 'var(--text-secondary)',
              }}
            >
              <Palette className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
              <span
                className="absolute right-[5px] bottom-[5px] h-[7px] w-[7px] rounded-full"
                style={{
                  backgroundColor: currentThemeOpt.swatchColor,
                  border: `1.5px solid ${currentThemeOpt.swatchBorder}`,
                }}
              />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 分组分隔线：视图工具 | 数据 */}
        {(toolbarVisibility.search ||
          toolbarVisibility.ai ||
          toolbarVisibility.ambient ||
          toolbarVisibility.typography ||
          toolbarVisibility.theme) &&
        (toolbarVisibility.sync ||
          toolbarVisibility.export ||
          toolbarVisibility.trash ||
          toolbarVisibility.about) ? (
          <span
            aria-hidden="true"
            className="mx-0.5 hidden h-4 w-px md:inline-block"
            style={{ backgroundColor: 'var(--border-strong)', opacity: 0.7 }}
          />
        ) : null}

        {/* 局域网同步入口（手机/平板/电脑核心直达按钮，含扫码配对） */}
        {toolbarVisibility.sync ? (
          <NavIconTooltip
            label={
              hasPendingSync
                ? '有待确认的同步内容对比（点击核对并合并）'
                : syncPairedCount > 0 || syncBrowserPeers > 1
                  ? `局域网同步（已连 ${Math.max(syncPairedCount, syncBrowserPeers - 1)} 台）`
                  : '局域网同步与扫码配对'
            }
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setSyncModalOpen(true)}
              aria-label="局域网自动同步"
              className="relative inline-flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:h-[34px] md:w-[34px]"
              style={{
                color: hasPendingSync
                  ? 'var(--color-fs)'
                  : syncActive
                    ? 'var(--color-loc)'
                    : 'var(--text-secondary)',
                backgroundColor: hasPendingSync
                  ? 'var(--color-fs-bg)'
                  : 'transparent',
              }}
            >
              <RefreshCw
                className="h-[16px] w-[16px] md:h-[15px] md:w-[15px]"
                strokeWidth={1.85}
              />
              <span
                className="breath-dot absolute top-[6px] right-[6px]"
                style={{
                  width: hasPendingSync ? '7px' : '5.5px',
                  height: hasPendingSync ? '7px' : '5.5px',
                  backgroundColor: hasPendingSync
                    ? 'var(--color-fs)'
                    : undefined,
                  opacity: hasPendingSync || syncActive ? 1 : 0.35,
                }}
              />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 导入与导出合一入口（平板/桌面直显） */}
        {toolbarVisibility.export ? (
          <NavIconTooltip label="导入与多格式导出">
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setExportModalOpen(true, 'export')}
              aria-label="导入与多格式导出"
              className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color: 'var(--text-secondary)',
              }}
            >
              <ArrowUpDown className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 手机端更多工具溢出菜单（收纳保存、排版字号、主题、搜索、AI、回收站、导入导出，顶栏极简不拥挤） */}
        <div ref={mobileMenuRef} className="relative md:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="更多工具"
            className="inline-flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)]"
            style={{
              color: 'var(--text-secondary)',
              backgroundColor: mobileMenuOpen ? 'var(--bg-subtle)' : 'transparent',
            }}
          >
            <MoreHorizontal className="h-[17px] w-[17px]" />
          </button>
          {mobileMenuOpen ? (
            <div
              className="absolute top-[42px] right-0 z-50 flex w-[186px] flex-col gap-0.5 rounded-[16px] p-1.5 backdrop-blur-xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              {[
                {
                  label: '立即保存（' + saveLabel + '）',
                  Icon: Save,
                  onClick: () => onManualSave(),
                },
                {
                  label: '极简专注写作',
                  Icon: PictureInPicture2,
                  onClick: () => onEnterMiniMode(),
                },
                {
                  label: '排版与字号设置',
                  Icon: Type,
                  onClick: () => setMobileTypoOpen(true),
                },
                {
                  label: `主题 · ${currentThemeOpt.label}`,
                  Icon: Palette,
                  onClick: () => setThemeModalOpen(true),
                },
                {
                  label: '全文检索替换',
                  Icon: Search,
                  onClick: () => setSearchModalOpen(true),
                },
                {
                  label: 'AI 灵感工坊',
                  Icon: Sparkles,
                  onClick: () => setAiModalOpen(true, 'naming'),
                },
                {
                  label:
                    trashItems.length > 0
                      ? `回收站 (${trashItems.length})`
                      : '回收站',
                  Icon: Trash2,
                  onClick: () => setTrashModalOpen(true),
                },
                {
                  label: '导入与导出',
                  Icon: ArrowUpDown,
                  onClick: () => setExportModalOpen(true, 'export'),
                },
                {
                  label: hasNewUpdate
                    ? `关于墨屿 · 新版 v${latestVersion}`
                    : `关于墨屿 · v${currentVersion}`,
                  Icon: Info,
                  onClick: () => setAboutModalOpen(true),
                },
                {
                  label: '分级设置中心',
                  Icon: Settings,
                  onClick: () => setSettingsModalOpen(true, 'toolbar'),
                },
              ].map(({ label, Icon, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onClick();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[12.5px] font-medium hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Icon
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--text-secondary)' }}
                  />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* 回收站入口（平板/桌面直显） */}
        {toolbarVisibility.trash ? (
          <NavIconTooltip
            label={
              trashItems.length > 0
                ? `回收站（${trashItems.length} 项可还原）`
                : '回收站'
            }
          >
            <motion.button
              key={trashPulseNonce ? `trash-${trashPulseNonce}` : 'trash-btn'}
              data-inkisle-trash-btn="1"
              type="button"
              initial={trashPulseNonce ? { scale: 1.24 } : false}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 440, damping: 20 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setTrashModalOpen(true)}
              aria-label="回收站"
              className="relative hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color:
                  trashItems.length > 0
                    ? 'var(--text-primary)'
                    : 'var(--text-secondary)',
              }}
            >
              <Trash2 className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
              {trashItems.length > 0 ? (
                <span
                  className="absolute top-[2px] right-[2px] inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-fs)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  {trashItems.length > 99 ? '99+' : trashItems.length}
                </span>
              ) : null}
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 关于与自动更新入口（平板/桌面可配置显隐） */}
        {toolbarVisibility.about ? (
          <NavIconTooltip
            label={
              hasNewUpdate
                ? `发现新版本 v${latestVersion}（点击查看并更新）`
                : `关于墨屿 · v${currentVersion}`
            }
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => setAboutModalOpen(true)}
              aria-label="关于墨屿与检查更新"
              className="relative hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color: hasNewUpdate
                  ? 'var(--color-fs)'
                  : 'var(--text-secondary)',
                backgroundColor: hasNewUpdate
                  ? 'var(--color-fs-bg)'
                  : 'transparent',
              }}
            >
              <Info className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
              {hasNewUpdate ? (
                <span
                  className="breath-dot absolute top-[5px] right-[5px]"
                  style={{
                    width: '6.5px',
                    height: '6.5px',
                    backgroundColor: 'var(--color-fs)',
                  }}
                />
              ) : null}
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 分组分隔线：数据 | 布局 */}
        <span
          aria-hidden="true"
          className="mx-0.5 hidden h-4 w-px md:inline-block"
          style={{ backgroundColor: 'var(--border-strong)', opacity: 0.7 }}
        />

        {/* 分级设置中心（常驻顶栏，可随时调整按钮显隐与全部设置） */}
        <NavIconTooltip
          label={
            hasNewUpdate && !toolbarVisibility.about
              ? `墨屿设置中心（发现新版本 v${latestVersion}）`
              : '墨屿设置中心（分级设置与顶栏按钮显隐）'
          }
          shortcut="Ctrl+,"
        >
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.93 }}
            onClick={() => setSettingsModalOpen(true, 'toolbar')}
            aria-label="打开墨屿设置中心"
            className="relative hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
            style={{
              color:
                hasNewUpdate && !toolbarVisibility.about
                  ? 'var(--color-fs)'
                  : 'var(--text-secondary)',
            }}
          >
            <Settings className="h-[15.5px] w-[15.5px]" strokeWidth={1.85} />
            {hasNewUpdate && !toolbarVisibility.about ? (
              <span
                className="breath-dot absolute top-[5px] right-[5px]"
                style={{
                  width: '6px',
                  height: '6px',
                  backgroundColor: 'var(--color-fs)',
                }}
              />
            ) : null}
          </motion.button>
        </NavIconTooltip>

        {/* 极简小窗专注写作入口 */}
        {toolbarVisibility.miniMode ? (
          <NavIconTooltip
            label="极简小窗写作（置顶悬浮 · 专注码字）"
            shortcut="Ctrl+Shift+M"
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={onEnterMiniMode}
              aria-label="进入极简小窗专注写作"
              className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] md:inline-flex"
              style={{
                color: 'var(--text-secondary)',
              }}
            >
              <PictureInPicture2
                className="h-[15px] w-[15px]"
                strokeWidth={1.85}
              />
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 专注模式切换 */}
        {toolbarVisibility.focusMode ? (
          <NavIconTooltip
            label={focusMode ? '退出专注模式' : '专注写作模式'}
            shortcut={focusMode ? 'Esc' : 'Ctrl+Shift+F'}
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => {
                const next = !focusMode;
                toggleFocusMode(next);
                showToast(
                  next
                    ? '已进入专注写作模式（按 Esc 退出并恢复两侧栏）'
                    : '已退出专注模式，两侧栏已自动恢复',
                );
              }}
              aria-label={focusMode ? '退出专注模式' : '进入专注写作模式'}
              className="hidden h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-[10px] transition-colors md:inline-flex"
              style={{
                color: focusMode
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
                backgroundColor: focusMode ? 'var(--bg-subtle)' : 'transparent',
              }}
            >
              {focusMode ? (
                <Minimize2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
              ) : (
                <Maximize2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
              )}
            </motion.button>
          </NavIconTooltip>
        ) : null}

        {/* 右侧本章关联提醒抽屉按钮（手机端仅在写作模式显示，保持顶栏极致清爽） */}
        {toolbarVisibility.rightDrawer ? (
          <NavIconTooltip
            label={rightDrawerOpen ? '收起关联抽屉' : '本章关联提醒'}
            align="right"
          >
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.93 }}
              onClick={() => toggleRightDrawer()}
              aria-label={
                rightDrawerOpen ? '收起关联提醒抽屉' : '展开本章关联提醒抽屉'
              }
              className={`relative h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-[10px] transition-colors md:inline-flex md:h-[34px] md:w-[34px] ${
                activeMode === 'write' ? 'inline-flex' : 'hidden'
              }`}
              style={{
                color: rightDrawerOpen
                  ? 'var(--text-primary)'
                  : 'var(--text-secondary)',
                backgroundColor: rightDrawerOpen
                  ? 'var(--bg-subtle)'
                  : 'transparent',
              }}
            >
              <BookOpen className="h-[16px] w-[16px]" strokeWidth={1.8} />
              {unresolvedFsCount > 0 ? (
                <span
                  className="absolute top-[6px] right-[6px] h-[7px] w-[7px] rounded-full"
                  style={{
                    backgroundColor: 'var(--color-fs)',
                    border: '1.5px solid var(--bg-surface)',
                  }}
                />
              ) : null}
            </motion.button>
          </NavIconTooltip>
        ) : null}
      </div>
    </motion.header>
  );
}
