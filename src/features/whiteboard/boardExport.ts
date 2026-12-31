import { invoke } from '@tauri-apps/api/core';
import { save as saveDialog } from '@tauri-apps/plugin-dialog';
import { saveSingleExportFile } from '@/features/export/exportEngine';
import { isTauriRuntime } from '@/lib/device';
import {
  resolveInspirationColor,
  type AnchorSide,
  type ArrowRoutingMode,
  type ArrowSnapBinding,
  type InspirationBoardData,
  type InspirationBraceSummary,
  type InspirationCard,
  type InspirationMindMapNode,
} from '@/stores/inspirationBoardStore';

/**
 * 零硬编码色值解析器：借助浏览器计算引擎把 CSS 变量与 color-mix() 精准解析为 Canvas/SVG 可绘制色值
 */
function createCssColorResolver(): {
  resolve: (cssColor: string) => string;
  dispose: () => void;
} {
  const cache = new Map<string, string>();
  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-9999px';
  probe.style.top = '-9999px';
  probe.style.width = '1px';
  probe.style.height = '1px';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);

  return {
    resolve: (cssColor: string): string => {
      const key = cssColor.trim();
      if (!key || key === 'transparent' || key === 'none') return 'transparent';
      const hit = cache.get(key);
      if (hit) return hit;
      probe.style.color = '';
      probe.style.color = key;
      const computed = window.getComputedStyle(probe).color || key;
      cache.set(key, computed);
      return computed;
    },
    dispose: () => {
      if (probe.parentNode) probe.parentNode.removeChild(probe);
    },
  };
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .trim();
  return (cleaned || 'inkisle_board').slice(0, 60);
}

async function saveBinaryFile(
  defaultFileName: string,
  bytes: Uint8Array,
  mimeType: string,
  filterName: string,
  extensions: string[],
): Promise<boolean> {
  if (isTauriRuntime()) {
    try {
      const selectedPath = await saveDialog({
        defaultPath: defaultFileName,
        filters: [{ name: filterName, extensions }],
      });
      if (!selectedPath) return false;
      await invoke<string>('write_export_binary', {
        path: selectedPath,
        bytes: Array.from(bytes),
      });
      return true;
    } catch {
      // 回退到浏览器下载
    }
  }
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  const blob = new Blob([ab], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = defaultFileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  return true;
}

/**
 * 读取并智能压缩用户上传/拖放/剪贴板粘贴的图片，返回可直接落盘的数据 URL 与推荐画布尺寸
 */
export async function readAndOptimizeBoardImage(
  file: Blob,
): Promise<{
  src: string;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('图片读取失败'));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('无法解析该图片格式'));
    el.src = rawDataUrl;
  });

  const nw = img.naturalWidth || 320;
  const nh = img.naturalHeight || 240;

  // 若大图超过 1600px，按比例柔和缩放保存以保持白板与数据库极致流畅
  const maxStoredSide = 1600;
  let finalSrc = rawDataUrl;
  if (
    (nw > maxStoredSide || nh > maxStoredSide) &&
    file.type !== 'image/svg+xml' &&
    file.type !== 'image/gif'
  ) {
    const ratio = Math.min(maxStoredSide / nw, maxStoredSide / nh);
    const cw = Math.max(1, Math.round(nw * ratio));
    const ch = Math.max(1, Math.round(nh * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, cw, ch);
      const outMime =
        file.type === 'image/png' || file.type === 'image/webp'
          ? 'image/png'
          : 'image/jpeg';
      finalSrc = canvas.toDataURL(outMime, 0.88);
    }
  }

  // 画布默认展示尺寸（最大 380px 宽/高，保持清晰舒适）
  const maxCanvasSide = 360;
  const displayScale = Math.min(1, maxCanvasSide / Math.max(nw, nh));
  const width = Math.max(88, Math.round(nw * displayScale));
  const height = Math.max(64, Math.round(nh * displayScale));
  return { src: finalSrc, width, height, naturalWidth: nw, naturalHeight: nh };
}

function getRectAnchor(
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

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      if (lines.length >= maxLines) return lines.slice(0, maxLines);
      continue;
    }
    let cur = '';
    for (const ch of para) {
      const next = cur + ch;
      if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) return lines.slice(0, maxLines);
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length >= maxLines) return lines.slice(0, maxLines);
  }
  return lines;
}

export function buildCurlyBraceSvgPath(
  x: number,
  topY: number,
  bottomY: number,
  side: 'right' | 'left',
  depth = 16,
): string {
  const dir = side === 'right' ? 1 : -1;
  const h = Math.max(24, bottomY - topY);
  const midY = (topY + bottomY) / 2;
  const tipX = x + dir * depth;
  const midX = x + dir * (depth * 0.48);
  const r = Math.min(12, h * 0.2);
  return [
    `M ${x.toFixed(1)} ${topY.toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${topY.toFixed(1)} ${midX.toFixed(1)} ${(topY + r).toFixed(1)}`,
    `L ${midX.toFixed(1)} ${(midY - r).toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${tipX.toFixed(1)} ${midY.toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${midX.toFixed(1)} ${(midY + r).toFixed(1)}`,
    `L ${midX.toFixed(1)} ${(bottomY - r).toFixed(1)}`,
    `Q ${midX.toFixed(1)} ${bottomY.toFixed(1)} ${x.toFixed(1)} ${bottomY.toFixed(1)}`,
  ].join(' ');
}

