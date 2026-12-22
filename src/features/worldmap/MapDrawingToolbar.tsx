import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Circle,
  Eraser,
  Layers,
  Minus as LineIcon,
  MousePointer2,
  Paintbrush,
  Pencil,
  Redo2,
  RotateCw,
  Sparkles,
  Square,
  Stamp,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BUILTIN_MAP_ASSETS,
  fileToCompactAssetDataUrl,
  type CustomMapAsset,
  type MapAssetCategory,
} from '@/features/worldmap/mapAssets';
import type { MapDrawTool } from '@/features/worldmap/MapDrawingLayer';
import type {
  MapBrushKind,
  MapShapeKind,
  MapStampInstance,
  MapStroke,
  MapTextLabel,
} from '@/stores/mapDrawingStore';
import { useUiStore } from '@/stores/uiStore';

interface MapDrawingToolbarProps {
  activeTool: MapDrawTool;
  onSelectTool: (tool: MapDrawTool) => void;

  activeBrush: MapBrushKind;
  onSelectBrush: (brush: MapBrushKind) => void;
  activeShape: MapShapeKind;
  onSelectShape: (shape: MapShapeKind) => void;
  brushWidth: number;
  onChangeBrushWidth: (w: number) => void;

  selectedAsset: { source: 'builtin' | 'custom'; id: string };
  onSelectAsset: (asset: { source: 'builtin' | 'custom'; id: string }) => void;
  stampScale: number;
  onChangeStampScale: (s: number) => void;
  customAssets: CustomMapAsset[];
  onUploadCustomAsset: (input: { label: string; dataUrl: string }) => void;
  onDeleteCustomAsset: (assetId: string) => void;

  labelText: string;
  onChangeLabelText: (val: string) => void;
  labelFontSize: number;
  onChangeLabelFontSize: (size: number) => void;

  selectedCount: number;
  onDeleteBatch: () => void;
  onClearSelection: () => void;

  selectedPlacedStroke: MapStroke | null;
  onUpdatePlacedStrokeStyle: (patch: {
    brush?: MapBrushKind;
    strokeWidth?: number;
  }) => void;
  onAdjustPlacedShapeSize: (dw: number, dh: number) => void;
  onScalePlacedStroke: (factor: number) => void;
  onDeletePlacedStroke: () => void;

  selectedPlacedStamp: MapStampInstance | null;
  onUpdatePlacedStamp: (
    patch: Partial<Pick<MapStampInstance, 'scale' | 'rotation'>>,
  ) => void;
  onDeletePlacedStamp: () => void;

  selectedPlacedLabel: MapTextLabel | null;
  onUpdatePlacedLabel: (
    patch: Partial<Pick<MapTextLabel, 'text' | 'fontSize'>>,
  ) => void;
  onDeletePlacedLabel: () => void;

  showPresetLand: boolean;
  hasCustomBgImage: boolean;
  onTogglePresetLand: (show: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearAll: () => void;
  onOpenAiMapStudio: () => void;
  onCloseDrawingMode: () => void;
}

const BRUSH_ITEMS: ReadonlyArray<{
  id: MapBrushKind;
  label: string;
  hint: string;
  swatch: string;
}> = [
  { id: 'land', label: '地块', hint: '闭合成陆地/城区', swatch: 'var(--map-land-stroke)' },
  { id: 'river', label: '水系', hint: '蜿蜒河流溪水', swatch: 'var(--color-char)' },
  { id: 'lake', label: '水域', hint: '闭合湖泊池塘', swatch: 'var(--color-char)' },
  { id: 'road', label: '道路', hint: '虚线路径官道', swatch: 'var(--color-fs)' },
  { id: 'border', label: '疆界', hint: '势力领地边界', swatch: 'var(--color-lore)' },
  { id: 'wash', label: '晕染', hint: '半透明色块标记', swatch: 'var(--color-loc)' },
  { id: 'ink', label: '墨线', hint: '自由素描勾勒', swatch: 'var(--map-ink)' },
];

const SHAPE_ITEMS: ReadonlyArray<{
  id: MapShapeKind;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'freehand', label: '自由笔', icon: <Pencil className="h-3 w-3" /> },
  { id: 'line', label: '直线', icon: <LineIcon className="h-3 w-3" /> },
  { id: 'rect', label: '矩形', icon: <Square className="h-3 w-3" /> },
  { id: 'circle', label: '圆形', icon: <Circle className="h-3 w-3" /> },
];

type AssetFilterTab = 'all' | MapAssetCategory | 'custom';

