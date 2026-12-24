import { createId } from '@/lib/device';
import type {
  InspirationColorToken,
  InspirationMindMapNode,
  MindMapLayoutDir,
} from '@/stores/inspirationBoardStore';

export interface ParsedTreeNode {
  text: string;
  children: ParsedTreeNode[];
}

const BRANCH_COLORS: ReadonlyArray<InspirationColorToken> = [
  'char',
  'loc',
  'lore',
  'fs',
  'stage',
];

export const MINDMAP_MD_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  markdown: string;
}> = [
  {
    id: 'three_act',
    label: '三幕剧结构',
    markdown: `# 故事核心命题
## 第一幕 · 建置与入局
- 日常世界与主角缺陷
- 激励事件打破平衡
- 跨越第一道门槛
## 第二幕 · 冲突与蜕变
- 新世界盟友与敌人
- 中点反转：认知颠覆
- 灵魂黑夜与至暗时刻
## 第三幕 · 高潮与余韵
- 最终对决与伏笔回收
- 人物弧光完成
- 尾声与余味`,
  },
  {
    id: 'character_arc',
    label: '人物弧光档案',
    markdown: `# 主角成长脉络
## 初始状态
- 表层目标
- 内在执念与创伤
## 关键关系网
- 导师与引路人
- 镜像宿敌
- 情感羁绊
## 阶段转折
- 第一次被迫抉择
- 信念崩塌与重建
- 终局牺牲与归宿`,
  },
  {
    id: 'worldbuilding',
    label: '世界观架构',
    markdown: `# 世界观总纲
## 地理与疆域
- 核心王都
- 边境禁区
## 力量体系
- 境界划分
- 代价与禁忌
## 势力格局
- 皇室与贵族
- 隐秘教团
- 民间商帮`,
  },
];

export function estimateMindMapNodeSize(
  text: string,
  depth: number,
  customFontSize?: number,
): { width: number; height: number } {
  const clean = text.trim() || '未命名节点';
  let units = 0;
  for (const ch of clean) {
    units += ch.charCodeAt(0) > 127 ? 1.85 : 1.0;
  }
  const fontPx =
    customFontSize && Number.isFinite(customFontSize)
      ? Math.max(8, Math.min(120, customFontSize))
      : depth === 0
        ? 15
        : depth === 1
          ? 13.5
          : 12.5;
  const padX = depth === 0 ? 34 : 26;
  const rawW = Math.ceil(units * (fontPx * 0.58) + padX);
  const maxW = Math.max(280, Math.round(fontPx * 20));
  const width = Math.max(depth === 0 ? 136 : 96, Math.min(maxW, rawW));
  const lineH = Math.ceil(fontPx * 1.48);
  const lines = Math.max(
    1,
    Math.ceil((units * fontPx * 0.58) / Math.max(70, width - padX)),
  );
  const height = Math.max(
    Math.ceil(fontPx * 2.2) + 12,
    lines * lineH + (depth === 0 ? 22 : 16),
  );
  return { width, height };
}

/**
 * 解析 Markdown（支持 #~###### 标题、嵌套无序列表 - / * / +、有序列表 1.）为树结构
 */
export function parseMarkdownToTree(markdown: string): ParsedTreeNode {
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');
  const root: ParsedTreeNode = { text: '中心主题', children: [] };

  let hasExplicitRoot = false;
  // 维护当前标题栈 [{ level: 1..6, node }]
  const headingStack: Array<{ level: number; node: ParsedTreeNode }> = [];
  // 维护当前列表缩进栈 [{ indent, node }]
  let listStack: Array<{ indent: number; node: ParsedTreeNode }> = [];

  const getActiveHeadingNode = (): ParsedTreeNode => {
    if (headingStack.length > 0) {
      return headingStack[headingStack.length - 1]!.node;
    }
    return root;
  };

  for (const rawLine of rawLines) {
    if (!rawLine.trim()) continue;
    const expanded = rawLine.replace(/\t/g, '  ');
    const trimmed = expanded.trim();

    // 1. 标题行 # ~ ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const text = headingMatch[2]!.trim();
      listStack = [];

      if (level === 1 && !hasExplicitRoot && root.children.length === 0) {
        root.text = text;
        hasExplicitRoot = true;
        headingStack.length = 0;
        headingStack.push({ level: 1, node: root });
        continue;
      }

      const newNode: ParsedTreeNode = { text, children: [] };
      while (
        headingStack.length > 0 &&
        headingStack[headingStack.length - 1]!.level >= level
      ) {
        headingStack.pop();
      }
      const parent = getActiveHeadingNode();
      parent.children.push(newNode);
      headingStack.push({ level, node: newNode });
      continue;
    }

    // 2. 列表项 (- / * / + / 1.)
    const listMatch = expanded.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    if (listMatch) {
      const indent = listMatch[1]!.length;
      const text = listMatch[2]!.trim();
      const newNode: ParsedTreeNode = { text, children: [] };

      while (
        listStack.length > 0 &&
        listStack[listStack.length - 1]!.indent >= indent
      ) {
        listStack.pop();
      }
      const parent =
        listStack.length > 0
          ? listStack[listStack.length - 1]!.node
          : getActiveHeadingNode();
      parent.children.push(newNode);
      listStack.push({ indent, node: newNode });
      continue;
    }

    // 3. 普通文本行：若尚无根节点文本则作为主题，否则挂到当前父级
    if (!hasExplicitRoot && root.children.length === 0 && headingStack.length === 0) {
      root.text = trimmed;
      hasExplicitRoot = true;
    } else {
      const parent =
        listStack.length > 0
          ? listStack[listStack.length - 1]!.node
          : getActiveHeadingNode();
      parent.children.push({ text: trimmed, children: [] });
    }
  }

  return root;
}

