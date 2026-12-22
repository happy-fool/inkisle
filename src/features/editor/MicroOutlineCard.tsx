import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, MapPin as MapPinIcon, Sparkles, Users } from 'lucide-react';
import { LocationPickerModal } from '@/features/outline/LocationPickerModal';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';
import type { Chapter } from '@/types/schema';

interface MicroOutlineCardProps {
  chapter: Chapter;
  onSummaryChange: (nextSummary: string) => void;
}

export function MicroOutlineCard({
  chapter,
  onSummaryChange,
}: MicroOutlineCardProps) {
  const mapPins = useBookStore((state) => state.mapPins);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const updateChapterLocal = useBookStore((state) => state.updateChapterLocal);
  const persistChapter = useBookStore((state) => state.persistChapter);

  const microOutlineOpen = useUiStore((state) => state.microOutlineOpen);
  const toggleMicroOutline = useUiStore((state) => state.toggleMicroOutline);
  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const showToast = useUiStore((state) => state.showToast);

  const [locationPickerOpen, setLocationPickerOpen] = useState(false);

  const primaryPin = mapPins.find((pin) => pin.id === chapter.primaryPinId) ?? null;
  const chapterForeshadowings = foreshadowings.filter(
    (f) => f.plantedChapterId === chapter.id,
  );

  // 从伏笔关联或前序角色中提取本章涉及的主要角色预览
  const linkedCharIds = new Set<string>();
  for (const fs of chapterForeshadowings) {
    for (const id of fs.linkedEntityIds) {
      linkedCharIds.add(id);
    }
  }
  const linkedCharacters = entities.filter(
    (ent) => ent.kind === 'character' && linkedCharIds.has(ent.id),
  );

  return (
    <motion.section
      className="mb-4 overflow-hidden rounded-[16px] transition-colors md:mb-7"
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <button
        type="button"
        aria-expanded={microOutlineOpen}
        onClick={() => toggleMicroOutline()}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-[12px] transition-colors"
        style={{ color: 'var(--text-secondary)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="shrink-0 rounded-[6px] px-2 py-[2px] text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            本章微纲
          </span>

          {primaryPin ? (
            <span
              className="hidden shrink-0 items-center gap-1 rounded-full px-2 py-[1px] text-[11px] font-medium sm:inline-flex"
              style={{
                backgroundColor: 'var(--color-loc-bg)',
                color: 'var(--color-loc)',
              }}
            >
              <MapPinIcon className="h-3 w-3" />
              {primaryPin.label}
            </span>
          ) : null}

          <span
            className="truncate text-[12px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            {microOutlineOpen
              ? '本章情节与关联'
              : chapter.summary || '点击展开记录本章核心冲突与场景脉络…'}
          </span>
        </div>

        <motion.span
          animate={{ rotate: microOutlineOpen ? 180 : 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex shrink-0 items-center justify-center"
          style={{ color: 'var(--text-muted)' }}
        >
          <ChevronDown className="h-4 w-4" strokeWidth={1.8} />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {microOutlineOpen ? (
          <motion.div
            key="micro-outline-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div
              className="flex flex-col gap-3 px-4 pt-3 pb-3.5 text-[13px]"
              style={{
                borderTop: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="inkisle-micro-summary"
                  className="text-[11px] font-medium tracking-[0.04em]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  核心冲突与情节提要 · 同步至大纲
                </label>
                <textarea
                  id="inkisle-micro-summary"
                  rows={2}
                  value={chapter.summary}
                  onChange={(e) => onSummaryChange(e.target.value)}
                  placeholder="写下这一章的核心转折、氛围基调或人物动机…"
                  className="w-full resize-none rounded-[10px] px-3 py-2 text-[13px] leading-relaxed outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px]">
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>主发生地</span>
                  <button
                    type="button"
                    onClick={() => setLocationPickerOpen(true)}
                    aria-label="选择本章主发生地"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-medium transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: primaryPin
                        ? 'var(--color-loc-bg)'
                        : 'var(--bg-subtle)',
                      color: primaryPin
                        ? 'var(--color-loc)'
                        : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <MapPinIcon className="h-3 w-3 shrink-0" />
                    <span>{primaryPin ? primaryPin.label : '选择地点'}</span>
                  </button>
                  {primaryPin ? (
                    <button
                      type="button"
                      onClick={() => setActiveMode('map')}
                      className="cursor-pointer text-[11px] underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-80"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      地图查看
                    </button>
                  ) : null}
                </div>

                {linkedCharacters.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Users className="h-3 w-3" />
                      关联角色
                    </span>
                    {linkedCharacters.map((char) => (
                      <span
                        key={char.id}
                        className="rounded-full px-2.5 py-[2px] font-medium"
                        style={{
                          backgroundColor: 'var(--color-char-bg)',
                          color: 'var(--color-char)',
                        }}
                      >
                        {char.name}
                      </span>
                    ))}
                  </div>
                ) : null}

                {chapterForeshadowings.length > 0 ? (
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-[2px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-fs-bg)',
                        color: 'var(--color-fs)',
                      }}
                    >
                      <Sparkles className="h-3 w-3" />
                      本章伏笔 {chapterForeshadowings.length} 条
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <LocationPickerModal
        open={locationPickerOpen}
        chapterTitle={chapter.title}
        selectedPinId={chapter.primaryPinId}
        onSelect={(nextPinId) => {
          updateChapterLocal(chapter.id, { primaryPinId: nextPinId });
          void persistChapter(chapter.id);
          showToast(
            nextPinId ? '已更新本章主发生地并同步世界地图' : '已取消本章地点绑定',
          );
        }}
        onClose={() => setLocationPickerOpen(false)}
      />
    </motion.section>
  );
}
