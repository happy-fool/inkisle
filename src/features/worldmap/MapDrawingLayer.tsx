import { memo } from 'react';
import {
  BUILTIN_MAP_ASSET_MAP,
  type CustomMapAsset,
} from '@/features/worldmap/mapAssets';
import type {
  MapBrushKind,
  MapPoint,
  MapSelectionRef,
  MapShapeKind,
  MapStampInstance,
  MapStroke,
  MapTextLabel,
} from '@/stores/mapDrawingStore';

export type MapDrawTool = 'select' | 'brush' | 'stamp' | 'label' | 'eraser';
export type ShapeHandleKind = 'nw' | 'ne' | 'se' | 'sw' | 'start' | 'end';

export function buildSmoothSvgPath(points: MapPoint[], closed = false): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${(p.y + 0.5).toFixed(1)}`;
  }

  const first = points[0]!;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;

  for (let i = 1; i < points.length - 1; i += 1) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }

  const last = points[points.length - 1]!;
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  if (closed && points.length >= 3) {
    d += ' Z';
  }
  return d;
}

function computeStrokeBounds(points: MapPoint[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(12, maxX - minX),
    height: Math.max(12, maxY - minY),
  };
}

function getStrokePresentation(brush: MapBrushKind, strokeWidth: number) {
  switch (brush) {
    case 'land':
      return {
        fill: 'var(--map-land)',
        fillOpacity: 0.96,
        stroke: 'var(--map-land-stroke)',
        strokeWidth: Math.max(1.8, strokeWidth * 0.45),
        dashArray: undefined,
        closed: true,
      };
    case 'lake':
      return {
        fill: 'var(--map-sea)',
        fillOpacity: 0.94,
        stroke: 'var(--color-char)',
        strokeWidth: Math.max(1.4, strokeWidth * 0.4),
        dashArray: undefined,
        closed: true,
      };
    case 'wash':
      return {
        fill: 'var(--color-loc-bg)',
        fillOpacity: 0.72,
        stroke: 'var(--color-loc)',
        strokeWidth: Math.max(1.2, strokeWidth * 0.35),
        dashArray: '4 4',
        closed: true,
      };
    case 'river':
      return {
        fill: 'none',
        fillOpacity: 1,
        stroke: 'var(--color-char)',
        strokeWidth,
        dashArray: undefined,
        closed: false,
      };
    case 'road':
      return {
        fill: 'none',
        fillOpacity: 1,
        stroke: 'var(--color-fs)',
        strokeWidth: Math.max(1.8, strokeWidth * 0.75),
        dashArray: '6 5',
        closed: false,
      };
    case 'border':
      return {
        fill: 'none',
        fillOpacity: 1,
        stroke: 'var(--color-lore)',
        strokeWidth: Math.max(2, strokeWidth * 0.8),
        dashArray: '2 5',
        closed: false,
      };
    case 'ink':
    default:
      return {
        fill: 'none',
        fillOpacity: 1,
        stroke: 'var(--map-ink)',
        strokeWidth: Math.max(1.5, strokeWidth * 0.65),
        dashArray: undefined,
        closed: false,
      };
  }
}

interface MapDrawingLayerProps {
  strokes: MapStroke[];
  stamps: MapStampInstance[];
  labels: MapTextLabel[];
  customAssets: CustomMapAsset[];
  drawingMode: boolean;
  activeTool: MapDrawTool;
  activeDraftStroke: {
    brush: MapBrushKind;
    shape?: MapShapeKind;
    points: MapPoint[];
    strokeWidth: number;
  } | null;
  selectedItems: MapSelectionRef[];
  marqueeRect: { x: number; y: number; width: number; height: number } | null;
  cursorPreview: {
    x: number;
    y: number;
    kind: 'stamp' | 'label';
    assetSource?: 'builtin' | 'custom';
    assetId?: string;
    scale?: number;
    text?: string;
    fontSize?: number;
  } | null;
  onEraseStroke: (strokeId: string) => void;
  onEraseStamp: (stampId: string) => void;
  onEraseLabel: (labelId: string) => void;
  onStrokePointerDown: (
    event: React.PointerEvent<SVGGElement>,
    stroke: MapStroke,
  ) => void;
  onShapeHandlePointerDown: (
    event: React.PointerEvent<SVGCircleElement>,
    stroke: MapStroke,
    handle: ShapeHandleKind,
  ) => void;
  onStampPointerDown: (
    event: React.PointerEvent<SVGGElement>,
    stamp: MapStampInstance,
  ) => void;
  onLabelPointerDown: (
    event: React.PointerEvent<SVGGElement>,
    label: MapTextLabel,
  ) => void;
}

function MapDrawingLayerComponent({
  strokes,
  stamps,
  labels,
  customAssets,
  drawingMode,
  activeTool,
  activeDraftStroke,
  selectedItems,
  marqueeRect,
  cursorPreview,
  onEraseStroke,
  onEraseStamp,
  onEraseLabel,
  onStrokePointerDown,
  onShapeHandlePointerDown,
  onStampPointerDown,
  onLabelPointerDown,
}: MapDrawingLayerProps) {
  const customAssetMap = new Map(customAssets.map((a) => [a.id, a]));
  const isEraser = drawingMode && activeTool === 'eraser';
  const isSelect = drawingMode && activeTool === 'select';
  const selectedStrokeIds = new Set(
    selectedItems.filter((i) => i.kind === 'stroke').map((i) => i.id),
  );
  const selectedStampIds = new Set(
    selectedItems.filter((i) => i.kind === 'stamp').map((i) => i.id),
  );
  const selectedLabelIds = new Set(
    selectedItems.filter((i) => i.kind === 'label').map((i) => i.id),
  );
  const singleSelectedStrokeId =
    selectedItems.length === 1 && selectedItems[0]?.kind === 'stroke'
      ? selectedItems[0].id
      : null;

  // 分层：区域面（陆地/湖泊/水彩）在最下层，线条在其上，素材与铭文在最上
  const areaStrokes = strokes.filter(
    (s) => s.brush === 'land' || s.brush === 'lake' || s.brush === 'wash',
  );
  const lineStrokes = strokes.filter(
    (s) => s.brush !== 'land' && s.brush !== 'lake' && s.brush !== 'wash',
  );

  const renderStroke = (
    stroke: {
      id: string;
      brush: MapBrushKind;
      shape?: MapShapeKind;
      points: MapPoint[];
      strokeWidth: number;
    },
    isDraft = false,
  ) => {
    if (stroke.points.length === 0) return null;
    const pres = getStrokePresentation(stroke.brush, stroke.strokeWidth);
    const shape: MapShapeKind = stroke.shape ?? 'freehand';
    const isSelected =
      !isDraft && drawingMode && selectedStrokeIds.has(stroke.id);
    const showShapeHandles =
      isSelected &&
      isSelect &&
      singleSelectedStrokeId === stroke.id &&
      (shape === 'rect' || shape === 'circle' || shape === 'line');
    const interactive = !isDraft && (isEraser || isSelect);

    const p0 = stroke.points[0]!;
    const pLast = stroke.points[stroke.points.length - 1]!;
    const rx = Math.abs(pLast.x - p0.x) / 2;
    const ry = Math.abs(pLast.y - p0.y) / 2;
    const minX = Math.min(p0.x, pLast.x);
    const minY = Math.min(p0.y, pLast.y);
    const rectW = Math.abs(pLast.x - p0.x);
    const rectH = Math.abs(pLast.y - p0.y);
    const cx = (p0.x + pLast.x) / 2;
    const cy = (p0.y + pLast.y) / 2;

    const freehandPath =
      shape === 'freehand' ? buildSmoothSvgPath(stroke.points, pres.closed) : '';
    const linePath =
      shape === 'line'
        ? `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} L ${pLast.x.toFixed(1)} ${pLast.y.toFixed(1)}`
        : '';

    const bounds = isSelected ? computeStrokeBounds(stroke.points) : null;

    const fillVal =
      shape === 'line' ? 'none' : pres.fill;

    return (
      <g
        key={stroke.id}
        onPointerDown={(e) => {
          if (isDraft) return;
          if (isEraser) {
            e.stopPropagation();
            onEraseStroke(stroke.id);
          } else if (isSelect) {
            onStrokePointerDown(e, stroke as MapStroke);
          }
        }}
        onPointerEnter={(e) => {
          if (isEraser && !isDraft && (e.buttons & 1) === 1) {
            onEraseStroke(stroke.id);
          }
        }}
        style={{
          cursor: isEraser && !isDraft
            ? 'not-allowed'
            : isSelect && !isDraft
              ? 'move'
              : undefined,
          pointerEvents: interactive ? 'auto' : 'none',
        }}
      >
        {/* 陆地外缘柔和轮廓光晕 */}
        {stroke.brush === 'land' && shape === 'freehand' ? (
          <path
            d={freehandPath}
            fill="none"
            stroke="var(--map-land-stroke)"
            strokeWidth={pres.strokeWidth + 6}
            strokeLinejoin="round"
            opacity={0.18}
          />
        ) : null}

        {/* 拾取/橡皮擦透明加宽热区 */}
        {interactive && (shape === 'freehand' || shape === 'line') && !pres.closed ? (
          <path
            d={shape === 'line' ? linePath : freehandPath}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(18, pres.strokeWidth + 12)}
            strokeLinecap="round"
          />
        ) : null}

        {shape === 'rect' ? (
          <rect
            x={minX}
            y={minY}
            width={Math.max(2, rectW)}
            height={Math.max(2, rectH)}
            rx={6}
            fill={fillVal}
            fillOpacity={isDraft ? pres.fillOpacity * 0.72 : pres.fillOpacity}
            stroke={pres.stroke}
            strokeWidth={pres.strokeWidth}
            strokeDasharray={pres.dashArray}
            opacity={isDraft ? 0.85 : 0.94}
          />
        ) : shape === 'circle' ? (
          <ellipse
            cx={cx}
            cy={cy}
            rx={Math.max(2, rx)}
            ry={Math.max(2, ry)}
            fill={fillVal}
            fillOpacity={isDraft ? pres.fillOpacity * 0.72 : pres.fillOpacity}
            stroke={pres.stroke}
            strokeWidth={pres.strokeWidth}
            strokeDasharray={pres.dashArray}
            opacity={isDraft ? 0.85 : 0.94}
          />
        ) : shape === 'line' ? (
          <path
            d={linePath}
            fill="none"
            stroke={pres.stroke}
            strokeWidth={pres.strokeWidth}
            strokeLinecap="round"
            strokeDasharray={pres.dashArray}
            opacity={isDraft ? 0.85 : 0.94}
          />
        ) : (
          <path
            d={freehandPath}
            fill={pres.fill}
            fillOpacity={isDraft ? pres.fillOpacity * 0.72 : pres.fillOpacity}
            stroke={pres.stroke}
            strokeWidth={pres.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={pres.dashArray}
            opacity={isDraft ? 0.85 : 0.94}
          />
        )}

        {/* 选中落笔元素的虚线选框 */}
        {bounds ? (
          <rect
            x={bounds.x - 8}
            y={bounds.y - 8}
            width={bounds.width + 16}
            height={bounds.height + 16}
            rx={8}
            fill="none"
            stroke="var(--color-fs)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            style={{ pointerEvents: 'none' }}
          />
        ) : null}

        {/* 方/圆/直线可拖拽微调控制点 */}
        {showShapeHandles ? (
          shape === 'line' ? (
            <>
              <circle
                cx={p0.x}
                cy={p0.y}
                r={6.5}
                fill="var(--bg-surface)"
                stroke="var(--color-fs)"
                strokeWidth={2}
                style={{ cursor: 'crosshair', pointerEvents: 'auto' }}
                onPointerDown={(e) =>
                  onShapeHandlePointerDown(e, stroke as MapStroke, 'start')
                }
              />
              <circle
                cx={pLast.x}
                cy={pLast.y}
                r={6.5}
                fill="var(--bg-surface)"
                stroke="var(--color-fs)"
                strokeWidth={2}
                style={{ cursor: 'crosshair', pointerEvents: 'auto' }}
                onPointerDown={(e) =>
                  onShapeHandlePointerDown(e, stroke as MapStroke, 'end')
                }
              />
            </>
          ) : (
            (
              [
                { k: 'nw' as const, x: minX, y: minY, cur: 'nwse-resize' },
                { k: 'ne' as const, x: minX + rectW, y: minY, cur: 'nesw-resize' },
                { k: 'se' as const, x: minX + rectW, y: minY + rectH, cur: 'nwse-resize' },
                { k: 'sw' as const, x: minX, y: minY + rectH, cur: 'nesw-resize' },
              ] as const
            ).map((h) => (
              <circle
                key={h.k}
                cx={h.x}
                cy={h.y}
                r={6}
                fill="var(--bg-surface)"
                stroke="var(--color-fs)"
                strokeWidth={2}
                style={{ cursor: h.cur, pointerEvents: 'auto' }}
                onPointerDown={(e) =>
                  onShapeHandlePointerDown(e, stroke as MapStroke, h.k)
                }
              />
            ))
          )
        ) : null}
      </g>
    );
  };

  const renderStampContent = (
    assetSource: 'builtin' | 'custom',
    assetId: string,
  ) => {
    if (assetSource === 'builtin') {
      const asset = BUILTIN_MAP_ASSET_MAP.get(assetId);
      return asset ? asset.renderSvg() : null;
    }
    const custom = customAssetMap.get(assetId);
    if (!custom) return null;
    const half = (custom.defaultSize || 64) / 2;
    return (
      <image
        href={custom.dataUrl}
        x={-half}
        y={-half}
        width={half * 2}
        height={half * 2}
        preserveAspectRatio="xMidYMid meet"
      />
    );
  };

  return (
    <g>
      {/* 手绘抖动墨线滤镜：让矢量线条带有轻微手抖与墨水晕边质感 */}
      <defs>
        <filter
          id="ink-wobble"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
          colorInterpolationFilters="sRGB"
        >
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="2.2"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>

      {/* 1. 手绘区域与水域面层 */}
      <g filter="url(#ink-wobble)">
        {areaStrokes.map((s) => renderStroke(s, false))}
      </g>

      {/* 2. 手绘水系、道路、疆界、墨线层 */}
      <g filter="url(#ink-wobble)">
        {lineStrokes.map((s) => renderStroke(s, false))}
      </g>

      {/* 正在落笔的实时预览笔画 */}
      {activeDraftStroke
        ? renderStroke({ id: '__draft__', ...activeDraftStroke }, true)
        : null}

      {/* 3. 已放置的地图素材印章层 */}
      <g filter="url(#ink-wobble)">
        {stamps.map((stamp) => {
          const isSelected = drawingMode && selectedStampIds.has(stamp.id);
          const interactive = isSelect || isEraser;

          return (
            <g
              key={stamp.id}
              transform={`translate(${stamp.x}, ${stamp.y}) rotate(${stamp.rotation}) scale(${stamp.scale.toFixed(2)})`}
              onPointerDown={(e) => {
                if (isEraser) {
                  e.stopPropagation();
                  onEraseStamp(stamp.id);
                } else if (isSelect) {
                  onStampPointerDown(e, stamp);
                }
              }}
              onPointerEnter={(e) => {
                if (isEraser && (e.buttons & 1) === 1) {
                  onEraseStamp(stamp.id);
                }
              }}
              style={{
                cursor: isEraser
                  ? 'not-allowed'
                  : isSelect
                    ? 'move'
                    : undefined,
                pointerEvents: interactive ? 'auto' : 'none',
              }}
            >
              {interactive ? (
                <rect
                  x={-32}
                  y={-30}
                  width={64}
                  height={60}
                  rx={8}
                  fill={isSelected ? 'var(--color-fs-bg)' : 'transparent'}
                  stroke={isSelected ? 'var(--color-fs)' : 'transparent'}
                  strokeWidth={1.4 / Math.max(0.5, stamp.scale)}
                  strokeDasharray="4 3"
                />
              ) : null}
              {renderStampContent(stamp.assetSource, stamp.assetId)}
            </g>
          );
        })}
      </g>

      {/* 4. 手绘地理铭文文字层 */}
      <g>
        {labels.map((lbl) => {
          const isSelected = drawingMode && selectedLabelIds.has(lbl.id);
          const interactive = isSelect || isEraser;
          const boxW = Math.max(
            48,
            lbl.text.length * (lbl.fontSize * 1.15) + 18,
          );
          const boxH = lbl.fontSize + 14;

          return (
            <g
              key={lbl.id}
              transform={`translate(${lbl.x}, ${lbl.y})`}
              onPointerDown={(e) => {
                if (isEraser) {
                  e.stopPropagation();
                  onEraseLabel(lbl.id);
                } else if (isSelect) {
                  onLabelPointerDown(e, lbl);
                }
              }}
              onPointerEnter={(e) => {
                if (isEraser && (e.buttons & 1) === 1) {
                  onEraseLabel(lbl.id);
                }
              }}
              style={{
                cursor: isEraser
                  ? 'not-allowed'
                  : isSelect
                    ? 'move'
                    : undefined,
                pointerEvents: interactive ? 'auto' : 'none',
              }}
            >
              {interactive ? (
                <rect
                  x={-boxW / 2}
                  y={-boxH / 2}
                  width={boxW}
                  height={boxH}
                  rx={6}
                  fill={isSelected ? 'var(--color-fs-bg)' : 'transparent'}
                  stroke={isSelected ? 'var(--color-fs)' : 'transparent'}
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              ) : null}
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={lbl.fontSize}
                letterSpacing="0.24em"
                fill="var(--map-ink)"
                opacity={0.78}
                className="font-serif-literary"
              >
                {lbl.text}
              </text>
            </g>
          );
        })}
      </g>

      {/* 5. 拖动框选矩形 */}
      {drawingMode && marqueeRect ? (
        <rect
          x={marqueeRect.x}
          y={marqueeRect.y}
          width={marqueeRect.width}
          height={marqueeRect.height}
          rx={4}
          fill="var(--color-fs-bg)"
          stroke="var(--color-fs)"
          strokeWidth={1.5}
          strokeDasharray="5 4"
          style={{ pointerEvents: 'none' }}
        />
      ) : null}

      {/* 6. 放置素材 / 铭文时的半透明鼠标跟随幽灵预览 */}
      {drawingMode && cursorPreview ? (
        <g
          transform={`translate(${cursorPreview.x.toFixed(1)}, ${cursorPreview.y.toFixed(1)})${
            cursorPreview.kind === 'stamp' && cursorPreview.scale
              ? ` scale(${cursorPreview.scale.toFixed(2)})`
              : ''
          }`}
          opacity={0.52}
          style={{ pointerEvents: 'none' }}
        >
          {cursorPreview.kind === 'stamp' &&
          cursorPreview.assetSource &&
          cursorPreview.assetId ? (
            renderStampContent(cursorPreview.assetSource, cursorPreview.assetId)
          ) : cursorPreview.kind === 'label' && cursorPreview.text ? (
            <text
              x={0}
              y={0}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={cursorPreview.fontSize ?? 15}
              letterSpacing="0.24em"
              fill="var(--map-ink)"
              className="font-serif-literary"
            >
              {cursorPreview.text}
            </text>
          ) : null}
        </g>
      ) : null}
    </g>
  );
}

export const MapDrawingLayer = memo(MapDrawingLayerComponent);
