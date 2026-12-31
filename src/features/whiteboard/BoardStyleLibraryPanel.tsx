import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookmarkPlus,
  Check,
  GripHorizontal,
  RotateCcw,
  SwatchBook,
  Trash2,
  X,
} from 'lucide-react';
import {
  STYLE_KIND_LABELS,
  useBoardStylePresetStore,
  type BoardStylePayload,
  type BoardStylePreset,
  type BoardStyleTargetKind,
} from '@/stores/boardStylePresetStore';
import { resolveInspirationColor } from '@/stores/inspirationBoardStore';

const ALL_STYLE_KINDS: ReadonlyArray<BoardStyleTargetKind> = [
  'shape',
  'arrow',
  'mindmap',
  'card',
  'text',
  'stroke',
  'group',
];

const PANEL_POS_STORAGE_KEY = 'inkisle_style_library_pos_v1';
const PANEL_WIDTH = 264;

function readInitialPos(): { x: number; y: number } {
  const fallback = {
    x:
      typeof window !== 'undefined'
        ? Math.max(12, window.innerWidth - PANEL_WIDTH - 16)
        : 920,
    y: 112,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PANEL_POS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (
      typeof parsed.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return {
        x: Math.max(12, Math.min(window.innerWidth - PANEL_WIDTH - 12, parsed.x)),
        y: Math.max(54, Math.min(window.innerHeight - 180, parsed.y)),
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

interface BoardStyleLibraryPanelProps {
  open: boolean;
  activeSelectionKind: BoardStyleTargetKind | null;
  activeSelectionStyle: BoardStylePayload | null;
  activeSelectionCount?: number;
  onApplyPreset: (preset: BoardStylePreset) => void;
  onClose: () => void;
}

export function BoardStyleLibraryPanel({
  open,
  activeSelectionKind,
  activeSelectionStyle,
  activeSelectionCount = 1,
  onApplyPreset,
  onClose,
}: BoardStyleLibraryPanelProps) {
  const presets = useBoardStylePresetStore((s) => s.presets);
  const addPreset = useBoardStylePresetStore((s) => s.addPreset);
  const removePreset = useBoardStylePresetStore((s) => s.removePreset);
  const resetDefaults = useBoardStylePresetStore((s) => s.resetDefaults);

  const [filterKind, setFilterKind] = useState<BoardStyleTargetKind>(
    activeSelectionKind ?? 'shape',
  );
  const [savingName, setSavingName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>(() =>
    readInitialPos(),
  );
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // 选中白板任意元素时，样式库自动匹配并切换至该类型元素的已存样式
  useEffect(() => {
    if (activeSelectionKind) {
      setFilterKind(activeSelectionKind);
    }
  }, [activeSelectionKind]);

  // 窗口尺寸变化时自动保证浮窗不超出视口边界
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => ({
        x: Math.max(12, Math.min(window.innerWidth - PANEL_WIDTH - 12, prev.x)),
        y: Math.max(54, Math.min(window.innerHeight - 180, prev.y)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const matchedPresets = useMemo(
    () => presets.filter((p) => p.kind === filterKind),
    [presets, filterKind],
  );

  if (!open) return null;

  const canSaveCurrent = Boolean(activeSelectionKind && activeSelectionStyle);

  const handleSaveCurrent = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeSelectionKind || !activeSelectionStyle) return;
    addPreset(
      activeSelectionKind,
      savingName.trim() || `${STYLE_KIND_LABELS[activeSelectionKind]}预设`,
      activeSelectionStyle,
    );
    setSavingName('');
    setShowSaveInput(false);
  };

  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input')) return;
    e.stopPropagation();
    e.preventDefault();
    const pid = e.pointerId;
    dragRef.current = {
      pointerId: pid,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const dr = dragRef.current;
      if (!dr || ev.pointerId !== dr.pointerId) return;
      const nx = Math.max(
        12,
        Math.min(
          window.innerWidth - PANEL_WIDTH - 12,
          dr.origX + (ev.clientX - dr.startClientX),
        ),
      );
      const ny = Math.max(
        54,
        Math.min(
          window.innerHeight - 160,
          dr.origY + (ev.clientY - dr.startClientY),
        ),
      );
      setPos({ x: Math.round(nx), y: Math.round(ny) });
    };

    const onUp = (ev: PointerEvent) => {
      const dr = dragRef.current;
      if (!dr || ev.pointerId !== dr.pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      dragRef.current = null;
      setDragging(false);
      setPos((latest) => {
        try {
          window.localStorage.setItem(
            PANEL_POS_STORAGE_KEY,
            JSON.stringify(latest),
          );
        } catch {
          // ignore storage quota errors
        }
        return latest;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <motion.aside
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.16 }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto fixed z-40 flex max-h-[calc(100vh-110px)] w-[264px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[18px] backdrop-blur-xl select-none"
      style={{
        left: pos.x,
        top: pos.y,
        backgroundColor: 'var(--bg-surface)',
        border: dragging
          ? '1.5px solid var(--color-stage)'
          : '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* 可拖拽顶栏 */}
      <div
        onPointerDown={handleHeaderPointerDown}
        title="按住顶栏可自由拖动样式库窗口位置"
        className={`flex shrink-0 items-center justify-between gap-2 px-3 py-2.5 ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{
          borderBottom: '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-base)',
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <GripHorizontal
            className="h-3.5 w-3.5 shrink-0 opacity-60"
            style={{ color: 'var(--text-muted)' }}
          />
          <SwatchBook
            className="h-4 w-4 shrink-0"
            style={{ color: 'var(--color-stage)' }}
          />
          <span
            className="text-[12.5px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            样式库
          </span>
          {activeSelectionKind ? (
            <span
              className="truncate rounded-full px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'var(--color-stage-bg)',
                color: 'var(--color-stage)',
              }}
            >
              {STYLE_KIND_LABELS[activeSelectionKind]}
              {activeSelectionCount > 1 ? ` ×${activeSelectionCount}` : ''}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={resetDefaults}
            title="恢复默认内置样例"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭样式库"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 收藏当前选中元素样式 */}
      <div
        className="shrink-0 px-3 py-2"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        {showSaveInput && canSaveCurrent ? (
          <form onSubmit={handleSaveCurrent} className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={savingName}
              onChange={(e) => setSavingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowSaveInput(false);
              }}
              placeholder={`命名${STYLE_KIND_LABELS[activeSelectionKind!]}样式…`}
              className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[11.5px] outline-none select-text"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            disabled={!canSaveCurrent}
            onClick={() => {
              setSavingName('');
              setShowSaveInput(true);
            }}
            className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[11.5px] font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            style={{
              backgroundColor: canSaveCurrent
                ? 'var(--text-primary)'
                : 'var(--bg-subtle)',
              color: canSaveCurrent
                ? 'var(--bg-surface)'
                : 'var(--text-muted)',
            }}
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>
              {canSaveCurrent
                ? `保存当前「${STYLE_KIND_LABELS[activeSelectionKind!]}」样式`
                : '先选中画布元素即可保存样式'}
            </span>
          </button>
        )}
      </div>

      {/* 分类胶囊 */}
      <div
        className="flex shrink-0 flex-wrap gap-1 px-3 py-2"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        {ALL_STYLE_KINDS.map((k) => {
          const active = filterKind === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setFilterKind(k)}
              className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-colors"
              style={{
                backgroundColor: active
                  ? 'var(--text-primary)'
                  : 'var(--bg-subtle)',
                color: active ? 'var(--bg-surface)' : 'var(--text-secondary)',
              }}
            >
              {STYLE_KIND_LABELS[k]}
            </button>
          );
        })}
      </div>

      {/* 预设卡片列表（所有样例均支持点击右侧图标直接删除） */}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2.5">
        {matchedPresets.length === 0 ? (
          <div
            className="py-6 text-center text-[11.5px]"
            style={{ color: 'var(--text-muted)' }}
          >
            暂无「{STYLE_KIND_LABELS[filterKind]}」已存样式
          </div>
        ) : (
          matchedPresets.map((preset) => {
            const col = resolveInspirationColor(
              preset.style.colorToken,
              preset.style.customColor,
            );
            const canApply = activeSelectionKind === preset.kind;
            return (
              <div
                key={preset.id}
                onClick={() => {
                  if (canApply) onApplyPreset(preset);
                }}
                title={
                  canApply
                    ? `点击立即套用「${preset.name}」${activeSelectionCount > 1 ? `到全部 ${activeSelectionCount} 个元素` : ''}`
                    : `请先选中一个「${STYLE_KIND_LABELS[preset.kind]}」元素再点击套用`
                }
                className={`group flex items-center gap-2 rounded-[12px] px-2.5 py-2 transition-colors ${
                  canApply
                    ? 'cursor-pointer hover:bg-[var(--bg-subtle)]'
                    : 'cursor-default opacity-80'
                }`}
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: `1px solid ${
                    canApply ? 'var(--border-strong)' : 'var(--border-subtle)'
                  }`,
                }}
              >
                {/* 视觉缩略预览 */}
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[11px] font-semibold"
                  style={{
                    backgroundColor:
                      preset.style.filled === false
                        ? 'transparent'
                        : col.bg,
                    border: `${preset.style.strokeWidth ? Math.min(3, Math.max(1.5, preset.style.strokeWidth)) : 1.5}px ${
                      preset.style.dashed ? 'dashed' : 'solid'
                    } ${col.color}`,
                    color: preset.style.textColor || col.color,
                  }}
                >
                  {preset.kind === 'arrow'
                    ? preset.style.routing === 'curved'
                      ? '↝'
                      : preset.style.routing === 'elbow'
                        ? '↳'
                        : '→'
                    : preset.kind === 'text'
                      ? 'A'
                      : preset.kind === 'mindmap'
                        ? '枝'
                        : preset.kind === 'stroke'
                          ? '〜'
                          : '■'}
                </span>

                <div className="min-w-0 flex-1">
                  <div
                    className="truncate text-[12px] font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {preset.name}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {preset.kind === 'arrow'
                      ? `${
                          preset.style.routing === 'curved'
                            ? '曲线'
                            : preset.style.routing === 'elbow'
                              ? '折线'
                              : '直线'
                        } · 线宽 ${preset.style.strokeWidth ?? 2}px · 箭头 ${preset.style.headSize ?? 15}`
                      : preset.kind === 'text' || preset.kind === 'mindmap'
                        ? `字号 ${preset.style.fontSize ?? 14}px${
                            preset.style.bold ? ' · 加粗' : ''
                          }`
                        : preset.kind === 'shape'
                          ? `${preset.style.filled ? '浅填' : '镂空'} · ${
                              preset.style.dashed ? '虚线' : '实线'
                            }`
                          : canApply
                            ? '点击一键套用'
                            : `选中${STYLE_KIND_LABELS[preset.kind]}后可套用`}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removePreset(preset.id);
                  }}
                  title={`删除样例「${preset.name}」`}
                  className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-55 transition-opacity hover:bg-[var(--danger-bg)] hover:opacity-100"
                  style={{ color: 'var(--danger-color)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </motion.aside>
  );
}
