import dagre from 'dagre';
import type { BoardEdge, BoardNode } from '@/types/schema';

const NODE_WIDTH = 246;
const NODE_HEIGHT = 148;

export interface LayoutPosition {
  id: string;
  x: number;
  y: number;
}

export function computeDagreLayout(
  nodes: BoardNode[],
  edges: BoardEdge[],
  direction: 'LR' | 'TB' = 'LR',
): LayoutPosition[] {
  if (nodes.length === 0) return [];

  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    ranksep: 130,
    nodesep: 56,
    marginx: 60,
    marginy: 80,
  });

  const validNodeIds = new Set(nodes.map((n) => n.id));
  for (const node of nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  for (const edge of edges) {
    if (
      validNodeIds.has(edge.sourceNodeId) &&
      validNodeIds.has(edge.targetNodeId)
    ) {
      graph.setEdge(edge.sourceNodeId, edge.targetNodeId);
    }
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    const pos = graph.node(node.id) as { x: number; y: number } | undefined;
    if (!pos) {
      return { id: node.id, x: node.x, y: node.y };
    }
    return {
      id: node.id,
      x: Math.round(pos.x - NODE_WIDTH / 2),
      y: Math.round(pos.y - NODE_HEIGHT / 2),
    };
  });
}
