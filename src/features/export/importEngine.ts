import { createId } from '@/lib/device';
import { countTipTapWords } from '@/lib/wordCount';
import type {
  BookWorkspaceData,
  ForeshadowStatus,
} from '@/types/schema';

export interface ParsedImportChapter {
  title: string;
  volumeName: string;
  summary: string;
  paragraphs: string[];
  wordCount: number;
}

export interface ParsedImportForeshadowing {
  title: string;
  excerpt: string;
  note: string;
  status: ForeshadowStatus;
  plantedChapterTitle?: string;
}

export interface ParsedDocumentImport {
  kind: 'document';
  sourceFormat: 'md' | 'txt' | 'html';
  sourceFileNames: string[];
  bookTitle: string;
  subtitle: string;
  chapters: ParsedImportChapter[];
  foreshadowings: ParsedImportForeshadowing[];
  totalWords: number;
}

export interface ParsedBackupImport {
  kind: 'backup';
  sourceFormat: 'json';
  sourceFileNames: string[];
  workspace: BookWorkspaceData;
  totalWords: number;
}

export type ParsedImportResult = ParsedDocumentImport | ParsedBackupImport;

export function paragraphsToTipTapDoc(
  paragraphs: string[],
): Record<string, unknown> {
  const clean = paragraphs
    .map((p) => p.replace(/^[\u3000\s]+/, '').trim())
    .filter(Boolean);

  if (clean.length === 0) {
    return {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    };
  }

  return {
    type: 'doc',
    content: clean.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

export function isValidBackupWorkspace(raw: unknown): raw is BookWorkspaceData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.book === 'object' &&
    obj.book !== null &&
    Array.isArray(obj.chapters) &&
    Array.isArray(obj.entities) &&
    Array.isArray(obj.foreshadowings)
  );
}

/**
 * 为导入为新书的 JSON 备份重新签发不冲突的 ID，避免覆盖现有书籍
 */
