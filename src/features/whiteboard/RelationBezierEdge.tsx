import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';

export interface RelationEdgeData extends Record<string, unknown> {
  label: string;
  lineStyle: 'solid' | 'dashed';
  isHighlighted: boolean;
  isDimmed: boolean;
  onEditEdge: (edgeId: string) => void;
}

export type RelationEdgeType = Edge<RelationEdgeData, 'relation'>;

function RelationBezierEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerStart,
  markerEnd,
  data,
}: EdgeProps<RelationEdgeType>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isDashed = data?.lineStyle === 'dashed';
  const isHighlighted = data?.isHighlighted ?? false;
  const isDimmed = data?.isDimmed ?? false;
  const label = data?.label ?? '';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerStart={markerStart}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{
          stroke: isHighlighted
            ? 'var(--text-primary)'
            : isDashed
              ? 'var(--color-fs)'
              : 'var(--border-strong)',
          strokeWidth: isHighlighted ? 2.4 : 1.9,
          strokeDasharray: isDashed ? '6 4' : undefined,
          opacity: isDimmed ? 0.16 : 1,
          transition: 'opacity 0.25s ease, stroke 0.2s ease, stroke-width 0.2s ease',
        }}
      />

      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
            opacity: isDimmed ? 0.16 : 1,
            transition: 'opacity 0.25s ease',
          }}
          className="nodrag nopan"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data?.onEditEdge(id);
            }}
            title="点击编辑关系文案、线型或删除连线"
            className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all hover:scale-105"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: `1px solid ${
                isHighlighted ? 'var(--text-primary)' : 'var(--border-subtle)'
              }`,
              color: label ? 'var(--text-secondary)' : 'var(--text-muted)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {label || '关联'}
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const RelationBezierEdge = memo(RelationBezierEdgeComponent);
