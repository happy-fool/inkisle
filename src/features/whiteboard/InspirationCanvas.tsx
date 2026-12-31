import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bold,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  FileCode2,
  FileText,
  FolderPlus,
  GitBranch,
  Hand,
  ImagePlus,
  Layers,
  Lightbulb,
  Link2,
  MapPin,
  Maximize2,
  Minus,
  MousePointer2,
  Palette,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  SquareDashedMousePointer,
  Stamp,
  SwatchBook,
  Trash2,
  Type,
  Undo2,
  Unlink,
  User,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildCurlyBraceSvgPath,
  computeBraceBounds,
  exportInspirationBoardToPng,
  exportInspirationBoardToSvg,
  readAndOptimizeBoardImage,
} from '@/features/whiteboard/boardExport';
import { BoardColorPopover } from '@/features/whiteboard/BoardColorPopover';
import { BoardStyleLibraryPanel } from '@/features/whiteboard/BoardStyleLibraryPanel';
import { MindMapImportModal } from '@/features/whiteboard/MindMapImportModal';
import { createId } from '@/lib/device';
import {
  buildMindMapNodesFromMarkdown,
  estimateMindMapNodeSize,
  exportMindMapToMarkdown,
  layoutMindMapNodes,
} from '@/lib/mindMapMarkdown';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { subscribeTouchBoardDrop } from '@/lib/touchBoardDrag';
import { useBookStore } from '@/stores/bookStore';
import {
  COLOR_TOKEN_STYLES,
  DEFAULT_CODEX_CATEGORIES,
  resolveEntityCategory,
  useCodexMetaStore,
} from '@/stores/codexMetaStore';
import {
  EMPTY_INSPIRATION_BOARD,
  flushInspirationBoardPersist,
  INSPIRATION_COLORS,
  INSPIRATION_STAMP_PRESETS,
  makeInspirationScopeKey,
  resolveInspirationColor,
  useInspirationBoardStore,
  type AnchorSide,
  type ArrowRoutingMode,
  type ArrowSnapBinding,
  type ArrowSnapTargetKind,
  type BraceTargetRef,
  type InspirationCard,
  type InspirationCardLink,
  type InspirationColorToken,
  type InspirationMindMapNode,
  type MindMapBranchLineStyle,
  type MindMapLayoutDir,
  type MindMapNodeStyle,
  type PasteBoardPayload,
} from '@/stores/inspirationBoardStore';
import type {
  BoardStylePayload,
  BoardStylePreset,
  BoardStyleTargetKind,
} from '@/stores/boardStylePresetStore';
import { useUiStore } from '@/stores/uiStore';

type InspirationTool =
  | 'select'
  | 'pan'
  | 'marquee'
  | 'card'
  | 'mindmap'
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'arrow'
  | 'text'
  | 'stamp'
  | 'eraser';

type CanvasObjKind =
  | 'card'
  | 'shape'
  | 'arrow'
  | 'text'
  | 'stamp'
  | 'stroke'
  | 'image'
  | 'mindmap';

let boardClipboard: { payload: PasteBoardPayload; pasteCount: number } | null =
  null;

interface CanvasObjRef {
  kind: CanvasObjKind;
  id: string;
}

interface InspirationCanvasProps {
  bookId: string;
  boardId: string;
  boardName: string;
  backgroundColor: string;
  gridMode: 'dots' | 'lines' | 'none';
}

const COLOR_KEYS: ReadonlyArray<InspirationColorToken> = [
  'ink',
  'char',
  'loc',
  'lore',
  'fs',
  'stage',
];

const SWATCH_STORAGE_KEY = 'inkisle_insp_swatches_v1';
const WIDTH_PRESETS_STORAGE_KEY = 'inkisle_insp_widths_v1';
const VIEWPORT_STORAGE_KEY = 'inkisle_insp_viewport_v1';
const DEFAULT_VIEWPORT = { x: 60, y: 60, zoom: 1 };

function readStoredViewport(scopeKey: string): { x: number; y: number; zoom: number } {
  if (typeof window === 'undefined') return DEFAULT_VIEWPORT;
  try {
    const raw = window.localStorage.getItem(VIEWPORT_STORAGE_KEY);
    if (!raw) return DEFAULT_VIEWPORT;
    const map = JSON.parse(raw) as Record<
      string,
      { x?: unknown; y?: unknown; zoom?: unknown }
    >;
    const entry = map[scopeKey];
    if (
      entry &&
      typeof entry.x === 'number' &&
      Number.isFinite(entry.x) &&
      typeof entry.y === 'number' &&
      Number.isFinite(entry.y) &&
      typeof entry.zoom === 'number' &&
      Number.isFinite(entry.zoom) &&
      entry.zoom >= 0.35 &&
      entry.zoom <= 2
    ) {
      return { x: entry.x, y: entry.y, zoom: entry.zoom };
    }
    return DEFAULT_VIEWPORT;
  } catch {
    return DEFAULT_VIEWPORT;
  }
}

