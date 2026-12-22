import { invoke } from '@tauri-apps/api/core';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from '@/lib/device';
import type { BookWorkspaceData, ForeshadowStatus, ThemeId } from '@/types/schema';

export interface ExportOptions {
  includeOutline: boolean;
  includeForeshadowings: boolean;
}

export interface ExportFileEntry {
  fileName: string;
  content: string;
}

interface TipTapNodeLike {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNodeLike[];
}

const FS_STATUS_TEXT: Record<ForeshadowStatus, string> = {
  planted: '未回收',
  hinted: '已铺垫',
  resolved: '已回收',
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 48);
}

export function extractParagraphs(doc: Record<string, unknown>): string[] {
  const paragraphs: string[] = [];
  const root = doc as TipTapNodeLike;
  const blocks = Array.isArray(root.content) ? root.content : [];

  const collectInline = (node: TipTapNodeLike): string => {
    if (typeof node.text === 'string') return node.text;
    if (
      node.type === 'entityMention' &&
      node.attrs &&
      typeof node.attrs.label === 'string'
    ) {
      return node.attrs.label;
    }
    if (Array.isArray(node.content)) {
      return node.content.map(collectInline).join('');
    }
    return '';
  };

  for (const block of blocks) {
    const line = collectInline(block).trim();
    if (line.length > 0) {
      paragraphs.push(line);
    }
  }
  return paragraphs;
}

