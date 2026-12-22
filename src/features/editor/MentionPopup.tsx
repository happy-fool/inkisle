import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, MapPin, User } from 'lucide-react';
import type { Entity } from '@/types/schema';

export interface MentionPopupState {
  trigger: '@' | '#';
  query: string;
  rangeFrom: number;
  rangeTo: number;
  top: number;
  left: number;
  items: Entity[];
  selectedIndex: number;
}

interface MentionPopupProps {
  state: MentionPopupState | null;
  onSelect: (entity: Entity) => void;
  onHoverIndex: (index: number) => void;
}

export function MentionPopup({
  state,
  onSelect,
  onHoverIndex,
}: MentionPopupProps) {
  return (
    <AnimatePresence>
      {state ? (
        <motion.div
          key="inkisle-mention-popup"
          initial={{ opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          className="fixed z-50 w-[264px] overflow-hidden rounded-[16px] p-1.5 backdrop-blur-xl"
          style={{
            top: state.top,
            left: state.left,
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div
            className="flex items-center justify-between px-2.5 py-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>
              {state.trigger === '@'
                ? '联想角色（@）'
                : '联想地点与设定（#）'}
            </span>
            <span>↑↓ 选择 · Enter 插入</span>
          </div>

          {state.items.length === 0 ? (
            <div
              className="px-2.5 py-3 text-center text-[12px]"
              style={{ color: 'var(--text-muted)' }}
            >
              未找到匹配词条，可在右侧抽屉新增
            </div>
          ) : (
            <div className="max-h-[220px] overflow-y-auto">
              {state.items.map((entity, idx) => {
                const isSelected = idx === state.selectedIndex;
                const badgeStyle =
                  entity.kind === 'character'
                    ? {
                        bg: 'var(--color-char-bg)',
                        fg: 'var(--color-char)',
                        label: '角色',
                        Icon: User,
                      }
                    : entity.kind === 'location'
                      ? {
                          bg: 'var(--color-loc-bg)',
                          fg: 'var(--color-loc)',
                          label: '地点',
                          Icon: MapPin,
                        }
                      : {
                          bg: 'var(--color-lore-bg)',
                          fg: 'var(--color-lore)',
                          label: '设定',
                          Icon: BookOpen,
                        };
                const KindIcon = badgeStyle.Icon;

                return (
                  <button
                    key={entity.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelect(entity);
                    }}
                    onMouseEnter={() => onHoverIndex(idx)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--bg-subtle)'
                        : 'transparent',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-[13px] font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {entity.name}
                      </div>
                      {entity.summary ? (
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {entity.summary}
                        </div>
                      ) : null}
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: badgeStyle.bg,
                        color: badgeStyle.fg,
                      }}
                    >
                      <KindIcon className="h-2.5 w-2.5" />
                      {badgeStyle.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
