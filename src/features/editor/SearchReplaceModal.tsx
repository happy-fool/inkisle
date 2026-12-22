import { useDeferredValue, useMemo, useState } from 'react';
import { INK_MODAL_INITIAL, INK_MODAL_ANIMATE, INK_MODAL_EXIT, INK_MODAL_TRANSITION } from '@/lib/motion';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Replace, Search, X } from 'lucide-react';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';

interface SearchReplaceModalProps {
  open: boolean;
  onClose: () => void;
  onBeforeSwitchChapter: () => Promise<boolean>;
}

interface ChapterSearchHit {
  chapterId: string;
  chapterTitle: string;
  volumeName: string;
  matchCount: number;
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
}

export function SearchReplaceModal({
  open,
  onClose,
  onBeforeSwitchChapter,
}: SearchReplaceModalProps) {
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const replaceTextInChapters = useBookStore(
    (state) => state.replaceTextInChapters,
  );

  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const showToast = useUiStore((state) => state.showToast);

  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [scope, setScope] = useState<'book' | 'chapter'>('book');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [replacing, setReplacing] = useState(false);

  const searchTerm = useDeferredValue(findText);
  const plainText = useMemo(() => new WeakMap<object, string>(), []);
  const hits: ChapterSearchHit[] = useMemo(() => {
    const query = searchTerm;
    if (!query) return [];

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
    const targets =
      scope === 'chapter'
        ? chapters.filter((c) => c.id === activeChapterId)
        : chapters;

    const results: ChapterSearchHit[] = [];
    for (const ch of targets) {
      let plain = plainText.get(ch.contentJson);
      if (plain === undefined) {
        plain = extractPlainTextFromTipTap(ch.contentJson);
        plainText.set(ch.contentJson, plain);
      }
      regex.lastIndex = 0;
      const first = regex.exec(plain);
      if (!first) continue;
      let matchCount = 1;
      while (regex.test(plain)) matchCount++;
      const idx = first.index;
      const matchedStr = first[0];
      const start = Math.max(0, idx - 22);
      const end = Math.min(plain.length, idx + matchedStr.length + 34);

      results.push({
        chapterId: ch.id,
        chapterTitle: ch.title,
        volumeName: ch.volumeName,
        matchCount,
        snippetBefore: (start > 0 ? '…' : '') + plain.slice(start, idx),
        snippetMatch: matchedStr,
        snippetAfter:
          plain.slice(idx + matchedStr.length, end) +
          (end < plain.length ? '…' : ''),
      });
    }

    return results;
  }, [chapters, activeChapterId, searchTerm, scope, caseSensitive, plainText]);

  const totalMatches = useMemo(
    () => hits.reduce((sum, h) => sum + h.matchCount, 0),
    [hits],
  );

  const handleJump = async (chapterId: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    setActiveMode('write');
    onClose();
  };

  const handleReplace = async () => {
    if (!findText || searchTerm !== findText || totalMatches === 0) return;
    setReplacing(true);
    try {
      if (!(await onBeforeSwitchChapter())) return;
      const res = await replaceTextInChapters({
        findText,
        replaceText,
        chapterId: scope === 'chapter' ? activeChapterId ?? undefined : undefined,
        caseSensitive,
      });
      if (res.replacements > 0) {
        showToast(
          `已完成替换：共修改 ${res.affectedChapters} 章中的 ${res.replacements} 处（已保留伏笔与词条标记）`,
        );
      } else {
        showToast('未找到可替换的正文文本');
      }
    } finally {
      setReplacing(false);
    }
  };

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-search-replace-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-16 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[78vh] w-full max-w-[540px] flex-col overflow-hidden rounded-[22px] p-5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Search
                  className="h-4 w-4"
                  style={{ color: 'var(--color-char)' }}
                />
                <h3
                  className="font-serif-literary m-0 text-[16px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  全文检索与替换
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 查找与替换输入 */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="输入要检索的关键词、人名或意象…"
                  className="min-w-0 flex-1 rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color:
                      totalMatches > 0
                        ? 'var(--color-fs)'
                        : 'var(--text-muted)',
                  }}
                >
                  {totalMatches} 处匹配
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="替换为…（保留原有伏笔高亮与 @/# 胶囊）"
                  className="min-w-0 flex-1 rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  disabled={replacing || !findText || searchTerm !== findText || totalMatches === 0}
                  onClick={() => void handleReplace()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[10px] px-3.5 py-2 text-[12px] font-medium disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--text-primary)',
                    color: 'var(--bg-surface)',
                  }}
                >
                  <Replace className="h-3.5 w-3.5" />
                  {scope === 'chapter' ? '替换本章' : '全书替换'}
                </button>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScope('book')}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 font-medium"
                    style={{
                      backgroundColor:
                        scope === 'book'
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                      color:
                        scope === 'book'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    全书范围
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('chapter')}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 font-medium"
                    style={{
                      backgroundColor:
                        scope === 'chapter'
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                      color:
                        scope === 'chapter'
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    仅当前章
                  </button>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={caseSensitive}
                    onChange={(e) => setCaseSensitive(e.target.checked)}
                  />
                  区分大小写
                </label>
              </div>
            </div>

            {/* 命中章节结果列表 */}
            <div className="mt-3.5 flex flex-1 flex-col gap-2 overflow-y-auto pt-1">
              {!findText ? (
                <div
                  className="py-8 text-center text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  输入关键词即可跨章节检索全书正文 · 快捷键 Ctrl/⌘+F
                </div>
              ) : hits.length === 0 ? (
                <div
                  className="py-8 text-center text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  未在{scope === 'chapter' ? '当前章' : '全书'}中找到 “{findText}”
                </div>
              ) : (
                hits.map((hit) => (
                  <button
                    key={hit.chapterId}
                    type="button"
                    onClick={() => void handleJump(hit.chapterId)}
                    className="flex w-full cursor-pointer flex-col gap-1 rounded-[12px] px-3.5 py-2.5 text-left transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-serif-literary truncate text-[13px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {hit.chapterTitle}
                      </span>
                      <span
                        className="inline-flex shrink-0 items-center gap-1 text-[11px]"
                        style={{ color: 'var(--color-fs)' }}
                      >
                        {hit.matchCount} 处
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                    <p
                      className="font-serif-literary m-0 text-[12px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {hit.snippetBefore}
                      <mark
                        className="rounded px-0.5 font-medium"
                        style={{
                          backgroundColor: 'var(--color-fs-bg)',
                          color: 'var(--color-fs)',
                        }}
                      >
                        {hit.snippetMatch}
                      </mark>
                      {hit.snippetAfter}
                    </p>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
