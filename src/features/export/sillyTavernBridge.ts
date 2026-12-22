import { makeStageItemKey } from '@/stores/boardStageStore';
import type { EntityRelationLink } from '@/stores/entityLinkStore';
import type { Entity, EntityKind } from '@/types/schema';

export interface SillyTavernLoreEntry {
  uid: number;
  key: string[];
  keysecondary: string[];
  comment: string;
  content: string;
  constant: boolean;
  selective: boolean;
  order: number;
  position: number;
  disable: boolean;
  excludeRecursion: boolean;
  probability: number;
  useProbability: boolean;
  depth: number;
  group: string;
  scanDepth: null;
  caseSensitive: boolean;
  matchWholeWords: boolean;
}

export interface SillyTavernWorldBook {
  name: string;
  description: string;
  scanDepth: number;
  tokenBudget: number;
  recursiveScanning: boolean;
  entries: Record<string, SillyTavernLoreEntry>;
  extensions: Record<string, unknown>;
}

export interface SillyTavernCharaCardV2 {
  spec: 'chara_card_v2';
  spec_version: '2.0';
  data: {
    name: string;
    description: string;
    personality: string;
    scenario: string;
    first_mes: string;
    mes_example: string;
    creator_notes: string;
    system_prompt: string;
    post_history_instructions: string;
    alternate_greetings: string[];
    tags: string[];
    character_book?: {
      name: string;
      description: string;
      scanDepth: number;
      tokenBudget: number;
      recursiveScanning: boolean;
      entries: Array<{
        id: number;
        keys: string[];
        secondary_keys: string[];
        comment: string;
        content: string;
        constant: boolean;
        selective: boolean;
        order: number;
        position: number;
        disable: boolean;
        depth: number;
        group: string;
        case_sensitive: boolean;
        match_whole_words: boolean;
      }>;
    };
  };
}

export interface ParsedSillyTavernImport {
  sourceKind: 'worldbook' | 'character_card';
  sourceName: string;
  entities: Array<{
    kind: EntityKind;
    name: string;
    aliases: string[];
    summary: string;
    detailsMd: string;
    tags: string[];
  }>;
}

function buildEntityLoreContent(
  entity: Entity,
  links: EntityRelationLink[],
  entityMap: Map<string, Entity>,
): string {
  const kindLabel =
    entity.kind === 'character'
      ? '角色'
      : entity.kind === 'location'
        ? '地点'
        : '世界观设定';
  const lines: string[] = [`【${kindLabel}】${entity.name}`];
  if (entity.summary.trim()) {
    lines.push(`定位：${entity.summary.trim()}`);
  }
  if (entity.detailsMd.trim()) {
    lines.push(entity.detailsMd.trim());
  }

  const relatedLines: string[] = [];
  for (const link of links) {
    if (link.sourceEntityId === entity.id) {
      const peer = entityMap.get(link.targetEntityId);
      if (peer) relatedLines.push(`- ${link.relationLabel} → ${peer.name}`);
    } else if (link.targetEntityId === entity.id) {
      const peer = entityMap.get(link.sourceEntityId);
      if (peer) relatedLines.push(`- ${peer.name} → ${link.relationLabel}`);
    }
  }
  if (relatedLines.length > 0) {
    lines.push(`关联关系：\n${relatedLines.join('\n')}`);
  }

  return lines.join('\n\n');
}

/**
 * 将墨屿当前作品的世界观设定集（含别名、全书常驻与双链关系）导出为标准 SillyTavern 世界书 JSON。
 */
