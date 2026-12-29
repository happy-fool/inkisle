import { memo, useEffect, useRef, useState } from 'react';
import {
  Handle,
  Position,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  BookOpen,
  Check,
  ExternalLink,
  MapPin,
  Pencil,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { EntityKind, ForeshadowStatus } from '@/types/schema';

export type StoryCardCategory = EntityKind | 'foreshadowing';

export interface StoryCardNodeData extends Record<string, unknown> {
  boardNodeId: string;
  refType: 'entity' | 'foreshadowing';
  refId: string;
  category: StoryCardCategory;
  customCategoryLabel?: string;
  customAccentColor?: string;
  customAccentBg?: string;
  customIcon?: string;
  imageUrl?: string;
  title: string;
  subtitle: string;
  description: string;
  footerLeft: string;
  footerRight: string;
  foreshadowStatus?: ForeshadowStatus;
  stageStatusBadge?: string;
  isFocused: boolean;
  isNeighbor: boolean;
  isDimmed: boolean;
  onInspect: (
    refType: 'entity' | 'foreshadowing',
    category: StoryCardCategory,
    refId: string,
  ) => void;
  onInlineSave?: (params: {
    refType: 'entity' | 'foreshadowing';
    refId: string;
    title: string;
    subtitle: string;
    description: string;
  }) => void;
  onResizeEnd?: (boardNodeId: string, width: number, height: number) => void;
}

export type StoryCardNodeType = Node<StoryCardNodeData, 'storyCard'>;

const CATEGORY_STYLE: Record<
  StoryCardCategory,
  {
    label: string;
    color: string;
    bg: string;
    Icon: typeof User;
  }
> = {
  character: {
    label: '角色',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    Icon: User,
  },
  location: {
    label: '地点',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    Icon: MapPin,
  },
  lore: {
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    Icon: BookOpen,
  },
  foreshadowing: {
    label: '伏笔',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
    Icon: Sparkles,
  },
};

const FS_STATUS_BADGE: Record<
  ForeshadowStatus,
  { label: string; color: string; bg: string }
> = {
  planted: {
    label: '未回收',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
  },
  hinted: {
    label: '已铺垫',
    color: 'var(--color-hinted)',
    bg: 'var(--color-hinted-bg)',
  },
  resolved: {
    label: '已回收',
    color: 'var(--color-resolved)',
    bg: 'var(--color-resolved-bg)',
  },
};

function StoryCardNodeComponent({
  data,
  selected,
  dragging,
  width,
  height,
}: NodeProps<StoryCardNodeType>) {
  const { getZoom } = useReactFlow();
  const catStyle = CATEGORY_STYLE[data.category];
  const CatIcon = catStyle.Icon;

  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(data.title);
  const [subtitleDraft, setSubtitleDraft] = useState(data.subtitle);
  const [descDraft, setDescDraft] = useState(data.description);
  const [resizingSize, setResizingSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [resizeSettling, setResizeSettling] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    };
  }, []);

  const handleStartCustomResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const activePointerId = e.pointerId;
    const zoom = getZoom();
    const rect = cardRef.current?.getBoundingClientRect();
    const startW = Math.round(width ?? (rect ? rect.width / zoom : 244));
    const startH = Math.round(height ?? (rect ? rect.height / zoom : 168));
    const startX = e.clientX;
    const startY = e.clientY;
    let latestW = startW;
    let latestH = startH;

    setResizingSize({ width: startW, height: startH });

    const onTouchMove = (ev: TouchEvent) => {
      ev.preventDefault();
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      const dx = (ev.clientX - startX) / Math.max(0.2, zoom);
      const dy = (ev.clientY - startY) / Math.max(0.2, zoom);
      latestW = Math.round(Math.max(185, Math.min(520, startW + dx)));
      latestH = Math.round(Math.max(116, Math.min(480, startH + dy)));
      setResizingSize({ width: latestW, height: latestH });
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setResizingSize(null);
      setResizeSettling(true);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      settleTimerRef.current = setTimeout(() => {
        setResizeSettling(false);
      }, 180);
      data.onResizeEnd?.(data.boardNodeId, latestW, latestH);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const accentColor =
    data.category === 'foreshadowing' && data.foreshadowStatus
      ? FS_STATUS_BADGE[data.foreshadowStatus].color
      : data.customAccentColor || catStyle.color;

  const accentBg =
    data.category === 'foreshadowing' && data.foreshadowStatus
      ? FS_STATUS_BADGE[data.foreshadowStatus].bg
      : data.customAccentBg || catStyle.bg;

  const badgeLabel = data.customCategoryLabel || catStyle.label;

  const beginEdit = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setTitleDraft(data.title);
    setSubtitleDraft(data.subtitle);
    setDescDraft(data.description);
    setEditing(true);
  };

  const commitEdit = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (data.onInlineSave && titleDraft.trim()) {
      data.onInlineSave({
        refType: data.refType,
        refId: data.refId,
        title: titleDraft.trim(),
        subtitle: subtitleDraft.trim(),
        description: descDraft.trim(),
      });
    }
    setEditing(false);
  };

  const isResizing = resizingSize !== null;
  const liveW = resizingSize?.width ?? width ?? 244;
  const liveH = resizingSize?.height ?? height ?? 168;
  const morphStage: 'compact' | 'standard' | 'expanded' =
    liveW < 218 || liveH < 142
      ? 'compact'
      : liveW >= 325 || liveH >= 235
        ? 'expanded'
        : 'standard';
  const morphLabel =
    morphStage === 'compact'
      ? '紧凑形态'
      : morphStage === 'expanded'
        ? '展开形态'
        : '标准形态';

  const handleEditKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setEditing(false);
    } else if (
      (e.ctrlKey || e.metaKey) &&
      (e.key === 'Enter' || e.key.toLowerCase() === 's')
    ) {
      e.preventDefault();
      e.stopPropagation();
      commitEdit();
    }
  };

  return (
    <div
      ref={cardRef}
      className={`group relative flex h-full w-full min-w-[185px] flex-col rounded-[16px] px-3.5 py-3 select-none ${
        dragging ? '' : 'transition-[box-shadow,border-color,opacity] duration-150'
      }`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: isResizing
          ? '1px solid transparent'
          : selected
            ? '2px solid var(--color-stage)'
            : data.isFocused
              ? '2px solid var(--text-primary)'
              : data.isNeighbor
                ? `1.5px solid ${accentColor}`
                : '1px solid var(--border-subtle)',
        boxShadow: isResizing
          ? 'none'
          : selected
            ? '0 0 0 3.5px color-mix(in srgb, var(--color-stage) 24%, transparent), var(--shadow-lg)'
            : data.isFocused
              ? '0 0 0 3px color-mix(in srgb, var(--text-primary) 16%, transparent), var(--shadow-lg)'
              : data.isNeighbor
                ? 'var(--shadow-md)'
                : 'var(--shadow-sm)',
        opacity: data.isDimmed ? 0.18 : 1,
        transform: resizeSettling ? 'scale(0.994)' : undefined,
      }}
    >
      {/* 缩放中间态：底层原卡片固定不动且柔和虚化，前景独立虚线框以新宽高预览最终形态（与灵感卡片完全一致，零闪屏） */}
      {isResizing && resizingSize ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-30 flex flex-col rounded-[16px] px-3.5 py-3 backdrop-blur-[2px]"
          style={{
            width: resizingSize.width,
            height: resizingSize.height,
            backgroundColor: 'var(--bg-glass)',
            border: `1.5px dashed ${accentColor}`,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <span
            className="absolute -top-7 right-0 z-30 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium tabular-nums shadow-sm"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-surface)',
            }}
          >
            <span>{morphLabel}</span>
            <span className="opacity-65">·</span>
            <span>
              {resizingSize.width} × {resizingSize.height}
            </span>
          </span>

          <div className="mb-1.5 flex items-center gap-1.5 opacity-80">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[10.5px] font-semibold"
              style={{
                backgroundColor: accentBg,
                color: accentColor,
                border: `1px dashed ${accentColor}`,
              }}
            >
              {badgeLabel}
            </span>
          </div>

          <div
            className={`font-serif-literary truncate leading-snug font-semibold ${
              morphStage === 'expanded' ? 'text-[15.5px]' : 'text-[14px]'
            }`}
            style={{ color: 'var(--text-primary)' }}
          >
            {data.title}
          </div>
          {data.subtitle ? (
            <div
              className="mt-0.5 truncate text-[11px]"
              style={{ color: accentColor }}
            >
              {data.subtitle}
            </div>
          ) : null}

          {morphStage !== 'compact' ? (
            <div className="mt-2 flex flex-1 flex-col gap-1.5 overflow-hidden opacity-55">
              <div
                className="h-2 w-[88%] rounded-full"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
              <div
                className="h-2 w-[72%] rounded-full"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
              {morphStage === 'expanded' ? (
                <>
                  <div
                    className="h-2 w-[92%] rounded-full"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                  <div
                    className="h-2 w-[60%] rounded-full"
                    style={{ backgroundColor: 'var(--border-strong)' }}
                  />
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 右下角自定义缩放手柄（增大触控热区至 26×26，兼容平板手指拖曳） */}
      <div
        title="拖拽缩放卡片大小"
        onPointerDown={handleStartCustomResize}
        className={`nodrag nopan absolute -right-2.5 -bottom-2.5 z-40 flex h-6 w-6 touch-none cursor-nwse-resize items-center justify-center transition-opacity ${
          selected || data.isFocused || isResizing
            ? 'opacity-100'
            : 'opacity-50 group-hover:opacity-100'
        }`}
        style={{ touchAction: 'none' }}
      >
        <span
          className="h-3.5 w-3.5 rounded-full"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: `2px solid ${accentColor}`,
          }}
        />
      </div>

      {/* 左侧入边锚点 */}
      <Handle
        type="target"
        position={Position.Left}
        className="ink-flow-handle"
      />

      {/* 卡片主体内容层（缩放时柔和虚化作为参照背景，零重排零闪屏） */}
      <div
        className="flex min-h-0 flex-1 flex-col transition-[opacity,filter] duration-150"
        style={{
          filter: isResizing ? 'blur(2.5px)' : 'none',
          opacity: isResizing ? 0.32 : 1,
        }}
      >
        {/* 顶栏：分类胶囊 + 伏笔状态 + 卡片原生编辑操作 */}
        <div className="mb-1.5 flex shrink-0 items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold tracking-[0.03em]"
              style={{ backgroundColor: accentBg, color: accentColor }}
            >
              {data.customIcon ? (
                <span className="text-[11px] leading-none">{data.customIcon}</span>
              ) : (
                <CatIcon className="h-2.5 w-2.5" />
              )}
              {badgeLabel}
            </span>
            {data.category === 'foreshadowing' && data.foreshadowStatus ? (
              <span
                className="rounded-full px-1.5 py-[1px] text-[11px] font-medium"
                style={{
                  backgroundColor: FS_STATUS_BADGE[data.foreshadowStatus].bg,
                  color: FS_STATUS_BADGE[data.foreshadowStatus].color,
                }}
              >
                {FS_STATUS_BADGE[data.foreshadowStatus].label}
              </span>
            ) : null}
            {data.stageStatusBadge ? (
              <span
                className="max-w-[96px] truncate rounded-full px-1.5 py-[1px] text-[10.5px] font-medium"
                style={{
                  backgroundColor: 'var(--color-stage-bg)',
                  color: 'var(--color-stage)',
                }}
                title={`当前阶段状态：${data.stageStatusBadge}`}
              >
                {data.stageStatusBadge}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1">
            {editing ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditing(false);
                  }}
                  title="取消编辑 (Esc)"
                  className="nodrag inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={commitEdit}
                  title="保存修改 (Ctrl+S / Ctrl+Enter)"
                  className="nodrag inline-flex h-5 cursor-pointer items-center gap-0.5 rounded-md px-1.5 text-[10.5px] font-medium"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  <Check className="h-2.5 w-2.5" />
                  保存
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={beginEdit}
                  title="直接在卡片上修改内容"
                  className="nodrag inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onInspect(data.refType, data.category, data.refId);
                  }}
                  title="在右侧抽屉中查看详情"
                  className="nodrag inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ExternalLink className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* 内容区：纯光标无框就地编辑（无强调框、无下划线，直接落光标书写） */}
        {editing ? (
          <div
            className="nodrag nowheel flex min-h-0 flex-1 flex-col overflow-hidden select-text"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2">
              {data.imageUrl ? (
                <img
                  src={data.imageUrl}
                  alt={data.title}
                  draggable={false}
                  className={`shrink-0 rounded-lg object-cover ${
                    morphStage === 'expanded' ? 'h-12 w-12' : 'h-10 w-10'
                  }`}
                  style={{ border: '1px solid var(--border-subtle)' }}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={handleEditKeyDown}
                  placeholder="输入名称…"
                  className={`font-serif-literary w-full border-0 bg-transparent p-0 leading-snug font-semibold shadow-none outline-none focus:shadow-none focus:ring-0 focus:outline-none ${
                    morphStage === 'expanded' ? 'text-[15.5px]' : 'text-[14px]'
                  }`}
                  style={{ color: 'var(--text-primary)' }}
                />
                {data.refType === 'entity' ? (
                  <input
                    type="text"
                    value={subtitleDraft}
                    onChange={(e) => setSubtitleDraft(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    placeholder="一句话定位…"
                    className="mt-0.5 w-full border-0 bg-transparent p-0 text-[11px] shadow-none outline-none focus:shadow-none focus:ring-0 focus:outline-none"
                    style={{ color: accentColor }}
                  />
                ) : null}
              </div>
            </div>

            <textarea
              rows={morphStage === 'expanded' ? 5 : 3}
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              onKeyDown={handleEditKeyDown}
              placeholder={
                data.refType === 'entity'
                  ? '直接在此书写设定详情（Ctrl+S 保存）…'
                  : '直接在此修改伏笔摘录（Ctrl+S 保存）…'
              }
              className="mt-1.5 min-h-[44px] w-full flex-1 resize-none border-0 bg-transparent p-0 text-[12px] leading-relaxed shadow-none outline-none focus:shadow-none focus:ring-0 focus:outline-none"
              style={{ color: 'var(--text-secondary)' }}
            />
          </div>
        ) : (
          <div
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            onDoubleClick={beginEdit}
            title="双击直接在卡片上编辑"
          >
            <div className="flex items-start gap-2">
              {data.imageUrl ? (
                <img
                  src={data.imageUrl}
                  alt={data.title}
                  draggable={false}
                  className={`shrink-0 rounded-lg object-cover ${
                    morphStage === 'expanded'
                      ? 'h-12 w-12'
                      : morphStage === 'compact'
                        ? 'h-8 w-8'
                        : 'h-10 w-10'
                  }`}
                  style={{ border: '1px solid var(--border-subtle)' }}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div
                  className={`font-serif-literary truncate leading-snug font-semibold ${
                    morphStage === 'expanded' ? 'text-[15.5px]' : 'text-[14px]'
                  }`}
                  style={{ color: 'var(--text-primary)' }}
                >
                  {data.title}
                </div>
                {data.subtitle ? (
                  <div
                    className="mt-0.5 truncate text-[11px]"
                    style={{ color: accentColor }}
                  >
                    {data.subtitle}
                  </div>
                ) : null}
              </div>
            </div>

            {data.description && morphStage !== 'compact' ? (
              <p
                className={`m-0 mt-1.5 flex-1 overflow-hidden leading-relaxed ${
                  morphStage === 'expanded' ? 'text-[12.5px]' : 'text-[12px]'
                }`}
                style={{ color: 'var(--text-secondary)' }}
              >
                {data.description}
              </p>
            ) : null}
          </div>
        )}

        {/* 底部元信息 */}
        <div
          className="mt-2 flex shrink-0 items-center justify-between gap-2 pt-1.5 text-[11px]"
          style={{
            borderTop: '1px dashed var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="truncate">{data.footerLeft}</span>
          <span className="shrink-0">{data.footerRight}</span>
        </div>
      </div>

      {/* 右侧出边锚点 */}
      <Handle
        type="source"
        position={Position.Right}
        className="ink-flow-handle"
      />
    </div>
  );
}

export const StoryCardNode = memo(StoryCardNodeComponent);