export function remapWorkspaceIdsAsNewBook(
  source: BookWorkspaceData,
  deviceId: string,
): BookWorkspaceData {
  const now = Date.now();
  const newBookId = createId('book');
  const chapterIdMap = new Map<string, string>();
  const entityIdMap = new Map<string, string>();
  const fsIdMap = new Map<string, string>();
  const pinIdMap = new Map<string, string>();
  const nodeIdMap = new Map<string, string>();
  const newMapId = createId('map');

  for (const ch of source.chapters) {
    chapterIdMap.set(ch.id, createId('ch'));
  }
  for (const ent of source.entities) {
    entityIdMap.set(ent.id, createId(`ent_${ent.kind.slice(0, 4)}`));
  }
  for (const fs of source.foreshadowings) {
    fsIdMap.set(fs.id, createId('fs'));
  }
  for (const pin of source.mapPins ?? []) {
    pinIdMap.set(pin.id, createId('pin'));
  }
  for (const bn of source.boardNodes ?? []) {
    nodeIdMap.set(bn.id, createId('bn'));
  }

  return {
    book: {
      ...source.book,
      id: newBookId,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    },
    chapters: source.chapters.map((ch) => ({
      ...ch,
      id: chapterIdMap.get(ch.id) ?? createId('ch'),
      bookId: newBookId,
      primaryPinId: ch.primaryPinId
        ? pinIdMap.get(ch.primaryPinId) ?? null
        : null,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    })),
    chapterSnapshots: [],
    entities: source.entities.map((ent) => ({
      ...ent,
      id: entityIdMap.get(ent.id) ?? createId('ent'),
      bookId: newBookId,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    })),
    foreshadowings: source.foreshadowings.map((fs) => ({
      ...fs,
      id: fsIdMap.get(fs.id) ?? createId('fs'),
      bookId: newBookId,
      plantedChapterId: fs.plantedChapterId
        ? chapterIdMap.get(fs.plantedChapterId) ?? null
        : null,
      resolvedChapterId: fs.resolvedChapterId
        ? chapterIdMap.get(fs.resolvedChapterId) ?? null
        : null,
      linkedEntityIds: fs.linkedEntityIds
        .map((id) => entityIdMap.get(id))
        .filter((id): id is string => Boolean(id)),
      updatedAt: now,
      deletedAt: null,
      deviceId,
    })),
    worldMap: source.worldMap
      ? {
          ...source.worldMap,
          id: newMapId,
          bookId: newBookId,
          bgImagePath: null,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        }
      : {
          id: newMapId,
          bookId: newBookId,
          name: `${source.book.title} · 世界地图`,
          bgImagePath: null,
          width: 1200,
          height: 720,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        },
    mapPins: (source.mapPins ?? []).map((pin) => ({
      ...pin,
      id: pinIdMap.get(pin.id) ?? createId('pin'),
      mapId: newMapId,
      entityId: pin.entityId ? entityIdMap.get(pin.entityId) ?? null : null,
      updatedAt: now,
      deletedAt: null,
      deviceId,
    })),
    mapRoutes: (source.mapRoutes ?? [])
      .map((route) => {
        const fromPinId = pinIdMap.get(route.fromPinId);
        const toPinId = pinIdMap.get(route.toPinId);
        if (!fromPinId || !toPinId) return null;
        return {
          ...route,
          id: createId('route'),
          mapId: newMapId,
          fromPinId,
          toPinId,
          chapterId: route.chapterId
            ? chapterIdMap.get(route.chapterId) ?? null
            : null,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null),
    boardNodes: (source.boardNodes ?? [])
      .map((bn) => {
        const newRefId =
          bn.refType === 'entity'
            ? entityIdMap.get(bn.refId)
            : bn.refType === 'foreshadowing'
              ? fsIdMap.get(bn.refId)
              : bn.refId;
        if (!newRefId) return null;
        return {
          ...bn,
          id: nodeIdMap.get(bn.id) ?? createId('bn'),
          bookId: newBookId,
          refId: newRefId,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        };
      })
      .filter((n): n is NonNullable<typeof n> => n !== null),
    boardEdges: (source.boardEdges ?? [])
      .map((edge) => {
        const sourceNodeId = nodeIdMap.get(edge.sourceNodeId);
        const targetNodeId = nodeIdMap.get(edge.targetNodeId);
        if (!sourceNodeId || !targetNodeId) return null;
        return {
          ...edge,
          id: createId('be'),
          bookId: newBookId,
          sourceNodeId,
          targetNodeId,
          updatedAt: now,
          deletedAt: null,
          deviceId,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null),
  };
}

function stripBookBrackets(raw: string): string {
  return raw.trim().replace(/^《/, '').replace(/》$/, '').trim();
}

function parseFsStatus(raw: string): ForeshadowStatus {
  if (raw.includes('已回收')) return 'resolved';
  if (raw.includes('已铺垫')) return 'hinted';
  return 'planted';
}

function finalizeChapter(draft: {
  title: string;
  volumeName: string;
  summary: string;
  paragraphs: string[];
}): ParsedImportChapter {
  const doc = paragraphsToTipTapDoc(draft.paragraphs);
  return {
    title: draft.title.trim() || '未命名章节',
    volumeName: draft.volumeName.trim() || '第一卷',
    summary: draft.summary.trim(),
    paragraphs: draft.paragraphs.filter((p) => p.trim().length > 0),
    wordCount: countTipTapWords(doc),
  };
}

function parseMarkdownText(
  text: string,
  fallbackTitle: string,
): {
  bookTitle: string;
  subtitle: string;
  chapters: ParsedImportChapter[];
  foreshadowings: ParsedImportForeshadowing[];
} {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let bookTitle = fallbackTitle;
  let subtitle = '';
  let currentVolume = '第一卷';
  const chapters: ParsedImportChapter[] = [];
  const foreshadowings: ParsedImportForeshadowing[] = [];

  let currentChapter: {
    title: string;
    volumeName: string;
    summary: string;
    paragraphs: string[];
  } | null = null;
  let inFsAppendix = false;
  let currentFs: ParsedImportForeshadowing | null = null;

  const pushChapter = () => {
    if (!currentChapter) return;
    if (
      currentChapter.paragraphs.length > 0 ||
      currentChapter.summary.length > 0 ||
      chapters.length === 0
    ) {
      chapters.push(finalizeChapter(currentChapter));
    }
    currentChapter = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed === '---') {
      continue;
    }

    if (trimmed.startsWith('# ')) {
      const heading = stripBookBrackets(trimmed.slice(2));
      if (chapters.length === 0 && !currentChapter) {
        bookTitle = heading || fallbackTitle;
      } else {
        currentVolume = heading || currentVolume;
      }
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const heading = trimmed.slice(3).trim();
      if (heading.includes('伏笔追踪') || heading.includes('附录')) {
        pushChapter();
        inFsAppendix = true;
        continue;
      }
      inFsAppendix = false;
      pushChapter();
      currentChapter = {
        title: heading,
        volumeName: currentVolume,
        summary: '',
        paragraphs: [],
      };
      continue;
    }

    if (inFsAppendix) {
      const fsHeaderMatch = trimmed.match(
        /^-\s*(?:\*\*)?\[([^\]]+)\]\s*(.+?)(?:\*\*)?(?:（埋设：(.+?)）)?$/,
      );
      if (fsHeaderMatch) {
        if (currentFs) foreshadowings.push(currentFs);
        const statusStr = fsHeaderMatch[1] ?? '';
        const rawTitle = (fsHeaderMatch[2] ?? '').replace(/\*\*/g, '').trim();
        const colonIdx = rawTitle.indexOf('：');
        if (colonIdx > 0 && !fsHeaderMatch[3]) {
          currentFs = {
            status: parseFsStatus(statusStr),
            title: rawTitle.slice(0, colonIdx).trim(),
            excerpt: rawTitle.slice(colonIdx + 1).trim(),
            note: '',
          };
        } else {
          currentFs = {
            status: parseFsStatus(statusStr),
            title: rawTitle,
            excerpt: rawTitle,
            note: '',
            plantedChapterTitle: fsHeaderMatch[3]?.trim(),
          };
        }
        continue;
      }
      if (currentFs) {
        const excerptMatch = trimmed.match(/^-\s*摘录：(?:「)?(.+?)(?:」)?$/);
        if (excerptMatch && excerptMatch[1]) {
          currentFs.excerpt = excerptMatch[1].trim();
          continue;
        }
        const noteMatch = trimmed.match(/^-\s*备注：(.+)$/);
        if (noteMatch && noteMatch[1]) {
          currentFs.note = noteMatch[1].trim();
          continue;
        }
      }
      continue;
    }

    // 副标题或本章微纲引用行
    if (trimmed.startsWith('>')) {
      const quoteText = trimmed.slice(1).trim();
      const summaryMatch = quoteText.match(/^(?:\*\*)?本章微纲(?:\*\*)?[：:]\s*(.+)$/);
      if (summaryMatch && summaryMatch[1] && currentChapter) {
        currentChapter.summary = summaryMatch[1].trim();
      } else if (!currentChapter && !subtitle) {
        subtitle = quoteText;
      } else if (currentChapter) {
        currentChapter.paragraphs.push(quoteText);
      }
      continue;
    }

    if (!currentChapter) {
      currentChapter = {
        title: fallbackTitle,
        volumeName: currentVolume,
        summary: '',
        paragraphs: [],
      };
    }
    currentChapter.paragraphs.push(trimmed);
  }

  pushChapter();
  if (currentFs) foreshadowings.push(currentFs);

  return { bookTitle, subtitle, chapters, foreshadowings };
}

const CHAPTER_HEADING_REGEX =
  /^(?:第[零一二三四五六七八九十百千万两0-9]{1,7}[章回节幕篇]|Chapter\s+\d+|序章|楔子|引子|尾声|终章|番外)/i;
const VOLUME_HEADING_REGEX =
  /^(?:第[零一二三四五六七八九十百千万两0-9]{1,5}[卷部]|卷[零一二三四五六七八九十百千万两0-9]{1,5})/;

function parsePlainTextNovel(
  text: string,
  fallbackTitle: string,
): {
  bookTitle: string;
  subtitle: string;
  chapters: ParsedImportChapter[];
  foreshadowings: ParsedImportForeshadowing[];
} {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let bookTitle = fallbackTitle;
  let subtitle = '';
  let currentVolume = '第一卷';
  const chapters: ParsedImportChapter[] = [];
  const foreshadowings: ParsedImportForeshadowing[] = [];

  let headerDone = false;
  let inFsAppendix = false;
  let currentChapter: {
    title: string;
    volumeName: string;
    summary: string;
    paragraphs: string[];
  } | null = null;
  let currentFs: ParsedImportForeshadowing | null = null;

  const pushChapter = () => {
    if (!currentChapter) return;
    if (
      currentChapter.paragraphs.length > 0 ||
      currentChapter.summary.length > 0
    ) {
      chapters.push(finalizeChapter(currentChapter));
    }
    currentChapter = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (/^={6,}.*伏笔附录.*={6,}$/.test(trimmed)) {
      pushChapter();
      inFsAppendix = true;
      continue;
    }

    if (/^={8,}$/.test(trimmed)) {
      headerDone = true;
      continue;
    }

    if (inFsAppendix) {
      const fsMatch = trimmed.match(/^\[([^\]]+)\]\s*(.+)$/);
      if (fsMatch) {
        if (currentFs) foreshadowings.push(currentFs);
        currentFs = {
          status: parseFsStatus(fsMatch[1] ?? ''),
          title: (fsMatch[2] ?? '').trim(),
          excerpt: (fsMatch[2] ?? '').trim(),
          note: '',
        };
        continue;
      }
      if (currentFs) {
        if (trimmed.startsWith('摘录：')) {
          currentFs.excerpt = trimmed.slice(3).trim();
          continue;
        }
        if (trimmed.startsWith('备注：')) {
          currentFs.note = trimmed.slice(3).trim();
          continue;
        }
      }
      continue;
    }

    // 顶部书名《xxx》与副标题识别
    if (!headerDone && !currentChapter && i < 6) {
      if (/^《.+》$/.test(trimmed)) {
        bookTitle = stripBookBrackets(trimmed) || fallbackTitle;
        continue;
      }
      if (
        !CHAPTER_HEADING_REGEX.test(trimmed) &&
        !VOLUME_HEADING_REGEX.test(trimmed) &&
        trimmed.length <= 42 &&
        lines.slice(i + 1, i + 5).some((l) => /^={8,}$/.test(l.trim()))
      ) {
        subtitle = trimmed;
        continue;
      }
    }

    const isIndentedBody = /^(\u3000{2,}|\s{2,})/.test(rawLine);

    if (!isIndentedBody && trimmed.length <= 42 && VOLUME_HEADING_REGEX.test(trimmed)) {
      currentVolume = trimmed;
      headerDone = true;
      continue;
    }

    if (!isIndentedBody && trimmed.length <= 48 && CHAPTER_HEADING_REGEX.test(trimmed)) {
      headerDone = true;
      pushChapter();
      currentChapter = {
        title: trimmed,
        volumeName: currentVolume,
        summary: '',
        paragraphs: [],
      };
      continue;
    }

    if (trimmed.startsWith('【微纲】') && currentChapter) {
      currentChapter.summary = trimmed.slice(4).trim();
      continue;
    }

    // InkIsle 导出的章节标题不缩进且紧跟空行，尝试识别非缩进短标题
    if (
      headerDone &&
      !isIndentedBody &&
      trimmed.length <= 36 &&
      !trimmed.endsWith('。') &&
      !trimmed.endsWith('”') &&
      !trimmed.endsWith('！') &&
      !trimmed.endsWith('？') &&
      (i === 0 || (lines[i - 1]?.trim() ?? '') === '') &&
      (lines[i + 1]?.trim() ?? '') === '' &&
      (currentChapter === null || currentChapter.paragraphs.length > 0)
    ) {
      pushChapter();
      currentChapter = {
        title: trimmed,
        volumeName: currentVolume,
        summary: '',
        paragraphs: [],
      };
      continue;
    }

    headerDone = true;
    if (!currentChapter) {
      currentChapter = {
        title: '第一章 正文',
        volumeName: currentVolume,
        summary: '',
        paragraphs: [],
      };
    }
    currentChapter.paragraphs.push(trimmed);
  }

  pushChapter();
  if (currentFs) foreshadowings.push(currentFs);

  return { bookTitle, subtitle, chapters, foreshadowings };
}

function parseHtmlNovel(
  html: string,
  fallbackTitle: string,
): {
  bookTitle: string;
  subtitle: string;
  chapters: ParsedImportChapter[];
  foreshadowings: ParsedImportForeshadowing[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const h1Text = doc.querySelector('h1')?.textContent ?? '';
  const bookTitle = stripBookBrackets(h1Text) || fallbackTitle;
  const subtitle = (doc.querySelector('.subtitle')?.textContent ?? '').trim();

  const chapters: ParsedImportChapter[] = [];
  const foreshadowings: ParsedImportForeshadowing[] = [];

  const chapterSections = Array.from(doc.querySelectorAll('section.chapter'));
  if (chapterSections.length > 0) {
    for (const sec of chapterSections) {
      const title = (sec.querySelector('h2')?.textContent ?? '未命名章节').trim();
      const summary = (sec.querySelector('.summary')?.textContent ?? '').trim();
      const paragraphs = Array.from(sec.querySelectorAll('p'))
        .map((p) => (p.textContent ?? '').trim())
        .filter(Boolean);
      chapters.push(
        finalizeChapter({
          title,
          volumeName: '第一卷',
          summary,
          paragraphs,
        }),
      );
    }
  } else {
    // 通用 HTML 回退解析：按 h2 分章
    const bodyChildren = Array.from(
      (doc.querySelector('article') ?? doc.body).children,
    );
    let curr: {
      title: string;
      volumeName: string;
      summary: string;
      paragraphs: string[];
    } | null = null;
    for (const el of bodyChildren) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'nav' || el.classList.contains('toc') || el.classList.contains('appendix')) {
        continue;
      }
      if (tag === 'h2') {
        if (curr) chapters.push(finalizeChapter(curr));
        curr = {
          title: (el.textContent ?? '未命名章节').trim(),
          volumeName: '第一卷',
          summary: '',
          paragraphs: [],
        };
      } else if (tag === 'p' || tag === 'blockquote') {
        const text = (el.textContent ?? '').trim();
        if (!text) continue;
        if (!curr) {
          curr = {
            title: bookTitle,
            volumeName: '第一卷',
            summary: '',
            paragraphs: [],
          };
        }
        curr.paragraphs.push(text);
      }
    }
    if (curr) chapters.push(finalizeChapter(curr));
  }

  const appendixItems = Array.from(doc.querySelectorAll('.appendix li'));
  for (const li of appendixItems) {
    const raw = (li.textContent ?? '').trim();
    const match = raw.match(/^\[([^\]]+)\]\s*(.+?)[：:](.+)$/);
    if (match) {
      foreshadowings.push({
        status: parseFsStatus(match[1] ?? ''),
        title: (match[2] ?? '').trim(),
        excerpt: (match[3] ?? '').trim(),
        note: '',
      });
    }
  }

  return { bookTitle, subtitle, chapters, foreshadowings };
}