export function countParsedTreeStats(tree: ParsedTreeNode): {
  nodeCount: number;
  maxDepth: number;
} {
  let nodeCount = 0;
  let maxDepth = 0;
  const walk = (n: ParsedTreeNode, depth: number) => {
    nodeCount += 1;
    if (depth > maxDepth) maxDepth = depth;
    for (const c of n.children) walk(c, depth + 1);
  };
  walk(tree, 1);
  return { nodeCount, maxDepth };
}

/**
 * 对同一棵思维导图（按 rootId 分组）执行树状自动排版，支持 right / both / down 三种方向
 */
export function layoutMindMapNodes(
  allNodes: InspirationMindMapNode[],
  rootId: string,
  layoutDirOverride?: MindMapLayoutDir,
): InspirationMindMapNode[] {
  const root = allNodes.find((n) => n.id === rootId);
  if (!root) return allNodes;

  const dir: MindMapLayoutDir = layoutDirOverride ?? root.layoutDir ?? 'right';
  const childrenMap = new Map<string, InspirationMindMapNode[]>();
  for (const n of allNodes) {
    if (n.rootId !== rootId || !n.parentId) continue;
    if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
    childrenMap.get(n.parentId)!.push(n);
  }

  const posMap = new Map<string, { x: number; y: number }>();
  posMap.set(root.id, { x: root.x, y: root.y });

  const H_GAP = 54;
  const V_GAP = 18;

  if (dir === 'down') {
    const measureW = (node: InspirationMindMapNode): number => {
      if (node.collapsed) return node.width;
      const kids = childrenMap.get(node.id) ?? [];
      if (kids.length === 0) return node.width;
      const sum =
        kids.reduce((acc, k) => acc + measureW(k), 0) +
        Math.max(0, kids.length - 1) * 24;
      return Math.max(node.width, sum);
    };

    const placeDown = (node: InspirationMindMapNode, centerX: number, topY: number) => {
      posMap.set(node.id, {
        x: Math.round(centerX - node.width / 2),
        y: Math.round(topY),
      });
      if (node.collapsed) return;
      const kids = childrenMap.get(node.id) ?? [];
      if (kids.length === 0) return;
      const widths = kids.map((k) => measureW(k));
      const totalW =
        widths.reduce((a, b) => a + b, 0) + Math.max(0, kids.length - 1) * 24;
      let cursorX = centerX - totalW / 2;
      const childY = topY + node.height + 52;
      for (let i = 0; i < kids.length; i += 1) {
        const kid = kids[i]!;
        const w = widths[i]!;
        placeDown(kid, cursorX + w / 2, childY);
        cursorX += w + 24;
      }
    };

    placeDown(root, root.x + root.width / 2, root.y);
  } else {
    const measureH = (node: InspirationMindMapNode): number => {
      if (node.collapsed) return node.height;
      const kids = childrenMap.get(node.id) ?? [];
      if (kids.length === 0) return node.height;
      const sum =
        kids.reduce((acc, k) => acc + measureH(k), 0) +
        Math.max(0, kids.length - 1) * V_GAP;
      return Math.max(node.height, sum);
    };

    const placeHorizontal = (
      node: InspirationMindMapNode,
      anchorX: number,
      centerY: number,
      side: 1 | -1,
    ) => {
      const nx = side === 1 ? anchorX : anchorX - node.width;
      posMap.set(node.id, {
        x: Math.round(nx),
        y: Math.round(centerY - node.height / 2),
      });
      if (node.collapsed) return;
      const kids = childrenMap.get(node.id) ?? [];
      if (kids.length === 0) return;
      const heights = kids.map((k) => measureH(k));
      const totalH =
        heights.reduce((a, b) => a + b, 0) + Math.max(0, kids.length - 1) * V_GAP;
      let cursorY = centerY - totalH / 2;
      const nextAnchorX = side === 1 ? nx + node.width + H_GAP : nx - H_GAP;
      for (let i = 0; i < kids.length; i += 1) {
        const kid = kids[i]!;
        const h = heights[i]!;
        placeHorizontal(kid, nextAnchorX, cursorY + h / 2, side);
        cursorY += h + V_GAP;
      }
    };

    const topKids = root.collapsed ? [] : (childrenMap.get(root.id) ?? []);
    const rootCenterY = root.y + root.height / 2;

    if (dir === 'both' && topKids.length > 1) {
      const rightKids: InspirationMindMapNode[] = [];
      const leftKids: InspirationMindMapNode[] = [];
      topKids.forEach((k, i) => {
        if (i % 2 === 0) rightKids.push(k);
        else leftKids.push(k);
      });

      const placeGroup = (kids: InspirationMindMapNode[], side: 1 | -1) => {
        if (kids.length === 0) return;
        const heights = kids.map((k) => measureH(k));
        const totalH =
          heights.reduce((a, b) => a + b, 0) +
          Math.max(0, kids.length - 1) * (V_GAP + 4);
        let cursorY = rootCenterY - totalH / 2;
        const startX =
          side === 1 ? root.x + root.width + H_GAP : root.x - H_GAP;
        for (let i = 0; i < kids.length; i += 1) {
          const kid = kids[i]!;
          const h = heights[i]!;
          placeHorizontal(kid, startX, cursorY + h / 2, side);
          cursorY += h + V_GAP + 4;
        }
      };

      placeGroup(rightKids, 1);
      placeGroup(leftKids, -1);
    } else {
      const heights = topKids.map((k) => measureH(k));
      const totalH =
        heights.reduce((a, b) => a + b, 0) +
        Math.max(0, topKids.length - 1) * (V_GAP + 4);
      let cursorY = rootCenterY - totalH / 2;
      const startX = root.x + root.width + H_GAP;
      for (let i = 0; i < topKids.length; i += 1) {
        const kid = topKids[i]!;
        const h = heights[i]!;
        placeHorizontal(kid, startX, cursorY + h / 2, 1);
        cursorY += h + V_GAP + 4;
      }
    }
  }

  return allNodes.map((n) => {
    if (n.rootId !== rootId) return n;
    const p = posMap.get(n.id);
    if (!p) return n;
    return {
      ...n,
      x: p.x,
      y: p.y,
      ...(n.id === rootId ? { layoutDir: dir } : {}),
    };
  });
}

