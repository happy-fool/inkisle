import { memo, useState } from 'react';
import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { X } from 'lucide-react';
import {
  INSPIRATION_COLORS,
  type InspirationColorToken,
} from '@/stores/inspirationBoardStore';

const COLOR_KEYS: ReadonlyArray<InspirationColorToken> = [
  'ink',
  'char',
  'loc',
  'lore',
  'fs',
  'stage',
];

export interface GroupFrameNodeData extends Record<string, unknown> {
  groupId: string;
  title: string;
  colorToken: InspirationColorToken;
  onRename: (groupId: string, title: string) => void;
  onChangeColor: (groupId: string, colorToken: InspirationColorToken) => void;
  onResizeEnd: (groupId: string, width: number, height: number) => void;
  onDelete: (groupId: string) => void;
}

export type GroupFrameNodeType = Node<GroupFrameNodeData, 'groupFrame'>;

function GroupFrameNodeComponent({
  data,
  selected,
}: NodeProps<GroupFrameNodeType>) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.title);
  const col = INSPIRATION_COLORS[data.colorToken] ?? INSPIRATION_COLORS.char;

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) data.onRename(data.groupId, trimmed);
    setEditing(false);
  };

  return (
    <div
      className="group relative flex h-full w-full flex-col rounded-[20px] select-none"
      style={{
        backgroundColor: col.bg,
        border: selected
          ? `2px solid ${col.color}`
          : `1.5px dashed ${col.color}`,
        boxShadow: selected
          ? `0 0 0 3px color-mix(in srgb, ${col.color} 22%, transparent), var(--shadow-md)`
          : 'none',
      }}
    >
      <NodeResizer
        isVisible={Boolean(selected)}
        minWidth={220}
        minHeight={150}
        lineStyle={{ borderColor: col.color, borderWidth: 1.5 }}
        handleStyle={{
          width: 9,
          height: 9,
          borderRadius: 999,
          backgroundColor: 'var(--bg-surface)',
          border: `2px solid ${col.color}`,
        }}
        onResizeEnd={(_evt, params) => {
          data.onResizeEnd(
            data.groupId,
            Math.round(params.width),
            Math.round(params.height),
          );
        }}
      />

      <div className="flex items-center justify-between gap-2 px-3.5 py-2">
        {editing ? (
          <input
            type="text"
            autoFocus
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              else if (e.key === 'Escape') setEditing(false);
            }}
            className="nodrag font-serif-literary min-w-0 flex-1 border-0 bg-transparent p-0 text-[13.5px] font-semibold outline-none select-text"
            style={{ color: col.color }}
          />
        ) : (
          <span
            onDoubleClick={(e) => {
              e.stopPropagation();
              setDraft(data.title);
              setEditing(true);
            }}
            title="点击选中可更换颜色与调整大小，双击修改名称"
            className="font-serif-literary truncate text-[13.5px] font-semibold"
            style={{ color: col.color }}
          >
            {data.title}
          </span>
        )}

        {selected ? (
          <div
            className="nodrag flex shrink-0 items-center gap-1 rounded-full px-2 py-1 backdrop-blur-md"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-sm)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {COLOR_KEYS.map((tk) => (
              <button
                key={tk}
                type="button"
                onClick={() => data.onChangeColor(data.groupId, tk)}
                title={INSPIRATION_COLORS[tk].label}
                className="h-3.5 w-3.5 cursor-pointer rounded-full transition-transform hover:scale-125"
                style={{
                  backgroundColor: INSPIRATION_COLORS[tk].color,
                  boxShadow:
                    data.colorToken === tk
                      ? '0 0 0 1.5px var(--bg-surface), 0 0 0 3px var(--text-primary)'
                      : 'none',
                  opacity: data.colorToken === tk ? 1 : 0.65,
                }}
              />
            ))}
            <button
              type="button"
              onClick={() => data.onDelete(data.groupId)}
              title="解散分组框（不影响卡片与设定）"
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
}

export const GroupFrameNode = memo(GroupFrameNodeComponent);