export function MapDrawingToolbar({
  activeTool,
  onSelectTool,
  activeBrush,
  onSelectBrush,
  activeShape,
  onSelectShape,
  brushWidth,
  onChangeBrushWidth,
  selectedAsset,
  onSelectAsset,
  stampScale,
  onChangeStampScale,
  customAssets,
  onUploadCustomAsset,
  onDeleteCustomAsset,
  labelText,
  onChangeLabelText,
  labelFontSize,
  onChangeLabelFontSize,
  selectedCount,
  onDeleteBatch,
  onClearSelection,
  selectedPlacedStroke,
  onUpdatePlacedStrokeStyle,
  onAdjustPlacedShapeSize,
  onScalePlacedStroke,
  onDeletePlacedStroke,
  selectedPlacedStamp,
  onUpdatePlacedStamp,
  onDeletePlacedStamp,
  selectedPlacedLabel,
  onUpdatePlacedLabel,
  onDeletePlacedLabel,
  showPresetLand,
  hasCustomBgImage,
  onTogglePresetLand,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearAll,
  onOpenAiMapStudio,
  onCloseDrawingMode,
}: MapDrawingToolbarProps) {
  const showToast = useUiStore((state) => state.showToast);
  const [assetTab, setAssetTab] = useState<AssetFilterTab>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploading(true);
    try {
      const dataUrl = await fileToCompactAssetDataUrl(file);
      const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 14);
      onUploadCustomAsset({ label: baseName || '自定义素材', dataUrl });
      setAssetTab('custom');
      showToast(`已添加自定义素材「${baseName || '素材'}」，点击画布即可放置`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入素材失败');
    } finally {
      setIsUploading(false);
    }
  };

  const filteredBuiltins =
    assetTab === 'custom'
      ? []
      : BUILTIN_MAP_ASSETS.filter(
          (a) => assetTab === 'all' || a.category === assetTab,
        );
  const showCustomList = assetTab === 'all' || assetTab === 'custom';

  return (
    <motion.aside
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -16 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className="absolute top-4 bottom-[96px] left-4 z-20 flex w-[314px] max-w-[calc(100vw-88px)] flex-col overflow-hidden rounded-[22px] backdrop-blur-xl"
      style={{
        backgroundColor: 'var(--bg-glass)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* 顶栏 */}
      <div
        className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-3"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-6 w-6 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--color-fs-bg)',
              color: 'var(--color-fs)',
            }}
          >
            <Paintbrush className="h-3.5 w-3.5" />
          </span>
          <div>
            <h3
              className="font-serif-literary m-0 text-[14px] font-semibold"
              style={{ color: 'var(--text-primary)' }}
            >
              底图绘制与素材工坊
            </h3>
            <p
              className="m-0 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              滚轮缩放 · 空格平移 · 自动保存
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCloseDrawingMode}
          title="完成绘制并返回地图视图"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 五大绘图工具栏 */}
      <div
        className="grid grid-cols-5 gap-1 p-2.5"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        {(
          [
            { id: 'select', label: '编辑', icon: <MousePointer2 className="h-3.5 w-3.5" /> },
            { id: 'brush', label: '绘制', icon: <Paintbrush className="h-3.5 w-3.5" /> },
            { id: 'stamp', label: '素材', icon: <Stamp className="h-3.5 w-3.5" /> },
            { id: 'label', label: '文字', icon: <Type className="h-3.5 w-3.5" /> },
            { id: 'eraser', label: '橡皮', icon: <Eraser className="h-3.5 w-3.5" /> },
          ] as const
        ).map((tool) => {
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectTool(tool.id)}
              className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] py-1.5 text-[11px] font-medium transition-all"
              style={{
                backgroundColor: active
                  ? 'var(--text-primary)'
                  : 'var(--bg-surface)',
                color: active ? 'var(--bg-surface)' : 'var(--text-secondary)',
                border: `1px solid ${
                  active ? 'var(--text-primary)' : 'var(--border-subtle)'
                }`,
              }}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {/* 动态工具配置主体 */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5">
        {activeTool === 'brush' ? (
          <>
            {/* 几何笔刷形状：自由笔 / 直线 / 矩形 / 圆形 */}
            <div
              className="rounded-[12px] p-2.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="mb-1.5 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                绘制形态（自由 / 直线 / 方形 / 圆形）
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SHAPE_ITEMS.map((sh) => {
                  const active = activeShape === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => onSelectShape(sh.id)}
                      className="inline-flex cursor-pointer flex-col items-center gap-0.5 rounded-[8px] py-1.5 text-[11px] font-medium transition-colors"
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
                      {sh.icon}
                      <span>{sh.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 7 种画笔材质 */}
            <div>
              <div
                className="mb-2 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                画笔材质（在画布按住拖拽绘制）
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {BRUSH_ITEMS.map((b) => {
                  const active = activeBrush === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSelectBrush(b.id)}
                      className="flex cursor-pointer items-center gap-2 rounded-[12px] p-2 text-left transition-all"
                      style={{
                        backgroundColor: active
                          ? 'var(--bg-surface)'
                          : 'var(--bg-base)',
                        border: `1.5px solid ${
                          active ? 'var(--text-primary)' : 'var(--border-subtle)'
                        }`,
                        boxShadow: active ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: b.swatch,
                          border: '2px solid var(--bg-surface)',
                        }}
                      />
                      <div className="min-w-0">
                        <div
                          className="text-[12px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {b.label}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {b.hint}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2 flex items-center justify-between text-[12px]">
                <span style={{ color: 'var(--text-secondary)' }}>笔触粗细</span>
                <span
                  className="font-medium tabular-nums"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {brushWidth}px
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { w: 2, label: '极细' },
                  { w: 4, label: '标准' },
                  { w: 8, label: '较粗' },
                  { w: 14, label: '宽笔' },
                ].map((opt) => {
                  const active = brushWidth === opt.w;
                  return (
                    <button
                      key={opt.w}
                      type="button"
                      onClick={() => onChangeBrushWidth(opt.w)}
                      className="cursor-pointer rounded-lg py-1 text-[11px] font-medium"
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
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : activeTool === 'stamp' ? (
          <>
            {/* 上传自定义素材 */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.svg,.webp,.jpg,.jpeg"
              onChange={(e) => void handleUploadChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-medium transition-colors disabled:opacity-55"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1.5px dashed var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload className="h-3.5 w-3.5" />
              {isUploading ? '正在处理素材…' : '+ 添加本地素材 (PNG / SVG)'}
            </button>

            {/* 分类过滤 */}
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'terrain', label: '自然' },
                  { id: 'architecture', label: '建筑' },
                  { id: 'nautical', label: '器物' },
                  {
                    id: 'custom',
                    label: `我的 (${customAssets.length})`,
                  },
                ] as const
              ).map((tab) => {
                const active = assetTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAssetTab(tab.id)}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: active
                        ? 'var(--text-primary)'
                        : 'var(--bg-subtle)',
                      color: active
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* 缩放滑块 */}
            <div
              className="rounded-[10px] px-3 py-2"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--text-secondary)' }}>放置大小</span>
                <span
                  className="font-medium tabular-nums"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {Math.round(stampScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.4}
                step={0.1}
                value={stampScale}
                onChange={(e) => onChangeStampScale(Number(e.target.value))}
                className="ink-range"
              />
            </div>

            {/* 素材网格 */}
            <div className="grid grid-cols-3 gap-2">
              {showCustomList
                ? customAssets.map((asset) => {
                    const active =
                      selectedAsset.source === 'custom' &&
                      selectedAsset.id === asset.id;
                    return (
                      <div
                        key={asset.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          onSelectAsset({ source: 'custom', id: asset.id })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectAsset({ source: 'custom', id: asset.id });
                          }
                        }}
                        className="group relative flex cursor-pointer flex-col items-center gap-1 rounded-[12px] p-2 text-center transition-all"
                        style={{
                          backgroundColor: active
                            ? 'var(--bg-surface)'
                            : 'var(--bg-base)',
                          border: `1.5px solid ${
                            active
                              ? 'var(--color-fs)'
                              : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomAsset(asset.id);
                          }}
                          title="删除此自定义素材"
                          className="absolute top-1 right-1 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-100"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            color: 'var(--danger-color)',
                          }}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                        <img
                          src={asset.dataUrl}
                          alt={asset.label}
                          className="h-10 w-10 object-contain"
                        />
                        <span
                          className="w-full truncate text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {asset.label}
                        </span>
                      </div>
                    );
                  })
                : null}

              {filteredBuiltins.map((asset) => {
                const active =
                  selectedAsset.source === 'builtin' &&
                  selectedAsset.id === asset.id;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() =>
                      onSelectAsset({ source: 'builtin', id: asset.id })
                    }
                    className="flex cursor-pointer flex-col items-center gap-1 rounded-[12px] p-2 text-center transition-all"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-surface)'
                        : 'var(--bg-base)',
                      border: `1.5px solid ${
                        active ? 'var(--color-fs)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <svg
                      width="40"
                      height="36"
                      viewBox="-34 -30 68 60"
                      className="overflow-visible"
                    >
                      {asset.renderSvg()}
                    </svg>
                    <span
                      className="w-full truncate text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {asset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : activeTool === 'label' ? (
          <div className="flex flex-col gap-3">
            <div
              className="rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <label
                className="mb-1.5 block text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                地图标注文字（输入后点击画布放置）
              </label>
              <input
                type="text"
                value={labelText}
                onChange={(e) => onChangeLabelText(e.target.value)}
                placeholder="如：中央城区 / 北境雪原 / 地下遗迹"
                className="font-serif-literary w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div
              className="rounded-[12px] p-3"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="mb-2 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                标注字号
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { size: 12, label: '小 · 局部' },
                  { size: 15, label: '中 · 区域' },
                  { size: 21, label: '大 · 版块' },
                ].map((opt) => {
                  const active = labelFontSize === opt.size;
                  return (
                    <button
                      key={opt.size}
                      type="button"
                      onClick={() => onChangeLabelFontSize(opt.size)}
                      className="cursor-pointer rounded-lg py-1.5 text-[11px] font-medium"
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
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : activeTool === 'eraser' ? (
          <div
            className="rounded-[16px] p-4 text-[12px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px dashed var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            点击或按住鼠标划过任意<strong>手绘图形、线条、素材或标注文字</strong>即可擦除（不影响地点图钉与章节路线，可随时撤销）。
          </div>
        ) : (
          /* select / edit mode：支持拖动框选批量移动删除，或单选微调方圆/线条/素材/文字 */
          <div className="flex flex-col gap-3">
            {selectedCount > 1 ? (
              <div
                className="flex flex-col gap-3 rounded-[12px] p-3.5"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--color-fs)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    已框选 {selectedCount} 个元素
                  </span>
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="cursor-pointer text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    取消选择
                  </button>
                </div>
                <p
                  className="m-0 text-[11px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  直接拖拽任意已选中元素即可整体移动，按 Delete 键或点击下方按钮一键批量删除。
                </p>
                <button
                  type="button"
                  onClick={onDeleteBatch}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-2 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--danger-bg)',
                    color: 'var(--danger-color)',
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  批量删除这 {selectedCount} 个元素
                </button>
              </div>
            ) : selectedPlacedStroke ? (
              <div
                className="flex flex-col gap-3 rounded-[12px] p-3"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--color-fs)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    已选中落笔元素（可直接拖拽移动）
                  </span>
                  <button
                    type="button"
                    onClick={onDeletePlacedStroke}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </button>
                </div>

                {/* 切换已落笔元素的材质 */}
                <div>
                  <div
                    className="mb-1.5 text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    切换笔刷材质
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {BRUSH_ITEMS.map((b) => {
                      const active = selectedPlacedStroke.brush === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            onUpdatePlacedStrokeStyle({ brush: b.id })
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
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
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: b.swatch }}
                          />
                          {b.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 修改笔触粗细 */}
                <div>
                  <div
                    className="mb-1.5 text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    线条粗细 ({selectedPlacedStroke.strokeWidth}px)
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[2, 4, 8, 14].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          onUpdatePlacedStrokeStyle({ strokeWidth: w })
                        }
                        className="cursor-pointer rounded-lg py-1 text-[11px] font-medium"
                        style={{
                          backgroundColor:
                            selectedPlacedStroke.strokeWidth === w
                              ? 'var(--text-primary)'
                              : 'var(--bg-surface)',
                          color:
                            selectedPlacedStroke.strokeWidth === w
                              ? 'var(--bg-surface)'
                              : 'var(--text-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        {w}px
                      </button>
                    ))}
                  </div>
                </div>

                {/* 方/圆宽高独立微调（除画布上直接拖四角圆点外） */}
                {selectedPlacedStroke.shape === 'rect' ||
                selectedPlacedStroke.shape === 'circle' ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span style={{ color: 'var(--text-muted)' }}>
                        宽 / 高微调（也可直接拖四角圆点）
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => onAdjustPlacedShapeSize(-16, 0)}
                        className="cursor-pointer rounded-lg py-1 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        宽 -
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustPlacedShapeSize(16, 0)}
                        className="cursor-pointer rounded-lg py-1 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        宽 +
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustPlacedShapeSize(0, -16)}
                        className="cursor-pointer rounded-lg py-1 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        高 -
                      </button>
                      <button
                        type="button"
                        onClick={() => onAdjustPlacedShapeSize(0, 16)}
                        className="cursor-pointer rounded-lg py-1 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        高 +
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* 等比缩放已落笔图形 */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    缩放图形
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onScalePlacedStroke(0.88)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <ZoomOut className="h-3 w-3" />
                      缩小
                    </button>
                    <button
                      type="button"
                      onClick={() => onScalePlacedStroke(1.14)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <ZoomIn className="h-3 w-3" />
                      放大
                    </button>
                  </div>
                </div>
              </div>
            ) : selectedPlacedStamp ? (
              <div
                className="flex flex-col gap-2.5 rounded-[12px] p-3"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--color-fs)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    已选中素材（可直接拖拽位置）
                  </span>
                  <button
                    type="button"
                    onClick={onDeletePlacedStamp}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </button>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span style={{ color: 'var(--text-muted)' }}>缩放比例</span>
                    <span className="tabular-nums">
                      {Math.round(selectedPlacedStamp.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.8}
                    step={0.1}
                    value={selectedPlacedStamp.scale}
                    onChange={(e) =>
                      onUpdatePlacedStamp({ scale: Number(e.target.value) })
                    }
                    className="ink-range"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    旋转角度 ({selectedPlacedStamp.rotation}°)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlacedStamp({
                        rotation: (selectedPlacedStamp.rotation + 15) % 360,
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RotateCw className="h-3 w-3" />
                    旋转 15°
                  </button>
                </div>
              </div>
            ) : selectedPlacedLabel ? (
              <div
                className="flex flex-col gap-2.5 rounded-[12px] p-3"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--color-fs)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    已选中地图文字
                  </span>
                  <button
                    type="button"
                    onClick={onDeletePlacedLabel}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-0.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                    删除
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedPlacedLabel.text}
                  onChange={(e) =>
                    onUpdatePlacedLabel({ text: e.target.value })
                  }
                  className="font-serif-literary w-full rounded-[6px] px-2.5 py-1.5 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: 'var(--text-muted)' }}>字号</span>
                  <div className="flex gap-1">
                    {[12, 15, 21].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdatePlacedLabel({ fontSize: sz })}
                        className="cursor-pointer rounded px-2 py-0.5 text-[11px]"
                        style={{
                          backgroundColor:
                            selectedPlacedLabel.fontSize === sz
                              ? 'var(--text-primary)'
                              : 'var(--bg-surface)',
                          color:
                            selectedPlacedLabel.fontSize === sz
                              ? 'var(--bg-surface)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="rounded-[16px] p-4 text-[12px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px dashed var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                点击任意元素单选，或在空白处<strong>按住拖拽框选</strong>多个元素进行批量移动与删除；选中方形/圆形/直线后可直接拖动角点微调尺寸。
              </div>
            )}
          </div>
        )}
      </div>

      {/* 底栏：AI 绘图入口 + 基底切换 + 撤销/重做 + 清空 + 完成 */}
      <div
        className="flex flex-col gap-2 px-4 py-3"
        style={{
          backgroundColor: 'var(--bg-base)',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={onOpenAiMapStudio}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[12px] font-medium transition-opacity hover:opacity-85"
          style={{
            backgroundColor: 'var(--color-lore-bg)',
            color: 'var(--color-lore)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          ✦ AI 一键生成底图蓝图
        </button>
        {!hasCustomBgImage ? (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span
              className="inline-flex items-center gap-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <Layers className="h-3 w-3" />
              底图基底
            </span>
            <div
              className="inline-flex rounded-full p-0.5"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => onTogglePresetLand(true)}
                className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: showPresetLand
                    ? 'var(--bg-surface)'
                    : 'transparent',
                  color: showPresetLand
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
                }}
              >
                默认地形
              </button>
              <button
                type="button"
                onClick={() => onTogglePresetLand(false)}
                className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: !showPresetLand
                    ? 'var(--bg-surface)'
                    : 'transparent',
                  color: !showPresetLand
                    ? 'var(--text-primary)'
                    : 'var(--text-muted)',
                }}
              >
                空白画布
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="撤销 (Ctrl+Z)"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="重做 (Ctrl+Y)"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg disabled:opacity-35"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  setTimeout(() => setConfirmClear(false), 3000);
                  return;
                }
                setConfirmClear(false);
                onClearAll();
              }}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium"
              style={{
                backgroundColor: confirmClear
                  ? 'var(--danger-color)'
                  : 'var(--danger-bg)',
                color: confirmClear
                  ? 'var(--bg-surface)'
                  : 'var(--danger-color)',
              }}
            >
              <Trash2 className="h-3 w-3" />
              {confirmClear ? '确认清空' : '清空'}
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseDrawingMode}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-3 text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--text-primary)',
              color: 'var(--bg-surface)',
            }}
          >
            <Check className="h-3.5 w-3.5" />
            完成绘制
          </button>
        </div>
      </div>
    </motion.aside>
  );
}