/**
 * 将 Markdown 文本转换为已自动排版好的 InspirationMindMapNode 列表
 */
export function buildMindMapNodesFromMarkdown(
  markdown: string,
  originX: number,
  originY: number,
  layoutDir: MindMapLayoutDir = 'right',
): InspirationMindMapNode[] {
  const tree = parseMarkdownToTree(markdown);
  const rootId = createId('imm');
  const flat: InspirationMindMapNode[] = [];

  const rootSize = estimateMindMapNodeSize(tree.text, 0);
  flat.push({
    id: rootId,
    rootId,
    parentId: null,
    text: tree.text,
    x: Math.round(originX - rootSize.width / 2),
    y: Math.round(originY - rootSize.height / 2),
    width: rootSize.width,
    height: rootSize.height,
    colorToken: 'ink',
    layoutDir,
  });

  const walk = (
    parentNode: ParsedTreeNode,
    parentId: string,
    depth: number,
    branchColor: InspirationColorToken,
  ) => {
    parentNode.children.forEach((child, idx) => {
      const id = createId('imm');
      const color =
        depth === 1
          ? BRANCH_COLORS[idx % BRANCH_COLORS.length]!
          : branchColor;
      const size = estimateMindMapNodeSize(child.text, depth);
      flat.push({
        id,
        rootId,
        parentId,
        text: child.text,
        x: Math.round(originX),
        y: Math.round(originY),
        width: size.width,
        height: size.height,
        colorToken: color,
      });
      walk(child, id, depth + 1, color);
    });
  };

  walk(tree, rootId, 1, 'char');
  return layoutMindMapNodes(flat, rootId, layoutDir);
}

/** 将一棵思维导图导出为标准 Markdown */
export function exportMindMapToMarkdown(
  allNodes: InspirationMindMapNode[],
  rootId: string,
): string {
  const root = allNodes.find((n) => n.id === rootId);
  if (!root) return '';
  const childrenMap = new Map<string, InspirationMindMapNode[]>();
  for (const n of allNodes) {
    if (n.rootId !== rootId || !n.parentId) continue;
    if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
    childrenMap.get(n.parentId)!.push(n);
  }

  const lines: string[] = [`# ${root.text}`];
  const walk = (parentId: string, depth: number) => {
    const kids = childrenMap.get(parentId) ?? [];
    for (const k of kids) {
      if (depth === 1) {
        lines.push(`## ${k.text}`);
      } else {
        const indent = '  '.repeat(Math.max(0, depth - 2));
        lines.push(`${indent}- ${k.text}`);
      }
      walk(k.id, depth + 1);
    }
  };
  walk(root.id, 1);
  return lines.join('\n');
}
