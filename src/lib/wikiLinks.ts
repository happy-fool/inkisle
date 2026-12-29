import type { Chapter, Entity, EntityKind, Foreshadowing } from '@/types/schema';
import type { WikiLinkTargetType } from '@/features/editor/extensions/WikiLink';

export interface WikiLinkCandidate {
  targetType: WikiLinkTargetType;
  targetId: string;
  label: string;
  subtitle: string;
  entityKind?: EntityKind;
}

export interface ExtractedWikiLink {
  targetType?: WikiLinkTargetType;
  targetId?: string;
  label: string;
}

export interface ResolvedWikiReference {
  sourceType: 'chapter' | 'entity';
  sourceId: string;
  sourceTitle: string;
  targetType: WikiLinkTargetType;
  targetId: string;
  targetLabel: string;
}

const RAW_WIKILINK_RE = /(?:\[\[|【【|\[【|【\[)([^\[\]【】\n]{1,48})(?:\]\]|】】|】\]|\]】)/g;

export function extractRawWikiLinkTerms(text: string): string[] {
  if (!text || (!text.includes('[') && !text.includes('【'))) return [];
  const results: string[] = [];
  RAW_WIKILINK_RE.lastIndex = 0;
  let match: RegExpExecArray | null = RAW_WIKILINK_RE.exec(text);
  while (match) {
    const raw = (match[1] ?? '').trim();
    if (raw) {
      const clean = raw.split('|')[0]?.trim() ?? raw;
      if (clean) results.push(clean);
    }
    match = RAW_WIKILINK_RE.exec(text);
  }
  return results;
}

export function extractWikiLinksFromTipTap(
  node: unknown,
  out: ExtractedWikiLink[] = [],
): ExtractedWikiLink[] {
  if (!node || typeof node !== 'object') return out;
  const obj = node as {
    type?: unknown;
    text?: unknown;
    attrs?: Record<string, unknown>;
    content?: unknown[];
  };

  if (obj.type === 'wikiLink' && obj.attrs) {
    const rawType = obj.attrs.targetType;
    const targetType: WikiLinkTargetType =
      rawType === 'chapter' || rawType === 'foreshadow' ? rawType : 'entity';
    const targetId =
      typeof obj.attrs.targetId === 'string' ? obj.attrs.targetId : '';
    const label = typeof obj.attrs.label === 'string' ? obj.attrs.label : '';
    if (label || targetId) {
      out.push({ targetType, targetId, label });
    }
    return out;
  }

  if (obj.type === 'entityMention' && obj.attrs) {
    const targetId =
      typeof obj.attrs.entityId === 'string' ? obj.attrs.entityId : '';
    const label = typeof obj.attrs.label === 'string' ? obj.attrs.label : '';
    if (targetId) {
      out.push({ targetType: 'entity', targetId, label });
    }
    return out;
  }

  if (typeof obj.text === 'string' && obj.text.includes('[[')) {
    for (const term of extractRawWikiLinkTerms(obj.text)) {
      out.push({ label: term });
    }
  }

  if (Array.isArray(obj.content)) {
    for (const child of obj.content) {
      extractWikiLinksFromTipTap(child, out);
    }
  }
  return out;
}

export function buildWikiLinkCandidates(
  entities: Entity[],
  chapters: Chapter[],
  foreshadowings: Foreshadowing[],
  query: string,
  limit = 10,
): WikiLinkCandidate[] {
  const q = query.trim().toLowerCase();
  const list: WikiLinkCandidate[] = [];

  for (const ent of entities) {
    if (
      !q ||
      ent.name.toLowerCase().includes(q) ||
      ent.aliases.some((a) => a.toLowerCase().includes(q)) ||
      ent.summary.toLowerCase().includes(q)
    ) {
      list.push({
        targetType: 'entity',
        targetId: ent.id,
        label: ent.name,
        subtitle: ent.summary || ent.aliases.join(' / ') || '设定档案',
        entityKind: ent.kind,
      });
    }
  }

  for (const fs of foreshadowings) {
    if (
      !q ||
      fs.title.toLowerCase().includes(q) ||
      fs.excerpt.toLowerCase().includes(q)
    ) {
      list.push({
        targetType: 'foreshadow',
        targetId: fs.id,
        label: fs.title,
        subtitle: fs.excerpt || fs.note || '伏笔线索',
      });
    }
  }

  for (const ch of chapters) {
    if (
      !q ||
      ch.title.toLowerCase().includes(q) ||
      ch.summary.toLowerCase().includes(q)
    ) {
      list.push({
        targetType: 'chapter',
        targetId: ch.id,
        label: ch.title,
        subtitle: ch.summary || `第 ${ch.orderIndex + 1} 章 · ${ch.wordCount} 字`,
      });
    }
  }

  // 名称精确前缀命中优先
  if (q) {
    list.sort((a, b) => {
      const aExact = a.label.toLowerCase() === q ? 0 : a.label.toLowerCase().startsWith(q) ? 1 : 2;
      const bExact = b.label.toLowerCase() === q ? 0 : b.label.toLowerCase().startsWith(q) ? 1 : 2;
      return aExact - bExact;
    });
  }

  return list.slice(0, limit);
}