function drawArrowHeadCanvas(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
  color: string,
): void {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const a1 = angle - Math.PI / 6.8;
  const a2 = angle + Math.PI / 6.8;
  const p1x = toX - size * Math.cos(a1);
  const p1y = toY - size * Math.sin(a1);
  const p2x = toX - size * Math.cos(a2);
  const p2y = toY - size * Math.sin(a2);
  const notch = size * 0.72;
  const nx = toX - notch * Math.cos(angle);
  const ny = toY - notch * Math.sin(angle);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  ctx.lineTo(toX, toY);
  ctx.lineTo(p2x, p2y);
  ctx.lineTo(nx, ny);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function resolveBindingForExport(
  data: InspirationBoardData,
  binding?: ArrowSnapBinding | null,
): { x: number; y: number } | null {
  if (!binding) return null;
  if (binding.targetKind === 'card') {
    const c = data.cards.find((x) => x.id === binding.targetId);
    return c ? getRectAnchor(c.x, c.y, c.width, c.height, binding.side) : null;
  }
  if (binding.targetKind === 'shape') {
    const s = data.shapes.find((x) => x.id === binding.targetId);
    return s ? getRectAnchor(s.x, s.y, s.width, s.height, binding.side) : null;
  }
  if (binding.targetKind === 'mindmap') {
    const m = (data.mindMaps ?? []).find((x) => x.id === binding.targetId);
    return m ? getRectAnchor(m.x, m.y, m.width, m.height, binding.side) : null;
  }
  if (binding.targetKind === 'image') {
    const im = (data.images ?? []).find((x) => x.id === binding.targetId);
    return im
      ? getRectAnchor(im.x, im.y, im.width, im.height, binding.side)
      : null;
  }
  if (binding.targetKind === 'text') {
    const t = data.texts.find((x) => x.id === binding.targetId);
    if (!t) return null;
    const w = Math.max(72, t.text.length * t.fontSize * 0.72);
    const h = t.fontSize * 1.6;
    return getRectAnchor(t.x, t.y, w, h, binding.side);
  }
  if (binding.targetKind === 'stamp') {
    const st = data.stamps.find((x) => x.id === binding.targetId);
    if (!st) return null;
    const sc = st.scale ?? 1;
    const w = (st.label.length * 14 + 48) * sc;
    const h = 34 * sc;
    return getRectAnchor(st.x, st.y, w, h, binding.side);
  }
  return null;
}

export function computeBraceBounds(
  data: InspirationBoardData,
  brace: InspirationBraceSummary,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const ref of brace.targetRefs) {
    if (ref.kind === 'mindmap') {
      const m = (data.mindMaps ?? []).find((x) => x.id === ref.id);
      if (m) rects.push({ x: m.x, y: m.y, w: m.width, h: m.height });
    } else if (ref.kind === 'card') {
      const c = data.cards.find((x) => x.id === ref.id);
      if (c) rects.push({ x: c.x, y: c.y, w: c.width, h: c.height });
    } else if (ref.kind === 'shape') {
      const s = data.shapes.find((x) => x.id === ref.id);
      if (s) rects.push({ x: s.x, y: s.y, w: s.width, h: s.height });
    } else if (ref.kind === 'image') {
      const im = (data.images ?? []).find((x) => x.id === ref.id);
      if (im) rects.push({ x: im.x, y: im.y, w: im.width, h: im.height });
    } else if (ref.kind === 'text') {
      const t = data.texts.find((x) => x.id === ref.id);
      if (t) {
        rects.push({
          x: t.x,
          y: t.y,
          w: Math.max(72, t.text.length * t.fontSize * 0.72),
          h: t.fontSize * 1.6,
        });
      }
    } else if (ref.kind === 'stamp') {
      const st = data.stamps.find((x) => x.id === ref.id);
      if (st) {
        const sc = st.scale ?? 1;
        rects.push({
          x: st.x,
          y: st.y,
          w: (st.label.length * 14 + 48) * sc,
          h: 34 * sc,
        });
      }
    }
  }
  if (rects.length === 0) return null;
  return {
    minX: Math.min(...rects.map((r) => r.x)),
    minY: Math.min(...rects.map((r) => r.y)),
    maxX: Math.max(...rects.map((r) => r.x + r.w)),
    maxY: Math.max(...rects.map((r) => r.y + r.h)),
  };
}

function computeInspirationBounds(data: InspirationBoardData): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const g of data.groups ?? []) {
    boxes.push({ x1: g.x, y1: g.y, x2: g.x + g.width, y2: g.y + g.height });
  }
  for (const c of data.cards) {
    boxes.push({ x1: c.x, y1: c.y, x2: c.x + c.width, y2: c.y + c.height });
  }
  for (const s of data.shapes) {
    boxes.push({ x1: s.x, y1: s.y, x2: s.x + s.width, y2: s.y + s.height });
  }
  for (const im of data.images ?? []) {
    boxes.push({ x1: im.x, y1: im.y, x2: im.x + im.width, y2: im.y + im.height });
  }
  for (const m of data.mindMaps ?? []) {
    boxes.push({ x1: m.x, y1: m.y, x2: m.x + m.width, y2: m.y + m.height });
  }
  for (const a of data.arrows) {
    const p1 = resolveBindingForExport(data, a.startBinding) ?? {
      x: a.x1,
      y: a.y1,
    };
    const p2 = resolveBindingForExport(data, a.endBinding) ?? {
      x: a.x2,
      y: a.y2,
    };
    boxes.push({
      x1: Math.min(p1.x, p2.x) - 16,
      y1: Math.min(p1.y, p2.y) - 16,
      x2: Math.max(p1.x, p2.x) + 16,
      y2: Math.max(p1.y, p2.y) + 16,
    });
  }
  for (const sk of data.strokes) {
    if (sk.points.length === 0) continue;
    const xs = sk.points.map((p) => p.x);
    const ys = sk.points.map((p) => p.y);
    boxes.push({
      x1: Math.min(...xs) - 8,
      y1: Math.min(...ys) - 8,
      x2: Math.max(...xs) + 8,
      y2: Math.max(...ys) + 8,
    });
  }
  for (const t of data.texts) {
    const w = Math.max(80, t.text.length * t.fontSize * 0.85);
    const h = t.fontSize * 1.8;
    boxes.push({ x1: t.x, y1: t.y, x2: t.x + w, y2: t.y + h });
  }
  for (const st of data.stamps) {
    const sc = st.scale ?? 1;
    boxes.push({
      x1: st.x,
      y1: st.y,
      x2: st.x + (st.label.length * 14 + 54) * sc,
      y2: st.y + 38 * sc,
    });
  }
  for (const b of data.braces ?? []) {
    const bb = computeBraceBounds(data, b);
    if (!bb) continue;
    const lblW = Math.max(96, b.label.length * 15 + 36);
    if (b.side === 'right') {
      boxes.push({
        x1: bb.minX,
        y1: bb.minY,
        x2: bb.maxX + 34 + lblW,
        y2: bb.maxY,
      });
    } else {
      boxes.push({
        x1: bb.minX - 34 - lblW,
        y1: bb.minY,
        x2: bb.maxX,
        y2: bb.maxY,
      });
    }
  }
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((b) => b.x1)),
    minY: Math.min(...boxes.map((b) => b.y1)),
    maxX: Math.max(...boxes.map((b) => b.x2)),
    maxY: Math.max(...boxes.map((b) => b.y2)),
  };
}

