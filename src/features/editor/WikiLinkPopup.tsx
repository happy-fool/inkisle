import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, FileText, Link2, MapPin, Sparkles, User } from 'lucide-react';
import type { WikiLinkCandidate } from '@/lib/wikiLinks';

export interface WikiLinkPopupState {
  query: string;
  rangeFrom: number;
  rangeTo: number;
  top: number;
  left: number;
  items: WikiLinkCandidate[];
  selectedIndex: number;
}

interface WikiLinkPopupProps {
  state: WikiLinkPopupState | null;
  onSelect: (item: WikiLinkCandidate) => void;
  onHoverIndex: (index: number) => void;
}

export function WikiLinkPopup({
  state,
  onSelect,
  onHoverIndex,
}: WikiLinkPopupProps) {
  return (
    <AnimatePresence>
      {state ? (
        <motion.div
          key="inkisle-wikilink-popup"
          initial={{ opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          className="fixed z-50 w-[292px] overflow-hidden rounded-[16px] p-1.5 backdrop-blur-xl"
          style={{
            top: state.top,
            left: state.left,
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div
            className="flex items-center justify-between px-2.5 py-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1">
              <Link2 className="h-3 w-3" style={{ color: 'var(--color-lore)' }} />
              <span>双向词条引用 [[...]]</span>
            </span>
            <span>↑↓ · Enter 插入</span>
          </div>

          {state.items.length === 0 ? (
            <div
              className="px-2.5 py-3 text-center text-[12px]"
              style={{ color: 'var(--text-muted)' }}
            >
              未找到匹配词条或章节
            </div>
          ) : (
            <div className="max-h-[248px] overflow-y-auto">
              {state.items.map((item, idx) => {
                const isSelected = idx === state.selectedIndex;
                const badge =
                  item.targetType === 'chapter'
                    ? {
                        bg: 'var(--bg-subtle)',
                        fg: 'var(--text-secondary)',
                        label: '章节',
                        Icon: FileText,
                      }
                    : item.targetType === 'foreshadow'
                      ? {
                          bg: 'var(--color-fs-bg)',
                          fg: 'var(--color-fs)',
                          label: '伏笔',
                          Icon: Sparkles,
                        }
                      : item.entityKind === 'location'
                        ? {
                            bg: 'var(--color-loc-bg)',
                            fg: 'var(--color-loc)',
                            label: '地点',
                            Icon: MapPin,
                          }
                        : item.entityKind === 'lore'
                          ? {
                              bg: 'var(--color-lore-bg)',
                              fg: 'var(--color-lore)',
                              label: '设定',
                              Icon: BookOpen,
                            }
                          : {
                              bg: 'var(--color-char-bg)',
                              fg: 'var(--color-char)',
                              label: '角色',
                              Icon: User,
                            };
                const KindIcon = badge.Icon;

                return (
                  <button
                    key={`${item.targetType}-${item.targetId}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelect(item);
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
                        [[{item.label}]]
                      </div>
                      {item.subtitle ? (
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.subtitle}
                        </div>
                      ) : null}
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.fg,
                      }}
                    >
                      <KindIcon className="h-2.5 w-2.5" />
                      {badge.label}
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
