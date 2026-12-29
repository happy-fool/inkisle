import { lazy, Suspense, useCallback, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { AnimatePresence, motion } from 'framer-motion';
import { MiniWindowBar } from '@/app/MiniWindowBar';
import { MobileBottomNav } from '@/app/MobileBottomNav';
import { ThemeProvider } from '@/app/ThemeProvider';
import { ToastBanner } from '@/app/ToastBanner';
import { TopNav } from '@/app/TopNav';
import { TrashFlyOverlay } from '@/app/TrashFlyOverlay';
import { RightDrawer } from '@/features/drawer/RightDrawer';
import { ChapterSidebar } from '@/features/editor/ChapterSidebar';
import { ImmersiveEditor } from '@/features/editor/ImmersiveEditor';
import { isTauriRuntime } from '@/lib/device';
import { EASE_INK } from '@/lib/motion';
import { useBoardStageStore } from '@/stores/boardStageStore';
import { useBoardStylePresetStore } from '@/stores/boardStylePresetStore';
import { useBookStore } from '@/stores/bookStore';
import { useCodexMetaStore } from '@/stores/codexMetaStore';
import { useEntityLinkStore } from '@/stores/entityLinkStore';
import {
  flushInspirationBoardPersist,
  useInspirationBoardStore,
} from '@/stores/inspirationBoardStore';
import { flushPendingMapDrawing, useMapDrawingStore } from '@/stores/mapDrawingStore';
import { flushKvWrites } from '@/db/kvBridge';
import { useMultiBoardStore } from '@/stores/multiBoardStore';
import { useMultiMapStore } from '@/stores/multiMapStore';
import { useSnapshotPolicyStore } from '@/stores/snapshotPolicyStore';
import { disposeSyncTimers, useSyncStore } from '@/stores/syncStore';
import { MINI_SIZE_PRESETS, useUiStore } from '@/stores/uiStore';
import { useUpdateStore } from '@/stores/updateStore';
import type { WorkspaceMode } from '@/types/schema';

const MODE_ORDER: Record<WorkspaceMode, number> = {
  write: 0,
  outline: 1,
  codex: 2,
  board: 3,
  map: 4,
};

const loadOutlineView = () => import('@/features/outline/OutlineView');
const loadCodexView = () => import('@/features/codex/CodexView');
const loadWhiteboardView = () => import('@/features/whiteboard/WhiteboardView');
const loadWorldMapView = () => import('@/features/worldmap/WorldMapView');

const OutlineView = lazy(() =>
  loadOutlineView().then((m) => ({ default: m.OutlineView })),
);
const CodexView = lazy(() =>
  loadCodexView().then((m) => ({ default: m.CodexView })),
);
const WhiteboardView = lazy(() =>
  loadWhiteboardView().then((m) => ({ default: m.WhiteboardView })),
);
const WorldMapView = lazy(() =>
  loadWorldMapView().then((m) => ({ default: m.WorldMapView })),
);
const BookshelfModal = lazy(() =>
  import('@/app/BookshelfModal').then((m) => ({
    default: m.BookshelfModal,
  })),
);
const ThemeModal = lazy(() =>
  import('@/app/ThemeModal').then((m) => ({
    default: m.ThemeModal,
  })),
);
const ExportModal = lazy(() =>
  import('@/features/export/ExportModal').then((m) => ({
    default: m.ExportModal,
  })),
);
const SyncModal = lazy(() =>
  import('@/features/sync/SyncModal').then((m) => ({
    default: m.SyncModal,
  })),
);
const SearchReplaceModal = lazy(() =>
  import('@/features/editor/SearchReplaceModal').then((m) => ({
    default: m.SearchReplaceModal,
  })),
);
const TrashModal = lazy(() =>
  import('@/features/trash/TrashModal').then((m) => ({
    default: m.TrashModal,
  })),
);
const AiStudioModal = lazy(() =>
  import('@/features/ai/AiStudioModal').then((m) => ({
    default: m.AiStudioModal,
  })),
);
const AboutModal = lazy(() =>
  import('@/app/AboutModal').then((m) => ({
    default: m.AboutModal,
  })),
);
const SettingsModal = lazy(() =>
  import('@/app/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  })),
);

function ViewLoadingFallback() {
  return (
    <div className="paper-grain flex flex-1 flex-col items-center justify-center gap-2.5">
      <span className="breath-dot" />
      <span
        className="font-serif-literary text-[13px] tracking-[0.06em]"
        style={{ color: 'var(--text-muted)' }}
      >
        正在铺展画布…
      </span>
    </div>
  );
}

export function App() {
  const isHydrated = useBookStore((state) => state.isHydrated);
  const loadError = useBookStore((state) => state.loadError);
  const hydrate = useBookStore((state) => state.hydrate);

  const activeMode = useUiStore((state) => state.activeMode);
  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const focusMode = useUiStore((state) => state.focusMode);
  const focusNavPeeking = useUiStore((state) => state.focusNavPeeking);
  const miniMode = useUiStore((state) => state.miniMode);
  const toggleFocusMode = useUiStore((state) => state.toggleFocusMode);
  const setFocusNavPeeking = useUiStore((state) => state.setFocusNavPeeking);
  const setMiniModeState = useUiStore((state) => state.setMiniModeState);
  const bookshelfModalOpen = useUiStore((state) => state.bookshelfModalOpen);
  const setBookshelfModalOpen = useUiStore(
    (state) => state.setBookshelfModalOpen,
  );
  const themeModalOpen = useUiStore((state) => state.themeModalOpen);
  const setThemeModalOpen = useUiStore((state) => state.setThemeModalOpen);
  const exportModalOpen = useUiStore((state) => state.exportModalOpen);
  const setExportModalOpen = useUiStore((state) => state.setExportModalOpen);
  const syncModalOpen = useUiStore((state) => state.syncModalOpen);
  const setSyncModalOpen = useUiStore((state) => state.setSyncModalOpen);
  const searchModalOpen = useUiStore((state) => state.searchModalOpen);
  const setSearchModalOpen = useUiStore((state) => state.setSearchModalOpen);
  const trashModalOpen = useUiStore((state) => state.trashModalOpen);
  const setTrashModalOpen = useUiStore((state) => state.setTrashModalOpen);
  const aiModalOpen = useUiStore((state) => state.aiModalOpen);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const aboutModalOpen = useUiStore((state) => state.aboutModalOpen);
  const setAboutModalOpen = useUiStore((state) => state.setAboutModalOpen);
  const settingsModalOpen = useUiStore((state) => state.settingsModalOpen);
  const setSettingsModalOpen = useUiStore(
    (state) => state.setSettingsModalOpen,
  );
  const showToast = useUiStore((state) => state.showToast);

  const initSyncEngine = useSyncStore((state) => state.initSyncEngine);

  const prevModeRef = useRef<WorkspaceMode>(activeMode);
  const modeDirectionRef = useRef<number>(1);
  if (prevModeRef.current !== activeMode) {
    modeDirectionRef.current =
      MODE_ORDER[activeMode] >= MODE_ORDER[prevModeRef.current] ? 1 : -1;
    prevModeRef.current = activeMode;
  }
  const modeDir = modeDirectionRef.current;

  const flushEditorRef = useRef<() => Promise<boolean>>(async () => true);

  const handleRegisterFlush = useCallback((flushFn: () => Promise<boolean>) => {
    flushEditorRef.current = flushFn;
  }, []);

  const handleBeforeSwitchChapter = useCallback(async () => {
    const ok = await flushEditorRef.current();
    const policy = useSnapshotPolicyStore.getState();
    const curChapterId = useBookStore.getState().activeChapterId;
    if (policy.enabled && policy.snapshotOnChapterSwitch && curChapterId) {
      void useBookStore
        .getState()
        .createAutoSnapshotIfNeeded(curChapterId, { ignoreInterval: true });
    }
    return ok;
  }, []);
  const handleManualSave = useCallback(async () => {
    if (await flushEditorRef.current()) showToast('已立即保存至本地');
  }, [showToast]);

  const isDesktopTauriApp =
    isTauriRuntime() &&
    typeof navigator !== 'undefined' &&
    !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const handleEnterMiniMode = useCallback(async () => {
    const bookState = useBookStore.getState();
    const curChapter = bookState.chapters.find(
      (c) => c.id === bookState.activeChapterId,
    );
    const uiState = useUiStore.getState();
    const preset =
      MINI_SIZE_PRESETS.find((p) => p.id === uiState.miniSizePreset) ??
      MINI_SIZE_PRESETS[1]!;

    setMiniModeState(true, { baseWords: curChapter?.wordCount ?? 0 });

    if (isDesktopTauriApp) {
      try {
        await invoke('window_enter_mini_mode', {
          width: preset.width,
          height: preset.height,
          alwaysOnTop: uiState.miniAlwaysOnTop,
        });
      } catch {
        // 原生窗口操作失败时仍保留极简稿纸界面
      }
      showToast('已进入极简小窗写作（顶栏可拖动与置顶，按 Esc 还原）');
    } else {
      showToast('已进入极简纯粹写作模式（按 Esc 或点右上角还原）');
    }
  }, [isDesktopTauriApp, setMiniModeState, showToast]);

  const handleExitMiniMode = useCallback(async () => {
    if (isDesktopTauriApp) {
      try {
        await invoke('window_exit_mini_mode');
      } catch {
        // 忽略窗口还原失败
      }
    }
    setMiniModeState(false, { restoreSidebars: isDesktopTauriApp });
    showToast('已还原完整写作窗口');
  }, [isDesktopTauriApp, setMiniModeState, showToast]);

  useEffect(() => {
    let cancelled = false;
    const flushCanvas = () => {
      flushPendingMapDrawing();
      flushInspirationBoardPersist();
      void flushKvWrites();
    };
    const handleVisibility = () => {
      if (document.hidden) flushCanvas();
    };
    const handleResize = (event: MediaQueryListEvent) => {
      if (!event.matches) return;
      const ui = useUiStore.getState();
      ui.toggleRightDrawer(false);
      ui.toggleLeftSidebar(false);
    };
    const narrow = window.matchMedia('(max-width: 767.98px)');
    narrow.addEventListener('change', handleResize);
    window.addEventListener('pagehide', flushCanvas);
    document.addEventListener('visibilitychange', handleVisibility);
    let syncDelayTimer: ReturnType<typeof setTimeout> | null = null;
    let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
    void hydrate().then(() => {
      if (cancelled) return;
      // 从桌面端 SQLite `app_kv` 表同步阶段、双链、多白板、多地图与手绘底图权威数据
      void Promise.all([
        useBoardStageStore.getState().hydrateFromSqlite(),
        useCodexMetaStore.getState().hydrateFromSqlite(),
        useEntityLinkStore.getState().hydrateFromSqlite(),
        useMultiBoardStore.getState().hydrateFromSqlite(),
        useMultiMapStore.getState().hydrateFromSqlite(),
        useMapDrawingStore.getState().hydrateFromSqlite(),
        useInspirationBoardStore.getState().hydrateFromSqlite(),
        useBoardStylePresetStore.getState().hydrateFromSqlite(),
        useSnapshotPolicyStore.getState().hydrateFromSqlite(),
      ]);
      // 分批预热，避开首屏后用户开始输入时同时解析四套视图。
      const views = [loadOutlineView, loadCodexView, loadWhiteboardView, loadWorldMapView];
      const prefetch = () => {
        if (cancelled || !views.length) return;
        if (!document.hidden) void views.shift()?.().catch(() => undefined);
        prefetchTimer = setTimeout(prefetch, document.hidden ? 3000 : 350);
      };
      prefetchTimer = setTimeout(prefetch, 650);
      // 延迟 700ms 再启动局域网发现，让主写作区首屏零阻塞秒开
      syncDelayTimer = setTimeout(() => {
        void initSyncEngine();
      }, 700);
    });
    return () => {
      cancelled = true;
      narrow.removeEventListener('change', handleResize);
      window.removeEventListener('pagehide', flushCanvas);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (prefetchTimer) {
        clearTimeout(prefetchTimer);
      }
      if (syncDelayTimer) {
        clearTimeout(syncDelayTimer);
      }
      disposeSyncTimers();
    };
  }, [hydrate, initSyncEngine]);

  // 定时自动快照保护（按用户设置的间隔与字数阈值静默执行，无改动不落盘）
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      const chapterId = useBookStore.getState().activeChapterId;
      if (!chapterId) return;
      void useBookStore.getState().createAutoSnapshotIfNeeded(chapterId);
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  // 启动后延迟 3.5 秒静默读取版本并检查 GitHub Releases 更新（不阻塞首屏启动）
  useEffect(() => {
    void useUpdateStore.getState().initVersion();
    const timer = setTimeout(() => {
      const upd = useUpdateStore.getState();
      if (upd.autoCheckEnabled) {
        void upd.checkForUpdates(true);
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, []);

  // 全局快捷键：Cmd/Ctrl+1/2/3/4/5 切换五态，Cmd/Ctrl+S 保存，Cmd/Ctrl+F/H 检索替换，Cmd/Ctrl+Shift+F 专注模式
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const ui = useUiStore.getState();
        if (ui.syncModalOpen) {
          setSyncModalOpen(false);
          return;
        }
        if (ui.exportModalOpen) {
          setExportModalOpen(false);
          return;
        }
        if (ui.searchModalOpen) {
          setSearchModalOpen(false);
          return;
        }
        if (ui.trashModalOpen) {
          setTrashModalOpen(false);
          return;
        }
        if (ui.aiModalOpen) {
          setAiModalOpen(false);
          return;
        }
        if (ui.settingsModalOpen) {
          setSettingsModalOpen(false);
          return;
        }
        if (ui.aboutModalOpen) {
          setAboutModalOpen(false);
          return;
        }
        if (ui.bookshelfModalOpen) {
          setBookshelfModalOpen(false);
          return;
        }
        if (ui.themeModalOpen) {
          setThemeModalOpen(false);
          return;
        }
        if (ui.miniMode) {
          void handleExitMiniMode();
          return;
        }
        if (ui.focusMode) {
          toggleFocusMode(false);
          showToast('已退出专注模式，两侧栏已自动恢复');
          return;
        }
      }

      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      const key = event.key.toLowerCase();
      if (event.shiftKey && key === 'm') {
        event.preventDefault();
        if (useUiStore.getState().miniMode) {
          void handleExitMiniMode();
        } else {
          void handleEnterMiniMode();
        }
        return;
      }
      if (useUiStore.getState().miniMode) {
        if (key === 's') {
          event.preventDefault();
          void handleManualSave();
        } else if (!event.shiftKey && (key === 'f' || key === 'h')) {
          event.preventDefault();
          setSearchModalOpen(true);
        }
        return;
      }
      if (key === '1') {
        event.preventDefault();
        setActiveMode('write');
      } else if (key === '2') {
        event.preventDefault();
        setActiveMode('outline');
      } else if (key === '3') {
        event.preventDefault();
        setActiveMode('codex');
      } else if (key === '4') {
        event.preventDefault();
        setActiveMode('board');
      } else if (key === '5') {
        event.preventDefault();
        setActiveMode('map');
      } else if (key === ',') {
        event.preventDefault();
        setSettingsModalOpen(true, 'toolbar');
      } else if (key === 's') {
        event.preventDefault();
        void handleManualSave();
      } else if (event.shiftKey && key === 'f') {
        event.preventDefault();
        const next = !useUiStore.getState().focusMode;
        toggleFocusMode(next);
        showToast(
          next
            ? '已进入专注写作模式（按 Esc 退出并恢复两侧栏）'
            : '已退出专注模式，两侧栏已自动恢复',
        );
      } else if (!event.shiftKey && (key === 'f' || key === 'h')) {
        event.preventDefault();
        setSearchModalOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleEnterMiniMode,
    handleExitMiniMode,
    handleManualSave,
    setExportModalOpen,
    setSyncModalOpen,
    setActiveMode,
    setBookshelfModalOpen,
    setSearchModalOpen,
    setThemeModalOpen,
    setTrashModalOpen,
    setAiModalOpen,
    setAboutModalOpen,
    setSettingsModalOpen,
    showToast,
    toggleFocusMode,
  ]);

  return (
    <ThemeProvider>
      <div
        className="relative flex h-[100dvh] w-screen flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-base)',
          color: 'var(--text-primary)',
          border:
            miniMode && isDesktopTauriApp
              ? '1px solid var(--border-strong)'
              : undefined,
        }}
      >
        {/* 专注模式顶部唤出感应区 */}
        {focusMode && !miniMode ? (
          <div
            onMouseEnter={() => setFocusNavPeeking(true)}
            className="fixed top-0 right-0 left-0 z-40 h-4"
          />
        ) : null}

        {/* 专注模式右上角轻柔退出胶囊（含一键缩为极简小窗） */}
        <AnimatePresence>
          {focusMode && !miniMode && !focusNavPeeking ? (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24 }}
              className="fixed top-3.5 right-4 z-40 flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => void handleEnterMiniMode()}
                className="cursor-pointer rounded-full px-3 py-1.5 text-[12px] backdrop-blur-md transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-glass)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-secondary)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                极简小窗
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleFocusMode(false);
                  showToast('已退出专注模式，两侧栏已自动恢复');
                }}
                className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] backdrop-blur-md transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--bg-glass)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-secondary)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                退出专注模式 (ESC)
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 极简小窗微顶栏 / 标准顶部毛玻璃导航栏 */}
        {miniMode ? (
          <MiniWindowBar
            onManualSave={handleManualSave}
            onExitMiniMode={() => void handleExitMiniMode()}
            onBeforeSwitchChapter={handleBeforeSwitchChapter}
          />
        ) : (
          <TopNav
            onManualSave={handleManualSave}
            onEnterMiniMode={() => void handleEnterMiniMode()}
          />
        )}

        {/* 主工作区 */}
        {!isHydrated ? (
          <div className="paper-grain flex flex-1 flex-col items-center justify-center gap-3">
            {loadError ? (
              <div
                className="rounded-2xl px-6 py-4 text-center text-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--danger-color)',
                }}
              >
                <p className="m-0 font-medium">本地数据库初始化失败</p>
                <p
                  className="mt-1 mb-3 text-xs"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => void hydrate()}
                  className="cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  重试加载
                </button>
              </div>
            ) : (
              <>
                <span className="breath-dot" />
                <span
                  className="font-serif-literary text-[13px] tracking-[0.08em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  正在研墨载入本地书稿…
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="relative flex flex-1 overflow-hidden">
            <ChapterSidebar onBeforeSwitchChapter={handleBeforeSwitchChapter} />

            {/* 写作编辑器常驻保活：切换回写作区 0ms 瞬切，不重复冷启动 TipTap/ProseMirror */}
            <div
              className="flex-1 overflow-hidden"
              style={{
                display: activeMode === 'write' ? 'flex' : 'none',
              }}
            >
              <ImmersiveEditor onRegisterFlush={handleRegisterFlush} />
            </div>

            {activeMode !== 'write' ? (
              <motion.div
                key={`view-${activeMode}`}
                initial={{ opacity: 0, x: modeDir * 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.16, ease: EASE_INK }}
                className="flex flex-1 overflow-hidden"
              >
                <Suspense fallback={<ViewLoadingFallback />}>
                  {activeMode === 'outline' ? (
                    <OutlineView
                      onBeforeSwitchChapter={handleBeforeSwitchChapter}
                    />
                  ) : activeMode === 'codex' ? (
                    <CodexView
                      onBeforeSwitchChapter={handleBeforeSwitchChapter}
                    />
                  ) : activeMode === 'board' ? (
                    <WhiteboardView />
                  ) : (
                    <WorldMapView
                      onBeforeSwitchChapter={handleBeforeSwitchChapter}
                    />
                  )}
                </Suspense>
              </motion.div>
            ) : null}
            <RightDrawer onBeforeSwitchChapter={handleBeforeSwitchChapter} />
          </div>
        )}

        {/* 移动端底部五态导航（极简小窗时隐藏） */}
        {!miniMode ? <MobileBottomNav /> : null}

        {/* 懒加载大型弹窗 */}
        <Suspense fallback={null}>
          <AnimatePresence>
            {bookshelfModalOpen ? (
              <BookshelfModal
                key="BookshelfModal"
                open={bookshelfModalOpen}
                onClose={() => setBookshelfModalOpen(false)}
                onBeforeSwitchBook={handleBeforeSwitchChapter}
              />
            ) : null}
            {themeModalOpen ? (
              <ThemeModal
                key="ThemeModal"
                open={themeModalOpen}
                onClose={() => setThemeModalOpen(false)}
              />
            ) : null}
            {exportModalOpen ? (
              <ExportModal
                key="ExportModal"
                open={exportModalOpen}
                onClose={() => setExportModalOpen(false)}
              />
            ) : null}
            {syncModalOpen ? (
              <SyncModal
                key="SyncModal"
                open={syncModalOpen}
                onClose={() => setSyncModalOpen(false)}
              />
            ) : null}
            {searchModalOpen ? (
              <SearchReplaceModal
                key="SearchReplaceModal"
                open={searchModalOpen}
                onClose={() => setSearchModalOpen(false)}
                onBeforeSwitchChapter={handleBeforeSwitchChapter}
              />
            ) : null}
            {trashModalOpen ? (
              <TrashModal
                key="TrashModal"
                open={trashModalOpen}
                onClose={() => setTrashModalOpen(false)}
              />
            ) : null}
            {aiModalOpen ? (
              <AiStudioModal
                key="AiStudioModal"
                open={aiModalOpen}
                onClose={() => setAiModalOpen(false)}
              />
            ) : null}
            {aboutModalOpen ? (
              <AboutModal
                key="AboutModal"
                open={aboutModalOpen}
                onClose={() => setAboutModalOpen(false)}
              />
            ) : null}
            {settingsModalOpen ? (
              <SettingsModal
                key="SettingsModal"
                open={settingsModalOpen}
                onClose={() => setSettingsModalOpen(false)}
                onManualSave={handleManualSave}
              />
            ) : null}
          </AnimatePresence>
        </Suspense>

        {/* 揉纸飞入回收站动效层 */}
        <TrashFlyOverlay />

        {/* 轻柔悬浮提示 */}
        <ToastBanner />
      </div>
    </ThemeProvider>
  );
}