export function buildMarkdownSingle(
  data: BookWorkspaceData,
  opts: ExportOptions,
): string {
  const lines: string[] = [];
  lines.push(`# 《${data.book.title}》`);
  if (data.book.subtitle) {
    lines.push(`> ${data.book.subtitle}`);
  }
  lines.push('');

  const sortedChapters = [...data.chapters].sort(
    (a, b) => a.orderIndex - b.orderIndex,
  );

  for (const ch of sortedChapters) {
    lines.push(`## ${ch.title}`);
    lines.push('');
    if (opts.includeOutline && ch.summary.trim()) {
      lines.push(`> **本章微纲**：${ch.summary.trim()}`);
      lines.push('');
    }
    const paragraphs = extractParagraphs(ch.contentJson);
    for (const p of paragraphs) {
      lines.push(p);
      lines.push('');
    }
  }

  if (opts.includeForeshadowings && data.foreshadowings.length > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## 附录 · 伏笔追踪表');
    lines.push('');
    const chMap = new Map(sortedChapters.map((c) => [c.id, c.title]));
    for (const fs of data.foreshadowings) {
      const planted = fs.plantedChapterId
        ? chMap.get(fs.plantedChapterId) ?? '未知章节'
        : '未指定';
      lines.push(
        `- **[${FS_STATUS_TEXT[fs.status]}] ${fs.title}**（埋设：${planted}）`,
      );
      lines.push(`  - 摘录：「${fs.excerpt}」`);
      if (fs.note) {
        lines.push(`  - 备注：${fs.note}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function buildMarkdownFolderEntries(
  data: BookWorkspaceData,
  opts: ExportOptions,
): ExportFileEntry[] {
  const sortedChapters = [...data.chapters].sort(
    (a, b) => a.orderIndex - b.orderIndex,
  );
  const entries: ExportFileEntry[] = [];

  sortedChapters.forEach((ch, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const safeTitle = sanitizeFileSegment(ch.title || `第${idx + 1}章`);
    const lines: string[] = [`# ${ch.title}`, ''];
    if (opts.includeOutline && ch.summary.trim()) {
      lines.push(`> **本章微纲**：${ch.summary.trim()}`, '');
    }
    for (const p of extractParagraphs(ch.contentJson)) {
      lines.push(p, '');
    }
    entries.push({
      fileName: `${num}_${safeTitle}.md`,
      content: lines.join('\n'),
    });
  });

  if (opts.includeOutline || opts.includeForeshadowings) {
    const appendix: string[] = [`# 《${data.book.title}》大纲与设定附录`, ''];
    if (opts.includeOutline) {
      appendix.push('## 章节目录与微纲', '');
      sortedChapters.forEach((ch, idx) => {
        appendix.push(`${idx + 1}. **${ch.title}**（${ch.wordCount} 字）`);
        if (ch.summary) appendix.push(`   - ${ch.summary}`);
      });
      appendix.push('');
    }
    if (opts.includeForeshadowings && data.foreshadowings.length > 0) {
      appendix.push('## 伏笔追踪', '');
      for (const fs of data.foreshadowings) {
        appendix.push(
          `- [${FS_STATUS_TEXT[fs.status]}] **${fs.title}**：${fs.excerpt}`,
        );
      }
      appendix.push('');
    }
    entries.unshift({
      fileName: '00_卷纲与伏笔附录.md',
      content: appendix.join('\n'),
    });
  }

  return entries;
}

export function buildPlainText(
  data: BookWorkspaceData,
  opts: ExportOptions,
): string {
  const lines: string[] = [];
  lines.push(`《${data.book.title}》`);
  if (data.book.subtitle) {
    lines.push(data.book.subtitle);
  }
  lines.push('');
  lines.push('========================================');
  lines.push('');

  const sortedChapters = [...data.chapters].sort(
    (a, b) => a.orderIndex - b.orderIndex,
  );
  for (const ch of sortedChapters) {
    lines.push(ch.title);
    lines.push('');
    if (opts.includeOutline && ch.summary.trim()) {
      lines.push(`【微纲】${ch.summary.trim()}`);
      lines.push('');
    }
    for (const p of extractParagraphs(ch.contentJson)) {
      lines.push(`    ${p}`);
      lines.push('');
    }
    lines.push('');
  }

  if (opts.includeForeshadowings && data.foreshadowings.length > 0) {
    lines.push('================ 伏笔附录 ================');
    lines.push('');
    for (const fs of data.foreshadowings) {
      lines.push(`[${FS_STATUS_TEXT[fs.status]}] ${fs.title}`);
      lines.push(`  摘录：${fs.excerpt}`);
      if (fs.note) lines.push(`  备注：${fs.note}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

const THEME_PALETTE_FOR_EXPORT: Record<
  ThemeId,
  { bg: string; surface: string; text: string; muted: string; border: string; accent: string }
> = {
  paper: {
    bg: '#FAF7F2',
    surface: '#FFFFFF',
    text: '#2D2A27',
    muted: '#7B746C',
    border: '#E7DFD3',
    accent: '#C78748',
  },
  ink: {
    bg: '#19191B',
    surface: '#212124',
    text: '#E8E4DC',
    muted: '#9A958E',
    border: '#2F2F35',
    accent: '#DA9B5B',
  },
  celadon: {
    bg: '#EEF3EE',
    surface: '#F7FAF7',
    text: '#223028',
    muted: '#5D7064',
    border: '#D5E2D6',
    accent: '#4D7E62',
  },
  parchment: {
    bg: '#F3EAD8',
    surface: '#FAF4E8',
    text: '#3A291F',
    muted: '#7E6454',
    border: '#DFD1B8',
    accent: '#B86E2D',
  },
  mist: {
    bg: '#EDF2F6',
    surface: '#F7FAFC',
    text: '#222D36',
    muted: '#7E8E9B',
    border: '#D5DFE8',
    accent: '#BF8045',
  },
  camellia: {
    bg: '#F6EEEB',
    surface: '#FCF8F6',
    text: '#362726',
    muted: '#9B8280',
    border: '#E6D6D1',
    accent: '#C27E47',
  },
  pine: {
    bg: '#161E1C',
    surface: '#1D2724',
    text: '#E0E8E2',
    muted: '#778A81',
    border: '#2C3B36',
    accent: '#D99E61',
  },
  obsidian: {
    bg: '#1C1815',
    surface: '#25201C',
    text: '#ECE2D6',
    muted: '#8E7D70',
    border: '#38302A',
    accent: '#DD9C59',
  },
  'gruvbox-light': {
    bg: '#FBF1C7',
    surface: '#F9F5D7',
    text: '#3C3836',
    muted: '#928374',
    border: '#D5C4A1',
    accent: '#AF3A03',
  },
  'gruvbox-dark': {
    bg: '#282828',
    surface: '#32302F',
    text: '#EBDBB2',
    muted: '#928374',
    border: '#3C3836',
    accent: '#FE8019',
  },
};

export function buildStandaloneHtml(
  data: BookWorkspaceData,
  opts: ExportOptions,
): string {
  const palette =
    THEME_PALETTE_FOR_EXPORT[data.book.theme] ?? THEME_PALETTE_FOR_EXPORT.paper;
  const sortedChapters = [...data.chapters].sort(
    (a, b) => a.orderIndex - b.orderIndex,
  );

  const tocHtml = sortedChapters
    .map(
      (ch, idx) =>
        `<li><a href="#ch-${idx + 1}">${escapeHtml(ch.title)}</a></li>`,
    )
    .join('\n');

  const chaptersHtml = sortedChapters
    .map((ch, idx) => {
      const summaryBlock =
        opts.includeOutline && ch.summary.trim()
          ? `<blockquote class="summary">${escapeHtml(ch.summary.trim())}</blockquote>`
          : '';
      const paras = extractParagraphs(ch.contentJson)
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('\n');
      return `<section class="chapter" id="ch-${idx + 1}">
        <h2>${escapeHtml(ch.title)}</h2>
        ${summaryBlock}
        ${paras}
      </section>`;
    })
    .join('\n');

  const fsHtml =
    opts.includeForeshadowings && data.foreshadowings.length > 0
      ? `<section class="appendix">
          <h2>附录 · 伏笔追踪</h2>
          <ul>
            ${data.foreshadowings
              .map(
                (fs) =>
                  `<li><strong>[${FS_STATUS_TEXT[fs.status]}] ${escapeHtml(fs.title)}</strong>：${escapeHtml(fs.excerpt)}</li>`,
              )
              .join('\n')}
          </ul>
        </section>`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>《${escapeHtml(data.book.title)}》 · 墨屿 InkIsle 导出电子书</title>
  <style>
    body {
      margin: 0;
      padding: 48px 20px 96px;
      background: ${palette.bg};
      color: ${palette.text};
      font-family: "Noto Serif SC", "Songti SC", "STSong", Georgia, serif;
      line-height: 2.05;
      -webkit-font-smoothing: antialiased;
    }
    .book {
      max-width: 720px;
      margin: 0 auto;
      background: ${palette.surface};
      border: 1px solid ${palette.border};
      border-radius: 18px;
      padding: 48px 44px;
    }
    h1 { text-align: center; font-size: 30px; margin: 0 0 8px; letter-spacing: 0.08em; }
    .subtitle { text-align: center; color: ${palette.muted}; margin: 0 0 36px; font-size: 14px; }
    .toc { border-top: 1px solid ${palette.border}; border-bottom: 1px solid ${palette.border}; padding: 18px 0; margin-bottom: 42px; }
    .toc h3 { margin: 0 0 10px; font-size: 13px; color: ${palette.muted}; letter-spacing: 0.1em; }
    .toc ol { margin: 0; padding-left: 20px; }
    .toc a { color: ${palette.text}; text-decoration: none; }
    .toc a:hover { color: ${palette.accent}; }
    .chapter { margin-bottom: 52px; }
    h2 { font-size: 21px; margin: 0 0 18px; padding-bottom: 8px; border-bottom: 1px solid ${palette.border}; }
    .summary { margin: 0 0 22px; padding: 10px 16px; border-left: 3px solid ${palette.accent}; color: ${palette.muted}; font-size: 14px; }
    p { text-indent: 2em; margin: 0 0 1.25em; font-size: 17px; }
    .appendix { border-top: 1px dashed ${palette.border}; padding-top: 28px; font-size: 14.5px; color: ${palette.muted}; }
    @media (max-width: 640px) { .book { padding: 28px 20px; } }
  </style>
</head>
<body>
  <article class="book">
    <h1>《${escapeHtml(data.book.title)}》</h1>
    <p class="subtitle">${escapeHtml(data.book.subtitle || '墨屿 InkIsle 独立电子书')}</p>
    <nav class="toc"><h3>目录</h3><ol>${tocHtml}</ol></nav>
    ${chaptersHtml}
    ${fsHtml}
  </article>
</body>
</html>`;
}

export function buildPrintMarkup(
  data: BookWorkspaceData,
  opts: ExportOptions,
): string {
  const sortedChapters = [...data.chapters].sort(
    (a, b) => a.orderIndex - b.orderIndex,
  );
  const chaptersMarkup = sortedChapters
    .map((ch) => {
      const outline =
        opts.includeOutline && ch.summary.trim()
          ? `<div class="print-summary">微纲：${escapeHtml(ch.summary.trim())}</div>`
          : '';
      const paras = extractParagraphs(ch.contentJson)
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join('');
      return `<section class="print-chapter"><h2>${escapeHtml(ch.title)}</h2>${outline}${paras}</section>`;
    })
    .join('');

  return `<h1>《${escapeHtml(data.book.title)}》</h1>
    <div class="print-subtitle">${escapeHtml(data.book.subtitle || '墨屿 InkIsle 出版稿件')}</div>
    ${chaptersMarkup}`;
}

function triggerBrowserDownload(
  fileName: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveSingleExportFile(params: {
  defaultFileName: string;
  content: string;
  filterName: string;
  extensions: string[];
  mimeType: string;
}): Promise<boolean> {
  if (isTauriRuntime()) {
    const selectedPath = await saveDialog({
      defaultPath: params.defaultFileName,
      filters: [{ name: params.filterName, extensions: params.extensions }],
    });
    if (!selectedPath) return false;
    await invoke<string>('write_export_file', {
      path: selectedPath,
      content: params.content,
    });
    return true;
  }

  triggerBrowserDownload(params.defaultFileName, params.content, params.mimeType);
  return true;
}

export async function saveFolderExportFiles(
  bookTitle: string,
  entries: ExportFileEntry[],
): Promise<{ saved: boolean; count: number; mode: 'folder' | 'browser' }> {
  if (isTauriRuntime()) {
    const selectedDir = await openDialog({
      directory: true,
      multiple: false,
      title: `选择导出《${bookTitle}》分章 Markdown 的目标文件夹`,
    });
    if (!selectedDir || Array.isArray(selectedDir)) {
      return { saved: false, count: 0, mode: 'folder' };
    }
    const count = await invoke<number>('write_export_folder', {
      dirPath: selectedDir,
      files: entries,
    });
    return { saved: true, count, mode: 'folder' };
  }

  // 浏览器环境逐章下载或打包为分章合集
  entries.forEach((entry, idx) => {
    setTimeout(() => {
      triggerBrowserDownload(
        entry.fileName,
        entry.content,
        'text/markdown;charset=utf-8',
      );
    }, idx * 140);
  });
  return { saved: true, count: entries.length, mode: 'browser' };
}