export function buildSillyTavernWorldBook(params: {
  bookTitle: string;
  bookSubtitle: string;
  entities: Entity[];
  entityLinks: EntityRelationLink[];
  globalItemKeys: string[];
}): SillyTavernWorldBook {
  const globalSet = new Set(params.globalItemKeys);
  const entityMap = new Map(params.entities.map((e) => [e.id, e]));
  const entries: Record<string, SillyTavernLoreEntry> = {};

  params.entities.forEach((ent, idx) => {
    const keys = Array.from(
      new Set(
        [ent.name, ...ent.aliases]
          .map((k) => k.trim())
          .filter((k) => k.length > 0),
      ),
    );
    const isConstant = globalSet.has(makeStageItemKey('entity', ent.id));
    entries[String(idx)] = {
      uid: idx,
      key: keys,
      keysecondary: [],
      comment: `[${ent.kind}] ${ent.name}`,
      content: buildEntityLoreContent(ent, params.entityLinks, entityMap),
      constant: isConstant,
      selective: false,
      order: 100 + idx,
      position: 0,
      disable: false,
      excludeRecursion: false,
      probability: 100,
      useProbability: false,
      depth: 4,
      group: ent.kind,
      scanDepth: null,
      caseSensitive: false,
      matchWholeWords: false,
    };
  });

  return {
    name: `${params.bookTitle} · 墨屿世界书`,
    description: params.bookSubtitle || '由 InkIsle（墨屿）世界观设定集导出',
    scanDepth: 4,
    tokenBudget: 1024,
    recursiveScanning: true,
    entries,
    extensions: { source: 'inkisle' },
  };
}

/**
 * 将墨屿单个角色（及其双链关联的世界观）导出为标准 SillyTavern Character Card V2 JSON。
 */
export function buildSillyTavernCharacterCard(params: {
  bookTitle: string;
  character: Entity;
  allEntities: Entity[];
  entityLinks: EntityRelationLink[];
}): SillyTavernCharaCardV2 {
  const { character, allEntities, entityLinks } = params;
  const entityMap = new Map(allEntities.map((e) => [e.id, e]));

  const linkedPeerIds = new Set<string>();
  for (const link of entityLinks) {
    if (link.sourceEntityId === character.id) {
      linkedPeerIds.add(link.targetEntityId);
    } else if (link.targetEntityId === character.id) {
      linkedPeerIds.add(link.sourceEntityId);
    }
  }

  const linkedEntities = Array.from(linkedPeerIds)
    .map((id) => entityMap.get(id))
    .filter((e): e is Entity => Boolean(e));

  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: character.name,
      description: buildEntityLoreContent(character, entityLinks, entityMap),
      personality: character.summary || character.tags.join('、'),
      scenario: `出自《${params.bookTitle}》世界观`,
      first_mes: '',
      mes_example: '',
      creator_notes: `由 InkIsle（墨屿）导出，包含 ${linkedEntities.length} 条双链设定。`,
      system_prompt: '',
      post_history_instructions: '',
      alternate_greetings: [],
      tags: character.tags,
      ...(linkedEntities.length > 0
        ? {
            character_book: {
              name: `${character.name} · 关联设定`,
              description: `《${params.bookTitle}》中与 ${character.name} 双链关联的世界观词条`,
              scanDepth: 4,
              tokenBudget: 768,
              recursiveScanning: true,
              entries: linkedEntities.map((ent, idx) => ({
                id: idx,
                keys: Array.from(
                  new Set([ent.name, ...ent.aliases].filter((s) => s.trim())),
                ),
                secondary_keys: [],
                comment: ent.name,
                content: buildEntityLoreContent(ent, entityLinks, entityMap),
                constant: false,
                selective: false,
                order: 100 + idx,
                position: 0,
                disable: false,
                depth: 4,
                group: ent.kind,
                case_sensitive: false,
                match_whole_words: false,
              })),
            },
          }
        : {}),
    },
  };
}

/**
 * 解析 SillyTavern 世界书（World Info）或角色卡 V2 JSON，转为墨屿设定词条列表。
 */