function writeStoredViewport(
  scopeKey: string,
  vp: { x: number; y: number; zoom: number },
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(VIEWPORT_STORAGE_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, { x: number; y: number; zoom: number }>)
      : {};
    map[scopeKey] = {
      x: Math.round(vp.x * 10) / 10,
      y: Math.round(vp.y * 10) / 10,
      zoom: Math.round(vp.zoom * 1000) / 1000,
    };
    window.localStorage.setItem(VIEWPORT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}
const DEFAULT_WIDTH_PRESETS: [number, number, number] = [1.5, 3, 5.5];
const WIDTH_SLOT_LABELS: readonly [string, string, string] = ['细', '中', '粗'];

interface ToolbarToolItem {
  id: Exclude<InspirationTool, 'stamp'>;
  label: string;
  shortcut?: string;
  Icon: typeof MousePointer2;
}

const TOOLBAR_GROUPS: ReadonlyArray<ReadonlyArray<ToolbarToolItem>> = [
  [
    { id: 'select', label: '选择', shortcut: '1', Icon: MousePointer2 },
    { id: 'pan', label: '平移', shortcut: '2', Icon: Hand },
    { id: 'marquee', label: '框选', shortcut: 'B', Icon: SquareDashedMousePointer },
  ],
  [
    { id: 'card', label: '灵感卡', shortcut: '3', Icon: Lightbulb },
    { id: 'mindmap', label: '思维导图', shortcut: 'M', Icon: GitBranch },
    { id: 'pen', label: '画笔', shortcut: '4', Icon: PenTool },
    { id: 'eraser', label: '橡皮擦', shortcut: '5', Icon: Eraser },
  ],
  [
    { id: 'rect', label: '方框', shortcut: '6', Icon: Square },
    { id: 'ellipse', label: '圆形', shortcut: '7', Icon: Circle },
    { id: 'diamond', label: '菱形', shortcut: '8', Icon: Diamond },
    { id: 'arrow', label: '箭头', shortcut: '9', Icon: ArrowUpRight },
  ],
  [{ id: 'text', label: '文字', shortcut: '0', Icon: Type }],
];

function isStyleRelevantTool(t: InspirationTool): boolean {
  return (
    t === 'pen' ||
    t === 'rect' ||
    t === 'ellipse' ||
    t === 'diamond' ||
    t === 'arrow' ||
    t === 'card' ||
    t === 'text' ||
    t === 'stamp'
  );
}

const TOOL_SHORTCUT_MAP: Record<string, InspirationTool> = {
  '1': 'select',
  '2': 'pan',
  'b': 'marquee',
  'B': 'marquee',
  '3': 'card',
  'm': 'mindmap',
  'M': 'mindmap',
  '4': 'pen',
  '5': 'eraser',
  '6': 'rect',
  '7': 'ellipse',
  '8': 'diamond',
  '9': 'arrow',
  '0': 'text',
  '-': 'stamp',
};

function readStoredSwatches(): Partial<Record<InspirationColorToken, string>> {
  try {
    const raw = localStorage.getItem(SWATCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<InspirationColorToken, string>> = {};
    for (const k of COLOR_KEYS) {
      const v = parsed[k];
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function readStoredWidthPresets(): [number, number, number] {
  try {
    const raw = localStorage.getItem(WIDTH_PRESETS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_WIDTH_PRESETS] as [number, number, number];
    const parsed = JSON.parse(raw) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      parsed.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0.5 && n <= 16)
    ) {
      return [parsed[0], parsed[1], parsed[2]];
    }
    return [...DEFAULT_WIDTH_PRESETS] as [number, number, number];
  } catch {
    return [...DEFAULT_WIDTH_PRESETS] as [number, number, number];
  }
}

function mapCodexTokenToInspiration(token: string): InspirationColorToken {
  if (
    token === 'char' ||
    token === 'loc' ||
    token === 'lore' ||
    token === 'fs' ||
    token === 'stage'
  ) {
    return token;
  }
  return 'stage';
}

const ANCHOR_SIDES: ReadonlyArray<AnchorSide> = ['top', 'right', 'bottom', 'left'];
const MINDMAP_QUICK_ICONS: ReadonlyArray<string> = [
  '💡',
  '⚡',
  '🔥',
  '⭐',
  '🚩',
  '👤',
  '📍',
  '✅',
];

function getRectAnchorPos(
  x: number,
  y: number,
  w: number,
  h: number,
  side: AnchorSide,
): { x: number; y: number } {
  if (side === 'top') return { x: x + w / 2, y };
  if (side === 'bottom') return { x: x + w / 2, y: y + h };
  if (side === 'left') return { x, y: y + h / 2 };
  return { x: x + w, y: y + h / 2 };
}

type ColorPopoverContext =
  | {
      mode: 'swatch';
      token: InspirationColorToken;
      targetObj?: CanvasObjRef | { kind: 'group'; id: string };
      x: number;
      y: number;
    }
  | { mode: 'mindmap-border'; nodeId: string; x: number; y: number }
  | { mode: 'mindmap-text'; nodeId: string; x: number; y: number }
  | { mode: 'link'; linkId: string; x: number; y: number }
  | { mode: 'brace'; braceId: string; x: number; y: number };

function objKey(ref: CanvasObjRef): string {
  return `${ref.kind}:${ref.id}`;
}

function getCardAnchorPos(
  card: InspirationCard,
  side: AnchorSide,
): { x: number; y: number } {
  if (side === 'top') return { x: card.x + card.width / 2, y: card.y };
  if (side === 'bottom') {
    return { x: card.x + card.width / 2, y: card.y + card.height };
  }
  if (side === 'left') return { x: card.x, y: card.y + card.height / 2 };
  return { x: card.x + card.width, y: card.y + card.height / 2 };
}

function getAnchorNormal(side: AnchorSide): { dx: number; dy: number } {
  if (side === 'top') return { dx: 0, dy: -1 };
  if (side === 'bottom') return { dx: 0, dy: 1 };
  if (side === 'left') return { dx: -1, dy: 0 };
  return { dx: 1, dy: 0 };
}

function pickNearestAnchor(
  card: InspirationCard,
  px: number,
  py: number,
): AnchorSide {
  let best: AnchorSide = 'left';
  let bestDist = Infinity;
  for (const side of ANCHOR_SIDES) {
    const pos = getCardAnchorPos(card, side);
    const d = Math.hypot(px - pos.x, py - pos.y);
    if (d < bestDist) {
      bestDist = d;
      best = side;
    }
  }
  return best;
}

function buildDirectionalBezier(
  sx: number,
  sy: number,
  sSide: AnchorSide,
  tx: number,
  ty: number,
  tSide: AnchorSide,
): { path: string; midX: number; midY: number; c1x: number; c1y: number; c2x: number; c2y: number } {
  const dist = Math.hypot(tx - sx, ty - sy);
  const offset = Math.max(44, Math.min(180, dist * 0.42));
  const sn = getAnchorNormal(sSide);
  const tn = getAnchorNormal(tSide);
  const c1x = sx + sn.dx * offset;
  const c1y = sy + sn.dy * offset;
  const c2x = tx + tn.dx * offset;
  const c2y = ty + tn.dy * offset;
  // 三次贝塞尔 t=0.5 处的精确中点
  const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const midY = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
  return {
    path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`,
    midX,
    midY,
    c1x,
    c1y,
    c2x,
    c2y,
  };
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;
  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const midX = (points[i]!.x + points[i + 1]!.x) / 2;
    const midY = (points[i]!.y + points[i + 1]!.y) / 2;
    d += ` Q ${points[i]!.x.toFixed(1)} ${points[i]!.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function buildArrowHeadPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size = 13,
): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const a1 = angle - Math.PI / 6.8;
  const a2 = angle + Math.PI / 6.8;
  const p1x = x2 - size * Math.cos(a1);
  const p1y = y2 - size * Math.sin(a1);
  const p2x = x2 - size * Math.cos(a2);
  const p2y = y2 - size * Math.sin(a2);
  const notch = size * 0.72;
  const nx = x2 - notch * Math.cos(angle);
  const ny = y2 - notch * Math.sin(angle);
  return `M ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)} L ${nx.toFixed(1)} ${ny.toFixed(1)} Z`;
}

function shortenArrowLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headSize: number,
  arrowMode: 'end' | 'start' | 'both' | 'none',
): { lx1: number; ly1: number; lx2: number; ly2: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { lx1: x1, ly1: y1, lx2: x2, ly2: y2 };
  const ux = dx / dist;
  const uy = dy / dist;
  const hasStart = arrowMode === 'start' || arrowMode === 'both';
  const hasEnd = arrowMode === 'end' || arrowMode === 'both';
  const maxInset = hasStart && hasEnd ? dist * 0.42 : dist * 0.65;
  const inset = Math.min(maxInset, headSize * 0.68);
  return {
    lx1: hasStart ? x1 + ux * inset : x1,
    ly1: hasStart ? y1 + uy * inset : y1,
    lx2: hasEnd ? x2 - ux * inset : x2,
    ly2: hasEnd ? y2 - uy * inset : y2,
  };
}

const ARROW_HEAD_SIZE_PRESETS: ReadonlyArray<{ label: string; size: number }> = [
  { label: '小', size: 10 },
  { label: '中', size: 15 },
  { label: '大', size: 22 },
  { label: '特大', size: 30 },
];

const ARROW_ROUTING_OPTIONS: ReadonlyArray<{
  id: ArrowRoutingMode;
  label: string;
}> = [
  { id: 'straight', label: '直线' },
  { id: 'curved', label: '曲线' },
  { id: 'elbow', label: '折线' },
];

function buildRoutedArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  routing: ArrowRoutingMode,
  headSize: number,
  arrowMode: 'end' | 'start' | 'both' | 'none',
  curveOffset?: { dx: number; dy: number },
): {
  hitPath: string;
  shaftPath: string;
  endFromX: number;
  endFromY: number;
  startFromX: number;
  startFromY: number;
  handleX: number;
  handleY: number;
} {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const hasStart = arrowMode === 'start' || arrowMode === 'both';
  const hasEnd = arrowMode === 'end' || arrowMode === 'both';

  if (routing === 'curved') {
    const defaultBend = Math.min(96, Math.max(28, dist * 0.22));
    const nx = dist > 1 ? -dy / dist : 0;
    const ny = dist > 1 ? dx / dist : -1;
    const cx = curveOffset ? midX + curveOffset.dx : midX + nx * defaultBend;
    const cy = curveOffset ? midY + curveOffset.dy : midY + ny * defaultBend;

    const endVecX = x2 - cx;
    const endVecY = y2 - cy;
    const endLen = Math.hypot(endVecX, endVecY) || 1;
    const endInset = hasEnd ? Math.min(endLen * 0.45, headSize * 0.68) : 0;
    const sx2 = x2 - (endVecX / endLen) * endInset;
    const sy2 = y2 - (endVecY / endLen) * endInset;

    const startVecX = x1 - cx;
    const startVecY = y1 - cy;
    const startLen = Math.hypot(startVecX, startVecY) || 1;
    const startInset = hasStart ? Math.min(startLen * 0.45, headSize * 0.68) : 0;
    const sx1 = x1 - (startVecX / startLen) * startInset;
    const sy1 = y1 - (startVecY / startLen) * startInset;

    // 曲线中点 (t=0.5) 坐标用于放置拖拽弯曲手柄
    const curveMidX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
    const curveMidY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;

    return {
      hitPath: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      shaftPath: `M ${sx1.toFixed(1)} ${sy1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${sx2.toFixed(1)} ${sy2.toFixed(1)}`,
      endFromX: cx,
      endFromY: cy,
      startFromX: cx,
      startFromY: cy,
      handleX: curveMidX,
      handleY: curveMidY,
    };
  }

  if (routing === 'elbow') {
    const horizFirst = Math.abs(dx) >= Math.abs(dy);
    if (horizFirst) {
      const bendX = midX + (curveOffset?.dx ?? 0);
      const startSegLen = Math.abs(bendX - x1);
      const endSegLen = Math.abs(x2 - bendX);
      const sInset = hasStart ? Math.min(startSegLen * 0.6, headSize * 0.68) : 0;
      const eInset = hasEnd ? Math.min(endSegLen * 0.6, headSize * 0.68) : 0;
      const sx1 = x1 + Math.sign(bendX - x1 || 1) * sInset;
      const sx2 = x2 - Math.sign(x2 - bendX || 1) * eInset;
      return {
        hitPath: `M ${x1} ${y1} L ${bendX} ${y1} L ${bendX} ${y2} L ${x2} ${y2}`,
        shaftPath: `M ${sx1.toFixed(1)} ${y1} L ${bendX.toFixed(1)} ${y1} L ${bendX.toFixed(1)} ${y2} L ${sx2.toFixed(1)} ${y2}`,
        endFromX: bendX,
        endFromY: y2,
        startFromX: bendX,
        startFromY: y1,
        handleX: bendX,
        handleY: midY,
      };
    }
    const bendY = midY + (curveOffset?.dy ?? 0);
    const startSegLen = Math.abs(bendY - y1);
    const endSegLen = Math.abs(y2 - bendY);
    const sInset = hasStart ? Math.min(startSegLen * 0.6, headSize * 0.68) : 0;
    const eInset = hasEnd ? Math.min(endSegLen * 0.6, headSize * 0.68) : 0;
    const sy1 = y1 + Math.sign(bendY - y1 || 1) * sInset;
    const sy2 = y2 - Math.sign(y2 - bendY || 1) * eInset;
    return {
      hitPath: `M ${x1} ${y1} L ${x1} ${bendY} L ${x2} ${bendY} L ${x2} ${y2}`,
      shaftPath: `M ${x1} ${sy1.toFixed(1)} L ${x1} ${bendY.toFixed(1)} L ${x2} ${bendY.toFixed(1)} L ${x2} ${sy2.toFixed(1)}`,
      endFromX: x2,
      endFromY: bendY,
      startFromX: x1,
      startFromY: bendY,
      handleX: midX,
      handleY: bendY,
    };
  }

  const shaft = shortenArrowLine(x1, y1, x2, y2, headSize, arrowMode);
  return {
    hitPath: `M ${x1} ${y1} L ${x2} ${y2}`,
    shaftPath: `M ${shaft.lx1.toFixed(1)} ${shaft.ly1.toFixed(1)} L ${shaft.lx2.toFixed(1)} ${shaft.ly2.toFixed(1)}`,
    endFromX: x1,
    endFromY: y1,
    startFromX: x2,
    startFromY: y2,
    handleX: midX,
    handleY: midY,
  };
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function InspirationCanvas({
  bookId,
  boardId,
  boardName,
  backgroundColor,
  gridMode,
}: InspirationCanvasProps) {
  const scopeKey = makeInspirationScopeKey(bookId, boardId);
  const byScopeKey = useInspirationBoardStore((s) => s.byScopeKey);
  const addCard = useInspirationBoardStore((s) => s.addCard);
  const updateCard = useInspirationBoardStore((s) => s.updateCard);
  const deleteCard = useInspirationBoardStore((s) => s.deleteCard);
  const addLink = useInspirationBoardStore((s) => s.addLink);
  const updateLink = useInspirationBoardStore((s) => s.updateLink);
  const deleteLink = useInspirationBoardStore((s) => s.deleteLink);
  const addStroke = useInspirationBoardStore((s) => s.addStroke);
  const updateStroke = useInspirationBoardStore((s) => s.updateStroke);
  const deleteStroke = useInspirationBoardStore((s) => s.deleteStroke);
  const addShape = useInspirationBoardStore((s) => s.addShape);
  const updateShape = useInspirationBoardStore((s) => s.updateShape);
  const deleteShape = useInspirationBoardStore((s) => s.deleteShape);
  const addArrow = useInspirationBoardStore((s) => s.addArrow);
  const updateArrow = useInspirationBoardStore((s) => s.updateArrow);
  const deleteArrow = useInspirationBoardStore((s) => s.deleteArrow);
  const addText = useInspirationBoardStore((s) => s.addText);
  const updateText = useInspirationBoardStore((s) => s.updateText);
  const deleteText = useInspirationBoardStore((s) => s.deleteText);
  const addStamp = useInspirationBoardStore((s) => s.addStamp);
  const updateStamp = useInspirationBoardStore((s) => s.updateStamp);
  const deleteStamp = useInspirationBoardStore((s) => s.deleteStamp);
  const addGroup = useInspirationBoardStore((s) => s.addGroup);
  const updateGroup = useInspirationBoardStore((s) => s.updateGroup);
  const deleteGroup = useInspirationBoardStore((s) => s.deleteGroup);
  const addMindMapNodes = useInspirationBoardStore((s) => s.addMindMapNodes);
  const updateMindMapNode = useInspirationBoardStore(
    (s) => s.updateMindMapNode,
  );
  const replaceMindMapTree = useInspirationBoardStore(
    (s) => s.replaceMindMapTree,
  );
  const deleteMindMapBranch = useInspirationBoardStore(
    (s) => s.deleteMindMapBranch,
  );
  const batchMoveMindMapNodes = useInspirationBoardStore(
    (s) => s.batchMoveMindMapNodes,
  );
  const reorderMindMapSibling = useInspirationBoardStore(
    (s) => s.reorderMindMapSibling,
  );
  const batchUpdateMindMapNodes = useInspirationBoardStore(
    (s) => s.batchUpdateMindMapNodes,
  );
  const addImage = useInspirationBoardStore((s) => s.addImage);
  const updateImage = useInspirationBoardStore((s) => s.updateImage);
  const deleteImage = useInspirationBoardStore((s) => s.deleteImage);
  const addBrace = useInspirationBoardStore((s) => s.addBrace);
  const updateBrace = useInspirationBoardStore((s) => s.updateBrace);
  const deleteBrace = useInspirationBoardStore((s) => s.deleteBrace);
  const pasteElements = useInspirationBoardStore((s) => s.pasteElements);
  const pushUndoSnapshot = useInspirationBoardStore((s) => s.pushUndoSnapshot);
  const undoBoard = useInspirationBoardStore((s) => s.undo);
  const redoBoard = useInspirationBoardStore((s) => s.redo);
  const batchTranslate = useInspirationBoardStore((s) => s.batchTranslate);

  const entities = useBookStore((s) => s.entities);
  const foreshadowings = useBookStore((s) => s.foreshadowings);
  const codexMetaByBook = useCodexMetaStore((s) => s.byBookId);
  const codexMeta = codexMetaByBook[bookId];
  const bookCategories = codexMeta?.categories ?? DEFAULT_CODEX_CATEGORIES;
  const itemIconMap = codexMeta?.itemIconMap ?? {};
  const entityImageMap = codexMeta?.entityImageMap ?? {};
  const showToast = useUiStore((s) => s.showToast);

  const data = useMemo(
    () => byScopeKey[scopeKey] ?? EMPTY_INSPIRATION_BOARD,
    [byScopeKey, scopeKey],
  );

  const entityMap = useMemo(
    () => new Map(entities.map((e) => [e.id, e])),
    [entities],
  );

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const livePanRef = useRef<{ x: number; y: number } | null>(null);
  const draftArrowBindingsRef = useRef<{
    start: ArrowSnapBinding | null;
    end: ArrowSnapBinding | null;
  }>({ start: null, end: null });
  const initialVp = useMemo(() => readStoredViewport(scopeKey), [scopeKey]);
  const [pan, setPan] = useState<{ x: number; y: number }>(() => ({
    x: initialVp.x,
    y: initialVp.y,
  }));
  const [zoom, setZoom] = useState<number>(() => initialVp.zoom);
  const latestViewportRef = useRef<{
    scopeKey: string;
    x: number;
    y: number;
    zoom: number;
  }>({
    scopeKey,
    x: initialVp.x,
    y: initialVp.y,
    zoom: initialVp.zoom,
  });
  const loadedScopeKeyRef = useRef<string>(scopeKey);

  // 切换不同灵感白板时：先落盘旧白板位置，再恢复目标白板上次浏览位置
  useEffect(() => {
    if (loadedScopeKeyRef.current === scopeKey) return;
    writeStoredViewport(loadedScopeKeyRef.current, latestViewportRef.current);
    const nextVp = readStoredViewport(scopeKey);
    loadedScopeKeyRef.current = scopeKey;
    latestViewportRef.current = {
      scopeKey,
      x: nextVp.x,
      y: nextVp.y,
      zoom: nextVp.zoom,
    };
    setPan({ x: nextVp.x, y: nextVp.y });
    setZoom(nextVp.zoom);
  }, [scopeKey]);

  // 视角平移/缩放防抖持久化，切回白板或重启应用无缝回到上次位置
  useEffect(() => {
    latestViewportRef.current = { scopeKey, x: pan.x, y: pan.y, zoom };
    const timer = window.setTimeout(() => {
      writeStoredViewport(scopeKey, { x: pan.x, y: pan.y, zoom });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [scopeKey, pan.x, pan.y, zoom]);

  useEffect(() => {
    return () => {
      const vp = latestViewportRef.current;
      writeStoredViewport(vp.scopeKey, vp);
    };
  }, []);
  const [tool, setTool] = useState<InspirationTool>('select');
  const [colorToken, setColorToken] = useState<InspirationColorToken>('stage');
  const [swatchColors, setSwatchColors] = useState<
    Partial<Record<InspirationColorToken, string>>
  >(() => readStoredSwatches());
  const [colorPopoverCtx, setColorPopoverCtx] =
    useState<ColorPopoverContext | null>(null);
  const [styleLibraryOpen, setStyleLibraryOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedBraceId, setSelectedBraceId] = useState<string | null>(null);
  const [editingBraceId, setEditingBraceId] = useState<string | null>(null);
  const [editingImageCaptionId, setEditingImageCaptionId] = useState<
    string | null
  >(null);
  const [snapPreview, setSnapPreview] = useState<{
    x: number;
    y: number;
    binding: ArrowSnapBinding;
  } | null>(null);
  const [mindMapIconPickerId, setMindMapIconPickerId] = useState<string | null>(
    null,
  );
  const [editingMindMapNoteId, setEditingMindMapNoteId] = useState<
    string | null
  >(null);

  const [widthPresets, setWidthPresets] = useState<[number, number, number]>(
    () => readStoredWidthPresets(),
  );
  const [activeWidthSlot, setActiveWidthSlot] = useState<0 | 1 | 2>(1);
  const [editingWidthPopover, setEditingWidthPopover] = useState<{
    slot: 0 | 1 | 2;
    x: number;
    y: number;
    applyToObj?: CanvasObjRef;
  } | null>(null);

  const customColor = swatchColors[colorToken] ?? '';
  const strokeWidth = widthPresets[activeWidthSlot];

  const [dashedMode, setDashedMode] = useState(false);
  const [filledShape, setFilledShape] = useState(true);
  const [arrowRoutingMode, setArrowRoutingMode] =
    useState<ArrowRoutingMode>('straight');
  const [arrowHeadSize, setArrowHeadSize] = useState<number>(15);
  const [styleDockOpen, setStyleDockOpen] = useState(false);
  const [activeStampId, setActiveStampId] = useState<string>(
    INSPIRATION_STAMP_PRESETS[0]!.id,
  );
  const [stampMenuOpen, setStampMenuOpen] = useState(false);

  const selectTool = useCallback((nextTool: InspirationTool) => {
    setTool(nextTool);
    setStyleDockOpen(isStyleRelevantTool(nextTool));
    setStampMenuOpen(nextTool === 'stamp');
    setContextMenu(null);
    setEditingWidthPopover(null);
  }, []);
  const [isDragOver, setIsDragOver] = useState(false);
  // 触控笔优化模式：自动识别手写笔防误触（笔绘 / 手指平移缩放 / 笔尾橡皮擦 / 高频采样压感）
  const [stylusMode, setStylusMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('inkisle_stylus_mode_v1') === '1';
  });
  // 可选：选中画布单个元素后，自动在鼠标/触点旁展开样式编辑浮窗
  const [autoOpenInspector, setAutoOpenInspector] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('inkisle_insp_auto_inspector_v1') === '1';
  });
  const pendingInspectorClickRef = useRef<{ x: number; y: number } | null>(null);
  const stylusAutoNotifiedRef = useRef(false);
  const stylusPressureSumRef = useRef<{ sum: number; count: number }>({
    sum: 0,
    count: 0,
  });
  const moveRafRef = useRef<number | null>(null);
  const pendingDragActionRef = useRef<(() => void) | null>(null);

  const toggleStylusMode = useCallback(
    (force?: boolean) => {
      setStylusMode((prev) => {
        const next = force !== undefined ? force : !prev;
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('inkisle_stylus_mode_v1', next ? '1' : '0');
        }
        return next;
      });
    },
    [],
  );

  const toggleAutoOpenInspector = useCallback((force?: boolean) => {
    setAutoOpenInspector((prev) => {
      const next = force !== undefined ? force : !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          'inkisle_insp_auto_inspector_v1',
          next ? '1' : '0',
        );
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      flushInspirationBoardPersist();
    };
  }, []);

  // 鼠标旁单选修改框锚点（屏幕坐标）
  const [inspectorAnchor, setInspectorAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [isDraggingCanvasItem, setIsDraggingCanvasItem] = useState(false);

  // 全要素统一多选集合（卡片 / 图形 / 箭头 / 文字 / 图章 / 笔触）
  const [selectedItems, setSelectedItems] = useState<CanvasObjRef[]>([]);
  const [selectionBox, setSelectionBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingStampId, setEditingStampId] = useState<string | null>(null);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [selectedMindMapId, setSelectedMindMapId] = useState<string | null>(
    null,
  );
  const [editingMindMapId, setEditingMindMapId] = useState<string | null>(null);
  const [mindMapImportOpen, setMindMapImportOpen] = useState(false);

  // 关联设定弹窗目标卡片与分类筛选
  const [linkEntityCardId, setLinkEntityCardId] = useState<string | null>(null);
  const [entitySearch, setEntitySearch] = useState('');
  const [entityCategoryFilter, setEntityCategoryFilter] = useState<string>('all');

  // 右键菜单
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target:
      | { kind: CanvasObjKind; id: string }
      | { kind: 'group'; id: string }
      | { kind: 'link'; id: string }
      | { kind: 'brace'; id: string }
      | { kind: 'selection'; id: string };
    label: string;
  } | null>(null);

  // 正在绘制中的临时图形/画笔/连线预览
  const [draftStroke, setDraftStroke] = useState<Array<{ x: number; y: number }>>(
    [],
  );
  const [draftBox, setDraftBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<{
    cardId: string;
    side: AnchorSide;
    x: number;
    y: number;
    curX: number;
    curY: number;
  } | null>(null);

  // 卡片缩放中间态（虚化原卡片 + 虚线预览新边框，零闪屏）
  const [resizingCard, setResizingCard] = useState<{
    cardId: string;
    width: number;
    height: number;
  } | null>(null);

  const erasingActiveRef = useRef(false);

  const dragStateRef = useRef<{
    kind:
      | 'pan'
      | 'multi'
      | 'group'
      | 'resize-card'
      | 'resize-shape'
      | 'resize-image'
      | 'arrow-start'
      | 'arrow-end'
      | 'arrow-bend'
      | 'mindmap';
    id?: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW?: number;
    origH?: number;
    mindMapOrigins?: Array<{ id: string; x: number; y: number }>;
    multiOrigins?: {
      cards: Array<{ id: string; x: number; y: number }>;
      shapes: Array<{ id: string; x: number; y: number }>;
      arrows: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }>;
      texts: Array<{ id: string; x: number; y: number }>;
      stamps: Array<{ id: string; x: number; y: number }>;
      strokes: Array<{ id: string; points: Array<{ x: number; y: number }> }>;
      images: Array<{ id: string; x: number; y: number }>;
      mindMaps: Array<{ id: string; x: number; y: number }>;
    };
  } | null>(null);

  const selectedKeySet = useMemo(
    () => new Set(selectedItems.map(objKey)),
    [selectedItems],
  );
  const singleSelected: CanvasObjRef | null =
    selectedItems.length === 1 ? selectedItems[0]! : null;

  const activeColorStyle = useMemo(
    () => resolveInspirationColor(colorToken, customColor || undefined),
    [colorToken, customColor],
  );

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom],
  );

  const deleteObjRef = useCallback(
    (ref: CanvasObjRef) => {
      if (ref.kind === 'card') deleteCard(scopeKey, ref.id);
      else if (ref.kind === 'shape') deleteShape(scopeKey, ref.id);
      else if (ref.kind === 'arrow') deleteArrow(scopeKey, ref.id);
      else if (ref.kind === 'text') deleteText(scopeKey, ref.id);
      else if (ref.kind === 'stamp') deleteStamp(scopeKey, ref.id);
      else if (ref.kind === 'stroke') deleteStroke(scopeKey, ref.id);
      else if (ref.kind === 'image') deleteImage(scopeKey, ref.id);
      else if (ref.kind === 'mindmap') deleteMindMapBranch(scopeKey, ref.id);
    },
    [
      scopeKey,
      deleteCard,
      deleteShape,
      deleteArrow,
      deleteText,
      deleteStamp,
      deleteStroke,
      deleteImage,
      deleteMindMapBranch,
    ],
  );

  // 橡皮擦命中检测（划过或点中即擦除笔触、图形、箭头、文字、图章、卡片连线）
  const eraseAtPoint = useCallback(
    (pt: { x: number; y: number }) => {
      const hitRadius = 16 / zoom;
      for (const st of data.strokes) {
        for (let i = 0; i < st.points.length - 1; i += 1) {
          const p1 = st.points[i]!;
          const p2 = st.points[i + 1]!;
          if (pointToSegmentDist(pt.x, pt.y, p1.x, p1.y, p2.x, p2.y) <= hitRadius) {
            deleteStroke(scopeKey, st.id);
            return;
          }
        }
      }
      for (const ar of data.arrows) {
        if (pointToSegmentDist(pt.x, pt.y, ar.x1, ar.y1, ar.x2, ar.y2) <= hitRadius) {
          deleteArrow(scopeKey, ar.id);
          return;
        }
      }
      for (const tx of data.texts) {
        const w = Math.max(60, tx.text.length * tx.fontSize * 0.72);
        const h = tx.fontSize * 1.6;
        if (pt.x >= tx.x && pt.x <= tx.x + w && pt.y >= tx.y && pt.y <= tx.y + h) {
          deleteText(scopeKey, tx.id);
          return;
        }
      }
      for (const stp of data.stamps) {
        const sc = stp.scale ?? 1;
        const w = (stp.label.length * 14 + 44) * sc;
        const h = 34 * sc;
        if (
          pt.x >= stp.x &&
          pt.x <= stp.x + w &&
          pt.y >= stp.y &&
          pt.y <= stp.y + h
        ) {
          deleteStamp(scopeKey, stp.id);
          return;
        }
      }
      for (const sh of data.shapes) {
        if (
          pt.x >= sh.x &&
          pt.x <= sh.x + sh.width &&
          pt.y >= sh.y &&
          pt.y <= sh.y + sh.height
        ) {
          deleteShape(scopeKey, sh.id);
          return;
        }
      }
      for (const lk of data.links) {
        const src = data.cards.find((c) => c.id === lk.sourceCardId);
        const tgt = data.cards.find((c) => c.id === lk.targetCardId);
        if (!src || !tgt) continue;
        const sp = getCardAnchorPos(src, lk.sourceHandle ?? 'right');
        const tp = getCardAnchorPos(tgt, lk.targetHandle ?? 'left');
        if (pointToSegmentDist(pt.x, pt.y, sp.x, sp.y, tp.x, tp.y) <= hitRadius) {
          deleteLink(scopeKey, lk.id);
          return;
        }
      }
    },
    [
      data,
      zoom,
      scopeKey,
      deleteStroke,
      deleteArrow,
      deleteText,
      deleteStamp,
      deleteShape,
      deleteLink,
    ],
  );

  const snapshotMultiOrigins = useCallback(
    (refs: CanvasObjRef[]) => {
      const set = new Set(refs.map(objKey));
      return {
        cards: data.cards
          .filter((c) => set.has(`card:${c.id}`))
          .map((c) => ({ id: c.id, x: c.x, y: c.y })),
        shapes: data.shapes
          .filter((s) => set.has(`shape:${s.id}`))
          .map((s) => ({ id: s.id, x: s.x, y: s.y })),
        arrows: data.arrows
          .filter((a) => set.has(`arrow:${a.id}`))
          .map((a) => ({ id: a.id, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 })),
        texts: data.texts
          .filter((t) => set.has(`text:${t.id}`))
          .map((t) => ({ id: t.id, x: t.x, y: t.y })),
        stamps: data.stamps
          .filter((s) => set.has(`stamp:${s.id}`))
          .map((s) => ({ id: s.id, x: s.x, y: s.y })),
        strokes: data.strokes
          .filter((s) => set.has(`stroke:${s.id}`))
          .map((s) => ({
            id: s.id,
            points: s.points.map((p) => ({ x: p.x, y: p.y })),
          })),
        images: (data.images ?? [])
          .filter((im) => set.has(`image:${im.id}`))
          .map((im) => ({ id: im.id, x: im.x, y: im.y })),
        mindMaps: (data.mindMaps ?? [])
          .filter((mm) => set.has(`mindmap:${mm.id}`))
          .map((mm) => ({ id: mm.id, x: mm.x, y: mm.y })),
      };
    },
    [data],
  );

  const getObjectBounds = useCallback(
    (ref: CanvasObjRef): { x: number; y: number; w: number; h: number } | null => {
      if (ref.kind === 'card') {
        const c = data.cards.find((x) => x.id === ref.id);
        return c ? { x: c.x, y: c.y, w: c.width, h: c.height } : null;
      }
      if (ref.kind === 'shape') {
        const s = data.shapes.find((x) => x.id === ref.id);
        return s ? { x: s.x, y: s.y, w: s.width, h: s.height } : null;
      }
      if (ref.kind === 'arrow') {
        const a = data.arrows.find((x) => x.id === ref.id);
        if (!a) return null;
        const minX = Math.min(a.x1, a.x2);
        const minY = Math.min(a.y1, a.y2);
        return {
          x: minX,
          y: minY,
          w: Math.max(24, Math.abs(a.x2 - a.x1)),
          h: Math.max(24, Math.abs(a.y2 - a.y1)),
        };
      }
      if (ref.kind === 'text') {
        const t = data.texts.find((x) => x.id === ref.id);
        if (!t) return null;
        return {
          x: t.x,
          y: t.y,
          w: Math.max(72, t.text.length * t.fontSize * 0.72),
          h: t.fontSize * 1.6,
        };
      }
      if (ref.kind === 'stamp') {
        const s = data.stamps.find((x) => x.id === ref.id);
        if (!s) return null;
        const sc = s.scale ?? 1;
        return {
          x: s.x,
          y: s.y,
          w: (s.label.length * 14 + 48) * sc,
          h: 34 * sc,
        };
      }
      if (ref.kind === 'stroke') {
        const s = data.strokes.find((x) => x.id === ref.id);
        if (!s || s.points.length === 0) return null;
        const xs = s.points.map((p) => p.x);
        const ys = s.points.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        return {
          x: minX,
          y: minY,
          w: Math.max(20, Math.max(...xs) - minX),
          h: Math.max(20, Math.max(...ys) - minY),
        };
      }
      if (ref.kind === 'image') {
        const im = (data.images ?? []).find((x) => x.id === ref.id);
        return im ? { x: im.x, y: im.y, w: im.width, h: im.height } : null;
      }
      if (ref.kind === 'mindmap') {
        const mm = (data.mindMaps ?? []).find((x) => x.id === ref.id);
        return mm ? { x: mm.x, y: mm.y, w: mm.width, h: mm.height } : null;
      }
      return null;
    },
    [data],
  );

  const updateSwatchColor = useCallback(
    (tk: InspirationColorToken, hex: string | null) => {
      setSwatchColors((prev) => {
        const next = { ...prev };
        if (hex) next[tk] = hex;
        else delete next[tk];
        try {
          localStorage.setItem(SWATCH_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [],
  );

  const updateWidthPreset = useCallback((slot: 0 | 1 | 2, val: number) => {
    const clamped = Math.round(Math.min(16, Math.max(0.5, val)) * 2) / 2;
    setWidthPresets((prev) => {
      const next: [number, number, number] = [prev[0], prev[1], prev[2]];
      next[slot] = clamped;
      try {
        localStorage.setItem(WIDTH_PRESETS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const applyColorToObj = useCallback(
    (
      target: CanvasObjRef | { kind: 'group'; id: string },
      tk: InspirationColorToken,
      customHex?: string,
    ) => {
      const patch = { colorToken: tk, customColor: customHex || undefined };
      if (target.kind === 'card') updateCard(scopeKey, target.id, patch);
      else if (target.kind === 'shape') updateShape(scopeKey, target.id, patch);
      else if (target.kind === 'arrow') updateArrow(scopeKey, target.id, patch);
      else if (target.kind === 'text') updateText(scopeKey, target.id, patch);
      else if (target.kind === 'stamp') updateStamp(scopeKey, target.id, patch);
      else if (target.kind === 'stroke') updateStroke(scopeKey, target.id, patch);
      else if (target.kind === 'group') updateGroup(scopeKey, target.id, patch);
      else if (target.kind === 'mindmap') updateMindMapNode(scopeKey, target.id, patch);
    },
    [
      scopeKey,
      updateCard,
      updateShape,
      updateArrow,
      updateText,
      updateStamp,
      updateStroke,
      updateGroup,
      updateMindMapNode,
    ],
  );

  const applyWidthToObj = useCallback(
    (target: CanvasObjRef, width: number) => {
      if (target.kind === 'shape') {
        updateShape(scopeKey, target.id, { strokeWidth: width });
      } else if (target.kind === 'arrow') {
        updateArrow(scopeKey, target.id, { strokeWidth: width });
      } else if (target.kind === 'stroke') {
        updateStroke(scopeKey, target.id, { strokeWidth: width });
      }
    },
    [scopeKey, updateShape, updateArrow, updateStroke],
  );

  const openSwatchCustomizer = (
    e: React.MouseEvent,
    tk: InspirationColorToken,
    targetObj?: CanvasObjRef | { kind: 'group'; id: string },
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) {
      updateSwatchColor(tk, null);
      if (targetObj) applyColorToObj(targetObj, tk, undefined);
      else setColorToken(tk);
      showToast(`已恢复「${INSPIRATION_COLORS[tk].label}」默认莫兰迪色`);
      return;
    }
    setEditingWidthPopover(null);
    setColorPopoverCtx({
      mode: 'swatch',
      token: tk,
      targetObj,
      x: e.clientX,
      y: e.clientY,
    });
  };

  // 关闭右键菜单、自定义调色盘、图标选择与粗细自定义弹框
  useEffect(() => {
    if (
      !contextMenu &&
      !editingWidthPopover &&
      !colorPopoverCtx &&
      !mindMapIconPickerId
    ) {
      return;
    }
    const close = () => {
      setContextMenu(null);
      setEditingWidthPopover(null);
      setColorPopoverCtx(null);
      setMindMapIconPickerId(null);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [contextMenu, editingWidthPopover, colorPopoverCtx, mindMapIconPickerId]);

  // 思维导图可见节点（自动隐藏已折叠父节点下的后代）与子节点统计
  const mindMapNodes = useMemo(() => data.mindMaps ?? [], [data.mindMaps]);
  const mindMapById = useMemo(
    () => new Map(mindMapNodes.map((n) => [n.id, n])),
    [mindMapNodes],
  );
  const visibleMindMapNodes = useMemo(() => {
    const isHidden = (node: InspirationMindMapNode): boolean => {
      let curPid = node.parentId;
      let guard = 0;
      while (curPid && guard < 40) {
        const p = mindMapById.get(curPid);
        if (!p) break;
        if (p.collapsed) return true;
        curPid = p.parentId;
        guard += 1;
      }
      return false;
    };
    return mindMapNodes.filter((n) => !isHidden(n));
  }, [mindMapNodes, mindMapById]);

  const mindMapDescendantCounts = useMemo(() => {
    const childrenMap = new Map<string, string[]>();
    for (const n of mindMapNodes) {
      if (!n.parentId) continue;
      if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
      childrenMap.get(n.parentId)!.push(n.id);
    }
    const counts = new Map<string, number>();
    const countOf = (id: string): number => {
      if (counts.has(id)) return counts.get(id)!;
      const kids = childrenMap.get(id) ?? [];
      let total = kids.length;
      for (const kid of kids) total += countOf(kid);
      counts.set(id, total);
      return total;
    };
    for (const n of mindMapNodes) countOf(n.id);
    return counts;
  }, [mindMapNodes]);

  const handleCreateMindMapRoot = useCallback(
    (x: number, y: number) => {
      const nodes = buildMindMapNodesFromMarkdown(
        '# 核心主题\n## 分支一\n## 分支二',
        x,
        y,
        'right',
      );
      addMindMapNodes(scopeKey, nodes);
      const root = nodes[0];
      if (root) {
        setSelectedMindMapId(root.id);
        setEditingMindMapId(root.id);
      }
      setSelectedItems([]);
      selectTool('select');
      showToast('已新建思维导图（选中节点按 Tab 加子节点，Enter 加同级）');
    },
    [addMindMapNodes, scopeKey, selectTool, showToast],
  );

  const handleAddMindMapChild = useCallback(
    (parentId: string) => {
      const parent = mindMapById.get(parentId);
      if (!parent) return;
      const treeNodes = mindMapNodes.filter((n) => n.rootId === parent.rootId);
      const depth = (() => {
        let d = 1;
        let p: InspirationMindMapNode | undefined = parent;
        while (p?.parentId && d < 12) {
          p = mindMapById.get(p.parentId);
          d += 1;
        }
        return d;
      })();
      const branchColors: InspirationColorToken[] = [
        'char',
        'loc',
        'lore',
        'fs',
        'stage',
      ];
      const existingKids = treeNodes.filter((n) => n.parentId === parentId);
      const nextColor =
        parent.parentId === null
          ? branchColors[existingKids.length % branchColors.length]!
          : parent.colorToken;
      const newText = '新分支';
      const size = estimateMindMapNodeSize(newText, depth);
      const created: InspirationMindMapNode = {
        id: createId('imm'),
        rootId: parent.rootId,
        parentId,
        text: newText,
        x: parent.x + parent.width + 54,
        y: parent.y,
        width: size.width,
        height: size.height,
        colorToken: nextColor,
      };
      const updated = treeNodes.map((n) =>
        n.id === parentId ? { ...n, collapsed: false } : n,
      );
      const laidOut = layoutMindMapNodes(
        [...updated, created],
        parent.rootId,
      );
      replaceMindMapTree(scopeKey, parent.rootId, laidOut);
      setSelectedMindMapId(created.id);
      setEditingMindMapId(created.id);
    },
    [mindMapById, mindMapNodes, replaceMindMapTree, scopeKey],
  );

  const handleAddMindMapSibling = useCallback(
    (nodeId: string) => {
      const node = mindMapById.get(nodeId);
      if (!node) return;
      if (!node.parentId) {
        handleAddMindMapChild(node.id);
        return;
      }
      handleAddMindMapChild(node.parentId);
    },
    [mindMapById, handleAddMindMapChild],
  );

  const handleRelayoutMindMap = useCallback(
    (rootId: string, dir?: MindMapLayoutDir) => {
      const treeNodes = mindMapNodes.filter((n) => n.rootId === rootId);
      if (treeNodes.length === 0) return;
      const laidOut = layoutMindMapNodes(treeNodes, rootId, dir);
      replaceMindMapTree(scopeKey, rootId, laidOut);
    },
    [mindMapNodes, replaceMindMapTree, scopeKey],
  );

  const handleReorderMindMapSibling = useCallback(
    (nodeId: string, delta: -1 | 1) => {
      const node = mindMapById.get(nodeId);
      if (!node || !node.parentId) return;
      reorderMindMapSibling(scopeKey, nodeId, delta);
      const latestNodes =
        useInspirationBoardStore.getState().byScopeKey[scopeKey]?.mindMaps ?? [];
      const treeNodes = latestNodes.filter((n) => n.rootId === node.rootId);
      if (treeNodes.length > 0) {
        replaceMindMapTree(
          scopeKey,
          node.rootId,
          layoutMindMapNodes(treeNodes, node.rootId),
        );
      }
    },
    [mindMapById, reorderMindMapSibling, replaceMindMapTree, scopeKey],
  );

  // 箭头吸附：将吸附绑定解析为实时世界坐标（拖拽/缩放被吸附对象时箭头端点自动跟随）
  const resolveArrowBinding = useCallback(
    (binding?: ArrowSnapBinding | null): { x: number; y: number } | null => {
      if (!binding) return null;
      if (binding.targetKind === 'card') {
        const c = data.cards.find((item) => item.id === binding.targetId);
        return c ? getCardAnchorPos(c, binding.side) : null;
      }
      if (binding.targetKind === 'shape') {
        const sh = data.shapes.find((item) => item.id === binding.targetId);
        return sh
          ? getRectAnchorPos(sh.x, sh.y, sh.width, sh.height, binding.side)
          : null;
      }
      if (binding.targetKind === 'mindmap') {
        const mm = mindMapById.get(binding.targetId);
        return mm
          ? getRectAnchorPos(mm.x, mm.y, mm.width, mm.height, binding.side)
          : null;
      }
      if (binding.targetKind === 'image') {
        const im = (data.images ?? []).find((item) => item.id === binding.targetId);
        return im
          ? getRectAnchorPos(im.x, im.y, im.width, im.height, binding.side)
          : null;
      }
      if (binding.targetKind === 'text') {
        const tx = data.texts.find((item) => item.id === binding.targetId);
        if (!tx) return null;
        const w = Math.max(72, tx.text.length * tx.fontSize * 0.72);
        const h = tx.fontSize * 1.6;
        return getRectAnchorPos(tx.x, tx.y, w, h, binding.side);
      }
      if (binding.targetKind === 'stamp') {
        const st = data.stamps.find((item) => item.id === binding.targetId);
        if (!st) return null;
        const sc = st.scale ?? 1;
        const w = (st.label.length * 14 + 48) * sc;
        const h = 34 * sc;
        return getRectAnchorPos(st.x, st.y, w, h, binding.side);
      }
      return null;
    },
    [data.cards, data.shapes, data.texts, data.stamps, data.images, mindMapById],
  );

  // 在画布所有可吸附要素（卡片、图形、思维导图节点、文字、图章）上查找距离光标最近的磁吸锚点
  const findNearestSnapAnchor = useCallback(
    (
      pt: { x: number; y: number },
    ): { x: number; y: number; binding: ArrowSnapBinding } | null => {
      const maxDist = Math.max(20, 30 / zoom);
      let best: { x: number; y: number; binding: ArrowSnapBinding } | null =
        null;
      let bestDist = maxDist;

      const testRect = (
        targetKind: ArrowSnapTargetKind,
        targetId: string,
        x: number,
        y: number,
        w: number,
        h: number,
      ) => {
        for (const side of ANCHOR_SIDES) {
          const ap = getRectAnchorPos(x, y, w, h, side);
          const d = Math.hypot(pt.x - ap.x, pt.y - ap.y);
          if (d < bestDist) {
            bestDist = d;
            best = {
              x: Math.round(ap.x),
              y: Math.round(ap.y),
              binding: { targetKind, targetId, side },
            };
          }
        }
      };

      for (const c of data.cards) {
        testRect('card', c.id, c.x, c.y, c.width, c.height);
      }
      for (const sh of data.shapes) {
        testRect('shape', sh.id, sh.x, sh.y, sh.width, sh.height);
      }
      for (const mm of visibleMindMapNodes) {
        testRect('mindmap', mm.id, mm.x, mm.y, mm.width, mm.height);
      }
      for (const im of data.images ?? []) {
        testRect('image', im.id, im.x, im.y, im.width, im.height);
      }
      for (const tx of data.texts) {
        const w = Math.max(72, tx.text.length * tx.fontSize * 0.72);
        const h = tx.fontSize * 1.6;
        testRect('text', tx.id, tx.x, tx.y, w, h);
      }
      for (const st of data.stamps) {
        const sc = st.scale ?? 1;
        const w = (st.label.length * 14 + 48) * sc;
        const h = 34 * sc;
        testRect('stamp', st.id, st.x, st.y, w, h);
      }
      return best;
    },
    [data.cards, data.shapes, data.texts, data.stamps, data.images, visibleMindMapNodes, zoom],
  );

  const handleGenerateMindMapFromMd = useCallback(
    (markdown: string, layoutDir: MindMapLayoutDir) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = rect ? (rect.width / 2 - pan.x) / zoom : 280;
      const cy = rect ? (rect.height / 2 - pan.y) / zoom : 220;
      const nodes = buildMindMapNodesFromMarkdown(markdown, cx, cy, layoutDir);
      if (nodes.length === 0) return;
      addMindMapNodes(scopeKey, nodes);
      setSelectedMindMapId(nodes[0]!.id);
      setSelectedItems([]);
      selectTool('select');
      showToast(`已从 Markdown 生成思维导图（共 ${nodes.length} 个节点）`);
    },
    [addMindMapNodes, pan.x, pan.y, scopeKey, selectTool, showToast, zoom],
  );

  const handleCopyMindMapAsMd = useCallback(
    async (rootId: string) => {
      const md = exportMindMapToMarkdown(mindMapNodes, rootId);
      if (!md) return;
      try {
        await navigator.clipboard.writeText(md);
        showToast('已复制该思维导图为 Markdown 格式');
      } catch {
        showToast('剪贴板不可用，请重试');
      }
    },
    [mindMapNodes, showToast],
  );

  // 复制选中元素到白板剪贴板（支持卡片、图形、箭头、文字、图章、画笔、图片、思维导图节点与子树）
  const buildClipboardFromRefs = useCallback(
    (refs: CanvasObjRef[]): PasteBoardPayload => {
      const set = new Set(refs.map(objKey));
      return {
        cards: data.cards
          .filter((c) => set.has(`card:${c.id}`))
          .map((c) => ({ ...c })),
        shapes: data.shapes
          .filter((s) => set.has(`shape:${s.id}`))
          .map((s) => ({ ...s })),
        arrows: data.arrows
          .filter((a) => set.has(`arrow:${a.id}`))
          .map((a) => ({
            ...a,
            startBinding: null,
            endBinding: null,
            curveOffset: a.curveOffset ? { ...a.curveOffset } : undefined,
          })),
        texts: data.texts
          .filter((t) => set.has(`text:${t.id}`))
          .map((t) => ({ ...t })),
        stamps: data.stamps
          .filter((s) => set.has(`stamp:${s.id}`))
          .map((s) => ({ ...s })),
        strokes: data.strokes
          .filter((s) => set.has(`stroke:${s.id}`))
          .map((s) => ({
            ...s,
            points: s.points.map((p) => ({ ...p })),
          })),
        images: (data.images ?? [])
          .filter((im) => set.has(`image:${im.id}`))
          .map((im) => ({ ...im })),
        mindMaps: (data.mindMaps ?? [])
          .filter((mm) => set.has(`mindmap:${mm.id}`))
          .map((mm) => ({ ...mm })),
      };
    },
    [data],
  );

  const materializePastedPayload = useCallback(
    (src: PasteBoardPayload, offsetX: number, offsetY: number) => {
      const newRefs: CanvasObjRef[] = [];
      const cards = src.cards.map((c) => {
        const id = createId('icard');
        newRefs.push({ kind: 'card', id });
        return { ...c, id, x: Math.round(c.x + offsetX), y: Math.round(c.y + offsetY) };
      });
      const shapes = src.shapes.map((s) => {
        const id = createId('ishp');
        newRefs.push({ kind: 'shape', id });
        return { ...s, id, x: Math.round(s.x + offsetX), y: Math.round(s.y + offsetY) };
      });
      const arrows = src.arrows.map((a) => {
        const id = createId('iarr');
        newRefs.push({ kind: 'arrow', id });
        return {
          ...a,
          id,
          x1: Math.round(a.x1 + offsetX),
          y1: Math.round(a.y1 + offsetY),
          x2: Math.round(a.x2 + offsetX),
          y2: Math.round(a.y2 + offsetY),
          startBinding: null,
          endBinding: null,
        };
      });
      const texts = src.texts.map((t) => {
        const id = createId('itxt');
        newRefs.push({ kind: 'text', id });
        return { ...t, id, x: Math.round(t.x + offsetX), y: Math.round(t.y + offsetY) };
      });
      const stamps = src.stamps.map((s) => {
        const id = createId('istmp');
        newRefs.push({ kind: 'stamp', id });
        return { ...s, id, x: Math.round(s.x + offsetX), y: Math.round(s.y + offsetY) };
      });
      const strokes = src.strokes.map((s) => {
        const id = createId('istrk');
        newRefs.push({ kind: 'stroke', id });
        return {
          ...s,
          id,
          points: s.points.map((p) => ({
            x: Math.round((p.x + offsetX) * 10) / 10,
            y: Math.round((p.y + offsetY) * 10) / 10,
          })),
        };
      });
      const images = src.images.map((im) => {
        const id = createId('iimg');
        newRefs.push({ kind: 'image', id });
        return { ...im, id, x: Math.round(im.x + offsetX), y: Math.round(im.y + offsetY) };
      });

      // 重映射思维导图节点 ID 与父子归属关系（确保复制的子树独立成棵或保留内部层级）
      const mmIdMap = new Map<string, string>();
      for (const mm of src.mindMaps) {
        mmIdMap.set(mm.id, createId('imm'));
      }
      const rootRemap = new Map<string, string>();
      for (const mm of src.mindMaps) {
        const hasParentInside = mm.parentId ? mmIdMap.has(mm.parentId) : false;
        if (!hasParentInside) {
          rootRemap.set(mm.id, mmIdMap.get(mm.id)!);
        }
      }
      const resolveNewRoot = (orig: InspirationMindMapNode): string => {
        let cur: InspirationMindMapNode | undefined = orig;
        let guard = 0;
        while (cur && guard < 30) {
          if (rootRemap.has(cur.id)) return rootRemap.get(cur.id)!;
          if (!cur.parentId || !mmIdMap.has(cur.parentId)) {
            return mmIdMap.get(cur.id)!;
          }
          cur = src.mindMaps.find((n) => n.id === cur!.parentId);
          guard += 1;
        }
        return mmIdMap.get(orig.id)!;
      };
      const mindMaps: InspirationMindMapNode[] = src.mindMaps.map((mm) => {
        const newId = mmIdMap.get(mm.id)!;
        const newParent =
          mm.parentId && mmIdMap.has(mm.parentId)
            ? mmIdMap.get(mm.parentId)!
            : null;
        newRefs.push({ kind: 'mindmap', id: newId });
        return {
          ...mm,
          id: newId,
          parentId: newParent,
          rootId: resolveNewRoot(mm),
          x: Math.round(mm.x + offsetX),
          y: Math.round(mm.y + offsetY),
        };
      });

      return {
        payload: { cards, shapes, arrows, texts, stamps, strokes, images, mindMaps },
        newRefs,
      };
    },
    [],
  );

  const handleCopySelection = useCallback(
    (explicitRefs?: CanvasObjRef[]) => {
      let refs = explicitRefs ?? selectedItems;
      if (refs.length === 0 && selectedMindMapId) {
        // 单选导图节点复制时连同其子分支一并复制
        const subIds = new Set<string>([selectedMindMapId]);
        let added = true;
        while (added) {
          added = false;
          for (const item of mindMapNodes) {
            if (
              item.parentId &&
              subIds.has(item.parentId) &&
              !subIds.has(item.id)
            ) {
              subIds.add(item.id);
              added = true;
            }
          }
        }
        refs = Array.from(subIds).map((id) => ({
          kind: 'mindmap' as const,
          id,
        }));
      }
      if (refs.length === 0) return;
      const payload = buildClipboardFromRefs(refs);
      const count =
        payload.cards.length +
        payload.shapes.length +
        payload.arrows.length +
        payload.texts.length +
        payload.stamps.length +
        payload.strokes.length +
        payload.images.length +
        payload.mindMaps.length;
      if (count === 0) return;
      boardClipboard = { payload, pasteCount: 0 };
      showToast(`已复制 ${count} 个画布元素（按 Ctrl+V 粘贴）`);
    },
    [selectedItems, selectedMindMapId, mindMapNodes, buildClipboardFromRefs, showToast],
  );

  const handlePasteSelection = useCallback(() => {
    if (!boardClipboard) return false;
    boardClipboard.pasteCount += 1;
    const step = boardClipboard.pasteCount * 28;
    const { payload, newRefs } = materializePastedPayload(
      boardClipboard.payload,
      step,
      step,
    );
    if (newRefs.length === 0) return false;
    pushUndoSnapshot(scopeKey);
    pasteElements(scopeKey, payload);
    setSelectedItems(newRefs);
    if (newRefs.length === 1 && newRefs[0]!.kind === 'mindmap') {
      setSelectedMindMapId(newRefs[0]!.id);
    } else {
      setSelectedMindMapId(null);
    }
    setInspectorAnchor(null);
    showToast(`已粘贴 ${newRefs.length} 个元素`);
    return true;
  }, [materializePastedPayload, pasteElements, pushUndoSnapshot, scopeKey, showToast]);

  const handleDuplicateSelection = useCallback(
    (explicitRefs?: CanvasObjRef[]) => {
      handleCopySelection(explicitRefs);
      handlePasteSelection();
    },
    [handleCopySelection, handlePasteSelection],
  );

  // 导入本地或剪贴板图片到白板
  const handleInsertImageBlobs = useCallback(
    async (blobs: Blob[], dropWorldPt?: { x: number; y: number }) => {
      const imageBlobs = blobs.filter((b) => b.type.startsWith('image/'));
      if (imageBlobs.length === 0) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      const baseX =
        dropWorldPt?.x ??
        (rect ? (rect.width / 2 - pan.x) / zoom : 280);
      const baseY =
        dropWorldPt?.y ??
        (rect ? (rect.height / 2 - pan.y) / zoom : 220);

      pushUndoSnapshot(scopeKey);
      const createdRefs: CanvasObjRef[] = [];
      for (let i = 0; i < imageBlobs.length; i += 1) {
        try {
          const opt = await readAndOptimizeBoardImage(imageBlobs[i]!);
          const created = addImage(scopeKey, {
            src: opt.src,
            x: Math.round(baseX - opt.width / 2 + i * 26),
            y: Math.round(baseY - opt.height / 2 + i * 26),
            width: opt.width,
            height: opt.height,
            naturalWidth: opt.naturalWidth,
            naturalHeight: opt.naturalHeight,
            borderRadius: 12,
            opacity: 1,
          });
          createdRefs.push({ kind: 'image', id: created.id });
        } catch (err) {
          showToast(err instanceof Error ? err.message : '图片导入失败');
        }
      }
      if (createdRefs.length > 0) {
        setSelectedItems(createdRefs);
        setSelectedMindMapId(null);
        setInspectorAnchor(null);
        selectTool('select');
        showToast(
          createdRefs.length === 1
            ? '已插入图片到白板（可拖拽缩放与添加图注）'
            : `已批量插入 ${createdRefs.length} 张图片到白板`,
        );
      }
    },
    [addImage, pan.x, pan.y, pushUndoSnapshot, scopeKey, selectTool, showToast, zoom],
  );

  // 为选中的元素/导图节点添加 XMind 风格大括号总结（Brace Summary）
  const handleCreateBraceFromRefs = useCallback(
    (refs: CanvasObjRef[], defaultLabel = '核心总结') => {
      const targetRefs: BraceTargetRef[] = refs
        .filter(
          (r): r is { kind: BraceTargetRef['kind']; id: string } =>
            r.kind === 'mindmap' ||
            r.kind === 'card' ||
            r.kind === 'shape' ||
            r.kind === 'text' ||
            r.kind === 'stamp' ||
            r.kind === 'image',
        )
        .map((r) => ({ kind: r.kind, id: r.id }));
      if (targetRefs.length === 0) {
        showToast('请先选中需要概括的思维导图节点或卡片');
        return;
      }
      pushUndoSnapshot(scopeKey);
      const created = addBrace(scopeKey, {
        targetRefs,
        side: 'right',
        label: defaultLabel,
        colorToken,
        customColor: customColor || undefined,
        fontSize: 13.5,
      });
      setSelectedBraceId(created.id);
      setEditingBraceId(created.id);
      setSelectedItems([]);
      setSelectedMindMapId(null);
      showToast('已添加大括号总结（双击文案编辑，选中可切换左右方向与配色）');
    },
    [addBrace, colorToken, customColor, pushUndoSnapshot, scopeKey, showToast],
  );

  const handleCreateBraceForMindMapNode = useCallback(
    (nodeId: string) => {
      const kids = visibleMindMapNodes.filter((n) => n.parentId === nodeId);
      const refs: CanvasObjRef[] =
        kids.length > 0
          ? kids.map((k) => ({ kind: 'mindmap' as const, id: k.id }))
          : [{ kind: 'mindmap' as const, id: nodeId }];
      handleCreateBraceFromRefs(refs, '分支总结');
    },
    [visibleMindMapNodes, handleCreateBraceFromRefs],
  );

  const handleExportPng = useCallback(
    async (transparentBg: boolean) => {
      setExportMenuOpen(false);
      setExporting(true);
      try {
        const ok = await exportInspirationBoardToPng({
          boardName,
          data,
          backgroundColor,
          transparentBg,
          resolveCardText: (card) => {
            const linked = card.linkedEntityId
              ? entityMap.get(card.linkedEntityId)
              : null;
            return {
              title: linked ? linked.name : card.title,
              role: linked
                ? linked.summary ||
                  resolveEntityCategory(codexMeta, linked).label
                : card.role,
            };
          },
        });
        if (ok) {
          showToast(
            transparentBg
              ? `已导出透明背景高清 PNG「${boardName}.png」`
              : `已导出高清 PNG 图片「${boardName}.png」`,
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '导出 PNG 失败');
      } finally {
        setExporting(false);
      }
    },
    [backgroundColor, boardName, codexMeta, data, entityMap, showToast],
  );

  const handleExportSvg = useCallback(async () => {
    setExportMenuOpen(false);
    setExporting(true);
    try {
      const ok = await exportInspirationBoardToSvg({
        boardName,
        data,
        backgroundColor,
        resolveCardText: (card) => {
          const linked = card.linkedEntityId
            ? entityMap.get(card.linkedEntityId)
            : null;
          return {
            title: linked ? linked.name : card.title,
            role: linked
              ? linked.summary ||
                resolveEntityCategory(codexMeta, linked).label
              : card.role,
          };
        },
      });
      if (ok) showToast(`已导出矢量图「${boardName}.svg」`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导出 SVG 失败');
    } finally {
      setExporting(false);
    }
  }, [backgroundColor, boardName, codexMeta, data, entityMap, showToast]);

  // 监听剪贴板粘贴事件：支持直接 Ctrl+V 粘贴截图/图片到白板
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (linkEntityCardId || editingLinkId || mindMapImportOpen) return;
      const items = e.clipboardData?.items;
      if (items) {
        const imgFiles: Blob[] = [];
        for (let i = 0; i < items.length; i += 1) {
          const it = items[i]!;
          if (it.type.startsWith('image/')) {
            const file = it.getAsFile();
            if (file) imgFiles.push(file);
          }
        }
        if (imgFiles.length > 0) {
          e.preventDefault();
          void handleInsertImageBlobs(imgFiles);
          return;
        }
      }
      if (boardClipboard) {
        e.preventDefault();
        handlePasteSelection();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    editingLinkId,
    handleInsertImageBlobs,
    handlePasteSelection,
    linkEntityCardId,
    mindMapImportOpen,
  ]);

  // 键盘快捷键：Ctrl+C/V/D 复制粘贴克隆 + Ctrl+Z/Y 撤销重做 + 1~0/- 工具 + 导图方向键/Tab/Enter + Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (linkEntityCardId || editingLinkId || mindMapImportOpen) return;

      const mod = e.ctrlKey || e.metaKey;
      const lower = e.key.toLowerCase();

      if (mod && lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (undoBoard(scopeKey)) {
          setSelectedItems([]);
          setSelectedMindMapId(null);
          setSelectedBraceId(null);
          showToast('已撤销上一步画布操作');
        }
        return;
      }
      if ((mod && lower === 'y') || (mod && e.shiftKey && lower === 'z')) {
        e.preventDefault();
        if (redoBoard(scopeKey)) {
          setSelectedItems([]);
          setSelectedMindMapId(null);
          setSelectedBraceId(null);
          showToast('已重做画布操作');
        }
        return;
      }
      if (mod && lower === 'c') {
        if (selectedItems.length > 0 || selectedMindMapId) {
          e.preventDefault();
          handleCopySelection();
        }
        return;
      }
      if (mod && lower === 'd') {
        if (selectedItems.length > 0 || selectedMindMapId) {
          e.preventDefault();
          handleDuplicateSelection();
        }
        return;
      }

      if (e.key === 'Escape') {
        selectTool('select');
        setSelectedItems([]);
        setSelectedMindMapId(null);
        setSelectedBraceId(null);
        setEditingBraceId(null);
        setEditingMindMapId(null);
        setEditingMindMapNoteId(null);
        setExportMenuOpen(false);
        setInspectorAnchor(null);
        setSelectionBox(null);
        setConnectingFrom(null);
        return;
      }

      if (selectedBraceId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        pushUndoSnapshot(scopeKey);
        deleteBrace(scopeKey, selectedBraceId);
        setSelectedBraceId(null);
        setEditingBraceId(null);
        return;
      }

      if (selectedMindMapId) {
        if (e.key === 'Tab') {
          e.preventDefault();
          pushUndoSnapshot(scopeKey);
          handleAddMindMapChild(selectedMindMapId);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          pushUndoSnapshot(scopeKey);
          handleAddMindMapSibling(selectedMindMapId);
          return;
        }
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          pushUndoSnapshot(scopeKey);
          handleReorderMindMapSibling(
            selectedMindMapId,
            e.key === 'ArrowUp' ? -1 : 1,
          );
          return;
        }
        if (
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight')
        ) {
          const cur = mindMapById.get(selectedMindMapId);
          if (cur) {
            e.preventDefault();
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              const siblings = visibleMindMapNodes.filter(
                (n) => n.rootId === cur.rootId && n.parentId === cur.parentId,
              );
              const idx = siblings.findIndex((s) => s.id === cur.id);
              const nextIdx =
                idx >= 0 ? idx + (e.key === 'ArrowUp' ? -1 : 1) : -1;
              if (nextIdx >= 0 && nextIdx < siblings.length) {
                setSelectedMindMapId(siblings[nextIdx]!.id);
              }
            } else if (e.key === 'ArrowLeft') {
              if (cur.parentId) setSelectedMindMapId(cur.parentId);
            } else if (e.key === 'ArrowRight') {
              const kids = visibleMindMapNodes.filter(
                (n) => n.parentId === cur.id,
              );
              if (kids.length > 0) setSelectedMindMapId(kids[0]!.id);
            }
            return;
          }
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          pushUndoSnapshot(scopeKey);
          const cur = mindMapById.get(selectedMindMapId);
          deleteMindMapBranch(scopeKey, selectedMindMapId);
          setSelectedMindMapId(cur?.parentId ?? null);
          setEditingMindMapId(null);
          return;
        }
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItems.length > 0) {
        e.preventDefault();
        pushUndoSnapshot(scopeKey);
        for (const item of selectedItems) {
          deleteObjRef(item);
        }
        setSelectedItems([]);
        setInspectorAnchor(null);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const mapped = TOOL_SHORTCUT_MAP[e.key];
        if (mapped) {
          e.preventDefault();
          selectTool(mapped);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedItems,
    selectedMindMapId,
    selectedBraceId,
    mindMapById,
    visibleMindMapNodes,
    deleteMindMapBranch,
    deleteBrace,
    handleAddMindMapChild,
    handleAddMindMapSibling,
    handleReorderMindMapSibling,
    handleCopySelection,
    handleDuplicateSelection,
    pushUndoSnapshot,
    undoBoard,
    redoBoard,
    showToast,
    scopeKey,
    deleteObjRef,
    linkEntityCardId,
    editingLinkId,
    mindMapImportOpen,
    selectTool,
  ]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.min(2, Math.max(0.35, zoom * factor));
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const ratio = nextZoom / zoom;
    setPan({
      x: mx - (mx - pan.x) * ratio,
      y: my - (my - pan.y) * ratio,
    });
    setZoom(nextZoom);
  };

  const handleObjectPointerDown = (
    e: React.PointerEvent,
    ref: CanvasObjRef,
    isCurrentlyEditing = false,
  ) => {
    if (e.button === 2) return;
    if (tool === 'eraser') {
      e.stopPropagation();
      deleteObjRef(ref);
      return;
    }
    if (tool !== 'select') return;
    e.stopPropagation();
    setContextMenu(null);
    setSelectedMindMapId(null);
    setEditingMindMapId(null);

    if (e.ctrlKey || e.metaKey) {
      const k = objKey(ref);
      setSelectedItems((prev) =>
        prev.some((x) => objKey(x) === k)
          ? prev.filter((x) => objKey(x) !== k)
          : [...prev, ref],
      );
      setInspectorAnchor(null);
      return;
    }

    const alreadySelected = selectedKeySet.has(objKey(ref));
    const activeGroup = alreadySelected ? selectedItems : [ref];
    if (!alreadySelected) {
      setSelectedItems([ref]);
    }
    setInspectorAnchor(null);
    if (!isCurrentlyEditing) {
      pendingInspectorClickRef.current =
        activeGroup.length === 1 ? { x: e.clientX, y: e.clientY } : null;
      dragStateRef.current = {
        kind: 'multi',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: 0,
        origY: 0,
        multiOrigins: snapshotMultiOrigins(activeGroup),
      };
    } else {
      pendingInspectorClickRef.current = null;
    }
  };

  // 平板双指缩放与双指平移指针池
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map(),
  );
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    setEditingWidthPopover(null);
    if (e.button === 2) return;

    // 跟踪多指触控：双指按下立即切入捏合缩放 + 双指平移，自动取消误触的绘制/框选
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const p1 = pts[0]!;
      const p2 = pts[1]!;
      const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      pinchStateRef.current = {
        startDist: dist,
        startZoom: zoom,
        startPanX: pan.x,
        startPanY: pan.y,
        startMidX: (p1.x + p2.x) / 2,
        startMidY: (p1.y + p2.y) / 2,
      };
      dragStateRef.current = null;
      erasingActiveRef.current = false;
      setDraftStroke([]);
      setDraftBox(null);
      setSelectionBox(null);
      return;
    }
    if (activePointersRef.current.size > 2) {
      return;
    }

    if (e.button === 1 || tool === 'pan') {
      dragStateRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      return;
    }

    // 触控笔自动识别与防误触：
    // 1) 首次检测到手写笔（S-Pen / M-Pencil / Apple Pencil）自动开启触控笔优化模式
    // 2) 手写笔侧键/笔尾橡皮擦（button === 5 或 buttons === 32）无需切工具直接擦除
    // 3) 触控笔模式下，在画笔/图形/箭头/橡皮工具时，手指（touch）自动改为平移画布，彻底杜绝掌压误触
    if (e.pointerType === 'pen' && !stylusMode && !stylusAutoNotifiedRef.current) {
      stylusAutoNotifiedRef.current = true;
      toggleStylusMode(true);
      showToast('已检测到触控笔，自动开启「触控笔优化」（笔绘 + 手指平移防误触）');
    }

    const pt = screenToCanvas(e.clientX, e.clientY);

    if (e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0)) {
      erasingActiveRef.current = true;
      eraseAtPoint(pt);
      return;
    }

    const isDrawLikeTool =
      tool === 'pen' ||
      tool === 'rect' ||
      tool === 'ellipse' ||
      tool === 'diamond' ||
      tool === 'arrow' ||
      tool === 'eraser';
    if (stylusMode && e.pointerType === 'touch' && isDrawLikeTool) {
      dragStateRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      return;
    }

    if (tool === 'mindmap') {
      handleCreateMindMapRoot(pt.x, pt.y);
      return;
    }

    if (tool === 'eraser') {
      erasingActiveRef.current = true;
      eraseAtPoint(pt);
      return;
    }

    if (tool === 'card') {
      const created = addCard(scopeKey, {
        x: pt.x - 118,
        y: pt.y - 68,
        colorToken,
        customColor: customColor || undefined,
      });
      setSelectedItems([{ kind: 'card', id: created.id }]);
      setInspectorAnchor(null);
      setEditingCardId(created.id);
      selectTool('select');
      return;
    }

    if (tool === 'text') {
      const created = addText(scopeKey, {
        x: pt.x,
        y: pt.y,
        text: '自由文字标注',
        fontSize: 16,
        colorToken,
        customColor: customColor || undefined,
      });
      setSelectedItems([{ kind: 'text', id: created.id }]);
      setInspectorAnchor(null);
      setEditingTextId(created.id);
      selectTool('select');
      return;
    }

    if (tool === 'stamp') {
      const preset =
        INSPIRATION_STAMP_PRESETS.find((s) => s.id === activeStampId) ??
        INSPIRATION_STAMP_PRESETS[0]!;
      const created = addStamp(scopeKey, {
        x: pt.x - 42,
        y: pt.y - 18,
        emoji: preset.emoji,
        label: preset.label,
        colorToken: customColor ? colorToken : preset.colorToken,
        customColor: customColor || undefined,
        scale: 1,
      });
      setSelectedItems([{ kind: 'stamp', id: created.id }]);
      setInspectorAnchor(null);
      selectTool('select');
      return;
    }

    if (tool === 'pen') {
      stylusPressureSumRef.current =
        e.pointerType === 'pen' && e.pressure > 0
          ? { sum: e.pressure, count: 1 }
          : { sum: 0, count: 0 };
      setDraftStroke([pt]);
      return;
    }

    if (
      tool === 'rect' ||
      tool === 'ellipse' ||
      tool === 'diamond' ||
      tool === 'arrow'
    ) {
      if (tool === 'arrow') {
        const startSnap = findNearestSnapAnchor(pt);
        draftArrowBindingsRef.current = {
          start: startSnap?.binding ?? null,
          end: null,
        };
        setSnapPreview(startSnap);
        const sx = startSnap ? startSnap.x : pt.x;
        const sy = startSnap ? startSnap.y : pt.y;
        setDraftBox({ x1: sx, y1: sy, x2: sx, y2: sy });
      } else {
        setDraftBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      }
      return;
    }

    // 框选工具 或 Ctrl/Cmd + 拖动：框选画布所有元素（触屏平板无需键盘即可框选）
    if (tool === 'marquee' || e.ctrlKey || e.metaKey) {
      setEditingCardId(null);
      setEditingTextId(null);
      setEditingShapeId(null);
      setEditingStampId(null);
      setInspectorAnchor(null);
      setSelectionBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    // select 模式点空白：清空选中，拖动画布平移
    setSelectedItems([]);
    setSelectedGroupId(null);
    setSelectedMindMapId(null);
    setSelectedBraceId(null);
    setEditingBraceId(null);
    setEditingMindMapId(null);
    setEditingMindMapNoteId(null);
    setEditingImageCaptionId(null);
    setExportMenuOpen(false);
    setInspectorAnchor(null);
    setEditingCardId(null);
    setEditingGroupId(null);
    setEditingTextId(null);
    setEditingShapeId(null);
    setEditingStampId(null);
    setStampMenuOpen(false);
    dragStateRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const pts = Array.from(activePointersRef.current.values());
      const p1 = pts[0]!;
      const p2 = pts[1]!;
      const curDist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const curMidX = (p1.x + p2.x) / 2;
      const curMidY = (p1.y + p2.y) / 2;
      const ps = pinchStateRef.current;
      const nextZoom = Math.min(
        2,
        Math.max(0.35, ps.startZoom * (curDist / ps.startDist)),
      );
      const ratio = nextZoom / ps.startZoom;
      const localStartMidX = ps.startMidX - rect.left;
      const localStartMidY = ps.startMidY - rect.top;
      const localCurMidX = curMidX - rect.left;
      const localCurMidY = curMidY - rect.top;
      setZoom(nextZoom);
      setPan({
        x: localCurMidX - (localStartMidX - ps.startPanX) * ratio,
        y: localCurMidY - (localStartMidY - ps.startPanY) * ratio,
      });
      return;
    }

    if (erasingActiveRef.current) {
      eraseAtPoint(screenToCanvas(e.clientX, e.clientY));
      return;
    }

    if (selectionBox) {
      const pt = screenToCanvas(e.clientX, e.clientY);
      setSelectionBox((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      return;
    }

    if (connectingFrom) {
      const pt = screenToCanvas(e.clientX, e.clientY);
      setConnectingFrom((prev) =>
        prev ? { ...prev, curX: pt.x, curY: pt.y } : null,
      );
      return;
    }

    if (draftStroke.length > 0) {
      // 合并手写笔高频采样点（240Hz getCoalescedEvents），曲线丝滑无折线感
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : null;
      const samples =
        coalesced && coalesced.length > 0 ? coalesced : [e.nativeEvent];
      const newPts: Array<{ x: number; y: number }> = [];
      for (const ev of samples) {
        if (ev.pointerType === 'pen' && ev.pressure > 0) {
          stylusPressureSumRef.current.sum += ev.pressure;
          stylusPressureSumRef.current.count += 1;
        }
        newPts.push(screenToCanvas(ev.clientX, ev.clientY));
      }
      const minStep = e.pointerType === 'pen' ? 1.8 : 2.8;
      setDraftStroke((prev) => {
        const next = [...prev];
        let last = next[next.length - 1];
        let appended = false;
        for (const pt of newPts) {
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= minStep) {
            next.push(pt);
            last = pt;
            appended = true;
          }
        }
        return appended ? next : prev;
      });
      return;
    }

    if (draftBox) {
      const pt = screenToCanvas(e.clientX, e.clientY);
      if (tool === 'arrow') {
        const endSnap = findNearestSnapAnchor(pt);
        draftArrowBindingsRef.current.end = endSnap?.binding ?? null;
        setSnapPreview(endSnap);
        const ex = endSnap ? endSnap.x : pt.x;
        const ey = endSnap ? endSnap.y : pt.y;
        setDraftBox((prev) => (prev ? { ...prev, x2: ex, y2: ey } : null));
      } else {
        setDraftBox((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      }
      return;
    }

    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (drag.kind === 'pan') {
      const nextX = Math.round(drag.origX + dx);
      const nextY = Math.round(drag.origY + dy);
      livePanRef.current = { x: nextX, y: nextY };
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transform =
          Math.abs(zoom - 1) < 0.001
            ? `translate(${nextX}px, ${nextY}px)`
            : `translate(${nextX}px, ${nextY}px) scale(${zoom})`;
      }
      return;
    }

    const worldDx = dx / zoom;
    const worldDy = dy / zoom;

    const buildBatchPayload = (
      origins: NonNullable<typeof drag.multiOrigins>,
      groupMove?: { id: string; x: number; y: number },
    ) => ({
      group: groupMove,
      cards: origins.cards.map((c) => ({
        id: c.id,
        x: Math.round(c.x + worldDx),
        y: Math.round(c.y + worldDy),
      })),
      shapes: origins.shapes.map((s) => ({
        id: s.id,
        x: Math.round(s.x + worldDx),
        y: Math.round(s.y + worldDy),
      })),
      arrows: origins.arrows.map((a) => ({
        id: a.id,
        x1: Math.round(a.x1 + worldDx),
        y1: Math.round(a.y1 + worldDy),
        x2: Math.round(a.x2 + worldDx),
        y2: Math.round(a.y2 + worldDy),
      })),
      texts: origins.texts.map((t) => ({
        id: t.id,
        x: Math.round(t.x + worldDx),
        y: Math.round(t.y + worldDy),
      })),
      stamps: origins.stamps.map((st) => ({
        id: st.id,
        x: Math.round(st.x + worldDx),
        y: Math.round(st.y + worldDy),
      })),
      strokes: origins.strokes.map((sk) => ({
        id: sk.id,
        points: sk.points.map((p) => ({
          x: Math.round((p.x + worldDx) * 10) / 10,
          y: Math.round((p.y + worldDy) * 10) / 10,
        })),
      })),
      images: origins.images.map((im) => ({
        id: im.id,
        x: Math.round(im.x + worldDx),
        y: Math.round(im.y + worldDy),
      })),
      mindMaps: origins.mindMaps.map((mm) => ({
        id: mm.id,
        x: Math.round(mm.x + worldDx),
        y: Math.round(mm.y + worldDy),
      })),
    });

    if (drag.kind === 'multi' && drag.multiOrigins) {
      if (Math.hypot(dx, dy) > 4 && !isDraggingCanvasItem) {
        setIsDraggingCanvasItem(true);
        // 若单独拖动一条已吸附箭头（其吸附目标未一同拖动），自动解绑使其可自由移动
        if (
          drag.multiOrigins.arrows.length > 0 &&
          drag.multiOrigins.cards.length === 0 &&
          drag.multiOrigins.shapes.length === 0 &&
          drag.multiOrigins.texts.length === 0 &&
          drag.multiOrigins.stamps.length === 0
        ) {
          for (const aRef of drag.multiOrigins.arrows) {
            const existing = data.arrows.find((item) => item.id === aRef.id);
            if (existing && (existing.startBinding || existing.endBinding)) {
              const sPos = resolveArrowBinding(existing.startBinding);
              const ePos = resolveArrowBinding(existing.endBinding);
              aRef.x1 = sPos ? sPos.x : existing.x1;
              aRef.y1 = sPos ? sPos.y : existing.y1;
              aRef.x2 = ePos ? ePos.x : existing.x2;
              aRef.y2 = ePos ? ePos.y : existing.y2;
              updateArrow(scopeKey, existing.id, {
                startBinding: null,
                endBinding: null,
                x1: aRef.x1,
                y1: aRef.y1,
                x2: aRef.x2,
                y2: aRef.y2,
              });
            }
          }
        }
      }
      batchTranslate(scopeKey, buildBatchPayload(drag.multiOrigins));
    } else if (drag.kind === 'group' && drag.id) {
      const grpMove = {
        id: drag.id,
        x: Math.round(drag.origX + worldDx),
        y: Math.round(drag.origY + worldDy),
      };
      if (drag.multiOrigins) {
        batchTranslate(scopeKey, buildBatchPayload(drag.multiOrigins, grpMove));
      } else {
        updateGroup(scopeKey, grpMove.id, { x: grpMove.x, y: grpMove.y });
      }
    } else if (drag.kind === 'resize-card' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const cardId = drag.id;
      const w = Math.round(
        Math.max(185, Math.min(520, (drag.origW ?? 236) + worldDx)),
      );
      const h = Math.round(
        Math.max(112, Math.min(480, (drag.origH ?? 144) + worldDy)),
      );
      setResizingCard({ cardId, width: w, height: h });
    } else if (drag.kind === 'resize-shape' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const shapeId = drag.id;
      const width = Math.round(Math.max(36, (drag.origW ?? 120) + worldDx));
      const height = Math.round(Math.max(32, (drag.origH ?? 80) + worldDy));
      updateShape(scopeKey, shapeId, { width, height });
    } else if (drag.kind === 'resize-image' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const imgId = drag.id;
      const origW = drag.origW ?? 240;
      const origH = drag.origH ?? 180;
      const nextW = Math.round(Math.max(64, Math.min(1200, origW + worldDx)));
      const nextH = e.shiftKey
        ? Math.round(Math.max(48, Math.min(1200, origH + worldDy)))
        : Math.round(Math.max(48, (nextW / origW) * origH));
      updateImage(scopeKey, imgId, { width: nextW, height: nextH });
    } else if (drag.kind === 'arrow-start' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const arrowId = drag.id;
      const cand = { x: drag.origX + worldDx, y: drag.origY + worldDy };
      const snap = findNearestSnapAnchor(cand);
      setSnapPreview(snap);
      updateArrow(scopeKey, arrowId, {
        x1: snap ? snap.x : Math.round(cand.x),
        y1: snap ? snap.y : Math.round(cand.y),
        startBinding: snap ? snap.binding : null,
      });
    } else if (drag.kind === 'arrow-end' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const arrowId = drag.id;
      const cand = { x: drag.origX + worldDx, y: drag.origY + worldDy };
      const snap = findNearestSnapAnchor(cand);
      setSnapPreview(snap);
      updateArrow(scopeKey, arrowId, {
        x2: snap ? snap.x : Math.round(cand.x),
        y2: snap ? snap.y : Math.round(cand.y),
        endBinding: snap ? snap.binding : null,
      });
    } else if (drag.kind === 'arrow-bend' && drag.id) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      const arrowId = drag.id;
      const targetAr = data.arrows.find((a) => a.id === arrowId);
      if (targetAr) {
        const sPos = resolveArrowBinding(targetAr.startBinding);
        const ePos = resolveArrowBinding(targetAr.endBinding);
        const x1 = sPos ? sPos.x : targetAr.x1;
        const y1 = sPos ? sPos.y : targetAr.y1;
        const x2 = ePos ? ePos.x : targetAr.x2;
        const y2 = ePos ? ePos.y : targetAr.y2;
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const nextHandleX = drag.origX + worldDx;
        const nextHandleY = drag.origY + worldDy;
        const routing = targetAr.routing ?? 'straight';
        const mult = routing === 'curved' ? 2 : 1;
        updateArrow(scopeKey, arrowId, {
          curveOffset: {
            dx: Math.round((nextHandleX - midX) * mult),
            dy: Math.round((nextHandleY - midY) * mult),
          },
        });
      }
    } else if (drag.kind === 'mindmap' && drag.mindMapOrigins) {
      if (!isDraggingCanvasItem) setIsDraggingCanvasItem(true);
      batchMoveMindMapNodes(
        scopeKey,
        drag.mindMapOrigins.map((m) => ({
          id: m.id,
          x: Math.round(m.x + worldDx),
          y: Math.round(m.y + worldDy),
        })),
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (livePanRef.current) {
      const finalPan = livePanRef.current;
      livePanRef.current = null;
      setPan(finalPan);
    }
    if (moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
      const pending = pendingDragActionRef.current;
      pendingDragActionRef.current = null;
      pending?.();
    }
    if (activePointersRef.current.size < 2 && pinchStateRef.current) {
      pinchStateRef.current = null;
      dragStateRef.current = null;
      return;
    }
    erasingActiveRef.current = false;
    if (isDraggingCanvasItem) {
      setIsDraggingCanvasItem(false);
    }

    const pendingClick = pendingInspectorClickRef.current;
    pendingInspectorClickRef.current = null;
    if (
      autoOpenInspector &&
      pendingClick &&
      Math.hypot(e.clientX - pendingClick.x, e.clientY - pendingClick.y) <= 6
    ) {
      setInspectorAnchor({ x: e.clientX, y: e.clientY });
    }

    if (selectionBox) {
      const minX = Math.min(selectionBox.x1, selectionBox.x2);
      const maxX = Math.max(selectionBox.x1, selectionBox.x2);
      const minY = Math.min(selectionBox.y1, selectionBox.y2);
      const maxY = Math.max(selectionBox.y1, selectionBox.y2);
      if (maxX - minX > 8 || maxY - minY > 8) {
        const hits: CanvasObjRef[] = [];
        const allRefs: CanvasObjRef[] = [
          ...data.cards.map((c) => ({ kind: 'card' as const, id: c.id })),
          ...data.shapes.map((s) => ({ kind: 'shape' as const, id: s.id })),
          ...data.arrows.map((a) => ({ kind: 'arrow' as const, id: a.id })),
          ...data.texts.map((t) => ({ kind: 'text' as const, id: t.id })),
          ...data.stamps.map((s) => ({ kind: 'stamp' as const, id: s.id })),
          ...data.strokes.map((s) => ({ kind: 'stroke' as const, id: s.id })),
          ...(data.images ?? []).map((im) => ({ kind: 'image' as const, id: im.id })),
          ...visibleMindMapNodes.map((mm) => ({ kind: 'mindmap' as const, id: mm.id })),
        ];
        for (const ref of allRefs) {
          const b = getObjectBounds(ref);
          if (
            b &&
            b.x < maxX &&
            b.x + b.w > minX &&
            b.y < maxY &&
            b.y + b.h > minY
          ) {
            hits.push(ref);
          }
        }
        setSelectedItems(hits);
        if (hits.length === 1 && hits[0]!.kind === 'mindmap') {
          setSelectedMindMapId(hits[0]!.id);
        } else {
          setSelectedMindMapId(null);
        }
        setInspectorAnchor(null);
      }
      setSelectionBox(null);
      if (tool === 'marquee') {
        selectTool('select');
      }
      return;
    }

    if (connectingFrom) {
      setConnectingFrom(null);
    }

    if (resizingCard) {
      updateCard(scopeKey, resizingCard.cardId, {
        width: resizingCard.width,
        height: resizingCard.height,
      });
      setResizingCard(null);
    }

    if (draftStroke.length > 1) {
      // 若使用手写笔且有压感数据，按平均压感自然微调笔触粗细（0.75x ~ 1.35x）
      let effectiveWidth = strokeWidth;
      if (stylusPressureSumRef.current.count > 0) {
        const avgP =
          stylusPressureSumRef.current.sum / stylusPressureSumRef.current.count;
        const factor = Math.max(0.75, Math.min(1.35, 0.72 + avgP * 0.7));
        effectiveWidth = Math.round(strokeWidth * factor * 10) / 10;
      }
      stylusPressureSumRef.current = { sum: 0, count: 0 };
      pushUndoSnapshot(scopeKey);
      const created = addStroke(scopeKey, {
        points: draftStroke,
        colorToken,
        customColor: customColor || undefined,
        strokeWidth: effectiveWidth,
      });
      setSelectedItems([{ kind: 'stroke', id: created.id }]);
      setInspectorAnchor(null);
    }
    setDraftStroke([]);

    if (draftBox) {
      const dist = Math.hypot(
        draftBox.x2 - draftBox.x1,
        draftBox.y2 - draftBox.y1,
      );
      if (dist >= 14) {
        if (tool === 'arrow') {
          pushUndoSnapshot(scopeKey);
          const created = addArrow(scopeKey, {
            x1: Math.round(draftBox.x1),
            y1: Math.round(draftBox.y1),
            x2: Math.round(draftBox.x2),
            y2: Math.round(draftBox.y2),
            colorToken,
            customColor: customColor || undefined,
            strokeWidth,
            dashed: dashedMode,
            arrowMode: 'end',
            routing: arrowRoutingMode,
            headSize: arrowHeadSize,
            startBinding: draftArrowBindingsRef.current.start,
            endBinding: draftArrowBindingsRef.current.end,
          });
          setSelectedItems([{ kind: 'arrow', id: created.id }]);
          setInspectorAnchor(null);
          selectTool('select');
        } else if (tool === 'rect' || tool === 'ellipse' || tool === 'diamond') {
          pushUndoSnapshot(scopeKey);
          const x = Math.round(Math.min(draftBox.x1, draftBox.x2));
          const y = Math.round(Math.min(draftBox.y1, draftBox.y2));
          const width = Math.round(Math.abs(draftBox.x2 - draftBox.x1));
          const height = Math.round(Math.abs(draftBox.y2 - draftBox.y1));
          const created = addShape(scopeKey, {
            kind: tool,
            x,
            y,
            width: Math.max(44, width),
            height: Math.max(38, height),
            colorToken,
            customColor: customColor || undefined,
            strokeWidth,
            filled: filledShape,
            dashed: dashedMode,
          });
          setSelectedItems([{ kind: 'shape', id: created.id }]);
          setInspectorAnchor(null);
          selectTool('select');
        }
      }
      setDraftBox(null);
    }

    setSnapPreview(null);
    draftArrowBindingsRef.current = { start: null, end: null };
    dragStateRef.current = null;
    flushInspirationBoardPersist();
  };

  const zoomAroundCenter = useCallback(
    (nextZoomRaw: number) => {
      const nextZoom = Math.min(2, Math.max(0.35, nextZoomRaw));
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) {
        setZoom(nextZoom);
        return;
      }
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const ratio = nextZoom / zoom;
      setPan((prev) => ({
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      }));
      setZoom(nextZoom);
    },
    [zoom],
  );

  const handleFitView = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const boundsList: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (const c of data.cards) {
      boundsList.push({ x: c.x, y: c.y, w: c.width, h: c.height });
    }
    for (const s of data.shapes) {
      boundsList.push({ x: s.x, y: s.y, w: s.width, h: s.height });
    }
    for (const g of data.groups ?? []) {
      boundsList.push({ x: g.x, y: g.y, w: g.width, h: g.height });
    }
    for (const a of data.arrows) {
      boundsList.push({
        x: Math.min(a.x1, a.x2),
        y: Math.min(a.y1, a.y2),
        w: Math.max(24, Math.abs(a.x2 - a.x1)),
        h: Math.max(24, Math.abs(a.y2 - a.y1)),
      });
    }
    for (const t of data.texts) {
      boundsList.push({
        x: t.x,
        y: t.y,
        w: Math.max(72, t.text.length * t.fontSize * 0.72),
        h: t.fontSize * 1.6,
      });
    }
    for (const st of data.stamps) {
      const sc = st.scale ?? 1;
      boundsList.push({
        x: st.x,
        y: st.y,
        w: (st.label.length * 14 + 48) * sc,
        h: 34 * sc,
      });
    }
    for (const sk of data.strokes) {
      if (sk.points.length === 0) continue;
      const xs = sk.points.map((p) => p.x);
      const ys = sk.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      boundsList.push({
        x: minX,
        y: minY,
        w: Math.max(20, Math.max(...xs) - minX),
        h: Math.max(20, Math.max(...ys) - minY),
      });
    }
    for (const mm of visibleMindMapNodes) {
      boundsList.push({
        x: mm.x,
        y: mm.y,
        w: mm.width,
        h: mm.height,
      });
    }
    for (const im of data.images ?? []) {
      boundsList.push({
        x: im.x,
        y: im.y,
        w: im.width,
        h: im.height,
      });
    }

    if (!rect || boundsList.length === 0) {
      setPan({ x: 60, y: 60 });
      setZoom(1);
      return;
    }

    const minX = Math.min(...boundsList.map((b) => b.x));
    const minY = Math.min(...boundsList.map((b) => b.y));
    const maxX = Math.max(...boundsList.map((b) => b.x + b.w));
    const maxY = Math.max(...boundsList.map((b) => b.y + b.h));
    const contentW = Math.max(120, maxX - minX);
    const contentH = Math.max(120, maxY - minY);
    const padX = 72;
    const padTop = 104;
    const padBottom = 76;
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(200, rect.height - padTop - padBottom);
    const targetZoom = Math.min(
      1.15,
      Math.max(0.4, Math.min(availW / contentW, availH / contentH)),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setZoom(targetZoom);
    setPan({
      x: Math.round(rect.width / 2 - centerX * targetZoom),
      y: Math.round((rect.height + padTop - padBottom) / 2 - centerY * targetZoom),
    });
  }, [data]);

  const handleQuickCreateCard = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = rect ? (rect.width / 2 - pan.x) / zoom - 118 : 160;
    const cy = rect ? (rect.height / 2 - pan.y) / zoom - 68 : 140;
    const created = addCard(scopeKey, {
      x: cx + (data.cards.length % 4) * 24,
      y: cy + (data.cards.length % 4) * 20,
      colorToken,
      customColor: customColor || undefined,
    });
    setSelectedItems([{ kind: 'card', id: created.id }]);
    setEditingCardId(created.id);
  }, [addCard, colorToken, customColor, data.cards.length, pan.x, pan.y, scopeKey, zoom]);

  const cardMap = useMemo(
    () => new Map(data.cards.map((c) => [c.id, c])),
    [data.cards],
  );

  const editingLink: InspirationCardLink | null = editingLinkId
    ? (data.links.find((l) => l.id === editingLinkId) ?? null)
    : null;

  const handleCreateGroupFromSelection = () => {
    const rects = selectedItems
      .map(getObjectBounds)
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (rects.length === 0) return;
    pushUndoSnapshot(scopeKey);
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.w));
    const maxY = Math.max(...rects.map((r) => r.y + r.h));
    const padX = 28;
    const padTop = 50;
    const padBottom = 26;
    const created = addGroup(scopeKey, {
      title: `归类分组 ${(data.groups?.length ?? 0) + 1}`,
      colorToken,
      customColor: customColor || undefined,
      x: Math.round(minX - padX),
      y: Math.round(minY - padTop),
      width: Math.round(maxX - minX + padX * 2),
      height: Math.round(maxY - minY + padTop + padBottom),
    });
    setEditingGroupId(created.id);
    setSelectedItems([]);
    showToast(`已将 ${rects.length} 个元素归类至分组框「${created.title}」`);
  };

  // 获取单个选中元素的详细信息用于悬浮属性微调栏
  const inspectedObj = useMemo(() => {
    if (!singleSelected) return null;
    if (singleSelected.kind === 'card') {
      const item = data.cards.find((c) => c.id === singleSelected.id);
      return item ? { kind: 'card' as const, item } : null;
    }
    if (singleSelected.kind === 'shape') {
      const item = data.shapes.find((s) => s.id === singleSelected.id);
      return item ? { kind: 'shape' as const, item } : null;
    }
    if (singleSelected.kind === 'arrow') {
      const item = data.arrows.find((a) => a.id === singleSelected.id);
      return item ? { kind: 'arrow' as const, item } : null;
    }
    if (singleSelected.kind === 'text') {
      const item = data.texts.find((t) => t.id === singleSelected.id);
      return item ? { kind: 'text' as const, item } : null;
    }
    if (singleSelected.kind === 'stamp') {
      const item = data.stamps.find((s) => s.id === singleSelected.id);
      return item ? { kind: 'stamp' as const, item } : null;
    }
    if (singleSelected.kind === 'stroke') {
      const item = data.strokes.find((s) => s.id === singleSelected.id);
      return item ? { kind: 'stroke' as const, item } : null;
    }
    if (singleSelected.kind === 'image') {
      const item = (data.images ?? []).find((im) => im.id === singleSelected.id);
      return item ? { kind: 'image' as const, item } : null;
    }
    return null;
  }, [singleSelected, data]);

  // 样式库联动：支持单选与多选（含多选思维导图节点！）自动匹配同类样式与批量套用
  const { activeSelectionKind, activeSelectionStyle, activeSelectionCount } =
    useMemo((): {
      activeSelectionKind: BoardStyleTargetKind | null;
      activeSelectionStyle: BoardStylePayload | null;
      activeSelectionCount: number;
    } => {
      const buildFromSingle = (
        ref: CanvasObjRef,
        count: number,
      ): {
        activeSelectionKind: BoardStyleTargetKind | null;
        activeSelectionStyle: BoardStylePayload | null;
        activeSelectionCount: number;
      } => {
        if (ref.kind === 'shape') {
          const s = data.shapes.find((x) => x.id === ref.id);
          if (s) {
            return {
              activeSelectionKind: 'shape',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: s.colorToken,
                customColor: s.customColor,
                strokeWidth: s.strokeWidth,
                filled: s.filled,
                dashed: s.dashed,
              },
            };
          }
        }
        if (ref.kind === 'arrow') {
          const a = data.arrows.find((x) => x.id === ref.id);
          if (a) {
            return {
              activeSelectionKind: 'arrow',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: a.colorToken,
                customColor: a.customColor,
                strokeWidth: a.strokeWidth,
                dashed: a.dashed,
                arrowMode: a.arrowMode,
                routing: a.routing ?? 'straight',
                headSize: a.headSize,
              },
            };
          }
        }
        if (ref.kind === 'card') {
          const c = data.cards.find((x) => x.id === ref.id);
          if (c) {
            return {
              activeSelectionKind: 'card',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: c.colorToken,
                customColor: c.customColor,
              },
            };
          }
        }
        if (ref.kind === 'text') {
          const t = data.texts.find((x) => x.id === ref.id);
          if (t) {
            return {
              activeSelectionKind: 'text',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: t.colorToken,
                customColor: t.customColor,
                fontSize: t.fontSize,
              },
            };
          }
        }
        if (ref.kind === 'stroke') {
          const st = data.strokes.find((x) => x.id === ref.id);
          if (st) {
            return {
              activeSelectionKind: 'stroke',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: st.colorToken,
                customColor: st.customColor,
                strokeWidth: st.strokeWidth,
              },
            };
          }
        }
        if (ref.kind === 'mindmap') {
          const mm = mindMapById.get(ref.id);
          if (mm) {
            return {
              activeSelectionKind: 'mindmap',
              activeSelectionCount: count,
              activeSelectionStyle: {
                colorToken: mm.colorToken,
                customColor: mm.customColor,
                fontSize: mm.fontSize,
                textColor: mm.textColor,
                bold: mm.bold,
                nodeStyle: mm.nodeStyle ?? 'card',
              },
            };
          }
        }
        return {
          activeSelectionKind: null,
          activeSelectionStyle: null,
          activeSelectionCount: 0,
        };
      };

      if (selectedItems.length > 0) {
        const styleable = selectedItems.filter(
          (r) => r.kind !== 'stamp' && r.kind !== 'image',
        );
        if (styleable.length > 0) {
          const primaryKind = styleable[0]!.kind;
          const sameKindCount = styleable.filter(
            (r) => r.kind === primaryKind,
          ).length;
          return buildFromSingle(styleable[0]!, sameKindCount);
        }
      }
      if (selectedMindMapId) {
        return buildFromSingle({ kind: 'mindmap', id: selectedMindMapId }, 1);
      }
      if (selectedGroupId) {
        const grp = (data.groups ?? []).find((g) => g.id === selectedGroupId);
        if (grp) {
          return {
            activeSelectionKind: 'group',
            activeSelectionCount: 1,
            activeSelectionStyle: {
              colorToken: grp.colorToken,
              customColor: grp.customColor,
            },
          };
        }
      }
      return {
        activeSelectionKind: null,
        activeSelectionStyle: null,
        activeSelectionCount: 0,
      };
    }, [
      selectedItems,
      data.shapes,
      data.arrows,
      data.cards,
      data.texts,
      data.strokes,
      data.groups,
      selectedMindMapId,
      mindMapById,
      selectedGroupId,
    ]);

  const handleApplyStylePreset = useCallback(
    (preset: BoardStylePreset) => {
      const st = preset.style;
      pushUndoSnapshot(scopeKey);
      if (preset.kind === 'mindmap') {
        const targetIds = new Set<string>();
        if (selectedMindMapId) targetIds.add(selectedMindMapId);
        for (const ref of selectedItems) {
          if (ref.kind === 'mindmap') targetIds.add(ref.id);
        }
        if (targetIds.size === 0) return;
        for (const id of targetIds) {
          const mm = mindMapById.get(id);
          if (!mm) continue;
          const nextFont = st.fontSize ?? mm.fontSize;
          const nextSize =
            nextFont !== mm.fontSize
              ? estimateMindMapNodeSize(
                  mm.text,
                  mm.parentId === null ? 0 : 1,
                  nextFont,
                )
              : null;
          updateMindMapNode(scopeKey, mm.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
            ...(st.fontSize !== undefined ? { fontSize: st.fontSize } : {}),
            ...(nextSize
              ? { width: nextSize.width, height: nextSize.height }
              : {}),
            ...(st.textColor !== undefined ? { textColor: st.textColor } : {}),
            ...(st.bold !== undefined ? { bold: st.bold } : {}),
            ...(st.nodeStyle !== undefined ? { nodeStyle: st.nodeStyle } : {}),
          });
        }
        showToast(
          targetIds.size > 1
            ? `已批量将导图样式「${preset.name}」套用至 ${targetIds.size} 个节点`
            : `已将导图样式「${preset.name}」套用至所选节点`,
        );
        return;
      }
      if (preset.kind === 'group' && selectedGroupId) {
        updateGroup(scopeKey, selectedGroupId, {
          colorToken: st.colorToken,
          customColor: st.customColor,
        });
        showToast(`已套用分组框样式「${preset.name}」`);
        return;
      }
      const targets = selectedItems.filter((ref) => ref.kind === preset.kind);
      if (targets.length === 0) return;
      for (const ref of targets) {
        if (ref.kind === 'shape') {
          updateShape(scopeKey, ref.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
            ...(st.strokeWidth !== undefined ? { strokeWidth: st.strokeWidth } : {}),
            ...(st.filled !== undefined ? { filled: st.filled } : {}),
            ...(st.dashed !== undefined ? { dashed: st.dashed } : {}),
          });
        } else if (ref.kind === 'arrow') {
          updateArrow(scopeKey, ref.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
            ...(st.strokeWidth !== undefined ? { strokeWidth: st.strokeWidth } : {}),
            ...(st.dashed !== undefined ? { dashed: st.dashed } : {}),
            ...(st.arrowMode !== undefined ? { arrowMode: st.arrowMode } : {}),
            ...(st.routing !== undefined ? { routing: st.routing } : {}),
            ...(st.headSize !== undefined ? { headSize: st.headSize } : {}),
          });
        } else if (ref.kind === 'card') {
          updateCard(scopeKey, ref.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
          });
        } else if (ref.kind === 'text') {
          updateText(scopeKey, ref.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
            ...(st.fontSize !== undefined ? { fontSize: st.fontSize } : {}),
          });
        } else if (ref.kind === 'stroke') {
          updateStroke(scopeKey, ref.id, {
            colorToken: st.colorToken,
            customColor: st.customColor,
            ...(st.strokeWidth !== undefined ? { strokeWidth: st.strokeWidth } : {}),
          });
        }
      }
      showToast(
        targets.length > 1
          ? `已批量套用样式「${preset.name}」至 ${targets.length} 个元素`
          : `已套用样式「${preset.name}」`,
      );
    },
    [
      pushUndoSnapshot,
      selectedMindMapId,
      mindMapById,
      selectedGroupId,
      selectedItems,
      scopeKey,
      updateMindMapNode,
      updateGroup,
      updateShape,
      updateArrow,
      updateCard,
      updateText,
      updateStroke,
      showToast,
    ],
  );

  const filteredEntities = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    return entities.filter((e) => {
      if (entityCategoryFilter !== 'all') {
        const cat = resolveEntityCategory(codexMeta, e);
        if (cat.id !== entityCategoryFilter) return false;
      }
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.detailsMd.toLowerCase().includes(q)
      );
    });
  }, [entities, entitySearch, entityCategoryFilter, codexMeta]);

  const handleDragOver = (e: React.DragEvent) => {
    const hasBoardItem = e.dataTransfer.types.includes(
      'application/x-inkisle-board-item',
    );
    const hasFiles = e.dataTransfer.types.includes('Files');
    if (!hasBoardItem && !hasFiles) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const dropBoardItemAtScreenPos = useCallback(
    (
      payload: { refType?: string; refId?: string; title?: string },
      clientX: number,
      clientY: number,
    ) => {
      if (!payload?.refType || !payload.refId) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      const targetX =
        clientX >= 0
          ? clientX
          : rect
            ? rect.left + rect.width / 2
            : window.innerWidth / 2;
      const targetY =
        clientY >= 0
          ? clientY
          : rect
            ? rect.top + rect.height / 2
            : window.innerHeight / 2;
      const pt = screenToCanvas(targetX, targetY);

      if (payload.refType === 'entity') {
        const ent = entityMap.get(payload.refId);
        if (!ent) return;
        const cat = resolveEntityCategory(codexMeta, ent);
        const tk = mapCodexTokenToInspiration(cat.colorToken);
        const created = addCard(scopeKey, {
          x: Math.round(pt.x - 118),
          y: Math.round(pt.y - 68),
          linkedEntityId: ent.id,
          title: ent.name,
          role: ent.summary || cat.label,
          colorToken: tk,
        });
        setSelectedItems([{ kind: 'card', id: created.id }]);
        setInspectorAnchor(null);
        setTool('select');
        showToast(`已拖入并关联设定「${ent.name}」为灵感卡片`);
        return;
      }

      if (payload.refType === 'foreshadowing') {
        const fs = foreshadowings.find((f) => f.id === payload?.refId);
        if (!fs) return;
        const created = addCard(scopeKey, {
          x: Math.round(pt.x - 118),
          y: Math.round(pt.y - 68),
          title: fs.title,
          role: '伏笔灵感',
          content: fs.excerpt || fs.note || '',
          colorToken: 'fs',
        });
        setSelectedItems([{ kind: 'card', id: created.id }]);
        setInspectorAnchor(null);
        setTool('select');
        showToast(`已拖入伏笔「${fs.title}」为灵感卡片`);
      }
    },
    [
      addCard,
      codexMeta,
      entityMap,
      foreshadowings,
      scopeKey,
      screenToCanvas,
      showToast,
    ],
  );

  // 安卓平板触控：接收右侧抽屉拖入或一键加入的灵感卡片
  useEffect(() => {
    return subscribeTouchBoardDrop((detail) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (detail.clientX >= 0 && detail.clientY >= 0) {
        const inside =
          detail.clientX >= rect.left &&
          detail.clientX <= rect.right &&
          detail.clientY >= rect.top &&
          detail.clientY <= rect.bottom;
        if (!inside) return;
      }
      dropBoardItemAtScreenPos(detail, detail.clientX, detail.clientY);
    });
  }, [dropBoardItemAtScreenPos]);

  const handleDrop = (e: React.DragEvent) => {
    setIsDragOver(false);
    // 1. 支持直接拖入本地图片文件到白板
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files).filter((f) =>
        f.type.startsWith('image/'),
      );
      if (files.length > 0) {
        e.preventDefault();
        const pt = screenToCanvas(e.clientX, e.clientY);
        void handleInsertImageBlobs(files, pt);
        return;
      }
    }
    const raw = e.dataTransfer.getData('application/x-inkisle-board-item');
    if (!raw) return;
    e.preventDefault();
    let payload: { refType?: string; refId?: string; title?: string } | null = null;
    try {
      payload = JSON.parse(raw) as { refType?: string; refId?: string; title?: string };
    } catch {
      return;
    }
    if (!payload) return;
    dropBoardItemAtScreenPos(payload, e.clientX, e.clientY);
  };

  // 网格背景样式
  const gridBgStyle =
    gridMode === 'dots'
      ? {
          backgroundImage:
            'radial-gradient(var(--border-strong) 1.15px, transparent 1.15px)',
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }
      : gridMode === 'lines'
        ? {
            backgroundImage:
              'linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)',
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }
        : {};

  return (
    <main
      ref={canvasRef}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        e.preventDefault();
        if (selectedItems.length > 0) {
          setContextMenu({
            x: e.clientX,
            y: e.clientY,
            target: { kind: 'selection', id: 'selection' },
            label: '当前框选区域',
          });
        }
      }}
      className="relative flex flex-1 touch-none overflow-hidden select-none"
      style={{
        backgroundColor,
        outline: isDragOver ? '2px dashed var(--color-stage)' : 'none',
        outlineOffset: '-6px',
        cursor:
          tool === 'pan'
            ? 'grab'
            : tool === 'select'
              ? 'default'
              : tool === 'eraser'
                ? 'cell'
                : 'crosshair',
        ...gridBgStyle,
      }}
    >
      {/* 手机端清爽浏览条（< md：无遮挡缩放浏览，自由绘制请移步平板/电脑） */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute top-3 right-3 left-3 z-30 flex items-center justify-between gap-2 md:hidden"
      >
        <div
          className="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span
            className="font-serif-literary truncate font-semibold"
            style={{ color: 'var(--color-stage)' }}
          >
            {boardName}
          </span>
          <span
            className="shrink-0 text-[10.5px]"
            style={{ color: 'var(--text-muted)' }}
          >
            · 仅浏览
          </span>
        </div>
        <div
          className="pointer-events-auto inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, z * 0.85))}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            −
          </button>
          <span
            className="min-w-[34px] text-center text-[10.5px] tabular-nums"
            style={{ color: 'var(--text-secondary)' }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, z * 1.15))}
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            +
          </button>
          <button
            type="button"
            onClick={handleFitView}
            title="复位画布视角"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 顶部空间悬浮 HUD（自适应窗口大小，窄屏自动折行居中不重叠） */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute top-3 right-3 left-3 z-30 hidden flex-wrap items-start justify-center gap-2 md:flex xl:justify-between"
      >
        {/* 宽屏左侧平衡留白（仅 2xl 以上启用，避免中小窗口挤压） */}
        <div aria-hidden="true" className="hidden shrink-0 2xl:block 2xl:w-[152px]" />

        {/* 居中单行分组主工具坞 + 下方按需展开的上下文样式子栏 */}
        <div className="flex max-w-full flex-col items-center gap-2">
          <div
            className="pointer-events-auto relative z-40 flex max-w-full flex-wrap items-center justify-center gap-0.5 rounded-[18px] p-1.5 backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--bg-glass)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            {TOOLBAR_GROUPS.map((group, groupIdx) => (
              <div key={groupIdx} className="flex items-center gap-0.5">
                {groupIdx > 0 ? (
                  <span
                    aria-hidden="true"
                    className="mx-1 h-5 w-px shrink-0"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />
                ) : null}
                {group.map(({ id, label, shortcut, Icon }) => {
                  const active = tool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectTool(id)}
                      aria-label={shortcut ? `${label} (${shortcut})` : label}
                      className="group relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] transition-colors lg:h-9 lg:w-9"
                      style={{
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {active ? (
                        <motion.span
                          layoutId="insp-active-tool-pill"
                          transition={{
                            type: 'spring',
                            stiffness: 520,
                            damping: 36,
                          }}
                          className="absolute inset-0 rounded-[11px]"
                          style={{
                            backgroundColor: 'var(--text-primary)',
                            boxShadow: 'var(--shadow-sm)',
                          }}
                        />
                      ) : (
                        <span
                          className="absolute inset-0 rounded-[11px] opacity-0 transition-opacity group-hover:opacity-100"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        />
                      )}
                      <Icon
                        className="relative z-10 h-4 w-4"
                        strokeWidth={active ? 2.1 : 1.85}
                      />
                      {shortcut ? (
                        <span
                          className="pointer-events-none absolute right-1 bottom-0.5 z-10 text-[8px] leading-none font-semibold opacity-55 tabular-nums"
                          style={{
                            color: active
                              ? 'var(--bg-surface)'
                              : 'var(--text-muted)',
                          }}
                        >
                          {shortcut}
                        </span>
                      ) : null}
                      {/* 悬停悬浮提示胶囊 */}
                      <span
                        className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-md)',
                        }}
                      >
                        {label}
                        {shortcut ? ` · ${shortcut}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}

            {/* 灵感图章（快捷键 -） */}
            <div className="relative">
              {(() => {
                const active = tool === 'stamp';
                const activeStamp =
                  INSPIRATION_STAMP_PRESETS.find((s) => s.id === activeStampId) ??
                  INSPIRATION_STAMP_PRESETS[0]!;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (tool === 'stamp') {
                        setStampMenuOpen((v) => !v);
                      } else {
                        selectTool('stamp');
                      }
                    }}
                    aria-label="灵感图章 (-)"
                    className="group relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] transition-colors lg:h-9 lg:w-9"
                    style={{
                      color: active
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {active ? (
                      <motion.span
                        layoutId="insp-active-tool-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 520,
                          damping: 36,
                        }}
                        className="absolute inset-0 rounded-[11px]"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          boxShadow: 'var(--shadow-sm)',
                        }}
                      />
                    ) : (
                      <span
                        className="absolute inset-0 rounded-[11px] opacity-0 transition-opacity group-hover:opacity-100"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      />
                    )}
                    <Stamp
                      className="relative z-10 h-4 w-4"
                      strokeWidth={active ? 2.1 : 1.85}
                    />
                    <span
                      className="pointer-events-none absolute right-1 bottom-0.5 z-10 text-[8px] leading-none font-semibold opacity-55"
                      style={{
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-muted)',
                      }}
                    >
                      -
                    </span>
                    <span
                      className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                        boxShadow: 'var(--shadow-md)',
                      }}
                    >
                      图章 ({activeStamp.emoji} {activeStamp.label}) · -
                    </span>
                  </button>
                );
              })()}

              <AnimatePresence>
                {stampMenuOpen ? (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    className="absolute top-[calc(100%+10px)] right-0 z-50 grid w-[236px] grid-cols-2 gap-1.5 rounded-[16px] p-2.5 backdrop-blur-xl"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      boxShadow: 'var(--shadow-lg)',
                    }}
                  >
                    {INSPIRATION_STAMP_PRESETS.map((st) => {
                      const active = activeStampId === st.id;
                      const col = INSPIRATION_COLORS[st.colorToken];
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setActiveStampId(st.id);
                            setTool('stamp');
                            setStyleDockOpen(true);
                            setStampMenuOpen(false);
                            showToast(`已选中图章「${st.emoji} ${st.label}」，点击画布盖章`);
                          }}
                          className="flex cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors"
                          style={{
                            backgroundColor: active ? col.bg : 'var(--bg-base)',
                            border: `1px solid ${active ? col.color : 'var(--border-subtle)'}`,
                            color: active ? col.color : 'var(--text-primary)',
                          }}
                        >
                          <span>{st.emoji}</span>
                          <span className="truncate">{st.label}</span>
                        </button>
                      );
                    })}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {/* 插入本地图片（支持多选、拖拽及 Ctrl+V 粘贴截图） */}
            <button
              type="button"
              onClick={() => imageFileInputRef.current?.click()}
              aria-label="插入图片"
              className="group relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] transition-colors hover:bg-[var(--bg-subtle)] lg:h-9 lg:w-9"
              style={{
                color: 'var(--color-loc)',
              }}
            >
              <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              <span
                className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 -translate-x-1/2 rounded-md px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap opacity-0 shadow-sm transition-opacity duration-100 group-hover:opacity-100"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                }}
              >
                插入图片（也支持拖入 / Ctrl+V）
              </span>
            </button>
            <input
              ref={imageFileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (files.length > 0) {
                  void handleInsertImageBlobs(files);
                }
              }}
              className="hidden"
            />

            {/* Markdown 转思维导图快捷入口（纯图标 + 悬停文字提示） */}
            <button
              type="button"
              onClick={() => setMindMapImportOpen(true)}
              aria-label="Markdown 转思维导图"
              className="group relative inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[11px] transition-colors hover:bg-[var(--bg-subtle)] lg:h-9 lg:w-9"
              style={{
                color: 'var(--color-lore)',
              }}
            >
              <FileCode2 className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              <span
                className="pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 -translate-x-1/2 rounded-md px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap opacity-0 shadow-sm transition-opacity duration-100 group-hover:opacity-100"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                }}
              >
                Markdown 转思维导图
              </span>
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-px shrink-0"
              style={{ backgroundColor: 'var(--border-subtle)' }}
            />

            {/* 右端样式胶囊开关（实时显示当前笔色与线宽，点击展开/收起样式子栏） */}
            <button
              type="button"
              onClick={() => setStyleDockOpen((v) => !v)}
              title={styleDockOpen ? '收起画笔与图形样式栏' : '展开画笔与图形样式栏'}
              className="group relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] px-2 transition-colors lg:h-9 lg:px-2.5"
              style={{
                backgroundColor: styleDockOpen
                  ? 'var(--bg-subtle)'
                  : 'transparent',
                color: 'var(--text-secondary)',
              }}
            >
              <span
                className="h-3.5 w-3.5 rounded-full"
                style={{
                  backgroundColor:
                    swatchColors[colorToken] ||
                    INSPIRATION_COLORS[colorToken].color,
                  boxShadow:
                    '0 0 0 1.5px var(--bg-surface), 0 0 0 2.5px var(--border-strong)',
                }}
              />
              <span
                className="hidden w-3.5 rounded-full lg:inline-block"
                style={{
                  height: `${Math.max(1.5, Math.min(6, strokeWidth))}px`,
                  backgroundColor: 'var(--text-primary)',
                }}
              />
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-150 ${
                  styleDockOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {/* 上下文浮动样式子栏（画笔/图形/卡片/文字/图章时自动展开，选择/平移时自动收起，不遮挡画布） */}
          <AnimatePresence>
            {styleDockOpen ? (
              <motion.div
                key="insp-style-subdock"
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="pointer-events-auto relative z-10 flex flex-wrap items-center justify-center gap-1.5 rounded-[14px] px-2.5 py-1.5 backdrop-blur-xl"
                style={{
                  backgroundColor: 'var(--bg-glass)',
                  border: '1px solid var(--border-subtle)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                {/* 6 色莫兰迪色板 + 触屏友好自定义色按钮 */}
                <div className="flex items-center gap-1.5 px-0.5">
                  {COLOR_KEYS.map((tk) => {
                    const active = colorToken === tk;
                    const dotColor =
                      swatchColors[tk] || INSPIRATION_COLORS[tk].color;
                    const isCustom = Boolean(swatchColors[tk]);
                    return (
                      <button
                        key={tk}
                        type="button"
                        onClick={() => setColorToken(tk)}
                        onContextMenu={(e) => openSwatchCustomizer(e, tk)}
                        title={`${INSPIRATION_COLORS[tk].label}${isCustom ? '（已自定义）' : ''} · 右键自定义颜色 · Shift+右键恢复默认`}
                        className="h-5 w-5 cursor-pointer rounded-full transition-transform hover:scale-110"
                        style={{
                          backgroundColor: dotColor,
                          transform: active ? 'scale(1.18)' : 'scale(1)',
                          boxShadow: active
                            ? '0 0 0 2px var(--bg-surface), 0 0 0 3.5px var(--text-primary)'
                            : 'none',
                        }}
                      />
                    );
                  })}
                  <button
                    type="button"
                    onClick={(e) => openSwatchCustomizer(e, colorToken)}
                    title="自定义当前色点颜色（触屏平板友好）"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Palette className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* 3 档线宽（画笔/图形/箭头或手动打开时显示；再次点击已选中档位或右键可精调像素） */}
                {tool !== 'card' && tool !== 'text' && tool !== 'stamp' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-px"
                      style={{ backgroundColor: 'var(--border-subtle)' }}
                    />
                    <div
                      className="flex items-center gap-0.5 rounded-[9px] p-0.5"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      {([0, 1, 2] as const).map((slot) => {
                        const active = activeWidthSlot === slot;
                        const px = widthPresets[slot];
                        const barH = Math.max(1.5, Math.min(7, px));
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={(e) => {
                              if (active) {
                                const r = e.currentTarget.getBoundingClientRect();
                                setEditingWidthPopover({
                                  slot,
                                  x: Math.round(r.left + r.width / 2),
                                  y: Math.round(r.bottom),
                                });
                              } else {
                                setActiveWidthSlot(slot);
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveWidthSlot(slot);
                              setEditingWidthPopover({
                                slot,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            title={`${WIDTH_SLOT_LABELS[slot]}线 (${px}px) · 再次点击或右键可精调粗细`}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[7px] transition-colors"
                            style={{
                              backgroundColor: active
                                ? 'var(--text-primary)'
                                : 'transparent',
                            }}
                          >
                            <span
                              className="w-3.5 rounded-full"
                              style={{
                                height: `${barH}px`,
                                backgroundColor: active
                                  ? 'var(--bg-surface)'
                                  : 'var(--text-secondary)',
                              }}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}

                {/* 线条虚实（图形/箭头或手动打开时显示，采用清晰 SVG 线条图标） */}
                {tool === 'rect' ||
                tool === 'ellipse' ||
                tool === 'diamond' ||
                tool === 'arrow' ||
                tool === 'select' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-px"
                      style={{ backgroundColor: 'var(--border-subtle)' }}
                    />
                    <div
                      className="flex items-center gap-0.5 rounded-[9px] p-0.5"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setDashedMode(false)}
                        title="实线描边"
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: !dashedMode
                            ? 'var(--bg-surface)'
                            : 'transparent',
                          color: !dashedMode
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                          boxShadow: !dashedMode ? 'var(--shadow-sm)' : 'none',
                        }}
                      >
                        <svg width="14" height="6" viewBox="0 0 14 6" aria-hidden="true">
                          <line
                            x1="1"
                            y1="3"
                            x2="13"
                            y2="3"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>实线</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDashedMode(true)}
                        title="虚线描边"
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: dashedMode
                            ? 'var(--bg-surface)'
                            : 'transparent',
                          color: dashedMode
                            ? 'var(--color-fs)'
                            : 'var(--text-muted)',
                          boxShadow: dashedMode ? 'var(--shadow-sm)' : 'none',
                        }}
                      >
                        <svg width="14" height="6" viewBox="0 0 14 6" aria-hidden="true">
                          <line
                            x1="1"
                            y1="3"
                            x2="13"
                            y2="3"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeDasharray="3 2.5"
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>虚线</span>
                      </button>
                    </div>
                  </>
                ) : null}

                {/* 箭头形态（直线/曲线/折线）与箭头头部大小（箭头工具激活时展示） */}
                {tool === 'arrow' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-px"
                      style={{ backgroundColor: 'var(--border-subtle)' }}
                    />
                    <div
                      className="flex items-center gap-0.5 rounded-[9px] p-0.5"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      {ARROW_ROUTING_OPTIONS.map((rt) => {
                        const active = arrowRoutingMode === rt.id;
                        return (
                          <button
                            key={rt.id}
                            type="button"
                            onClick={() => setArrowRoutingMode(rt.id)}
                            className="cursor-pointer rounded-[7px] px-2 py-1 text-[11px] font-medium transition-colors"
                            style={{
                              backgroundColor: active
                                ? 'var(--bg-surface)'
                                : 'transparent',
                              color: active
                                ? 'var(--text-primary)'
                                : 'var(--text-muted)',
                              boxShadow: active ? 'var(--shadow-sm)' : 'none',
                            }}
                          >
                            {rt.label}
                          </button>
                        );
                      })}
                    </div>
                    <div
                      className="flex items-center gap-1 rounded-[9px] px-2 py-1"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                      title="箭头头部大小"
                    >
                      <span
                        className="text-[10.5px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        箭头
                      </span>
                      {ARROW_HEAD_SIZE_PRESETS.map((preset) => {
                        const active = Math.abs(arrowHeadSize - preset.size) <= 2;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setArrowHeadSize(preset.size)}
                            className="cursor-pointer rounded-[6px] px-1.5 py-0.5 text-[10.5px] font-medium"
                            style={{
                              backgroundColor: active
                                ? 'var(--text-primary)'
                                : 'transparent',
                              color: active
                                ? 'var(--bg-surface)'
                                : 'var(--text-secondary)',
                            }}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : null}

                {/* 图形填充模式（方框/圆形/菱形或手动打开时显示） */}
                {tool === 'rect' ||
                tool === 'ellipse' ||
                tool === 'diamond' ||
                tool === 'select' ? (
                  <div
                    className="flex items-center gap-0.5 rounded-[9px] p-0.5"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setFilledShape(true)}
                      title="图形浅色填充"
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: filledShape
                          ? 'var(--bg-surface)'
                          : 'transparent',
                        color: filledShape
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                        boxShadow: filledShape ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                        <rect
                          x="1.5"
                          y="1.5"
                          width="9"
                          height="9"
                          rx="2.5"
                          fill="currentColor"
                          fillOpacity="0.24"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                      </svg>
                      <span>浅填</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilledShape(false)}
                      title="图形仅描边镂空"
                      className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: !filledShape
                          ? 'var(--bg-surface)'
                          : 'transparent',
                        color: !filledShape
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                        boxShadow: !filledShape ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                        <rect
                          x="1.5"
                          y="1.5"
                          width="9"
                          height="9"
                          rx="2.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.4"
                        />
                      </svg>
                      <span>镂空</span>
                    </button>
                  </div>
                ) : null}

                {/* 图章工具激活时显示当前印章快捷切换 */}
                {tool === 'stamp' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-px"
                      style={{ backgroundColor: 'var(--border-subtle)' }}
                    />
                    {(() => {
                      const activeStamp =
                        INSPIRATION_STAMP_PRESETS.find(
                          (s) => s.id === activeStampId,
                        ) ?? INSPIRATION_STAMP_PRESETS[0]!;
                      return (
                        <button
                          type="button"
                          onClick={() => setStampMenuOpen((v) => !v)}
                          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 text-[11.5px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <span>{activeStamp.emoji}</span>
                          <span>{activeStamp.label}</span>
                          <ChevronDown className="h-3 w-3 opacity-60" />
                        </button>
                      );
                    })()}
                  </>
                ) : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* 右上角画布辅助胶囊：撤销/重做 + 导出 + 样式库 + 选中弹样式 + 触控笔 + 新建灵感卡 */}
        <div
          className="pointer-events-auto relative flex shrink-0 items-center gap-1 rounded-[16px] p-1.5 backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (undoBoard(scopeKey)) {
                setSelectedItems([]);
                setSelectedMindMapId(null);
                showToast('已撤销上一步画布操作');
              }
            }}
            title="撤销 (Ctrl+Z)"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] lg:h-9 lg:w-9"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (redoBoard(scopeKey)) {
                setSelectedItems([]);
                setSelectedMindMapId(null);
                showToast('已重做画布操作');
              }
            }}
            title="重做 (Ctrl+Y)"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] transition-colors hover:bg-[var(--bg-subtle)] lg:h-9 lg:w-9"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={exporting}
              onClick={() => setExportMenuOpen((v) => !v)}
              title="导出白板为高清 PNG 图片或矢量 SVG"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] px-2 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50 lg:h-9 lg:px-2.5"
              style={{
                backgroundColor: exportMenuOpen
                  ? 'var(--bg-subtle)'
                  : 'transparent',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden 2xl:inline">
                {exporting ? '导出中…' : '导出'}
              </span>
            </button>

            <AnimatePresence>
              {exportMenuOpen ? (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute top-[calc(100%+8px)] right-0 z-50 flex w-[188px] flex-col gap-0.5 rounded-[14px] p-1.5 backdrop-blur-xl"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-lg)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void handleExportPng(false)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span>导出高清 PNG</span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      含底色
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPng(true)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span>导出透明 PNG</span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      无背景
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportSvg()}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span>导出矢量 SVG</span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      可缩放
                    </span>
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={() => setStyleLibraryOpen((v) => !v)}
            title="打开/收起白板样式库（选中元素自动匹配同类已存样式并一键套用）"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] px-2 text-[11.5px] font-medium transition-colors lg:h-9 lg:px-2.5"
            style={{
              backgroundColor: styleLibraryOpen
                ? 'var(--color-stage-bg)'
                : 'transparent',
              color: styleLibraryOpen
                ? 'var(--color-stage)'
                : 'var(--text-secondary)',
              border: styleLibraryOpen
                ? '1px solid var(--color-stage)'
                : '1px solid transparent',
            }}
          >
            <SwatchBook className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">样式库</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !autoOpenInspector;
              toggleAutoOpenInspector(next);
              showToast(
                next
                  ? '已开启「选中即弹样式」：点击选中元素将在鼠标旁自动展开样式编辑'
                  : '已关闭选中自动弹窗（点击底部「样式编辑」或右键按需打开）',
              );
            }}
            title={
              autoOpenInspector
                ? '选中弹样式已开启：点击单个元素自动在鼠标旁展开样式栏'
                : '开启后：点击选中单个元素自动在鼠标旁展开样式编辑框'
            }
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] px-2 text-[11.5px] font-medium transition-colors lg:h-9 lg:px-2.5"
            style={{
              backgroundColor: autoOpenInspector
                ? 'var(--color-char-bg)'
                : 'transparent',
              color: autoOpenInspector
                ? 'var(--color-char)'
                : 'var(--text-secondary)',
              border: autoOpenInspector
                ? '1px solid var(--color-char)'
                : '1px solid transparent',
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: autoOpenInspector
                  ? 'var(--color-char)'
                  : 'var(--border-strong)',
              }}
            />
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">
              {autoOpenInspector ? '自动样式窗' : '手动样式'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !stylusMode;
              toggleStylusMode(next);
              showToast(
                next
                  ? '已开启「触控笔优化」：笔绘 + 手指防误触平移 + 压感高频采样'
                  : '已关闭触控笔防误触模式（手指与笔均可绘制）',
              );
            }}
            title={
              stylusMode
                ? '触控笔优化已开启：笔绘/笔尾擦除，手指自动平移防误触'
                : '开启触控笔优化（平板手写笔防掌压误触 + 压感笔触）'
            }
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[11px] px-2 text-[11.5px] font-medium transition-colors lg:h-9 lg:px-2.5"
            style={{
              backgroundColor: stylusMode
                ? 'var(--color-loc-bg)'
                : 'transparent',
              color: stylusMode ? 'var(--color-loc)' : 'var(--text-secondary)',
              border: stylusMode
                ? '1px solid var(--color-loc)'
                : '1px solid transparent',
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: stylusMode
                  ? 'var(--color-loc)'
                  : 'var(--border-strong)',
              }}
            />
            <PenTool className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">
              {stylusMode ? '笔绘防误触' : '触控笔'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleQuickCreateCard}
            title="在画布中心快速新建一张灵感卡片"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[11px] px-2.5 text-[11.5px] font-medium transition-opacity hover:opacity-90 lg:h-9"
            style={{
              backgroundColor: 'var(--color-stage-bg)',
              color: 'var(--color-stage)',
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">灵感卡</span>
          </button>
        </div>
      </div>

      {/* 无限画布世界层（整数像素 translate + 移除 willChange 位图缓存，杜绝文字缩放模糊） */}
      <div
        ref={worldLayerRef}
        className="pointer-events-none absolute inset-0 origin-top-left"
        style={{
          transform:
            Math.abs(zoom - 1) < 0.001
              ? `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px)`
              : `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px) scale(${zoom})`,
        }}
      >
        {/* 0. 归类分组框（未点击仅显示极简边框与标题；点击选中后出现高亮反馈与换色/解散控件） */}
        {(data.groups ?? []).map((grp) => {
          const col = resolveInspirationColor(grp.colorToken, grp.customColor);
          const isEditingTitle = editingGroupId === grp.id;
          const isSelectedGroup = selectedGroupId === grp.id;
          return (
            <div
              key={grp.id}
              data-icanvas-item="1"
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedGroupId(grp.id);
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'group', id: grp.id },
                  label: `分组框 · ${grp.title}`,
                });
              }}
              className="pointer-events-none absolute rounded-[20px]"
              style={{
                left: grp.x,
                top: grp.y,
                width: grp.width,
                height: grp.height,
                backgroundColor: col.bg,
                border: isSelectedGroup
                  ? `2px solid ${col.color}`
                  : `1.5px dashed ${col.color}`,
                boxShadow: isSelectedGroup
                  ? `0 0 0 3px color-mix(in srgb, ${col.color} 22%, transparent), var(--shadow-md)`
                  : 'none',
              }}
            >
              <div
                onPointerDown={(e) => {
                  if (tool !== 'select' || e.button === 2) return;
                  e.stopPropagation();
                  setSelectedGroupId(grp.id);
                  setSelectedItems([]);
                  setSelectedMindMapId(null);
                  setInspectorAnchor(null);
                  const insideRefs: CanvasObjRef[] = [];
                  const allRefs: CanvasObjRef[] = [
                    ...data.cards.map((c) => ({ kind: 'card' as const, id: c.id })),
                    ...data.shapes.map((s) => ({ kind: 'shape' as const, id: s.id })),
                    ...data.arrows.map((a) => ({ kind: 'arrow' as const, id: a.id })),
                    ...data.texts.map((t) => ({ kind: 'text' as const, id: t.id })),
                    ...data.stamps.map((s) => ({ kind: 'stamp' as const, id: s.id })),
                    ...data.strokes.map((s) => ({ kind: 'stroke' as const, id: s.id })),
                    ...(data.images ?? []).map((im) => ({ kind: 'image' as const, id: im.id })),
                    ...visibleMindMapNodes.map((mm) => ({ kind: 'mindmap' as const, id: mm.id })),
                  ];
                  for (const ref of allRefs) {
                    const b = getObjectBounds(ref);
                    if (!b) continue;
                    const cx = b.x + b.w / 2;
                    const cy = b.y + b.h / 2;
                    if (
                      cx >= grp.x &&
                      cx <= grp.x + grp.width &&
                      cy >= grp.y &&
                      cy <= grp.y + grp.height
                    ) {
                      insideRefs.push(ref);
                    }
                  }
                  dragStateRef.current = {
                    kind: 'group',
                    id: grp.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: grp.x,
                    origY: grp.y,
                    multiOrigins: snapshotMultiOrigins(insideRefs),
                  };
                }}
                className="pointer-events-auto flex cursor-move items-center justify-between gap-2 px-3.5 py-2"
              >
                {isEditingTitle ? (
                  <input
                    type="text"
                    autoFocus
                    value={grp.title}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateGroup(scopeKey, grp.id, { title: e.target.value })
                    }
                    onBlur={() => setEditingGroupId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        setEditingGroupId(null);
                      }
                    }}
                    className="font-serif-literary min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] font-semibold outline-none select-text"
                    style={{ color: col.color }}
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setSelectedGroupId(grp.id);
                      setEditingGroupId(grp.id);
                    }}
                    title="点击选中可换色，双击改名，拖动可整体移动框内所有元素"
                    className="font-serif-literary truncate text-[13px] font-semibold"
                    style={{ color: col.color }}
                  >
                    {grp.title}
                  </span>
                )}

                {isSelectedGroup ? (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    {COLOR_KEYS.map((tk) => {
                      const dotColor =
                        swatchColors[tk] || INSPIRATION_COLORS[tk].color;
                      const active =
                        grp.colorToken === tk &&
                        (grp.customColor ?? '') === (swatchColors[tk] ?? '');
                      return (
                        <button
                          key={tk}
                          type="button"
                          onClick={() =>
                            updateGroup(scopeKey, grp.id, {
                              colorToken: tk,
                              customColor: swatchColors[tk] || undefined,
                            })
                          }
                          onContextMenu={(e) =>
                            openSwatchCustomizer(e, tk, {
                              kind: 'group',
                              id: grp.id,
                            })
                          }
                          title={`${INSPIRATION_COLORS[tk].label} · 右键自定义此色`}
                          className="h-3.5 w-3.5 cursor-pointer rounded-full transition-transform hover:scale-125"
                          style={{
                            backgroundColor: dotColor,
                            opacity: active ? 1 : 0.65,
                            boxShadow: active
                              ? '0 0 0 1.5px var(--bg-surface), 0 0 0 3px var(--text-primary)'
                              : 'none',
                          }}
                        />
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        deleteGroup(scopeKey, grp.id);
                        setSelectedGroupId(null);
                        showToast(`已解散分组框「${grp.title}」（框内元素保留）`);
                      }}
                      title="解散分组框"
                      className="ml-1 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                      style={{ color: col.color }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {/* 矢量图层：图形、自由画笔、自由箭头、四向卡片独立连线 */}
        <svg
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width="1"
          height="1"
        >
          {/* 1. 矢量图形 */}
          {data.shapes.map((sh) => {
            const col = resolveInspirationColor(sh.colorToken, sh.customColor);
            const isSel = selectedKeySet.has(`shape:${sh.id}`);
            const sw = sh.strokeWidth ?? 2;
            return (
              <g
                key={sh.id}
                data-icanvas-item="1"
                className="pointer-events-auto cursor-move"
                onPointerDown={(e) =>
                  handleObjectPointerDown(e, { kind: 'shape', id: sh.id })
                }
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingShapeId(sh.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: 'shape', id: sh.id },
                    label:
                      sh.kind === 'rect'
                        ? '矩形图形'
                        : sh.kind === 'ellipse'
                          ? '圆形图形'
                          : '菱形图形',
                  });
                }}
              >
                {sh.kind === 'rect' ? (
                  <rect
                    x={sh.x}
                    y={sh.y}
                    width={sh.width}
                    height={sh.height}
                    rx={14}
                    fill={sh.filled ? col.bg : 'transparent'}
                    stroke={col.color}
                    strokeWidth={isSel ? sw + 1 : sw}
                    strokeDasharray={sh.dashed ? '6 4' : undefined}
                  />
                ) : sh.kind === 'ellipse' ? (
                  <ellipse
                    cx={sh.x + sh.width / 2}
                    cy={sh.y + sh.height / 2}
                    rx={sh.width / 2}
                    ry={sh.height / 2}
                    fill={sh.filled ? col.bg : 'transparent'}
                    stroke={col.color}
                    strokeWidth={isSel ? sw + 1 : sw}
                    strokeDasharray={sh.dashed ? '6 4' : undefined}
                  />
                ) : (
                  <polygon
                    points={`${sh.x + sh.width / 2},${sh.y} ${sh.x + sh.width},${sh.y + sh.height / 2} ${sh.x + sh.width / 2},${sh.y + sh.height} ${sh.x},${sh.y + sh.height / 2}`}
                    fill={sh.filled ? col.bg : 'transparent'}
                    stroke={col.color}
                    strokeWidth={isSel ? sw + 1 : sw}
                    strokeDasharray={sh.dashed ? '6 4' : undefined}
                  />
                )}
                {isSel ? (
                  <g className="pointer-events-none">
                    <rect
                      x={sh.x - 5}
                      y={sh.y - 5}
                      width={sh.width + 10}
                      height={sh.height + 10}
                      rx={12}
                      fill="none"
                      stroke="var(--color-stage)"
                      strokeWidth={1.6}
                      strokeDasharray="5 3.5"
                    />
                    <circle
                      cx={sh.x - 5}
                      cy={sh.y - 5}
                      r={3.5}
                      fill="var(--bg-surface)"
                      stroke="var(--color-stage)"
                      strokeWidth={1.8}
                    />
                    <circle
                      cx={sh.x + sh.width + 5}
                      cy={sh.y - 5}
                      r={3.5}
                      fill="var(--bg-surface)"
                      stroke="var(--color-stage)"
                      strokeWidth={1.8}
                    />
                    <circle
                      cx={sh.x - 5}
                      cy={sh.y + sh.height + 5}
                      r={3.5}
                      fill="var(--bg-surface)"
                      stroke="var(--color-stage)"
                      strokeWidth={1.8}
                    />
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* 2. 自由画笔路径 */}
          {data.strokes.map((st) => {
            const col = resolveInspirationColor(st.colorToken, st.customColor);
            const isSel = selectedKeySet.has(`stroke:${st.id}`);
            return (
              <g
                key={st.id}
                data-icanvas-item="1"
                className="pointer-events-auto cursor-pointer"
                onPointerDown={(e) =>
                  handleObjectPointerDown(e, { kind: 'stroke', id: st.id })
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: 'stroke', id: st.id },
                    label: '手绘画笔路径',
                  });
                }}
              >
                <path
                  d={buildSmoothPath(st.points)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={Math.max(12, st.strokeWidth + 8)}
                />
                {isSel ? (
                  <path
                    d={buildSmoothPath(st.points)}
                    fill="none"
                    stroke="var(--color-stage)"
                    strokeWidth={st.strokeWidth + 8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.28}
                  />
                ) : null}
                <path
                  d={buildSmoothPath(st.points)}
                  fill="none"
                  stroke={col.color}
                  strokeWidth={isSel ? st.strokeWidth + 1.5 : st.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {/* 3. 自由箭头（支持直线 / 曲线 / 折线三形态 + 要素磁吸绑定 + 清晰选中光晕 + 独立箭头大小） */}
          {data.arrows.map((ar) => {
            const col = resolveInspirationColor(ar.colorToken, ar.customColor);
            const isSel = selectedKeySet.has(`arrow:${ar.id}`);
            const sw = ar.strokeWidth ?? 2;
            const visualSw = isSel ? sw + 0.8 : sw;
            const headSize =
              ar.headSize ?? Math.max(12, visualSw * 3.1 + 7);
            const routing: ArrowRoutingMode = ar.routing ?? 'straight';
            const liveStart = resolveArrowBinding(ar.startBinding);
            const liveEnd = resolveArrowBinding(ar.endBinding);
            const ax1 = liveStart ? liveStart.x : ar.x1;
            const ay1 = liveStart ? liveStart.y : ar.y1;
            const ax2 = liveEnd ? liveEnd.x : ar.x2;
            const ay2 = liveEnd ? liveEnd.y : ar.y2;
            const geom = buildRoutedArrowGeometry(
              ax1,
              ay1,
              ax2,
              ay2,
              routing,
              headSize,
              ar.arrowMode,
              ar.curveOffset,
            );
            return (
              <g
                key={ar.id}
                data-icanvas-item="1"
                className="pointer-events-auto cursor-move"
                onPointerDown={(e) =>
                  handleObjectPointerDown(e, { kind: 'arrow', id: ar.id })
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: 'arrow', id: ar.id },
                    label: '自由箭头',
                  });
                }}
              >
                <path
                  d={geom.hitPath}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                />
                {isSel ? (
                  <path
                    d={geom.hitPath}
                    fill="none"
                    stroke="var(--color-stage)"
                    strokeWidth={visualSw + 8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.26}
                  />
                ) : null}
                <path
                  d={geom.shaftPath}
                  fill="none"
                  stroke={col.color}
                  strokeWidth={visualSw}
                  strokeDasharray={ar.dashed ? '7 5' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {ar.arrowMode === 'end' || ar.arrowMode === 'both' ? (
                  <path
                    d={buildArrowHeadPath(
                      geom.endFromX,
                      geom.endFromY,
                      ax2,
                      ay2,
                      headSize,
                    )}
                    fill={col.color}
                    stroke={col.color}
                    strokeWidth={Math.min(1.2, visualSw * 0.3)}
                    strokeLinejoin="round"
                  />
                ) : null}
                {ar.arrowMode === 'start' || ar.arrowMode === 'both' ? (
                  <path
                    d={buildArrowHeadPath(
                      geom.startFromX,
                      geom.startFromY,
                      ax1,
                      ay1,
                      headSize,
                    )}
                    fill={col.color}
                    stroke={col.color}
                    strokeWidth={Math.min(1.2, visualSw * 0.3)}
                    strokeLinejoin="round"
                  />
                ) : null}
                {isSel ? (
                  <>
                    <circle
                      cx={ax1}
                      cy={ay1}
                      r={6.5}
                      fill={liveStart ? 'var(--color-stage)' : 'var(--bg-surface)'}
                      stroke={liveStart ? 'var(--bg-surface)' : 'var(--color-stage)'}
                      strokeWidth={2.2}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragStateRef.current = {
                          kind: 'arrow-start',
                          id: ar.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: ax1,
                          origY: ay1,
                        };
                      }}
                    />
                    <circle
                      cx={ax2}
                      cy={ay2}
                      r={6.5}
                      fill={liveEnd ? 'var(--color-stage)' : 'var(--bg-surface)'}
                      stroke={liveEnd ? 'var(--bg-surface)' : 'var(--color-stage)'}
                      strokeWidth={2.2}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragStateRef.current = {
                          kind: 'arrow-end',
                          id: ar.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: ax2,
                          origY: ay2,
                        };
                      }}
                    />
                    {routing === 'curved' || routing === 'elbow' ? (
                      <rect
                        x={geom.handleX - 5.5}
                        y={geom.handleY - 5.5}
                        width={11}
                        height={11}
                        rx={2}
                        transform={`rotate(45 ${geom.handleX} ${geom.handleY})`}
                        fill="var(--color-stage)"
                        stroke="var(--bg-surface)"
                        strokeWidth={1.8}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragStateRef.current = {
                            kind: 'arrow-bend',
                            id: ar.id,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: geom.handleX,
                            origY: geom.handleY,
                          };
                        }}
                      />
                    ) : null}
                  </>
                ) : null}
              </g>
            );
          })}

          {/* 4. 独立灵感卡片四向关系连线（绝不写入设定书双链！） */}
          {data.links.map((lk) => {
            const src = cardMap.get(lk.sourceCardId);
            const tgt = cardMap.get(lk.targetCardId);
            if (!src || !tgt) return null;
            const sSide = lk.sourceHandle ?? 'right';
            const tSide = lk.targetHandle ?? 'left';
            const sp = getCardAnchorPos(src, sSide);
            const tp = getCardAnchorPos(tgt, tSide);
            const bez = buildDirectionalBezier(
              sp.x,
              sp.y,
              sSide,
              tp.x,
              tp.y,
              tSide,
            );
            const sw = lk.strokeWidth ?? 2;
            const strokeColor = lk.customColor
              ? lk.customColor
              : lk.lineStyle === 'dashed'
                ? 'var(--color-fs)'
                : 'var(--border-strong)';
            return (
              <g
                key={lk.id}
                className="pointer-events-auto cursor-pointer"
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: 'link', id: lk.id },
                    label: lk.label ? `连线 · ${lk.label}` : '卡片关系连线',
                  });
                }}
              >
                <path
                  d={bez.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingLinkId(lk.id);
                  }}
                />
                <path
                  d={bez.path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={sw}
                  strokeDasharray={lk.lineStyle === 'dashed' ? '6 4' : undefined}
                />
                {lk.arrowMode === 'end' || lk.arrowMode === 'both' ? (
                  <path
                    d={buildArrowHeadPath(
                      bez.c2x,
                      bez.c2y,
                      tp.x,
                      tp.y,
                      Math.max(11, sw * 3 + 6),
                    )}
                    fill={strokeColor}
                    stroke={strokeColor}
                    strokeWidth={0.8}
                    strokeLinejoin="round"
                  />
                ) : null}
                {lk.arrowMode === 'start' || lk.arrowMode === 'both' ? (
                  <path
                    d={buildArrowHeadPath(
                      bez.c1x,
                      bez.c1y,
                      sp.x,
                      sp.y,
                      Math.max(11, sw * 3 + 6),
                    )}
                    fill={strokeColor}
                    stroke={strokeColor}
                    strokeWidth={0.8}
                    strokeLinejoin="round"
                  />
                ) : null}
              </g>
            );
          })}

          {/* 4b. 思维导图连线（支持有机曲线 / 规整折线双风格） */}
          {visibleMindMapNodes.map((node) => {
            if (!node.parentId) return null;
            const parent = mindMapById.get(node.parentId);
            if (!parent) return null;
            const rootNode = mindMapById.get(node.rootId);
            const dir = rootNode?.layoutDir ?? 'right';
            const branchLineStyle: MindMapBranchLineStyle =
              rootNode?.branchLineStyle ?? 'curve';
            const col = resolveInspirationColor(
              node.colorToken,
              node.customColor,
            );
            let d = '';
            if (dir === 'down') {
              const sx = parent.x + parent.width / 2;
              const sy = parent.y + parent.height;
              const tx = node.x + node.width / 2;
              const ty = node.y;
              const cy = (sy + ty) / 2;
              d =
                branchLineStyle === 'ortho'
                  ? `M ${sx} ${sy} L ${sx} ${cy} L ${tx} ${cy} L ${tx} ${ty}`
                  : `M ${sx} ${sy} C ${sx} ${cy}, ${tx} ${cy}, ${tx} ${ty}`;
            } else {
              const isLeft =
                node.x + node.width / 2 < parent.x + parent.width / 2;
              const sx = isLeft ? parent.x : parent.x + parent.width;
              const sy = parent.y + parent.height / 2;
              const tx = isLeft ? node.x + node.width : node.x;
              const ty = node.y + node.height / 2;
              if (branchLineStyle === 'ortho') {
                const midX = (sx + tx) / 2;
                d = `M ${sx} ${sy} L ${midX} ${sy} L ${midX} ${ty} L ${tx} ${ty}`;
              } else {
                const dx = Math.max(28, Math.abs(tx - sx) * 0.48);
                const c1x = isLeft ? sx - dx : sx + dx;
                const c2x = isLeft ? tx + dx : tx - dx;
                d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`;
              }
            }
            return (
              <path
                key={`mm-edge-${node.id}`}
                d={d}
                fill="none"
                stroke={col.color}
                strokeWidth={parent.parentId === null ? 2.4 : 1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.82}
              />
            );
          })}

          {/* 4c. 思维导图与多元素大括号总结（XMind 风格花括号实时自适应拉伸） */}
          {(data.braces ?? []).map((brace) => {
            const bb = computeBraceBounds(data, brace);
            if (!bb) return null;
            const col = resolveInspirationColor(
              brace.colorToken,
              brace.customColor,
            );
            const isSel = selectedBraceId === brace.id;
            const braceX = brace.side === 'right' ? bb.maxX + 10 : bb.minX - 10;
            const d = buildCurlyBraceSvgPath(
              braceX,
              bb.minY + 4,
              bb.maxY - 4,
              brace.side,
              18,
            );
            return (
              <g
                key={`brace-svg-${brace.id}`}
                className="pointer-events-auto cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedBraceId(brace.id);
                  setSelectedItems([]);
                  setSelectedMindMapId(null);
                  setSelectedGroupId(null);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedBraceId(brace.id);
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: 'brace', id: brace.id },
                    label: `大括号总结 · ${brace.label || '总结'}`,
                  });
                }}
              >
                <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                {isSel ? (
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--color-stage)"
                    strokeWidth={8}
                    strokeLinecap="round"
                    opacity={0.28}
                  />
                ) : null}
                <path
                  d={d}
                  fill="none"
                  stroke={col.color}
                  strokeWidth={isSel ? 2.8 : 2.2}
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* 5. 正在绘制中的草稿预览 */}
          {draftStroke.length > 1 ? (
            <path
              d={buildSmoothPath(draftStroke)}
              fill="none"
              stroke={activeColorStyle.color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {draftBox ? (
            tool === 'arrow' ? (
              (() => {
                const draftGeom = buildRoutedArrowGeometry(
                  draftBox.x1,
                  draftBox.y1,
                  draftBox.x2,
                  draftBox.y2,
                  arrowRoutingMode,
                  arrowHeadSize,
                  'end',
                );
                return (
                  <g>
                    <path
                      d={draftGeom.shaftPath}
                      fill="none"
                      stroke={activeColorStyle.color}
                      strokeWidth={strokeWidth}
                      strokeDasharray={dashedMode ? '7 5' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={buildArrowHeadPath(
                        draftGeom.endFromX,
                        draftGeom.endFromY,
                        draftBox.x2,
                        draftBox.y2,
                        arrowHeadSize,
                      )}
                      fill={activeColorStyle.color}
                      stroke={activeColorStyle.color}
                      strokeWidth={Math.min(1.2, strokeWidth * 0.3)}
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })()
            ) : tool === 'ellipse' ? (
              <ellipse
                cx={(draftBox.x1 + draftBox.x2) / 2}
                cy={(draftBox.y1 + draftBox.y2) / 2}
                rx={Math.abs(draftBox.x2 - draftBox.x1) / 2}
                ry={Math.abs(draftBox.y2 - draftBox.y1) / 2}
                fill={filledShape ? activeColorStyle.bg : 'transparent'}
                stroke={activeColorStyle.color}
                strokeWidth={strokeWidth}
                strokeDasharray="5 4"
              />
            ) : tool === 'diamond' ? (
              <polygon
                points={`${(draftBox.x1 + draftBox.x2) / 2},${Math.min(draftBox.y1, draftBox.y2)} ${Math.max(draftBox.x1, draftBox.x2)},${(draftBox.y1 + draftBox.y2) / 2} ${(draftBox.x1 + draftBox.x2) / 2},${Math.max(draftBox.y1, draftBox.y2)} ${Math.min(draftBox.x1, draftBox.x2)},${(draftBox.y1 + draftBox.y2) / 2}`}
                fill={filledShape ? activeColorStyle.bg : 'transparent'}
                stroke={activeColorStyle.color}
                strokeWidth={strokeWidth}
                strokeDasharray="5 4"
              />
            ) : (
              <rect
                x={Math.min(draftBox.x1, draftBox.x2)}
                y={Math.min(draftBox.y1, draftBox.y2)}
                width={Math.abs(draftBox.x2 - draftBox.x1)}
                height={Math.abs(draftBox.y2 - draftBox.y1)}
                rx={14}
                fill={filledShape ? activeColorStyle.bg : 'transparent'}
                stroke={activeColorStyle.color}
                strokeWidth={strokeWidth}
                strokeDasharray="5 4"
              />
            )
          ) : null}

          {connectingFrom ? (
            <line
              x1={connectingFrom.x}
              y1={connectingFrom.y}
              x2={connectingFrom.curX}
              y2={connectingFrom.curY}
              stroke="var(--color-stage)"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          ) : null}

          {selectionBox ? (
            <rect
              x={Math.min(selectionBox.x1, selectionBox.x2)}
              y={Math.min(selectionBox.y1, selectionBox.y2)}
              width={Math.abs(selectionBox.x2 - selectionBox.x1)}
              height={Math.abs(selectionBox.y2 - selectionBox.y1)}
              rx={8}
              fill="var(--color-char-bg)"
              stroke="var(--color-char)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
          ) : null}

          {/* 箭头磁吸锚点实时靶环提示 */}
          {snapPreview ? (
            <g className="pointer-events-none">
              <circle
                cx={snapPreview.x}
                cy={snapPreview.y}
                r={12}
                fill="var(--color-stage)"
                opacity={0.22}
              />
              <circle
                cx={snapPreview.x}
                cy={snapPreview.y}
                r={5.5}
                fill="var(--color-stage)"
                stroke="var(--bg-surface)"
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>

        {/* 导入图片层（支持等比/Shift自由缩放、双击图注、多选框选、箭头磁吸与复制粘贴） */}
        {(data.images ?? []).map((im) => {
          const isSel = selectedKeySet.has(`image:${im.id}`);
          const isEditCap = editingImageCaptionId === im.id;
          return (
            <div
              key={im.id}
              data-icanvas-item="1"
              onPointerDown={(e) =>
                handleObjectPointerDown(e, { kind: 'image', id: im.id }, isEditCap)
              }
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'image', id: im.id },
                  label: im.caption ? `图片 · ${im.caption}` : '画布图片',
                });
              }}
              className="group pointer-events-auto absolute cursor-move"
              style={{
                left: im.x,
                top: im.y,
                width: im.width,
                height: im.height,
                borderRadius: im.borderRadius ?? 12,
                border: isSel
                  ? '2px solid var(--color-stage)'
                  : '1px solid var(--border-subtle)',
                boxShadow: isSel
                  ? '0 0 0 3.5px color-mix(in srgb, var(--color-stage) 24%, transparent), var(--shadow-lg)'
                  : 'var(--shadow-sm)',
              }}
            >
              <img
                src={im.src}
                alt={im.caption || '画布图片'}
                draggable={false}
                className="h-full w-full object-fill select-none"
                style={{
                  borderRadius: Math.max(0, (im.borderRadius ?? 12) - 2),
                  opacity: im.opacity ?? 1,
                }}
              />
              {isEditCap ? (
                <input
                  type="text"
                  autoFocus
                  value={im.caption ?? ''}
                  placeholder="输入图片说明…"
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateImage(scopeKey, im.id, { caption: e.target.value })
                  }
                  onBlur={() => setEditingImageCaptionId(null)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingImageCaptionId(null);
                    }
                  }}
                  className="absolute -bottom-7 left-1/2 w-[92%] -translate-x-1/2 rounded-md px-2 py-0.5 text-center text-[11px] outline-none select-text"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              ) : im.caption ? (
                <span
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingImageCaptionId(im.id);
                  }}
                  className="absolute -bottom-6 left-1/2 max-w-full -translate-x-1/2 truncate rounded-full px-2 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-glass)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {im.caption}
                </span>
              ) : null}

              {isSel ? (
                <div
                  title="拖拽等比缩放图片（按住 Shift 可自由拉伸）"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragStateRef.current = {
                      kind: 'resize-image',
                      id: im.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: im.x,
                      origY: im.y,
                      origW: im.width,
                      origH: im.height,
                    };
                  }}
                  className="absolute -right-2.5 -bottom-2.5 z-30 flex h-6 w-6 cursor-nwse-resize items-center justify-center"
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '2px solid var(--color-stage)',
                    }}
                  />
                </div>
              ) : null}
            </div>
          );
        })}

        {/* 大括号总结文案与编辑浮层 */}
        {(data.braces ?? []).map((brace) => {
          const bb = computeBraceBounds(data, brace);
          if (!bb) return null;
          const col = resolveInspirationColor(
            brace.colorToken,
            brace.customColor,
          );
          const isSel = selectedBraceId === brace.id;
          const isEdit = editingBraceId === brace.id;
          const braceX = brace.side === 'right' ? bb.maxX + 10 : bb.minX - 10;
          const anchorX = brace.side === 'right' ? braceX + 24 : braceX - 24;
          const midY = (bb.minY + bb.maxY) / 2;
          return (
            <div
              key={`brace-lbl-${brace.id}`}
              data-icanvas-item="1"
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedBraceId(brace.id);
                setSelectedItems([]);
                setSelectedMindMapId(null);
                setSelectedGroupId(null);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelectedBraceId(brace.id);
                setEditingBraceId(brace.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setSelectedBraceId(brace.id);
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'brace', id: brace.id },
                  label: `大括号总结 · ${brace.label || '总结'}`,
                });
              }}
              className="pointer-events-auto absolute flex -translate-y-1/2 items-center rounded-[10px] px-2.5 py-1"
              style={{
                left: anchorX,
                top: midY,
                transform:
                  brace.side === 'right'
                    ? 'translateY(-50%)'
                    : 'translate(-100%, -50%)',
                backgroundColor: isSel ? col.bg : 'var(--bg-surface)',
                border: isSel
                  ? '1.5px solid var(--color-stage)'
                  : `1px solid ${col.color}`,
                boxShadow: isSel
                  ? '0 0 0 3px color-mix(in srgb, var(--color-stage) 22%, transparent), var(--shadow-md)'
                  : 'var(--shadow-sm)',
              }}
            >
              {isSel && !isEdit ? (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute -top-9 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] whitespace-nowrap backdrop-blur-xl"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-md)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      updateBrace(scopeKey, brace.id, {
                        side: brace.side === 'right' ? 'left' : 'right',
                      })
                    }
                    className="cursor-pointer rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-subtle)]"
                  >
                    {brace.side === 'right' ? '切至左侧' : '切至右侧'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorPopoverCtx({
                        mode: 'brace',
                        braceId: brace.id,
                        x: e.clientX,
                        y: e.clientY + 12,
                      });
                    }}
                    title="修改大括号颜色"
                    className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full"
                    style={{
                      backgroundColor: col.color,
                      border: '1px solid var(--border-strong)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      pushUndoSnapshot(scopeKey);
                      deleteBrace(scopeKey, brace.id);
                      setSelectedBraceId(null);
                    }}
                    title="删除大括号总结"
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--danger-bg)]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ) : null}

              {isEdit ? (
                <input
                  type="text"
                  autoFocus
                  value={brace.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateBrace(scopeKey, brace.id, { label: e.target.value })
                  }
                  onBlur={() => setEditingBraceId(null)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingBraceId(null);
                    }
                  }}
                  placeholder="输入概括总结…"
                  className="font-serif-literary min-w-[84px] border-0 bg-transparent p-0 text-[13px] font-semibold outline-none select-text"
                  style={{ color: col.color }}
                />
              ) : (
                <span
                  className="font-serif-literary cursor-pointer text-[13px] font-semibold whitespace-nowrap"
                  style={{ color: col.color }}
                >
                  {brace.label || '概括总结'}
                </span>
              )}
            </div>
          );
        })}

        {/* 图形中心文字标签 & 选中态缩放手柄 */}
        {data.shapes.map((sh) => {
          const col = resolveInspirationColor(sh.colorToken, sh.customColor);
          const isSel = selectedKeySet.has(`shape:${sh.id}`);
          const isEditLbl = editingShapeId === sh.id;
          if (!isSel && !sh.label && !isEditLbl) return null;
          return (
            <div
              key={`sh-overlay-${sh.id}`}
              data-icanvas-item="1"
              className="pointer-events-none absolute flex items-center justify-center"
              style={{
                left: sh.x,
                top: sh.y,
                width: sh.width,
                height: sh.height,
              }}
            >
              {isEditLbl ? (
                <input
                  type="text"
                  autoFocus
                  value={sh.label ?? ''}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateShape(scopeKey, sh.id, { label: e.target.value })
                  }
                  onBlur={() => setEditingShapeId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingShapeId(null);
                    }
                  }}
                  placeholder="图形文字…"
                  className="pointer-events-auto font-serif-literary w-[85%] border-0 bg-transparent text-center text-[13px] font-medium outline-none select-text"
                  style={{ color: col.color }}
                />
              ) : sh.label ? (
                <span
                  className="font-serif-literary px-2 text-center text-[13px] font-medium"
                  style={{ color: col.color }}
                >
                  {sh.label}
                </span>
              ) : null}

              {isSel ? (
                <div
                  title="拖拽调整图形尺寸"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragStateRef.current = {
                      kind: 'resize-shape',
                      id: sh.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: sh.x,
                      origY: sh.y,
                      origW: sh.width,
                      origH: sh.height,
                    };
                  }}
                  className="pointer-events-auto absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: `2px solid ${col.color}`,
                  }}
                />
              ) : null}
            </div>
          );
        })}

        {/* 独立卡片连线文字标签按钮 */}
        {data.links.map((lk) => {
          const src = cardMap.get(lk.sourceCardId);
          const tgt = cardMap.get(lk.targetCardId);
          if (!src || !tgt) return null;
          const sSide = lk.sourceHandle ?? 'right';
          const tSide = lk.targetHandle ?? 'left';
          const sp = getCardAnchorPos(src, sSide);
          const tp = getCardAnchorPos(tgt, tSide);
          const bez = buildDirectionalBezier(sp.x, sp.y, sSide, tp.x, tp.y, tSide);
          return (
            <button
              key={`lbl-${lk.id}`}
              type="button"
              data-icanvas-item="1"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setEditingLinkId(lk.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'link', id: lk.id },
                  label: lk.label || '灵感连线',
                });
              }}
              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-transform hover:scale-105"
              style={{
                left: bez.midX,
                top: bez.midY,
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                color: lk.label ? 'var(--text-secondary)' : 'var(--text-muted)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {lk.label || '关联'}
            </button>
          );
        })}

        {/* 思维导图节点层（修复下边框缺失 + 支持框选/Ctrl多选 + 批量样式/大括号总结 + Tab/Enter/方向键/Alt+↑↓ 排序） */}
        {visibleMindMapNodes.map((node) => {
          const isRoot = node.parentId === null;
          const isMultiSel = selectedKeySet.has(`mindmap:${node.id}`);
          const isSingleMmSel =
            selectedMindMapId === node.id && selectedItems.length <= 1;
          const isSel = isSingleMmSel || isMultiSel;
          const isEdit = editingMindMapId === node.id;
          const isEditingNote = editingMindMapNoteId === node.id;
          const col = resolveInspirationColor(
            node.colorToken,
            node.customColor,
          );
          const descCount = mindMapDescendantCounts.get(node.id) ?? 0;
          const rootNode = mindMapById.get(node.rootId);
          const curDir: MindMapLayoutDir = rootNode?.layoutDir ?? 'right';
          const curBranchStyle: MindMapBranchLineStyle =
            rootNode?.branchLineStyle ?? 'curve';
          const curNodeStyle: MindMapNodeStyle = node.nodeStyle ?? 'card';
          const nodeFontSize = node.fontSize ?? (isRoot ? 15 : 13);
          const resolvedTextColor =
            node.textColor ||
            (isRoot && curNodeStyle !== 'underline'
              ? 'var(--bg-surface)'
              : 'var(--text-primary)');
          const nodeBg =
            curNodeStyle === 'underline'
              ? 'transparent'
              : curNodeStyle === 'filled'
                ? isRoot
                  ? col.color
                  : col.bg
                : isRoot
                  ? 'var(--text-primary)'
                  : 'var(--bg-surface)';
          const solidBorderColor = isSel
            ? 'var(--color-stage)'
            : isRoot
              ? curNodeStyle === 'filled'
                ? col.color
                : 'var(--text-primary)'
              : col.color;
          const nodeBorderStyle: React.CSSProperties =
            curNodeStyle === 'underline'
              ? {
                  borderTop: isSel ? '1.5px dashed var(--color-stage)' : 'none',
                  borderLeft: isSel ? '1.5px dashed var(--color-stage)' : 'none',
                  borderRight: isSel ? '1.5px dashed var(--color-stage)' : 'none',
                  borderBottom: `2.5px solid ${isSel ? 'var(--color-stage)' : col.color}`,
                }
              : {
                  border: `${isSel ? 2 : 1.5}px solid ${solidBorderColor}`,
                };

          return (
            <div
              key={node.id}
              data-icanvas-item="1"
              onPointerDown={(e) => {
                if (e.button !== 0 || isEdit || isEditingNote) return;
                e.stopPropagation();
                setContextMenu(null);
                setSelectedGroupId(null);
                setSelectedBraceId(null);
                setInspectorAnchor(null);

                // Ctrl/Cmd + 点击：将导图节点加入/移出统一多选集（支持跨分支挑选与批量样式/总结）
                if (e.ctrlKey || e.metaKey) {
                  const ref: CanvasObjRef = { kind: 'mindmap', id: node.id };
                  const k = objKey(ref);
                  setSelectedItems((prev) => {
                    const base =
                      selectedMindMapId &&
                      !prev.some((x) => objKey(x) === `mindmap:${selectedMindMapId}`)
                        ? [
                            ...prev,
                            { kind: 'mindmap' as const, id: selectedMindMapId },
                          ]
                        : prev;
                    return base.some((x) => objKey(x) === k)
                      ? base.filter((x) => objKey(x) !== k)
                      : [...base, ref];
                  });
                  setSelectedMindMapId(null);
                  return;
                }

                // 若当前已处于多选且该导图节点在多选集合内：一起拖动整个多选集合
                if (selectedItems.length > 1 && isMultiSel) {
                  dragStateRef.current = {
                    kind: 'multi',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: 0,
                    origY: 0,
                    multiOrigins: snapshotMultiOrigins(selectedItems),
                  };
                  return;
                }

                setSelectedMindMapId(node.id);
                setSelectedItems([{ kind: 'mindmap', id: node.id }]);
                const targetIds = new Set<string>([node.id]);
                if (!e.altKey) {
                  let added = true;
                  while (added) {
                    added = false;
                    for (const item of mindMapNodes) {
                      if (
                        item.parentId &&
                        targetIds.has(item.parentId) &&
                        !targetIds.has(item.id)
                      ) {
                        targetIds.add(item.id);
                        added = true;
                      }
                    }
                  }
                }
                const mindMapOrigins = mindMapNodes
                  .filter((item) => targetIds.has(item.id))
                  .map((item) => ({ id: item.id, x: item.x, y: item.y }));
                dragStateRef.current = {
                  kind: 'mindmap',
                  id: node.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origX: node.x,
                  origY: node.y,
                  mindMapOrigins,
                };
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelectedMindMapId(node.id);
                setEditingMindMapId(node.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isMultiSel) {
                  setSelectedMindMapId(node.id);
                  setSelectedItems([{ kind: 'mindmap', id: node.id }]);
                }
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target:
                    selectedItems.length > 1 && isMultiSel
                      ? { kind: 'selection', id: 'selection' }
                      : { kind: 'mindmap', id: node.id },
                  label:
                    selectedItems.length > 1 && isMultiSel
                      ? `已选 ${selectedItems.length} 个元素`
                      : `导图节点 · ${node.text.slice(0, 12)}`,
                });
              }}
              className={`group pointer-events-auto absolute flex flex-col items-center justify-center px-3 py-1.5 ${
                curNodeStyle === 'underline' ? 'rounded-t-[8px]' : 'rounded-[12px]'
              }`}
              style={{
                left: Math.round(node.x),
                top: Math.round(node.y),
                width: Math.round(node.width),
                minHeight: Math.round(node.height),
                backgroundColor: nodeBg,
                color: resolvedTextColor,
                ...nodeBorderStyle,
                boxShadow: isSel
                  ? '0 0 0 3.5px color-mix(in srgb, var(--color-stage) 26%, transparent), var(--shadow-md)'
                  : curNodeStyle === 'underline'
                    ? 'none'
                    : 'var(--shadow-sm)',
                cursor: isEdit || isEditingNote ? 'text' : 'grab',
              }}
            >
              {/* 选中节点顶部精炼思维导图工具条（支持排序、样式、加粗、图标、备注、自定义调色盘、大括号总结、曲线/折线） */}
              {isSingleMmSel && !isEdit ? (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute -top-11 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] whitespace-nowrap backdrop-blur-xl"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-lg)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleAddMindMapChild(node.id)}
                    title="添加子节点 (Tab)"
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                  >
                    <Plus className="h-3 w-3" />
                    子
                  </button>
                  {!isRoot ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAddMindMapSibling(node.id)}
                        title="添加同级节点 (Enter)"
                        className="cursor-pointer rounded-full px-1.5 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                      >
                        +同级
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReorderMindMapSibling(node.id, -1)}
                        title="上移同级顺序 (Alt+↑)"
                        className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReorderMindMapSibling(node.id, 1)}
                        title="下移同级顺序 (Alt+↓)"
                        className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </>
                  ) : null}
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />
                  {/* 节点外观风格循环切换：卡片 / 浅填 / 下划线 */}
                  <button
                    type="button"
                    onClick={() => {
                      const nextStyle: MindMapNodeStyle =
                        curNodeStyle === 'card'
                          ? 'filled'
                          : curNodeStyle === 'filled'
                            ? 'underline'
                            : 'card';
                      updateMindMapNode(scopeKey, node.id, {
                        nodeStyle: nextStyle,
                      });
                    }}
                    title="切换节点外观（卡片 / 浅填 / 下划线）"
                    className="cursor-pointer rounded-full px-1.5 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--color-char)' }}
                  >
                    {curNodeStyle === 'card'
                      ? '卡片'
                      : curNodeStyle === 'filled'
                        ? '浅填'
                        : '下划线'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateMindMapNode(scopeKey, node.id, {
                        bold: !node.bold,
                      })
                    }
                    title="加粗文字"
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md"
                    style={{
                      backgroundColor: node.bold
                        ? 'var(--text-primary)'
                        : 'transparent',
                      color: node.bold
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    <Bold className="h-3 w-3" />
                  </button>
                  <label
                    className="inline-flex items-center gap-0.5"
                    title="直接输入任意字号 (8–120px)"
                  >
                    <input
                      type="number"
                      min={8}
                      max={120}
                      value={Math.round(nodeFontSize)}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        const clamped = Math.max(8, Math.min(120, raw));
                        const nextSize = estimateMindMapNodeSize(
                          node.text,
                          isRoot ? 0 : 1,
                          clamped,
                        );
                        updateMindMapNode(scopeKey, node.id, {
                          fontSize: clamped,
                          width: nextSize.width,
                          height: nextSize.height,
                        });
                      }}
                      className="w-10 rounded-md px-1 py-0.5 text-center text-[10.5px] tabular-nums outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                  {/* 节点边框/分支色（弹出自定义调色盘） */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorPopoverCtx({
                        mode: 'mindmap-border',
                        nodeId: node.id,
                        x: e.clientX,
                        y: e.clientY + 12,
                      });
                    }}
                    title="调整节点与分支颜色"
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{
                        backgroundColor: col.color,
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                  </button>
                  {/* 节点文字颜色（弹出自定义调色盘） */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorPopoverCtx({
                        mode: 'mindmap-text',
                        nodeId: node.id,
                        x: e.clientX,
                        y: e.clientY + 12,
                      });
                    }}
                    title="调整节点文字颜色"
                    className="inline-flex h-5 cursor-pointer items-center justify-center rounded-md px-1 text-[11px] font-bold hover:bg-[var(--bg-subtle)]"
                    style={{
                      color: node.textColor || 'var(--text-primary)',
                      textDecoration: 'underline',
                      textDecorationColor: node.textColor || col.color,
                      textUnderlineOffset: '2px',
                    }}
                  >
                    A
                  </button>
                  {/* 快捷图标 / Emoji 前缀 */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMindMapIconPickerId((prev) =>
                          prev === node.id ? null : node.id,
                        );
                      }}
                      title="为节点添加或更换图标标记"
                      className="inline-flex h-5 cursor-pointer items-center justify-center rounded-md px-1 text-[11px] hover:bg-[var(--bg-subtle)]"
                    >
                      {node.icon || '😀'}
                    </button>
                    {mindMapIconPickerId === node.id ? (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute top-[calc(100%+6px)] left-1/2 z-50 flex -translate-x-1/2 items-center gap-0.5 rounded-full px-2 py-1 backdrop-blur-xl"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                          boxShadow: 'var(--shadow-lg)',
                        }}
                      >
                        {MINDMAP_QUICK_ICONS.map((ic) => (
                          <button
                            key={ic}
                            type="button"
                            onClick={() => {
                              updateMindMapNode(scopeKey, node.id, { icon: ic });
                              setMindMapIconPickerId(null);
                            }}
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[13px] hover:bg-[var(--bg-subtle)]"
                          >
                            {ic}
                          </button>
                        ))}
                        {node.icon ? (
                          <button
                            type="button"
                            onClick={() => {
                              updateMindMapNode(scopeKey, node.id, {
                                icon: undefined,
                              });
                              setMindMapIconPickerId(null);
                            }}
                            title="清除图标"
                            className="inline-flex h-6 cursor-pointer items-center justify-center rounded-full px-1.5 text-[10px] hover:bg-[var(--bg-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            清除
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  {/* 节点副标题备注 */}
                  <button
                    type="button"
                    onClick={() => setEditingMindMapNoteId(node.id)}
                    title="添加或编辑节点简短备注"
                    className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                    style={{
                      color: node.note
                        ? 'var(--color-stage)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    <FileText className="h-3 w-3" />
                  </button>
                  {/* 为当前节点或其子分支添加大括号总结 */}
                  <button
                    type="button"
                    onClick={() => handleCreateBraceForMindMapNode(node.id)}
                    title="添加大括号总结（有子分支时概括全部子分支，否则概括本节点）"
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--color-stage)' }}
                  >
                    <Braces className="h-3 w-3" />
                    总结
                  </button>
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    onClick={() => handleRelayoutMindMap(node.rootId)}
                    title="自动整齐排列该思维导图"
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-subtle)]"
                  >
                    <Wand2 className="h-2.5 w-2.5" />
                    整理
                  </button>
                  {isRoot ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const nextDir: MindMapLayoutDir =
                            curDir === 'right'
                              ? 'both'
                              : curDir === 'both'
                                ? 'down'
                                : 'right';
                          handleRelayoutMindMap(node.rootId, nextDir);
                        }}
                        title="切换导图布局方向（向右 / 双向 / 向下）"
                        className="cursor-pointer rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-subtle)]"
                        style={{ color: 'var(--color-lore)' }}
                      >
                        {curDir === 'right'
                          ? '向右'
                          : curDir === 'both'
                            ? '双向'
                            : '向下'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateMindMapNode(scopeKey, node.id, {
                            branchLineStyle:
                              curBranchStyle === 'curve' ? 'ortho' : 'curve',
                          })
                        }
                        title="切换分支连线风格（有机曲线 / 规整折线）"
                        className="cursor-pointer rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-subtle)]"
                        style={{ color: 'var(--color-loc)' }}
                      >
                        {curBranchStyle === 'curve' ? '曲线' : '折线'}
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handleCopyMindMapAsMd(node.rootId)}
                    title="复制整棵思维导图为 Markdown"
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 hover:bg-[var(--bg-subtle)]"
                  >
                    <Copy className="h-2.5 w-2.5" />
                    MD
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteMindMapBranch(scopeKey, node.id);
                      setSelectedMindMapId(node.parentId);
                    }}
                    title="删除本节点及子分支 (Delete)"
                    className="inline-flex cursor-pointer items-center rounded-full p-1 hover:bg-[var(--danger-bg)]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              ) : null}

              {isEdit ? (
                <input
                  type="text"
                  autoFocus
                  value={node.text}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const nextText = e.target.value;
                    const depth = isRoot ? 0 : 1;
                    const nextSize = estimateMindMapNodeSize(
                      nextText,
                      depth,
                      node.fontSize,
                    );
                    updateMindMapNode(scopeKey, node.id, {
                      text: nextText,
                      width: nextSize.width,
                      height: nextSize.height,
                    });
                  }}
                  onBlur={() => setEditingMindMapId(null)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingMindMapId(null);
                    } else if (e.key === 'Tab') {
                      e.preventDefault();
                      setEditingMindMapId(null);
                      handleAddMindMapChild(node.id);
                    }
                  }}
                  className="w-full bg-transparent text-center font-medium outline-none"
                  style={{
                    color: resolvedTextColor,
                    fontSize: `${nodeFontSize}px`,
                    fontWeight: node.bold ? 700 : isRoot ? 600 : 500,
                  }}
                />
              ) : (
                <div className="flex w-full items-center justify-center gap-1">
                  {node.icon ? (
                    <span className="shrink-0 leading-none">{node.icon}</span>
                  ) : null}
                  <span
                    className={`min-w-0 text-center leading-snug break-words ${
                      isRoot ? 'font-serif-literary' : ''
                    }`}
                    style={{
                      color: resolvedTextColor,
                      fontSize: `${nodeFontSize}px`,
                      fontWeight: node.bold ? 700 : isRoot ? 600 : 500,
                    }}
                  >
                    {node.text || '未命名节点'}
                  </span>
                </div>
              )}

              {/* 节点备注副标题（按需显示与行内编辑） */}
              {isEditingNote ? (
                <input
                  type="text"
                  autoFocus
                  value={node.note ?? ''}
                  placeholder="输入简短备注（回车保存）…"
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateMindMapNode(scopeKey, node.id, {
                      note: e.target.value,
                    })
                  }
                  onBlur={() => setEditingMindMapNoteId(null)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingMindMapNoteId(null);
                    }
                  }}
                  className="mt-0.5 w-full bg-transparent text-center text-[10.5px] opacity-85 outline-none"
                  style={{ color: resolvedTextColor }}
                />
              ) : node.note ? (
                <span
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingMindMapNoteId(node.id);
                  }}
                  className="mt-0.5 w-full truncate text-center text-[10.5px] opacity-75"
                  style={{ color: resolvedTextColor }}
                >
                  {node.note}
                </span>
              ) : null}

              {/* 折叠/展开子分支徽章 或 悬停快捷 + 子节点按钮 */}
              {descCount > 0 ? (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const nextCollapsed = !node.collapsed;
                    const treeNodes = mindMapNodes
                      .filter((n) => n.rootId === node.rootId)
                      .map((n) =>
                        n.id === node.id
                          ? { ...n, collapsed: nextCollapsed }
                          : n,
                      );
                    replaceMindMapTree(
                      scopeKey,
                      node.rootId,
                      layoutMindMapNodes(treeNodes, node.rootId),
                    );
                  }}
                  title={node.collapsed ? '展开子分支' : '折叠子分支'}
                  className="absolute -right-2.5 top-1/2 inline-flex h-5 min-w-[20px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums"
                  style={{
                    backgroundColor: node.collapsed
                      ? col.color
                      : 'var(--bg-surface)',
                    color: node.collapsed ? 'var(--bg-surface)' : col.color,
                    border: `1.5px solid ${col.color}`,
                  }}
                >
                  {node.collapsed ? `+${descCount}` : '−'}
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAddMindMapChild(node.id);
                  }}
                  title="快速添加子节点 (Tab)"
                  className={`absolute -right-2.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[11px] font-bold transition-opacity ${
                    isSel ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: col.color,
                    color: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  +
                </button>
              )}
            </div>
          );
        })}

        {/* 自由文字标注 */}
        {data.texts.map((item) => {
          const col = resolveInspirationColor(item.colorToken, item.customColor);
          const isSel = selectedKeySet.has(`text:${item.id}`);
          const isEdit = editingTextId === item.id;
          return (
            <div
              key={item.id}
              data-icanvas-item="1"
              onPointerDown={(e) =>
                handleObjectPointerDown(e, { kind: 'text', id: item.id }, isEdit)
              }
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingTextId(item.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'text', id: item.id },
                  label: `文字 · ${item.text.slice(0, 10)}`,
                });
              }}
              className="pointer-events-auto absolute min-w-[64px] cursor-move rounded-lg px-2 py-1"
              style={{
                left: item.x,
                top: item.y,
                backgroundColor: isSel
                  ? 'color-mix(in srgb, var(--color-stage) 10%, transparent)'
                  : 'transparent',
                border: isSel
                  ? '1.5px solid var(--color-stage)'
                  : '1px solid transparent',
                boxShadow: isSel
                  ? '0 0 0 3px color-mix(in srgb, var(--color-stage) 20%, transparent)'
                  : 'none',
              }}
            >
              {isEdit ? (
                <input
                  type="text"
                  autoFocus
                  value={item.text}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateText(scopeKey, item.id, { text: e.target.value })
                  }
                  onBlur={() => setEditingTextId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingTextId(null);
                    }
                  }}
                  className="font-serif-literary border-0 bg-transparent p-0 font-medium outline-none select-text"
                  style={{ fontSize: item.fontSize, color: col.color }}
                />
              ) : (
                <span
                  className="font-serif-literary font-medium whitespace-pre"
                  style={{ fontSize: item.fontSize, color: col.color }}
                >
                  {item.text || '空白文字'}
                </span>
              )}
            </div>
          );
        })}

        {/* 灵感图章（支持缩放、改色、双击改字、右键删除） */}
        {data.stamps.map((st) => {
          const col = resolveInspirationColor(st.colorToken, st.customColor);
          const isSel = selectedKeySet.has(`stamp:${st.id}`);
          const isEdit = editingStampId === st.id;
          const sc = st.scale ?? 1;
          return (
            <div
              key={st.id}
              data-icanvas-item="1"
              onPointerDown={(e) =>
                handleObjectPointerDown(e, { kind: 'stamp', id: st.id }, isEdit)
              }
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingStampId(st.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'stamp', id: st.id },
                  label: `图章 · ${st.emoji} ${st.label}`,
                });
              }}
              className="pointer-events-auto absolute inline-flex origin-top-left cursor-move items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
              style={{
                left: st.x,
                top: st.y,
                transform: `scale(${sc})`,
                backgroundColor: col.bg,
                color: col.color,
                border: isSel
                  ? '2px solid var(--color-stage)'
                  : '1px solid var(--border-subtle)',
                boxShadow: isSel
                  ? '0 0 0 3.5px color-mix(in srgb, var(--color-stage) 24%, transparent), var(--shadow-md)'
                  : 'var(--shadow-sm)',
              }}
            >
              <span>{st.emoji}</span>
              {isEdit ? (
                <input
                  type="text"
                  autoFocus
                  value={st.label}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateStamp(scopeKey, st.id, { label: e.target.value })
                  }
                  onBlur={() => setEditingStampId(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingStampId(null);
                    }
                  }}
                  className="w-[82px] border-0 bg-transparent p-0 text-[12px] font-semibold outline-none select-text"
                  style={{ color: col.color }}
                />
              ) : (
                <span>{st.label}</span>
              )}
            </div>
          );
        })}

        {/* 独立灵感卡片（支持单向关联设定、正文直显卡片内、纯光标编辑、四向锚点连线、虚化缩放） */}
        {data.cards.map((card) => {
          const col = resolveInspirationColor(card.colorToken, card.customColor);
          const isSel = selectedKeySet.has(`card:${card.id}`);
          const isEdit = editingCardId === card.id;
          const isResizing = resizingCard?.cardId === card.id;
          const linkedEntity = card.linkedEntityId
            ? (entityMap.get(card.linkedEntityId) ?? null)
            : null;
          const displayTitle = linkedEntity ? linkedEntity.name : card.title;
          const displayRole = linkedEntity
            ? linkedEntity.summary ||
              resolveEntityCategory(codexMeta, linkedEntity).label
            : card.role;

          return (
            <div
              key={card.id}
              data-icanvas-item="1"
              onPointerDown={(e) =>
                handleObjectPointerDown(e, { kind: 'card', id: card.id }, isEdit)
              }
              onPointerUp={(e) => {
                if (connectingFrom && connectingFrom.cardId !== card.id) {
                  e.stopPropagation();
                  const pt = screenToCanvas(e.clientX, e.clientY);
                  const targetSide = pickNearestAnchor(card, pt.x, pt.y);
                  const created = addLink(
                    scopeKey,
                    connectingFrom.cardId,
                    card.id,
                    connectingFrom.side,
                    targetSide,
                  );
                  setConnectingFrom(null);
                  if (created) {
                    setEditingLinkId(created.id);
                    showToast('已建立独立灵感连线（不影响设定集）');
                  }
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingCardId(card.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: 'card', id: card.id },
                  label: displayTitle || '灵感卡片',
                });
              }}
              className="group pointer-events-auto absolute flex cursor-move flex-col rounded-[16px] px-3.5 py-3"
              style={{
                left: card.x,
                top: card.y,
                width: card.width,
                height: card.height,
                backgroundColor: 'var(--bg-surface)',
                border: isResizing
                  ? '1px solid transparent'
                  : isSel
                    ? '2px solid var(--color-stage)'
                    : '1px solid var(--border-subtle)',
                boxShadow: isSel
                  ? '0 0 0 3.5px color-mix(in srgb, var(--color-stage) 24%, transparent), var(--shadow-lg)'
                  : 'var(--shadow-sm)',
              }}
            >
              {/* 缩放虚线预览（背景原卡片柔和虚化，零闪屏） */}
              {isResizing && resizingCard ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 z-20 flex flex-col rounded-[16px] px-3.5 py-3 backdrop-blur-[2px]"
                  style={{
                    width: resizingCard.width,
                    height: resizingCard.height,
                    backgroundColor: 'var(--bg-glass)',
                    border: `1.5px dashed ${col.color}`,
                    boxShadow: 'var(--shadow-md)',
                  }}
                >
                  <span
                    className="absolute -top-7 right-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium tabular-nums"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    {resizingCard.width} × {resizingCard.height}
                  </span>
                  <div
                    className="font-serif-literary truncate text-[14.5px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {displayTitle}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[11px]"
                    style={{ color: col.color }}
                  >
                    {displayRole}
                  </div>
                </div>
              ) : null}

              {/* 卡片主体（缩放时柔和虚化） */}
              <div
                className="flex min-h-0 flex-1 flex-col overflow-hidden transition-[opacity,filter] duration-150"
                style={{
                  filter: isResizing ? 'blur(2.5px)' : 'none',
                  opacity: isResizing ? 0.32 : 1,
                }}
              >
                <div className="mb-1 flex shrink-0 items-center justify-between gap-1.5">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[10.5px] font-semibold"
                    style={{ backgroundColor: col.bg, color: col.color }}
                  >
                    <Lightbulb className="h-2.5 w-2.5" />
                    {linkedEntity ? '引用设定' : '灵感'}
                  </span>

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEntitySearch('');
                      setEntityCategoryFilter('all');
                      setLinkEntityCardId(card.id);
                    }}
                    title={
                      linkedEntity
                        ? `已单向关联设定「${linkedEntity.name}」（点击更换或解绑）`
                        : '可选关联设定，自动同步名称与定位'
                    }
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium transition-opacity ${
                      linkedEntity
                        ? 'opacity-90'
                        : 'opacity-0 group-hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: linkedEntity ? col.color : 'var(--text-secondary)',
                    }}
                  >
                    <Link2 className="h-2.5 w-2.5" />
                    {linkedEntity ? '已关联' : '关联设定'}
                  </button>
                </div>

                {/* 名称 + 定位 + 直接显示在卡片内的灵感正文（纯光标无框编辑） */}
                {isEdit ? (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden select-text"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={linkedEntity ? linkedEntity.name : card.title}
                      readOnly={Boolean(linkedEntity)}
                      onChange={(e) =>
                        updateCard(scopeKey, card.id, { title: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingCardId(null);
                      }}
                      placeholder="名称…"
                      className="font-serif-literary w-full border-0 bg-transparent p-0 text-[14.5px] leading-snug font-semibold outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    <input
                      type="text"
                      value={linkedEntity ? displayRole : card.role}
                      readOnly={Boolean(linkedEntity)}
                      onChange={(e) =>
                        updateCard(scopeKey, card.id, { role: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingCardId(null);
                      }}
                      placeholder="定位…"
                      className="w-full border-0 bg-transparent p-0 text-[11px] outline-none"
                      style={{ color: col.color }}
                    />
                    <textarea
                      value={card.content}
                      onChange={(e) =>
                        updateCard(scopeKey, card.id, {
                          content: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingCardId(null);
                      }}
                      placeholder="直接书写灵感正文（不写入设定集）…"
                      className="mt-1 min-h-[36px] w-full flex-1 resize-none border-0 bg-transparent p-0 text-[12px] leading-relaxed outline-none"
                      style={{ color: 'var(--text-secondary)' }}
                    />
                  </div>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <div
                      className="font-serif-literary truncate text-[14.5px] leading-snug font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {displayTitle}
                    </div>
                    {displayRole ? (
                      <div
                        className="mt-0.5 truncate text-[11px]"
                        style={{ color: col.color }}
                      >
                        {displayRole}
                      </div>
                    ) : null}
                    {card.content ? (
                      <p
                        className="m-0 mt-1.5 flex-1 overflow-hidden text-[12px] leading-relaxed whitespace-pre-wrap"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {card.content}
                      </p>
                    ) : (
                      <p
                        className="m-0 mt-1.5 text-[11px] opacity-55"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        双击卡片直接书写灵感内容…
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 四个方向（上/下/左/右）独立关系连线锚点 */}
              {ANCHOR_SIDES.map((side) => {
                const posCls =
                  side === 'top'
                    ? '-top-2 left-1/2 -translate-x-1/2'
                    : side === 'bottom'
                      ? '-bottom-2 left-1/2 -translate-x-1/2'
                      : side === 'left'
                        ? 'top-1/2 -left-2 -translate-y-1/2'
                        : 'top-1/2 -right-2 -translate-y-1/2';
                return (
                  <button
                    key={side}
                    type="button"
                    title="按住拖到另一张灵感卡的任意锚点建立连线"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const ap = getCardAnchorPos(card, side);
                      setConnectingFrom({
                        cardId: card.id,
                        side,
                        x: ap.x,
                        y: ap.y,
                        curX: ap.x,
                        curY: ap.y,
                      });
                    }}
                    onPointerUp={(e) => {
                      if (connectingFrom && connectingFrom.cardId !== card.id) {
                        e.stopPropagation();
                        const created = addLink(
                          scopeKey,
                          connectingFrom.cardId,
                          card.id,
                          connectingFrom.side,
                          side,
                        );
                        setConnectingFrom(null);
                        if (created) {
                          setEditingLinkId(created.id);
                          showToast('已建立独立灵感连线（不影响设定集）');
                        }
                      }
                    }}
                    className={`absolute z-30 h-3.5 w-3.5 cursor-crosshair rounded-full transition-opacity ${posCls} ${
                      connectingFrom
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: `2px solid ${col.color}`,
                    }}
                  />
                );
              })}

              {/* 右下角缩放手柄（增大触控/手写笔热区至 24×24） */}
              <div
                title="拖拽缩放卡片大小"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setSelectedItems([{ kind: 'card', id: card.id }]);
                  dragStateRef.current = {
                    kind: 'resize-card',
                    id: card.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: card.x,
                    origY: card.y,
                    origW: card.width,
                    origH: card.height,
                  };
                }}
                className="absolute -right-2.5 -bottom-2.5 z-30 flex h-6 w-6 touch-none cursor-nwse-resize items-center justify-center opacity-50 transition-opacity group-hover:opacity-100"
                style={{ touchAction: 'none' }}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: `2px solid ${col.color}`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* 单选属性微调悬浮栏（出现在鼠标旁边 · 去掉图形互换 · 右键色点/粗细可自定义） */}
      {inspectedObj &&
      inspectorAnchor &&
      !isDraggingCanvasItem &&
      !editingCardId &&
      !editingTextId &&
      !editingShapeId &&
      !editingStampId ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-40 flex max-w-[92vw] flex-wrap items-center gap-1.5 rounded-[14px] px-2.5 py-1.5 text-[11.5px] backdrop-blur-xl"
          style={{
            left: Math.min(
              Math.max(12, inspectorAnchor.x + 14),
              typeof window !== 'undefined' ? window.innerWidth - 360 : inspectorAnchor.x + 14,
            ),
            top: Math.min(
              Math.max(66, inspectorAnchor.y + 14),
              typeof window !== 'undefined' ? window.innerHeight - 92 : inspectorAnchor.y + 14,
            ),
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {/* 配色（6 色点，左键选用 · 右键自定义此色；图片元素隐藏配色） */}
          {inspectedObj.kind !== 'image' ? (
            <div className="flex items-center gap-1">
              {COLOR_KEYS.map((tk) => {
                const dotColor = swatchColors[tk] || INSPIRATION_COLORS[tk].color;
                const active =
                  inspectedObj.item.colorToken === tk &&
                  (inspectedObj.item.customColor ?? '') ===
                    (swatchColors[tk] ?? '');
                return (
                  <button
                    key={tk}
                    type="button"
                    onClick={() => {
                      if (!singleSelected) return;
                      applyColorToObj(
                        singleSelected,
                        tk,
                        swatchColors[tk] || undefined,
                      );
                    }}
                    onContextMenu={(e) => {
                      if (!singleSelected) return;
                      openSwatchCustomizer(e, tk, singleSelected);
                    }}
                    title={`${INSPIRATION_COLORS[tk].label} · 右键自定义颜色`}
                    className="h-3.5 w-3.5 cursor-pointer rounded-full transition-transform hover:scale-110"
                    style={{
                      backgroundColor: dotColor,
                      transform: active ? 'scale(1.25)' : 'scale(1)',
                      boxShadow: active
                        ? '0 0 0 1.5px var(--bg-surface), 0 0 0 3px var(--text-primary)'
                        : 'none',
                    }}
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>圆角</span>
              {[0, 12, 24].map((rad) => (
                <button
                  key={rad}
                  type="button"
                  onClick={() =>
                    updateImage(scopeKey, inspectedObj.item.id, {
                      borderRadius: rad,
                    })
                  }
                  className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10.5px]"
                  style={{
                    backgroundColor:
                      (inspectedObj.item.borderRadius ?? 12) === rad
                        ? 'var(--text-primary)'
                        : 'var(--bg-subtle)',
                    color:
                      (inspectedObj.item.borderRadius ?? 12) === rad
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                  }}
                >
                  {rad === 0 ? '直角' : rad === 12 ? '圆角' : '大圆角'}
                </button>
              ))}
              <span style={{ color: 'var(--text-muted)' }}>透明</span>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={inspectedObj.item.opacity ?? 1}
                onChange={(e) =>
                  updateImage(scopeKey, inspectedObj.item.id, {
                    opacity: Number(e.target.value),
                  })
                }
                className="w-14 cursor-pointer accent-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => {
                  setEditingImageCaptionId(inspectedObj.item.id);
                  setInspectorAnchor(null);
                }}
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                图注
              </button>
            </div>
          )}

          {/* 图形专用：填充/镂空 + 实线/虚线 + 3档粗细（右键自定义） */}
          {inspectedObj.kind === 'shape' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  updateShape(scopeKey, inspectedObj.item.id, {
                    filled: !inspectedObj.item.filled,
                  })
                }
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {inspectedObj.item.filled ? '已填充' : '仅描边'}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateShape(scopeKey, inspectedObj.item.id, {
                    dashed: !inspectedObj.item.dashed,
                  })
                }
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {inspectedObj.item.dashed ? '虚线框' : '实线框'}
              </button>
              <div
                className="flex items-center gap-0.5 rounded-[7px] p-0.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                {([0, 1, 2] as const).map((slot) => {
                  const px = widthPresets[slot];
                  const active = (inspectedObj.item.strokeWidth ?? 2) === px;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() =>
                        updateShape(scopeKey, inspectedObj.item.id, {
                          strokeWidth: px,
                        })
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingWidthPopover({
                          slot,
                          x: e.clientX,
                          y: e.clientY,
                          applyToObj: { kind: 'shape', id: inspectedObj.item.id },
                        });
                      }}
                      title={`${WIDTH_SLOT_LABELS[slot]}线 (${px}px) · 右键自定义`}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px]"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'transparent',
                      }}
                    >
                      <span
                        className="w-3 rounded-full"
                        style={{
                          height: `${Math.max(1.5, Math.min(6, px))}px`,
                          backgroundColor: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}

          {/* 自由箭头专用：三形态 + 虚实 + 四态箭头 + 箭头头部大小 + 3档粗细 */}
          {inspectedObj.kind === 'arrow' ? (
            <>
              <div className="flex items-center gap-0.5">
                {ARROW_ROUTING_OPTIONS.map((rt) => {
                  const curRouting = inspectedObj.item.routing ?? 'straight';
                  const active = curRouting === rt.id;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() =>
                        updateArrow(scopeKey, inspectedObj.item.id, {
                          routing: rt.id,
                          curveOffset: undefined,
                        })
                      }
                      className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {rt.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() =>
                  updateArrow(scopeKey, inspectedObj.item.id, {
                    dashed: !inspectedObj.item.dashed,
                  })
                }
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {inspectedObj.item.dashed ? '┄ 虚线' : '━ 实线'}
              </button>
              <div className="flex items-center gap-0.5">
                {(
                  [
                    { id: 'end', label: '→' },
                    { id: 'start', label: '←' },
                    { id: 'both', label: '↔' },
                    { id: 'none', label: '—' },
                  ] as const
                ).map((am) => (
                  <button
                    key={am.id}
                    type="button"
                    onClick={() =>
                      updateArrow(scopeKey, inspectedObj.item.id, {
                        arrowMode: am.id,
                      })
                    }
                    className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px]"
                    style={{
                      backgroundColor:
                        inspectedObj.item.arrowMode === am.id
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                      color:
                        inspectedObj.item.arrowMode === am.id
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {am.label}
                  </button>
                ))}
              </div>
              {/* 箭头头部大小调节 */}
              <div
                className="flex items-center gap-1 rounded-[7px] px-1.5 py-0.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
                title="拖动或点选调节箭头头部尺寸"
              >
                <span
                  className="text-[10px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  箭头
                </span>
                <input
                  type="range"
                  min={8}
                  max={34}
                  step={1}
                  value={
                    inspectedObj.item.headSize ??
                    Math.max(12, (inspectedObj.item.strokeWidth ?? 2) * 3.1 + 7)
                  }
                  onChange={(e) =>
                    updateArrow(scopeKey, inspectedObj.item.id, {
                      headSize: Number(e.target.value),
                    })
                  }
                  className="w-[54px] cursor-pointer accent-[var(--text-primary)]"
                />
                <span
                  className="w-5 text-right text-[10px] tabular-nums"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {Math.round(
                    inspectedObj.item.headSize ??
                      Math.max(
                        12,
                        (inspectedObj.item.strokeWidth ?? 2) * 3.1 + 7,
                      ),
                  )}
                </span>
              </div>
              <div
                className="flex items-center gap-0.5 rounded-[7px] p-0.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                {([0, 1, 2] as const).map((slot) => {
                  const px = widthPresets[slot];
                  const active = (inspectedObj.item.strokeWidth ?? 2) === px;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() =>
                        updateArrow(scopeKey, inspectedObj.item.id, {
                          strokeWidth: px,
                        })
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingWidthPopover({
                          slot,
                          x: e.clientX,
                          y: e.clientY,
                          applyToObj: { kind: 'arrow', id: inspectedObj.item.id },
                        });
                      }}
                      title={`${WIDTH_SLOT_LABELS[slot]}线 (${px}px) · 右键自定义`}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px]"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'transparent',
                      }}
                    >
                      <span
                        className="w-3 rounded-full"
                        style={{
                          height: `${Math.max(1.5, Math.min(6, px))}px`,
                          backgroundColor: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}

          {/* 画笔专用：3档粗细（右键自定义） */}
          {inspectedObj.kind === 'stroke' ? (
            <div
              className="flex items-center gap-0.5 rounded-[7px] p-0.5"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              {([0, 1, 2] as const).map((slot) => {
                const px = widthPresets[slot];
                const active = inspectedObj.item.strokeWidth === px;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() =>
                      updateStroke(scopeKey, inspectedObj.item.id, {
                        strokeWidth: px,
                      })
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditingWidthPopover({
                        slot,
                        x: e.clientX,
                        y: e.clientY,
                        applyToObj: { kind: 'stroke', id: inspectedObj.item.id },
                      });
                    }}
                    title={`${WIDTH_SLOT_LABELS[slot]}线 (${px}px) · 右键自定义`}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px]"
                    style={{
                      backgroundColor: active
                        ? 'var(--text-primary)'
                        : 'transparent',
                    }}
                  >
                    <span
                      className="w-3 rounded-full"
                      style={{
                        height: `${Math.max(1.5, Math.min(6, px))}px`,
                        backgroundColor: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      }}
                    />
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* 自由文字专用：滑块 + 自由输入字号（不限制小范围） */}
          {inspectedObj.kind === 'text' ? (
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>字号</span>
              <input
                type="range"
                min={10}
                max={96}
                step={1}
                value={Math.min(96, Math.max(10, inspectedObj.item.fontSize))}
                onChange={(e) =>
                  updateText(scopeKey, inspectedObj.item.id, {
                    fontSize: Number(e.target.value),
                  })
                }
                className="w-16 cursor-pointer accent-[var(--text-primary)]"
              />
              <input
                type="number"
                min={8}
                max={240}
                value={Math.round(inspectedObj.item.fontSize)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isFinite(val)) return;
                  updateText(scopeKey, inspectedObj.item.id, {
                    fontSize: Math.max(8, Math.min(240, val)),
                  });
                }}
                aria-label="输入自由文字字号"
                className="w-12 rounded-md px-1 py-0.5 text-center text-[11px] tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                px
              </span>
            </div>
          ) : null}

          {/* 图章专用：大小缩放 */}
          {inspectedObj.kind === 'stamp' ? (
            <div className="flex items-center gap-1">
              <span style={{ color: 'var(--text-muted)' }}>大小</span>
              <input
                type="range"
                min={0.7}
                max={2.2}
                step={0.1}
                value={inspectedObj.item.scale ?? 1}
                onChange={(e) =>
                  updateStamp(scopeKey, inspectedObj.item.id, {
                    scale: Number(e.target.value),
                  })
                }
                className="w-16 cursor-pointer accent-[var(--text-primary)]"
              />
              <span className="tabular-nums">
                {Math.round((inspectedObj.item.scale ?? 1) * 100)}%
              </span>
            </div>
          ) : null}

          {/* 单选卡片也可以加框归类 */}
          <button
            type="button"
            onClick={handleCreateGroupFromSelection}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--color-stage-bg)',
              color: 'var(--color-stage)',
            }}
          >
            <FolderPlus className="h-3 w-3" />
            加框
          </button>

          <button
            type="button"
            onClick={() => {
              deleteObjRef(singleSelected!);
              setSelectedItems([]);
              setInspectorAnchor(null);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-color)',
            }}
          >
            <Trash2 className="h-3 w-3" />
            删除
          </button>
        </div>
      ) : null}

      {/* 白板自定义调色盘浮窗（替代丑陋原生取色框：主题莫兰迪色 + 16色复古墨板 + Hex + 色轮） */}
      <AnimatePresence>
        {colorPopoverCtx ? (
          (() => {
            if (colorPopoverCtx.mode === 'swatch') {
              return (
                <BoardColorPopover
                  key="board-color-popover-swatch"
                  open
                  x={colorPopoverCtx.x}
                  y={colorPopoverCtx.y}
                  title={`自定义「${INSPIRATION_COLORS[colorPopoverCtx.token].label}」颜色`}
                  currentToken={colorPopoverCtx.token}
                  currentCustomColor={swatchColors[colorPopoverCtx.token]}
                  onSelectToken={(tk) => {
                    updateSwatchColor(colorPopoverCtx.token, null);
                    if (colorPopoverCtx.targetObj) {
                      applyColorToObj(colorPopoverCtx.targetObj, tk, undefined);
                    } else {
                      setColorToken(tk);
                    }
                    setColorPopoverCtx(null);
                  }}
                  onSelectCustomColor={(hex) => {
                    updateSwatchColor(colorPopoverCtx.token, hex);
                    if (colorPopoverCtx.targetObj) {
                      applyColorToObj(
                        colorPopoverCtx.targetObj,
                        colorPopoverCtx.token,
                        hex,
                      );
                    } else {
                      setColorToken(colorPopoverCtx.token);
                    }
                  }}
                  onResetDefault={() => {
                    updateSwatchColor(colorPopoverCtx.token, null);
                    if (colorPopoverCtx.targetObj) {
                      applyColorToObj(
                        colorPopoverCtx.targetObj,
                        colorPopoverCtx.token,
                        undefined,
                      );
                    } else {
                      setColorToken(colorPopoverCtx.token);
                    }
                    setColorPopoverCtx(null);
                  }}
                  onClose={() => setColorPopoverCtx(null)}
                />
              );
            }
            if (colorPopoverCtx.mode === 'mindmap-border') {
              const targetNode = mindMapById.get(colorPopoverCtx.nodeId);
              if (!targetNode) return null;
              return (
                <BoardColorPopover
                  key="board-color-popover-mm-border"
                  open
                  x={colorPopoverCtx.x}
                  y={colorPopoverCtx.y}
                  title="节点与分支颜色"
                  currentToken={targetNode.colorToken}
                  currentCustomColor={targetNode.customColor}
                  onSelectToken={(tk) => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      colorToken: tk,
                      customColor: undefined,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onSelectCustomColor={(hex) => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      customColor: hex,
                    });
                  }}
                  onResetDefault={() => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      colorToken: 'stage',
                      customColor: undefined,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onClose={() => setColorPopoverCtx(null)}
                />
              );
            }
            if (colorPopoverCtx.mode === 'mindmap-text') {
              const targetNode = mindMapById.get(colorPopoverCtx.nodeId);
              if (!targetNode) return null;
              return (
                <BoardColorPopover
                  key="board-color-popover-mm-text"
                  open
                  x={colorPopoverCtx.x}
                  y={colorPopoverCtx.y}
                  title="节点文字颜色"
                  currentToken={targetNode.colorToken}
                  currentCustomColor={targetNode.textColor}
                  onSelectToken={(tk) => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      textColor: INSPIRATION_COLORS[tk].color,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onSelectCustomColor={(hex) => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      textColor: hex,
                    });
                  }}
                  onResetDefault={() => {
                    updateMindMapNode(scopeKey, targetNode.id, {
                      textColor: undefined,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onClose={() => setColorPopoverCtx(null)}
                />
              );
            }
            if (colorPopoverCtx.mode === 'brace') {
              const targetBrace = (data.braces ?? []).find(
                (b) => b.id === colorPopoverCtx.braceId,
              );
              if (!targetBrace) return null;
              return (
                <BoardColorPopover
                  key="board-color-popover-brace"
                  open
                  x={colorPopoverCtx.x}
                  y={colorPopoverCtx.y}
                  title="大括号总结颜色"
                  currentToken={targetBrace.colorToken}
                  currentCustomColor={targetBrace.customColor}
                  onSelectToken={(tk) => {
                    updateBrace(scopeKey, targetBrace.id, {
                      colorToken: tk,
                      customColor: undefined,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onSelectCustomColor={(hex) => {
                    updateBrace(scopeKey, targetBrace.id, { customColor: hex });
                  }}
                  onResetDefault={() => {
                    updateBrace(scopeKey, targetBrace.id, {
                      colorToken: 'stage',
                      customColor: undefined,
                    });
                    setColorPopoverCtx(null);
                  }}
                  onClose={() => setColorPopoverCtx(null)}
                />
              );
            }
            const targetLink = data.links.find(
              (l) => l.id === colorPopoverCtx.linkId,
            );
            if (!targetLink) return null;
            return (
              <BoardColorPopover
                key="board-color-popover-link"
                open
                x={colorPopoverCtx.x}
                y={colorPopoverCtx.y}
                title="灵感连线颜色"
                currentToken="stage"
                currentCustomColor={targetLink.customColor}
                onSelectToken={(tk) => {
                  updateLink(scopeKey, targetLink.id, {
                    customColor: INSPIRATION_COLORS[tk].color,
                  });
                  setColorPopoverCtx(null);
                }}
                onSelectCustomColor={(hex) => {
                  updateLink(scopeKey, targetLink.id, { customColor: hex });
                }}
                onResetDefault={() => {
                  updateLink(scopeKey, targetLink.id, {
                    customColor: undefined,
                  });
                  setColorPopoverCtx(null);
                }}
                onClose={() => setColorPopoverCtx(null)}
              />
            );
          })()
        ) : null}
      </AnimatePresence>

      {/* 白板样式库悬浮面板（可拖动位置、可删除样例、选中单选/多选元素自动匹配并一键批量套用） */}
      <AnimatePresence>
        {styleLibraryOpen ? (
          <BoardStyleLibraryPanel
            key="board-style-library-panel"
            open={styleLibraryOpen}
            activeSelectionKind={activeSelectionKind}
            activeSelectionStyle={activeSelectionStyle}
            activeSelectionCount={activeSelectionCount}
            onApplyPreset={handleApplyStylePreset}
            onClose={() => setStyleLibraryOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      {/* 多选批量样式与操作胶囊（支持框选思维导图节点/卡片/图形等批量改色、导图批量样式、大括号总结、加框、复制与删除） */}
      {selectedItems.length >= 2 && !isDraggingCanvasItem ? (
        (() => {
          const selectedMmIds = selectedItems
            .filter((r) => r.kind === 'mindmap')
            .map((r) => r.id);
          return (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-4 left-1/2 z-30 flex max-w-[92vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] backdrop-blur-xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              {/* 批量换色（6色主题点） */}
              <div className="flex items-center gap-1 pr-1">
                {COLOR_KEYS.map((tk) => {
                  const dotColor =
                    swatchColors[tk] || INSPIRATION_COLORS[tk].color;
                  return (
                    <button
                      key={tk}
                      type="button"
                      title={`批量切换为「${INSPIRATION_COLORS[tk].label}」`}
                      onClick={() => {
                        pushUndoSnapshot(scopeKey);
                        for (const item of selectedItems) {
                          if (item.kind !== 'image') {
                            applyColorToObj(
                              item,
                              tk,
                              swatchColors[tk] || undefined,
                            );
                          }
                        }
                      }}
                      className="h-4 w-4 cursor-pointer rounded-full transition-transform hover:scale-120"
                      style={{
                        backgroundColor: dotColor,
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                  );
                })}
              </div>

              {/* 含思维导图节点时：提供批量外观、批量加粗与批量字号调节 */}
              {selectedMmIds.length > 0 ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-4 w-px"
                    style={{ backgroundColor: 'var(--border-subtle)' }}
                  />
                  {(['card', 'filled', 'underline'] as const).map((stKind) => (
                    <button
                      key={stKind}
                      type="button"
                      onClick={() => {
                        pushUndoSnapshot(scopeKey);
                        batchUpdateMindMapNodes(scopeKey, selectedMmIds, {
                          nodeStyle: stKind,
                        });
                      }}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--bg-subtle)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {stKind === 'card'
                        ? '卡片'
                        : stKind === 'filled'
                          ? '浅填'
                          : '下划线'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const first = mindMapById.get(selectedMmIds[0]!);
                      pushUndoSnapshot(scopeKey);
                      batchUpdateMindMapNodes(scopeKey, selectedMmIds, {
                        bold: !first?.bold,
                      });
                    }}
                    title="批量切换加粗"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Bold className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pushUndoSnapshot(scopeKey);
                      for (const id of selectedMmIds) {
                        const mm = mindMapById.get(id);
                        if (!mm) continue;
                        const nextFs = Math.max(
                          8,
                          (mm.fontSize ?? (mm.parentId === null ? 15 : 13)) - 2,
                        );
                        const sz = estimateMindMapNodeSize(
                          mm.text,
                          mm.parentId === null ? 0 : 1,
                          nextFs,
                        );
                        updateMindMapNode(scopeKey, id, {
                          fontSize: nextFs,
                          width: sz.width,
                          height: sz.height,
                        });
                      }
                    }}
                    title="批量减小字号"
                    className="cursor-pointer rounded-full px-1.5 py-0.5 text-[11px] font-semibold hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pushUndoSnapshot(scopeKey);
                      for (const id of selectedMmIds) {
                        const mm = mindMapById.get(id);
                        if (!mm) continue;
                        const nextFs = Math.min(
                          120,
                          (mm.fontSize ?? (mm.parentId === null ? 15 : 13)) + 2,
                        );
                        const sz = estimateMindMapNodeSize(
                          mm.text,
                          mm.parentId === null ? 0 : 1,
                          nextFs,
                        );
                        updateMindMapNode(scopeKey, id, {
                          fontSize: nextFs,
                          width: sz.width,
                          height: sz.height,
                        });
                      }
                    }}
                    title="批量增大字号"
                    className="cursor-pointer rounded-full px-1.5 py-0.5 text-[11px] font-semibold hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    A+
                  </button>
                </>
              ) : null}

              <span
                aria-hidden="true"
                className="h-4 w-px"
                style={{ backgroundColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                onClick={() => handleCreateBraceFromRefs(selectedItems)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{
                  backgroundColor: 'var(--color-lore-bg)',
                  color: 'var(--color-lore)',
                }}
              >
                <Braces className="h-3 w-3" />
                大括号总结
              </button>
              <button
                type="button"
                onClick={handleCreateGroupFromSelection}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
                style={{
                  backgroundColor: 'var(--color-stage-bg)',
                  color: 'var(--color-stage)',
                }}
              >
                <FolderPlus className="h-3 w-3" />
                加框归类
              </button>
              <button
                type="button"
                onClick={() => handleDuplicateSelection(selectedItems)}
                title="复制克隆一份 (Ctrl+D)"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-primary)' }}
              >
                <Copy className="h-3 w-3" />
                复制
              </button>
              <button
                type="button"
                onClick={() => {
                  pushUndoSnapshot(scopeKey);
                  for (const item of selectedItems) deleteObjRef(item);
                  setSelectedItems([]);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-color)',
                }}
              >
                <Trash2 className="h-3 w-3" />
                删除
              </button>
            </div>
          );
        })()
      ) : null}

      {/* 右键自定义线条粗细浮窗 */}
      {editingWidthPopover ? (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-50 flex w-[212px] flex-col gap-2 rounded-[14px] p-3 backdrop-blur-xl"
          style={{
            left: Math.min(
              Math.max(12, editingWidthPopover.x - 100),
              typeof window !== 'undefined'
                ? window.innerWidth - 224
                : editingWidthPopover.x,
            ),
            top: Math.min(
              Math.max(58, editingWidthPopover.y + 12),
              typeof window !== 'undefined'
                ? window.innerHeight - 130
                : editingWidthPopover.y + 12,
            ),
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              自定义「{WIDTH_SLOT_LABELS[editingWidthPopover.slot]}线」粗细
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{ color: 'var(--color-stage)' }}
            >
              {widthPresets[editingWidthPopover.slot]}px
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={14}
            step={0.5}
            value={widthPresets[editingWidthPopover.slot]}
            onChange={(e) => {
              const v = Number(e.target.value);
              updateWidthPreset(editingWidthPopover.slot, v);
              if (editingWidthPopover.applyToObj) {
                applyWidthToObj(editingWidthPopover.applyToObj, v);
              }
            }}
            className="w-full cursor-pointer accent-[var(--text-primary)]"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const defVal = DEFAULT_WIDTH_PRESETS[editingWidthPopover.slot];
                updateWidthPreset(editingWidthPopover.slot, defVal);
                if (editingWidthPopover.applyToObj) {
                  applyWidthToObj(editingWidthPopover.applyToObj, defVal);
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="h-3 w-3" />
              恢复默认 ({DEFAULT_WIDTH_PRESETS[editingWidthPopover.slot]}px)
            </button>
            <button
              type="button"
              onClick={() => setEditingWidthPopover(null)}
              className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              确定
            </button>
          </div>
        </div>
      ) : null}

      {/* 单选底部轻量操作胶囊（居中独享底部空间，按需点击「样式编辑」才打开微调浮窗） */}
      {selectedItems.length === 1 &&
      inspectedObj &&
      !inspectorAnchor &&
      !isDraggingCanvasItem &&
      !editingCardId &&
      !editingTextId &&
      !editingShapeId &&
      !editingStampId ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setInspectorAnchor({
                x: Math.max(20, rect.left - 80),
                y: Math.max(76, rect.top - 72),
              });
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
            style={{
              backgroundColor: 'var(--color-char-bg)',
              color: 'var(--color-char)',
            }}
          >
            样式编辑
          </button>
          <button
            type="button"
            onClick={handleCreateGroupFromSelection}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
            style={{
              backgroundColor: 'var(--color-stage-bg)',
              color: 'var(--color-stage)',
            }}
          >
            <FolderPlus className="h-3 w-3" />
            加框
          </button>
          <button
            type="button"
            onClick={() => {
              deleteObjRef(singleSelected!);
              setSelectedItems([]);
              setInspectorAnchor(null);
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium"
            style={{
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-color)',
            }}
          >
            <Trash2 className="h-3 w-3" />
            删除
          </button>
        </div>
      ) : null}

      {/* 左下角独立缩放与全览视角胶囊（参考 Excalidraw / FigJam 经典布局） */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute bottom-3.5 left-3.5 z-20 hidden items-center gap-0.5 rounded-[14px] p-1 backdrop-blur-xl md:flex"
        style={{
          backgroundColor: 'var(--bg-glass)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <button
          type="button"
          onClick={() => zoomAroundCenter(zoom * 0.85)}
          title="缩小画布"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[9px] transition-colors hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomAroundCenter(1)}
          title="点击重置缩放至 100%"
          className="inline-flex h-7 min-w-[44px] cursor-pointer items-center justify-center rounded-[9px] px-1.5 text-[11.5px] font-medium tabular-nums transition-colors hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-primary)' }}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomAroundCenter(zoom * 1.15)}
          title="放大画布"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[9px] transition-colors hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <span
          aria-hidden="true"
          className="mx-0.5 h-4 w-px"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />
        <button
          type="button"
          onClick={handleFitView}
          title="适配全览（自动居中缩放至全部画布内容）"
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[9px] transition-colors hover:bg-[var(--bg-subtle)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 右下角低打扰看板状态徽章（宽屏显示，绝不遮挡底部操作胶囊） */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute right-3.5 bottom-3.5 z-20 hidden items-center gap-2 rounded-[14px] px-3 py-1.5 text-[11.5px] backdrop-blur-xl lg:flex"
        style={{
          backgroundColor: 'var(--bg-glass)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <span
          className="max-w-[140px] truncate font-medium"
          style={{ color: 'var(--color-stage)' }}
        >
          💡 {boardName}
        </span>
        <span>·</span>
        <span className="tabular-nums">{data.cards.length} 卡片</span>
      </div>

      {/* 右键快捷菜单（支持任意图形/文字/图章/箭头/画笔/卡片/分组框删除与关联） */}
      <AnimatePresence>
        {contextMenu ? (
          <motion.div
            key="insp-ctx-menu"
            initial={{ opacity: 0, scale: 0.94, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.13 }}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-[190px] overflow-hidden rounded-[14px] p-1.5 backdrop-blur-xl"
            style={{
              left: Math.min(
                contextMenu.x,
                typeof window !== 'undefined'
                  ? window.innerWidth - 204
                  : contextMenu.x,
              ),
              top: Math.min(
                contextMenu.y,
                typeof window !== 'undefined'
                  ? window.innerHeight - 150
                  : contextMenu.y,
              ),
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              className="truncate px-2.5 py-1.5 text-[11px] font-semibold"
              style={{
                color: 'var(--text-muted)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              {contextMenu.label}
            </div>
            <div className="mt-1 flex flex-col gap-0.5">
              {contextMenu.target.kind !== 'group' &&
              contextMenu.target.kind !== 'link' &&
              contextMenu.target.kind !== 'brace' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const refs =
                        contextMenu.target.kind === 'selection'
                          ? selectedItems
                          : [contextMenu.target as CanvasObjRef];
                      handleCopySelection(refs);
                      setContextMenu(null);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Copy className="h-3.5 w-3.5" />
                      <span>复制</span>
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Ctrl+C
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const refs =
                        contextMenu.target.kind === 'selection'
                          ? selectedItems
                          : [contextMenu.target as CanvasObjRef];
                      handleDuplicateSelection(refs);
                      setContextMenu(null);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Copy className="h-3.5 w-3.5" />
                      <span>复制一份</span>
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Ctrl+D
                    </span>
                  </button>
                </>
              ) : null}

              {selectedItems.length >= 1 &&
              contextMenu.target.kind !== 'brace' &&
              contextMenu.target.kind !== 'group' &&
              contextMenu.target.kind !== 'link' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleCreateBraceFromRefs(selectedItems);
                      setContextMenu(null);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--color-lore)' }}
                  >
                    <Braces className="h-3.5 w-3.5" />
                    <span>添加大括号总结</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCreateGroupFromSelection();
                      setContextMenu(null);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                    style={{ color: 'var(--color-stage)' }}
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>加框归类</span>
                  </button>
                </>
              ) : null}

              {contextMenu.target.kind === 'selection' ? (
                <button
                  type="button"
                  onClick={() => {
                    pushUndoSnapshot(scopeKey);
                    for (const item of selectedItems) deleteObjRef(item);
                    setSelectedItems([]);
                    setContextMenu(null);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--danger-bg)]"
                  style={{ color: 'var(--danger-color)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>移除所选元素</span>
                </button>
              ) : null}

              {contextMenu.target.kind !== 'group' &&
              contextMenu.target.kind !== 'link' &&
              contextMenu.target.kind !== 'brace' &&
              contextMenu.target.kind !== 'mindmap' &&
              contextMenu.target.kind !== 'selection' ? (
                <button
                  type="button"
                  onClick={() => {
                    const t = contextMenu.target as CanvasObjRef;
                    const ax = contextMenu.x;
                    const ay = contextMenu.y;
                    setContextMenu(null);
                    setSelectedItems([t]);
                    setInspectorAnchor({ x: ax, y: ay });
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Sparkles
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--color-char)' }}
                  />
                  <span>编辑样式</span>
                </button>
              ) : null}

              {contextMenu.target.kind === 'card' ? (
                <button
                  type="button"
                  onClick={() => {
                    const cid = contextMenu.target.id;
                    setContextMenu(null);
                    setEntitySearch('');
                    setEntityCategoryFilter('all');
                    setLinkEntityCardId(cid);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--bg-subtle)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Link2
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--color-lore)' }}
                  />
                  <span>关联设定（取名与定位）</span>
                </button>
              ) : null}

              {contextMenu.target.kind !== 'selection' ? (
                <button
                  type="button"
                  onClick={() => {
                    const t = contextMenu.target;
                    setContextMenu(null);
                    pushUndoSnapshot(scopeKey);
                    if (t.kind === 'group') {
                      deleteGroup(scopeKey, t.id);
                      setSelectedGroupId(null);
                      showToast('已解散分组框（框内元素保留）');
                    } else if (t.kind === 'link') {
                      deleteLink(scopeKey, t.id);
                      showToast('已删除连线');
                    } else if (t.kind === 'brace') {
                      deleteBrace(scopeKey, t.id);
                      setSelectedBraceId(null);
                      showToast('已删除大括号总结');
                    } else if (t.kind !== 'selection') {
                      deleteObjRef(t);
                      setSelectedItems((prev) =>
                        prev.filter((x) => objKey(x) !== objKey(t)),
                      );
                      if (t.kind === 'mindmap' && selectedMindMapId === t.id) {
                        setSelectedMindMapId(null);
                      }
                      showToast('已删除所选元素');
                    }
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium hover:bg-[var(--danger-bg)]"
                  style={{ color: 'var(--danger-color)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {contextMenu.target.kind === 'group' ? '解散分组框' : '删除'}
                  </span>
                </button>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 灵感卡片单向关联设定弹窗（参考正常白板选入要素弹窗风格：分类筛选 + 搜索 + 设定头像/图标） */}
      <AnimatePresence>
        {linkEntityCardId ? (
          <motion.div
            key="insp-entity-link-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setLinkEntityCardId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'var(--bg-scrim)' }}
          >
            <motion.div
              key="insp-entity-link-dialog"
              initial={INK_MODAL_INITIAL}
              animate={INK_MODAL_ANIMATE}
              exit={INK_MODAL_EXIT}
              transition={INK_MODAL_TRANSITION}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[84vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[22px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              {/* 顶部标题区 */}
              <div
                className="flex shrink-0 items-center justify-between gap-3 px-5 py-4"
                style={{ borderBottom: '1px solid var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl"
                    style={{
                      backgroundColor: 'var(--color-lore-bg)',
                      color: 'var(--color-lore)',
                    }}
                  >
                    <Layers className="h-4 w-4" />
                  </span>
                  <div>
                    <h3
                      className="font-serif-literary m-0 text-[16px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      关联设定档案 · {boardName}
                    </h3>
                    <p
                      className="m-0 text-[11.5px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      单向同步所选设定的名称与定位，卡片内灵感正文与连线均不影响设定集
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLinkEntityCardId(null)}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 搜索 + 分类筛选栏 */}
              <div
                className="flex shrink-0 flex-col gap-2 px-5 py-3"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl px-3 py-1.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Search
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <input
                      type="text"
                      autoFocus
                      value={entitySearch}
                      onChange={(e) => setEntitySearch(e.target.value)}
                      placeholder="搜索角色、地点、修炼体系或自定义设定…"
                      className="w-full border-0 bg-transparent text-[12.5px] outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                  </div>
                  {cardMap.get(linkEntityCardId)?.linkedEntityId ? (
                    <button
                      type="button"
                      onClick={() => {
                        updateCard(scopeKey, linkEntityCardId, {
                          linkedEntityId: null,
                        });
                        setLinkEntityCardId(null);
                        showToast('已取消关联，可自由修改名称与定位');
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                      }}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      解除当前关联
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEntityCategoryFilter('all')}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor:
                        entityCategoryFilter === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                      color:
                        entityCategoryFilter === 'all'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    全部
                  </button>
                  {bookCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setEntityCategoryFilter(cat.id)}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          entityCategoryFilter === cat.id
                            ? 'var(--text-primary)'
                            : 'var(--bg-surface)',
                        color:
                          entityCategoryFilter === cat.id
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {cat.icon ? `${cat.icon} ` : ''}
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 设定档案列表（与正常白板选入要素一致的列表卡片） */}
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3.5 select-none">
                {filteredEntities.length === 0 ? (
                  <div
                    className="py-10 text-center text-[12.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    暂无匹配的设定档案
                  </div>
                ) : (
                  filteredEntities.map((ent) => {
                    const cat = resolveEntityCategory(codexMeta, ent);
                    const catSt = COLOR_TOKEN_STYLES[cat.colorToken];
                    const customIcon =
                      itemIconMap[`entity:${ent.id}`] ?? cat.icon;
                    const imgUrl = entityImageMap[ent.id];
                    const isCur =
                      cardMap.get(linkEntityCardId)?.linkedEntityId === ent.id;
                    const DefaultKindIcon =
                      ent.kind === 'character'
                        ? User
                        : ent.kind === 'location'
                          ? MapPin
                          : ent.kind === 'lore'
                            ? BookOpen
                            : Sparkles;
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => {
                          updateCard(scopeKey, linkEntityCardId, {
                            linkedEntityId: ent.id,
                            title: ent.name,
                            role: ent.summary || cat.label,
                            colorToken: mapCodexTokenToInspiration(
                              cat.colorToken,
                            ),
                            customColor: undefined,
                          });
                          setLinkEntityCardId(null);
                          showToast(`已单向关联「${ent.name}」的名称与定位`);
                        }}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                        style={{
                          backgroundColor: isCur ? catSt.bg : 'var(--bg-base)',
                          border: `1px solid ${
                            isCur ? catSt.color : 'var(--border-subtle)'
                          }`,
                        }}
                      >
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={ent.name}
                            className="h-9 w-9 shrink-0 rounded-full object-cover"
                            style={{ border: `1px solid ${catSt.color}` }}
                          />
                        ) : (
                          <span
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[15px]"
                            style={{
                              backgroundColor: catSt.bg,
                              color: catSt.color,
                            }}
                          >
                            {customIcon ? (
                              <span>{customIcon}</span>
                            ) : (
                              <DefaultKindIcon className="h-4 w-4" />
                            )}
                          </span>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="font-serif-literary truncate text-[13.5px] font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {ent.name}
                            </span>
                            <span
                              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: catSt.color,
                              }}
                            >
                              {cat.label}
                            </span>
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {ent.summary || ent.detailsMd || '设定档案'}
                          </div>
                        </div>

                        {isCur ? (
                          <span
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                            style={{
                              backgroundColor: catSt.color,
                              color: 'var(--bg-surface)',
                            }}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              {/* 底部状态条 */}
              <div
                className="flex shrink-0 items-center justify-between gap-3 px-5 py-3.5"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <span
                  className="text-[12px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  共{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {filteredEntities.length}
                  </strong>{' '}
                  条设定档案 · 点击即可绑定（也可直接从右侧栏拖入画布）
                </span>
                <button
                  type="button"
                  onClick={() => setLinkEntityCardId(null)}
                  className="cursor-pointer rounded-full px-4 py-1.5 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  关闭
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* 独立灵感连线编辑弹窗（含粗细与自定义颜色） */}
      <AnimatePresence>
        {editingLink ? (
          <motion.div
            key="ilink-edit-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setEditingLinkId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
            style={{ backgroundColor: 'var(--backdrop-scrim)' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[368px] rounded-[20px] p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3
                  className="font-serif-literary m-0 text-[15px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  编辑灵感卡片连线
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingLinkId(null)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-3">
                <input
                  type="text"
                  autoFocus
                  value={editingLink.label}
                  onChange={(e) =>
                    updateLink(scopeKey, editingLink.id, {
                      label: e.target.value,
                    })
                  }
                  placeholder="连线文案（如：情绪递进 / 下一幕）"
                  className="w-full rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'solid', label: '━━ 实线' },
                      { id: 'dashed', label: '┄┄ 虚线' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateLink(scopeKey, editingLink.id, {
                          lineStyle: opt.id,
                        })
                      }
                      className="cursor-pointer rounded-[10px] py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor:
                          editingLink.lineStyle === opt.id
                            ? 'var(--bg-subtle)'
                            : 'var(--bg-base)',
                        border: `1px solid ${
                          editingLink.lineStyle === opt.id
                            ? 'var(--text-primary)'
                            : 'var(--border-subtle)'
                        }`,
                        color: 'var(--text-primary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'end', label: '→ 单向' },
                      { id: 'start', label: '← 反向' },
                      { id: 'both', label: '↔ 双向' },
                      { id: 'none', label: '— 无箭头' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateLink(scopeKey, editingLink.id, {
                          arrowMode: opt.id,
                        })
                      }
                      className="cursor-pointer rounded-[9px] py-1.5 text-[11.5px] font-medium"
                      style={{
                        backgroundColor:
                          editingLink.arrowMode === opt.id
                            ? 'var(--bg-subtle)'
                            : 'var(--bg-base)',
                        border: `1px solid ${
                          editingLink.arrowMode === opt.id
                            ? 'var(--text-primary)'
                            : 'var(--border-subtle)'
                        }`,
                        color: 'var(--text-primary)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* 线条粗细 & 自定义颜色 */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-1 items-center gap-2 text-[11.5px]">
                    <span style={{ color: 'var(--text-muted)' }}>粗细</span>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={0.5}
                      value={editingLink.strokeWidth ?? 2}
                      onChange={(e) =>
                        updateLink(scopeKey, editingLink.id, {
                          strokeWidth: Number(e.target.value),
                        })
                      }
                      className="flex-1 cursor-pointer accent-[var(--text-primary)]"
                    />
                    <span className="tabular-nums">
                      {editingLink.strokeWidth ?? 2}px
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorPopoverCtx({
                        mode: 'link',
                        linkId: editingLink.id,
                        x: e.clientX,
                        y: e.clientY + 12,
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>线色</span>
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{
                        backgroundColor:
                          editingLink.customColor ||
                          (editingLink.lineStyle === 'dashed'
                            ? 'var(--color-fs)'
                            : 'var(--border-strong)'),
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                  </button>
                </div>

                <div className="mt-1 flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      deleteLink(scopeKey, editingLink.id);
                      setEditingLinkId(null);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[12px]"
                    style={{ color: 'var(--danger-color)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除连线
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingLinkId(null)}
                    className="cursor-pointer rounded-[10px] px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    完成
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {/* Markdown 转思维导图弹窗 */}
      <AnimatePresence>
        {mindMapImportOpen ? (
          <MindMapImportModal
            key="MindMapImportModal"
            open={mindMapImportOpen}
            onClose={() => setMindMapImportOpen(false)}
            onGenerate={handleGenerateMindMapFromMd}
          />
        ) : null}
      </AnimatePresence>
    </main>
  );
}