/**
 * 统一入口：解析用户选择的一个或多个文件（支持 .json / .md / .txt / .html）
 */
export async function parseImportedFiles(
  files: File[],
): Promise<ParsedImportResult> {
  if (files.length === 0) {
    throw new Error('未选择任何文件');
  }

  const sortedFiles = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
  );
  const firstFile = sortedFiles[0]!;
  const firstExt = firstFile.name.split('.').pop()?.toLowerCase() ?? '';

  // 1. JSON 完整工程备份
  if (firstExt === 'json') {
    const text = await firstFile.text();
    const parsed: unknown = JSON.parse(text);
    if (!isValidBackupWorkspace(parsed)) {
      throw new Error('JSON 备份格式无效，缺少核心书稿数据');
    }
    const totalWords = parsed.chapters.reduce(
      (sum, ch) => sum + (ch.wordCount || countTipTapWords(ch.contentJson)),
      0,
    );
    return {
      kind: 'backup',
      sourceFormat: 'json',
      sourceFileNames: [firstFile.name],
      workspace: parsed,
      totalWords,
    };
  }

  // 2. 多文件 Markdown（例如分章导出的文件夹）
  if (sortedFiles.length > 1) {
    let bookTitle = '导入作品';
    let subtitle = '';
    const chapters: ParsedImportChapter[] = [];
    const foreshadowings: ParsedImportForeshadowing[] = [];

    for (const file of sortedFiles) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const text = await file.text();

      if (ext === 'md' || ext === 'markdown') {
        if (baseName.startsWith('00_') && baseName.includes('附录')) {
          const parsedAppendix = parseMarkdownText(text, bookTitle);
          if (parsedAppendix.bookTitle) {
            bookTitle = parsedAppendix.bookTitle.replace(/大纲与设定附录$/, '').trim() || bookTitle;
          }
          foreshadowings.push(...parsedAppendix.foreshadowings);
          continue;
        }
        // 单章 md 文件：如果以 # 开头直接作为本章标题
        const lines = text.replace(/\r\n/g, '\n').split('\n');
        const firstHeading = lines.find((l) => l.trim().startsWith('# '));
        const normalizedMd = firstHeading
          ? text.replace(/^#\s+/m, '## ')
          : text;
        const parsed = parseMarkdownText(
          normalizedMd,
          baseName.replace(/^\d+_/, ''),
        );
        chapters.push(...parsed.chapters);
        foreshadowings.push(...parsed.foreshadowings);
      } else if (ext === 'txt') {
        const parsed = parsePlainTextNovel(text, baseName);
        chapters.push(...parsed.chapters);
        foreshadowings.push(...parsed.foreshadowings);
      } else if (ext === 'html' || ext === 'htm') {
        const parsed = parseHtmlNovel(text, baseName);
        if (bookTitle === '导入作品' && parsed.bookTitle) {
          bookTitle = parsed.bookTitle;
          subtitle = parsed.subtitle;
        }
        chapters.push(...parsed.chapters);
        foreshadowings.push(...parsed.foreshadowings);
      }
    }

    if (chapters.length === 0) {
      throw new Error('未能从所选文件中解析出有效章节内容');
    }

    return {
      kind: 'document',
      sourceFormat: 'md',
      sourceFileNames: sortedFiles.map((f) => f.name),
      bookTitle,
      subtitle,
      chapters,
      foreshadowings,
      totalWords: chapters.reduce((sum, c) => sum + c.wordCount, 0),
    };
  }

  // 3. 单文件解析（.md / .txt / .html）
  const baseName = firstFile.name.replace(/\.[^.]+$/, '');
  const text = await firstFile.text();

  if (firstExt === 'md' || firstExt === 'markdown') {
    const parsed = parseMarkdownText(text, baseName);
    if (parsed.chapters.length === 0) {
      throw new Error('未能从该 Markdown 文件中解析出正文内容');
    }
    return {
      kind: 'document',
      sourceFormat: 'md',
      sourceFileNames: [firstFile.name],
      ...parsed,
      totalWords: parsed.chapters.reduce((sum, c) => sum + c.wordCount, 0),
    };
  }

  if (firstExt === 'html' || firstExt === 'htm') {
    const parsed = parseHtmlNovel(text, baseName);
    if (parsed.chapters.length === 0) {
      throw new Error('未能从该 HTML 文件中解析出正文内容');
    }
    return {
      kind: 'document',
      sourceFormat: 'html',
      sourceFileNames: [firstFile.name],
      ...parsed,
      totalWords: parsed.chapters.reduce((sum, c) => sum + c.wordCount, 0),
    };
  }

  if (firstExt === 'txt') {
    const parsed = parsePlainTextNovel(text, baseName);
    if (parsed.chapters.length === 0) {
      throw new Error('未能从该纯文本文件中解析出正文内容');
    }
    return {
      kind: 'document',
      sourceFormat: 'txt',
      sourceFileNames: [firstFile.name],
      ...parsed,
      totalWords: parsed.chapters.reduce((sum, c) => sum + c.wordCount, 0),
    };
  }

  throw new Error('暂不支持此文件格式，请选择 .md / .txt / .html / .json 文件');
}
