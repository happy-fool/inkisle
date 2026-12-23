import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Crosshair,
  Eye,
  Focus,
  Maximize2,
  Network,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { collectBookWikiReferences } from '@/lib/wikiLinks';
import {
  DEFAULT_STAGES,
  makeStageItemKey,
  useBoardStageStore,
} from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import { useEntityLinkStore } from '@/stores/entityLinkStore';
import { DEFAULT_BOARD, useMultiBoardStore } from '@/stores/multiBoardStore';
import { useUiStore } from '@/stores/uiStore';

type GraphNodeKind =
  | 'character'
  | 'location'
  | 'lore'
  | 'foreshadow'
  | 'chapter'
  | 'stage'
  | 'board';

type GraphEdgeSource = 'doubleLink' | 'wikiLink' | 'stageBoard';

interface GraphNode {
  id: string;
  rawId: string;
  kind: GraphNodeKind;
  label: string;
  subtitle: string;
  degree: number;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  edgeSource: GraphEdgeSource;
  dashed: boolean;
}

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface ThemePalette {
  bg: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderStrong: string;
  char: string;
  loc: string;
  lore: string;
  fs: string;
  stage: string;
}

interface CodexGraphViewProps {
  onJumpToChapter: (chapterId: string) => void;
  onInspectCodexItem: (kind: 'entity' | 'foreshadow' | 'stage', id: string) => void;
}

const KIND_LABELS: Record<GraphNodeKind, string> = {
  character: '角色',
  location: '地点',
  lore: '设定',
  foreshadow: '伏笔',
  chapter: '章节',
  stage: '阶段',
  board: '白板',
};

function readThemePalette(): ThemePalette {
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallbackVar: string): string => {
    const v = styles.getPropertyValue(name).trim();
    if (v) return v;
    return styles.getPropertyValue(fallbackVar).trim() || 'currentColor';
  };
  return {
    bg: pick('--bg-base', '--bg-surface'),
    surface: pick('--bg-surface', '--bg-base'),
    textPrimary: pick('--text-primary', '--text-secondary'),
    textSecondary: pick('--text-secondary', '--text-primary'),
    textMuted: pick('--text-muted', '--text-secondary'),
    borderStrong: pick('--border-strong', '--border-subtle'),
    char: pick('--color-char', '--text-primary'),
    loc: pick('--color-loc', '--text-primary'),
    lore: pick('--color-lore', '--text-primary'),
    fs: pick('--color-fs', '--text-primary'),
    stage: pick('--color-stage', '--text-primary'),
  };
}

function getNodeColor(kind: GraphNodeKind, palette: ThemePalette): string {
  switch (kind) {
    case 'character':
      return palette.char;
    case 'location':
      return palette.loc;
    case 'lore':
      return palette.lore;
    case 'foreshadow':
      return palette.fs;
    case 'stage':
      return palette.stage;
    case 'board':
      return palette.lore;
    case 'chapter':
    default:
      return palette.textSecondary;
  }
}