/**
 * 导出灵感白板为高清 PNG 图片（2x Retina，支持透明或带画布底色）
 */
export async function exportInspirationBoardToPng(params: {
  boardName: string;
  data: InspirationBoardData;
  backgroundColor: string;
  transparentBg?: boolean;
  resolveCardText?: (card: InspirationCard) => { title: string; role: string };
}): Promise<boolean> {
  const { boardName, data, backgroundColor, transparentBg = false } = params;
  const bounds = computeInspirationBounds(data);
  if (!bounds) {
    throw new Error('当前白板尚无内容可导出');
  }

  const colorHelper = createCssColorResolver();
  const resolveColor = colorHelper.resolve;
  const pad = 56;
  const worldW = Math.max(240, Math.ceil(bounds.maxX - bounds.minX + pad * 2));
  const worldH = Math.max(200, Math.ceil(bounds.maxY - bounds.minY + pad * 2));
  const scale = Math.min(2, 4200 / Math.max(worldW, worldH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(worldW * scale);
  canvas.height = Math.round(worldH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布渲染引擎初始化失败');

  ctx.scale(scale, scale);

  if (!transparentBg) {
    ctx.fillStyle = resolveColor(backgroundColor);
    ctx.fillRect(0, 0, worldW, worldH);
  }

  ctx.save();
  ctx.translate(-bounds.minX + pad, -bounds.minY + pad);

  const textPrimary = resolveColor('var(--text-primary)');
  const textSecondary = resolveColor('var(--text-secondary)');
  const bgSurface = resolveColor('var(--bg-surface)');
  const borderSubtle = resolveColor('var(--border-subtle)');
  const borderStrong = resolveColor('var(--border-strong)');
  const colorFs = resolveColor('var(--color-fs)');
  const sansFont =
    'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
  const serifFont =
    '"Noto Serif SC", "Songti SC", Georgia, "Microsoft YaHei", serif';

  // 1. 分组框
  for (const grp of data.groups ?? []) {
    const col = resolveInspirationColor(grp.colorToken, grp.customColor);
    const strokeC = resolveColor(col.color);
    const fillC = resolveColor(col.bg);
    ctx.save();
    drawRoundedRectPath(ctx, grp.x, grp.y, grp.width, grp.height, 20);
    ctx.fillStyle = fillC;
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = strokeC;
    ctx.font = `600 13px ${serifFont}`;
    ctx.fillText(grp.title, grp.x + 14, grp.y + 22);
    ctx.restore();
  }

  // 2. 导入图片（并行预加载）
  const loadedImgs = new Map<string, HTMLImageElement>();
  await Promise.all(
    (data.images ?? []).map(
      (im) =>
        new Promise<void>((resolve) => {
          const el = new Image();
          el.onload = () => {
            loadedImgs.set(im.id, el);
            resolve();
          };
          el.onerror = () => resolve();
          el.src = im.src;
        }),
    ),
  );
  for (const im of data.images ?? []) {
    const el = loadedImgs.get(im.id);
    if (!el) continue;
    ctx.save();
    ctx.globalAlpha = im.opacity ?? 1;
    drawRoundedRectPath(
      ctx,
      im.x,
      im.y,
      im.width,
      im.height,
      im.borderRadius ?? 12,
    );
    ctx.clip();
    ctx.drawImage(el, im.x, im.y, im.width, im.height);
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(
      ctx,
      im.x,
      im.y,
      im.width,
      im.height,
      im.borderRadius ?? 12,
    );
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (im.caption) {
      ctx.fillStyle = textSecondary;
      ctx.font = `500 11.5px ${sansFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(im.caption, im.x + im.width / 2, im.y + im.height + 16);
    }
    ctx.restore();
  }

  // 3. 矢量图形
  for (const sh of data.shapes) {
    const col = resolveInspirationColor(sh.colorToken, sh.customColor);
    const strokeC = resolveColor(col.color);
    const fillC = resolveColor(col.bg);
    ctx.save();
    ctx.strokeStyle = strokeC;
    ctx.fillStyle = fillC;
    ctx.lineWidth = sh.strokeWidth ?? 2;
    if (sh.dashed) ctx.setLineDash([6, 4]);
    if (sh.kind === 'rect') {
      drawRoundedRectPath(ctx, sh.x, sh.y, sh.width, sh.height, 14);
    } else if (sh.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(
        sh.x + sh.width / 2,
        sh.y + sh.height / 2,
        sh.width / 2,
        sh.height / 2,
        0,
        0,
        Math.PI * 2,
      );
    } else {
      ctx.beginPath();
      ctx.moveTo(sh.x + sh.width / 2, sh.y);
      ctx.lineTo(sh.x + sh.width, sh.y + sh.height / 2);
      ctx.lineTo(sh.x + sh.width / 2, sh.y + sh.height);
      ctx.lineTo(sh.x, sh.y + sh.height / 2);
      ctx.closePath();
    }
    if (sh.filled) ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (sh.label) {
      ctx.fillStyle = strokeC;
      ctx.font = `500 13px ${serifFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sh.label, sh.x + sh.width / 2, sh.y + sh.height / 2);
    }
    ctx.restore();
  }

  // 4. 自由画笔
  for (const st of data.strokes) {
    if (st.points.length < 2) continue;
    const col = resolveInspirationColor(st.colorToken, st.customColor);
    ctx.save();
    ctx.strokeStyle = resolveColor(col.color);
    ctx.lineWidth = st.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(st.points[0]!.x, st.points[0]!.y);
    for (let i = 1; i < st.points.length - 1; i += 1) {
      const mx = (st.points[i]!.x + st.points[i + 1]!.x) / 2;
      const my = (st.points[i]!.y + st.points[i + 1]!.y) / 2;
      ctx.quadraticCurveTo(st.points[i]!.x, st.points[i]!.y, mx, my);
    }
    const last = st.points[st.points.length - 1]!;
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }

  // 5. 自由箭头
  for (const ar of data.arrows) {
    const col = resolveInspirationColor(ar.colorToken, ar.customColor);
    const strokeC = resolveColor(col.color);
    const p1 = resolveBindingForExport(data, ar.startBinding) ?? {
      x: ar.x1,
      y: ar.y1,
    };
    const p2 = resolveBindingForExport(data, ar.endBinding) ?? {
      x: ar.x2,
      y: ar.y2,
    };
    const sw = ar.strokeWidth ?? 2;
    const headSize = ar.headSize ?? Math.max(12, sw * 3.1 + 7);
    const routing: ArrowRoutingMode = ar.routing ?? 'straight';

    ctx.save();
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (ar.dashed) ctx.setLineDash([7, 5]);

    let endFromX = p1.x;
    let endFromY = p1.y;
    let startFromX = p2.x;
    let startFromY = p2.y;

    ctx.beginPath();
    if (routing === 'curved') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 1;
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const defaultBend = Math.min(96, Math.max(28, dist * 0.22));
      const cx = ar.curveOffset
        ? midX + ar.curveOffset.dx
        : midX + (-dy / dist) * defaultBend;
      const cy = ar.curveOffset
        ? midY + ar.curveOffset.dy
        : midY + (dx / dist) * defaultBend;
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(cx, cy, p2.x, p2.y);
      endFromX = cx;
      endFromY = cy;
      startFromX = cx;
      startFromY = cy;
    } else if (routing === 'elbow') {
      const horizFirst = Math.abs(p2.x - p1.x) >= Math.abs(p2.y - p1.y);
      if (horizFirst) {
        const bendX = (p1.x + p2.x) / 2 + (ar.curveOffset?.dx ?? 0);
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(bendX, p1.y);
        ctx.lineTo(bendX, p2.y);
        ctx.lineTo(p2.x, p2.y);
        endFromX = bendX;
        endFromY = p2.y;
        startFromX = bendX;
        startFromY = p1.y;
      } else {
        const bendY = (p1.y + p2.y) / 2 + (ar.curveOffset?.dy ?? 0);
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p1.x, bendY);
        ctx.lineTo(p2.x, bendY);
        ctx.lineTo(p2.x, p2.y);
        endFromX = p2.x;
        endFromY = bendY;
        startFromX = p1.x;
        startFromY = bendY;
      }
    } else {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (ar.arrowMode === 'end' || ar.arrowMode === 'both') {
      drawArrowHeadCanvas(ctx, endFromX, endFromY, p2.x, p2.y, headSize, strokeC);
    }
    if (ar.arrowMode === 'start' || ar.arrowMode === 'both') {
      drawArrowHeadCanvas(
        ctx,
        startFromX,
        startFromY,
        p1.x,
        p1.y,
        headSize,
        strokeC,
      );
    }
    ctx.restore();
  }

  // 6. 卡片连线
  const cardById = new Map(data.cards.map((c) => [c.id, c]));
  for (const lk of data.links) {
    const src = cardById.get(lk.sourceCardId);
    const tgt = cardById.get(lk.targetCardId);
    if (!src || !tgt) continue;
    const sSide = lk.sourceHandle ?? 'right';
    const tSide = lk.targetHandle ?? 'left';
    const sp = getRectAnchor(src.x, src.y, src.width, src.height, sSide);
    const tp = getRectAnchor(tgt.x, tgt.y, tgt.width, tgt.height, tSide);
    const dist = Math.hypot(tp.x - sp.x, tp.y - sp.y);
    const off = Math.max(44, Math.min(180, dist * 0.42));
    const sn =
      sSide === 'top'
        ? { dx: 0, dy: -1 }
        : sSide === 'bottom'
          ? { dx: 0, dy: 1 }
          : sSide === 'left'
            ? { dx: -1, dy: 0 }
            : { dx: 1, dy: 0 };
    const tn =
      tSide === 'top'
        ? { dx: 0, dy: -1 }
        : tSide === 'bottom'
          ? { dx: 0, dy: 1 }
          : tSide === 'left'
            ? { dx: -1, dy: 0 }
            : { dx: 1, dy: 0 };
    const c1x = sp.x + sn.dx * off;
    const c1y = sp.y + sn.dy * off;
    const c2x = tp.x + tn.dx * off;
    const c2y = tp.y + tn.dy * off;
    const strokeC = lk.customColor
      ? resolveColor(lk.customColor)
      : lk.lineStyle === 'dashed'
        ? colorFs
        : borderStrong;
    ctx.save();
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = lk.strokeWidth ?? 2;
    if (lk.lineStyle === 'dashed') ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tp.x, tp.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (lk.arrowMode === 'end' || lk.arrowMode === 'both') {
      drawArrowHeadCanvas(ctx, c2x, c2y, tp.x, tp.y, 12, strokeC);
    }
    if (lk.arrowMode === 'start' || lk.arrowMode === 'both') {
      drawArrowHeadCanvas(ctx, c1x, c1y, sp.x, sp.y, 12, strokeC);
    }
    if (lk.label) {
      const mx = 0.125 * sp.x + 0.375 * c1x + 0.375 * c2x + 0.125 * tp.x;
      const my = 0.125 * sp.y + 0.375 * c1y + 0.375 * c2y + 0.125 * tp.y;
      ctx.font = `500 11px ${sansFont}`;
      const lw = ctx.measureText(lk.label).width + 16;
      drawRoundedRectPath(ctx, mx - lw / 2, my - 10, lw, 20, 10);
      ctx.fillStyle = bgSurface;
      ctx.fill();
      ctx.strokeStyle = borderSubtle;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = textSecondary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lk.label, mx, my);
    }
    ctx.restore();
  }

  // 7. 思维导图连线与节点
  const mmNodes = data.mindMaps ?? [];
  const mmById = new Map<string, InspirationMindMapNode>(
    mmNodes.map((n) => [n.id, n]),
  );
  const isMmHidden = (node: InspirationMindMapNode): boolean => {
    let pid = node.parentId;
    let g = 0;
    while (pid && g < 40) {
      const p = mmById.get(pid);
      if (!p) break;
      if (p.collapsed) return true;
      pid = p.parentId;
      g += 1;
    }
    return false;
  };
  const visibleMm = mmNodes.filter((n) => !isMmHidden(n));

  for (const node of visibleMm) {
    if (!node.parentId) continue;
    const parent = mmById.get(node.parentId);
    if (!parent) continue;
    const rootNode = mmById.get(node.rootId);
    const dir = rootNode?.layoutDir ?? 'right';
    const bStyle = rootNode?.branchLineStyle ?? 'curve';
    const col = resolveInspirationColor(node.colorToken, node.customColor);
    ctx.save();
    ctx.strokeStyle = resolveColor(col.color);
    ctx.lineWidth = parent.parentId === null ? 2.4 : 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (dir === 'down') {
      const sx = parent.x + parent.width / 2;
      const sy = parent.y + parent.height;
      const tx = node.x + node.width / 2;
      const ty = node.y;
      const cy = (sy + ty) / 2;
      ctx.moveTo(sx, sy);
      if (bStyle === 'ortho') {
        ctx.lineTo(sx, cy);
        ctx.lineTo(tx, cy);
        ctx.lineTo(tx, ty);
      } else {
        ctx.bezierCurveTo(sx, cy, tx, cy, tx, ty);
      }
    } else {
      const isLeft = node.x + node.width / 2 < parent.x + parent.width / 2;
      const sx = isLeft ? parent.x : parent.x + parent.width;
      const sy = parent.y + parent.height / 2;
      const tx = isLeft ? node.x + node.width : node.x;
      const ty = node.y + node.height / 2;
      ctx.moveTo(sx, sy);
      if (bStyle === 'ortho') {
        const midX = (sx + tx) / 2;
        ctx.lineTo(midX, sy);
        ctx.lineTo(midX, ty);
        ctx.lineTo(tx, ty);
      } else {
        const dx = Math.max(28, Math.abs(tx - sx) * 0.48);
        const c1x = isLeft ? sx - dx : sx + dx;
        const c2x = isLeft ? tx + dx : tx - dx;
        ctx.bezierCurveTo(c1x, sy, c2x, ty, tx, ty);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  for (const node of visibleMm) {
    const isRoot = node.parentId === null;
    const col = resolveInspirationColor(node.colorToken, node.customColor);
    const strokeC = resolveColor(col.color);
    const fillBg = resolveColor(col.bg);
    const styleKind = node.nodeStyle ?? 'card';
    const fontSize = node.fontSize ?? (isRoot ? 15 : 13);
    const txtColor = node.textColor
      ? resolveColor(node.textColor)
      : isRoot && styleKind !== 'underline'
        ? bgSurface
        : textPrimary;

    ctx.save();
    if (styleKind === 'underline') {
      ctx.beginPath();
      ctx.moveTo(node.x, node.y + node.height);
      ctx.lineTo(node.x + node.width, node.y + node.height);
      ctx.strokeStyle = strokeC;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      drawRoundedRectPath(ctx, node.x, node.y, node.width, node.height, 12);
      ctx.fillStyle =
        styleKind === 'filled'
          ? isRoot
            ? strokeC
            : fillBg
          : isRoot
            ? textPrimary
            : bgSurface;
      ctx.fill();
      ctx.strokeStyle =
        isRoot && styleKind === 'card' ? textPrimary : strokeC;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.fillStyle = txtColor;
    ctx.font = `${node.bold ? 700 : isRoot ? 600 : 500} ${fontSize}px ${isRoot ? serifFont : sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fullText = `${node.icon ? `${node.icon} ` : ''}${node.text || '未命名节点'}`;
    ctx.fillText(
      fullText,
      node.x + node.width / 2,
      node.y + node.height / 2 - (node.note ? 6 : 0),
    );
    if (node.note) {
      ctx.font = `400 10.5px ${sansFont}`;
      ctx.globalAlpha = 0.78;
      ctx.fillText(node.note, node.x + node.width / 2, node.y + node.height / 2 + 10);
    }
    ctx.restore();
  }

  // 8. 大括号总结（Brace Summary）
  for (const brace of data.braces ?? []) {
    const bb = computeBraceBounds(data, brace);
    if (!bb) continue;
    const col = resolveInspirationColor(brace.colorToken, brace.customColor);
    const strokeC = resolveColor(col.color);
    const braceX = brace.side === 'right' ? bb.maxX + 10 : bb.minX - 10;
    const path2d = new Path2D(
      buildCurlyBraceSvgPath(braceX, bb.minY + 4, bb.maxY - 4, brace.side, 18),
    );
    ctx.save();
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke(path2d);
    const midY = (bb.minY + bb.maxY) / 2;
    const textX = brace.side === 'right' ? braceX + 26 : braceX - 26;
    ctx.fillStyle = strokeC;
    ctx.font = `600 ${brace.fontSize ?? 13.5}px ${serifFont}`;
    ctx.textAlign = brace.side === 'right' ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(brace.label || '概括总结', textX, midY);
    ctx.restore();
  }

  // 9. 灵感卡片
  for (const card of data.cards) {
    const col = resolveInspirationColor(card.colorToken, card.customColor);
    const accentC = resolveColor(col.color);
    const resolved = params.resolveCardText?.(card) ?? {
      title: card.title,
      role: card.role,
    };
    ctx.save();
    drawRoundedRectPath(ctx, card.x, card.y, card.width, card.height, 16);
    ctx.fillStyle = bgSurface;
    ctx.fill();
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = textPrimary;
    ctx.font = `600 14.5px ${serifFont}`;
    ctx.fillText(resolved.title, card.x + 14, card.y + 30, card.width - 28);

    if (resolved.role) {
      ctx.fillStyle = accentC;
      ctx.font = `500 11px ${sansFont}`;
      ctx.fillText(resolved.role, card.x + 14, card.y + 48, card.width - 28);
    }

    if (card.content) {
      ctx.fillStyle = textSecondary;
      ctx.font = `400 12px ${sansFont}`;
      const maxLines = Math.max(1, Math.floor((card.height - 68) / 18));
      const lines = wrapCanvasText(
        ctx,
        card.content,
        card.width - 28,
        maxLines,
      );
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, card.x + 14, card.y + 70 + idx * 18);
      });
    }
    ctx.restore();
  }

  // 10. 自由文字
  for (const tx of data.texts) {
    const col = resolveInspirationColor(tx.colorToken, tx.customColor);
    ctx.save();
    ctx.fillStyle = resolveColor(col.color);
    ctx.font = `500 ${tx.fontSize}px ${serifFont}`;
    ctx.textBaseline = 'top';
    ctx.fillText(tx.text, tx.x + 6, tx.y + 4);
    ctx.restore();
  }

  // 11. 灵感图章
  for (const st of data.stamps) {
    const col = resolveInspirationColor(st.colorToken, st.customColor);
    const strokeC = resolveColor(col.color);
    const fillC = resolveColor(col.bg);
    const sc = st.scale ?? 1;
    const textStr = `${st.emoji} ${st.label}`;
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.scale(sc, sc);
    ctx.font = `600 12px ${sansFont}`;
    const w = ctx.measureText(textStr).width + 24;
    drawRoundedRectPath(ctx, 0, 0, w, 30, 15);
    ctx.fillStyle = fillC;
    ctx.fill();
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = strokeC;
    ctx.textBaseline = 'middle';
    ctx.fillText(textStr, 12, 15);
    ctx.restore();
  }

  ctx.restore();
  colorHelper.dispose();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) throw new Error('生成 PNG 图片失败');
  const buf = new Uint8Array(await blob.arrayBuffer());
  return saveBinaryFile(
    `${sanitizeFileName(boardName)}.png`,
    buf,
    'image/png',
    'PNG 高清图片',
    ['png'],
  );
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 导出灵感白板为可无限缩放的矢量 SVG
 */
export async function exportInspirationBoardToSvg(params: {
  boardName: string;
  data: InspirationBoardData;
  backgroundColor: string;
  transparentBg?: boolean;
  resolveCardText?: (card: InspirationCard) => { title: string; role: string };
}): Promise<boolean> {
  const { boardName, data, backgroundColor, transparentBg = false } = params;
  const bounds = computeInspirationBounds(data);
  if (!bounds) {
    throw new Error('当前白板尚无内容可导出');
  }
  const colorHelper = createCssColorResolver();
  const resolveColor = colorHelper.resolve;
  const pad = 56;
  const w = Math.max(240, Math.ceil(bounds.maxX - bounds.minX + pad * 2));
  const h = Math.max(200, Math.ceil(bounds.maxY - bounds.minY + pad * 2));
  const ox = -bounds.minX + pad;
  const oy = -bounds.minY + pad;

  const textPrimary = resolveColor('var(--text-primary)');
  const textSecondary = resolveColor('var(--text-secondary)');
  const bgSurface = resolveColor('var(--bg-surface)');
  const borderSubtle = resolveColor('var(--border-subtle)');

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  );
  if (!transparentBg) {
    parts.push(
      `<rect width="${w}" height="${h}" fill="${escapeXml(resolveColor(backgroundColor))}" />`,
    );
  }
  parts.push(`<g transform="translate(${ox.toFixed(1)}, ${oy.toFixed(1)})">`);

  for (const grp of data.groups ?? []) {
    const col = resolveInspirationColor(grp.colorToken, grp.customColor);
    parts.push(
      `<rect x="${grp.x}" y="${grp.y}" width="${grp.width}" height="${grp.height}" rx="20" fill="${escapeXml(resolveColor(col.bg))}" stroke="${escapeXml(resolveColor(col.color))}" stroke-width="1.6" stroke-dasharray="7 5" />`,
    );
    parts.push(
      `<text x="${grp.x + 14}" y="${grp.y + 22}" fill="${escapeXml(resolveColor(col.color))}" font-size="13" font-weight="600">${escapeXml(grp.title)}</text>`,
    );
  }

  for (const im of data.images ?? []) {
    parts.push(
      `<image href="${escapeXml(im.src)}" x="${im.x}" y="${im.y}" width="${im.width}" height="${im.height}" preserveAspectRatio="none" opacity="${im.opacity ?? 1}" />`,
    );
  }

  for (const sh of data.shapes) {
    const col = resolveInspirationColor(sh.colorToken, sh.customColor);
    const fillAttr = sh.filled ? escapeXml(resolveColor(col.bg)) : 'none';
    const strokeAttr = escapeXml(resolveColor(col.color));
    const dashAttr = sh.dashed ? ' stroke-dasharray="6 4"' : '';
    if (sh.kind === 'rect') {
      parts.push(
        `<rect x="${sh.x}" y="${sh.y}" width="${sh.width}" height="${sh.height}" rx="14" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${sh.strokeWidth ?? 2}"${dashAttr} />`,
      );
    } else if (sh.kind === 'ellipse') {
      parts.push(
        `<ellipse cx="${sh.x + sh.width / 2}" cy="${sh.y + sh.height / 2}" rx="${sh.width / 2}" ry="${sh.height / 2}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${sh.strokeWidth ?? 2}"${dashAttr} />`,
      );
    } else {
      parts.push(
        `<polygon points="${sh.x + sh.width / 2},${sh.y} ${sh.x + sh.width},${sh.y + sh.height / 2} ${sh.x + sh.width / 2},${sh.y + sh.height} ${sh.x},${sh.y + sh.height / 2}" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${sh.strokeWidth ?? 2}"${dashAttr} />`,
      );
    }
    if (sh.label) {
      parts.push(
        `<text x="${sh.x + sh.width / 2}" y="${sh.y + sh.height / 2}" text-anchor="middle" dominant-baseline="central" fill="${strokeAttr}" font-size="13">${escapeXml(sh.label)}</text>`,
      );
    }
  }

  for (const st of data.strokes) {
    if (st.points.length < 2) continue;
    const col = resolveInspirationColor(st.colorToken, st.customColor);
    const d = st.points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    parts.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(resolveColor(col.color))}" stroke-width="${st.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`,
    );
  }

  for (const ar of data.arrows) {
    const col = resolveInspirationColor(ar.colorToken, ar.customColor);
    const strokeAttr = escapeXml(resolveColor(col.color));
    const p1 = resolveBindingForExport(data, ar.startBinding) ?? {
      x: ar.x1,
      y: ar.y1,
    };
    const p2 = resolveBindingForExport(data, ar.endBinding) ?? {
      x: ar.x2,
      y: ar.y2,
    };
    const dashAttr = ar.dashed ? ' stroke-dasharray="7 5"' : '';
    parts.push(
      `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${strokeAttr}" stroke-width="${ar.strokeWidth ?? 2}" stroke-linecap="round"${dashAttr} />`,
    );
  }

  const mmNodes = data.mindMaps ?? [];
  const mmById = new Map(mmNodes.map((n) => [n.id, n]));
  for (const node of mmNodes) {
    if (!node.parentId) continue;
    const parent = mmById.get(node.parentId);
    if (!parent) continue;
    const col = resolveInspirationColor(node.colorToken, node.customColor);
    const isLeft = node.x + node.width / 2 < parent.x + parent.width / 2;
    const sx = isLeft ? parent.x : parent.x + parent.width;
    const sy = parent.y + parent.height / 2;
    const tx = isLeft ? node.x + node.width : node.x;
    const ty = node.y + node.height / 2;
    const dx = Math.max(28, Math.abs(tx - sx) * 0.48);
    const c1x = isLeft ? sx - dx : sx + dx;
    const c2x = isLeft ? tx + dx : tx - dx;
    parts.push(
      `<path d="M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}" fill="none" stroke="${escapeXml(resolveColor(col.color))}" stroke-width="2" stroke-linecap="round" />`,
    );
  }

  for (const node of mmNodes) {
    const isRoot = node.parentId === null;
    const col = resolveInspirationColor(node.colorToken, node.customColor);
    const strokeC = escapeXml(resolveColor(col.color));
    const fillC = escapeXml(
      node.nodeStyle === 'underline'
        ? 'none'
        : node.nodeStyle === 'filled'
          ? resolveColor(isRoot ? col.color : col.bg)
          : isRoot
            ? textPrimary
            : bgSurface,
    );
    const txtC = escapeXml(
      node.textColor
        ? resolveColor(node.textColor)
        : isRoot && node.nodeStyle !== 'underline'
          ? bgSurface
          : textPrimary,
    );
    if (node.nodeStyle === 'underline') {
      parts.push(
        `<line x1="${node.x}" y1="${node.y + node.height}" x2="${node.x + node.width}" y2="${node.y + node.height}" stroke="${strokeC}" stroke-width="2.5" />`,
      );
    } else {
      parts.push(
        `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="12" fill="${fillC}" stroke="${strokeC}" stroke-width="1.6" />`,
      );
    }
    parts.push(
      `<text x="${node.x + node.width / 2}" y="${node.y + node.height / 2}" text-anchor="middle" dominant-baseline="central" fill="${txtC}" font-size="${node.fontSize ?? (isRoot ? 15 : 13)}" font-weight="${node.bold ? 700 : 500}">${escapeXml(`${node.icon ? `${node.icon} ` : ''}${node.text}`)}</text>`,
    );
  }

  for (const brace of data.braces ?? []) {
    const bb = computeBraceBounds(data, brace);
    if (!bb) continue;
    const col = resolveInspirationColor(brace.colorToken, brace.customColor);
    const strokeC = escapeXml(resolveColor(col.color));
    const braceX = brace.side === 'right' ? bb.maxX + 10 : bb.minX - 10;
    const d = buildCurlyBraceSvgPath(
      braceX,
      bb.minY + 4,
      bb.maxY - 4,
      brace.side,
      18,
    );
    parts.push(
      `<path d="${d}" fill="none" stroke="${strokeC}" stroke-width="2.2" stroke-linecap="round" />`,
    );
    const textX = brace.side === 'right' ? braceX + 26 : braceX - 26;
    const anchor = brace.side === 'right' ? 'start' : 'end';
    parts.push(
      `<text x="${textX}" y="${(bb.minY + bb.maxY) / 2}" text-anchor="${anchor}" dominant-baseline="central" fill="${strokeC}" font-size="${brace.fontSize ?? 13.5}" font-weight="600">${escapeXml(brace.label)}</text>`,
    );
  }

  for (const card of data.cards) {
    const col = resolveInspirationColor(card.colorToken, card.customColor);
    const resolved = params.resolveCardText?.(card) ?? {
      title: card.title,
      role: card.role,
    };
    parts.push(
      `<rect x="${card.x}" y="${card.y}" width="${card.width}" height="${card.height}" rx="16" fill="${escapeXml(bgSurface)}" stroke="${escapeXml(borderSubtle)}" stroke-width="1.2" />`,
    );
    parts.push(
      `<text x="${card.x + 14}" y="${card.y + 30}" fill="${escapeXml(textPrimary)}" font-size="14.5" font-weight="600">${escapeXml(resolved.title)}</text>`,
    );
    if (resolved.role) {
      parts.push(
        `<text x="${card.x + 14}" y="${card.y + 48}" fill="${escapeXml(resolveColor(col.color))}" font-size="11">${escapeXml(resolved.role)}</text>`,
      );
    }
    if (card.content) {
      parts.push(
        `<text x="${card.x + 14}" y="${card.y + 70}" fill="${escapeXml(textSecondary)}" font-size="12">${escapeXml(card.content.slice(0, 64))}</text>`,
      );
    }
  }

  for (const tx of data.texts) {
    const col = resolveInspirationColor(tx.colorToken, tx.customColor);
    parts.push(
      `<text x="${tx.x + 6}" y="${tx.y + tx.fontSize}" fill="${escapeXml(resolveColor(col.color))}" font-size="${tx.fontSize}" font-weight="500">${escapeXml(tx.text)}</text>`,
    );
  }

  parts.push('</g></svg>');
  colorHelper.dispose();
  return saveSingleExportFile({
    defaultFileName: `${sanitizeFileName(boardName)}.svg`,
    content: parts.join('\n'),
    filterName: 'SVG 矢量图',
    extensions: ['svg'],
    mimeType: 'image/svg+xml;charset=utf-8',
  });
}

export interface RelationExportNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  badgeLabel: string;
  accentColor: string;
  accentBg: string;
  title: string;
  subtitle: string;
  description: string;
}

export interface RelationExportEdge {
  sourceId: string;
  targetId: string;
  label: string;
  dashed: boolean;
}

export interface RelationExportGroup {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  color: string;
  bg: string;
}

/**
 * 导出关系白板为高清 PNG 图片（2x Retina）
 */
export async function exportRelationBoardToPng(params: {
  boardName: string;
  backgroundColor: string;
  nodes: RelationExportNode[];
  edges: RelationExportEdge[];
  groups: RelationExportGroup[];
}): Promise<boolean> {
  const { boardName, backgroundColor, nodes, edges, groups } = params;
  if (nodes.length === 0 && groups.length === 0) {
    throw new Error('当前关系白板尚无卡片可导出');
  }

  const colorHelper = createCssColorResolver();
  const resolveColor = colorHelper.resolve;
  const boxes = [
    ...nodes.map((n) => ({
      x1: n.x,
      y1: n.y,
      x2: n.x + n.width,
      y2: n.y + n.height,
    })),
    ...groups.map((g) => ({
      x1: g.x,
      y1: g.y,
      x2: g.x + g.width,
      y2: g.y + g.height,
    })),
  ];
  const minX = Math.min(...boxes.map((b) => b.x1));
  const minY = Math.min(...boxes.map((b) => b.y1));
  const maxX = Math.max(...boxes.map((b) => b.x2));
  const maxY = Math.max(...boxes.map((b) => b.y2));

  const pad = 56;
  const worldW = Math.max(320, Math.ceil(maxX - minX + pad * 2));
  const worldH = Math.max(240, Math.ceil(maxY - minY + pad * 2));
  const scale = Math.min(2, 4200 / Math.max(worldW, worldH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(worldW * scale);
  canvas.height = Math.round(worldH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布渲染引擎初始化失败');

  ctx.scale(scale, scale);
  ctx.fillStyle = resolveColor(backgroundColor);
  ctx.fillRect(0, 0, worldW, worldH);

  ctx.save();
  ctx.translate(-minX + pad, -minY + pad);

  const textPrimary = resolveColor('var(--text-primary)');
  const textSecondary = resolveColor('var(--text-secondary)');
  const bgSurface = resolveColor('var(--bg-surface)');
  const borderSubtle = resolveColor('var(--border-subtle)');
  const borderStrong = resolveColor('var(--border-strong)');
  const colorFs = resolveColor('var(--color-fs)');
  const sansFont =
    'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
  const serifFont =
    '"Noto Serif SC", "Songti SC", Georgia, "Microsoft YaHei", serif';

  for (const g of groups) {
    ctx.save();
    drawRoundedRectPath(ctx, g.x, g.y, g.width, g.height, 20);
    ctx.fillStyle = resolveColor(g.bg);
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = resolveColor(g.color);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = resolveColor(g.color);
    ctx.font = `600 13px ${serifFont}`;
    ctx.fillText(g.title, g.x + 14, g.y + 22);
    ctx.restore();
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  for (const e of edges) {
    const s = nodeMap.get(e.sourceId);
    const t = nodeMap.get(e.targetId);
    if (!s || !t) continue;
    const scx = s.x + s.width / 2;
    const scy = s.y + s.height / 2;
    const tcx = t.x + t.width / 2;
    const tcy = t.y + t.height / 2;
    const sx = tcx >= scx ? s.x + s.width : s.x;
    const sy = scy;
    const tx = tcx >= scx ? t.x : t.x + t.width;
    const ty = tcy;
    const strokeC = e.dashed ? colorFs : borderStrong;
    const dx = Math.max(48, Math.abs(tx - sx) * 0.45);
    const c1x = tcx >= scx ? sx + dx : sx - dx;
    const c2x = tcx >= scx ? tx - dx : tx + dx;

    ctx.save();
    ctx.strokeStyle = strokeC;
    ctx.lineWidth = 2;
    if (e.dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(c1x, sy, c2x, ty, tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    drawArrowHeadCanvas(ctx, c2x, ty, tx, ty, 12, strokeC);

    if (e.label) {
      const mx = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
      const my = (sy + ty) / 2;
      ctx.font = `500 11px ${sansFont}`;
      const lw = ctx.measureText(e.label).width + 16;
      drawRoundedRectPath(ctx, mx - lw / 2, my - 10, lw, 20, 10);
      ctx.fillStyle = bgSurface;
      ctx.fill();
      ctx.strokeStyle = borderSubtle;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = textSecondary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(e.label, mx, my);
    }
    ctx.restore();
  }

  for (const n of nodes) {
    const acc = resolveColor(n.accentColor);
    const accBg = resolveColor(n.accentBg);
    ctx.save();
    drawRoundedRectPath(ctx, n.x, n.y, n.width, n.height, 16);
    ctx.fillStyle = bgSurface;
    ctx.fill();
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 分类徽章
    ctx.font = `600 10.5px ${sansFont}`;
    const bw = ctx.measureText(n.badgeLabel).width + 16;
    drawRoundedRectPath(ctx, n.x + 14, n.y + 12, bw, 20, 10);
    ctx.fillStyle = accBg;
    ctx.fill();
    ctx.fillStyle = acc;
    ctx.textBaseline = 'middle';
    ctx.fillText(n.badgeLabel, n.x + 22, n.y + 22);

    ctx.fillStyle = textPrimary;
    ctx.font = `600 15px ${serifFont}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(n.title, n.x + 14, n.y + 52, n.width - 28);

    if (n.subtitle) {
      ctx.fillStyle = acc;
      ctx.font = `500 11.5px ${sansFont}`;
      ctx.fillText(n.subtitle, n.x + 14, n.y + 70, n.width - 28);
    }

    if (n.description) {
      ctx.fillStyle = textSecondary;
      ctx.font = `400 12px ${sansFont}`;
      const maxLines = Math.max(1, Math.floor((n.height - 92) / 18));
      const lines = wrapCanvasText(ctx, n.description, n.width - 28, maxLines);
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, n.x + 14, n.y + 92 + idx * 18);
      });
    }
    ctx.restore();
  }

  ctx.restore();
  colorHelper.dispose();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) throw new Error('生成 PNG 图片失败');
  const buf = new Uint8Array(await blob.arrayBuffer());
  return saveBinaryFile(
    `${sanitizeFileName(boardName)}.png`,
    buf,
    'image/png',
    'PNG 高清图片',
    ['png'],
  );
}