export function resolveWikiLinkTerm(
  term: string,
  entities: Entity[],
  chapters: Chapter[],
  foreshadowings: Foreshadowing[],
): WikiLinkCandidate | null {
  const q = term.trim().toLowerCase();
  if (!q) return null;

  for (const ent of entities) {
    if (
      ent.name.toLowerCase() === q ||
      ent.aliases.some((a) => a.trim().toLowerCase() === q)
    ) {
      return {
        targetType: 'entity',
        targetId: ent.id,
        label: ent.name,
        subtitle: ent.summary,
        entityKind: ent.kind,
      };
    }
  }

  for (const fs of foreshadowings) {
    if (fs.title.trim().toLowerCase() === q) {
      return {
        targetType: 'foreshadow',
        targetId: fs.id,
        label: fs.title,
        subtitle: fs.excerpt || fs.note,
      };
    }
  }

  for (const ch of chapters) {
    if (ch.title.trim().toLowerCase() === q) {
      return {
        targetType: 'chapter',
        targetId: ch.id,
        label: ch.title,
        subtitle: ch.summary,
      };
    }
  }

  return null;
}

/** 汇总全书章节与设定文本中的所有 [[词条]] 引用边（已去重） */
export function collectBookWikiReferences(
  chapters: Chapter[],
  entities: Entity[],
  foreshadowings: Foreshadowing[],
): ResolvedWikiReference[] {
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const fsById = new Map(foreshadowings.map((f) => [f.id, f]));
  const seen = new Set<string>();
  const refs: ResolvedWikiReference[] = [];

  const pushRef = (ref: ResolvedWikiReference) => {
    if (ref.sourceType === ref.targetType && ref.sourceId === ref.targetId) {
      return;
    }
    const key = `${ref.sourceType}:${ref.sourceId}->${ref.targetType}:${ref.targetId}`;
    if (seen.has(key)) return;
    seen.add(key);
    refs.push(ref);
  };

  for (const ch of chapters) {
    const extracted = extractWikiLinksFromTipTap(ch.contentJson);
    for (const item of extracted) {
      if (item.targetId && item.targetType) {
        if (item.targetType === 'entity' && entityById.has(item.targetId)) {
          const ent = entityById.get(item.targetId)!;
          pushRef({
            sourceType: 'chapter',
            sourceId: ch.id,
            sourceTitle: ch.title,
            targetType: 'entity',
            targetId: ent.id,
            targetLabel: ent.name,
          });
          continue;
        }
        if (item.targetType === 'chapter' && chapterById.has(item.targetId)) {
          const targetCh = chapterById.get(item.targetId)!;
          pushRef({
            sourceType: 'chapter',
            sourceId: ch.id,
            sourceTitle: ch.title,
            targetType: 'chapter',
            targetId: targetCh.id,
            targetLabel: targetCh.title,
          });
          continue;
        }
        if (item.targetType === 'foreshadow' && fsById.has(item.targetId)) {
          const targetFs = fsById.get(item.targetId)!;
          pushRef({
            sourceType: 'chapter',
            sourceId: ch.id,
            sourceTitle: ch.title,
            targetType: 'foreshadow',
            targetId: targetFs.id,
            targetLabel: targetFs.title,
          });
          continue;
        }
      }
      if (item.label) {
        const resolved = resolveWikiLinkTerm(
          item.label,
          entities,
          chapters,
          foreshadowings,
        );
        if (resolved) {
          pushRef({
            sourceType: 'chapter',
            sourceId: ch.id,
            sourceTitle: ch.title,
            targetType: resolved.targetType,
            targetId: resolved.targetId,
            targetLabel: resolved.label,
          });
        }
      }
    }
  }

  for (const ent of entities) {
    const combined = `${ent.summary ?? ''}\n${ent.detailsMd ?? ''}`;
    for (const term of extractRawWikiLinkTerms(combined)) {
      const resolved = resolveWikiLinkTerm(
        term,
        entities,
        chapters,
        foreshadowings,
      );
      if (resolved) {
        pushRef({
          sourceType: 'entity',
          sourceId: ent.id,
          sourceTitle: ent.name,
          targetType: resolved.targetType,
          targetId: resolved.targetId,
          targetLabel: resolved.label,
        });
      }
    }
  }

  return refs;
}