export function parseSillyTavernJson(
  rawText: string,
  fileName: string,
): ParsedSillyTavernImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('所选文件不是有效的 JSON 格式。');
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('JSON 根结构无效。');
  }
  const root = parsed as Record<string, unknown>;

  // 1. Character Card V2
  if (
    root.spec === 'chara_card_v2' &&
    typeof root.data === 'object' &&
    root.data !== null
  ) {
    const data = root.data as Record<string, unknown>;
    const charName =
      typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : fileName.replace(/\.json$/i, '');
    const description =
      typeof data.description === 'string' ? data.description.trim() : '';
    const personality =
      typeof data.personality === 'string' ? data.personality.trim() : '';
    const scenario =
      typeof data.scenario === 'string' ? data.scenario.trim() : '';
    const tags = Array.isArray(data.tags)
      ? data.tags.filter((t): t is string => typeof t === 'string')
      : [];

    const entities: ParsedSillyTavernImport['entities'] = [
      {
        kind: 'character',
        name: charName,
        aliases: [],
        summary: personality.slice(0, 60) || 'SillyTavern 导入角色',
        detailsMd: [description, scenario ? `场景背景：${scenario}` : '']
          .filter(Boolean)
          .join('\n\n'),
        tags,
      },
    ];

    const charBook = data.character_book as
      | { entries?: unknown[] }
      | undefined;
    if (charBook && Array.isArray(charBook.entries)) {
      for (const item of charBook.entries) {
        if (typeof item !== 'object' || item === null) continue;
        const e = item as Record<string, unknown>;
        const keys = Array.isArray(e.keys)
          ? e.keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          : [];
        const name =
          (typeof e.comment === 'string' && e.comment.trim()) ||
          keys[0] ||
          '';
        const content =
          typeof e.content === 'string' ? e.content.trim() : '';
        if (!name && !content) continue;
        entities.push({
          kind: 'lore',
          name: name || '未命名设定',
          aliases: keys.filter((k) => k !== name),
          summary: content.slice(0, 50),
          detailsMd: content,
          tags: ['酒馆世界书'],
        });
      }
    }

    return {
      sourceKind: 'character_card',
      sourceName: charName,
      entities,
    };
  }

  // 2. Standalone World Info / Lorebook (entries as object map or array)
  const rawEntries = root.entries;
  const entryList: unknown[] = Array.isArray(rawEntries)
    ? rawEntries
    : typeof rawEntries === 'object' && rawEntries !== null
      ? Object.values(rawEntries as Record<string, unknown>)
      : [];

  if (entryList.length === 0) {
    throw new Error(
      '未识别到 SillyTavern 世界书（entries）或角色卡 V2（chara_card_v2）结构。',
    );
  }

  const entities: ParsedSillyTavernImport['entities'] = [];
  for (const rawEntry of entryList) {
    if (typeof rawEntry !== 'object' || rawEntry === null) continue;
    const e = rawEntry as Record<string, unknown>;
    const rawKeys = Array.isArray(e.key)
      ? e.key
      : Array.isArray(e.keys)
        ? e.keys
        : [];
    const keys = rawKeys.filter(
      (k): k is string => typeof k === 'string' && k.trim().length > 0,
    );
    const comment = typeof e.comment === 'string' ? e.comment.trim() : '';
    const content = typeof e.content === 'string' ? e.content.trim() : '';
    const name = comment.replace(/^\[(character|location|lore)\]\s*/i, '') || keys[0] || '';
    if (!name && !content) continue;

    let kind: EntityKind = 'lore';
    const group = typeof e.group === 'string' ? e.group.toLowerCase() : '';
    if (group === 'character' || comment.startsWith('[character]')) {
      kind = 'character';
    } else if (group === 'location' || comment.startsWith('[location]')) {
      kind = 'location';
    }

    entities.push({
      kind,
      name: name || '未命名词条',
      aliases: keys.filter((k) => k !== name),
      summary: content.split(/\r?\n/)[0]?.slice(0, 60) || '',
      detailsMd: content,
      tags: ['SillyTavern'],
    });
  }

  return {
    sourceKind: 'worldbook',
    sourceName:
      (typeof root.name === 'string' && root.name.trim()) ||
      fileName.replace(/\.json$/i, ''),
    entities,
  };
}