export function CodexGraphView({
  onJumpToChapter,
  onInspectCodexItem,
}: CodexGraphViewProps) {
  const book = useBookStore((s) => s.book);
  const chapters = useBookStore((s) => s.chapters);
  const entities = useBookStore((s) => s.entities);
  const foreshadowings = useBookStore((s) => s.foreshadowings);
  const entityLinksByBook = useEntityLinkStore((s) => s.byBookId);
  const stageByBook = useBoardStageStore((s) => s.byBookId);
  const multiBoardByBook = useMultiBoardStore((s) => s.byBookId);
  const jumpToWhiteboard = useUiStore((s) => s.jumpToWhiteboard);
  const showToast = useUiStore((s) => s.showToast);

  const bookId = book?.id ?? 'default';

  // 图谱筛选与力学控制台状态（Obsidian 风格）
  const [controlsOpen, setControlsOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showOrphans, setShowOrphans] = useState(true);
  const [showChapters, setShowChapters] = useState(true);
  const [showStages, setShowStages] = useState(false);
  const [showBoards, setShowBoards] = useState(false);
  const [showDoubleLinks, setShowDoubleLinks] = useState(true);
  const [showWikiLinks, setShowWikiLinks] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [labelZoomThreshold, setLabelZoomThreshold] = useState(0.55);
  const [nodeScale, setNodeScale] = useState(1.0);
  const [centerForce, setCenterForce] = useState(0.014);
  const [repelForce, setRepelForce] = useState(2600);
  const [linkDistance, setLinkDistance] = useState(120);
  const [localDepth, setLocalDepth] = useState<0 | 1 | 2 | 3>(0);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [layoutNonce, setLayoutNonce] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const paletteRef = useRef<ThemePalette>(readThemePalette());

  // 相机变换 & 模拟节点引用
  const cameraRef = useRef<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 1,
  });
  const simNodesRef = useRef<SimNode[]>([]);
  const simNodeMapRef = useRef<Map<string, SimNode>>(new Map());
  const dragNodeRef = useRef<SimNode | null>(null);
  const isPanningRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const didDragMoveRef = useRef(false);
  const alphaRef = useRef(1);

  // 监听主题切换，实时同步 Canvas 语义配色
  useEffect(() => {
    paletteRef.current = readThemePalette();
    const observer = new MutationObserver(() => {
      paletteRef.current = readThemePalette();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style'],
    });
    return () => observer.disconnect();
  }, []);

  // 构建完整图谱节点与边
  const fullGraph = useMemo(() => {
    const nodeMap = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];
    const edgeDedup = new Set<string>();

    const addEdge = (edge: GraphEdge) => {
      if (edge.source === edge.target) return;
      if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) return;
      const key = `${edge.source}->${edge.target}::${edge.edgeSource}::${edge.label}`;
      if (edgeDedup.has(key)) return;
      edgeDedup.add(key);
      edges.push(edge);
    };

    for (const ent of entities) {
      nodeMap.set(`entity:${ent.id}`, {
        id: `entity:${ent.id}`,
        rawId: ent.id,
        kind: ent.kind,
        label: ent.name,
        subtitle: ent.summary || ent.aliases.join(' / ') || '设定实体',
        degree: 0,
      });
    }

    for (const fs of foreshadowings) {
      nodeMap.set(`foreshadow:${fs.id}`, {
        id: `foreshadow:${fs.id}`,
        rawId: fs.id,
        kind: 'foreshadow',
        label: fs.title,
        subtitle: fs.excerpt || fs.note || '伏笔线索',
        degree: 0,
      });
    }

    if (showChapters) {
      for (const ch of chapters) {
        nodeMap.set(`chapter:${ch.id}`, {
          id: `chapter:${ch.id}`,
          rawId: ch.id,
          kind: 'chapter',
          label: ch.title,
          subtitle: ch.summary || `${ch.wordCount} 字`,
          degree: 0,
        });
      }
    }

    const stages = stageByBook[bookId]?.stages ?? DEFAULT_STAGES;
    const boards = multiBoardByBook[bookId]?.boards ?? [DEFAULT_BOARD];

    if (showStages) {
      for (const st of stages) {
        nodeMap.set(`stage:${st.id}`, {
          id: `stage:${st.id}`,
          rawId: st.id,
          kind: 'stage',
          label: st.name,
          subtitle: st.summary || '剧情阶段',
          degree: 0,
        });
      }
    }

    if (showBoards) {
      for (const b of boards) {
        nodeMap.set(`board:${b.id}`, {
          id: `board:${b.id}`,
          rawId: b.id,
          kind: 'board',
          label: b.name,
          subtitle: b.mode === 'inspiration' ? '灵感看板' : '关系白板',
          degree: 0,
        });
      }
    }

    // 1. 设定双链关系
    if (showDoubleLinks) {
      const entityLinks = entityLinksByBook[bookId] ?? [];
      for (const link of entityLinks) {
        addEdge({
          id: `dl:${link.id}`,
          source: `entity:${link.sourceEntityId}`,
          target: `entity:${link.targetEntityId}`,
          label: link.relationLabel,
          edgeSource: 'doubleLink',
          dashed: link.lineStyle === 'dashed',
        });
      }
    }

    // 2. 正文与设定 [[词条]] 双向引用
    if (showWikiLinks) {
      const wikiRefs = collectBookWikiReferences(
        chapters,
        entities,
        foreshadowings,
      );
      for (const ref of wikiRefs) {
        const srcId = `${ref.sourceType}:${ref.sourceId}`;
        const tgtId = `${ref.targetType}:${ref.targetId}`;
        addEdge({
          id: `wl:${srcId}->${tgtId}`,
          source: srcId,
          target: tgtId,
          label: '[[引用]]',
          edgeSource: 'wikiLink',
          dashed: true,
        });
      }
    }

    // 3. 阶段与白板归属连线
    const bookStageEntry = stageByBook[bookId];
    if (showStages && bookStageEntry) {
      for (const ent of entities) {
        const itemKey = makeStageItemKey('entity', ent.id);
        const sids = bookStageEntry.itemStages?.[itemKey] ?? [];
        for (const sid of sids) {
          addEdge({
            id: `st:${ent.id}->${sid}`,
            source: `entity:${ent.id}`,
            target: `stage:${sid}`,
            label: '所属阶段',
            edgeSource: 'stageBoard',
            dashed: true,
          });
        }
      }
      if (showBoards) {
        for (const [sid, bids] of Object.entries(
          bookStageEntry.stageBoardIds ?? {},
        )) {
          for (const bid of bids) {
            addEdge({
              id: `sb:${sid}->${bid}`,
              source: `stage:${sid}`,
              target: `board:${bid}`,
              label: '关联白板',
              edgeSource: 'stageBoard',
              dashed: false,
            });
          }
        }
      }
    }

    if (showBoards && bookStageEntry?.itemStageEvolutions) {
      for (const [itemKey, evoByStage] of Object.entries(
        bookStageEntry.itemStageEvolutions,
      )) {
        if (!itemKey.startsWith('entity:')) continue;
        const entId = itemKey.slice('entity:'.length);
        for (const evo of Object.values(evoByStage)) {
          for (const bid of evo.linkedBoardIds ?? []) {
            addEdge({
              id: `eb:${entId}->${bid}`,
              source: `entity:${entId}`,
              target: `board:${bid}`,
              label: '阶段白板',
              edgeSource: 'stageBoard',
              dashed: false,
            });
          }
        }
      }
    }

    // 计算节点度数
    for (const edge of edges) {
      const s = nodeMap.get(edge.source);
      const t = nodeMap.get(edge.target);
      if (s) s.degree += 1;
      if (t) t.degree += 1;
    }

    return {
      nodes: Array.from(nodeMap.values()),
      edges,
    };
  }, [
    bookId,
    entities,
    foreshadowings,
    chapters,
    entityLinksByBook,
    stageByBook,
    multiBoardByBook,
    showChapters,
    showStages,
    showBoards,
    showDoubleLinks,
    showWikiLinks,
  ]);

  // 应用搜索、孤立节点开关与局部图谱深度过滤
  const filteredGraph = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let allowedIds = new Set<string>(fullGraph.nodes.map((n) => n.id));

    if (!showOrphans) {
      allowedIds = new Set(
        fullGraph.nodes.filter((n) => n.degree > 0).map((n) => n.id),
      );
    }

    if (q) {
      const matched = new Set<string>();
      for (const n of fullGraph.nodes) {
        if (
          n.label.toLowerCase().includes(q) ||
          n.subtitle.toLowerCase().includes(q)
        ) {
          matched.add(n.id);
        }
      }
      // 保留匹配节点及其一跳邻居便于观察上下文
      const expanded = new Set<string>(matched);
      for (const e of fullGraph.edges) {
        if (matched.has(e.source)) expanded.add(e.target);
        if (matched.has(e.target)) expanded.add(e.source);
      }
      allowedIds = new Set(
        Array.from(allowedIds).filter((id) => expanded.has(id)),
      );
    }

    if (localDepth > 0 && selectedNodeId && allowedIds.has(selectedNodeId)) {
      const adj = new Map<string, string[]>();
      for (const e of fullGraph.edges) {
        if (!adj.has(e.source)) adj.set(e.source, []);
        if (!adj.has(e.target)) adj.set(e.target, []);
        adj.get(e.source)!.push(e.target);
        adj.get(e.target)!.push(e.source);
      }
      const visited = new Set<string>([selectedNodeId]);
      let frontier = [selectedNodeId];
      for (let d = 0; d < localDepth; d += 1) {
        const next: string[] = [];
        for (const cur of frontier) {
          for (const nb of adj.get(cur) ?? []) {
            if (!visited.has(nb) && allowedIds.has(nb)) {
              visited.add(nb);
              next.push(nb);
            }
          }
        }
        frontier = next;
      }
      allowedIds = visited;
    }

    const nodes = fullGraph.nodes.filter((n) => allowedIds.has(n.id));
    const edges = fullGraph.edges.filter(
      (e) => allowedIds.has(e.source) && allowedIds.has(e.target),
    );

    return { nodes, edges };
  }, [fullGraph, showOrphans, searchQuery, localDepth, selectedNodeId]);

  // 同步模拟节点数组（保留已有坐标避免突变跳动）
  useEffect(() => {
    const prevMap = simNodeMapRef.current;
    const count = Math.max(1, filteredGraph.nodes.length);
    const radius = Math.min(260, 70 + count * 8);
    const nextNodes: SimNode[] = filteredGraph.nodes.map((node, idx) => {
      const existing = layoutNonce === 0 ? prevMap.get(node.id) : undefined;
      if (existing) {
        return {
          ...node,
          x: existing.x,
          y: existing.y,
          vx: existing.vx,
          vy: existing.vy,
        };
      }
      const angle = (idx / count) * Math.PI * 2;
      const jitter = ((idx * 37) % 19) - 9;
      return {
        ...node,
        x: Math.cos(angle) * radius + jitter * 3,
        y: Math.sin(angle) * radius + jitter * 3,
        vx: 0,
        vy: 0,
      };
    });
    simNodesRef.current = nextNodes;
    simNodeMapRef.current = new Map(nextNodes.map((n) => [n.id, n]));
    alphaRef.current = 1;
  }, [filteredGraph.nodes, layoutNonce]);

  const handleFitView = useCallback(() => {
    const nodes = simNodesRef.current;
    const canvas = canvasRef.current;
    if (!canvas || nodes.length === 0) {
      cameraRef.current = { x: 0, y: 0, zoom: 1 };
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    const spanX = Math.max(180, maxX - minX + 140);
    const spanY = Math.max(180, maxY - minY + 140);
    const zoom = Math.max(0.32, Math.min(1.35, Math.min(w / spanX, h / spanY)));
    cameraRef.current = {
      x: -(minX + maxX) / 2,
      y: -(minY + maxY) / 2,
      zoom,
    };
  }, []);

  // 主力导向模拟 + Canvas 渲染循环
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    const edges = filteredGraph.edges;

    // 预构建邻接表用于悬停/选中高亮
    const neighborMap = new Map<string, Set<string>>();
    for (const e of edges) {
      if (!neighborMap.has(e.source)) neighborMap.set(e.source, new Set());
      if (!neighborMap.has(e.target)) neighborMap.set(e.target, new Set());
      neighborMap.get(e.source)!.add(e.target);
      neighborMap.get(e.target)!.add(e.source);
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const stepAndDraw = () => {
      const nodes = simNodesRef.current;
      const nodeMap = simNodeMapRef.current;
      const dragging = dragNodeRef.current;

      // 物理力学步进
      if (alphaRef.current > 0.008 || dragging) {
        const nCount = nodes.length;
        // 1. 节点斥力
        for (let i = 0; i < nCount; i += 1) {
          const a = nodes[i]!;
          for (let j = i + 1; j < nCount; j += 1) {
            const b = nodes[j]!;
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let distSq = dx * dx + dy * dy;
            if (distSq < 1) {
              dx = 0.5;
              dy = 0.5;
              distSq = 0.5;
            }
            if (distSq > 260000) continue;
            const force = repelForce / distSq;
            const dist = Math.sqrt(distSq);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            a.vx -= fx * 0.04;
            a.vy -= fy * 0.04;
            b.vx += fx * 0.04;
            b.vy += fy * 0.04;
          }
        }

        // 2. 弹簧连线引力
        for (const e of edges) {
          const s = nodeMap.get(e.source);
          const t = nodeMap.get(e.target);
          if (!s || !t) continue;
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const delta = dist - linkDistance;
          const k = 0.018;
          const fx = (dx / dist) * delta * k;
          const fy = (dy / dist) * delta * k;
          s.vx += fx;
          s.vy += fy;
          t.vx -= fx;
          t.vy -= fy;
        }

        // 3. 向心引力 + 阻尼积分
        for (const n of nodes) {
          if (dragging && dragging.id === n.id) {
            n.vx = 0;
            n.vy = 0;
            continue;
          }
          n.vx += -n.x * centerForce;
          n.vy += -n.y * centerForce;
          n.vx *= 0.84;
          n.vy *= 0.84;
          n.x += n.vx;
          n.y += n.vy;
        }

        if (!dragging) {
          alphaRef.current *= 0.985;
        }
      }

      // 绘制
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.width / dpr;
        const h = canvas.height / dpr;
        const cam = cameraRef.current;
        const pal = paletteRef.current;
        const focusId = hoveredNodeId ?? selectedNodeId;
        const focusNeighbors = focusId ? neighborMap.get(focusId) : null;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        // 细微点阵底纹
        const dotStep = 28 * cam.zoom;
        if (dotStep >= 12) {
          ctx.fillStyle = pal.borderStrong;
          ctx.globalAlpha = 0.28;
          const ox = ((w / 2 + cam.x * cam.zoom) % dotStep + dotStep) % dotStep;
          const oy = ((h / 2 + cam.y * cam.zoom) % dotStep + dotStep) % dotStep;
          for (let x = ox; x < w; x += dotStep) {
            for (let y = oy; y < h; y += dotStep) {
              ctx.fillRect(x, y, 1.3, 1.3);
            }
          }
          ctx.globalAlpha = 1;
        }

        ctx.translate(w / 2, h / 2);
        ctx.scale(cam.zoom, cam.zoom);
        ctx.translate(cam.x, cam.y);

        // 1. 绘制连线
        for (const e of edges) {
          const s = nodeMap.get(e.source);
          const t = nodeMap.get(e.target);
          if (!s || !t) continue;
          const isLit =
            !focusId || e.source === focusId || e.target === focusId;

          ctx.save();
          ctx.beginPath();
          if (e.dashed) {
            ctx.setLineDash([5, 4]);
          }
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(t.x, t.y);
          ctx.strokeStyle =
            e.edgeSource === 'wikiLink'
              ? pal.lore
              : e.edgeSource === 'stageBoard'
                ? pal.stage
                : pal.borderStrong;
          ctx.lineWidth = isLit && focusId ? 1.8 / cam.zoom : 1.15 / cam.zoom;
          ctx.globalAlpha = isLit ? (focusId ? 0.88 : 0.56) : 0.12;
          ctx.stroke();

          // 箭头
          if (showArrows) {
            const dx = t.x - s.x;
            const dy = t.y - s.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 18) {
              const targetRadius =
                (6 + Math.min(10, Math.sqrt(t.degree) * 3.1)) * nodeScale + 3;
              const ux = dx / dist;
              const uy = dy / dist;
              const tipX = t.x - ux * targetRadius;
              const tipY = t.y - uy * targetRadius;
              const arrowLen = Math.max(5.5, 7 / Math.sqrt(cam.zoom));
              const angle = Math.atan2(uy, ux);
              ctx.setLineDash([]);
              ctx.beginPath();
              ctx.moveTo(tipX, tipY);
              ctx.lineTo(
                tipX - Math.cos(angle - 0.42) * arrowLen,
                tipY - Math.sin(angle - 0.42) * arrowLen,
              );
              ctx.lineTo(
                tipX - Math.cos(angle + 0.42) * arrowLen,
                tipY - Math.sin(angle + 0.42) * arrowLen,
              );
              ctx.closePath();
              ctx.fillStyle = ctx.strokeStyle;
              ctx.fill();
            }
          }

          // 连线标签（聚焦或高缩放时清晰显示）
          if (showEdgeLabels && e.label && (isLit && focusId ? true : cam.zoom >= 1.15)) {
            const mx = (s.x + t.x) / 2;
            const my = (s.y + t.y) / 2;
            ctx.font = `${10.5 / cam.zoom}px system-ui, -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = pal.textMuted;
            ctx.globalAlpha = isLit ? 0.92 : 0.08;
            ctx.fillText(e.label, mx, my - 6 / cam.zoom);
          }

          ctx.restore();
        }

        // 2. 绘制节点与标签
        for (const n of nodes) {
          const isFocus = focusId === n.id;
          const isNeighbor = Boolean(focusNeighbors?.has(n.id));
          const isLit = !focusId || isFocus || isNeighbor;
          const baseR = (6 + Math.min(10, Math.sqrt(n.degree) * 3.1)) * nodeScale;
          const r = isFocus ? baseR * 1.24 : baseR;
          const color = getNodeColor(n.kind, pal);

          ctx.save();
          ctx.globalAlpha = isLit ? 1 : 0.16;

          // 外环光晕（选中/悬停）
          if (isFocus) {
            ctx.beginPath();
            ctx.arc(n.x, n.y, r + 5 / cam.zoom, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.globalAlpha = 0.22;
            ctx.fill();
            ctx.globalAlpha = 1;
          }

          // 节点本体
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = (isFocus ? 2.2 : 1.2) / cam.zoom;
          ctx.strokeStyle = pal.surface;
          ctx.stroke();

          // 节点标题（按 Obsidian 缩放淡入阈值）
          const showLabel =
            isFocus || isNeighbor || cam.zoom >= labelZoomThreshold;
          if (showLabel) {
            const fontSize = Math.max(9.5, 11.5 / Math.sqrt(cam.zoom));
            ctx.font = `${isFocus ? 600 : 500} ${fontSize}px system-ui, -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isFocus ? pal.textPrimary : pal.textSecondary;
            const fadeAlpha =
              isFocus || isNeighbor
                ? 1
                : Math.min(1, (cam.zoom - labelZoomThreshold + 0.2) * 2.5);
            ctx.globalAlpha = isLit ? fadeAlpha : 0.12;
            const displayLabel =
              n.label.length > 14 ? `${n.label.slice(0, 14)}…` : n.label;
            ctx.fillText(displayLabel, n.x, n.y + r + 5 / cam.zoom);
          }

          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(stepAndDraw);
    };

    rafId = requestAnimationFrame(stepAndDraw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    filteredGraph.edges,
    hoveredNodeId,
    selectedNodeId,
    centerForce,
    repelForce,
    linkDistance,
    nodeScale,
    showArrows,
    showEdgeLabels,
    labelZoomThreshold,
  ]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width / 2) / cam.zoom - cam.x,
      y: (clientY - rect.top - rect.height / 2) / cam.zoom - cam.y,
    };
  };

  const hitTestNode = (clientX: number, clientY: number): SimNode | null => {
    const pt = screenToWorld(clientX, clientY);
    const nodes = simNodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const n = nodes[i]!;
      const r = (6 + Math.min(10, Math.sqrt(n.degree) * 3.1)) * nodeScale + 6;
      if (Math.hypot(pt.x - n.x, pt.y - n.y) <= r) {
        return n;
      }
    }
    return null;
  };

  const handleJumpNode = (node: GraphNode) => {
    if (node.kind === 'chapter') {
      onJumpToChapter(node.rawId);
      return;
    }
    if (node.kind === 'board') {
      jumpToWhiteboard(node.rawId);
      showToast(`已跳转至白板「${node.label}」`);
      return;
    }
    if (node.kind === 'stage') {
      onInspectCodexItem('stage', node.rawId);
      return;
    }
    if (node.kind === 'foreshadow') {
      onInspectCodexItem('foreshadow', node.rawId);
      return;
    }
    onInspectCodexItem('entity', node.rawId);
  };

  const selectedNode = useMemo(
    () => filteredGraph.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [filteredGraph.nodes, selectedNodeId],
  );

  const selectedNeighbors = useMemo(() => {
    if (!selectedNodeId) return [];
    const byId = new Map(filteredGraph.nodes.map((n) => [n.id, n]));
    const list: Array<{ node: GraphNode; relation: string }> = [];
    const seen = new Set<string>();
    for (const e of filteredGraph.edges) {
      if (e.source === selectedNodeId && byId.has(e.target)) {
        const nb = byId.get(e.target)!;
        if (!seen.has(nb.id)) {
          seen.add(nb.id);
          list.push({ node: nb, relation: e.label });
        }
      } else if (e.target === selectedNodeId && byId.has(e.source)) {
        const nb = byId.get(e.source)!;
        if (!seen.has(nb.id)) {
          seen.add(nb.id);
          list.push({ node: nb, relation: e.label });
        }
      }
    }
    return list;
  }, [filteredGraph, selectedNodeId]);

  return (
    <main className="paper-grain relative flex flex-1 flex-col overflow-hidden">
      {/* 顶部轻柔标题条 */}
      <div
        className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2.5 backdrop-blur-md"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <Network
            className="h-4 w-4"
            style={{ color: 'var(--color-lore)' }}
          />
          <span
            className="font-serif-literary text-[15px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            关系谱系图谱
          </span>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] tabular-nums"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {filteredGraph.nodes.length} 节点 · {filteredGraph.edges.length} 连线
          </span>
          {localDepth > 0 && selectedNode ? (
            <button
              type="button"
              onClick={() => setLocalDepth(0)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                color: 'var(--color-lore)',
              }}
            >
              <Focus className="h-3 w-3" />
              局部谱系 · {selectedNode.label}（{localDepth} 跳）
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFitView}
            title="自适应画布居中"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--bg-subtle)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Maximize2 className="h-3 w-3" />
            适配视野
          </button>
          <button
            type="button"
            onClick={() => {
              setLayoutNonce((n) => n + 1);
              alphaRef.current = 1;
            }}
            title="重新分布力学图谱"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium hover:bg-[var(--bg-subtle)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <RotateCcw className="h-3 w-3" />
            重排
          </button>
          <button
            type="button"
            onClick={() => setControlsOpen((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium"
            style={{
              backgroundColor: controlsOpen
                ? 'var(--text-primary)'
                : 'var(--bg-surface)',
              color: controlsOpen
                ? 'var(--bg-surface)'
                : 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <SlidersHorizontal className="h-3 w-3" />
            图谱控制
          </button>
        </div>
      </div>

      {/* Canvas 主区域 */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="h-full w-full touch-none"
          style={{
            cursor: hoveredNodeId ? 'pointer' : 'grab',
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
            lastPointerRef.current = { x: e.clientX, y: e.clientY };
            didDragMoveRef.current = false;
            const hit = hitTestNode(e.clientX, e.clientY);
            if (hit) {
              dragNodeRef.current = hit;
              alphaRef.current = 0.65;
            } else {
              isPanningRef.current = true;
            }
          }}
          onPointerMove={(e) => {
            const dx = e.clientX - lastPointerRef.current.x;
            const dy = e.clientY - lastPointerRef.current.y;
            lastPointerRef.current = { x: e.clientX, y: e.clientY };
            if (
              Math.hypot(
                e.clientX - pointerDownPosRef.current.x,
                e.clientY - pointerDownPosRef.current.y,
              ) > 4
            ) {
              didDragMoveRef.current = true;
            }

            if (dragNodeRef.current) {
              const world = screenToWorld(e.clientX, e.clientY);
              dragNodeRef.current.x = world.x;
              dragNodeRef.current.y = world.y;
              alphaRef.current = 0.5;
              return;
            }
            if (isPanningRef.current) {
              const cam = cameraRef.current;
              cam.x += dx / cam.zoom;
              cam.y += dy / cam.zoom;
              return;
            }
            const hit = hitTestNode(e.clientX, e.clientY);
            setHoveredNodeId(hit ? hit.id : null);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            const wasDraggingNode = dragNodeRef.current;
            dragNodeRef.current = null;
            isPanningRef.current = false;
            if (!didDragMoveRef.current) {
              if (wasDraggingNode) {
                setSelectedNodeId(wasDraggingNode.id);
              } else {
                setSelectedNodeId(null);
                setLocalDepth(0);
              }
            }
          }}
          onDoubleClick={(e) => {
            const hit = hitTestNode(e.clientX, e.clientY);
            if (hit) {
              handleJumpNode(hit);
            }
          }}
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 0.89;
            const cam = cameraRef.current;
            const nextZoom = Math.max(0.24, Math.min(2.6, cam.zoom * factor));
            cam.zoom = nextZoom;
          }}
        />

        {/* 右上角 Obsidian 风格可折叠图谱控制面板 */}
        {controlsOpen ? (
          <aside
            className="absolute top-3 right-3 z-20 flex max-h-[calc(100%-24px)] w-[248px] flex-col gap-3 overflow-y-auto rounded-[16px] p-3.5 backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--bg-glass)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            {/* 筛选 */}
            <div className="flex flex-col gap-2">
              <div
                className="text-[11px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-muted)' }}
              >
                筛选与图层
              </div>
              <div
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5"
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
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索节点定位…"
                  className="w-full bg-transparent text-[12px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11.5px]">
                {[
                  { label: '显示孤立节点', val: showOrphans, set: setShowOrphans },
                  { label: '显示章节节点', val: showChapters, set: setShowChapters },
                  { label: '显示剧情阶段', val: showStages, set: setShowStages },
                  { label: '显示关联白板', val: showBoards, set: setShowBoards },
                  { label: '设定双链边', val: showDoubleLinks, set: setShowDoubleLinks },
                  { label: '[[引用]] 边', val: showWikiLinks, set: setShowWikiLinks },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex cursor-pointer items-center gap-1.5 select-none"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <input
                      type="checkbox"
                      checked={opt.val}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="accent-[var(--text-primary)]"
                    />
                    <span className="truncate">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div
              className="h-px"
              style={{ backgroundColor: 'var(--border-subtle)' }}
            />

            {/* 显示设置 */}
            <div className="flex flex-col gap-2">
              <div
                className="flex items-center gap-1 text-[11px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Eye className="h-3 w-3" />
                显示表现
              </div>
              <div className="flex items-center justify-between text-[11.5px]">
                <label
                  className="flex cursor-pointer items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <input
                    type="checkbox"
                    checked={showArrows}
                    onChange={(e) => setShowArrows(e.target.checked)}
                    className="accent-[var(--text-primary)]"
                  />
                  方向箭头
                </label>
                <label
                  className="flex cursor-pointer items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <input
                    type="checkbox"
                    checked={showEdgeLabels}
                    onChange={(e) => setShowEdgeLabels(e.target.checked)}
                    className="accent-[var(--text-primary)]"
                  />
                  关系文字
                </label>
              </div>
              <label className="flex flex-col gap-1 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  节点尺寸倍率 · {nodeScale.toFixed(1)}x
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.1}
                  value={nodeScale}
                  onChange={(e) => setNodeScale(Number(e.target.value))}
                  className="w-full accent-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  文字淡入缩放阈值 · {labelZoomThreshold.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={0.25}
                  max={1.4}
                  step={0.05}
                  value={labelZoomThreshold}
                  onChange={(e) =>
                    setLabelZoomThreshold(Number(e.target.value))
                  }
                  className="w-full accent-[var(--text-primary)]"
                />
              </label>
            </div>

            <div
              className="h-px"
              style={{ backgroundColor: 'var(--border-subtle)' }}
            />

            {/* 力学参数 */}
            <div className="flex flex-col gap-2">
              <div
                className="text-[11px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-muted)' }}
              >
                力学参数
              </div>
              <label className="flex flex-col gap-1 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  向心引力 · {(centerForce * 1000).toFixed(0)}
                </span>
                <input
                  type="range"
                  min={0.004}
                  max={0.04}
                  step={0.002}
                  value={centerForce}
                  onChange={(e) => {
                    setCenterForce(Number(e.target.value));
                    alphaRef.current = 0.8;
                  }}
                  className="w-full accent-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  节点排斥力 · {repelForce}
                </span>
                <input
                  type="range"
                  min={800}
                  max={6000}
                  step={200}
                  value={repelForce}
                  onChange={(e) => {
                    setRepelForce(Number(e.target.value));
                    alphaRef.current = 0.8;
                  }}
                  className="w-full accent-[var(--text-primary)]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  连线理想长度 · {linkDistance}px
                </span>
                <input
                  type="range"
                  min={60}
                  max={240}
                  step={10}
                  value={linkDistance}
                  onChange={(e) => {
                    setLinkDistance(Number(e.target.value));
                    alphaRef.current = 0.8;
                  }}
                  className="w-full accent-[var(--text-primary)]"
                />
              </label>
            </div>
          </aside>
        ) : null}

        {/* 左下角图例 */}
        <div
          className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2.5 rounded-full px-3 py-1.5 text-[11px] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-glass)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {[
            { label: '角色', color: 'var(--color-char)' },
            { label: '地点', color: 'var(--color-loc)' },
            { label: '设定', color: 'var(--color-lore)' },
            { label: '伏笔', color: 'var(--color-fs)' },
            { label: '章节', color: 'var(--text-secondary)' },
            ...(showStages
              ? [{ label: '阶段', color: 'var(--color-stage)' }]
              : []),
          ].map((it) => (
            <span key={it.label} className="inline-flex items-center gap-1">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: it.color }}
              />
              {it.label}
            </span>
          ))}
          <span
            className="hidden sm:inline"
            style={{ color: 'var(--text-muted)' }}
          >
            · 双击节点直达详情
          </span>
        </div>

        {/* 右下角选中节点详情与局部谱系聚焦卡 */}
        {selectedNode ? (
          <div
            className="absolute right-3 bottom-3 z-20 flex w-[280px] flex-col gap-2 rounded-[16px] p-3.5 backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {KIND_LABELS[selectedNode.kind]}
                  </span>
                  <span
                    className="text-[10.5px] tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {selectedNeighbors.length} 条关联
                  </span>
                </div>
                <div
                  className="font-serif-literary mt-1 truncate text-[15px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {selectedNode.label}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedNodeId(null);
                  setLocalDepth(0);
                }}
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {selectedNode.subtitle ? (
              <p
                className="m-0 line-clamp-2 text-[11.5px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {selectedNode.subtitle}
              </p>
            ) : null}

            {/* 局部谱系深度切换 */}
            <div className="flex items-center justify-between gap-1.5">
              <span
                className="inline-flex items-center gap-1 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Crosshair className="h-3 w-3" />
                局部谱系：
              </span>
              <div className="flex gap-1">
                {([0, 1, 2, 3] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setLocalDepth(d)}
                    className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                    style={{
                      backgroundColor:
                        localDepth === d
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                      color:
                        localDepth === d
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {d === 0 ? '全局' : `${d} 跳`}
                  </button>
                ))}
              </div>
            </div>

            {selectedNeighbors.length > 0 ? (
              <div className="flex max-h-[84px] flex-wrap gap-1 overflow-y-auto">
                {selectedNeighbors.slice(0, 10).map(({ node, relation }) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {node.label}
                    {relation && relation !== '[[引用]]' ? ` · ${relation}` : ''}
                  </button>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => handleJumpNode(selectedNode)}
              className="mt-0.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <span>
                {selectedNode.kind === 'chapter'
                  ? '打开本章写作'
                  : selectedNode.kind === 'board'
                    ? '前往该白板'
                    : '打开词条档案'}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}
