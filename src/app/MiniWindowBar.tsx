import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  AlignCenter,
  ChevronDown,
  Maximize2,
  Pin,
  PinOff,
  Plus,
} from 'lucide-react';
import { isTauriRuntime } from '@/lib/device';
import { useBookStore } from '@/stores/bookStore';
import {
  MINI_SIZE_PRESETS,
  type MiniSizePresetId,
  useUiStore,
} from '@/stores/uiStore';

interface MiniWindowBarProps {
  onManualSave: () => void;
  onExitMiniMode: () => void;
  onBeforeSwitchChapter: () => Promise<boolean>;
}

function isDesktopTauri(): boolean {
  if (!isTauriRuntime() || typeof navigator === 'undefined') return false;
  return !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

type ResizeDir =
  | 'North'
  | 'South'
  | 'East'
  | 'West'
  | 'NorthEast'
  | 'NorthWest'
  | 'SouthEast'
  | 'SouthWest';

const RESIZE_ZONES: ReadonlyArray<{
  dir: ResizeDir;
  className: string;
  cursor: string;
}> = [
  { dir: 'North', className: 'fixed top-0 right-2.5 left-2.5 z-50 h-[4px]', cursor: 'ns-resize' },
  { dir: 'South', className: 'fixed right-2.5 bottom-0 left-2.5 z-50 h-[5px]', cursor: 'ns-resize' },
  { dir: 'West', className: 'fixed top-2.5 bottom-2.5 left-0 z-50 w-[5px]', cursor: 'ew-resize' },
  { dir: 'East', className: 'fixed top-2.5 right-0 bottom-2.5 z-50 w-[5px]', cursor: 'ew-resize' },
  { dir: 'NorthWest', className: 'fixed top-0 left-0 z-50 h-[10px] w-[10px]', cursor: 'nwse-resize' },
  { dir: 'NorthEast', className: 'fixed top-0 right-0 z-50 h-[10px] w-[10px]', cursor: 'nesw-resize' },
  { dir: 'SouthWest', className: 'fixed bottom-0 left-0 z-50 h-[10px] w-[10px]', cursor: 'nesw-resize' },
  { dir: 'SouthEast', className: 'fixed right-0 bottom-0 z-50 h-[12px] w-[12px]', cursor: 'nwse-resize' },
];

export function MiniWindowBar({
  onManualSave,
  onExitMiniMode,
  onBeforeSwitchChapter,
}: MiniWindowBarProps) {
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const saveStatus = useBookStore((state) => state.saveStatus);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const createChapter = useBookStore((state) => state.createChapter);

  const miniAlwaysOnTop = useUiStore((state) => state.miniAlwaysOnTop);
  const setMiniAlwaysOnTop = useUiStore((state) => state.setMiniAlwaysOnTop);
  const miniSizePreset = useUiStore((state) => state.miniSizePreset);
  const setMiniSizePreset = useUiStore((state) => state.setMiniSizePreset);
  const miniSessionBaseWords = useUiStore((state) => state.miniSessionBaseWords);
  const resetMiniSessionWords = useUiStore((state) => state.resetMiniSessionWords);
  const typewriterMode = useUiStore((state) => state.typewriterMode);
  const toggleTypewriterMode = useUiStore((state) => state.toggleTypewriterMode);
  const showToast = useUiStore((state) => state.showToast);

  const [chapterMenuOpen, setChapterMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const desktop = isDesktopTauri();

  const activeChapter =
    chapters.find((ch) => ch.id === activeChapterId) ?? null;
  const chapterWords = activeChapter?.wordCount ?? 0;
  const sessionDelta = chapterWords - miniSessionBaseWords;

  const currentPreset =
    MINI_SIZE_PRESETS.find((p) => p.id === miniSizePreset) ??
    MINI_SIZE_PRESETS[1]!;

  useEffect(() => {
    if (!chapterMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setChapterMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [chapterMenuOpen]);

  const handleDragStart = (event: React.MouseEvent<HTMLElement>) => {
    if (!desktop || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, [data-mini-no-drag="1"]')) return;
    event.preventDefault();
    void invoke('window_start_drag').catch(() => undefined);
  };

  const handleToggleAlwaysOnTop = async () => {
    const next = !miniAlwaysOnTop;
    setMiniAlwaysOnTop(next);
    if (desktop) {
      try {
        await invoke('window_set_mini_always_on_top', { alwaysOnTop: next });
      } catch {
        // 忽略原生置顶失败
      }
    }
    showToast(next ? '小窗已置顶悬浮' : '已取消小窗置顶');
  };

  const handleCycleSizePreset = async () => {
    const idx = MINI_SIZE_PRESETS.findIndex((p) => p.id === miniSizePreset);
    const next = MINI_SIZE_PRESETS[(idx + 1) % MINI_SIZE_PRESETS.length]!;
    setMiniSizePreset(next.id as MiniSizePresetId);
    if (desktop) {
      try {
        await invoke('window_resize_mini', {
          width: next.width,
          height: next.height,
        });
      } catch {
        // 忽略窗口缩放失败
      }
    }
    showToast(`小窗尺寸已切至：${next.label}`);
  };

  const handleSwitchChapter = async (chapterId: string) => {
    setChapterMenuOpen(false);
    if (chapterId === activeChapterId) return;
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    const target = useBookStore
      .getState()
      .chapters.find((c) => c.id === chapterId);
    if (target) {
      resetMiniSessionWords(target.wordCount);
    }
  };

  const handleCreateChapter = async () => {
    setChapterMenuOpen(false);
    if (!(await onBeforeSwitchChapter())) return;
    const created = await createChapter();
    if (created) {
      resetMiniSessionWords(0);
      showToast(`已新建章节：${created.title}`);
    }
  };

  const saveDotColor =
    saveStatus === 'error'
      ? 'var(--danger-color)'
      : saveStatus === 'dirty' || saveStatus === 'saving'
        ? 'var(--color-fs)'
        : 'var(--color-loc)';
  const saveTip = {
    dirty: '有未保存改动（点击立即保存 · Ctrl+S）',
    saving: '正在保存…',
    error: '保存失败，点击重试',
    saved: '已保存（点击手动保存 · Ctrl+S）',
  }[saveStatus];

  return (
    <>
      {/* 桌面端无边框极简小窗 8 向隐形缩放热区 */}
      {desktop
        ? RESIZE_ZONES.map((zone) => (
            <div
              key={zone.dir}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                void getCurrentWindow()
                  .startResizeDragging(zone.dir)
                  .catch(() => undefined);
              }}
              className={zone.className}
              style={{ cursor: zone.cursor }}
            />
          ))
        : null}

      <header
        onMouseDown={handleDragStart}
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('button, [data-mini-no-drag="1"]')) return;
          onExitMiniMode();
        }}
        className="group relative z-30 flex h-[38px] shrink-0 items-center justify-between gap-2 px-3 select-none transition-opacity duration-200"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderBottom: '1px solid var(--border-subtle)',
          cursor: desktop ? 'grab' : 'default',
        }}
      >
        {/* 左侧：保存状态点 + 快速切章胶囊 */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            onClick={onManualSave}
            title={saveTip}
            aria-label={saveTip}
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <span
              className="h-[7px] w-[7px] rounded-full transition-colors"
              style={{ backgroundColor: saveDotColor }}
            />
          </button>

          <div ref={menuRef} className="relative min-w-0" data-mini-no-drag="1">
            <button
              type="button"
              onClick={() => setChapterMenuOpen((v) => !v)}
              title="点击切换章节或新建章节"
              className="inline-flex max-w-[180px] cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)] sm:max-w-[230px]"
              style={{ color: 'var(--text-primary)' }}
            >
              <span className="font-serif-literary truncate">
                {activeChapter?.title || '未命名章节'}
              </span>
              <ChevronDown
                className="h-3 w-3 shrink-0 opacity-60"
                style={{ color: 'var(--text-muted)' }}
              />
            </button>

            {chapterMenuOpen ? (
              <div
                className="absolute top-[30px] left-0 z-50 flex max-h-[280px] w-[230px] flex-col overflow-hidden rounded-[14px] p-1.5 backdrop-blur-xl"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-lg)',
                }}
              >
                <div className="flex items-center justify-between px-2 py-1">
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    快速切换章节（{chapters.length}）
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCreateChapter()}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--color-loc)' }}
                  >
                    <Plus className="h-3 w-3" />
                    新章
                  </button>
                </div>
                <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
                  {chapters.map((ch) => {
                    const isCurrent = ch.id === activeChapterId;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => void handleSwitchChapter(ch.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-subtle)]"
                        style={{
                          backgroundColor: isCurrent
                            ? 'var(--bg-subtle)'
                            : 'transparent',
                          color: isCurrent
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                          fontWeight: isCurrent ? 600 : 400,
                        }}
                      >
                        <span className="truncate">{ch.title || '未命名章节'}</span>
                        <span
                          className="shrink-0 text-[10.5px] tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ch.wordCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* 右侧：极简字数 + 置顶 / 尺寸 / 打字机 / 还原完整窗口 */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              resetMiniSessionWords(chapterWords);
              showToast('已重置本次小窗码字计数');
            }}
            title={
              sessionDelta > 0
                ? `本章 ${chapterWords} 字 · 本次已写 +${sessionDelta} 字（点击重置本次计数）`
                : `本章 ${chapterWords} 字（点击重置本次计数）`
            }
            className="mr-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{chapterWords} 字</span>
            {sessionDelta > 0 ? (
              <span
                className="rounded-full px-1.5 py-[1px] text-[10px] font-semibold"
                style={{
                  backgroundColor: 'var(--color-loc-bg)',
                  color: 'var(--color-loc)',
                }}
              >
                +{sessionDelta}
              </span>
            ) : null}
          </button>

          {desktop ? (
            <button
              type="button"
              onClick={() => void handleCycleSizePreset()}
              title={`切换小窗尺寸（当前：${currentPreset.label}，也可直接拖边缘自由缩放）`}
              className="inline-flex h-[26px] min-w-[26px] cursor-pointer items-center justify-center rounded-[7px] px-1.5 text-[11px] font-medium opacity-65 transition-all hover:bg-[var(--bg-subtle)] hover:opacity-100"
              style={{ color: 'var(--text-secondary)' }}
            >
              {currentPreset.shortLabel}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              const next = !typewriterMode;
              toggleTypewriterMode(next);
              showToast(next ? '已开启打字机居中' : '已关闭打字机居中');
            }}
            title={typewriterMode ? '关闭打字机居中' : '开启打字机居中'}
            aria-label="切换打字机居中"
            className="inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-[7px] opacity-70 transition-all hover:bg-[var(--bg-subtle)] hover:opacity-100"
            style={{
              color: typewriterMode
                ? 'var(--color-loc)'
                : 'var(--text-secondary)',
              backgroundColor: typewriterMode
                ? 'var(--color-loc-bg)'
                : 'transparent',
            }}
          >
            <AlignCenter className="h-[13.5px] w-[13.5px]" strokeWidth={1.9} />
          </button>

          {desktop ? (
            <button
              type="button"
              onClick={() => void handleToggleAlwaysOnTop()}
              title={miniAlwaysOnTop ? '取消窗口置顶' : '窗口置顶悬浮'}
              aria-label={miniAlwaysOnTop ? '取消窗口置顶' : '窗口置顶悬浮'}
              className="inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-[7px] opacity-80 transition-all hover:bg-[var(--bg-subtle)] hover:opacity-100"
              style={{
                color: miniAlwaysOnTop
                  ? 'var(--color-fs)'
                  : 'var(--text-secondary)',
                backgroundColor: miniAlwaysOnTop
                  ? 'var(--color-fs-bg)'
                  : 'transparent',
              }}
            >
              {miniAlwaysOnTop ? (
                <Pin className="h-[13.5px] w-[13.5px]" strokeWidth={1.9} />
              ) : (
                <PinOff className="h-[13.5px] w-[13.5px]" strokeWidth={1.9} />
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onExitMiniMode}
            title="还原完整写作窗口 (Esc / Ctrl+Shift+M)"
            aria-label="还原完整写作窗口"
            className="inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-[7px] opacity-75 transition-all hover:bg-[var(--bg-subtle)] hover:opacity-100"
            style={{ color: 'var(--text-primary)' }}
          >
            <Maximize2 className="h-[13.5px] w-[13.5px]" strokeWidth={1.9} />
          </button>
        </div>
      </header>
    </>
  );
}
