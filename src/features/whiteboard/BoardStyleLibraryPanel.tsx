import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BookmarkPlus, Check, SwatchBook, Trash2, X } from 'lucide-react';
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

interface BoardStyleLibraryPanelProps {
  open: boolean;
  activeSelectionKind: BoardStyleTargetKind | null;
  activeSelectionStyle: BoardStylePayload | null;
  onApplyPreset: (preset: BoardStylePreset) => void;
  onClose: () => void;
}

export function BoardStyleLibraryPanel({
  open,
  activeSelectionKind,
  activeSelectionStyle,
  onApplyPreset,
  onClose,
}: BoardStyleLibraryPanelProps) {
  const presets = useBoardStylePresetStore((s) => s.presets);
  const addPreset = useBoardStylePresetStore((s) => s.addPreset);
  const removePreset = useBoardStylePresetStore((s) => s.removePreset);

  const [filterKind, setFilterKind] = useState<BoardStyleTargetKind>(
    activeSelectionKind ?? 'shape',
  );
  const [savingName, setSavingName] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);

  // 选中白板任意元素时，样式库自动匹配并切换至该类型元素的已存样式
  useEffect(() => {
    if (activeSelectionKind) {
      setFilterKind(activeSelectionKind);
    }
  }, [activeSelectionKind]);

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

  return (
    <motion.aside
      initial={{ opacity: 0, x: 16, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 16, scale: 0.97 }}
      transition={{ duration: 0.18 }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto absolute top-16 right-3 z-30 flex max-h-[calc(100%-84px)] w-[256px] flex-col overflow-hidden rounded-[18px] backdrop-blur-xl"
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* 顶栏 */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-1.5">
          <SwatchBook
            className="h-4 w-4"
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
              className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: 'var(--color-stage-bg)',
                color: 'var(--color-stage)',
              }}
            >
              已匹配·{STYLE_KIND_LABELS[activeSelectionKind]}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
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
              className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[11.5px] outline-none"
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
                ? `将当前「${STYLE_KIND_LABELS[activeSelectionKind!]}」样式加入库`
                : '先选中画布元素即可收藏样式'}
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

      {/* 预设卡片列表 */}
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
                    ? `点击立即套用「${preset.name}」`
                    : `请先选中一个「${STYLE_KIND_LABELS[preset.kind]}」元素再点击套用`
                }
                className={`group flex items-center gap-2.5 rounded-[12px] px-2.5 py-2 transition-colors ${
                  canApply
                    ? 'cursor-pointer hover:bg-[var(--bg-subtle)]'
                    : 'cursor-default opacity-75'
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

                {!preset.builtIn ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removePreset(preset.id);
                    }}
                    title="移除该自定义样式"
                    className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--danger-bg)]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </motion.aside>
  );
}
