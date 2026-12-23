import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, GitBranch, Sparkles, X } from 'lucide-react';
import {
  countParsedTreeStats,
  MINDMAP_MD_TEMPLATES,
  parseMarkdownToTree,
} from '@/lib/mindMapMarkdown';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useBookStore } from '@/stores/bookStore';
import type { MindMapLayoutDir } from '@/stores/inspirationBoardStore';

interface MindMapImportModalProps {
  open: boolean;
  onClose: () => void;
  onGenerate: (markdown: string, layoutDir: MindMapLayoutDir) => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: MindMapLayoutDir;
  label: string;
  desc: string;
}> = [
  { id: 'right', label: '向右逻辑树', desc: '经典逻辑大纲，自左向右展开' },
  { id: 'both', label: '双向发散图', desc: '中心主题向左右两侧均衡展开' },
  { id: 'down', label: '向下结构图', desc: '适合宗门层级与剧情流程推演' },
];

export function MindMapImportModal({
  open,
  onClose,
  onGenerate,
}: MindMapImportModalProps) {
  const book = useBookStore((s) => s.book);
  const chapters = useBookStore((s) => s.chapters);
  const [markdown, setMarkdown] = useState(MINDMAP_MD_TEMPLATES[0]!.markdown);
  const [layoutDir, setLayoutDir] = useState<MindMapLayoutDir>('right');

  const stats = useMemo(() => {
    if (!markdown.trim()) return { nodeCount: 0, maxDepth: 0 };
    return countParsedTreeStats(parseMarkdownToTree(markdown));
  }, [markdown]);

  if (!open) return null;

  const handleImportBookOutline = () => {
    const title = book?.title ?? '作品大纲';
    const byVolume = new Map<string, typeof chapters>();
    for (const ch of chapters) {
      const vol = ch.volumeName?.trim() || '未分卷章节';
      if (!byVolume.has(vol)) byVolume.set(vol, []);
      byVolume.get(vol)!.push(ch);
    }
    const lines: string[] = [`# 《${title}》剧情脉络`];
    for (const [vol, list] of byVolume.entries()) {
      lines.push(`## ${vol}`);
      for (const ch of list) {
        lines.push(`- ${ch.title}`);
        if (ch.summary?.trim()) {
          const shortSummary =
            ch.summary.trim().length > 26
              ? `${ch.summary.trim().slice(0, 26)}…`
              : ch.summary.trim();
          lines.push(`  - ${shortSummary}`);
        }
      }
    }
    setMarkdown(lines.join('\n'));
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[3px]"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <motion.div
        initial={INK_MODAL_INITIAL}
        animate={INK_MODAL_ANIMATE}
        exit={INK_MODAL_EXIT}
        transition={INK_MODAL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-[660px] flex-col overflow-hidden rounded-[22px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        <div
          className="flex shrink-0 items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-[10px]"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                color: 'var(--color-lore)',
              }}
            >
              <GitBranch className="h-4 w-4" />
            </span>
            <div>
              <h2
                className="font-serif-literary m-0 text-[16px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Markdown 转思维导图
              </h2>
              <p
                className="m-0 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                支持 # 标题层级与缩进列表（- / * / 1.），一键生成可编辑导图
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-5 py-4">
          {/* 快捷模板与一键导入本书大纲 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              快速填充：
            </span>
            {MINDMAP_MD_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setMarkdown(tpl.markdown)}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {tpl.label}
              </button>
            ))}
            {chapters.length > 0 ? (
              <button
                type="button"
                onClick={handleImportBookOutline}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--color-stage-bg)',
                  color: 'var(--color-stage)',
                }}
              >
                <BookOpen className="h-3 w-3" />
                导入本书大纲（{chapters.length} 章）
              </button>
            ) : null}
          </div>

          {/* 布局方向选择 */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {LAYOUT_OPTIONS.map((opt) => {
              const active = layoutDir === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayoutDir(opt.id)}
                  className="cursor-pointer rounded-[12px] px-3 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: active
                      ? 'var(--bg-subtle)'
                      : 'var(--bg-base)',
                    border: `1.5px solid ${
                      active ? 'var(--text-primary)' : 'var(--border-subtle)'
                    }`,
                  }}
                >
                  <div
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {opt.label}
                  </div>
                  <div
                    className="mt-0.5 text-[10.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Markdown 文本编辑区 */}
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            rows={12}
            spellCheck={false}
            placeholder={`# 中心主题\n## 一级分支 A\n- 子节点 1\n  - 孙节点\n## 一级分支 B\n- 子节点 2`}
            className="w-full resize-none rounded-[14px] p-3.5 font-mono text-[12.5px] leading-relaxed outline-none"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div
          className="flex shrink-0 items-center justify-between gap-3 px-5 py-3.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <span
            className="text-[11.5px] tabular-nums"
            style={{ color: 'var(--text-muted)' }}
          >
            {stats.nodeCount > 0
              ? `实时解析：将生成 ${stats.nodeCount} 个节点 · ${stats.maxDepth} 层结构`
              : '请输入 Markdown 标题或列表'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              取消
            </button>
            <button
              type="button"
              disabled={stats.nodeCount === 0}
              onClick={() => {
                if (stats.nodeCount === 0) return;
                onGenerate(markdown, layoutDir);
                onClose();
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium disabled:opacity-50"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              生成到当前灵感白板
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
